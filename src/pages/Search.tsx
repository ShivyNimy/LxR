import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search as Magnify } from 'lucide-react';
import { useApp, useLoad } from '../client';
import type { Person } from '../../shared/types';
import { Empty, Loading, PageTitle, Tabs, useTitle } from '../components/common';
import { GameGrid } from '../components/Games';
import { ItemGrid } from '../components/Items';
import { PeopleGrid } from './Social';

export default function Search() {
  const { state } = useApp();
  const [params] = useSearchParams();
  const q = params.get('q')?.trim().slice(0, 60) ?? '';
  const term = q.toLowerCase();
  useTitle('Search');
  const [tab, set] = useState('All');
  const { data: people, error } = useLoad<Person[]>('/people?q=' + encodeURIComponent(q));
  const games = state.games.filter((g) =>
    (g.title + ' ' + g.category + ' ' + g.author).toLowerCase().includes(term),
  );
  const items = state.items.filter((i) =>
    (i.name + ' ' + i.style + ' ' + i.author).toLowerCase().includes(term),
  );
  const groups = [
    ['Experiences', games.length, <GameGrid games={games} />],
    ['People', people?.length, <PeopleGrid people={people ?? []} />],
    ['Items', items.length, <ItemGrid items={items} />],
  ] as const;
  const results = groups.filter(([k, len]) => len && (tab === 'All' || k === tab));
  return (
    <>
      <PageTitle title={`Search results for “${q}”`} />
      <Tabs tabs={['All', 'Experiences', 'People', 'Items']} value={tab} onChange={set} />
      {results.length ? (
        results.map(([k, len, grid]) => (
          <section key={k} className="section-block">
            <h2 className="section-heading">
              {k} ({len})
            </h2>
            {grid}
          </section>
        ))
      ) : !people ? (
        <Loading error={error} />
      ) : (
        <Empty icon={Magnify} title="No results found">
          <p>Try a different name or category.</p>
        </Empty>
      )}
    </>
  );
}
