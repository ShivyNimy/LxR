import { Builder } from './worlds';
import type { Category, Mode, Theme, World } from './types';

// A prompt-driven world builder. This is deliberate, local and deterministic:
// it reads the plain-language request, picks a theme and game mode, then builds
// real geometry with the same Builder the Studio templates use. No network call
// and no external model, so it works offline, inside the desktop build and in
// tests. It creates a genuine draft the player can then edit by hand.

const palette: Record<Theme, { ground: string; accent: string; detail: string; sky: string }> = {
  Meadow: { ground: '#79c755', accent: '#f2c14e', detail: '#32975b', sky: '#bfe6ff' },
  Sky: { ground: '#8fd8f2', accent: '#ffd166', detail: '#ffffff', sky: '#cfeeff' },
  Neon: { ground: '#1b1035', accent: '#ff2e88', detail: '#31e1f7', sky: '#140b26' },
  Islands: { ground: '#7c5cff', accent: '#ffd166', detail: '#42c9a0', sky: '#c9e7ff' },
  Sunset: { ground: '#ff9f68', accent: '#ffd7a8', detail: '#a63d57', sky: '#ffd3a8' },
  Volcano: { ground: '#3b2b2b', accent: '#ff5f2e', detail: '#6b3a2a', sky: '#5a2b2b' },
  Night: { ground: '#1e2440', accent: '#8ecbff', detail: '#3d4a7a', sky: '#0e1226' },
  Stadium: { ground: '#2f9e44', accent: '#ffffff', detail: '#1b6e2e', sky: '#bfe6ff' },
  Sakura: { ground: '#f7c7d9', accent: '#ff8fb1', detail: '#b85c84', sky: '#ffe7f0' },
};

const themeWords: [Theme, string[]][] = [
  ['Sakura', ['sakura', 'cherry', 'blossom', 'pink', 'japan', 'torii', 'zen']],
  ['Neon', ['neon', 'cyber', 'synth', 'laser', 'electric', 'future', 'arcade', 'vaporwave']],
  ['Volcano', ['volcano', 'lava', 'fire', 'dragon', 'magma', 'inferno', 'ember']],
  ['Sky', ['sky', 'cloud', 'float', 'island in the sky', 'air', 'wind']],
  ['Islands', ['island', 'tropical', 'beach', 'palm', 'ocean', 'sea', 'pirate']],
  ['Sunset', ['sunset', 'desert', 'dune', 'golden', 'evening', 'canyon']],
  ['Night', ['night', 'moon', 'star', 'dark', 'space', 'galaxy', 'midnight']],
  ['Stadium', ['stadium', 'soccer', 'football', 'sport', 'arena', 'race track', 'grandstand']],
  ['Meadow', ['meadow', 'forest', 'grass', 'garden', 'park', 'farm', 'green', 'jungle']],
];

const modeWords: [Mode, string[]][] = [
  ['race', ['race', 'racing', 'track', 'circuit', 'speed', 'drift', 'kart', 'lap']],
  ['parkour', ['parkour', 'obstacle', 'jump', 'platform', 'climb', 'tower', 'course']],
  ['collect', ['collect', 'coin', 'gem', 'treasure', 'gather', 'hunt', 'orbs']],
  ['arena', ['arena', 'battle', 'combat', 'pvp', 'duel', 'fight']],
  ['tycoon', ['tycoon', 'build', 'shop', 'business', 'factory', 'farm', 'city']],
  ['escape', ['escape', 'maze', 'puzzle', 'horror', 'survive', 'trapped']],
  ['soccer', ['soccer', 'football', 'goal net', 'ball']],
  ['social', ['hangout', 'social', 'roleplay', 'rp', 'town', 'cafe', 'chill', 'party']],
];

const categories: Record<Mode, Category> = {
  race: 'Racing',
  parkour: 'Adventure',
  collect: 'Adventure',
  arena: 'Fighting',
  tycoon: 'Tycoon',
  escape: 'Horror',
  soccer: 'Sports',
  social: 'Social',
  fps: 'FPS',
  tps: 'Adventure',
};

function score(words: string[] | undefined, text: string) {
  if (!words) return 0;
  return words.reduce((total, word) => total + (text.includes(word) ? word.split(' ').length : 0), 0);
}

export function pickTheme(prompt: string): Theme {
  const text = prompt.toLowerCase();
  let best: Theme = 'Meadow',
    bestScore = 0;
  for (const [theme, words] of themeWords) {
    const value = score(words, text);
    if (value > bestScore) {
      best = theme;
      bestScore = value;
    }
  }
  return best;
}

export function pickMode(prompt: string): Mode {
  const text = prompt.toLowerCase();
  let best: Mode = 'parkour',
    bestScore = 0;
  for (const [mode, words] of modeWords) {
    const value = score(words, text);
    if (value > bestScore) {
      best = mode;
      bestScore = value;
    }
  }
  return best;
}

