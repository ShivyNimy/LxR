import { validHierarchy } from './hierarchy';
import { z } from 'zod';
import { kinds, modes, themes, finishes, patterns } from './types';
import { compile } from './script';
import { maxTriangles } from './geometry';
const text = (n: number) => z.string().trim().min(1).max(n);
const ratio = z.number().min(0).max(1);
export const meshSchema = z
  .array(z.number().min(-0.5).max(0.5))
  .min(9)
  .max(maxTriangles * 9)
  .refine((a) => a.length % 9 === 0, 'Incomplete mesh faces.');
export const surfaceSchema = z
  .object({
    finish: z.enum(finishes).optional(),
    pattern: z.enum(patterns).optional(),
    opacity: ratio.optional(),
    metalness: ratio.optional(),
    roughness: ratio.optional(),
    pixels: z
      .string()
      .regex(/^[a-f0-9]{384}$/i)
      .optional(),
  })
  .strict();
const color = z.string().regex(/^#[a-f\d]{6}$/i);
const dimension = z.number().min(0.01).max(300);
const coord = z.number().min(-500).max(500);
export const partSchema = z.object({
  source: z.number().int().positive().optional(),
  physics: z
    .object({
      mass: z.number().min(0.1).max(100),
      bounce: ratio,
      friction: ratio,
      anchor: z.string().max(48).optional(),
    })
    .optional(),
  parent: z.string().max(48).optional(),
  surface: surfaceSchema.optional(),
  vertices: meshSchema.optional(),
  intensity: z.number().min(0).max(400).optional(),
  id: z.string().regex(/^[\w-]{1,48}$/),
  name: text(48),
  kind: z.enum(kinds),
  color,
  x: coord,
  y: coord,
  z: coord,
  w: dimension,
  h: dimension,
  d: dimension,
  angle: z.number().min(-360).max(360),
  solid: z.boolean(),
  script: z
    .string()
    .max(2048)
    .superRefine((s, ctx) => {
      try {
        compile(s);
      } catch (e) {
        ctx.addIssue({ code: 'custom', message: (e as Error).message });
      }
    }),
});
export const worldSchema = z
  .object({
    capacity: z.number().int().min(1).max(12).optional(),
    chat: z.boolean().optional(),
    gravity: z.number().min(2).max(70).optional(),
    lighting: z
      .object({
        ambient: z.number().min(0).max(4),
        sun: z.number().min(0).max(6),
        shadows: z.boolean(),
        cinematic: z.boolean(),
      })
      .optional(),
    theme: z.enum(themes),
    mode: z.enum(modes),
    sky: color,
    objective: text(120),
    floor: coord,
    objects: z.array(partSchema).min(1).max(500),
  })
  .refine((w) => w.objects.filter((o) => o.physics).length <= 32, 'Limit: 32 dynamic parts.')
  .refine((w) => w.objects.filter((o) => o.script.trim()).length <= 64, 'Limit: 64 scripts per scene.')
  .refine(
    (w) =>
      w.objects.every(
        (o) =>
          !o.physics ||
          (['sphere', 'block', 'cylinder'].includes(o.kind) &&
            Math.min(o.h, o.w, o.d) >= 0.1 &&
            Math.max(o.h, o.w, o.d) <= 30 &&
            (!o.physics.anchor || w.objects.some((a) => a.id === o.physics?.anchor && a !== o))),
      ),
    'Check rigid bodies: size 0.1–30 and a valid anchor required.',
  )
  .refine((w) => validHierarchy(w.objects), 'Invalid parent or depth over 12.')
  .refine(
    (w) => w.objects.filter((p) => p.kind === 'spot' || p.kind === 'point').length <= 8,
    'Limit: 8 local lights.',
  )
  .refine((w) => w.objects.every((p) => (p.kind === 'mesh') === !!p.vertices), 'A mesh needs geometry.')
  .refine(
    (w) => w.objects.reduce((n, p) => n + (p.vertices?.length ?? 0), 0) <= 36000,
    'Scene limit: 4000 custom triangles.',
  )
  .refine((w) => w.objects.some((p) => p.kind === 'spawn'), 'Insert a spawn before saving.')
  .refine(
    (w) => new Set(w.objects.map((p) => p.id)).size === w.objects.length,
    'Each part must have a unique ID.',
  );
