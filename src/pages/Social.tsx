import { Messages, Safety } from '../components/Messages';
import { Party } from '../components/Party';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Check, Copy, Heart, Pencil, Play, Search, UserMinus, UserPlus, UsersRound, X } from 'lucide-react';
import type { Person, Profile, RelationAction } from '../../shared/types';
import { useApp, useDebounce, useLoad } from '../client';
import {
  date,
  Empty,
  Filter,
  Loading,
  Modal,
  PageTitle,
  SectionLink,
  Tabs,
  useTitle,
} from '../components/common';
import { getGames, Rail } from '../components/Games';
import { Portrait } from '../components/Portrait';

function Relationship({ person, full = false }: { person: Person; full?: boolean }) {
  const { state, mutate, presence } = useApp();
  const id = person.id;
  const [remove, setRemove] = useState(false);
  if (state.me.id === id)
    return (
      <Link className="btn" to="/settings">
        <Pencil size={16} /> Edit profile
      </Link>
    );
  const inList = (people: Person[]) => people.some((p) => p.id === id);
  const change = (action: RelationAction) =>
    mutate(
      `/social/${id}`,
      { action },
      {
        request: person.role === 'guide' ? 'Friend added' : 'Request sent',
        accept: 'You’re now friends',
        decline: 'Request declined',
        cancel: 'Request canceled',
        remove: 'Friend removed',
        follow: 'Following ' + person.display,
        unfollow: 'Unfollowed ' + person.display,
      }[action],
    );
  const game = presence.online[id];
  const friend = inList(state.friends),
    following = inList(state.following);
  return (
    <div className="row relation wrap">
      {friend && person.role !== 'guide' && person.role !== 'official' && (
        <Link to={`/friends?tab=Messages&with=${id}`} className="btn small">
          Message
        </Link>
      )}
      {friend && game && (
        <Link to={`/play/${game}?friend=${id}`} className="btn small primary">
          <Play size={14} fill="currentColor" /> Join
        </Link>
      )}
      {friend ? (
        <button className="btn small" onClick={() => setRemove(true)}>
          <Check size={16} />
          Friends
        </button>
      ) : inList(state.incoming) ? (
        <>
          <button className="btn small primary" onClick={() => change('accept')}>
            Accept
          </button>
          <button className="btn small" onClick={() => change('decline')}>
            Decline
          </button>
        </>
      ) : inList(state.outgoing) ? (
        <button className="btn small" onClick={() => change('cancel')}>
          <X size={15} />
          Cancel request
        </button>
      ) : (
        <button className="btn small primary" onClick={() => change('request')}>
          <UserPlus size={16} />
          Add friend
        </button>
      )}
      {full && (
        <button className="btn small" onClick={() => change(following ? 'unfollow' : 'follow')}>
          <Heart size={16} fill={following ? 'currentColor' : 'none'} />
          {following ? 'Following' : 'Follow'}
        </button>
      )}
      {remove && (
        <Modal title="Remove friend?" close={() => setRemove(false)}>
          <div className="stack">
            <p className="muted">
              {person.display} will no longer be able to join your friends-only servers.
            </p>
            <button
              className="btn danger"
              onClick={() => {
                change('remove');
                setRemove(false);
              }}
            >
              <UserMinus size={17} /> Remove friend
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
function Status({ p }: { p: Person }) {
  const { state, presence } = useApp();
  const game = state.games.find((g) => g.id === presence.online[p.id]);
  return (
    <span className="player-status">
      {p.id in presence.online && <i />}
      {game?.title ?? (p.id in presence.online ? 'Online' : 'Offline')}
      {p.role === 'guide' ? ' · Guide' : p.role === 'official' ? ' · LXR' : ''}
    </span>
  );
}
export function PeopleGrid({ people }: { people: Person[] }) {
  const { presence } = useApp();
  return (
    <div className="people-grid">
      {people.map((p) => (
        <div key={p.id} className="panel person-card">
          <Link className="row" to={'/profile/' + p.id}>
            <Portrait person={p} size={58} online={p.id in presence.online} />
            <div>
              <h3>{p.display}</h3>
              <small>@{p.username}</small>
              <Status p={p} />
            </div>
          </Link>
          <Relationship person={p} />
        </div>
      ))}
    </div>
  );
}
export function Friends() {
  const { state, presence } = useApp();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const delayed = useDebounce(query);
  const tab = params.get('tab') ?? 'Friends';
  const find = tab === 'Find';
  useTitle('Friends');
  const { data, error } = useLoad<Person[]>(
    find ? '/people?q=' + encodeURIComponent(delayed.trim().slice(0, 60)) : null,
  );
  const results =
    tab === 'Requests'
      ? state.incoming
      : tab === 'Following'
        ? state.following
        : tab === 'Followers'
          ? state.followers
          : find
            ? data
            : state.friends;
  const filter = (p: Person) =>
    !query || find || (p.username + ' ' + p.display).toLowerCase().includes(query.toLowerCase());
  const shown = results
    ?.filter(filter)
    .sort(
      (a, b) =>
        Number(b.id in presence.online) - Number(a.id in presence.online) ||
        Number(a.role === 'guide') - Number(b.role === 'guide'),
    );
  const pending = state.outgoing.filter(filter);
  return (
    <>
      <PageTitle title="Friends">
        {tab !== 'Party' && tab !== 'Messages' && (
          <Filter
            value={query}
            onChange={setQuery}
            placeholder={find ? 'Find players by username' : 'Filter people'}
          />
        )}
      </PageTitle>
      <Tabs
        tabs={['Friends', 'Requests', 'Messages', 'Followers', 'Following', 'Party', 'Find']}
        value={tab}
        onChange={(t) => {
          setParams({ tab: t });
          setQuery('');
        }}
      />
      {tab === 'Requests' && <h3 className="section-heading">Incoming ({state.incoming.length})</h3>}
      {tab === 'Messages' ? (
        <Messages />
      ) : tab === 'Party' ? (
        <Party />
      ) : !shown ? (
        <Loading error={error} />
      ) : shown.length ? (
        <PeopleGrid people={shown} />
      ) : (
        <Empty
          icon={find ? Search : UsersRound}
          title={
            find || query
              ? 'No players found'
              : tab === 'Requests'
                ? 'No incoming requests'
                : `No ${tab.toLowerCase()} yet`
          }
        >
          {!find && (
            <button
              className="btn"
              onClick={() => {
                setParams({ tab: 'Find' });
                setQuery('');
              }}
            >
              Find people
            </button>
          )}
        </Empty>
      )}
      {tab === 'Requests' && pending.length > 0 && (
        <section className="section-block">
          <h3 className="section-heading">Sent ({pending.length})</h3>
          <PeopleGrid people={pending} />
        </section>
      )}
    </>
  );
}
export function UserProfile() {
  const { id } = useParams();
  const { state, presence, copy } = useApp();
  const [group, setGroup] = useState<'friends' | 'followers' | 'following'>();
  const version = state.friends.length + state.following.length * 10000 + state.followers.length * 1000000;
  const { data: p, error } = useLoad<Profile>('/profiles/' + id, version);
  useTitle(p?.display ?? 'Profile');
  if (!p) return <Loading error={error} />;
  const mine = p.id === state.me.id;
  const games = state.games.filter((g) => g.owner === p.id);
  return (
    <>
      <div className="panel profile-top">
        <div className="profile-banner" />
        <div className="profile-details row wrap">
          <Portrait person={p} size={118} online={p.id in presence.online} />
          <div className="grow">
            <div className="row wrap">
              <h1>{p.display}</h1>
              <button
                className="icon-btn"
                onClick={() => copy('/profile/' + p.id)}
                aria-label="Copy profile link"
                title="Copy profile link"
              >
                <Copy size={16} />
              </button>
            </div>
            <p className="muted">@{p.username}</p>
            <Status p={p} />
          </div>
          <Relationship person={p} full />
          <Safety person={p} />
        </div>
        <div className="profile-counts row wrap">
          {(['friends', 'followers', 'following'] as const).map((key) => (
            <button key={key} onClick={() => setGroup(key)}>
              <b>{p[key].length}</b> {key}
            </button>
          ))}
        </div>
      </div>
      <div className="panel profile-about section-block stack-tight">
        <h3>About</h3>
        <p>{p.bio || (mine ? 'Edit your profile to introduce yourself.' : 'No bio yet.')}</p>
        <small>Joined {date(p.joined)}</small>
      </div>
      <Rail title={mine ? 'My Experiences' : 'Creations'} games={games} to={mine ? '/create' : undefined} />
      {!games.length && mine && (
        <div className="section-block row spread">
          <h2>My Experiences</h2>
          <Link className="btn primary" to="/create">
            Create an experience
          </Link>
        </div>
      )}
      {p.friends.length > 0 && (
        <section className="section-block">
          <div className="row spread section-heading">
            <h2>Friends ({p.friends.length})</h2>
            {mine ? (
              <SectionLink to="/friends" />
            ) : (
              <button className="link-muted" onClick={() => setGroup('friends')}>
                See all
              </button>
            )}
          </div>
          <PeopleGrid people={p.friends.slice(0, 4)} />
        </section>
      )}
      <Rail title="Recently Played" games={getGames(state, p.recent)} to={mine ? '/history' : undefined} />
      {group && (
        <Modal title={group[0].toUpperCase() + group.slice(1)} close={() => setGroup(undefined)}>
          {p[group].length ? (
            p[group].map((person) => (
              <Link
                className="menu-option"
                to={'/profile/' + person.id}
                key={person.id}
                onClick={() => setGroup(undefined)}
              >
                <Portrait person={person} />
                {person.display}
                <span>@{person.username}</span>
              </Link>
            ))
          ) : (
            <p className="muted">No {group} yet.</p>
          )}
        </Modal>
      )}
    </>
  );
}