// Numbers in the prompt steer scale, so "a huge tower" is taller than "a small
// course". Clamped so a stray number can never produce an unplayable world.
function size(prompt: string) {
  const found = /\b(\d{1,3})\b/.exec(prompt)?.[1];
  const words = prompt.toLowerCase();
  let scale = 1;
  if (/\b(huge|massive|giant|large|big|tall)\b/.test(words)) scale = 1.5;
  if (/\b(small|tiny|short|mini)\b/.test(words)) scale = 0.7;
  const n = found ? Math.min(24, Math.max(3, Number(found))) : undefined;
  return { steps: Math.round((n ?? 8) * scale), scale };
}

const title = (prompt: string) => {
  const words = prompt
    .replace(/[^a-z0-9 ]/gi, ' ')
    .trim()
    .split(/\s+/)
    .filter(
      (w) =>
        w.length > 2 &&
        ![
          'the',
          'and',
          'with',
          'make',
          'build',
          'game',
          'world',
          'for',
          'that',
          'can',
          'you',
          'please',
          'create',
        ].includes(w.toLowerCase()),
    )
    .slice(0, 4);
  if (!words.length) return 'My AI world';
  return words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
};

function parkourWorld(prompt: string): World {
  const theme = pickTheme(prompt);
  const c = palette[theme];
  const { steps } = size(prompt);
  const b = new Builder(theme, 'parkour', 'Reach the golden portal at the top');
  b.base(0, 0, 0, 30, 30, c.ground);
  b.spawn(0, 0, 6);
  for (let i = 0; i < steps; i++) {
    const angle = (i / steps) * Math.PI * 2.2;
    const radius = 5 + i * 0.85;
    const x = Math.cos(angle) * radius,
      z = Math.sin(angle) * radius,
      y = 1 + i * 0.85;
    b.box(x, y, z, 3.6, 0.6, 3.6, i % 3 === 0 ? c.accent : c.detail);
    if (i % 3 === 1) b.coin(x, y + 0.7, z);
    if (i % 4 === 2) b.add('spring', x, y + 0.9, z, { color: c.accent });
  }
  const top = 1 + steps * 0.85;
  b.add('goal', 0, top + 1.2, 0, { color: c.accent });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.tree(Math.cos(a) * 17, 0, Math.sin(a) * 17, 4.5, c.detail);
  }
  return b.widen();
}

function collectWorld(prompt: string): World {
  const theme = pickTheme(prompt);
  const c = palette[theme];
  const { steps } = size(prompt);
  const b = new Builder(theme, 'collect', `Collect every gem to open the portal`);
  b.base(0, 0, 0, 44, 44, c.ground);
  b.spawn(0, 0, 10);
  const coins = Math.min(24, Math.max(6, steps));
  for (let i = 0; i < coins; i++) {
    const a = (i / coins) * Math.PI * 2 * 1.6,
      r = 4 + (i % 6) * 2.6;
    b.coin(Math.cos(a) * r, 0, Math.sin(a) * r, i % 4 === 0 ? c.accent : '#ffca28');
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    b.tree(Math.cos(a) * 19, 0, Math.sin(a) * 19, 5 + (i % 3), c.detail);
  }
  b.add('goal', 0, 1.2, 0, { color: c.accent });
  b.add('checkpoint', 0, 0.1, 8, { color: c.accent });
  return b.widen();
}

function raceWorld(prompt: string): World {
  const theme = pickTheme(prompt) === 'Meadow' ? 'Stadium' : pickTheme(prompt);
  const c = palette[theme];
  const { steps } = size(prompt);
  const b = new Builder(theme, 'race', 'Pass every gate in order and finish the lap');
  b.base(0, 0, 0, 70, 70, c.ground);
  b.spawn(0, 0, 0);
  const gates = Math.min(16, Math.max(6, Math.round(steps * 0.8)));
  for (let i = 0; i < gates; i++) {
    const a = (i / gates) * Math.PI * 2;
    const x = Math.cos(a) * 26,
      z = Math.sin(a) * 26;
    b.add('gate', x, 2.4, z, { color: i % 2 ? c.accent : '#ffffff', angle: (a * 180) / Math.PI + 90 });
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3;
    b.box(Math.cos(a) * 33, 0.6, Math.sin(a) * 33, 6, 1.2, 6, c.detail);
  }
  return b.widen();
}

