import { AssetLibrary, Rating } from '../components/Assets';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Check, Plus, RotateCcw, Shirt, ShoppingBag, Store } from 'lucide-react';
import { slotNames, slots, styles, type Item, type Slot, type Style } from '../../shared/types';
import { api, errorText, useApp } from '../client';
import { Empty, Filter, Modal, PageTitle, Tabs, useTitle } from '../components/common';
import { ItemGrid, Price } from '../components/Items';
import AvatarView from '../engine/AvatarView';

const equipped = (slot: Slot, id: number) => ({ [slot]: id });
function ItemDetails({ item, close }: { item: Item; close: () => void }) {
  const { state, refresh } = useApp();
  const me = state.me;
  const [confirm, setConfirm] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const slot = styles[item.style],
    owns = state.inventory.includes(item.id),
    wearing = me.avatar.outfit[slot] === item.id;
  const preview = { ...me.avatar, outfit: { ...me.avatar.outfit, [slot]: item.id } };
  const perform = async (action: 'buy' | 'refund' | 'equip') => {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      if (action === 'equip') {
        const outfit = { ...preview.outfit };
        if (wearing) delete outfit[slot];
        await api('/avatar', { ...preview, outfit });
        setStatus(wearing ? 'Removed from your avatar' : 'Equipped on your avatar');
      } else {
        await api(`/items/${item.id}/${action}`, {});
        setStatus(action === 'buy' ? 'Added to your inventory' : 'Refunded to your wallet');
      }
      await refresh();
      setConfirm(false);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={item.name} close={close} wide>
      <div className="item-preview">
        <AvatarView avatar={preview} items={state.items} back={slot === 'back'} />
        <div className="stack">
          <span className="muted">
            By{' '}
            <Link className="text-link" to={'/profile/' + item.creator}>
              {item.author}
            </Link>
          </span>
          <div className="item-details stack-tight">
            <div className="row spread">
              <span>Category</span>
              <b>{slotNames[slot]}</b>
            </div>
            <div className="row spread">
              <span>Sales</span>
              <b>{item.sales}</b>
            </div>
            <div className="row spread">
              <span>Price</span>
              <b>{item.price ? <Price value={item.price} /> : 'Free'}</b>
            </div>
          </div>
          <Rating
            id={item.id}
            average={item.rating}
            canRate={owns && item.price > 0 && item.creator !== state.me.id}
          />
          {error && (
            <p role="alert" className="error-text">
              {error}
            </p>
          )}
          {status && (
            <div className="row positive">
              <Check size={16} />
              {status}
            </div>
          )}
          {confirm ? (
            <div className="stack-tight">
              <p>
                Refund {item.name} for {item.price.toLocaleString()} Infinity Robux?
              </p>
              <div className="row">
                <button className="btn danger" onClick={() => perform('refund')} disabled={busy}>
                  Confirm refund
                </button>
                <button className="btn" onClick={() => setConfirm(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : owns ? (
            <div className="stack-tight">
              <button className="btn primary" disabled={busy} onClick={() => perform('equip')}>
                <Shirt size={17} />
                {wearing ? 'Unequip' : 'Wear now'}
              </button>
              <Link className="btn" to="/avatar">
                Open avatar editor
              </Link>
              {item.creator !== me.id && item.price > 0 && (
                <button className="btn" disabled={busy} onClick={() => setConfirm(true)}>
                  <RotateCcw size={16} />
                  Refund
                </button>
              )}
            </div>
          ) : (
            <div className="stack-tight">
              <button disabled={busy} className="btn primary large" onClick={() => perform('buy')}>
                Buy for <Price value={item.price} />
              </button>
              <small>{state.balance.unlimited ? 'Unlimited Infinity Robux. ' : ''}No real money.</small>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
function DesignItem({ close }: { close: () => void }) {
  const { state, refresh, notify } = useApp();
  const nav = useNavigate();
  const { me } = state;
  const [style, setStyle] = useState<Style>('hoodie');
  const [color, setColor] = useState('#5e72ff');
  const [accent, setAccent] = useState('#fff49c');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const item: Item = {
    id: -1,
    name: 'Preview',
    style,
    color,
    accent,
    price: 100,
    creator: me.id,
    author: me.display,
    sales: 0,
  };
  const slot = styles[style];
  const preview = { ...me.avatar, outfit: { ...me.avatar.outfit, ...equipped(slot, item.id) } };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      const result = await api<{ id: number }>('/items', {
        name: values.get('name'),
        price: Number(values.get('price')),
        style,
        color,
        accent,
      });
      await refresh();
      close();
      nav('/marketplace?item=' + result.id);
      notify('Item published');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Sell an item" close={close} wide>
      <div className="item-preview">
        <AvatarView avatar={preview} items={[...state.items, item]} back={slot === 'back'} />
        <form className="stack" onSubmit={submit}>
          <label>
            Item name
            <input name="name" maxLength={40} required placeholder="Name your design" />
          </label>
          <label>
            Style
            <select value={style} onChange={(e) => setStyle(e.target.value as Style)}>
              {slots.map((k) => (
                <optgroup label={slotNames[k]} key={k}>
                  {Object.entries(styles)
                    .filter(([, v]) => v === k)
                    .map(([v]) => (
                      <option key={v} value={v}>
                        {v[0].toUpperCase() + v.slice(1)}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          {slot !== 'animation' && (
            <div className="row">
              <label className="grow">
                Main color
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
              </label>
              <label className="grow">
                Accent
                <input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} />
              </label>
            </div>
          )}
          <label>
            Price in Infinity Robux
            <input type="number" name="price" min={1} max={100000} defaultValue={100} required />
          </label>
          <small>
            You earn the listed price on every sale. Refunds reverse earnings. Credits have no cash value.
          </small>
          {error && <p className="error-text">{error}</p>}
          <button disabled={busy} className="btn primary">
            <Store size={18} />
            Publish item
          </button>
        </form>
      </div>
    </Modal>
  );
}
export default function Marketplace() {
  const { state } = useApp();
  const [params, setParams] = useSearchParams();
  const [sort, setSort] = useState('Featured');
  const [filter, setFilter] = useState('');
  const [create, setCreate] = useState(false);
  useTitle('Marketplace');
  const slot = params.get('slot') as Slot;
  const tab = slotNames[slot] ?? 'All';
  const item = state.items.find((i) => i.id === Number(params.get('item')));
  const list = state.items.filter(
    (i) =>
      (tab === 'All' || styles[i.style] === slot) &&
      `${i.name} ${i.author} ${i.style}`.toLowerCase().includes(filter.toLowerCase().trim()),
  );
  const selected =
    sort === 'Owned'
      ? list.filter((i) => state.inventory.includes(i.id))
      : sort === 'My listings'
        ? list.filter((i) => i.creator === state.me.id)
        : list;
  if (sort === 'Low to high') selected.sort((a, b) => a.price - b.price);
  if (sort === 'High to low') selected.sort((a, b) => b.price - a.price);
  if (sort === 'Best selling') selected.sort((a, b) => b.sales - a.sales);
  if (sort === 'Featured') {
    const order = [11, 13, 8, 12, 10, 24, 15, 17, 16, 9, 14, 21, 7];
    const weight = (id: number) => (order.includes(id) ? order.indexOf(id) : 20);
    selected.sort((a, b) => weight(a.id) - weight(b.id));
  }
  const update = (key: string, value?: string) =>
    setParams(
      (p) => {
        if (value) p.set(key, value);
        else p.delete(key);
        return p;
      },
      { replace: true },
    );
  if (params.has('assets')) return <AssetLibrary initial={Number(params.get('asset'))} />;
  return (
    <>
      <PageTitle title="Marketplace">
        <div className="row wrap">
          <Link className="btn" to="/marketplace?assets=1">
            Studio assets
          </Link>
          <Link className="btn" to="/avatar">
            <Shirt size={17} />
            Avatar
          </Link>
          <button className="btn primary" onClick={() => setCreate(true)}>
            <Plus size={18} />
            Sell an item
          </button>
        </div>
      </PageTitle>
      <div className="market-filters row spread wrap">
        <Filter value={filter} onChange={setFilter} placeholder="Search the marketplace" />
        <select value={sort} aria-label="Sort or filter items" onChange={(e) => setSort(e.target.value)}>
          {['Featured', 'Newest', 'Best selling', 'Low to high', 'High to low', 'Owned', 'My listings'].map(
            (v) => (
              <option key={v}>{v}</option>
            ),
          )}
        </select>
      </div>
      <Tabs
        tabs={['All', ...Object.values(slotNames)]}
        value={tab}
        onChange={(v) =>
          update(
            'slot',
            slots.find((k) => slotNames[k] === v),
          )
        }
      />
      {selected.length ? (
        <ItemGrid items={selected} />
      ) : (
        <Empty icon={ShoppingBag} title="No items found">
          <button
            className="btn"
            onClick={() => {
              setFilter('');
              setSort('Featured');
              setParams({});
            }}
          >
            See all items
          </button>
        </Empty>
      )}
      {item && <ItemDetails key={item.id} item={item} close={() => update('item')} />}
      {create && <DesignItem close={() => setCreate(false)} />}
    </>
  );
}
