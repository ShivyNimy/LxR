import {
  World as Physics,
  Body,
  Box,
  Sphere,
  Cylinder,
  Vec3,
  DistanceConstraint,
  SAPBroadphase,
  Material,
  ContactMaterial,
} from 'cannon-es';
import type { Part, PlayerState, World, PropState } from './types';

// Created only for worlds that request rigid bodies. Character motors remain
// authoritative kinematic proxies, independent of the browser's render rate.
export class RigidScene {
  private sim = new Physics({ allowSleep: true });
  private props = new Map<string, Body>();
  private players = new Map<number, Body>();
  private movers: Part[];
  constructor(world: World) {
    this.sim.gravity.set(0, -(world.gravity ?? 27), 0);
    this.sim.broadphase = new SAPBroadphase(this.sim);
    this.movers = world.objects.filter((o) => o.physics);
    const ground = new Material();
    this.sim.defaultMaterial = ground;
    for (const p of world.objects) {
      if (!p.solid && !p.physics && !this.movers.some((o) => o.physics?.anchor === p.id)) continue;
      const material = p.physics
        ? new Material({ friction: p.physics.friction, restitution: p.physics.bounce })
        : ground;
      if (p.physics)
        this.sim.addContactMaterial(
          new ContactMaterial(ground, material, {
            friction: p.physics.friction,
            restitution: p.physics.bounce,
          }),
        );
      const body = new Body({
        mass: p.physics?.mass ?? 0,
        material,
        shape:
          p.kind === 'sphere'
            ? new Sphere(p.w / 2)
            : p.kind === 'cylinder'
              ? new Cylinder(p.w / 2, p.w / 2, p.h, 12)
              : new Box(new Vec3(p.w / 2, p.h / 2, p.d / 2)),
        position: new Vec3(p.x, p.y, p.z),
        collisionResponse: p.solid || !!p.physics,
      });
      body.quaternion.setFromEuler(0, (p.angle * Math.PI) / 180, 0);
      body.initQuaternion.copy(body.quaternion);
      this.sim.addBody(body);
      this.props.set(p.id, body);
    }
    for (const p of this.movers) {
      const anchor = this.props.get(p.physics!.anchor ?? '');
      if (anchor) {
        const constraint = new DistanceConstraint(anchor, this.props.get(p.id)!, undefined, 5000);
        this.sim.addConstraint(constraint);
      }
    }
  }
  shift(p: Part) {
    const b = this.props.get(p.id);
    if (!b) return;
    b.position.set(p.x, p.y, p.z);
    b.aabbNeedsUpdate = true;
    b.wakeUp();
  }
  impulse(p: Part, v: number[]) {
    const body = this.props.get(p.id);
    if (body && p.physics) body.applyImpulse(new Vec3(...v));
  }
  step(dt: number, players: PlayerState[], floor: number) {
    for (const [id, body] of this.players)
      if (!players.some((p) => p.id === id)) {
        this.sim.removeBody(body);
        this.players.delete(id);
      }
    for (const p of players) {
      let proxy = this.players.get(p.id);
      if (!proxy) {
        proxy = new Body({ type: Body.KINEMATIC, shape: new Cylinder(0.52, 0.52, 1.8, 10) });
        this.sim.addBody(proxy);
        this.players.set(p.id, proxy);
      }
      const dx = p.x - proxy.position.x,
        dz = p.z - proxy.position.z;
      if (Math.abs(dx) + Math.abs(dz) < 1.5) proxy.velocity.set(dx / dt, 0, dz / dt);
      else {
        proxy.position.set(p.x, p.y + 0.94, p.z);
        proxy.velocity.setZero();
      }
      proxy.position.y = p.y + 0.94;
      proxy.aabbNeedsUpdate = true;
    }
    this.sim.step(dt * 0.5);
    this.sim.step(dt * 0.5);
    for (const p of this.movers) {
      const b = this.props.get(p.id)!;
      if (!(b.position.y >= floor && b.position.length() < 1050 && b.velocity.lengthSquared() < 250000)) {
        b.position.copy(b.initPosition);
        b.quaternion.copy(b.initQuaternion);
        b.angularVelocity.setZero();
        b.velocity.setZero();
        b.aabbNeedsUpdate = true;
      }
      p.x = b.position.x;
      p.y = b.position.y;
      p.z = b.position.z;
    }
  }
  state(p: Part): PropState {
    const q = this.props.get(p.id)?.quaternion;
    return { id: p.id, x: p.x, y: p.y, z: p.z, color: p.color, q: q && [q.x, q.y, q.z, q.w] };
  }
}
