import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  TransformControls,
  type TransformControlsMode,
} from 'three/examples/jsm/controls/TransformControls.js';
import type { Part, World } from '../../shared/types';
import { startPoint } from '../../shared/simulation';
import { makePart } from '../../shared/worlds';
import { dispose, viewport } from './graphics';
import { environment, partModel } from './world';

export type Tool = 'select' | 'terrain' | TransformControlsMode;
export type Brush = { action: 'Raise' | 'Paint' | 'Erase'; size: number; color: string };
export interface StageOptions {
  world: World;
  tool: Tool;
  selected: string;
  brush: Brush;
  snap: boolean;
  onSelect: (id: string) => void;
  onPatch: (id: string, changes: Partial<Part>) => void;
  onInsert: (part: Part) => void;
  onRemove: (id: string) => void;
}
export const round = (v: number) => Math.round(v * 100) / 100;
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
const asAngle = (a: number) => round(THREE.MathUtils.radToDeg(a)) % 360;
export class Stage {
  private view: ReturnType<typeof viewport>;
  private orbit: OrbitControls;
  private transform: TransformControls;
  private grid = new THREE.GridHelper(160, 160, '#165883', '#37465e');
  private meshes = new Map<string, { node: THREE.Group; part: Part }>();
  private outline = new THREE.BoxHelper(new THREE.Group(), 0x2585ff);
  private preview = new THREE.Mesh(
    new THREE.BoxGeometry(),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.62, depthWrite: false }),
  );
  private environment: THREE.Object3D[] = [];
  private events = new AbortController();
  private backdrop?: THREE.Mesh;
  private ray = new THREE.Raycaster();
  private observer: ResizeObserver;
  private frame = 0;
  constructor(
    host: HTMLElement,
    private options: StageOptions,
  ) {
    this.view = viewport(host, 54);
    const { scene, render, camera } = this.view;
    const canvas = render.domElement;
    const start = startPoint(options.world);
    const x = start?.x ?? 0,
      z = (start?.z ?? 0) - 3,
      y = start?.y ?? 1;
    camera.position.set(x + 11, y + 12, z + 17);
    this.orbit = new OrbitControls(camera, canvas);
    this.orbit.target.set(x, y, z);
    this.orbit.maxDistance = 240;
    this.orbit.minDistance = 0.8;
    this.orbit.update();
    this.orbit.addEventListener('change', this.draw);
    this.transform = new TransformControls(camera, canvas);
    this.transform.setSize(0.78);
    this.transform.addEventListener('change', this.draw);
    this.transform.addEventListener('dragging-changed', (e) => {
      this.orbit.enabled = !e.value;
    });
    this.transform.addEventListener('mouseUp', () => {
      const n = this.transform.object;
      if (!n) return;
      const { x, y, z } = n.position;
      const size = (v: number) => round(THREE.MathUtils.clamp(Math.abs(v), 0.1, 300));
      const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(n.quaternion);
      this.options.onPatch(n.userData.id, {
        x: round(x),
        y: round(y),
        z: round(z),
        w: size(n.scale.x),
        h: size(n.scale.y),
        d: size(n.scale.z),
        angle: asAngle(Math.atan2(forward.x, forward.z)),
      });
    });
    this.grid.position.y = 0.016;
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0.29;
    this.preview.visible = this.outline.visible = false;
    scene.add(this.transform.getHelper(), this.grid, this.outline, this.preview);
    this.bindPointer(canvas);
    this.observer = new ResizeObserver(this.draw);
    this.observer.observe(host);
    this.update(options, true);
  }
  private draw = () => {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const { camera } = this.view;
      if (this.outline.visible) this.outline.update();
      this.backdrop?.position.copy(camera.position);
      this.view.draw();
    });
  };
  update(options: StageOptions, force = false) {
    const { world, selected, tool, snap } = options;
    const themeChanged = force || world.theme !== this.options.world.theme;
    const reflective = (w: World) =>
      w.objects.some(
        (o) => o.surface && (o.surface.metalness || ['Mirror', 'Metal'].includes(o.surface.finish ?? '')),
      );
    const updateSky =
      themeChanged ||
      reflective(world) !== reflective(this.options.world) ||
      world.lighting !== this.options.world.lighting ||
      world.sky !== this.options.world.sky;
    this.options = options;
    const { scene } = this.view;
    if (updateSky) {
      this.environment.forEach(dispose);
      const existing = new Set(scene.children);
      this.backdrop = environment(scene, world);
      this.environment = scene.children.filter((n) => !existing.has(n));
    }
    const ids = new Set(world.objects.map((o) => o.id));
    for (const [id, { node }] of this.meshes)
      if (!ids.has(id)) {
        dispose(node);
        this.meshes.delete(id);
      }
    for (const part of world.objects) {
      const prev = this.meshes.get(part.id);
      if (themeChanged || part !== prev?.part) {
        if (prev) dispose(prev.node);
        const node = partModel(part, world.theme);
        this.meshes.set(part.id, { part, node });
        scene.add(node);
      }
    }
    const active = this.meshes.get(selected);
    this.outline.visible = !!active && tool !== 'terrain';
    this.preview.visible = false;
    if (active) this.outline.setFromObject(active.node);
    if (active && tool !== 'select' && tool !== 'terrain') {
      this.transform.setMode(tool);
      this.transform.showX = tool !== 'rotate';
      this.transform.showZ = tool !== 'rotate';
      this.transform.setTranslationSnap(snap ? 0.5 : null);
      this.transform.setScaleSnap(snap ? 0.25 : null);
      this.transform.setRotationSnap(snap ? Math.PI / 12 : null);
      this.transform.attach(active.node);
    } else this.transform.detach();
    this.draw();
  }
  focus(id?: string) {
    const p = id ? this.meshes.get(id)?.part : startPoint(this.options.world);
    if (!p) return;
    const distance = THREE.MathUtils.clamp(Math.max(p.w, p.h, p.d) * 2, 8, 62);
    this.orbit.target.set(p.x, p.y, p.z);
    this.view.camera.position.set(p.x + distance * 0.58, p.y + distance * 0.62, p.z + distance * 0.9);
    this.orbit.update();
    this.draw();
  }
  placement() {
    const x = Math.round(this.orbit.target.x),
      z = Math.round(this.orbit.target.z);
    let y = 0;
    for (const o of this.options.world.objects)
      if (o.solid && Math.abs(o.x - x) < o.w / 2 && Math.abs(o.z - z) < o.d / 2)
        y = Math.max(y, o.y + o.h / 2);
    return { x, y: round(y), z };
  }
  private hit(e: PointerEvent) {
    const { camera, render } = this.view;
    const rect = render.domElement.getBoundingClientRect();
    const point = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      (-(e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.ray.setFromCamera(point, camera);
    const hit = this.ray.intersectObjects(
      [...this.meshes.values()].map((v) => v.node),
      true,
    )[0];
    let node = hit?.object;
    while (node && !node.userData.id && node.parent) node = node.parent;
    return { hit, id: node?.userData.id as string | undefined };
  }
  private terrain(e: PointerEvent, edit: boolean) {
    const { brush } = this.options;
    const { hit, id } = this.hit(e);
    const target = id ? this.meshes.get(id)?.part : undefined;
    const size = brush.size;
    const q =
      hit?.point ??
      this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    this.preview.visible = false;
    if (!q || Math.abs(q.x) > 490 || Math.abs(q.z) > 490) return '';
    const snap = (v: number) => Math.floor(v / size) * size + size / 2;
    const x = snap(q.x),
      z = snap(q.z),
      h = round(size * 0.5),
      y = round((target ? target.y + target.h / 2 : 0) + h / 2);
    if (brush.action === 'Raise') {
      this.preview.position.set(x, y, z);
      this.preview.scale.set(size, h, size);
      this.preview.material.color.set(brush.color);
      this.preview.visible = true;
      if (edit) {
        this.options.onInsert({
          ...makePart('terrain', uid(), x, y, z),
          w: size,
          h,
          d: size,
          color: brush.color,
        });
      }
    } else if (target?.kind === 'terrain') {
      this.preview.position.set(target.x, target.y, target.z);
      this.preview.scale.set(target.w + 0.03, target.h + 0.03, target.d + 0.03);
      this.preview.material.color.set(brush.action === 'Paint' ? brush.color : '#ff3549');
      this.preview.visible = true;
      if (edit) {
        if (brush.action === 'Paint') this.options.onPatch(target.id, { color: brush.color });
        else this.options.onRemove(target.id);
      }
    }
    this.draw();
    return x + ':' + z;
  }
  private bindPointer(canvas: HTMLCanvasElement) {
    const signal = this.events.signal;
    let down: THREE.Vector2 | undefined,
      drawing = false,
      last = '';
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (e.button !== 0) return;
        if (this.options.tool === 'terrain') {
          e.stopImmediatePropagation();
          canvas.setPointerCapture(e.pointerId);
          drawing = true;
          last = this.terrain(e, true);
        } else if (!this.transform.dragging && !this.transform.axis)
          down = new THREE.Vector2(e.clientX, e.clientY);
      },
      { signal, capture: true },
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (this.options.tool !== 'terrain') return;
        const key = this.terrain(e, false);
        if (drawing && key !== last) {
          last = key;
          this.terrain(e, true);
        }
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerup',
      (e) => {
        if (
          down &&
          Math.hypot(down.x - e.clientX, down.y - e.clientY) < 4 &&
          !this.transform.dragging &&
          !this.transform.axis
        ) {
          this.options.onSelect(this.hit(e).id ?? '');
        }
        down = undefined;
        drawing = false;
      },
      { signal, capture: true },
    );
    canvas.addEventListener(
      'pointercancel',
      () => {
        drawing = false;
        down = undefined;
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerleave',
      () => {
        this.preview.visible = false;
        this.draw();
      },
      { signal },
    );
  }
  capture(icon = false) {
    const { render } = this.view;
    const helpers = [this.grid, this.outline, this.transform.getHelper(), this.preview];
    const visible = helpers.map((o) => o.visible);
    helpers.forEach((o) => (o.visible = false));
    this.view.draw();
    const out = document.createElement('canvas'),
      w = (out.width = icon ? 192 : 800),
      h = (out.height = icon ? 192 : 450);
    const ctx = out.getContext('2d')!;
    const src = render.domElement;
    const ratio = Math.max(w / src.width, h / src.height);
    const width = src.width * ratio,
      height = src.height * ratio;
    ctx.drawImage(src, (w - width) / 2, (h - height) / 2, width, height);
    helpers.forEach((o, i) => (o.visible = visible[i]));
    this.draw();
    return out.toDataURL('image/webp', 0.85);
  }
  close() {
    this.events.abort();
    this.observer.disconnect();
    this.orbit.dispose();
    this.transform.detach();
    this.transform.dispose();
    this.transform.getHelper().removeFromParent();
    cancelAnimationFrame(this.frame);
    this.view.close();
  }
}
