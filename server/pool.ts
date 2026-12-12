import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { Inputs, SavedRun, Snapshot, World } from '../shared/types';

export type Action =
  | { type: 'start'; world: World; guide?: number }
  | { type: 'join'; id: number; resume?: SavedRun }
  | { type: 'leave'; id: number }
  | { type: 'input'; id: number; keys: Inputs }
  | { type: 'reset'; id: number; restart: boolean }
  | { type: 'close' };
export type Command = { key: number; action: Action };
export type Frame = { key: number; snapshot: Snapshot } | { key: number; user: number; badge: string };
interface Sink {
  badge: (id: number, name: string) => void;
  frame: (snap: Snapshot) => void;
  failed: () => void;
}
interface Shard {
  worker: Worker;
  sinks: Map<number, Sink>;
}

// Fixed room affinity avoids moving simulation state between threads. Workers are
// created on demand, not per player, and never access the database or the network.
export class SimulationPool {
  private threads: Shard[] = [];
  private next = 0;
  private capacity = Math.max(
    1,
    Math.min(16, Number(process.env.LXR_WORKERS) || Math.min(availableParallelism(), 4)),
  );
  private launch() {
    const shard: Shard = {
      worker: new Worker(new URL('./load-worker.mjs', import.meta.url), { execArgv: [] }),
      sinks: new Map(),
    };
    shard.worker.on('message', (msg: Frame) => {
      const sink = shard.sinks.get(msg.key);
      if ('badge' in msg) sink?.badge(msg.user, msg.badge);
      else sink?.frame(msg.snapshot);
    });
    shard.worker.on('error', (e) => console.error('Simulation worker stopped', e));
    shard.worker.on('exit', () => {
      this.threads = this.threads.filter((t) => t !== shard);
      for (const sink of shard.sinks.values()) sink.failed();
    });
    this.threads.push(shard);
    return shard;
  }
  open(world: World, guide: number | undefined, sink: Sink) {
    const least = this.threads.sort((a, b) => a.sinks.size - b.sinks.size)[0];
    const shard = !least || (least.sinks.size && this.threads.length < this.capacity) ? this.launch() : least;
    const key = ++this.next;
    shard.sinks.set(key, sink);
    const send = (action: Action) => {
      if (!shard.sinks.has(key)) return;
      shard.worker.postMessage({ key, action } satisfies Command);
      if (action.type === 'close') shard.sinks.delete(key);
    };
    send({ type: 'start', world, guide });
    return send;
  }
  close() {
    for (const shard of this.threads) {
      shard.sinks.clear();
      void shard.worker.terminate();
    }
    this.threads = [];
  }
}
