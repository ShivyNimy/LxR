import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Play, Star, ThumbsUp, Users } from 'lucide-react';
import type { Game, State } from '../../shared/types';
import { useApp } from '../client';
import { compact, rating, smallCover } from './common';

export function getGames(state: State, ids: string[]) {
  const byId = new Map(state.games.map((g) => [g.id, g]));
  return ids.map((id) => byId.get(id)).filter((g): g is Game => !!g);
}
export function recommendations(state: State) {
  const starterOrder = [
    'pirate',
    'manor',
    'goals',
    'dragon',
    'sky',
    'aura',
    'drift',
    'tower',
    'palm',
    'pets',
  ];
  const played = getGames(state, state.played);
  const playedIds = new Set(state.played);
  const affinities = new Map<string, number>();
  const enjoyed = new Set(state.games.filter((p) => p.favorite || p.vote > 0).map((p) => p.category));
  for (const p of played) affinities.set(p.category, (affinities.get(p.category) ?? 0) + 1);
  const weight = (g: Game) => {
    const place = starterOrder.indexOf(g.id);
    const similar = Math.min(6, affinities.get(g.category) ?? 0);
    const popularWithYou = enjoyed.has(g.category);
    return (
      (place < 0 ? 9.5 : 10 - place) +
      similar * 3 +
      (popularWithYou ? 6 : 0) -
      (playedIds.has(g.id) ? 8 : 0) +
      (g.vote < 0 ? -20 : 0)
    );
  };
  return [...state.games].sort((a, b) => weight(b) - weight(a));
}
export function Stats({ game, full = false }: { game: Game; full?: boolean }) {
  const { presence } = useApp();
  const count = presence.counts[game.id] ?? 0;
  return (
    <div className="stats row">
      <span title={`${game.likes.toLocaleString()} likes • ${game.dislikes.toLocaleString()} dislikes`}>
        <ThumbsUp aria-hidden size={15} fill="currentColor" />
        {game.likes + game.dislikes ? `${rating(game)}%` : 'New'}
      </span>
      {full && (
        <span title={`${game.visits.toLocaleString()} visits`}>
          <Users size={16} aria-hidden fill="currentColor" />
          {compact(game.visits)}
          {full ? ' visits' : ''}
        </span>
      )}
      {(!full || count > 0) && (
        <span className="live-count" title={`${count} playing now`}>
          {count ? <i /> : <Users size={14} />}
          {compact(count)} playing
        </span>
      )}
    </div>
  );
}
export function Favorite({ game, label = false }: { game: Game; label?: boolean }) {
  const { mutate } = useApp();
  const text = game.favorite ? 'Remove from favorites' : 'Add to favorites';
  return (
    <button
      className={'favorite-btn' + (game.favorite ? ' starred' : '') + (label ? ' btn' : '')}
      aria-label={text}
      title={text}
      aria-pressed={game.favorite}
      onClick={() =>
        mutate(
          `/games/${game.id}/react`,
          { favorite: !game.favorite },
          game.favorite ? 'Removed from favorites' : 'Added to favorites',
        )
      }
    >
      <Star size={21} fill={game.favorite ? 'currentColor' : 'none'} />
      {label && (game.favorite ? 'Favorited' : 'Favorite')}
    </button>
  );
}
export function PlayButton({
  game,
  label = 'Play',
  large = false,
}: {
  game: Game;
  label?: string;
  large?: boolean;
}) {
  return (
    <Link className={'btn primary play-btn' + (large ? ' large' : '')} to={'/play/' + game.id}>
      <Play size={large ? 21 : 18} fill="currentColor" />
      {label}
    </Link>
  );
}
export function GameCard({ game }: { game: Game }) {
  return (
    <article className="game-card">
      <Link to={'/games/' + game.id} className="game-link" title={game.title}>
        <div className="game-cover">
          <img loading="lazy" src={smallCover(game.cover)} alt="" />
        </div>
        <h3>{game.title}</h3>
        <small className="byline">
          {game.category} · By {game.author}
        </small>
        <Stats game={game} />
      </Link>
      <div className="card-actions">
        <Favorite game={game} />
        <Link to={'/play/' + game.id} className="quick-play" aria-label={`Play ${game.title}`}>
          <Play size={17} fill="currentColor" />
        </Link>
      </div>
    </article>
  );
}
export function GameGrid({ games }: { games: Game[] }) {
  const [limit, more] = useState(60);
  return (
    <div className="game-grid">
      {games.slice(0, limit).map((game) => (
        <GameCard key={game.id} game={game} />
      ))}
      {games.length > limit && (
        <button className="btn" onClick={() => more(limit + 60)}>
          Load more
        </button>
      )}
    </div>
  );
}
export function Rail({ title, games, to }: { title: string; games: Game[]; to?: string }) {
  const rail = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setOverflow(el.scrollWidth > el.clientWidth + 3));
    observer.observe(el);
    return () => observer.disconnect();
  }, [games.length]);
  const scroll = (dir: number) => {
    const el = rail.current!;
    const max = el.scrollWidth - el.clientWidth;
    if (dir < 0 && el.scrollLeft < 2) el.scrollTo({ left: max, behavior: 'smooth' });
    else if (dir > 0 && el.scrollLeft > max - 2) el.scrollTo({ left: 0, behavior: 'smooth' });
    else el.scrollBy({ left: dir * el.clientWidth, behavior: 'smooth' });
  };
  if (!games.length) return null;
  return (
    <section className="rail" aria-label={title}>
      <div className="section-heading row spread">
        <h2>{to ? <Link to={to}>{title}</Link> : title}</h2>
        <div className="rail-controls row">
          {to && (
            <Link to={to} className="see-all">
              See All
            </Link>
          )}
          {overflow && (
            <>
              <button className="icon-btn" aria-label={`Previous ${title}`} onClick={() => scroll(-1)}>
                <ChevronLeft size={19} />
              </button>
              <button className="icon-btn" aria-label={`Next ${title}`} onClick={() => scroll(1)}>
                <ChevronRight size={19} />
              </button>
            </>
          )}
        </div>
      </div>
      <div className="rail-track" ref={rail}>
        {games.slice(0, to ? 24 : games.length).map((g) => (
          <GameCard key={g.id} game={g} />
        ))}
      </div>
    </section>
  );
}
