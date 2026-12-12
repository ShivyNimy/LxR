import { z } from 'zod';
import { categories, faces, hairStyles, slots, styles } from '../shared/types';
import { worldSchema } from '../shared/validation';
export { worldSchema } from '../shared/validation';

export const text = (n: number) => z.string().trim().min(1).max(n);
export const username = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_]{3,24}$/, 'Use 3–24 letters, numbers or underscores.');
export const password = z.string().min(8, 'Use at least 8 characters.').max(128);
export const credentials = z.object({ username, password });
const color = z.string().regex(/^#[a-f\d]{6}$/i);
const size = z.number().min(0.8).max(1.2);
export const avatarSchema = z.object({
  skin: color,
  hair: color,
  haircut: z.enum(hairStyles),
  expression: z.enum(faces),
  height: size,
  width: size,
  outfit: z.partialRecord(z.enum(slots), z.number().int().positive()),
});
export const itemSchema = z.object({
  name: text(40),
  style: z.enum(Object.keys(styles) as (keyof typeof styles)[]),
  color,
  accent: color,
  price: z.number().int().min(1).max(100000),
});
export const projectSchema = z.object({
  title: text(60),
  description: z.string().trim().max(800),
  category: z.enum(categories),
  world: worldSchema,
});
