import { useEffect, useRef, useState, type FormEvent } from 'react';
import { NavLink, Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  ChevronRight,
  Clock3,
  Compass,
  House,
  Infinity as InfinityIcon,
  LogIn,
  LogOut,
  Menu,
  Play,
  Search,
  Settings,
  Download,
  Shirt,
  ShoppingBag,
  SquarePlus,
  Star,
  UserPlus,
  UserRound,
  UsersRound,
  Wallet,
  X,
} from 'lucide-react';
import { useApp, useDebounce, useLoad } from '../client';
import type { Person } from '../../shared/types';
import { Gem, Logo, relative, smallCover } from './common';
import { Portrait } from './Portrait';

const primary = [
  ['/', 'Home', House],
  ['/discover', 'Discover', Compass],
  ['/marketplace', 'Marketplace', ShoppingBag],
  ['/avatar', 'Avatar', Shirt],
  ['/create', 'Create', SquarePlus],
] as const;
const secondary = [
  ['/friends', 'Friends', UsersRound],
  ['/favorites', 'Favorites', Star],
  ['/history', 'History', Clock3],
] as const;
function Navigation({ secondaryNav = false }: { secondaryNav?: boolean }) {
  const { state } = useApp();
  return (
    <nav aria-label={secondaryNav ? 'Library' : 'Main'}>
      {(secondaryNav ? secondary : primary).map(([path, name, Icon]) => (
        <NavLink key={path} to={path} title={name} className="nav-link">
          <Icon size={21} />
          <span>{name}</span>
          {path === '/friends' && state.incoming.length > 0 && (
            <b className="badge">{state.incoming.length}</b>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
export function OnlineList() {
  const { state, presence } = useApp();
  const friends = state.friends
    // Guides are in-world hosts, not contacts: never list them as friends.
    .filter((p) => p.role !== 'guide')
    .filter((p) => p.id in presence.online)
    .sort(
      (a, b) =>
        Number(a.role === 'guide' || a.role === 'official') -
        Number(b.role === 'guide' || b.role === 'official'),
    );
  return (
    <div className="sidebar-friends">
      <Link className="friends-title row spread" to="/friends">
        <span>
          Online Friends <span className="subtle">({friends.length})</span>
        </span>
        <ChevronRight size={17} />
      </Link>
      {friends.slice(0, 6).map((f) => {
        const game = state.games.find((g) => g.id === presence.online[f.id]);
        return (
          <div key={f.id} className="friend-row">
            <Link
              to={'/profile/' + f.id}
              className="row friend-profile"
              title={
                f.role === 'guide'
                  ? 'Automated world guide'
                  : f.role === 'demo'
                    ? 'Demo account · not a real player'
                    : f.display
              }
            >
              <Portrait person={f} size={37} online />
              <div>
                <strong>{f.display}</strong>
                <small>
                  {f.role === 'demo'
                    ? 'Demo account'
                    : f.role === 'guide'
                      ? 'Guide'
                      : (game?.title ?? 'Online')}
                </small>
              </div>
            </Link>
            {game && (
              <Link
                to={`/play/${game.id}?friend=${f.id}`}
                className="friend-join"
                title={`Join ${f.display}`}
                aria-label={`Join ${f.display}`}
              >
                <Play size={13} fill="currentColor" />
              </Link>
            )}
          </div>
        );
      })}
      {!friends.length && (
        <Link className="nav-link" to="/friends?tab=Find">
          <UserPlus size={20} /> Find friends
        </Link>
      )}
    </div>
  );
}
function SearchBar() {
  const input = useRef<HTMLInputElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const { state } = useApp();
  const navigate = useNavigate();
  const loc = useLocation();
  const term = q.trim().toLowerCase();
  const delayed = useDebounce(term);
  const { data } = useLoad<Person[]>(
    open && delayed ? '/people?q=' + encodeURIComponent(delayed.slice(0, 60)) : null,
  );
  const games = state.games.filter((g) => g.title.toLowerCase().includes(term)).slice(0, 4);
  const items = state.items.filter((i) => i.name.toLowerCase().includes(term)).slice(0, 2);
  useEffect(() => {
    setOpen(false);
    input.current?.blur();
    setQ(loc.pathname === '/search' ? (new URLSearchParams(loc.search).get('q') ?? '') : '');
  }, [loc]);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false);
    };
    const shortcut = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        input.current?.blur();
      }
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', shortcut);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', shortcut);
    };
  }, []);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    navigate(term ? '/search?q=' + encodeURIComponent(q.trim()) : '/discover');
  };
  return (
    <div className={'global-search' + (open ? ' focused' : '')} ref={wrapper}>
      <form onSubmit={submit} className="search-form row">
        <Search size={20} />
        <input
          type="search"
          ref={input}
          value={q}
          maxLength={60}
          placeholder="Search experiences, people, and items"
          aria-label="Search"
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
        />
        {q || open ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setOpen(false);
              setQ('');
              input.current?.blur();
            }}
          >
            <X size={18} />
          </button>
        ) : (
          <kbd>/</kbd>
        )}
      </form>
      {open && (
        <div className="popover search-results">
          {term ? (
            <Link className="menu-option" to={'/search?q=' + encodeURIComponent(q.trim())}>
              <Search size={17} />
              Search for “{q}”
            </Link>
          ) : (
            <h4>Explore experiences</h4>
          )}
          {games.map((g) => (
            <Link key={g.id} className="menu-option" to={'/games/' + g.id}>
              <img alt="" src={smallCover(g.cover)} />
              {g.title}
              <span>Experience</span>
            </Link>
          ))}
          {term &&
            data?.slice(0, 3).map((p) => (
              <Link key={p.id} className="menu-option" to={'/profile/' + p.id}>
                <Portrait person={p} size={32} />
                {p.display}
                <span>@{p.username}</span>
              </Link>
            ))}
          {term &&
            items.map((i) => (
              <Link className="menu-option" key={i.id} to={'/marketplace?item=' + i.id}>
                <ShoppingBag size={18} />
                {i.name}
                <span>Item</span>
              </Link>
            ))}
        </div>
      )}
    </div>
  );
}
function HeaderMenus() {
  const { state, auth, logout, mutate } = useApp();
  const { me, notices } = state;
  const ref = useRef<HTMLDivElement>(null);
  const loc = useLocation();
  const nav = useNavigate();
  const [menu, setMenu] = useState('');
  const unread = notices.some((n) => !n.seen);
  const toggle = (name: string) => setMenu((v) => (v === name ? '' : name));
  useEffect(() => {
    setMenu('');
  }, [loc]);
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setMenu('');
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu('');
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', key);
    };
  }, []);
  return (
    <div className="header-menus row" ref={ref}>
      <Link
        className="balance row"
        to="/wallet"
        title="Infinity Robux • View transactions"
        aria-label={
          'Infinity Robux, ' + (state.balance.unlimited ? 'unlimited balance' : state.balance.credits)
        }
      >
        <Gem size={21} />
        {state.balance.unlimited ? <InfinityIcon size={24} strokeWidth={2.5} /> : state.balance.credits}
      </Link>
      <button
        className="icon-btn bell"
        aria-label="Notifications"
        aria-expanded={menu === 'notifications'}
        onClick={() => toggle('notifications')}
      >
        <Bell size={22} />
        {unread && <i />}
      </button>
      <div className="vertical-line" />
      <button
        className="profile-menu row"
        onClick={() => toggle('profile')}
        aria-label="Account menu"
        aria-expanded={menu === 'profile'}
      >
        <Portrait person={me} size={38} />
        <strong>{me.display}</strong>
        <ChevronDown size={17} />
      </button>
      {menu === 'profile' && (
        <div className="popover account-pop">
          <Link className="account-chip row" to={'/profile/' + me.id}>
            <Portrait person={me} size={44} />
            <div>
              <strong>{me.display}</strong>
              <small>{me.role === 'guest' ? 'Guest account' : '@' + me.username}</small>
            </div>
          </Link>
          {me.role === 'guest' && (
            <div className="row auth-actions">
              <button
                className="btn primary"
                onClick={() => {
                  setMenu('');
                  auth('register');
                }}
              >
                Sign up
              </button>
              <button
                className="btn"
                onClick={() => {
                  setMenu('');
                  auth('login');
                }}
              >
                <LogIn size={16} /> Log in
              </button>
            </div>
          )}
          <Link className="menu-option" to={'/profile/' + me.id}>
            <UserRound />
            View profile
          </Link>
          <Link className="menu-option" to="/wallet">
            <Wallet />
            Transactions
          </Link>
          <Link className="menu-option" to="/settings">
            <Settings /> Settings
          </Link>
          {me.role === 'member' && (
            <button
              className="menu-option danger"
              onClick={async () => {
                setMenu('');
                await logout();
                nav('/');
              }}
            >
              <LogOut />
              Log out
            </button>
          )}
        </div>
      )}
      {menu === 'notifications' && (
        <div className="popover notifications">
          <div className="row spread">
            <h3>Notifications</h3>
            {unread && (
              <button className="text-link" onClick={() => mutate('/notices/read')}>
                Mark all read
              </button>
            )}
          </div>
          {notices.map((n) => (
            <Link
              key={n.id}
              to={n.link}
              onClick={() => {
                if (unread) void mutate('/notices/read');
              }}
              className={'notice' + (!n.seen ? ' unread' : '')}
            >
              <span>{n.text}</span>
              <small>{relative(n.time)}</small>
            </Link>
          ))}
          {!notices.length && <p className="muted padded">You’re all caught up.</p>}
        </div>
      )}
    </div>
  );
}
export function Shell() {
  const [compact, setCompact] = useState(localStorage.getItem('lxr-nav') === 'compact');
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => {
    setOpen(false);
  }, [loc.key]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [loc.pathname]);
  const toggle = () => {
    if (window.matchMedia('(max-width: 900px)').matches) setOpen((o) => !o);
    else {
      setCompact((c) => !c);
      localStorage.setItem('lxr-nav', compact ? '' : 'compact');
    }
  };
  return (
    <div className={'app-shell' + (compact ? ' compact-nav' : '') + (open ? ' drawer-open' : '')}>
      <header className="topbar">
        <div className="brand-wrap row">
          <button className="icon-btn menu-trigger" onClick={toggle} aria-label="Toggle navigation">
            {open ? <X /> : <Menu />}
          </button>
          <Logo />
        </div>
        <div className="topbar-body row spread">
          <SearchBar />
          <HeaderMenus />
        </div>
      </header>
      {open && (
        <button className="drawer-overlay" aria-label="Close navigation" onClick={() => setOpen(false)} />
      )}
      <aside className="sidebar">
        <div className="side-scroll">
          <Navigation />
          <div className="line" />
          <Navigation secondaryNav />
          <div className="line" />
          <OnlineList />
        </div>
        <div className="nav-bottom">
          <NavLink to="/download" title="Download the app" className="nav-link">
            <Download size={21} />
            <span>Download</span>
          </NavLink>
          <NavLink to="/settings" title="Settings" className="nav-link">
            <Settings size={21} />
            <span>Settings</span>
          </NavLink>
        </div>
      </aside>
      <div className="mobile-nav">
        <Navigation />
      </div>
      <main>
        <div className="page">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
