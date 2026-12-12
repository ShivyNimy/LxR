export const categories = [
  'Adventure',
  'Roleplay',
  'Simulator',
  'Racing',
  'Obby',
  'Survival',
  'Sports',
  'Social',
  'FPS',
  'TPS',
  'Tycoon',
  'Arena',
  'Fighting',
  'Horror',
  'Exploration',
  'Sandbox',
] as const;
export type Category = (typeof categories)[number];

export const slots = ['top', 'bottom', 'head', 'face', 'back', 'animation'] as const;
export type Slot = (typeof slots)[number];
export const slotNames: Record<Slot, string> = {
  top: 'Tops',
  bottom: 'Bottoms',
  head: 'Headwear',
  face: 'Face',
  back: 'Back',
  animation: 'Animations',
};
export const styles = {
  hoodie: 'top',
  jacket: 'top',
  stripes: 'top',
  jersey: 'top',
  tee: 'top',
  jeans: 'bottom',
  shorts: 'bottom',
  cargo: 'bottom',
  cap: 'head',
  crown: 'head',
  headset: 'head',
  beanie: 'head',
  ears: 'head',
  shades: 'face',
  visor: 'face',
  glasses: 'face',
  wings: 'back',
  backpack: 'back',
  cape: 'back',
  hover: 'animation',
  dance: 'animation',
  robot: 'animation',
  bounce: 'animation',
} as const;
export type Style = keyof typeof styles;
export const hairStyles = ['Tousled', 'Bob', 'Spikes', 'Buns', 'Crop', 'None'] as const;
export const faces = ['Smile', 'Grin', 'Wink', 'Cool'] as const;

export interface Avatar {
  skin: string;
  hair: string;
  haircut: (typeof hairStyles)[number];
  expression: (typeof faces)[number];
  height: number;
  width: number;
  outfit: Partial<Record<Slot, number>>;
}
export const defaultAvatar: Avatar = {
  skin: '#ffbc77',
  hair: '#31231f',
  haircut: 'Tousled',
  expression: 'Smile',
  height: 1,
  width: 1,
  outfit: { top: 1, bottom: 2 },
};
export interface Person {
  id: number;
  username: string;
  display: string;
  avatar: Avatar;
  role: 'guest' | 'member' | 'guide' | 'official' | 'demo';
}
export interface Account extends Person {
  bio: string;
  joined: number;
}
export interface Profile extends Account {
  recent: string[];
  friends: Person[];
  followers: Person[];
  following: Person[];
}
export interface Item {
  rating?: number;
  votes?: number;
  id: number;
  name: string;
  style: Style;
  color: string;
  accent: string;
  creator: number;
  price: number;
  author: string;
  sales: number;
}
export const visibility = ['Public', 'Friends', 'Private'] as const;
export type Visibility = (typeof visibility)[number];
export interface Revision {
  version: number;
  title: string;
  notes: string;
  access: Visibility;
  created: number;
}
export interface Game {
  capacity: number;
  created: number;
  version: number;
  access: Visibility;
  icon: string;
  id: string;
  title: string;
  description: string;
  category: Category;
  cover: string;
  owner: number;
  author: string;
  updated: number;
  visits: number;
  trend: number;
  likes: number;
  dislikes: number;
  vote: -1 | 0 | 1;
  favorite: boolean;
  best: number;
  resumable: boolean;
}
export interface Transaction {
  id: number;
  item: number;
  name: string;
  asset?: number;
  kind: 'reward' | 'purchase' | 'refund' | 'sale' | 'reversal';
  amount: number;
  time: number;
  other: string;
}
export interface Notice {
  id: number;
  text: string;
  link: string;
  time: number;
  seen: number;
}
export interface Social {
  friends: Person[];
  incoming: Person[];
  outgoing: Person[];
  followers: Person[];
  following: Person[];
}
export interface PartyState {
  current?: {
    id: string;
    host: number;
    game: string | null;
    server: string | null;
    people: { id: number; display: string; accepted: number }[];
  };
  invites: { id: string; display: string }[];
}
export interface State extends Social {
  balance: { unlimited: boolean; credits: number; rewards: number };
  party: PartyState;
  blocked: Person[];
  preferences: import('./preferences').Preferences;
  me: Account;
  played: string[];
  games: Game[];
  recent: string[];
  items: Item[];
  inventory: number[];
  notices: Notice[];
}
export type RelationAction = 'request' | 'accept' | 'decline' | 'cancel' | 'remove' | 'follow' | 'unfollow';
export interface Presence {
  online: Record<number, string>;
  counts: Record<string, number>;
}
export interface PresenceUpdate {
  user: number;
  status: string | null;
  game?: string;
  count?: number;
}
export interface GameServer {
  id: string;
  label: string;
  players: Person[];
  capacity: number;
  private: boolean;
  owner?: number;
  friendsAllowed?: boolean;
  invite?: string;
}

