import { AssetLibrary } from './Assets';
import { materialize } from '../../shared/assets';
import { useRef, useState } from 'react';
import { Box, House, Download, FolderOpen } from 'lucide-react';
import { parseOBJ } from '../../shared/geometry';
import { kinds, type Kind, type Part, type Position, type World } from '../../shared/types';
import { makePart } from '../../shared/worlds';
import { worldSchema } from '../../shared/validation';
import { uid } from '../engine/stage';
import { Filter } from './common';
import { errorText } from '../client';

export function Toolbox({
  world,
  make,
  placement,
  insert,
  load,
  descriptions,
}: {
  world: World;
  make: (k: Kind) => void;
  placement: () => Position;
  insert: (parts: Part[]) => void;
  load: (w: World) => void;
  descriptions: Record<Kind, string>;
}) {
  const [library, show] = useState(false);
  const [q, search] = useState(''),
    [error, fail] = useState('');
  const file = useRef<HTMLInputElement>(null),
    scene = useRef<HTMLInputElement>(null);
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(world)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'scene.lxr.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  async function read(f: File | undefined, obj: boolean) {
    if (!f) return;
    try {
      if (f.size > 900000) throw Error('Choose a smaller file (900 KB limit).');
      const text = await f.text();
      if (!obj) {
        const parsed = worldSchema.safeParse(JSON.parse(text));
        if (!parsed.success) throw Error(parsed.error.issues[0].message);
        load(parsed.data);
        return;
      }
      const {
        vertices,
        size: [w, h, d],
      } = parseOBJ(text);
      const { x, y, z } = placement();
      insert([{ ...makePart('mesh', uid(), x, y + h / 2, z), name: f.name.slice(0, 48), vertices, w, h, d }]);
    } catch (e) {
      fail(errorText(e));
    }
  }
  function house() {
    const { x, y, z } = placement(),
      id = uid();
    const floor = {
      ...makePart('block', id, x, y + 0.08, z),
      w: 10,
      d: 9,
      h: 0.16,
      color: '#c5a27b',
      name: 'Cabin',
    };
    const wall = (
      dx: number,
      dy: number,
      dz: number,
      w: number,
      h: number,
      d: number,
      color = '#de974b',
    ): Part => ({
      ...makePart('block', uid(), x + dx, y + dy, z + dz),
      w,
      h,
      d,
      parent: id,
      name: 'Wall',
      color,
      surface: { pattern: 'Wood' },
    });
    insert([
      floor,
      wall(0, 2, -4.25, 10, 4, 0.5),
      wall(0, 4.15, 0, 11, 0.4, 10, '#555680'),
      ...[-1, 1].flatMap((k) => [wall(k * 4.75, 2, 0, 0.5, 4, 8), wall(k * 3.25, 2, 4.25, 3.5, 4, 0.5)]),
    ]);
  }
  return (
    <div className="stack">
      <div className="row wrap">
        <button className="btn small primary" onClick={() => show(!library)}>
          {library ? 'Parts' : 'My assets'}
        </button>
        <button className="btn small" onClick={download}>
          <Download size={15} />
          Export scene
        </button>
        <button className="btn small" onClick={() => scene.current?.click()}>
          <FolderOpen size={15} />
          Load scene
        </button>
        <small>Replaces the view • Undo to revert</small>
      </div>
      <input
        hidden
        type="file"
        ref={file}
        accept=".obj"
        onChange={(e) => {
          read(e.target.files?.[0], true);
          e.target.value = '';
        }}
      />
      <input
        hidden
        type="file"
        ref={scene}
        accept=".json"
        onChange={(e) => {
          read(e.target.files?.[0], false);
          e.target.value = '';
        }}
      />
      {library ? (
        <AssetLibrary
          insert={(asset, l) => {
            const parts = materialize(asset, placement(), uid, l.id);
            parts[0].name = l.name;
            insert(parts);
          }}
        />
      ) : (
        <>
          <Filter value={q} onChange={search} placeholder="Find a part, light or model" />
          {error && <p className="error-text">{error}</p>}
          <div className="part-palette">
            {kinds
              .filter((k) => (k + ' ' + descriptions[k]).toLowerCase().includes(q.trim().toLowerCase()))
              .map((k) => (
                <button
                  key={k}
                  className="row"
                  onClick={() => (k === 'mesh' ? file.current?.click() : make(k))}
                >
                  <Box size={23} color={makePart(k, '', 0, 0, 0).color} />
                  <div>
                    <strong className="capitalize">{k}</strong>
                    <small>{descriptions[k]}</small>
                  </div>
                </button>
              ))}
            {'cabin house'.includes(q.toLowerCase()) && (
              <button className="row" onClick={house}>
                <House size={23} />
                <div>
                  <strong>Cabin</strong>
                  <small>Grouped building</small>
                </div>
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
