import { z } from 'zod';
import { meshSchema, partSchema, surfaceSchema } from './validation';
import { makePart } from './worlds';
import type { Part, Position } from './types';

export const assetKinds = ['Model', 'Material', 'Texture', 'Environment', 'Animation', 'Audio'] as const;
const color = z.string().regex(/^#[a-f\d]{6}$/i);
const rgb = z.string().regex(/^[a-f\d]{384}$/i);
const component = partSchema
  .omit({ parent: true, physics: true, source: true, script: true })
  .strict()
  .refine(
    (p) =>
      [
        'block',
        'road',
        'mountain',
        'tree',
        'rock',
        'sphere',
        'cylinder',
        'wedge',
        'water',
        'terrain',
        'mesh',
      ].includes(p.kind) && (p.kind === 'mesh') === !!p.vertices,
    'Use decorative components only.',
  );
// Closed data formats. The server never executes or serves a submitted file.
export const assetSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('Model'),
      vertices: meshSchema,
      size: z.array(z.number().min(0.01).max(30)).length(3),
      color,
    })
    .strict(),
  z.object({ kind: z.literal('Environment'), parts: z.array(component).min(1).max(40) }).strict(),
  z.object({ kind: z.literal('Material'), color, surface: surfaceSchema }).strict(),
  z.object({ kind: z.literal('Texture'), pixels: rgb }).strict(),
  z
    .object({ kind: z.literal('Animation'), pose: z.array(z.number().int().min(-30).max(30)).length(3) })
    .strict(),
  z
    .object({ kind: z.literal('Audio'), notes: z.array(z.number().int().min(60).max(2000)).min(1).max(16) })
    .strict(),
]);
export type Asset = z.infer<typeof assetSchema>;
export interface Listing {
  id: number;
  name: string;
  kind: Asset['kind'];
  price: number;
  creator: number;
  author: string;
  rating: number;
  votes: number;
  sales: number;
}
export function materialize(asset: Asset, pos: Position, id: () => string, source?: number): Part[] {
  const { x, y, z } = pos;
  if (asset.kind === 'Environment') {
    const origin = asset.parts[0],
      root = id();
    return asset.parts.map((o, index) => ({
      ...o,
      id: index ? id() : root,
      parent: index ? root : undefined,
      source,
      x: x + o.x - origin.x,
      y: y + o.y - origin.y + origin.h / 2,
      z: z + o.z - origin.z,
      script: '',
    }));
  }
  const o = makePart(asset.kind === 'Model' ? 'mesh' : 'block', id(), x, y, z);
  o.source = source;
  switch (asset.kind) {
    case 'Model':
      o.vertices = asset.vertices;
      [o.w, o.h, o.d] = asset.size;
      o.color = asset.color;
      break;
    case 'Material':
      o.color = asset.color;
      o.surface = asset.surface;
      break;
    case 'Texture':
      o.color = '#ffffff';
      o.surface = { pixels: asset.pixels };
      break;
    case 'Animation':
      o.script = 'pose ' + asset.pose.join(' ');
      break;
    case 'Audio':
      o.script = 'music ' + asset.notes.join(' ');
      break;
  }
  o.y += o.h / 2;
  return [o];
}
