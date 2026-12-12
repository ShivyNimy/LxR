import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Blocks, Grid3X3, Pencil, Plus, Sparkles, Store, Trash2 } from 'lucide-react';
import { templates } from '../../shared/worlds';
import type { Generated } from '../../shared/builder';
import type { ProjectSummary, Revision } from '../../shared/types';
import { api, errorText, useApp, useLoad } from '../client';
import { Empty, Loading, Modal, PageTitle, relative, useTitle } from '../components/common';

type Template = (typeof templates)[number];
const covers: Record<Template, string> = {
  Baseplate: '',
  'Island Run': 'sky',
  'Coin Hunt': 'pets',
  Circuit: 'drift',
  'Prism Rush': 'prism',
};
const descriptions: Record<Template, string> = {
  Baseplate: 'Start with a flat world.',
  'Island Run': 'Build a floating obstacle course.',
  'Coin Hunt': 'Hide coins in a lush park.',
  Circuit: 'Design a neon race track.',
  'Prism Rush': 'Make a first-person light arena.',
};
export default function Create() {
  useTitle('Create');
  const { notify, mutate, state } = useApp();
  const nav = useNavigate();
  const { data, error, reload } = useLoad<ProjectSummary[]>('/projects', state.me.id);
  const [template, setTemplate] = useState<Template>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [history, inspect] = useState<ProjectSummary>();
  const [ai, setAi] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [preview, setPreview] = useState<Generated>();
  const [thinking, setThinking] = useState(false);
  const versions = useLoad<Revision[]>(history ? `/projects/${history.id}/history` : null, history?.updated);
  const [remove, setRemove] = useState<ProjectSummary>();
  const create = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setFailure('');
    try {
      const { id } = await api<{ id: string }>('/projects', {
        template,
        title: new FormData(e.currentTarget).get('name'),
      });
      nav('/studio/' + id);
    } catch (e) {
      setFailure(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const describe = async () => {
    if (prompt.trim().length < 3) return;
    setThinking(true);
    setFailure('');
    try {
      setPreview(await api<Generated>('/projects/generate', { prompt }));
    } catch (e) {
      setFailure(errorText(e));
    } finally {
      setThinking(false);
    }
  };
  const build = async () => {
    if (!prompt.trim() || !preview) return;
    setBusy(true);
    setFailure('');
    try {
      const { id } = await api<{ id: string }>('/projects', { prompt, title: preview.title });
      nav('/studio/' + id);
    } catch (e) {
      setFailure(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const change = async (p: ProjectSummary, action: string) => {
    if (await mutate('/projects/' + p.id + '/' + action, {})) {
      reload();
      notify(action === 'delete' ? 'Project deleted' : 'Game unpublished');
    }
    setRemove(undefined);
  };
  return (
    <div className="create">
      <PageTitle title="Create">
        <div className="row">
          <Link className="btn" to="/wallet">
            <Store size={17} />
            Earnings
          </Link>
          <button className="btn primary" onClick={() => setAi(true)}>
            <Sparkles size={18} />
            Build with AI
          </button>
          <button className="btn" onClick={() => setTemplate('Baseplate')}>
            <Plus size={18} />
            New experience
          </button>
        </div>
      </PageTitle>
      <h2 className="section-heading">Start in Studio</h2>
      <div className="templates">
        {templates.map((t) => (
          <button key={t} className="template" onClick={() => setTemplate(t)}>
            <div className="template-img">
              {covers[t] ? (
                <img alt="" src={`/covers/${covers[t]}-small.webp`} />
              ) : (
                <Grid3X3 size={57} strokeWidth={1.55} />
              )}
              <span>
                <Plus size={19} />
              </span>
            </div>
            <h3>{t}</h3>
            <small>{descriptions[t]}</small>
          </button>
        ))}
      </div>
      <section className="section-block">
        <h2 className="section-heading">My Experiences</h2>
        {!data ? (
          <Loading error={error} />
        ) : data.length ? (
          <div className="projects stack-tight">
            {data.map((p) => (
              <div className="panel project row spread wrap" key={p.id}>
                <Link className="row project-name" to={'/studio/' + p.id}>
                  <div className="draft-image">
                    {p.published ? <img src={p.cover} alt="" /> : <Blocks size={28} />}
                  </div>
                  <div>
                    <h3>{p.title}</h3>
                    <small className="row">
                      {p.published ? (
                        <span className="positive">
                          Published · v{p.version} · {p.access}
                        </span>
                      ) : (
                        'Draft'
                      )}{' '}
                      · Edited {relative(p.updated)}
                    </small>
                  </div>
                </Link>
                <div className="row wrap">
                  {p.version > 0 && (
                    <button className="btn small" onClick={() => inspect(p)}>
                      History
                    </button>
                  )}
                  {!!p.published && (
                    <>
                      <Link className="btn small" to={'/games/' + p.id}>
                        View <ArrowUpRight size={14} />
                      </Link>
                      <button className="btn small" onClick={() => change(p, 'unpublish')}>
                        Unpublish
                      </button>
                    </>
                  )}
                  <Link className="btn small primary" to={'/studio/' + p.id}>
                    <Pencil size={14} />
                    Edit in Studio
                  </Link>
                  <button title="Delete project" className="icon-btn" onClick={() => setRemove(p)}>
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty title="No experiences yet" icon={Blocks}>
            <button className="btn" onClick={() => setTemplate('Baseplate')}>
              Create your first experience
            </button>
          </Empty>
        )}
      </section>
      {ai && (
        <Modal title="Build a world from a sentence" close={() => setAi(false)}>
          <div className="stack">
            <label>
              What should the game be?
              <textarea
                name="prompt"
                rows={3}
                maxLength={300}
                value={prompt}
                onChange={(e) => {
                  setPrompt(e.target.value);
                  setPreview(undefined);
                }}
                placeholder="A neon race track at night with 10 gates"
              />
            </label>
            <div className="row wrap">
              {[
                'a sakura parkour tower with 20 jumps',
                'gather treasure on a tropical island',
                'a lava dragon battle arena',
                'a cozy cafe hangout town',
              ].map((sample) => (
                <button
                  key={sample}
                  className="chip"
                  onClick={() => {
                    setPrompt(sample);
                    setPreview(undefined);
                  }}
                >
                  {sample}
                </button>
              ))}
            </div>
            {preview && (
              <div className="panel stack-tight">
                <strong>
                  {preview.title} · {preview.category}
                </strong>
                <small>{preview.summary}</small>
                <small className="muted">
                  Theme {preview.theme} · mode {preview.mode} · {preview.parts} parts
                </small>
              </div>
            )}
            {failure && <p className="error-text">{failure}</p>}
            <div className="row wrap">
              <button className="btn" onClick={describe} disabled={thinking || prompt.trim().length < 3}>
                <Sparkles size={17} />
                {thinking ? 'Designing…' : preview ? 'Redesign' : 'Design it'}
              </button>
              <button className="btn primary" onClick={build} disabled={!preview || busy}>
                <Blocks size={17} />
                Open in Studio
              </button>
            </div>
            <small className="muted">
              Drafts are private until you publish. Everything it builds is ordinary editable geometry — move,
              scale, recolour or delete any part.
            </small>
          </div>
        </Modal>
      )}
      {template && (
        <Modal title="New experience" close={() => setTemplate(undefined)}>
          <form onSubmit={create} className="stack">
            <label>
              Experience name
              <input name="name" maxLength={60} required defaultValue="My first world" />
            </label>
            <label>
              Template
              <select value={template} onChange={(e) => setTemplate(e.target.value as Template)}>
                {templates.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <p className="muted">{descriptions[template]} Your draft is private until you publish.</p>
            {failure && <p className="error-text">{failure}</p>}
            <button className="btn primary" disabled={busy}>
              <Blocks size={17} />
              Open Studio
            </button>
          </form>
        </Modal>
      )}
      {history && (
        <Modal title="Version history" close={() => inspect(undefined)}>
          <div className="stack">
            <small>Restoring replaces the private draft only. Publish to release another version.</small>
            {versions.error ||
              versions.data?.map((v) => (
                <div key={v.version} className="panel stack-tight">
                  <strong>
                    v{v.version} · {v.title} · {v.access}
                  </strong>
                  <small>{new Date(v.created).toLocaleString()}</small>
                  <p>{v.notes}</p>
                  <button
                    className="btn"
                    onClick={async () => {
                      if (
                        confirm('Replace your current draft with this version?') &&
                        (await mutate(`/projects/${history.id}/restore/${v.version}`, {}, 'Draft restored'))
                      ) {
                        inspect(undefined);
                        reload();
                      }
                    }}
                  >
                    Restore as draft
                  </button>
                </div>
              )) || <Loading />}
          </div>
        </Modal>
      )}
      {remove && (
        <Modal title="Delete experience?" close={() => setRemove(undefined)}>
          <div className="stack">
            <p className="muted">
              {remove.title}, its servers, and its saved draft will be permanently removed.
            </p>
            <button className="btn danger" onClick={() => change(remove, 'delete')}>
              Delete permanently
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
