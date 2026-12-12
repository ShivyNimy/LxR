import { useId } from 'react';
import { useApp } from '../client';
import type { Person } from '../../shared/types';

function tint(hex: string, factor: number) {
  const rgb = parseInt(hex.slice(1), 16);
  return `rgb(${[16, 8, 0].map((s) => Math.max(0, Math.min(255, ((rgb >> s) & 255) * factor))).join(' ')})`;
}

// Lightweight vector headshot of the saved outfit for lists and small badges.
export function Portrait({ person, size = 40, online }: { person: Person; size?: number; online?: boolean }) {
  const { state } = useApp();
  const id = useId();
  const { skin, hair, haircut, expression, outfit } = person.avatar;
  const [top, head, face] = [outfit.top, outfit.head, outfit.face].map((k) =>
    state.items.find((i) => i.id === k),
  );
  const bg =
    person.role === 'guest'
      ? '#80a8fe'
      : ['#ed9f6a', '#b79bfe', '#ef9bd1', '#70b9f4', '#81cdc1'][person.id % 5];
  const fill = (c: string) => `url(#${id}${c})`;
  const spikes = haircut === 'Spikes' || haircut === 'Tousled';
  return (
    <span className="portrait" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <defs>
          {Object.entries({ bg, skin, hair, shirt: top?.color ?? '#fafbff' }).map(([k, color]) => (
            <linearGradient id={id + k} key={k} x1="20%" y1="10%" x2="90%" y2="90%">
              <stop stopColor={tint(color, 1.16)} />
              <stop offset=".6" stopColor={color} />
              <stop offset="1" stopColor={tint(color, 0.67)} />
            </linearGradient>
          ))}
        </defs>
        <rect width="100" height="100" fill={fill('bg')} />
        {(haircut === 'Buns' || haircut === 'Bob') && (
          <rect x="9" y="15" width="82" height="72" rx="24" fill={fill('hair')} />
        )}
        <path d="M-2 101 5 84 34 74 68 74 93 83 105 101" fill={fill('shirt')} />
        <path d="m24 77 26 12 25-11-6-5H32z" fill={top?.accent ?? '#ced2e2'} />
        <g transform="rotate(-5 50 50)">
          <rect x="18" y="20" width="65" height="61" rx="16" fill={fill('skin')} />
          <rect x="22" y="26" width="53" height="52" rx="12" fill={tint(skin, 1.09)} opacity=".48" />
          <ellipse cx="36" cy="48" rx="3.7" ry="7.2" fill="#201a22" />
          {expression === 'Wink' ? (
            <path d="m55 50 5-4 5 4" strokeWidth="3" stroke="#282032" strokeLinecap="round" fill="none" />
          ) : (
            <ellipse cx="60" cy="48" rx="3.7" ry="7.2" fill="#201a22" />
          )}
          {expression === 'Grin' ? (
            <path d="M33 60Q50 64 63 58Q51 83 33 60Z" fill="white" stroke="#312126" strokeWidth="2.4" />
          ) : (
            <path
              d={expression === 'Cool' ? 'M41 65Q54 68 59 61' : 'M35 61 Q47 76 61 60'}
              stroke="#332229"
              strokeLinecap="round"
              strokeWidth="3.4"
              fill="none"
            />
          )}
          {haircut !== 'None' && (
            <>
              <path
                fill={fill('hair')}
                d={
                  spikes
                    ? 'M16 58 9 41 14 28 5 27 19 17 17 7 37 11 56 0 56 7 78 2 74 12 91 20 84 23 93 37 84 59 74 46 72 31 63 38 64 28 43 40 45 30 23 40 21 52Z'
                    : 'M17 56Q8 31 17 21Q24 6 43 9Q83 5 86 31L81 55 73 37 69 27Q47 41 28 32L23 45Z'
                }
              />
              {spikes && (
                <path
                  d="M12 28 40 12 30 25 72 10 63 22 39 29 41 22 23 34Z"
                  fill={tint(hair, 1.55)}
                  opacity=".65"
                />
              )}
              {haircut === 'Buns' &&
                [18, 82].map((x) => <circle key={x} cx={x} cy="17" r="16" fill={fill('hair')} />)}
            </>
          )}
          {['visor', 'shades', 'glasses'].includes(face?.style ?? '') && (
            <g stroke={face?.color} strokeWidth="4" fill={face?.style === 'glasses' ? 'none' : face?.accent}>
              <path d="M18 43H82" />
              {[23, 51].map((x) => (
                <g key={x}>
                  <rect x={x} y="41" width="23" height="15" rx="5" />
                  <path d={`M${x + 4} 51l7 -7`} stroke="#ffffff66" strokeWidth="2" />
                </g>
              ))}
            </g>
          )}
          {head && (
            <g fill={head.color}>
              {head.style === 'cap' && (
                <>
                  <path d="M14 31C12 -6 82 -6 84 30Z" />
                  <path d="M84 30 34 38 4 35Q0 27 27 25L84 26Z" fill={tint(head.color, 0.8)} />
                  <path d="m46 11 9 5-9 6-9-6Z" fill={head.accent} />
                </>
              )}
              {head.style === 'crown' && <path d="M21 28 16 2 35 16 48 1 66 16 84 3 78 28Z" />}
              {head.style === 'beanie' && (
                <>
                  <rect x="13" y="3" width="73" height="34" rx="17" />
                  <rect x="10" y="22" width="80" height="14" rx="5" fill={tint(head.color, 1.2)} />
                </>
              )}
              {(head.style === 'headset' || head.style === 'ears') && (
                <>
                  <path d="M13 48C6 -5 94 -5 87 48" fill="none" stroke={head.color} strokeWidth="6" />
                  <rect x="7" y="38" width="15" height="23" rx="6" />
                  <rect x="78" y="38" width="15" height="23" rx="6" />
                  {head.style === 'ears' && (
                    <path d="M15 26 23 1 39 11 22 27M80 26 76 1 60 11Z" fill={head.accent} />
                  )}
                </>
              )}
            </g>
          )}
        </g>
      </svg>
      {online && <i className="online-dot" />}
    </span>
  );
}
