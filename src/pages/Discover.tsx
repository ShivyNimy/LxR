import { useSearchParams, Link } from 'react-router-dom';
import { Clock3, Search, Star } from 'lucide-react';
import { useApp } from '../client';
import { categories } from '../../shared/types';
import { GameGrid, getGames, recommendations } from '../components/Games';
import { Empty, Filter, PageTitle, rating, Tabs, useTitle } from '../components/common';

export default function Discover({ library }: { library?: 'favorites' | 'history' }) {
  const { state, presence } = useApp();
  const [params, set] = useSearchParams();
  const title = library === 'history' ? 'History' : library === 'favorites' ? 'Favorites' : 'Discover';
  useTitle(title);
  const cat = params.get('category') || 'All';
  const sort = params.get('sort') || 'Popular';
  const q = params.get('q') ?? '';
  const change = (key: string, v: string) =>
    set(
      (p) => {
        if (v) p.set(key, v);
        else p.delete(key);
        return p;
      },
      { replace: true },
    );
  const games =
    library === 'history'
      ? getGames(state, state.recent)
      : library === 'favorites'
        ? state.games.filter((g) => g.favorite)
        : recommendations(state);
  let shown = games.filter(
    (g) =>
      (cat === 'All' || g.category === cat || (cat === 'Multiplayer' && g.capacity > 1)) &&
      [g.title, g.author, g.category].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
  );
  if (!library) {
    if (sort === 'New') shown.sort((a, b) => b.created - a.created);
    if (sort === 'Popular') shown.sort((a, b) => b.visits - a.visits);
    if (sort === 'Trending')
      shown.sort(
        (a, b) => b.trend + (presence.counts[b.id] ?? 0) * 10 - a.trend - (presence.counts[a.id] ?? 0) * 10,
      );
    if (sort === 'Top rated') shown.sort((a, b) => rating(b) - rating(a));
    if (sort === 'Recently updated') shown.sort((a, b) => b.updated - a.updated);
    if (sort === 'Playing now')
      shown.sort((a, b) => (presence.counts[b.id] ?? 0) - (presence.counts[a.id] ?? 0));
  }
  return (
    <>
      <PageTitle title={title}>
        <div className="row filters wrap">
          <Filter value={q} onChange={(v) => change('q', v)} placeholder="Find experiences" />
          {!library && (
            <select
              aria-label="Sort experiences"
              value={sort}
              onChange={(e) => change('sort', e.target.value)}
            >
              {[
                'Popular',
                'Trending',
                'New',
                'Recommended',
                'Top rated',
                'Playing now',
                'Recently updated',
              ].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          )}
        </div>
      </PageTitle>
      {library === 'history' && state.recent.length > state.played.length && (
        <p className="muted history-info">
          Your guest history includes starter experiences. Only games you play will be kept when you sign up.
        </p>
      )}
      {!library && (
        <Tabs
          tabs={['All', 'Multiplayer', 'FPS', ...categories.filter((c) => c !== 'FPS')]}
          value={cat}
          onChange={(v) => change('category', v)}
        />
      )}
      {shown.length ? (
        <GameGrid games={shown} />
      ) : (
        <Empty
          icon={games.length ? Search : library === 'history' ? Clock3 : Star}
          title={
            games.length
              ? 'No matching experiences'
              : library === 'favorites'
                ? 'No favorites yet'
                : 'No play history yet'
          }
        >
          {games.length ? (
            <button onClick={() => set({})} className="btn">
              Clear filters
            </button>
          ) : (
            <Link to="/discover" className="btn primary">
              Discover games
            </Link>
          )}
        </Empty>
      )}
    </>
  );
}
