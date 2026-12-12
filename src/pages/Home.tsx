import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { useApp } from '../client';
import { featured } from '../../shared/catalog';
import { Favorite, PlayButton, Rail, Stats, getGames, recommendations } from '../components/Games';
import { useTitle } from '../components/common';

function Featured() {
  const { state } = useApp();
  const games = getGames(state, featured);
  const [index, setIndex] = useState(0);
  const game = games[index];
  if (!game) return null;
  const move = (d: number) => setIndex((i) => (i + d + games.length) % games.length);
  return (
    <section className={'hero hero-' + game.id} aria-label="Featured experiences">
      <Link className="hero-bg" to={'/games/' + game.id} aria-label={`View ${game.title}`}>
        <img key={game.id} alt="" fetchPriority="high" src={game.cover} />
      </Link>
      <div className="hero-content">
        <div className="featured-tag row">
          <Sparkles size={15} fill="currentColor" /> Featured
        </div>
        <h1>
          <Link to={'/games/' + game.id}>{game.title}</Link>
        </h1>
        <div className="hero-meta row">
          <Stats game={game} full />
          <b />
          <Link to={'/discover?category=' + game.category}>{game.category}</Link>
        </div>
        <div className="row hero-actions">
          <PlayButton game={game} label="Play Now" large />
          <Favorite game={game} />
        </div>
      </div>
      <div className="hero-dots row">
        {games.map((p, i) => (
          <button
            key={p.id}
            aria-label={`Show ${p.title}`}
            className={i === index ? 'current' : ''}
            onClick={() => setIndex(i)}
          />
        ))}
      </div>
      <div className="hero-switch row">
        <button className="icon-btn" onClick={() => move(-1)} aria-label="Previous featured experience">
          <ChevronLeft size={22} />
        </button>
        <button className="icon-btn" onClick={() => move(1)} aria-label="Next featured experience">
          <ChevronRight size={22} />
        </button>
      </div>
    </section>
  );
}
export default function Home() {
  const { state, presence } = useApp();
  useTitle('Home');
  const recent = getGames(state, state.recent);
  const popular = [...state.games].sort((a, b) => b.visits - a.visits);
  const trending = [...state.games].sort(
    (a, b) => b.trend + (presence.counts[b.id] ?? 0) * 10 - a.trend - (presence.counts[a.id] ?? 0) * 10,
  );
  return (
    <div className="home-page">
      <Featured />
      <Rail title="Continue Playing" games={recent} to="/history" />
      <Rail title="Recommended for You" games={recommendations(state)} to="/discover?sort=Recommended" />
      <Rail
        title="New releases"
        games={[...state.games].sort((a, b) => b.created - a.created)}
        to="/discover?sort=New"
      />
      <Rail
        title="Multiplayer"
        games={trending.filter((g) => g.capacity > 1)}
        to="/discover?category=Multiplayer"
      />
      <Rail title="Trending Now" games={trending} to="/discover?sort=Trending" />
      <Rail title="Popular Experiences" games={popular} to="/discover?sort=Popular" />
    </div>
  );
}
