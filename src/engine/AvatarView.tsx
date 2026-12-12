import { useEffect, useRef, useState } from 'react';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Pause, Play, RotateCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { disc, dispose, lights, shape, viewport } from './graphics';
import { avatarModel } from './avatar';
import type { Avatar, Item } from '../../shared/types';
import { Portrait } from '../components/Portrait';
import { useApp } from '../client';

export default function AvatarView({
  avatar,
  items,
  back = false,
}: {
  avatar: Avatar;
  items: Item[];
  back?: boolean;
}) {
  const { state } = useApp();
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<ReturnType<typeof viewport> | null>(null);
  const controls = useRef<OrbitControls | null>(null);
  const rig = useRef<ReturnType<typeof avatarModel> | null>(null);
  const [failed, setFailed] = useState(false);
  const [paused, setPaused] = useState(false);
  const pause = useRef(false);
  useEffect(() => {
    if (!host.current) return;
    try {
      engine.current = viewport(host.current, 33);
    } catch {
      setFailed(true);
      return;
    }
    const { camera, render, scene } = engine.current;
    camera.position.set(2.4, 3.1, 7);
    const orbit = new OrbitControls(camera, render.domElement);
    controls.current = orbit;
    orbit.enablePan = false;
    orbit.enableDamping = true;
    orbit.target.set(0, 1.64, 0);
    orbit.minDistance = 3.3;
    orbit.maxDistance = 13;
    orbit.minPolarAngle = 0.45;
    orbit.maxPolarAngle = 1.69;
    orbit.update();
    orbit.saveState();
    lights(scene);
    shape(scene, 'cylinder', '#444e78', 0, -0.14, 0, 3.7, 0.215, 3.7);
    shape(scene, 'cylinder', '#637cb2', 0, -0.048, 0, 3.74, 0.045, 3.74);
    shape(scene, 'cylinder', '#535f86', 0, -0.02, 0, 3.66, 0.045, 3.66);
    disc(scene, 0, 0.012, 0, 2.07, 1.29, '#020b1e', 0.28);
    let time = 0,
      last = performance.now();
    render.setAnimationLoop((now) => {
      if (now - last < 24) return;
      if (!pause.current) time += Math.min(0.1, (now - last) / 1000);
      last = now;
      rig.current?.pose(time);
      orbit.update();
      render.render(scene, camera);
    });
    return () => {
      orbit.dispose();
      engine.current?.close();
      engine.current = null;
    };
  }, []);
  useEffect(() => {
    if (!engine.current) return;
    if (rig.current) dispose(rig.current.root);
    rig.current = avatarModel(avatar, items);
    rig.current.root.rotation.y = back ? Math.PI : 0;
    engine.current.scene.add(rig.current.root);
  }, [avatar, items, back]);
  const zoom = (factor: number) => {
    const c = controls.current;
    if (c) {
      c.object.position.sub(c.target).multiplyScalar(factor).add(c.target);
      c.update();
    }
  };
  if (failed)
    return (
      <div className="avatar-stage preview-fallback">
        <Portrait person={{ ...state.me, avatar }} size={160} />
        <small>Enable WebGL for a 3D preview.</small>
      </div>
    );
  return (
    <div className="avatar-stage">
      <div className="view-canvas" ref={host} />
      <div className="avatar-tools row">
        <button className="icon-btn" title="Reset view" onClick={() => controls.current?.reset()}>
          <RotateCcw size={17} />
        </button>
        <button className="icon-btn" title="Zoom out" onClick={() => zoom(1.18)}>
          <ZoomOut size={18} />
        </button>
        <button className="icon-btn" title="Zoom in" onClick={() => zoom(0.83)}>
          <ZoomIn size={18} />
        </button>
        <button
          className="icon-btn"
          title={paused ? 'Play animation' : 'Pause animation'}
          onClick={() => {
            pause.current = !paused;
            setPaused(!paused);
          }}
        >
          {paused ? <Play size={17} /> : <Pause size={17} />}
        </button>
        <button
          className="icon-btn"
          title="Turn around"
          onClick={() => {
            if (rig.current) rig.current.root.rotation.y += Math.PI;
          }}
        >
          <RotateCw size={17} />
        </button>
      </div>
    </div>
  );
}
