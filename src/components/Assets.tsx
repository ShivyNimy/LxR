import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Boxes, Music, Star } from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { assetKinds, assetSchema, materialize, type Asset, type Listing } from '../../shared/assets';
import { patterns, finishes, type Part, type Surface } from '../../shared/types';
import { parseOBJ } from '../../shared/geometry';
import { errorText, useApp, useLoad, useDebounce } from '../client';
import { lights, viewport } from '../engine/graphics';
import { partModel } from '../engine/world';
import { melody } from '../engine/audio';
import { avatarModel } from '../engine/avatar';
import { uid } from '../engine/stage';
import { Filter, Loading, Modal, PageTitle } from './common';
import { Price } from './Items';

export function Rating({
  id,
  average,
  canRate,
  refresh,
}: {
  id: number;
  average?: number;
  canRate: boolean;
  refresh?: () => void;
}) {
  const { mutate } = useApp();
  return (
    <div className="row wrap">
      <small>{average ? average + ' / 5' : 'Not yet rated'}</small>
      {canRate &&
        [1, 2, 3, 4, 5].map((score) => (
          <button
            key={score}
            title={`Rate ${score} stars`}
            onClick={async () => {
              if (await mutate(`/items/${id}/rating`, { score }, 'Rating saved')) refresh?.();
            }}
          >
            <Star size={18} color="#ffc840" fill={score <= (average ?? 0) ? '#ffc840' : 'transparent'} />
          </button>
        ))}
    </div>
  );
}
function Preview({ asset }: { asset: Asset }) {
  const ref = useRef<HTMLDivElement>(null);
  const { state } = useApp();
  const [failed, fail] = useState(false);
  useEffect(() => {
    if (!ref.current || asset.kind === 'Audio') return;
    let view;
    try {
      view = viewport(ref.current, 46);
    } catch {
      fail(true);
      return;
    }
    const { camera, scene, render } = view;
    const orbit = new OrbitControls(camera, render.domElement);
    lights(scene);
    const model = new THREE.Group();
    scene.add(model);
    const rig = asset.kind === 'Animation' ? avatarModel(state.me.avatar, state.items) : undefined;
    if (rig) model.add(rig.root);
    else
      for (const part of materialize(asset, { x: 0, y: 0, z: 0 }, uid)) model.add(partModel(part, 'Meadow'));
    const bounds = new THREE.Box3().setFromObject(model);
    const center = bounds.getCenter(new THREE.Vector3());
    model.position.sub(center);
    camera.position
      .set(0.64, 0.73, 1.24)
      .multiplyScalar(Math.max(0.5, bounds.getSize(new THREE.Vector3()).length()));
    orbit.update();
    let last = 0;
    render.setAnimationLoop((t) => {
      if (t - last < 37) return;
      last = t;
      if (asset.kind === 'Animation')
        rig?.pose(
          t / 1000,
          'pose',
          0.04,
          asset.pose.map((n) => n * (0.7 + Math.sin(t * 0.005) * 0.3)),
        );
      render.render(scene, camera);
    });
    return () => {
      orbit.dispose();
      view.close();
    };
  }, [asset]);
  if (asset.kind === 'Audio')
    return (
      <button
        className="btn"
        onClick={() => {
          const audio = new AudioContext();
          melody(audio, asset.notes);
          setTimeout(() => audio.close(), 3000);
        }}
      >
        <Music size={20} /> Play {asset.notes.length} notes
      </button>
    );
  return (
    <div className="asset-viewport" ref={ref}>
      {failed ? 'WebGL 2 is required for the preview.' : ''}
    </div>
  );
}
async function pixels(f: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type) || f.size > 1000000)
    throw Error('Choose a PNG, JPEG or WebP under 1 MB.');
  const image = await createImageBitmap(f, { resizeWidth: 8, resizeHeight: 8 });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 8;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, 0, 0);
  image.close();
  return Array.from(ctx.getImageData(0, 0, 8, 8).data)
    .filter((_, i) => i % 4 !== 3)
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('');
}
export function SellAsset({ selection, close }: { selection?: Part[]; close: () => void }) {
  const { mutate } = useApp();
  const [kind, choose] = useState<Asset['kind']>(selection ? 'Environment' : 'Material');
  const [color, paint] = useState('#708ffc'),
    [surface, set] = useState<Surface>({ pattern: 'Grid' }),
    [notes, write] = useState('392 494 587 784'),
    [pose, change] = useState([12, 22, 7]);
  const [mesh, setMesh] = useState<ReturnType<typeof parseOBJ>>(),
    [texture, setTexture] = useState(''),
    [error, fail] = useState('');
  const [pending, wait] = useState(false);
  const raw =
    kind === 'Model'
      ? { kind, ...mesh, color }
      : kind === 'Material'
        ? { kind, color, surface }
        : kind === 'Texture'
          ? { kind, pixels: texture }
          : kind === 'Animation'
            ? { kind, pose }
            : kind === 'Audio'
              ? { kind, notes: notes.trim().split(/\s+/).map(Number) }
              : {
                  kind,
                  parts: selection?.map((o) => {
                    const { script, parent, physics, source, ...rest } = o;
                    return rest;
                  }),
                };
  const result = assetSchema.safeParse(raw);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!result.success) return;
    wait(true);
    const form = new FormData(e.currentTarget);
    const response = await mutate(
      '/assets',
      { asset: result.data, name: form.get('name'), price: Number(form.get('price')) },
      'Studio asset published',
    );
    wait(false);
    if (response) close();
    else fail('Could not publish. Check name, size and price.');
  }
  return (
    <Modal title="Publish Studio asset" close={close} wide>
      <form className="item-preview" onSubmit={submit}>
        <div className="stack-tight">
          {result.success ? (
            <Preview asset={result.data} />
          ) : (
            <small>
              {kind === 'Environment'
                ? 'Choose up to 40 decorative parts only.'
                : kind === 'Audio'
                  ? 'Enter 1–16 frequencies between 60 and 2000 Hz.'
                  : 'Choose a file to preview.'}
            </small>
          )}
          <small>
            Publish only your own work. Files become bounded mesh, pixel or event data. No scripts or external
            files are distributed.
          </small>
        </div>
        <div className="stack">
          <label>
            Name
            <input name="name" defaultValue={selection?.[0].name} maxLength={40} required />
          </label>
          {!selection && (
            <label>
              Asset type
              <select
                value={kind}
                onChange={(e) => {
                  choose(e.target.value as Asset['kind']);
                  fail('');
                }}
              >
                {assetKinds
                  .filter((k) => k !== 'Environment')
                  .map((k) => (
                    <option key={k}>{k}</option>
                  ))}
              </select>
            </label>
          )}
          {kind === 'Model' || kind === 'Texture' ? (
            <label>
              {kind === 'Model' ? 'Wavefront OBJ (1,600 triangles)' : 'Pixel texture (converted to 8 × 8)'}
              <input
                key={kind}
                type="file"
                accept={kind === 'Model' ? '.obj' : '.png,.jpg,.jpeg,.webp'}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    fail('');
                    if (file.size > 1000000) throw Error('Maximum file size: 1 MB');
                    if (kind === 'Model') setMesh(parseOBJ(await file.text()));
                    else setTexture(await pixels(file));
                  } catch (e) {
                    fail(errorText(e));
                  }
                }}
              />
            </label>
          ) : null}
          {['Material', 'Model'].includes(kind) && (
            <label>
              Color
              <input type="color" value={color} onChange={(e) => paint(e.target.value)} />
            </label>
          )}
          {kind === 'Material' && (
            <div className="row">
              <select
                aria-label="Finish"
                value={surface.finish}
                onChange={(e) => set({ ...surface, finish: e.target.value as Surface['finish'] })}
              >
                {finishes.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
              <select
                aria-label="Pattern"
                value={surface.pattern}
                onChange={(e) => set({ ...surface, pattern: e.target.value as Surface['pattern'] })}
              >
                {patterns.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </div>
          )}
          {kind === 'Audio' && (
            <label>
              Melody • Hz
              <input value={notes} onChange={(e) => write(e.target.value)} />
            </label>
          )}
          {kind === 'Animation' &&
            pose.map((n, i) => (
              <label key={i}>
                {['Left arm', 'Right arm', 'Step'][i]}
                <input
                  type="range"
                  min={-30}
                  max={30}
                  value={n}
                  onChange={(e) => change(pose.map((v, j) => (i === j ? +e.target.value : v)))}
                />
              </label>
            ))}
          <label>
            Infinity Robux
            <input name="price" type="number" required min={1} max={100000} defaultValue={50} />
          </label>
          {error && <small className="error-text">{error}</small>}
          <button className="btn primary" disabled={!!error || pending || !result.success}>
            Publish asset
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function AssetLibrary({
  insert,
  initial = 0,
}: {
  insert?: (data: Asset, listing: Listing) => void;
  initial?: number;
}) {
  const { state, mutate } = useApp();
  const [kind, choose] = useState(''),
    [term, search] = useState(''),
    [owned, filter] = useState(!!insert),
    [offset, page] = useState(0);
  const [id, view] = useState(initial),
    [create, sell] = useState(false);
  const q = useDebounce(term, 200);
  const { data, error, reload } = useLoad<Listing[]>(
    `/assets?q=${encodeURIComponent(q.slice(0, 70))}&kind=${kind}&owned=${Number(owned)}&offset=${offset}`,
    state.inventory.length,
  );
  const listing = data?.find((l) => l.id === id);
  const asset = useLoad<Asset>(listing ? '/assets/' + id : null);
  const has = state.inventory.includes(id);
  const [busy, wait] = useState(false);
  async function purchase(action: string) {
    wait(true);
    await mutate(
      `/items/${id}/${action}`,
      {},
      action === 'buy' ? 'Added to Studio toolbox' : 'Purchase refunded',
    );
    wait(false);
    reload();
  }
  return (
    <div className="stack">
      {!insert && (
        <PageTitle title="Studio assets">
          <div className="row wrap">
            <Link className="btn" to="/marketplace">
              Avatar items
            </Link>
            <button className="btn primary" onClick={() => sell(true)}>
              Publish asset
            </button>
          </div>
        </PageTitle>
      )}
      <div className="row wrap">
        <Filter
          placeholder="Search Studio assets"
          value={term}
          onChange={(v) => {
            search(v);
            page(0);
          }}
        />
        <select
          aria-label="Asset category"
          style={{ width: 'auto' }}
          value={kind}
          onChange={(e) => {
            choose(e.target.value);
            page(0);
          }}
        >
          <option value="">All categories</option>
          {assetKinds.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <label className="row">
          <input
            type="checkbox"
            checked={owned}
            onChange={(e) => {
              filter(e.target.checked);
              page(0);
            }}
          />
          Owned
        </label>
      </div>
      {listing && (
        <div className="panel item-preview">
          {asset.data ? <Preview asset={asset.data} /> : <Loading error={asset.error} />}
          <div className="stack">
            <h3>{listing.name}</h3>
            <Link className="text-link" to={'/profile/' + listing.creator}>
              By {listing.author}
            </Link>
            <small>
              {listing.kind} · {listing.sales} sales · {listing.votes} ratings
            </small>
            <Rating
              id={id}
              average={listing.rating}
              canRate={has && listing.creator !== state.me.id}
              refresh={reload}
            />
            {has ? (
              <>
                {insert && asset.data ? (
                  <button className="btn primary" onClick={() => insert(asset.data!, listing)}>
                    Insert in scene
                  </button>
                ) : (
                  <Link to="/create" className="btn primary">
                    Open Create
                  </Link>
                )}
                {listing.creator !== state.me.id && (
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() => {
                      if (confirm('Remove this asset from your inventory?')) purchase('refund');
                    }}
                  >
                    Refund
                  </button>
                )}
              </>
            ) : (
              <button className="btn primary" disabled={busy} onClick={() => purchase('buy')}>
                Buy for <Price value={listing.price} />
              </button>
            )}
            <small>
              Studio → Insert → My assets. Audio and poses create touch pads. Publish environment groups from
              Properties.
            </small>
          </div>
        </div>
      )}
      {!data ? (
        <Loading error={error} />
      ) : data.length ? (
        <div className="asset-grid">
          {data.map((l) => (
            <button
              key={l.id}
              className={'panel stack-tight' + (l === listing ? ' chosen' : '')}
              onClick={() => view(l.id)}
            >
              <small className="row">
                <Boxes size={18} />
                {l.kind} · {l.rating ? l.rating + ' ★' : 'New'}
              </small>
              <strong>{l.name}</strong>
              <small>By {l.author}</small>
              {state.inventory.includes(l.id) ? 'Owned' : <Price value={l.price} />}
            </button>
          ))}
        </div>
      ) : (
        <p className="muted">
          {owned
            ? 'No matching assets in your inventory. Uncheck Owned to browse.'
            : 'No matching assets. Publish from here or select a building in Studio and use Publish group.'}
        </p>
      )}
      <div className="row">
        {offset > 0 && (
          <button className="btn small" onClick={() => page(offset - 24)}>
            Previous
          </button>
        )}
        {data?.length === 24 && (
          <button className="btn small" onClick={() => page(offset + 24)}>
            Next
          </button>
        )}
      </div>
      {create && (
        <SellAsset
          close={() => {
            sell(false);
            reload();
          }}
        />
      )}
    </div>
  );
}
