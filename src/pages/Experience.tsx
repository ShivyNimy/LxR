import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  Copy,
  Expand,
  Globe2,
  Lock,
  Pencil,
  Plus,
  RefreshCcw,
  Share2,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import type { Game, GameServer } from '../../shared/types';
import { api, errorText, useApp, useLoad } from '../client';
import { date, Empty, Loading, Modal, rating, Tabs, useTitle } from '../components/common';
import { Portrait } from '../components/Portrait';
import { Favorite, PlayButton, Rail, recommendations } from '../components/Games';

function Servers({ game }: { game: Game }) {
  const { state, copy, notify, presence } = useApp();
  const { data, error, reload } = useLoad<GameServer[]>(
    `/games/${game.id}/servers`,
    presence.counts[game.id],
  );
  const [creating, setCreating] = useState(false);
  const [remove, setRemove] = useState<GameServer>();
  const [busy, setBusy] = useState(false);
  const create = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    setBusy(true);
    try {
      await api(`/games/${game.id}/servers`, { label: values.get('name'), friends: values.has('friends') });
      setCreating(false);
      reload();
      notify('Private server created');
    } catch (e) {
      notify(errorText(e), true);
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!remove) return;
    try {
      await api(`/servers/${remove.id}/remove`, {});
      setRemove(undefined);
      reload();
      notify('Server removed');
    } catch (e) {
      notify(errorText(e), true);
    }
  };
  return (
    <div className="stack">
      <div className="row spread wrap">
        <div className="row">
          <h3>Game servers</h3>
          <button className="icon-btn" title="Refresh servers" onClick={reload}>
            <RefreshCcw size={16} />
          </button>
        </div>
        <button className="btn primary" onClick={() => setCreating(true)}>
          <Plus size={18} /> Create private server
        </button>
      </div>
      {data ? (
        [...data]
          .sort((a, b) => Number(b.private) - Number(a.private))
          .map((s) => (
            <div className="panel row spread wrap server-row" key={s.id}>
              <div className="row server-label">
                <span className="server-icon">{s.private ? <Lock size={22} /> : <Globe2 size={22} />}</span>
                <div>
                  <h3>{s.label}</h3>
                  <small>
                    {s.private ? (s.friendsAllowed ? 'Friends & invited players' : 'Invite only') : 'Public'}{' '}
                    · {s.players.length} / {s.capacity} spots filled
                  </small>
                </div>
              </div>
              <div className="roster-pile row">
                {s.players.map((p) => (
                  <Link
                    to={'/profile/' + p.id}
                    key={p.id}
                    title={p.display + (p.role === 'guide' ? ' • Guide' : '')}
                  >
                    <Portrait person={p} size={35} />
                  </Link>
                ))}
              </div>
              <div className="row wrap">
                {s.owner === state.me.id && !s.id.startsWith('party-') && (
                  <>
                    <button
                      className="icon-btn danger"
                      aria-label="Delete server"
                      onClick={() => setRemove(s)}
                    >
                      <Trash2 size={17} />
                    </button>
                    <button className="btn" onClick={() => copy(`/play/${game.id}?invite=${s.invite}`)}>
                      <Copy size={16} />
                      Invite link
                    </button>
                  </>
                )}
                {s.players.length === s.capacity ? (
                  <button className="btn" disabled>
                    Full
                  </button>
                ) : (
                  <Link className="btn primary" to={`/play/${game.id}?server=${s.id}`}>
                    Join
                  </Link>
                )}
              </div>
            </div>
          ))
      ) : (
        <Loading error={error} />
      )}
      {creating && (
        <Modal title="Create private server" close={() => setCreating(false)}>
          <form className="stack" onSubmit={create}>
            <label>
              Server name
              <input
                name="name"
                required
                maxLength={36}
                defaultValue={`${state.me.display}’s server`.slice(0, 36)}
              />
            </label>
            <label className="row">
              <input type="checkbox" name="friends" defaultChecked /> Allow friends to join without an invite
            </label>
            <p className="muted">
              Anyone with your private invite link can join. You can delete the server to revoke the link.
            </p>
            <button className="btn primary" disabled={busy}>
              Create for free
            </button>
          </form>
        </Modal>
      )}
      {remove && (
        <Modal title="Delete this server?" close={() => setRemove(undefined)}>
          <div className="stack">
            <p className="muted">
              Players will be disconnected from {remove.label} and invitation links will stop working.
            </p>
            <button className="btn danger" onClick={del}>
              Delete server
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
function Vote({ game }: { game: Game }) {
  const { mutate } = useApp();
  const vote = (v: number) => mutate(`/games/${game.id}/react`, { vote: game.vote === v ? 0 : v });
  return (
    <div className="vote row">
      <button aria-label="Like" title="Like" aria-pressed={game.vote === 1} onClick={() => vote(1)}>
        <ThumbsUp size={18} fill={game.vote === 1 ? 'currentColor' : 'none'} />
        {game.likes.toLocaleString()}
      </button>
      <div className="vertical-line" />
      <button aria-label="Dislike" title="Dislike" aria-pressed={game.vote === -1} onClick={() => vote(-1)}>
        <ThumbsDown size={18} fill={game.vote === -1 ? 'currentColor' : 'none'} />
        {game.dislikes.toLocaleString()}
      </button>
    </div>
  );
}
export default function Experience() {
  const { id } = useParams();
  const { state, presence, copy } = useApp();
  const [params, setParams] = useSearchParams();
  const game = state.games.find((g) => g.id === id);
  const badges = useLoad<{ badge: string }[]>(game ? `/games/${game.id}/badges` : null, state.me.id);
  const [zoom, setZoom] = useState(false);
  const nav = useNavigate();
  const servers = params.get('tab') === 'servers';
  useTitle(game?.title ?? 'Game');
  useEffect(() => {
    setZoom(false);
  }, [id]);
  if (!game)
    return (
      <Empty title="Experience unavailable" icon={Lock}>
        <Link to="/discover" className="btn">
          Discover games
        </Link>
      </Empty>
    );
  const info = [
    ['Playing now', presence.counts[game.id] ?? 0],
    ['Visits', game.visits.toLocaleString()],
    ['Rating', game.likes + game.dislikes ? rating(game) + '%' : 'New'],
    ['Genre', game.category],
    ['Updated', date(game.updated)],
    ['Your best', game.best],
  ];
  return (
    <div className="experience-page">
      <div className="row spread game-back">
        <button
          className="row link-muted"
          onClick={() => (window.history.state?.idx > 0 ? nav(-1) : nav('/discover'))}
        >
          <ChevronLeft size={18} /> Back
        </button>
        {game.owner === state.me.id && (
          <Link to={'/studio/' + game.id} className="text-link">
            <Pencil size={15} />
            Edit in Studio
          </Link>
        )}
      </div>
      <div className="experience-main">
        <button className="detail-image" aria-label="Expand thumbnail" onClick={() => setZoom(true)}>
          <img src={game.cover} alt={game.title} />
          <span>
            <Expand size={19} />
          </span>
        </button>
        <div className="detail-info">
          <div>
            <Link to={'/discover?category=' + game.category} className="genre">
              {game.category}
            </Link>
            <h1>{game.title}</h1>
            <div className="row muted">
              By{' '}
              <Link className="author" to={'/profile/' + game.owner}>
                {game.author}
              </Link>
            </div>
            <div className="row live-label">
              <i />
              {presence.counts[game.id] ?? 0} playing now
            </div>
          </div>
          <div className="stack-tight">
            <PlayButton game={game} label={game.resumable ? 'Resume' : 'Play'} large />
            <div className="row detail-actions">
              <Favorite game={game} label />
              <Vote game={game} />
              <button
                className="btn"
                title="Copy game link"
                aria-label="Copy game link"
                onClick={() => copy('/games/' + game.id)}
              >
                <Share2 size={18} />
              </button>
            </div>
          </div>
        </div>
      </div>
      <Tabs
        tabs={['About', 'Servers']}
        value={servers ? 'Servers' : 'About'}
        onChange={(v) => setParams(v === 'Servers' ? { tab: 'servers' } : {}, { replace: true })}
      />
      {servers ? (
        <Servers game={game} />
      ) : (
        <div className="stack">
          <div className="panel detail-about">
            <div className="row">
              <img
                width="42"
                height="42"
                className="game-icon"
                style={{ objectFit: 'cover', borderRadius: 10 }}
                src={game.icon}
                alt=""
              />
              <h3>About {game.title}</h3>
              <small>
                v{game.version} · {game.access}
              </small>
            </div>
            {badges.data?.length ? <p>Your badges: {badges.data.map((b) => b.badge).join(', ')}</p> : null}
            <p>{game.description || 'A new experience by ' + game.author + '.'}</p>
            <div className="game-metrics">
              {info.map(([name, value]) => (
                <div key={name}>
                  <small>{name}</small>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      <Rail
        title="More to Explore"
        games={recommendations(state).filter((g) => g.id !== game.id)}
        to="/discover"
      />
      {zoom && (
        <Modal title={game.title} close={() => setZoom(false)} wide>
          <img src={game.cover} className="rounded" alt={game.title} />
        </Modal>
      )}
    </div>
  );
}
