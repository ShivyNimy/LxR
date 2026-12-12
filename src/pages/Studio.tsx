import { editTree, subtree } from '../../shared/hierarchy';
import { worldSchema } from '../../shared/validation';
import { Toolbox } from '../components/Toolbox';
import { useEffect, useReducer, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Boxes,
  Braces,
  ChevronDown,
  Cloud,
  Crosshair,
  Globe2,
  Grip,
  Mountain,
  MousePointer2,
  Move,
  Play,
  Plus,
  Redo2,
  Rotate3D,
  Save,
  Scaling,
  Settings2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { visibility, categories, type Kind, type Part, type Project, type World } from '../../shared/types';
import { compile } from '../../shared/script';
import { makePart } from '../../shared/worlds';
import { api, errorText, useApp, useLoad } from '../client';
import { Explorer, Properties, ScriptPanel, TerrainBrush } from '../components/StudioPanels';
import { Loading, Modal, useTitle } from '../components/common';
import { Stage, uid, type Tool, type Brush, type StageOptions, round } from '../engine/stage';
import { TestPlayer } from './Play';
import './studio.css';

// Resolved once at load: desktop shows mouse gestures, touch devices show pinch.
const coarse = window.matchMedia('(pointer: coarse)').matches;

const tools = [
  ['select', 'Select', MousePointer2],
  ['translate', 'Move', Move],
  ['scale', 'Scale', Scaling],
  ['rotate', 'Rotate', Rotate3D],
] as const;
const kindsText: Record<Kind, string> = {
  block: 'A solid box',
  terrain: 'Land tile',
  sphere: 'Round part',
  cylinder: 'Column',
  coin: 'Collect for points',
  tree: 'Themed foliage',
  rock: 'A boulder',
  spring: 'Bounce upward',
  checkpoint: 'Save a respawn',
  spawn: 'Starting position',
  hazard: 'Respawn on touch',
  goal: 'Finish the course',
  prism: 'Pulse in FPS / TPS',
  gate: 'Race checkpoint',
  wedge: 'Walkable slope',
  water: 'Water plane',
  road: 'Striped asphalt',
  mountain: 'Snowy peak',
  point: 'Omni light',
  spot: 'Down light',
  mesh: 'Import OBJ geometry',
};
interface History {
  past: World[];
  present: World;
  future: World[];
}
type Change = 'undo' | 'redo' | ((w: World) => World);
function history(state: History, action: Change): History {
  const { past, present, future } = state;
  if (action === 'undo')
    return past.length
      ? { past: past.slice(0, -1), present: past.at(-1)!, future: [present, ...future] }
      : state;
  if (action === 'redo')
    return future.length ? { past: [...past, present], present: future[0], future: future.slice(1) } : state;
  const next = action(present);
  if (next === present) return state;
  return { past: [...past.slice(-79), present], present: next, future: [] };
}
function Editor({ initial }: { initial: Project }) {
  const { refresh, notify } = useApp();
  const nav = useNavigate();
  const [saved, setSaved] = useState(initial);
  const [title, setTitle] = useState(initial.title);
  const [{ past, present: world, future }, dispatch] = useReducer(history, {
    past: [],
    present: initial.world,
    future: [],
  });
  const [selected, pick] = useState('');
  const [tool, setTool] = useState<Tool>('select');
  const [snap, setSnap] = useState(true);
  const [brush, setBrush] = useState<Brush>({ action: 'Raise', size: 4, color: '#75ce55' });
  const [insert, setInsert] = useState(false);
  const [script, setScript] = useState(false);
  const [testing, setTesting] = useState(false);
  const [icon, setIcon] = useState('');
  const [publishing, publish] = useState('');
  const [publicLink, setPublicLink] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState('');
  const [mobilePanel, setMobilePanel] = useState('');
  const [failed, setFailed] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const part = world.objects.find((p) => p.id === selected);
  const dirty = world !== saved.world || title !== saved.title;
  useTitle(title + ' • Studio');
  const patch = (id: string, changes: Partial<Part>) => dispatch((w) => editTree(w, id, changes));
  const patchPart = (changes: Partial<Part>) => patch(selected, changes);
  const append = (p: Part) => {
    if (world.objects.length >= 500) {
      notify('World limit reached: 500 objects', true);
      return;
    }
    dispatch((w) => {
      const objects =
        p.kind === 'spawn'
          ? w.objects
              .filter((o) => o.kind !== 'spawn')
              .map((o) =>
                w.objects.find((root) => root.id === o.parent)?.kind === 'spawn'
                  ? { ...o, parent: undefined }
                  : o,
              )
          : w.objects;
      return { ...w, objects: [...objects, p] };
    });
    if (tool !== 'terrain') {
      pick(p.id);
      setTool('translate');
      setScript(false);
    }
  };
  const insertGroup = (parts: Part[]) => {
    if (world.objects.length + parts.length > 500) {
      notify('World limit reached', true);
      return;
    }
    dispatch((w) => ({ ...w, objects: [...w.objects, ...parts] }));
    setInsert(false);
    pick(parts[0].id);
    setTool('translate');
    setScript(false);
    setMobilePanel('');
  };
  const make = (kind: Kind) => {
    const pos = stage.current?.placement() ?? { x: 0, y: 0, z: 0 };
    const p = makePart(kind, uid(), pos.x, 0, pos.z);
    const count = world.objects.filter((o) => o.kind === kind).length;
    if (count && kind !== 'spawn') p.name += ' ' + (count + 1);
    p.y = round(pos.y + (kind === 'coin' ? 1.15 : p.h / 2));
    setInsert(false);
    setMobilePanel('');
    if (tool === 'terrain') {
      pick(p.id);
      setTool('translate');
    }
    append(p);
  };
  const duplicate = () => {
    if (!part || part.kind === 'spawn') {
      notify('A world has one starting position. Move Spawn instead.', true);
      return;
    }
    const group = subtree(world.objects, part.id);
    const ids = new Map(Array.from(group, (key) => [key, uid()]));
    const copy = [part, ...world.objects.filter((o) => o !== part && group.has(o.id))].map((o) => ({
      ...o,
      id: ids.get(o.id)!,
      parent: o.parent ? (ids.get(o.parent) ?? o.parent) : undefined,
      x: round(o.x + part.w + 0.5),
    }));
    copy[0].name = (part.name + ' copy').slice(0, 48);
    insertGroup(copy);
  };
  const remove = (id: string) => {
    if (world.objects.find((p) => p.id === id)?.kind === 'spawn') {
      notify('Move the spawn or insert a new one to replace it.', true);
      return;
    }
    if (!id) return;
    const group = subtree(world.objects, id);
    dispatch((w) => ({
      ...w,
      objects: w.objects
        .filter((o) => !group.has(o.id))
        .map((o) =>
          o.physics?.anchor && group.has(o.physics.anchor)
            ? { ...o, physics: { ...o.physics, anchor: undefined } }
            : o,
        ),
    }));
    if (id === selected) {
      pick('');
      setScript(false);
    }
  };
  const switchTool = (next: Tool) => {
    setTool(next);
    setInsert(false);
    if (next === 'terrain') {
      setScript(false);
      setMobilePanel('properties');
    } else setMobilePanel('');
  };
  const selectPart = (id: string) => {
    pick(id);
    if (!id) setScript(false);
    if (tool === 'terrain') setTool('select');
    if (mobilePanel) setMobilePanel('properties');
  };
  const options: StageOptions = {
    world,
    tool,
    brush,
    snap,
    selected,
    onSelect: selectPart,
    onPatch: patch,
    onInsert: append,
    onRemove: remove,
  };
  useEffect(() => {
    try {
      stage.current = new Stage(viewport.current!, options);
    } catch (e) {
      console.error(e);
      setFailed(true);
    }
    return () => stage.current?.close();
  }, []);
  useEffect(() => {
    stage.current?.update(options);
  });
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const validate = () => {
    for (const p of world.objects) {
      try {
        compile(p.script);
      } catch (e) {
        pick(p.id);
        setScript(true);
        notify(p.name + ': ' + errorText(e), true);
        return false;
      }
      if (!p.name.trim()) {
        pick(p.id);
        notify('Name your selected part.', true);
        return false;
      }
    }
    if (!world.objective.trim()) {
      pick('');
      notify('Set an objective in World settings.', true);
      return false;
    }
    const result = worldSchema.safeParse(world);
    if (!result.success) {
      notify(result.error.issues[0].message, true);
      return false;
    }
    return true;
  };
  const save = async (values?: {
    title: string;
    description: string;
    category: Project['category'];
    notes: string;
    access: Project['access'];
  }) => {
    if (!validate() || pending) return;
    const data = { ...saved, world, title, ...values };
    const action = values ? 'publish' : 'save';
    setPending(true);
    setProblem('');
    try {
      const { updated, version } = await api<{ updated: number; version: number }>(
        `/projects/${saved.id}/${action}`,
        {
          ...data,
          image: values ? publishing : undefined,
          icon: values ? icon : undefined,
        },
      );
      setSaved({ ...data, updated, version, published: action === 'publish' || saved.published });
      if (values) {
        setTitle(values.title);
        publish('');
        setPublicLink(true);
        await refresh();
      } else notify('Draft saved');
    } catch (e) {
      if (values) setProblem(errorText(e));
      else notify(errorText(e), true);
    } finally {
      setPending(false);
    }
  };
  const startPublish = () => {
    setProblem('');
    if (!validate()) return;
    if (!stage.current) {
      notify('A 3D preview is required to capture a cover.', true);
      return;
    }
    publish(stage.current.capture());
    setIcon(stage.current.capture(true));
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    save({
      title: String(fields.get('title')),
      access: fields.get('access') as Project['access'],
      notes: String(fields.get('notes')),
      description: String(fields.get('description')),
      category: fields.get('category') as Project['category'],
    });
  };
  const openScript = () => {
    if (!part) {
      notify('Select an object to edit its script.', true);
      return;
    }
    switchTool('select');
    setScript(!script);
  };
  const test = () => {
    if (validate()) {
      setTesting(true);
      setInsert(false);
    }
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (testing || document.querySelector('dialog[open]')) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.code === 'KeyS') {
        e.preventDefault();
        save();
        return;
      }
      if ((e.target as HTMLElement)?.matches('input,textarea,select')) return;
      if (ctrl && e.code === 'KeyD') {
        e.preventDefault();
        if (part) duplicate();
        return;
      }
      if (ctrl && e.code === 'KeyZ') {
        e.preventDefault();
        dispatch(e.shiftKey ? 'redo' : 'undo');
        return;
      }
      if (ctrl && e.code === 'KeyY') {
        e.preventDefault();
        dispatch('redo');
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') remove(selected);
      if (e.code === 'KeyF') stage.current?.focus(selected);
      if (e.code === 'Escape') {
        setInsert(false);
        setScript(false);
        setTool('select');
        setMobilePanel('');
        pick('');
      }
      if (e.code === 'F5') {
        e.preventDefault();
        test();
      }
      if (!ctrl && ['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(e.code))
        switchTool(tools[Number(e.code.slice(-1)) - 1][0]);
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });
  return (
    <div className={'studio' + (script && part ? ' has-script' : '')}>
      <header className="studio-header row spread">
        <div className="row studio-name">
          <button
            className="icon-btn"
            title="Back to Create"
            onClick={() => (dirty ? setConfirmLeave(true) : nav('/create'))}
          >
            <ArrowLeft size={19} />
          </button>
          <img src="/mark.svg" width="25" alt="LXR" />
          <strong>Studio</strong>
          <div className="vertical-line" />
          <input
            aria-label="Project title"
            value={title}
            maxLength={60}
            onChange={(e) => setTitle(e.target.value)}
          />
          <small>{dirty ? 'Unsaved' : saved.published ? 'Published' : 'Draft saved'}</small>
        </div>
        <div className="row studio-action">
          <button
            className="btn small"
            onClick={() => save()}
            disabled={pending || !title.trim()}
            title="Save draft (Ctrl+S)"
          >
            <Save size={16} />
            <span>Save</span>
          </button>
          <button className="btn small test-btn" onClick={test} title="Playtest (F5)">
            <Play size={15} fill="currentColor" />
            Test
          </button>
          <button className="btn small primary" onClick={startPublish} disabled={pending || failed}>
            <Upload size={16} />
            Publish
          </button>
        </div>
      </header>
      <div className="studio-toolbar row">
        <button
          className="icon-btn mobile-toggle"
          title="Explorer"
          onClick={() => setMobilePanel((v) => (v === 'explorer' ? '' : 'explorer'))}
        >
          <Boxes size={19} />
        </button>
        <button
          className="icon-btn"
          disabled={!past.length}
          title="Undo (Ctrl+Z)"
          onClick={() => dispatch('undo')}
        >
          <Undo2 size={17} />
        </button>
        <button
          className="icon-btn"
          disabled={!future.length}
          title="Redo (Ctrl+Y)"
          onClick={() => dispatch('redo')}
        >
          <Redo2 size={17} />
        </button>
        <div className="vertical-line" />
        {tools.map(([key, name, Icon], i) => (
          <button
            key={key}
            title={`${name} (${i + 1})`}
            className={'row st-tool' + (tool === key ? ' active' : '')}
            onClick={() => switchTool(key)}
          >
            <Icon size={17} />
            <span>{name}</span>
          </button>
        ))}
        <button
          className={'row st-tool' + (snap ? ' active' : '')}
          aria-pressed={snap}
          title="Snap to grid"
          onClick={() => setSnap(!snap)}
        >
          <Grip size={17} />
          <span>Snap</span>
        </button>
        <div className="vertical-line" />
        <button
          className={'row st-tool insert-btn' + (insert ? ' active' : '')}
          onClick={() => setInsert(!insert)}
        >
          <Plus size={16} />
          Insert
          <ChevronDown size={14} />
        </button>
        <button
          className={'row st-tool' + (tool === 'terrain' ? ' active' : '')}
          onClick={() => switchTool(tool === 'terrain' ? 'select' : 'terrain')}
        >
          <Mountain size={17} />
          Terrain
        </button>
        <button className={'row st-tool' + (script && part ? ' active' : '')} onClick={openScript}>
          <Braces size={17} />
          Script
        </button>
        <button
          className="icon-btn mobile-toggle"
          title="Properties"
          onClick={() => setMobilePanel((v) => (v === 'properties' ? '' : 'properties'))}
        >
          <Settings2 size={18} />
        </button>
      </div>
      <div className={'studio-body show-' + mobilePanel}>
        <Explorer
          world={world}
          selected={selected}
          pick={selectPart}
          focus={(id) => stage.current?.focus(id)}
          insert={() => setInsert(true)}
        />
        <div className="st-center">
          <div
            className="view-shell"
            onPointerDown={() => {
              setInsert(false);
              setMobilePanel('');
            }}
          >
            <div ref={viewport} className="studio-viewport" />
            {failed && <div className="stage-error">Enable WebGL 2 to use the 3D workspace.</div>}
            <button
              className="focus-btn icon-btn"
              title="Focus selection (F)"
              onClick={() => stage.current?.focus(selected)}
            >
              <Crosshair size={18} />
            </button>
            <div className="view-hint">
              {tool === 'terrain'
                ? coarse
                  ? 'Drag to sculpt · Two fingers to pan'
                  : 'Drag to sculpt · Right drag to pan'
                : coarse
                  ? 'Drag to orbit · Two fingers to move · Pinch to zoom'
                  : 'Drag to orbit · Right drag to pan · Scroll to zoom'}
            </div>
          </div>
          {script && part && (
            <ScriptPanel key={part.id} part={part} patch={patchPart} close={() => setScript(false)} />
          )}
        </div>
        {tool === 'terrain' ? (
          <TerrainBrush brush={brush} change={setBrush} close={() => switchTool('select')} />
        ) : (
          <Properties
            world={world}
            part={part}
            patch={patchPart}
            configure={(opts) => dispatch((w) => ({ ...w, ...opts }))}
            onScript={openScript}
            onCopy={duplicate}
            onDelete={() => remove(selected)}
            onFocus={() => stage.current?.focus(selected)}
            onWorld={() => selectPart('')}
          />
        )}
        {mobilePanel && (
          <button className="icon-btn panel-close" onClick={() => setMobilePanel('')} title="Close panel">
            <X size={16} />
          </button>
        )}
      </div>
      <footer className="studio-footer row spread">
        <span>
          {world.objects.length} / 500 objects{part && ` · ${part.name}`}
        </span>
        <span className="row">
          <Cloud size={14} />
          {pending ? 'Saving…' : dirty ? 'Changes not saved' : 'Saved to LXR'}
        </span>
      </footer>
      {insert && (
        <Modal title="Insert object" close={() => setInsert(false)} wide>
          <Toolbox
            world={world}
            make={make}
            insert={insertGroup}
            load={(scene) => {
              dispatch(() => scene);
              setInsert(false);
              pick('');
              switchTool('select');
            }}
            placement={() => stage.current?.placement() ?? { x: 0, y: 0, z: 0 }}
            descriptions={kindsText}
          />
        </Modal>
      )}
      {testing && <TestPlayer world={world} title={title} stop={() => setTesting(false)} />}
      {publishing && (
        <Modal title="Publish experience" close={() => publish('')} wide>
          <form className="publish-form" onSubmit={submit}>
            <div className="stack-tight">
              <img src={publishing} alt="Cover captured from the viewport" />
              <small>Cover captured from the current view. Close and adjust the camera to change it.</small>
              <p className="row">
                <img style={{ width: 48 }} src={icon} alt="Experience icon" /> <Globe2 size={17} /> Version{' '}
                {saved.version + 1}
              </p>
              <label>
                Visibility
                <select name="access" defaultValue={saved.access}>
                  {visibility.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                Release notes
                <input name="notes" maxLength={300} placeholder="What’s new?" />
              </label>
            </div>
            <div className="stack">
              <label>
                Title
                <input name="title" maxLength={60} defaultValue={title} required />
              </label>
              <label>
                Category
                <select name="category" defaultValue={saved.category}>
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                Description
                <textarea
                  name="description"
                  defaultValue={saved.description}
                  maxLength={800}
                  placeholder="Tell players about your game"
                />
              </label>
              {problem && <p className="error-text">{problem}</p>}
              {saved.published && <small>Updating will restart this game’s running servers.</small>}
              <button className="btn primary" disabled={pending}>
                <Upload size={16} />
                {saved.published ? 'Publish update' : 'Publish game'}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {publicLink && (
        <Modal title="Your game is live" close={() => setPublicLink(false)}>
          <div className="stack">
            <p className="muted">
              {saved.title} · v{saved.version} · {saved.access}.{' '}
              {saved.access === 'Public' ? 'Now available in Discover.' : 'Visibility is restricted.'}
            </p>
            <Link className="btn primary" to={'/games/' + saved.id}>
              View experience <ArrowUpRight size={18} />
            </Link>
            <button className="btn" onClick={() => setPublicLink(false)}>
              Continue editing
            </button>
          </div>
        </Modal>
      )}
      {confirmLeave && (
        <Modal title="Leave Studio?" close={() => setConfirmLeave(false)}>
          <div className="stack">
            <p>You have unsaved changes.</p>
            <button className="btn primary" onClick={() => setConfirmLeave(false)}>
              Keep editing
            </button>
            <button className="btn danger" onClick={() => nav('/create')}>
              Discard changes
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
export default function Studio() {
  const { id } = useParams();
  const { data, error } = useLoad<Project>('/projects/' + id);
  if (!data)
    return (
      <div className="boot">
        <Loading error={error} />
        {error && (
          <Link to="/create" className="btn">
            Back to Create
          </Link>
        )}
      </div>
    );
  return <Editor initial={data} key={data.id} />;
}
