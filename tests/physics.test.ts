import { describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import type { ColliderBox, HidingSpot, WaterHazard } from '../src/types/game';

const KITTEN_RADIUS = 0.28;
const STAND_HEIGHT = 0.62;
const CROUCH_HEIGHT = 0.36;

function makeGround(): ColliderBox {
  return {
    id: 'ground',
    minX: -80,
    maxX: 80,
    minY: -1,
    maxY: 0,
    minZ: -50,
    maxZ: 50,
    surface: 'grass',
    tag: 'ground',
    active: true,
  };
}

describe('PhysicsWorld', () => {
  it('blocks standing height (0.62) at minY=0.48 furniture while crouching (0.36) glides cleanly underneath', () => {
    const bench: ColliderBox = {
      id: 'park_bench',
      minX: 2,
      maxX: 6,
      minY: 0.48,
      maxY: 0.9,
      minZ: -1,
      maxZ: 1,
      surface: 'wood',
      tag: 'bench',
      active: true,
      zone: 'park',
    };
    const physics = new PhysicsWorld([makeGround(), bench], [], []);

    // Standing kitten tries to walk +X under the bench
    let standPos = { x: 1.0, y: 0, z: 0 };
    let standHitWall = false;
    for (let i = 0; i < 30; i++) {
      const res = physics.moveAndSlide(
        standPos,
        { x: 5.0, y: 0, z: 0 },
        KITTEN_RADIUS,
        STAND_HEIGHT,
        1 / 60,
      );
      standPos = res.position;
      if (res.hitWall) standHitWall = true;
    }
    expect(standHitWall).toBe(true);
    expect(standPos.x).toBeLessThanOrEqual(bench.minX - KITTEN_RADIUS + 0.01);

    // Crouching kitten glides cleanly underneath the bench and out the other side
    let crouchPos = { x: 1.0, y: 0, z: 0 };
    for (let i = 0; i < 90; i++) {
      const res = physics.moveAndSlide(
        crouchPos,
        { x: 5.0, y: 0, z: 0 },
        KITTEN_RADIUS,
        CROUCH_HEIGHT,
        1 / 60,
      );
      crouchPos = res.position;
      expect(res.hitWall).toBe(false);
    }
    expect(crouchPos.x).toBeGreaterThan(bench.maxX + KITTEN_RADIUS);

    // canStandUp is false while underneath the bench and true once clear
    expect(physics.canStandUp({ x: 4.0, y: 0, z: 0 }, KITTEN_RADIUS, STAND_HEIGHT)).toBe(false);
    expect(physics.canStandUp({ x: 7.0, y: 0, z: 0 }, KITTEN_RADIUS, STAND_HEIGHT)).toBe(true);
  });

  it('snaps onto low step-ups (box.maxY - pos.y <= 0.16) and blocks tall ledges', () => {
    const lowStep: ColliderBox = {
      id: 'porch_step_1',
      minX: 2,
      maxX: 4,
      minY: 0,
      maxY: 0.15,
      minZ: -2,
      maxZ: 2,
      surface: 'stone',
      tag: 'step',
      active: true,
    };
    const tallWall: ColliderBox = {
      id: 'tall_wall',
      minX: 6,
      maxX: 7,
      minY: 0,
      maxY: 1.5,
      minZ: -2,
      maxZ: 2,
      surface: 'stone',
      tag: 'wall',
      active: true,
    };
    const physics = new PhysicsWorld([makeGround(), lowStep, tallWall], [], []);

    let pos = { x: 1.5, y: 0, z: 0 };
    let landedSurface = 'grass';
    let groundedOnStep = false;
    for (let i = 0; i < 30; i++) {
      const res = physics.moveAndSlide(
        pos,
        { x: 4.0, y: -0.1, z: 0 },
        KITTEN_RADIUS,
        STAND_HEIGHT,
        1 / 60,
      );
      pos = res.position;
      if (pos.x > 2.0 && pos.y >= 0.14) {
        groundedOnStep = res.grounded;
        landedSurface = res.groundSurface;
      }
    }
    expect(groundedOnStep).toBe(true);
    expect(pos.y).toBeCloseTo(0.15, 2);
    expect(landedSurface).toBe('stone');

    // Tall wall cannot be stepped up
    let wallPos = { x: 5.4, y: 0, z: 0 };
    let hitTallWall = false;
    for (let i = 0; i < 20; i++) {
      const res = physics.moveAndSlide(
        wallPos,
        { x: 4.0, y: 0, z: 0 },
        KITTEN_RADIUS,
        STAND_HEIGHT,
        1 / 60,
      );
      wallPos = res.position;
      if (res.hitWall) hitTallWall = true;
    }
    expect(hitTallWall).toBe(true);
    expect(wallPos.x).toBeLessThanOrEqual(tallWall.minX - KITTEN_RADIUS + 0.01);
  });

  it('resolves vertical ceiling collision beneath overhangs', () => {
    const table: ColliderBox = {
      id: 'cafe_table',
      minX: -2,
      maxX: 2,
      minY: 0.48,
      maxY: 0.8,
      minZ: -2,
      maxZ: 2,
      surface: 'wood',
      tag: 'table',
      active: true,
    };
    const physics = new PhysicsWorld([makeGround(), table], [], []);

    // Crouched kitten beneath table jumps upward -> clamped so pos.y + CROUCH_HEIGHT <= 0.48
    const res = physics.moveAndSlide(
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 6.0, z: 0 },
      KITTEN_RADIUS,
      CROUCH_HEIGHT,
      0.1,
    );
    expect(res.position.y).toBeCloseTo(table.minY - CROUCH_HEIGHT, 3);
    expect(res.velocity.y).toBeLessThanOrEqual(0);
  });

  it('slides smoothly along walls and clamps to world boundaries', () => {
    const wall: ColliderBox = {
      id: 'fence_seg',
      minX: 3,
      maxX: 4,
      minY: 0,
      maxY: 2.0,
      minZ: -5,
      maxZ: 5,
      surface: 'wood',
      tag: 'fence',
      active: true,
    };
    const physics = new PhysicsWorld([makeGround(), wall], [], [], -10, 10, -10, 10);

    // Move diagonally (+X, +Z) into the fence
    let pos = { x: 2.6, y: 0, z: 0 };
    const res = physics.moveAndSlide(
      pos,
      { x: 4.0, y: 0, z: 4.0 },
      KITTEN_RADIUS,
      STAND_HEIGHT,
      0.1,
    );
    expect(res.hitWall).toBe(true);
    expect(res.position.x).toBeLessThanOrEqual(wall.minX - KITTEN_RADIUS + 0.01);
    expect(res.position.z).toBeGreaterThan(0.2);

    // World boundary clamp
    const clampRes = physics.moveAndSlide(
      { x: 9.8, y: 0, z: -9.8 },
      { x: 10.0, y: 0, z: -10.0 },
      KITTEN_RADIUS,
      STAND_HEIGHT,
      0.2,
    );
    expect(clampRes.position.x).toBeLessThanOrEqual(10);
    expect(clampRes.position.z).toBeGreaterThanOrEqual(-10);
  });

  it('toggles gates with setGateActive and updates collider activity and line of sight', () => {
    const gateBox: ColliderBox = {
      id: 'gate_col',
      minX: 4,
      maxX: 4.4,
      minY: 0,
      maxY: 2.0,
      minZ: -2,
      maxZ: 2,
      surface: 'wood',
      tag: 'gate',
      active: true,
      gateId: 'gate_backyard',
    };
    const physics = new PhysicsWorld([makeGround(), gateBox], [], []);

    // Closed gate blocks movement and line of sight
    expect(physics.getActiveColliders().some((c) => c.gateId === 'gate_backyard')).toBe(true);
    expect(physics.hasLineOfSight({ x: 2, y: 0.4, z: 0 }, { x: 6, y: 0.4, z: 0 })).toBe(false);
    const blocked = physics.moveAndSlide(
      { x: 3.6, y: 0, z: 0 },
      { x: 5.0, y: 0, z: 0 },
      KITTEN_RADIUS,
      STAND_HEIGHT,
      0.1,
    );
    expect(blocked.hitWall).toBe(true);
    expect(blocked.position.x).toBeLessThanOrEqual(4 - KITTEN_RADIUS + 0.01);

    // Open gate clears passage and line of sight
    physics.setGateActive('gate_backyard', false);
    expect(physics.getActiveColliders().some((c) => c.gateId === 'gate_backyard')).toBe(false);
    expect(physics.hasLineOfSight({ x: 2, y: 0.4, z: 0 }, { x: 6, y: 0.4, z: 0 })).toBe(true);

    let passPos = { x: 3.6, y: 0, z: 0 };
    for (let i = 0; i < 20; i++) {
      const res = physics.moveAndSlide(
        passPos,
        { x: 5.0, y: 0, z: 0 },
        KITTEN_RADIUS,
        STAND_HEIGHT,
        1 / 60,
      );
      passPos = res.position;
      expect(res.hitWall).toBe(false);
    }
    expect(passPos.x).toBeGreaterThan(4.6);

    // Re-closing gate blocks again
    physics.setGateActive('gate_backyard', true);
    expect(physics.hasLineOfSight({ x: 2, y: 0.4, z: 0 }, { x: 6, y: 0.4, z: 0 })).toBe(false);
  });

  it('detects water hazard in pond while stepping stones and bridges keep kitten safe', () => {
    const pond: WaterHazard = {
      id: 'duck_pond',
      minX: -18,
      maxX: -4,
      minZ: -1,
      maxZ: 15,
      surfaceY: -0.15,
      safeRespawn: { x: -20, y: 0, z: 0 },
    };
    const steppingStone: ColliderBox = {
      id: 'stone_1',
      minX: -14,
      maxX: -12,
      minY: -0.3,
      maxY: 0.22,
      minZ: 8,
      maxZ: 10,
      surface: 'stone',
      tag: 'platform',
      active: true,
    };
    const bridgeDeck: ColliderBox = {
      id: 'bridge_deck',
      minX: -18,
      maxX: -4,
      minY: 0.4,
      maxY: 0.55,
      minZ: -2.6,
      maxZ: 2.6,
      surface: 'wood',
      tag: 'platform',
      active: true,
    };
    const physics = new PhysicsWorld([makeGround(), steppingStone, bridgeDeck], [], [pond]);

    // Open pond water triggers hazard
    expect(physics.checkWaterHazard({ x: -10, y: -0.15, z: 6 })).toEqual(pond);
    // Standing on stepping stone is safe
    expect(physics.checkWaterHazard({ x: -13, y: 0.22, z: 9 })).toBeNull();
    // Standing on wooden bridge is safe
    expect(physics.checkWaterHazard({ x: -11, y: 0.55, z: 0.5 })).toBeNull();
    // Outside pond is safe
    expect(physics.checkWaterHazard({ x: -22, y: 0, z: 6 })).toBeNull();
  });

  it('evaluates hiding spots respecting requiresCrouch', () => {
    const bush: HidingSpot = {
      id: 'bush_1',
      kind: 'bush',
      center: { x: 0, y: 0.4, z: 0 },
      halfExtents: { x: 1.0, y: 0.8, z: 1.0 },
      requiresCrouch: true,
      zone: 'park',
    };
    const physics = new PhysicsWorld([makeGround()], [bush], []);

    expect(physics.checkHidingSpot({ x: 0, y: 0, z: 0 }, false)).toBeNull();
    expect(physics.checkHidingSpot({ x: 0, y: 0, z: 0 }, true)).toEqual(bush);
    expect(physics.checkHidingSpot({ x: 3, y: 0, z: 0 }, true)).toBeNull();
  });

  it('snaps onto a 0.16 step even under downward gravity velocity (-0.35)', () => {
    const step16: ColliderBox = {
      id: 'step_016',
      minX: 2.0,
      maxX: 4.0,
      minY: 0,
      maxY: 0.16,
      minZ: -2,
      maxZ: 2,
      surface: 'wood',
      tag: 'step',
      active: true,
    };
    const physics = new PhysicsWorld([makeGround(), step16], [], []);

    let pos = { x: 1.5, y: 0, z: 0 };
    let climbed = false;
    for (let i = 0; i < 30; i++) {
      const res = physics.moveAndSlide(
        pos,
        { x: 5.0, y: -0.35, z: 0 },
        KITTEN_RADIUS,
        STAND_HEIGHT,
        1 / 60,
      );
      pos = res.position;
      expect(res.hitWall).toBe(false);
      if (pos.x > 2.0 && pos.y >= 0.159 && res.grounded) {
        climbed = true;
      }
    }
    expect(climbed).toBe(true);
    expect(pos.y).toBeCloseTo(0.16, 2);
  });

  it('does not trigger checkWaterHazard on dry ground at y=0 at the pond rim, but triggers at y=-0.15 in pond', () => {
    const pond: WaterHazard = {
      id: 'duck_pond',
      minX: -18,
      maxX: -4,
      minZ: -1,
      maxZ: 15,
      surfaceY: -0.15,
      safeRespawn: { x: -20, y: 0, z: 0 },
    };
    const physics = new PhysicsWorld([makeGround()], [], [pond]);

    // Dry ground at y = 0 right at the pond rim (above water surface) is safe
    expect(physics.checkWaterHazard({ x: -17.85, y: 0, z: 5 })).toBeNull();
    // Dropping into the pond water at surfaceY = -0.15 triggers the hazard
    expect(physics.checkWaterHazard({ x: -17.85, y: -0.15, z: 5 })).toEqual(pond);
  });
});
