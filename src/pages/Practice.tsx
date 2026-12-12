import { useState } from 'react';
import { Play, WifiOff } from 'lucide-react';
import { launch } from '../../shared/catalog';
import { worldFactories } from '../../shared/worlds';
import { TestPlayer } from './Play';
import { useTitle } from '../components/common';
export default function Practice() {
  const [playing, setPlaying] = useState<(typeof launch)[number]>();
  useTitle('Offline play');
  if (playing)
    return (
      <TestPlayer
        world={worldFactories[playing.id]()}
        title={playing.title}
        stop={() => setPlaying(undefined)}
      />
    );
  return (
    <div className="page stack" style={{ maxWidth: 1300 }}>
      <div className="row spread wrap">
        <div className="row">
          <img width="38" alt="LXR" src="/mark.svg" />
          <h1>Offline play</h1>
        </div>
        {location.hostname !== 'app.lxr.invalid' && (
          <a className="btn primary" href="/">
            Connect to LXR
          </a>
        )}
      </div>
      <p className="row muted">
        <WifiOff size={19} />
        Solo practice • These runs do not change your online progress.
      </p>
      <div className="game-grid">
        {launch.map((g) => (
          <button
            key={g.id}
            style={{ textAlign: 'left' }}
            className="game-card"
            onClick={() => setPlaying(g)}
          >
            <div className="game-cover">
              <img alt="" src={`/covers/${g.id}-small.webp`} />
            </div>
            <h3 className="row">
              <Play size={15} fill="currentColor" />
              {g.title}
            </h3>
            <small>{g.category}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
