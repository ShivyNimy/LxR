import type { Router } from 'express';
import { z } from 'zod';
import { check, Store } from './store';
import type { Rooms } from './rooms';
import { Limits } from './security';

const clean = z
  .string()
  .max(600)
  .transform((s) => s.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim())
  .pipe(z.string().min(1));
export function safety(app: Router, store: Store, rooms: Rooms) {
  const limits = new Limits();
  app.param('peer', (req, _res, next, value) => {
    const other = z.coerce.number().int().positive().parse(value);
    check(other !== req.user && store.account(other).role !== 'guide', 'Choose another player.');
    next();
  });
  app.post('/safety/:peer', (req, res) => {
    const user = req.user,
      other = Number(req.params.peer);
    limits.check('safety:' + user, 20);
    const { action, reason } = z
      .object({ action: z.enum(['block', 'unblock', 'report']), reason: clean.optional() })
      .parse(req.body);
    if (action === 'report') {
      check(reason, 'Tell us what happened.');
      store.run(
        'INSERT INTO reports(reporter,target,reason,created) VALUES(?,?,?,?)',
        user,
        other,
        reason,
        Date.now(),
      );
    } else if (action === 'unblock') store.run('DELETE FROM blocks WHERE user=? AND target=?', user, other);
    else {
      store.atomic(() => {
        store.run('INSERT OR IGNORE INTO blocks VALUES(?,?)', user, other);
        store.run(
          'DELETE FROM friends WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)',
          user,
          other,
          other,
          user,
        );
        store.run(
          'DELETE FROM follows WHERE (follower=? AND target=?) OR (follower=? AND target=?)',
          user,
          other,
          other,
          user,
        );
        store.run(
          'DELETE FROM partyMembers WHERE user=? AND party IN (SELECT id FROM parties WHERE host=?)',
          other,
          user,
        );
        store.run(
          'DELETE FROM partyMembers WHERE user=? AND party IN (SELECT id FROM parties WHERE host=?)',
          user,
          other,
        );
      });
      rooms.recheck(user, other);
      rooms.refresh(other);
    }
    res.json({ ok: true });
  });
  app.all('/messages/:peer', (req, res) => {
    const user = req.user,
      other = Number(req.params.peer);
    check(
      !store.blocked(user, other) && store.friendship(user, other)?.accepted,
      'Messages are limited to friends.',
      403,
    );
    if (req.method === 'GET') {
      res.json(
        store
          .all(
            'SELECT id,sender,text,created FROM messages WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?) ORDER BY id DESC LIMIT 80',
            user,
            other,
            other,
            user,
          )
          .reverse(),
      );
      return;
    }
    check(req.method === 'POST', 'Invalid method.', 405);
    check(
      store.settings(other).allowMessages && store.settings(user).allowMessages,
      'Messages disabled by privacy settings.',
      403,
    );
    limits.check('messages:' + user, 8, 10000);
    const text = clean.parse(req.body.text);
    store.atomic(() => {
      store.run(
        'INSERT INTO messages(sender,recipient,text,created) VALUES(?,?,?,?)',
        user,
        other,
        text,
        Date.now(),
      );
      store.notice(
        other,
        store.account(user).display + ' sent you a message.',
        `/friends?tab=Messages&with=${user}`,
      );
    });
    rooms.refresh(other);
    rooms.refresh(user);
    res.json({ ok: true });
  });
}
