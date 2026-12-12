import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, RotateCcw, Save, ShoppingBag, X } from 'lucide-react';
import { faces, hairStyles, slotNames, styles, type Avatar, type Item, type Slot } from '../../shared/types';
import { useApp } from '../client';
import { PageTitle, Tabs, useTitle } from '../components/common';
import { ItemArt } from '../components/Items';
import AvatarView from '../engine/AvatarView';

const skins = [
  '#ffdfc9',
  '#ffbc77',
  '#e9a673',
  '#c47944',
  '#a75f3e',
  '#804735',
  '#553429',
  '#ffdc49',
  '#a1caeb',
  '#cf9dff',
];
const hairs = [
  '#1a1a25',
  '#31231f',
  '#774433',
  '#cca067',
  '#ffde7a',
  '#f8f8fb',
  '#fb7a91',
  '#6558ee',
  '#60dbe0',
  '#9346c5',
];
export function Colors({
  values,
  label,
  value,
  onChange,
}: {
  values: string[];
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="choice-set">
      <h4>{label}</h4>
      <div className="colors row wrap">
        {values.map((c) => (
          <button
            key={c}
            title={c}
            aria-label={label + ' ' + c}
            className={c === value ? 'selected' : ''}
            style={{ backgroundColor: c }}
            onClick={() => onChange(c)}
          >
            {c === value && <Check size={16} />}
          </button>
        ))}
        <input
          aria-label={'Custom ' + label}
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </div>
  );
}
function BodyPanel({ draft, patch }: { draft: Avatar; patch: (p: Partial<Avatar>) => void }) {
  return (
    <div className="body-panel stack">
      <Colors values={skins} label="Skin tone" value={draft.skin} onChange={(skin) => patch({ skin })} />
      <div className="choice-set">
        <h4>Hairstyle</h4>
        <Tabs tabs={hairStyles} value={draft.haircut} onChange={(haircut) => patch({ haircut })} />
      </div>
      <Colors values={hairs} label="Hair color" value={draft.hair} onChange={(hair) => patch({ hair })} />
      <div className="choice-set">
        <h4>Expression</h4>
        <Tabs tabs={faces} value={draft.expression} onChange={(expression) => patch({ expression })} />
      </div>
      <div className="row body-sliders">
        {(['height', 'width'] as const).map((k) => (
          <label key={k} className="grow">
            <div className="row spread">
              {k === 'height' ? 'Height' : 'Width'}
              <small>{Math.round(draft[k] * 100)}%</small>
            </div>
            <input
              type="range"
              min={0.8}
              max={1.2}
              value={draft[k]}
              step={0.01}
              onChange={(e) => patch({ [k]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
    </div>
  );
}
export function AvatarEditor() {
  const { state, mutate } = useApp();
  const { me, items, inventory } = state;
  const [draft, setDraft] = useState(me.avatar);
  const [tab, setTab] = useState('Body');
  const [saving, setSaving] = useState(false);
  const patch = (p: Partial<Avatar>) => setDraft((prev) => ({ ...prev, ...p }));
  const equip = (item: Item) => {
    const slot = styles[item.style];
    const outfit = { ...draft.outfit };
    if (outfit[slot] === item.id) delete outfit[slot];
    else outfit[slot] = item.id;
    patch({ outfit });
  };
  const owned = items.filter((i) => inventory.includes(i.id));
  const worn = owned.filter((i) => Object.values(draft.outfit).includes(i.id));
  const filter = (slot: Slot) => owned.filter((i) => styles[i.style] === slot);
  const sections =
    tab === 'Clothing'
      ? (['top', 'bottom'] as const)
      : tab === 'Accessories'
        ? (['head', 'face', 'back'] as const)
        : (['animation'] as const);
  const save = async () => {
    setSaving(true);
    await mutate('/avatar', draft, 'Avatar saved');
    setSaving(false);
  };
  useTitle('Avatar');
  return (
    <>
      <PageTitle title="Avatar">
        <div className="row">
          <button className="btn" onClick={() => setDraft(me.avatar)} aria-label="Reset avatar">
            <RotateCcw size={17} />
            Reset
          </button>
          <button className="btn primary" disabled={saving} onClick={save}>
            <Save size={17} />
            Save avatar
          </button>
        </div>
      </PageTitle>
      <div className="avatar-layout">
        <div className="avatar-left">
          <AvatarView avatar={draft} items={items} back={tab === 'Accessories' && !!draft.outfit.back} />
          <div className="row spread wearing-heading">
            <h3>Currently wearing</h3>
            <Link to="/marketplace" className="text-link">
              <ShoppingBag size={16} />
              Marketplace
            </Link>
          </div>
          <div className="row wearing">
            {worn.map((i) => (
              <button key={i.id} title={'Remove ' + i.name} onClick={() => equip(i)}>
                <ItemArt item={i} />
                <X size={14} />
              </button>
            ))}
            {!worn.length && <small>No items equipped</small>}
          </div>
        </div>
        <div className="avatar-panel panel">
          <Tabs tabs={['Body', 'Clothing', 'Accessories', 'Animations']} value={tab} onChange={setTab} />
          {tab === 'Body' ? (
            <BodyPanel draft={draft} patch={patch} />
          ) : (
            sections.map((s) => (
              <div key={s} className="avatar-category">
                <div className="row spread">
                  <h3>{slotNames[s]}</h3>
                  <Link to={'/marketplace?slot=' + s} className="link-muted row">
                    Shop
                    <ChevronRight size={16} />
                  </Link>
                </div>
                {filter(s).length ? (
                  <div className="equipment-grid">
                    {filter(s).map((i) => (
                      <button
                        key={i.id}
                        onClick={() => equip(i)}
                        className={worn.includes(i) ? 'selected' : ''}
                      >
                        <ItemArt item={i} />
                        {worn.includes(i) && (
                          <span className="check">
                            <Check size={15} />
                          </span>
                        )}
                        <span>{i.name}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="empty-inventory">
                    <Link className="text-link" to={'/marketplace?slot=' + s}>
                      Get {slotNames[s].toLowerCase()} from the marketplace
                    </Link>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}
export default AvatarEditor;
