import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, LoaderCircle, Search, X, type LucideIcon } from 'lucide-react';
import type { Game } from '../../shared/types';

export function Logo() {
  return (
    <Link to="/" className="brand" aria-label="LXR Home">
      <img src="/mark.svg" alt="" />
      <svg viewBox="0 0 75 24" role="img" aria-label="LXR">
        <path
          fill="currentColor"
          d="M5 1h6.8L8 17.3h11.4L18 23H0zM21.2 1H29l4.6 6.4 7-6.4H49L37.2 12l7 11H36l-4.1-6.4-7 6.4h-8.5l11.8-11.4zM51 1h15.2c6.8 0 9 3.3 7.7 8.6-.85 3.4-3.05 5.5-6.3 6.3l4.4 7.1h-7.9l-4-6.7h-5l-1.6 6.7h-7L51 1zm5.2 10h8.2c1.4 0 2.2-.7 2.5-2.1.4-1.5-.3-2.3-1.9-2.3h-7.8l-1 4.4z"
        />
      </svg>
    </Link>
  );
}
export function Gem({ size = 20 }: { size?: number }) {
  return (
    <svg className="gem" width={size} height={size} aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <path
        d="M12 1.7 21 6.85v10.3l-9 5.15-9-5.15V6.85L12 1.7Z"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path d="m12 7 4.4 2.5v5L12 17l-4.4-2.5v-5z" fill="currentColor" />
    </svg>
  );
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    el.querySelector<HTMLInputElement>('input:not([type=color])')?.focus();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={'modal' + (wide ? ' wide' : '')}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal-content">
        <div className="row spread modal-heading">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={close} aria-label="Close">
            <X size={22} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Empty({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <Icon size={38} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function Loading({ error, text }: { error?: string; text?: string }) {
  return (
    <div className="loading">
      {error ? (
        <p className="error-text">{error}</p>
      ) : (
        <>
          <LoaderCircle aria-label={text ?? 'Loading'} size={26} className="spin" />
          {text && <span className="muted">{text}</span>}
        </>
      )}
    </div>
  );
}
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: readonly T[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="tabs" role="group">
      {tabs.map((t) => (
        <button
          key={t}
          className={value === t ? 'selected' : ''}
          aria-pressed={value === t}
          onClick={() => onChange(t)}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
export function Filter({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label className="filter row">
      <Search size={19} />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={placeholder}
        placeholder={placeholder}
      />
      {!!value && (
        <button aria-label="Clear" onClick={() => onChange('')}>
          <X size={18} />
        </button>
      )}
    </label>
  );
}
export function PageTitle({ title, children, back }: { title: string; children?: ReactNode; back?: string }) {
  return (
    <div className="page-title row spread wrap">
      <div className="row">
        {back && (
          <Link to={back} className="icon-btn" aria-label="Back">
            <ChevronLeft />
          </Link>
        )}
        <h1>{title}</h1>
      </div>
      {children}
    </div>
  );
}
export function SectionLink({ to, children = 'See all' }: { to: string; children?: ReactNode }) {
  return (
    <Link to={to} className="row link-muted">
      {children}
      <ChevronRight size={17} />
    </Link>
  );
}
export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} • LXR`;
  }, [title]);
}
export function smallCover(cover: string) {
  return cover.startsWith('/covers/') ? cover.replace('.webp', '-small.webp') : cover;
}
export const rating = (g: Game) =>
  g.likes + g.dislikes ? Math.round((g.likes * 100) / (g.likes + g.dislikes)) : 0;
const formatter = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
export const compact = (v: number) => formatter.format(v);
export const date = (v: number) =>
  new Date(v).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
export function relative(v: number) {
  const delta = (Date.now() - v) / 1000;
  if (delta < 60) return 'Just now';
  if (delta < 3600) return `${Math.floor(delta / 60)}m ago`;
  if (delta < 86400) return `${Math.floor(delta / 3600)}h ago`;
  if (delta < 604800) return `${Math.floor(delta / 86400)}d ago`;
  return date(v);
}
