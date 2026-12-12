// A closed, straight-line DSL, no eval, function calls, host objects or recursion.
export const commands = {
  on: 'on touch',
  message: 'message Nice landing!',
  score: 'score 5',
  speed: 'speed 14',
  boost: 'boost 17',
  checkpoint: 'checkpoint',
  respawn: 'respawn',
  win: 'win',
  teleport: 'teleport Spawn',
  set: 'set gems 0',
  add: 'add gems 1',
  tint: 'tint #46abef',
  shift: 'shift 0 1 0',
  impulse: 'impulse 2 5 0',
  music: 'music 392 494 587 784',
  pose: 'pose 15 26 5',
  award: 'award Explorer',
  if: 'if score >= 3\n  win\nend',
  end: 'end',
};
export type ScriptEvent = 'touch' | 'leave' | 'spawn' | 'use' | 'tick';
export interface Instruction {
  op: keyof typeof commands;
  arg: string;
  value: number;
  event: ScriptEvent;
  line: number;
  vector?: number[];
  name?: string;
}
export function compile(source: string) {
  const program: Instruction[] = [];
  let depth = 0,
    event: ScriptEvent = 'touch';
  for (const [line, raw] of source.split('\n').entries()) {
    const fail = (message: string): never => {
      throw Error(`Line ${line + 1}: ${message}`);
    };
    const text = raw.trim();
    if (!text || text.startsWith('#')) continue;
    const word = text.split(/\s/)[0];
    if (!Object.hasOwn(commands, word)) fail(`Unknown command “${word}”`);
    const op = word as Instruction['op'],
      arg = text.slice(op.length).trim();
    let value = Number(arg) || 0;
    let name: string | undefined, vector: number[] | undefined;
    switch (op) {
      case 'on':
        if (depth || !['touch', 'leave', 'spawn', 'use', 'tick'].includes(arg))
          fail('Outside if: on touch, leave, spawn, use or tick');
        event = arg as ScriptEvent;
        continue;
      case 'tint':
        if (!/^#[a-f\d]{6}$/i.test(arg)) fail('Use tint #rrggbb');
        break;
      case 'music':
        vector = arg.split(/\s+/).map(Number);
        if (vector.length > 16 || vector.some((n) => !Number.isInteger(n) || n < 60 || n > 2000))
          fail('Music needs 1–16 frequencies from 60 to 2000');
        break;
      case 'pose':
      case 'shift':
      case 'impulse':
        vector = arg.split(/\s+/).map(Number);
        if (vector.length !== 3 || vector.some((n) => !Number.isFinite(n) || Math.abs(n) > 30))
          fail(`${op} needs X Y Z values between -30 and 30`);
        break;
      case 'award':
        if (!/^[\p{L}\d _-]{1,32}$/u.test(arg)) fail('Use a badge name up to 32 letters');
        break;
      case 'message':
      case 'teleport':
        if (!arg || arg.length > 90) fail(`Expected ${op} and 1–90 characters`);
        break;
      case 'speed':
      case 'score':
      case 'boost': {
        const max = op === 'score' ? 100 : 30;
        if (!Number.isInteger(value) || value < 1 || value > max)
          fail(`${op} needs a number from 1 to ${max}`);
        break;
      }
      case 'add':
      case 'set':
      case 'if': {
        const m = arg.match(
          op === 'if' ? /^([a-z][\w]{0,15})\s*>=\s*(-?\d{1,6})$/i : /^([a-z][\w]{0,15})\s+(-?\d{1,6})$/i,
        );
        if (!m) return fail(`Use ${commands[op].split('\n')[0]}`);
        name = m[1];
        value = Number(m[2]);
        if (op === 'if') {
          if (++depth > 8) fail('Maximum 8 nested conditions');
        } else if (name === 'score') fail('Use score to award points');
        break;
      }
      default:
        if (arg) fail(`${op} takes no arguments`);
        if (op === 'end' && --depth < 0) fail('Unexpected end');
    }
    program.push({ op, arg, value, name, vector, event, line: line + 1 });
    if (program.length > 64) fail('The limit is 64 commands per part');
  }
  if (depth) throw Error('Missing end after if');
  return program;
}
