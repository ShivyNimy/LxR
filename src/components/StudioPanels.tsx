import { SellAsset } from './Assets';
import { subtree } from '../../shared/hierarchy';
import { useState } from 'react';
import {
  Box,
  Boxes,
  Braces,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  Code2,
  Copy,
  Crosshair,
  Globe2,
  Mountain,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { modes, themes, finishes, patterns, type Surface, type Part, type World } from '../../shared/types';
import { commands, compile } from '../../shared/script';
import { skies } from '../../shared/worlds';
import type { Brush } from '../engine/stage';
import { Filter, Tabs } from './common';

export function Explorer({
  world,
  selected,
  pick,
  focus,
  insert,
}: {
  world: World;
  selected: string;
  pick: (id: string) => void;
  focus: (id: string) => void;
  insert: () => void;
}) {
  const [query, search] = useState('');
  const rows = (objects: Part[], depth = 0): { p: Part; depth: number }[] =>
    objects.flatMap((p) => [
      { p, depth },
      ...(query
        ? []
        : rows(
            world.objects.filter((child) => child.parent === p.id),
            depth + 1,
          )),
    ]);
  const [open, setOpen] = useState(['Workspace', 'Terrain']);
  const toggle = (k: string) => setOpen((v) => (v.includes(k) ? v.filter((n) => n !== k) : [...v, k]));
  return (
    <div className="studio-panel explorer">
      <div className="st-panel-head row spread">
        <span>Explorer</span>
        <button title="Insert object" onClick={insert}>
          <Plus size={16} />
        </button>
      </div>
      <Filter value={query} onChange={search} placeholder="Filter objects" />
      <div className="explorer-tree">
        <button onClick={() => pick('')} className={'row branch' + (!selected ? ' selected' : '')}>
          <Globe2 size={16} />
          World settings
        </button>
        {['Workspace', 'Terrain'].map((k) => {
          const parts = world.objects.filter(
            (p) =>
              (!p.parent || !!query) &&
              (p.kind === 'terrain') === (k === 'Terrain') &&
              `${p.name} ${p.kind}`.toLowerCase().includes(query.toLowerCase()),
          );
          return (
            <div key={k}>
              <button className="row branch" onClick={() => toggle(k)}>
                {open.includes(k) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                {k === 'Workspace' ? <Boxes size={15} /> : <Mountain size={15} />}
                {k}
                <small>{parts.length}</small>
              </button>
              {open.includes(k) &&
                rows(parts).map(({ p, depth }) => (
                  <button
                    key={p.id}
                    style={{ paddingLeft: 24 + depth * 12 }}
                    className={'row part-item' + (p.id === selected ? ' selected' : '')}
                    onClick={() => pick(p.id)}
                    onDoubleClick={() => focus(p.id)}
                    title={`${p.name} • Double click to focus`}
                  >
                    <Box size={15} color={p.color} />
                    <span>{p.name}</span>
                    {!!p.script.trim() && <Braces size={14} />}
                  </button>
                ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
const materialPalette: Record<string, string> = {
  Grass: '#75ce55',
  Sand: '#f5d282',
  Earth: '#ac6742',
  Stone: '#7b8799',
  Snow: '#e6f3ff',
  Volcanic: '#b05053',
};
export function TerrainBrush({
  brush,
  change,
  close,
}: {
  brush: Brush;
  change: (v: Brush) => void;
  close: () => void;
}) {
  return (
    <div className="studio-panel properties">
      <div className="st-panel-head row spread">
        <span>Terrain editor</span>
        <button title="Close brush" onClick={close}>
          <X size={17} />
        </button>
      </div>
      <div className="prop-scroll stack">
        <Tabs
          tabs={['Raise', 'Paint', 'Erase'] as const}
          value={brush.action}
          onChange={(action) => change({ ...brush, action })}
        />
        <p className="muted">
          {brush.action === 'Raise'
            ? 'Click or drag over the ground to build terrain. Click again to raise the surface.'
            : brush.action === 'Erase'
              ? 'Click a terrain block to remove it.'
              : 'Click a terrain block to recolor it.'}
        </p>
        {brush.action === 'Raise' && (
          <label>
            Brush size
            <select value={brush.size} onChange={(e) => change({ ...brush, size: Number(e.target.value) })}>
              {[1, 2, 4, 6, 8].map((s) => (
                <option value={s} key={s}>
                  {s} units
                </option>
              ))}
            </select>
          </label>
        )}
        {brush.action !== 'Erase' && (
          <>
            <div className="materials">
              {Object.entries(materialPalette).map(([name, color]) => (
                <button
                  key={name}
                  onClick={() => change({ ...brush, color })}
                  className={color === brush.color ? 'active' : ''}
                >
                  <i style={{ background: color }} />
                  {name}
                </button>
              ))}
            </div>
            <label>
              Custom color
              <input
                type="color"
                value={brush.color}
                onChange={(e) => change({ ...brush, color: e.target.value })}
              />
            </label>
          </>
        )}
        <button onClick={close} className="btn">
          Done
        </button>
      </div>
    </div>
  );
}
function NumberField({
  label,
  value,
  min = -500,
  max = 500,
  change,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  change: (value: number) => void;
}) {
  const [text, set] = useState<string>();
  const commit = () => {
    if (text !== undefined && text.trim() !== '' && Number.isFinite(+text)) {
      const next = Math.max(min, Math.min(max, Number(text)));
      if (next !== value) change(next);
    }
    set(undefined);
  };
  return (
    <label>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step="any"
        value={text ?? value}
        onChange={(e) => set(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
    </label>
  );
}
interface Props {
  world: World;
  part?: Part;
  patch: (p: Partial<Part>) => void;
  configure: (p: Partial<World>) => void;
  onScript: () => void;
  onCopy: () => void;
  onDelete: () => void;
  onFocus: () => void;
  onWorld: () => void;
}
export function Properties({
  world,
  part,
  patch,
  configure,
  onScript,
  onCopy,
  onDelete,
  onFocus,
  onWorld,
}: Props) {
  const [sell, publish] = useState(false);
  const body = part?.physics ?? { mass: 2, friction: 0.4, bounce: 0.32 };
  const physics = (v: Partial<typeof body>) => patch({ physics: { ...body, ...v } });
  const group = part ? subtree(world.objects, part.id) : new Set<string>();
  const mat = part?.surface ?? {};
  const style = (v: Surface) => patch({ surface: { ...mat, ...v } });
  const light = world.lighting ?? { ambient: 0, sun: 2, shadows: false, cinematic: false };
  const changeLight = (p: Partial<typeof light>) => configure({ lighting: { ...light, ...p } });
  return (
    <div className="studio-panel properties">
      <div className="st-panel-head row spread">
        <span>{part ? 'Properties' : 'World settings'}</span>
        {part && (
          <button title="World settings" onClick={onWorld}>
            <Globe2 size={16} />
          </button>
        )}
      </div>
      {part ? (
        <div key={part.id} className="prop-scroll stack">
          <div className="row spread">
            <div className="row">
              <Box color={part.color} size={17} />
              <strong className="capitalize">{part.kind}</strong>
            </div>
            <div className="row mini-actions">
              <button title="Focus (F)" onClick={onFocus}>
                <Crosshair size={16} />
              </button>
              <button title="Duplicate (Ctrl+D)" onClick={onCopy}>
                <Copy size={16} />
              </button>
              <button title="Delete" onClick={onDelete}>
                <Trash2 size={16} />
              </button>
            </div>
          </div>
          <label>
            Name
            <input value={part.name} maxLength={48} onChange={(e) => patch({ name: e.target.value })} />
          </label>
          <label>
            Color
            <div className="color-input row">
              <input type="color" value={part.color} onChange={(e) => patch({ color: e.target.value })} />
              {part.color}
            </div>
          </label>
          <hr />
          <div className="coords">
            <strong>Position</strong>
            <div>
              {(['x', 'y', 'z'] as const).map((k) => (
                <NumberField
                  key={k}
                  label={k.toUpperCase()}
                  value={part[k]}
                  change={(v) => patch({ [k]: v })}
                />
              ))}
            </div>
          </div>
          <div className="coords">
            <strong>Size</strong>
            <div>
              {(['w', 'h', 'd'] as const).map((k, i) => (
                <NumberField
                  key={k}
                  label={['Width', 'Height', 'Depth'][i]}
                  min={0.01}
                  max={300}
                  value={part[k]}
                  change={(v) => patch({ [k]: v })}
                />
              ))}
            </div>
          </div>
          <NumberField
            label="Rotation (Y°)"
            min={-360}
            max={360}
            value={part.angle}
            change={(angle) => patch({ angle })}
          />
          <label className="row">
            <input
              type="checkbox"
              checked={part.solid}
              onChange={(e) => patch({ solid: e.target.checked })}
            />
            Can collide
          </label>
          {['block', 'cylinder', 'sphere'].includes(part.kind) && (
            <>
              <label className="row">
                <input
                  type="checkbox"
                  checked={!!part.physics}
                  onChange={(e) => patch({ physics: e.target.checked ? body : undefined, solid: true })}
                />
                Rigid body
              </label>
              {part.physics && (
                <>
                  <NumberField
                    label="Mass"
                    min={0.1}
                    max={100}
                    value={body.mass}
                    change={(mass) => physics({ mass })}
                  />
                  <NumberField
                    label="Bounce"
                    min={0}
                    max={1}
                    value={body.bounce}
                    change={(bounce) => physics({ bounce })}
                  />
                  <NumberField
                    label="Friction"
                    min={0}
                    max={1}
                    value={body.friction}
                    change={(friction) => physics({ friction })}
                  />
                  <label>
                    Distance constraint
                    <select
                      value={part.physics.anchor ?? ''}
                      onChange={(e) => physics({ anchor: e.target.value || undefined })}
                    >
                      <option value="">Free</option>
                      {world.objects
                        .filter((o) => o !== part)
                        .map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name} · {o.id.slice(-4)}
                          </option>
                        ))}
                    </select>
                  </label>
                </>
              )}
            </>
          )}
          {part.kind !== 'spawn' && (
            <label>
              Parent / group
              <select
                value={part.parent ?? ''}
                onChange={(e) => patch({ parent: e.target.value || undefined })}
              >
                <option value="">Workspace</option>
                {world.objects
                  .filter((p) => !group.has(p.id) && p.kind !== 'spawn')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.id.slice(-4)}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {[
            'block',
            'road',
            'mountain',
            'tree',
            'rock',
            'sphere',
            'cylinder',
            'wedge',
            'water',
            'terrain',
            'mesh',
          ].includes(part.kind) && (
            <button className="btn small" onClick={() => publish(true)}>
              Publish group
            </button>
          )}
          {sell && (
            <SellAsset
              selection={[part, ...world.objects.filter((o) => o !== part && group.has(o.id))]}
              close={() => publish(false)}
            />
          )}
          {group.size > 1 && (
            <div className="stack-tight">
              <small>{group.size} parts • Transforms, duplicate and delete include children</small>
              <button
                className="btn small"
                onClick={() =>
                  configure({
                    objects: world.objects.map((o) =>
                      o.parent === part.id ? { ...o, parent: undefined } : o,
                    ),
                  })
                }
              >
                Ungroup children
              </button>
            </div>
          )}
          <button className="btn" onClick={onScript}>
            <Code2 size={16} />
            {part.script ? 'Edit script' : 'Add script'}
          </button>
          {['point', 'spot'].includes(part.kind) ? (
            <NumberField
              label="Light intensity"
              min={0}
              max={400}
              value={part.intensity ?? (part.kind === 'spot' ? 100 : 40)}
              change={(intensity) => patch({ intensity })}
            />
          ) : (
            <>
              <label>
                Material
                <select
                  value={mat.finish ?? 'Matte'}
                  onChange={(e) =>
                    style({
                      finish: e.target.value as Surface['finish'],
                      roughness: undefined,
                      metalness: undefined,
                      opacity: undefined,
                    })
                  }
                >
                  {finishes.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              <label>
                Texture
                <select
                  value={mat.pattern ?? 'None'}
                  onChange={(e) =>
                    style({ pattern: e.target.value as Surface['pattern'], pixels: undefined })
                  }
                >
                  {patterns.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              <NumberField
                label="Opacity"
                value={mat.opacity ?? (mat.finish === 'Glass' ? 0.5 : 1)}
                min={0}
                max={1}
                change={(opacity) => style({ opacity })}
              />
              <NumberField
                label="Roughness"
                value={
                  mat.roughness ??
                  (mat.finish === 'Metal'
                    ? 0.25
                    : mat.finish === 'Mirror'
                      ? 0.02
                      : mat.finish === 'Glass'
                        ? 0.12
                        : 0.76)
                }
                min={0}
                max={1}
                change={(roughness) => style({ roughness })}
              />
              <NumberField
                label="Metallic"
                value={mat.metalness ?? (['Metal', 'Mirror'].includes(mat.finish ?? '') ? 0.95 : 0.025)}
                min={0}
                max={1}
                change={(metalness) => style({ metalness })}
              />
            </>
          )}
        </div>
      ) : (
        <div className="prop-scroll stack">
          <label>
            Theme
            <select
              value={world.theme}
              onChange={(e) => {
                const theme = e.target.value as World['theme'];
                configure({ theme, sky: skies[theme] });
              }}
            >
              {themes.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Sky color
            <input type="color" value={world.sky} onChange={(e) => configure({ sky: e.target.value })} />
          </label>
          <label>
            Game mode
            <select value={world.mode} onChange={(e) => configure({ mode: e.target.value as World['mode'] })}>
              {modes.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <small>
            {
              {
                parkour: 'Reach a goal part to win.',
                social: 'Explore on foot or press E to drive.',
                race: 'Drive through gates in Explorer order.',
                collect: 'Collect all the coins to win.',
                escape: 'Avoid a ghost and collect every key.',
                soccer: 'Score in the goals at Z ±28.',
                fps: 'Charge all prisms with E or tap in first person.',
                tps: 'Charge prisms in third person.',
                arena: 'Play tag with others. First to five wins.',
                tycoon: 'Coins produce income. Use E at spawn for upgrades.',
              }[world.mode]
            }
          </small>
          <label>
            Objective
            <textarea
              value={world.objective}
              maxLength={120}
              onChange={(e) => configure({ objective: e.target.value })}
            />
          </label>
          <NumberField
            label="Players per server"
            value={world.capacity ?? 12}
            min={1}
            max={12}
            change={(capacity) => configure({ capacity: Math.round(capacity) })}
          />
          <label className="row">
            <input
              type="checkbox"
              checked={world.chat !== false}
              onChange={(e) => configure({ chat: e.target.checked })}
            />
            Room chat
          </label>
          <NumberField
            label="Gravity"
            min={2}
            max={70}
            value={world.gravity ?? 27}
            change={(gravity) => configure({ gravity })}
          />
          <strong>Lighting & environment</strong>
          <NumberField
            label="Ambient"
            value={light.ambient}
            min={0}
            max={4}
            change={(ambient) => changeLight({ ambient })}
          />
          <NumberField label="Sun" value={light.sun} min={0} max={6} change={(sun) => changeLight({ sun })} />
          <label className="row">
            <input
              type="checkbox"
              checked={light.shadows}
              onChange={(e) => changeLight({ shadows: e.target.checked })}
            />
            Dynamic shadows
          </label>
          <label className="row">
            <input
              type="checkbox"
              checked={light.cinematic}
              onChange={(e) => changeLight({ cinematic: e.target.checked })}
            />
            Cinematic filter
          </label>
          <NumberField label="Respawn below Y" value={world.floor} change={(floor) => configure({ floor })} />
          <hr />
          <p className="muted">Select an object to edit its appearance, position, collision and scripts.</p>
        </div>
      )}
    </div>
  );
}
export function ScriptPanel({
  part,
  patch,
  close,
}: {
  part: Part;
  patch: (p: Partial<Part>) => void;
  close: () => void;
}) {
  const [help, setHelp] = useState(false);
  const [command, setCommand] = useState<keyof typeof commands>('message');
  let issue = '';
  try {
    compile(part.script);
  } catch (e) {
    issue = (e as Error).message;
  }
  const append = () =>
    patch({ script: (part.script.trimEnd() + '\n' + commands[command] + '\n').trimStart() });
  return (
    <div className="script-panel">
      <div className="row spread st-panel-head">
        <div className="row">
          <Braces size={16} />
          {part.name} · Touch script
        </div>
        <div className="row">
          <button onClick={() => setHelp((v) => !v)} title="Scripting help">
            <CircleHelp size={17} />
          </button>
          <button onClick={close} title="Close script">
            <X size={17} />
          </button>
        </div>
      </div>
      <div className="script-tools row">
        <select
          aria-label="Command"
          value={command}
          onChange={(e) => setCommand(e.target.value as keyof typeof commands)}
        >
          {Object.keys(commands)
            .filter((c) => c !== 'end')
            .map((c) => (
              <option key={c}>{c}</option>
            ))}
        </select>
        <button className="btn small" onClick={append}>
          <Plus size={14} />
          Insert
        </button>
        <small>Server events • Test → Output for traces</small>
      </div>
      {help && (
        <p className="script-help">
          Defaults to <code>on touch</code>. Start a new section with <code>on leave</code>,{' '}
          <code>on spawn</code>, <code>on use</code> (E nearby) or <code>on tick</code> (every second per
          player). Set or add an integer with <code>set gems 0</code> or <code>add gems 1</code>. Test it with{' '}
          <code>if gems &gt;= 3</code>. Shift and impulse use X Y Z (±30). Tint recolors the current object.
          Use award for a badge or pose for two arm lifts and a leg swing (±30, two seconds). 64 instructions
          per script. One command per line. Use # for a comment. Try <code>score 1</code>,{' '}
          <code>boost 16</code> or <code>message Nice jump!</code>. Speed and boost take 1–30; score adds
          1–100. Teleport uses an exact part name. Use <code>if score &gt;= 3</code> and <code>end</code>{' '}
          around a group of commands.
        </p>
      )}
      <div className="script-body">
        <div className="line-numbers">
          {part.script.split('\n').map((_, i) => (
            <div key={i}>{i + 1}</div>
          ))}
        </div>
        <pre aria-hidden className="highlight">
          {part.script.split('\n').map((line, i) => {
            const [, indent, op, rest] = /^(\s*)(\S*)(.*)$/.exec(line)!;
            return (
              <span
                key={i}
                className={op.startsWith('#') ? 'comment' : Object.hasOwn(commands, op) ? 'valid' : 'bad'}
              >
                {indent}
                <b>{op}</b>
                {rest}
                {'\n'}
              </span>
            );
          })}
        </pre>
        <textarea
          aria-label="Script editor"
          spellCheck={false}
          maxLength={2048}
          wrap="off"
          value={part.script}
          onChange={(e) => patch({ script: e.target.value })}
          onScroll={(e) => {
            const shadow = e.currentTarget.previousElementSibling!;
            shadow.scrollTop = shadow.previousElementSibling!.scrollTop = e.currentTarget.scrollTop;
            shadow.scrollLeft = e.currentTarget.scrollLeft;
          }}
          placeholder={'# Example\nscore 5\nmessage Found a bonus!'}
        />
      </div>
      <small className={'script-status row ' + (issue ? 'error-text' : 'positive')}>
        {!issue && <CircleCheck size={14} />}
        {issue || 'No script errors'}
      </small>
    </div>
  );
}
