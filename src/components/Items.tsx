import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Music2, Shirt } from 'lucide-react';
import type { Item } from '../../shared/types';
import { styles } from '../../shared/types';
import { useApp } from '../client';
import { Gem } from './common';

const queue = new Set<() => void>();
let frame = 0;
function drawSome() {
  const next = queue.values().next().value;
  if (next) {
    queue.delete(next);
    next();
  }
  frame = queue.size ? requestAnimationFrame(drawSome) : 0;
}
export function ItemArt({ item }: { item: Item }) {
  const [value, set] = useState('');
  useEffect(() => {
    let active = true;
    let go: () => void;
    import('../engine/avatar').then(({ thumbnail }) => {
      if (!active) return;
      go = () => {
        try {
          set(thumbnail(item));
        } catch {
          set('fallback');
        }
      };
      queue.add(go);
      if (!frame) frame = requestAnimationFrame(drawSome);
    });
    return () => {
      active = false;
      queue.delete(go);
    };
  }, [item.id, item.style, item.accent, item.color]);
  return (
    <div
      className="item-art"
      style={{ background: `radial-gradient(ellipse at 50% 38%, ${item.color}36, transparent 88%),#242630` }}
    >
      {value === 'fallback' ? (
        <Shirt color={item.color} size={48} />
      ) : value ? (
        <img src={value} alt="" />
      ) : (
        <span className="loader" />
      )}
      {styles[item.style] === 'animation' && <Music2 size={16} className="anim-icon" />}
    </div>
  );
}
export function Price({ value }: { value: number }) {
  return (
    <span className="row price">
      <Gem size={17} />
      {value.toLocaleString()}
    </span>
  );
}
export function ItemGrid({ items }: { items: Item[] }) {
  const { state } = useApp();
  return (
    <div className="item-grid">
      {items.map((i) => (
        <Link className="item-card" to={'/marketplace?item=' + i.id} key={i.id}>
          <ItemArt item={i} />
          <h3>{i.name}</h3>
          <small>By {i.author}</small>
          <div className="item-price row">
            {state.inventory.includes(i.id) ? (
              <span className="row owned">
                <Check size={16} />
                Owned
              </span>
            ) : (
              <Price value={i.price} />
            )}
          </div>
        </Link>
      ))}
    </div>
  );
}
