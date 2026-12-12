import type { Router } from 'express';
import { z } from 'zod';
import { assetSchema } from '../shared/assets';
import { check, Store } from './store';
import { Limits } from './security';
import { text } from './validation';

const number = z.coerce.number().int().positive();
export function assets(app: Router, store: Store) {
  const limits = new Limits();
  app.get('/assets', (req, res) => {
    const q = z
      .string()
      .max(70)
      .parse(req.query.q ?? '');
    const kind = z
      .string()
      .max(16)
      .parse(req.query.kind ?? '');
    const offset = z.coerce
      .number()
      .int()
      .min(0)
      .max(1e6)
      .parse(req.query.offset ?? 0);
    const rows = store.all(
      `SELECT i.id,i.name,i.creator,u.display AS author,i.price,a.kind,COALESCE(r.rating,0) rating,COALESCE(r.votes,0) votes,
   (SELECT count(*) FROM inventory WHERE item=i.id) sales
   FROM assets a JOIN items i ON a.item=i.id JOIN users u ON i.creator=u.id
   LEFT JOIN (SELECT item,round(avg(score),1) rating,count(*) votes FROM ratings GROUP BY item) r ON r.item=i.id
   WHERE (?='' OR a.kind=?) AND instr(lower(i.name||' '||u.display),lower(?))>0
   AND (?=0 OR i.creator=? OR i.id IN(SELECT item FROM inventory WHERE user=?))
   ORDER BY i.id DESC LIMIT 24 OFFSET ?`,
      kind,
      kind,
      q,
      Number(req.query.owned === '1'),
      req.user,
      req.user,
      offset,
    );
    res.json(rows);
  });
  app.get('/assets/:item', (req, res) => {
    const item = number.parse(req.params.item);
    const row = store.one<{ data: string }>('SELECT data FROM assets WHERE item=?', item);
    check(row, 'Asset unavailable.', 404);
    res.json(JSON.parse(row.data));
  });
  app.post('/assets', (req, res) => {
    limits.check('assets:' + req.user, 12);
    const { asset, name, price } = z
      .object({ asset: assetSchema, name: text(40), price: z.number().int().min(1).max(100000) })
      .strict()
      .parse(req.body);
    const data = JSON.stringify(asset);
    check(Buffer.byteLength(data) < 200000, 'Asset exceeds 200 KB.');
    const id = store.atomic(() => {
      const key = store.run(
        "INSERT INTO items(name,style,color,accent,price,creator) VALUES(?,'asset','#448aff','#ffffff',?,?)",
        name,
        price,
        req.user,
      ).lastInsertRowid;
      store.run('INSERT INTO assets VALUES(?,?,?)', key, asset.kind, data);
      return key;
    });
    res.json({ id });
  });
  app.post('/items/:item/rating', (req, res) => {
    const item = number.parse(req.params.item),
      score = z.number().int().min(1).max(5).parse(req.body.score);
    check(
      store.one('SELECT 1 FROM inventory WHERE user=? AND item=?', req.user, item),
      'Only purchasers can rate an item.',
      403,
    );
    store.run(
      'INSERT INTO ratings VALUES(?,?,?) ON CONFLICT(user,item) DO UPDATE SET score=excluded.score',
      req.user,
      item,
      score,
    );
    res.json({ ok: true });
  });
}
