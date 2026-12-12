import { defaultAvatar, type Avatar, type Category, type Style } from './types';

// Starter creators also act as in-world guides; they have no login credentials.
export const guides: { name: string; game: string; avatar: Avatar }[] = [
  {
    name: 'KaiNova',
    game: 'drift',
    avatar: {
      ...defaultAvatar,
      skin: '#f9b565',
      hair: '#201e25',
      haircut: 'Spikes',
      outfit: { top: 7, bottom: 2, face: 10 },
    },
  },
  {
    name: 'Luna',
    game: 'pets',
    avatar: {
      ...defaultAvatar,
      skin: '#ffcca3',
      hair: '#e888b2',
      haircut: 'Buns',
      expression: 'Wink',
      outfit: { top: 9, bottom: 6, head: 12 },
    },
  },
  {
    name: 'Blitz',
    game: 'aura',
    avatar: {
      ...defaultAvatar,
      skin: '#dc9351',
      hair: '#eeeafd',
      haircut: 'Spikes',
      expression: 'Grin',
      outfit: { top: 8, bottom: 2, face: 16 },
    },
  },
  {
    name: 'Mochi',
    game: 'tower',
    avatar: { ...defaultAvatar, hair: '#642c1c', haircut: 'Bob', outfit: { top: 4, bottom: 6, head: 14 } },
  },
  {
    name: 'Ryder',
    game: 'sky',
    avatar: { ...defaultAvatar, skin: '#fcc37e', hair: '#5e321c', outfit: { top: 4, bottom: 2, head: 5 } },
  },
];

// Launch catalog. The starting totals describe sample history, not concurrent sessions.
// Two clearly-labelled demo accounts so a brand-new player can see how friends
// and messaging look without being claimed by five fake strangers.
export const demos = [200, 201];
export const demoPeople: { name: string; display: string; bio: string; game: string }[] = [
  {
    name: 'demo_aria',
    display: 'Aria',
    bio: 'Demo account · explore how LXR profiles and DMs look.',
    game: 'sky',
  },
  {
    name: 'demo_kit',
    display: 'Kit',
    bio: 'Demo account · add real friends to replace this one.',
    game: 'drift',
  },
];
// Official worlds sit under the platform's own creator account so they read
// "By LXR" rather than the name of the automated in-world guide.
export const official = 100;
export const launch: {
  id: string;
  title: string;
  category: Category;
  author: number;
  visits: number;
  rating: number;
  trend: number;
  description: string;
}[] = [
  {
    id: 'aura',
    title: 'Aura Legends',
    category: 'Adventure',
    author: official,
    visits: 38400,
    rating: 98,
    trend: 92,
    description:
      'Master the energy of the floating shrine. Dash through the cherry groves, gather every power orb and build up your speed. Can you find the last one? ',
  },
  {
    id: 'palm',
    title: 'Palm Bay RP',
    category: 'Roleplay',
    author: official,
    visits: 24100,
    rating: 95,
    trend: 71,
    description:
      'Move into a villa, take the convertible for a spin and explore the coast with friends. Palm Bay is your open-world seaside hangout.',
  },
  {
    id: 'pets',
    title: 'Pet Paradise',
    category: 'Simulator',
    author: official,
    visits: 56700,
    rating: 97,
    trend: 86,
    description:
      'Hatch a crew of tiny cube pets! Collect golden treats around the meadows and unlock new friends to follow you on your adventure.',
  },
  {
    id: 'drift',
    title: 'Neon Drift',
    category: 'Racing',
    author: official,
    visits: 18900,
    rating: 96,
    trend: 98,
    description:
      'Slide through the neon district at midnight. Race through every light gate in order and beat your friends to the finish line.',
  },
  {
    id: 'tower',
    title: 'Tower Rush',
    category: 'Obby',
    author: official,
    visits: 32500,
    rating: 94,
    trend: 83,
    description:
      'One rainbow tower. A dizzying climb above the clouds. Jump the gaps and hit the checkpoint flags on your way to the golden portal.',
  },
  {
    id: 'pirate',
    title: 'Pirate Odyssey',
    category: 'Adventure',
    author: official,
    visits: 42800,
    rating: 96,
    trend: 88,
    description:
      'Follow the glittering trail from a stranded ship to the farthest islands. Cross rickety bridges and find all the scattered treasure.',
  },
  {
    id: 'manor',
    title: 'Midnight Manor',
    category: 'Survival',
    author: official,
    visits: 22700,
    rating: 97,
    trend: 97,
    description:
      'Someone left the lights on. Gather all six keys in the maze of rooms before the shadow catches you. Getting caught costs you a key.',
  },
  {
    id: 'goals',
    title: 'Goal Rush',
    category: 'Sports',
    author: official,
    visits: 14600,
    rating: 93,
    trend: 69,
    description:
      'Race to the ball in a packed stadium. Play on your own or with friends and shoot into either goal. First to three wins!',
  },
  {
    id: 'dragon',
    title: 'Dragon Peaks',
    category: 'Survival',
    author: official,
    visits: 29100,
    rating: 98,
    trend: 87,
    description:
      'Climb the broken basalt path to the dragon’s lair. Stay off the lava, use the spring pads and reach the final portal.',
  },
  {
    id: 'prism',
    title: 'Prism Rush',
    category: 'FPS',
    visits: 0,
    rating: 0,
    author: official,
    trend: 0,
    description:
      'Explore the midnight court in first person. Light up nine floating prisms with color pulses and beat your best time. Find a clear view from the ramps or slip behind the walls.',
  },
  {
    id: 'sky',
    title: 'Skybound Isles',
    category: 'Adventure',
    author: official,
    visits: 86500,
    rating: 98,
    trend: 100,
    description:
      'Leap between islands in the sky, collect crystal coins and discover the ancient portal. Look for the flags to save your progress, and bring friends along for the climb.',
  },
];
export const featured = ['sky', 'drift', 'pirate', 'dragon'];

