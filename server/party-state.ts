import type { Store } from './store';
import type { PartyState } from '../shared/types';
export const partyTables = `
CREATE TABLE IF NOT EXISTS parties(id TEXT PRIMARY KEY,host INTEGER UNIQUE NOT NULL REFERENCES users(id),server TEXT REFERENCES servers(id) ON DELETE SET NULL);
CREATE TABLE IF NOT EXISTS partyMembers(party TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,user INTEGER NOT NULL REFERENCES users(id),accepted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(party,user));
CREATE UNIQUE INDEX IF NOT EXISTS one_party ON partyMembers(user) WHERE accepted=1;
`;
export function partyState(store: Store, user: number): PartyState {
  const current = store.one<{ id: string; host: number; server: string | null; game: string | null }>(
    `SELECT p.id,p.host,p.server,s.game FROM parties p JOIN partyMembers m ON p.id=m.party LEFT JOIN servers s ON s.id=p.server WHERE m.user=? AND m.accepted=1`,
    user,
  );
  return {
    invites: store.all(
      `SELECT p.id,u.display FROM parties p JOIN partyMembers m ON p.id=m.party JOIN users u ON u.id=p.host WHERE m.user=? AND m.accepted=0`,
      user,
    ),
    current: current && {
      ...current,
      people: store.all(
        `SELECT m.user AS id,u.display,m.accepted FROM partyMembers m JOIN users u ON u.id=m.user WHERE m.party=?`,
        current.id,
      ),
    },
  };
}
