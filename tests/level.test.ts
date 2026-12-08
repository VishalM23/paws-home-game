import { describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import { KittenController } from '../src/entities/KittenController';
import type { InputSnapshot } from '../src/types/game';
import {
  CHECKPOINTS,
  GATES,
  HIDING_SPOTS,
  KITTEN_SPAWN,
  MOMMY_POSITION,
  NPC_SPECS,
  TREATS,
  WATER_HAZARDS,
  WORLD_BOUNDS,
  WORLD_COLLIDERS,
  ZONE_ATMOSPHERES,
  getZoneForX,
} from '../src/world/LevelData';

const KITTEN_RADIUS = 0.28;
const STAND_HEIGHT = 0.62;
const CROUCH_HEIGHT = 0.36;

describe('LevelData integrity', () => {
  const physics = new PhysicsWorld(WORLD_COLLIDERS, HIDING_SPOTS, WATER_HAZARDS);

  it('defines all 4 zones, atmospheres, and 4 non-trapped checkpoints + spawn + Mommy', () => {
    expect(WORLD_BOUNDS.minX).toBeLessThan(WORLD_BOUNDS.maxX);
    expect(WORLD_BOUNDS.minZ).toBeLessThan(WORLD_BOUNDS.maxZ);

    const expectedZones = ['backyard', 'park', 'market', 'courtyard'] as const;
    expect(ZONE_ATMOSPHERES.map((z) => z.id)).toEqual([...expectedZones]);
    expect(getZoneForX(-66)).toBe('backyard');
    expect(getZoneForX(-10)).toBe('park');
    expect(getZoneForX(28)).toBe('market');
    expect(getZoneForX(65)).toBe('courtyard');

    expect(CHECKPOINTS).toHaveLength(4);
    for (const z of expectedZones) {
      expect(CHECKPOINTS.some((cp) => cp.zone === z)).toBe(true);
    }

    // Spawn, Mommy, and every checkpoint must not be trapped in colliders or water
    const testPoints = [
      KITTEN_SPAWN,
      MOMMY_POSITION,
      ...CHECKPOINTS.map((cp) => cp.position),
    ];
    for (const pt of testPoints) {
      expect(physics.checkWaterHazard(pt)).toBeNull();
      expect(physics.canStandUp(pt, KITTEN_RADIUS, STAND_HEIGHT)).toBe(true);
      // Able to nudge slightly in at least one horizontal direction without hitting a wall
      const moveX = physics.moveAndSlide(
        pt,
        { x: 2.0, y: 0, z: 0 },
        KITTEN_RADIUS,
        STAND_HEIGHT,
        0.05,
      );
      const moveZ = physics.moveAndSlide(
        pt,
        { x: 0, y: 0, z: 2.0 },
        KITTEN_RADIUS,
        STAND_HEIGHT,
        0.05,
      );
      expect(!moveX.hitWall || !moveZ.hitWall).toBe(true);
    }
  });

  it('defines all 10 named NPCs with valid dispositions, props, and cross-references', () => {
    expect(NPC_SPECS).toHaveLength(10);

    const byName = new Map(NPC_SPECS.map((n) => [n.name, n]));
    const gateIds = new Set(GATES.map((g) => g.id));
    const npcIds = new Set(NPC_SPECS.map((n) => n.id));

    expect(byName.get('Mrs. Maple')?.disposition).toBe('kind');
    expect(byName.get('Mrs. Maple')?.heldProp).toBe('watering_can');
    expect(byName.get('Mrs. Maple')?.rewardTreat).toBe('milk');
    expect(byName.get('Mrs. Maple')?.unlocksGateId).toBe('gate_backyard');

    expect(byName.get('Benny')?.disposition).toBe('kind');
    expect(byName.get('Benny')?.heldProp).toBe('fish_bucket');
    expect(byName.get('Benny')?.rewardTreat).toBe('fish');

    expect(byName.get('Grumpy Greg')?.disposition).toBe('obvious_meanie');
    expect(byName.get('Grumpy Greg')?.heldProp).toBe('broom');

    expect(byName.get('Sneaky Sal')?.disposition).toBe('disguised_meanie');
    expect(byName.get('Sneaky Sal')?.hiddenProp).toBe('spray_bottle');

    expect(byName.get('Chef Pip')?.disposition).toBe('kind');
    expect(byName.get('Chef Pip')?.heldProp).toBe('whisk');
    expect(byName.get('Chef Pip')?.rewardTreat).toBe('pastry');
    expect(byName.get('Chef Pip')?.unlocksGateId).toBe('gate_bakery_shortcut');

    expect(byName.get('Mina')?.disposition).toBe('kind');
    expect(byName.get('Mina')?.heldProp).toBe('yarn_ball');
    expect(byName.get('Mina')?.distractTargetNpcId).toBeDefined();
    expect(npcIds.has(byName.get('Mina')!.distractTargetNpcId!)).toBe(true);
    expect(byName.get('Mina')?.distractTargetPos).toBeDefined();

    expect(byName.get('Grouch Gus')?.disposition).toBe('obvious_meanie');
    expect(byName.get('Grouch Gus')?.heldProp).toBe('broom');

    expect(byName.get('Sly Victor')?.disposition).toBe('disguised_meanie');
    expect(byName.get('Sly Victor')?.hiddenProp).toBe('net');

    expect(byName.get('Caretaker Carl')?.disposition).toBe('obvious_meanie');
    expect(byName.get('Caretaker Carl')?.heldProp).toBe('broom');

    expect(byName.get('Gardener Joy')?.disposition).toBe('kind');
    expect(byName.get('Gardener Joy')?.heldProp).toBe('trowel');
    expect(byName.get('Gardener Joy')?.rewardTreat).toBe('catnip');
    expect(byName.get('Gardener Joy')?.unlocksGateId).toBe('gate_vine_trellis');

    for (const npc of NPC_SPECS) {
      expect(npc.patrolPoints.length).toBeGreaterThanOrEqual(1);
      expect(npc.visionRange).toBeGreaterThan(0);
      expect(npc.chaseSpeed).toBeGreaterThanOrEqual(npc.patrolSpeed);
      if (npc.unlocksGateId) {
        expect(gateIds.has(npc.unlocksGateId)).toBe(true);
      }
      expect(physics.checkWaterHazard(npc.spawnPos)).toBeNull();
    }
  });

  it('matches all GATES to active WORLD_COLLIDERS and validates HIDING_SPOTS, WATER_HAZARDS, and TREATS', () => {
    expect(GATES.length).toBeGreaterThanOrEqual(3);
    for (const gate of GATES) {
      const col = WORLD_COLLIDERS.find((c) => c.id === gate.colliderId);
      expect(col).toBeDefined();
      expect(col?.active).toBe(true);
      expect(col?.gateId).toBe(gate.id);
    }

    expect(HIDING_SPOTS.length).toBeGreaterThan(0);
    for (const spot of HIDING_SPOTS) {
      expect(spot.halfExtents.x).toBeGreaterThan(0);
      expect(spot.halfExtents.y).toBeGreaterThan(0);
      expect(spot.halfExtents.z).toBeGreaterThan(0);
    }

    expect(WATER_HAZARDS.length).toBeGreaterThan(0);
    for (const hazard of WATER_HAZARDS) {
      expect(hazard.maxX).toBeGreaterThan(hazard.minX);
      expect(hazard.maxZ).toBeGreaterThan(hazard.minZ);
      expect(physics.checkWaterHazard(hazard.safeRespawn)).toBeNull();
    }

    expect(TREATS.length).toBeGreaterThanOrEqual(4);
    for (const treat of TREATS) {
      expect(treat.healAmount).toBeGreaterThan(0);
      expect(physics.checkWaterHazard(treat.position)).toBeNull();
    }
  });

  it('provides non-NPC alternate route clearance across all 4 zones', () => {
    // Zone 1: Crates over low picket fence at x = -35, z in [11.5, 16.5]
    const lowFence = WORLD_COLLIDERS.find(
      (c) =>
        c.active &&
        c.minX <= -35 &&
        c.maxX >= -35 &&
        c.minZ <= 14 &&
        c.maxZ >= 14,
    );
    expect(lowFence).toBeDefined();
    expect(lowFence!.maxY).toBeLessThanOrEqual(1.15);

    const backyardClimbCrates = WORLD_COLLIDERS.filter(
      (c) =>
        c.active &&
        (c.tag === 'platform' || c.tag === 'step') &&
        c.minX >= -43 &&
        c.maxX <= -34.9 &&
        c.minZ >= 9 &&
        c.maxZ <= 18 &&
        c.maxY >= 0.5,
    );
    expect(backyardClimbCrates.length).toBeGreaterThanOrEqual(2);
    expect(Math.max(...backyardClimbCrates.map((c) => c.maxY))).toBeGreaterThanOrEqual(1.1);

    // Zone 2: Stepping stones over pond + crouch-clear benches + open archways at x = 10
    const pond = WATER_HAZARDS[0];
    const stonesInPond = WORLD_COLLIDERS.filter(
      (c) =>
        c.active &&
        c.maxY > pond.surfaceY &&
        c.minX >= pond.minX &&
        c.maxX <= pond.maxX &&
        c.minZ >= pond.minZ + 4 &&
        c.maxZ <= pond.maxZ,
    );
    expect(stonesInPond.length).toBeGreaterThanOrEqual(3);
    for (const stone of stonesInPond) {
      const center = {
        x: (stone.minX + stone.maxX) / 2,
        y: stone.maxY,
        z: (stone.minZ + stone.maxZ) / 2,
      };
      expect(physics.checkWaterHazard(center)).toBeNull();
    }

    const parkBenches = HIDING_SPOTS.filter((s) => s.zone === 'park' && s.kind === 'bench');
    expect(parkBenches.length).toBeGreaterThanOrEqual(1);
    for (const bench of parkBenches) {
      // Crouching fits underneath without colliding; standing is blocked
      const underPos = { x: bench.center.x, y: 0, z: bench.center.z };
      expect(physics.canStandUp(underPos, KITTEN_RADIUS, STAND_HEIGHT)).toBe(false);
      const slide = physics.moveAndSlide(
        { x: bench.center.x - 0.1, y: 0, z: bench.center.z },
        { x: 2.0, y: 0, z: 0 },
        KITTEN_RADIUS,
        CROUCH_HEIGHT,
        1 / 60,
      );
      expect(slide.hitWall).toBe(false);
    }

    // Park exit arches at x = 10 (central z ~ 0 and north stealth z ~ -18) are passable
    for (const archZ of [0, -18]) {
      let p = { x: 9.2, y: 0, z: archZ };
      for (let i = 0; i < 20; i++) {
        const res = physics.moveAndSlide(p, { x: 5.0, y: 0, z: 0 }, KITTEN_RADIUS, STAND_HEIGHT, 1 / 60);
        p = res.position;
        expect(res.hitWall).toBe(false);
      }
      expect(p.x).toBeGreaterThan(10.5);
    }

    // Zone 3: Parkour crates + 3 striped awnings + arch ledge with gaps <= 3.0 & open arch at x = 50
    const marketParkour = WORLD_COLLIDERS.filter(
      (c) =>
        c.active &&
        (c.tag === 'platform' || c.tag === 'step') &&
        c.minX >= 20 &&
        c.maxX <= 50 &&
        c.maxY >= 0.7 &&
        c.minZ <= 8 &&
        c.maxZ >= 3,
    ).sort((a, b) => a.minX - b.minX);
    expect(marketParkour.length).toBeGreaterThanOrEqual(6);
    for (let i = 1; i < marketParkour.length; i++) {
      const gapX = marketParkour[i].minX - marketParkour[i - 1].maxX;
      expect(gapX).toBeLessThanOrEqual(3.0);
    }

    const cafeTables = HIDING_SPOTS.filter((s) => s.zone === 'market' && s.kind === 'table');
    expect(cafeTables.length).toBeGreaterThanOrEqual(1);
    for (const table of cafeTables) {
      expect(
        physics.canStandUp({ x: table.center.x, y: 0, z: table.center.z }, KITTEN_RADIUS, STAND_HEIGHT),
      ).toBe(false);
    }

    let marketExit = { x: 49.2, y: 0, z: 0 };
    for (let i = 0; i < 20; i++) {
      const res = physics.moveAndSlide(
        marketExit,
        { x: 5.0, y: 0, z: 0 },
        KITTEN_RADIUS,
        STAND_HEIGHT,
        1 / 60,
      );
      marketExit = res.position;
      expect(res.hitWall).toBe(false);
    }
    expect(marketExit.x).toBeGreaterThan(50.5);

    // Zone 4: Crates over low planter wall at x = 62, z in [11.5, 16.5]
    const lowPlanter = WORLD_COLLIDERS.find(
      (c) =>
        c.active &&
        c.minX <= 62 &&
        c.maxX >= 62 &&
        c.minZ <= 14 &&
        c.maxZ >= 14,
    );
    expect(lowPlanter).toBeDefined();
    expect(lowPlanter!.maxY).toBeLessThanOrEqual(1.15);

    const courtyardCrates = WORLD_COLLIDERS.filter(
      (c) =>
        c.active &&
        (c.tag === 'platform' || c.tag === 'step') &&
        c.minX >= 57 &&
        c.maxX <= 62.1 &&
        c.minZ >= 9 &&
        c.maxZ <= 18 &&
        c.maxY >= 0.5,
    );
    expect(courtyardCrates.length).toBeGreaterThanOrEqual(2);
    expect(Math.max(...courtyardCrates.map((c) => c.maxY))).toBeGreaterThanOrEqual(1.2);
  });

  it('smoothly walks up backyard porch, across park bridge ramps, and up courtyard porch without jumping, and keeps pond rim safe', () => {
    const walkInput = (moveZ: number): InputSnapshot => ({
      moveX: 0,
      moveZ,
      jumpPressed: false,
      jumpHeld: false,
      crouchHeld: false,
      meowPressed: false,
      trustPressed: false,
      sniffHeld: false,
      pausePressed: false,
      cameraDeltaYaw: 0,
      cameraDeltaPitch: 0,
      cameraZoomDelta: 0,
      pointerLocked: false,
    });

    const controller = new KittenController(CHECKPOINTS[0]);
    const walkEast = walkInput(1);
    const walkWest = walkInput(-1);
    const eastCameraYaw = Math.PI / 2;

    // 1. Backyard porch step -> porch deck (walking -X from (-67.5, 0, 0))
    controller.respawnAt({ x: -67.5, y: 0, z: 0 }, -Math.PI / 2, true);
    for (let i = 0; i < 90; i++) {
      controller.update(1 / 60, walkWest, eastCameraYaw, physics);
    }
    const backyardState = controller.getState();
    expect(backyardState.position.x).toBeLessThan(-69.5);
    expect(backyardState.position.y).toBeCloseTo(0.32, 2);
    expect(backyardState.grounded).toBe(true);

    // 2. Park bridge west ramp -> deck -> east ramp (walking +X from (-21.2, 0, 0))
    controller.respawnAt({ x: -21.2, y: 0, z: 0 }, eastCameraYaw, true);
    let reachedDeckHeight = false;
    for (let i = 0; i < 240; i++) {
      const ev = controller.update(1 / 60, walkEast, eastCameraYaw, physics);
      expect(ev.fellInWater).toBeNull();
      const st = controller.getState();
      if (st.position.x > -17 && st.position.x < -5 && st.position.y >= 0.54) {
        reachedDeckHeight = true;
      }
    }
    const afterBridge = controller.getState();
    expect(reachedDeckHeight).toBe(true);
    expect(afterBridge.position.x).toBeGreaterThan(-1.2);
    expect(afterBridge.position.y).toBeCloseTo(0, 2);

    // 3. Courtyard porch steps -> porch deck (walking +X from (62.8, 0, 0))
    controller.respawnAt({ x: 62.8, y: 0, z: 0 }, eastCameraYaw, true);
    for (let i = 0; i < 90; i++) {
      controller.update(1 / 60, walkEast, eastCameraYaw, physics);
    }
    const courtyardState = controller.getState();
    expect(courtyardState.position.x).toBeGreaterThan(66.2);
    expect(courtyardState.position.y).toBeCloseTo(0.45, 2);
    expect(courtyardState.grounded).toBe(true);

    // 4. Dry grass at (-17.85, 0, 5) beside the pond rim does NOT trigger checkWaterHazard
    expect(physics.checkWaterHazard({ x: -17.85, y: 0, z: 5 })).toBeNull();
  });
});