function arenaWorld(prompt: string): World {
  const theme = pickTheme(prompt);
  const c = palette[theme];
  const { steps } = size(prompt);
  const b = new Builder(theme, 'arena', 'Outlast every opponent in the arena');
  b.base(0, 0, 0, 52, 52, c.ground);
  b.spawn(0, 0, 18);
  const pillars = Math.min(12, Math.max(4, Math.round(steps * 0.75)));
  for (let i = 0; i < pillars; i++) {
    const a = (i / pillars) * Math.PI * 2;
    b.box(Math.cos(a) * 16, 2, Math.sin(a) * 16, 3, 4, 3, c.detail);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    b.box(Math.cos(a) * 8, 0.5, Math.sin(a) * 8, 5, 1, 5, c.accent);
  }
  b.add('hazard', 0, 0.2, 0, { color: '#ff4d4d', w: 8, h: 0.4, d: 8 });
  return b.widen();
}

function tycoonWorld(prompt: string): World {
  const theme = pickTheme(prompt);
  const c = palette[theme];
  const { steps } = size(prompt);
  const b = new Builder(theme, 'tycoon', 'Build your business and earn progress');
  b.base(0, 0, 0, 50, 50, c.ground);
  b.spawn(0, 0, 12);
  const lots = Math.min(14, Math.max(5, Math.round(steps * 0.9)));
  for (let i = 0; i < lots; i++) {
    const row = Math.floor(i / 4),
      col = i % 4;
    b.box(-12 + col * 8, 1.5, -10 + row * 8, 6, 3, 6, i % 2 ? c.detail : c.accent);
  }
  b.add('goal', 0, 1.2, 0, { color: c.accent });
  for (let i = 0; i < 4; i++) b.coin(-14 + i * 9, 0, 16);
  return b.widen();
}

function escapeWorld(prompt: string): World {
  const theme = pickTheme(prompt);
  const c = palette[theme];
  const { steps } = size(prompt);
  const b = new Builder(theme, 'escape', 'Find the exit before the maze closes');
  b.base(0, 0, 0, 46, 46, c.ground);
  b.spawn(0, 0, 20);
  const walls = Math.min(18, Math.max(6, Math.round(steps * 1.1)));
  for (let i = 0; i < walls; i++) {
    const horizontal = i % 2 === 0;
    b.box(
      horizontal ? 0 : -18 + (i % 9) * 4,
      2,
      horizontal ? -16 + (i % 9) * 4 : 0,
      horizontal ? 30 : 1.2,
      4,
      horizontal ? 1.2 : 30,
      c.detail,
    );
  }
  b.add('goal', 0, 1.2, -20, { color: c.accent });
  b.add('hazard', 6, 0.2, 6, { color: '#ff4d4d', w: 4, h: 0.4, d: 4 });
  return b.widen();
}

function socialWorld(prompt: string): World {
  const theme = pickTheme(prompt);
  const c = palette[theme];
  const { steps } = size(prompt);
  const b = new Builder(theme, 'social', 'Hang out with friends');
  b.base(0, 0, 0, 56, 56, c.ground);
  b.spawn(0, 0, 14);
  const houses = Math.min(12, Math.max(4, Math.round(steps * 0.8)));
  for (let i = 0; i < houses; i++) {
    const a = (i / houses) * Math.PI * 2;
    b.box(Math.cos(a) * 17, 2, Math.sin(a) * 17, 6, 4, 6, i % 2 ? c.accent : c.detail);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.4;
    b.tree(Math.cos(a) * 24, 0, Math.sin(a) * 24, 5, c.detail);
  }
  b.box(0, 0.6, 0, 10, 1.2, 10, c.accent);
  return b.widen();
}

export interface Generated {
  title: string;
  category: Category;
  world: World;
  theme: Theme;
  mode: Mode;
  summary: string;
  parts: number;
}

const summaries: Record<Mode, string> = {
  parkour: 'a spiral obstacle course with springs, coins and a goal portal',
  collect: 'an open field of collectibles that unlocks a portal',
  race: 'a closed circuit of gates to pass in order',
  arena: 'a walled arena with cover pillars and a hazard floor',
  tycoon: 'buildable lots around a central hub',
  escape: 'a maze of walls with a hidden exit',
  social: 'a hangout village with a central plaza',
  soccer: 'a pitch with a ball and goals',
  fps: 'a first-person arena',
  tps: 'a third-person obstacle world',
};

export function generateWorld(prompt: string): Generated {
  const mode = pickMode(prompt);
  const world =
    mode === 'race'
      ? raceWorld(prompt)
      : mode === 'collect'
        ? collectWorld(prompt)
        : mode === 'arena' || mode === 'fps'
          ? arenaWorld(prompt)
          : mode === 'tycoon'
            ? tycoonWorld(prompt)
            : mode === 'escape'
              ? escapeWorld(prompt)
              : mode === 'social'
                ? socialWorld(prompt)
                : parkourWorld(prompt);
  const parts = world.objects.length;
  return {
    title: title(prompt),
    category: categories[mode],
    world,
    theme: world.theme,
    mode: world.mode,
    summary: `${summaries[mode]} in a ${world.theme.toLowerCase()} setting — ${parts} parts.`,
    parts,
  };
}