export const kinds = [
  'block',
  'sphere',
  'cylinder',
  'terrain',
  'spawn',
  'coin',
  'goal',
  'checkpoint',
  'spring',
  'hazard',
  'tree',
  'rock',
  'gate',
  'prism',
  'wedge',
  'water',
  'mountain',
  'road',
  'mesh',
  'point',
  'spot',
] as const;
export type Kind = (typeof kinds)[number];
export const finishes = ['Matte', 'Metal', 'Glass', 'Glow', 'Mirror'] as const;
export const patterns = ['None', 'Grid', 'Brick', 'Wood', 'Waves'] as const;
export interface Surface {
  finish?: (typeof finishes)[number];
  pattern?: (typeof patterns)[number];
  opacity?: number;
  roughness?: number;
  metalness?: number;
  pixels?: string;
}
export interface Part {
  source?: number;
  physics?: { mass: number; bounce: number; friction: number; anchor?: string };
  parent?: string;
  surface?: Surface;
  vertices?: number[];
  intensity?: number;
  id: string;
  name: string;
  kind: Kind;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  angle: number;
  color: string;
  solid: boolean;
  script: string;
}
export const themes = [
  'Meadow',
  'Sky',
  'Neon',
  'Islands',
  'Sunset',
  'Volcano',
  'Night',
  'Stadium',
  'Sakura',
] as const;
export type Theme = (typeof themes)[number];
export const modes = [
  'parkour',
  'collect',
  'social',
  'race',
  'escape',
  'soccer',
  'fps',
  'tps',
  'tycoon',
  'arena',
] as const;
export type Mode = (typeof modes)[number];
export interface World {
  gravity?: number;
  capacity?: number;
  chat?: boolean;
  lighting?: { ambient: number; sun: number; shadows: boolean; cinematic: boolean };
  theme: Theme;
  mode: Mode;
  sky: string;
  objective: string;
  floor: number;
  objects: Part[];
}
export interface ProjectSummary {
  version: number;
  access: Visibility;
  id: string;
  title: string;
  category: Category;
  description: string;
  updated: number;
  published: boolean;
  cover: string;
}
export interface Project extends ProjectSummary {
  world: World;
}
export const emotes = ['Wave', 'Cheer', 'Dance'] as const;
export type Emote = (typeof emotes)[number];
export type Motion = 'idle' | 'walk' | 'run' | 'jump' | 'fall' | 'land' | 'use' | 'drive' | 'pose' | Emote;
export interface Inputs {
  emote?: Emote;
  x: number;
  z: number;
  jump: boolean;
  action: boolean;
  look?: number;
  tilt?: number;
}
export interface Position {
  x: number;
  y: number;
  z: number;
}
export interface PlayerState extends Position {
  music?: { time: number; notes: number[] };
  motion?: Motion;
  pose?: number[];
  pulse?: { time: number; length: number; yaw: number; pitch: number };
  id: number;
  yaw: number;
  vy: number;
  moving: boolean;
  grounded: boolean;
  score: number;
  checkpoint: string;
  vehicle: boolean;
  finished: boolean;
  collected: string[];
  message: string;
  seconds: number;
  speed: number;
}
export type SavedRun = Pick<PlayerState, 'checkpoint' | 'score' | 'collected' | 'speed' | 'seconds'>;
export interface PropState extends Position {
  id: string;
  color: string;
  q?: number[];
}
export interface Snapshot {
  props?: PropState[];
  players: PlayerState[];
  ball?: Position;
  ghost?: Position;
  time: number;
}
export interface SessionInfo {
  room: GameServer;
  world: World;
  snapshot: Snapshot;
}
export interface ChatMessage {
  from: number;
  name: string;
  text: string;
}
