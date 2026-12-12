import { z } from 'zod';
import { check, Store, token } from './store';
import type { Rooms } from './rooms';
import { partyState } from './party-state';
import { published } from './packages';

export function updateParty(store: Store, rooms: Rooms, user: number, input: unknown) {
  const { action, other, party, game } = z
    .object({
      action: z.enum(['create', 'invite', 'accept', 'decline', 'leave', 'start']),
      other: z.number().int().positive().optional(),
      party: z.string().max(50).optional(),
      game: z.string().max(50).optional(),
    })
    .parse(input);
  const { current: p, invites } = partyState(store, user);
  const changed = new Set([user]);
  let close: string | undefined;
  store.atomic(() => {
    if (action === 'create') {
      check(!p, 'Leave your current party first.');
      const id = token(12);
      store.run('INSERT INTO parties(id,host) VALUES(?,?)', id, user);
      store.run('INSERT INTO partyMembers VALUES(?,?,1)', id, user);
      return;
    }
    if (action === 'accept' || action === 'decline') {
      check(party && invites.some((i) => i.id === party), 'Invitation expired.');
      const host = store.one<{ host: number }>('SELECT host FROM parties WHERE id=?', party)!.host;
      changed.add(host);
      if (action === 'accept') {
        check(!p, 'Leave your current party first.');
        check(store.friendship(user, host)?.accepted, 'You must be friends with the party host.');
        store.run('UPDATE partyMembers SET accepted=1 WHERE party=? AND user=?', party, user);
      } else store.run('DELETE FROM partyMembers WHERE party=? AND user=?', party, user);
      for (const m of store.all<{ user: number }>('SELECT user FROM partyMembers WHERE party=?', party))
        changed.add(m.user);
      return;
    }
    check(p, 'Create a party first.');
    for (const m of p.people) changed.add(m.id);
    if (action === 'leave' && p.host !== user) {
      store.run('DELETE FROM partyMembers WHERE user=? AND party=?', user, p.id);
      return;
    }
    check(p.host === user, 'Only the host can do that.', 403);
    if (action === 'invite') {
      check(
        other && store.friendship(user, other)?.accepted && store.account(other).role !== 'guide',
        'Choose a human friend.',
      );
      check(store.settings(other).allowInvites, 'Party invitations disabled.');
      check(!p.people.some((m) => m.id === other) && p.people.length < 12, 'Party full or already invited.');
      store.run('INSERT INTO partyMembers VALUES(?,?,0)', p.id, other);
      changed.add(other);
      store.notice(other, `${store.account(user).display} invited you to a party.`, '/friends?tab=Party');
      return;
    }
    if (p.server) {
      close = p.server;
      store.run('DELETE FROM servers WHERE id=?', p.server);
    }
    if (action === 'leave') {
      store.run('DELETE FROM parties WHERE id=?', p.id);
      return;
    }
    check(
      game && p.people.filter((m) => m.accepted).every((m) => store.access(m.id, game)),
      'Choose a game that all members can join.',
    );
    check(
      p.people.length <= (published(store, game).world.capacity ?? 12),
      'This game is too small for your party.',
    );
    const server = 'party-' + token(12);
    store.run(
      'INSERT INTO servers VALUES(?,?,?,?,0,?)',
      server,
      game,
      user,
      'Party · ' + store.account(user).display,
      token(),
    );
    store.run('UPDATE parties SET server=? WHERE id=?', server, p.id);
    for (const m of p.people)
      if (m.accepted && m.id !== user)
        store.notice(m.id, 'Your party started a game.', `/play/${game}?server=${server}`);
  });
  if (close) rooms.stop(close);
  if (action === 'leave' && p?.server) rooms.eject(user, p.server);
  changed.forEach((id) => rooms.refresh(id));
  return partyState(store, user);
}