// Item ids are stable: saved outfits reference them.
export const stock: [string, Style, string, string, number, number][] = [
  ['Skyline Hoodie', 'hoodie', '#3169ee', '#e6efff', 0, 5],
  ['Classic Denim', 'jeans', '#24304b', '#f1f5ff', 0, 5],
  ['Cloud White', 'tee', '#f8fafc', '#262833', 0, 1],
  ['Tangerine', 'hoodie', '#ff852f', '#fff9e7', 0, 5],
  ['Circuit Cap', 'cap', '#1960f8', '#ecf3ff', 0, 1],
  ['Faded Denim', 'jeans', '#5389bc', '#faf8ff', 0, 4],
  ['Street Racer', 'jacket', '#272739', '#fa4338', 85, 1],
  ['Cosmic Current', 'jacket', '#5027a9', '#8bf8ff', 145, 3],
  ['Strawberry Milk', 'stripes', '#fe81bc', '#fffdec', 75, 2],
  ['Midnight Shades', 'shades', '#17182b', '#303054', 80, 1],
  ['Celestial Wings', 'wings', '#f9f9ff', '#8bbcff', 650, 5],
  ['Kitty Beats', 'ears', '#ff8ab8', '#fef0f2', 120, 2],
  ['Royal Crown', 'crown', '#ffc74a', '#f34159', 350, 5],
  ['Citrus Beanie', 'beanie', '#fb942d', '#fff3c9', 60, 4],
  ['Floating Idle', 'hover', '#705bff', '#56d5fe', 150, 3],
  ['Solar Visor', 'visor', '#45278e', '#3ae4ff', 180, 3],
  ['Bass Boost', 'headset', '#272638', '#2dacfa', 135, 1],
  ['City Cargo', 'cargo', '#424a43', '#20232f', 65, 1],
  ['Cherry Pack', 'backpack', '#ea5757', '#fff3b0', 95, 2],
  ['Victory Dance', 'dance', '#fbbe55', '#ffc677', 90, 4],
  ['Emerald FC', 'jersey', '#129570', '#f9f8e6', 55, 3],
  ['Polar Shorts', 'shorts', '#faf2ff', '#25252f', 45, 4],
  ['Scholar Frames', 'glasses', '#382834', '#e4f3ff', 35, 2],
  ['Dragon Cape', 'cape', '#de2c30', '#f8b446', 170, 5],
  ['Bot Walk', 'robot', '#34afd7', '#8df5ff', 95, 1],
  ['Violet Skies', 'wings', '#673ac0', '#f4a4fd', 520, 2],
  ['Bouncy Steps', 'bounce', '#57b18a', '#fff6b6', 95, 2],
  ['Checkered Tee', 'stripes', '#313135', '#f6f7fe', 0, 3],
  ['First Steps', 'bounce', '#628afe', '#ffd649', 0, 1],
  ['Scout Pack', 'backpack', '#618ee8', '#d4f2ff', 0, 2],
  ['Indigo Frames', 'glasses', '#4248ca', '#ffe8b3', 0, 5],
];
