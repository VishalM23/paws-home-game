import { describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import { HumanNPC } from '../src/entities/HumanNPC';
import { KittenController } from '../src/entities/KittenController';
import type {
  CheckpointDef,
  ColliderBox,
  InputSnapshot,
  KittenState,
  NPCSpec,
} from '../src/types/game';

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

function makeKittenState(overrides: Partial<KittenState> = {}): KittenState {
  return {
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    yaw: 0,
    grounded: true,
    crouching: false,
    hidden: false,
    sniffing: false,
    action: 'idle',
    surface: 'grass',
    courageHearts: 3,
    maxHearts: 3,
    invulnerableTimer: 0,
    speedBoostTimer: 0,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    meowTimer: 0,
    nuzzleTimer: 0,
    activeCheckpointId: 'cp_test',
    currentZone: 'backyard',
    ...overrides,
  };
}

function makeKindSpec(overrides: Partial<NPCSpec> = {}): NPCSpec {
  return {
    id: 'npc_maple',
    name: 'Mrs. Maple',
    zone: 'backyard',
    disposition: 'kind',
    spawnPos: { x: 0, y: 0, z: 0 },
    patrolPoints: [{ x: 0, y: 0, z: 0 }],
    facingYaw: 0,
    heldProp: 'watering_can',
    hiddenProp: 'none',
    visionRange: 10,
    visionAngleDeg: 360,
    patrolSpeed: 1.5,
    chaseSpeed: 3.0,
    unlocksGateId: 'gate_backyard',
    rewardTreat: 'milk',
    appearance: {
      shirtColor: 0xe8b48a,
      pantsColor: 0x5c6d7e,
      hairColor: 0xd9d2c9,
      skinColor: 0xf4ccb0,
      hatType: 'sunhat',
      accessory: 'apron',
    },
    ...overrides,
  };
}

function makeObviousMeanieSpec(overrides: Partial<NPCSpec> = {}): NPCSpec {
  return {
    id: 'npc_greg',
    name: 'Grumpy Greg',
    zone: 'park',
    disposition: 'obvious_meanie',
    spawnPos: { x: 0, y: 0, z: 0 },
    patrolPoints: [
      { x: 0, y: 0, z: 0 },
      { x: 2, y: 0, z: 0 },
    ],
    facingYaw: 0,
    heldProp: 'broom',
    hiddenProp: 'none',
    visionRange: 10,
    visionAngleDeg: 360,
    patrolSpeed: 1.8,
    chaseSpeed: 4.5,
    appearance: {
      shirtColor: 0x7a4b3a,
      pantsColor: 0x3b4048,
      hairColor: 0x504945,
      skinColor: 0xe6b89c,
      hatType: 'cap',
      accessory: 'vest',
    },
    ...overrides,
  };
}

function makeDisguisedMeanieSpec(overrides: Partial<NPCSpec> = {}): NPCSpec {
  return {
    id: 'npc_sal',
    name: 'Sneaky Sal',
    zone: 'park',
    disposition: 'disguised_meanie',
    spawnPos: { x: 0, y: 0, z: 0 },
    patrolPoints: [{ x: 0, y: 0, z: 0 }],
    facingYaw: 0,
    heldProp: 'none',
    hiddenProp: 'spray_bottle',
    visionRange: 10,
    visionAngleDeg: 360,
    patrolSpeed: 1.5,
    chaseSpeed: 4.4,
    appearance: {
      shirtColor: 0x8ea993,
      pantsColor: 0x4b5362,
      hairColor: 0x3f2e26,
      skinColor: 0xefc0a0,
      hatType: 'beanie',
      accessory: 'coat',
    },
    ...overrides,
  };
}

function neutralInput(overrides: Partial<InputSnapshot> = {}): InputSnapshot {
  return {
    moveX: 0,
    moveZ: 0,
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
    ...overrides,
  };
}

describe('HumanNPC AI FSM', () => {
  it('handles Kind NPC meow reaction, trust reward, gate unlock, and HappyIdle transition', () => {
    const physics = new PhysicsWorld([makeGround()], [], []);
    const npc = new HumanNPC(makeKindSpec());

    // Meow within 11 units triggers ReactToMeow
    const nearKitten = makeKittenState({ position: { x: 5, y: 0, z: 0 } });
    const meowRes = npc.update(1 / 60, nearKitten, true, false, physics);
    expect(meowRes.reactedToMeow).toBe(true);
    let snap = npc.getSnapshot(nearKitten.position);
    expect(snap.state).toBe('ReactToMeow');
    expect(snap.auraKind).toBe('warm_gold');
    expect(snap.canInteractTrust).toBe(false);

    // Wait out ReactToMeow (1.6s) -> returns to IdleOrPatrol
    for (let i = 0; i < 120; i++) {
      npc.update(1 / 60, nearKitten, false, false, physics);
    }
    expect(npc.getSnapshot(nearKitten.position).state).toBe('IdleOrPatrol');

    // Approach within 2.7 units and press F (trust)
    const closeKitten = makeKittenState({ position: { x: 1.8, y: 0, z: 0 } });
    npc.update(1 / 60, closeKitten, false, false, physics);
    snap = npc.getSnapshot(closeKitten.position);
    expect(snap.canInteractTrust).toBe(true);

    const trustRes = npc.update(1 / 60, closeKitten, false, true, physics);
    expect(trustRes.kindReward).toBe(true);
    expect(trustRes.unlockGateId).toBe('gate_backyard');
    expect(trustRes.rewardTreat).toBe('milk');

    snap = npc.getSnapshot(closeKitten.position);
    expect(snap.state).toBe('FriendlyReward');
    expect(snap.trustResolved).toBe(true);

    // After 1.4s settles into HappyIdle
    for (let i = 0; i < 100; i++) {
      npc.update(1 / 60, closeKitten, false, false, physics);
    }
    snap = npc.getSnapshot(closeKitten.position);
    expect(snap.state).toBe('HappyIdle');
    expect(snap.canInteractTrust).toBe(false);

    // Kind NPC Mina distraction metadata passes through on trust
    const mina = new HumanNPC(
      makeKindSpec({
        id: 'npc_mina',
        name: 'Mina',
        zone: 'market',
        heldProp: 'yarn_ball',
        unlocksGateId: undefined,
        rewardTreat: undefined,
        distractTargetNpcId: 'npc_gus',
        distractTargetPos: { x: 31, y: 0, z: 4 },
      }),
    );
    const minaRes = mina.update(1 / 60, closeKitten, false, true, physics);
    expect(minaRes.kindReward).toBe(true);
    expect(minaRes.distractTargetNpcId).toBe('npc_gus');
    expect(minaRes.distractTargetPos).toEqual({ x: 31, y: 0, z: 4 });
  });

  it('triggers Obvious Meanie AlertChase on sight, respects stealth/occlusion, and sets outsmarted on escape', () => {
    const wall: ColliderBox = {
      id: 'los_wall',
      minX: 2.5,
      maxX: 3.0,
      minY: 0,
      maxY: 2.2,
      minZ: -5,
      maxZ: 5,
      surface: 'stone',
      tag: 'wall',
      active: true,
    };
    const physics = new PhysicsWorld([makeGround(), wall], [], []);

    // Occluded by wall -> stays IdleOrPatrol
    const npc = new HumanNPC(makeObviousMeanieSpec());
    const behindWall = makeKittenState({ position: { x: 5, y: 0, z: 0 } });
    const occRes = npc.update(1 / 60, behindWall, false, false, physics);
    expect(occRes.startedChase).toBe(false);
    expect(npc.getSnapshot(behindWall.position).state).toBe('IdleOrPatrol');
    expect(npc.getSnapshot(behindWall.position).auraKind).toBe('prickly_crimson');

    // Hidden in bush/under bench (distance 4.0 > 1.8) -> suppressed
    const hiddenKitten = makeKittenState({ position: { x: 0, y: 0, z: 4 }, hidden: true });
    const hidRes = npc.update(1 / 60, hiddenKitten, false, false, physics);
    expect(hidRes.startedChase).toBe(false);
    expect(npc.getSnapshot(hiddenKitten.position).state).toBe('IdleOrPatrol');

    // Crouching reduces vision range by 45% (10 -> 5.5): at 7.0 units crouching stays undetected
    const crouchFar = makeKittenState({ position: { x: 0, y: 0, z: 7.0 }, crouching: true });
    npc.update(1 / 60, crouchFar, false, false, physics);
    expect(npc.getSnapshot(crouchFar.position).state).toBe('IdleOrPatrol');

    // Unhidden kitten within clear LOS at 6.5 units -> AlertChase
    const exposedKitten = makeKittenState({ position: { x: 0, y: 0, z: 6.5 } });
    const alertRes = npc.update(1 / 60, exposedKitten, false, false, physics);
    expect(alertRes.startedChase).toBe(true);
    expect(npc.getSnapshot(exposedKitten.position).state).toBe('AlertChase');

    // Hiding mid-chase transitions to SearchAndCooldown, emits escapedChase, sets outsmarted=true
    const hideNow = makeKittenState({ position: { x: 0, y: 0, z: 6.5 }, hidden: true });
    const escapeRes = npc.update(1 / 60, hideNow, false, false, physics);
    expect(escapeRes.escapedChase).toBe(true);
    let snap = npc.getSnapshot(hideNow.position);
    expect(snap.state).toBe('SearchAndCooldown');
    expect(snap.outsmarted).toBe(true);

    // SearchAndCooldown ignores hidden kitten for 3.0s, then returns to IdleOrPatrol
    for (let i = 0; i < 200; i++) {
      npc.update(1 / 60, hideNow, false, false, physics);
    }
    snap = npc.getSnapshot(hideNow.position);
    expect(snap.state).toBe('IdleOrPatrol');
    expect(snap.outsmarted).toBe(true);
  });

  it('supports yarn distraction overriding patrol/alert with narrowed vision', () => {
    const physics = new PhysicsWorld([makeGround()], [], []);
    const gus = new HumanNPC(makeObviousMeanieSpec({ id: 'npc_gus', name: 'Grouch Gus' }));

    // Put Gus into AlertChase first
    const exposed = makeKittenState({ position: { x: 0, y: 0, z: 5.0 } });
    gus.update(1 / 60, exposed, false, false, physics);
    expect(gus.getSnapshot(exposed.position).state).toBe('AlertChase');

    // Distract with Mina's yarn ball at (10, 0, 0)
    gus.distract({ x: 10, y: 0, z: 0 }, 14);
    const snapAfter = gus.getSnapshot(exposed.position);
    expect(snapAfter.state).toBe('IdleOrPatrol');
    expect(snapAfter.distractedByYarn).toBe(true);
    expect(snapAfter.outsmarted).toBe(true);

    // At distance 4.0 (> narrowed 2.0 vision), Gus walks toward yarn and does not chase
    for (let i = 0; i < 30; i++) {
      const res = gus.update(1 / 60, exposed, false, false, physics);
      expect(res.startedChase).toBe(false);
    }
    const movedSnap = gus.getSnapshot(exposed.position);
    expect(movedSnap.position.x).toBeGreaterThan(0.5);
    expect(movedSnap.state).toBe('IdleOrPatrol');
  });

  it('handles Disguised Meanie Lure, BetrayAndChase on F trust, and SearchAndCooldown on escape', () => {
    const physics = new PhysicsWorld([makeGround()], [], []);
    const sal = new HumanNPC(makeDisguisedMeanieSpec());

    // Within 9.5 units -> enters Lure without chasing on sight
    const lureKitten = makeKittenState({ position: { x: 0, y: 0, z: 6.0 } });
    const lureRes = sal.update(1 / 60, lureKitten, false, false, physics);
    expect(lureRes.startedChase).toBe(false);
    expect(lureRes.betrayed).toBe(false);
    let snap = sal.getSnapshot(lureKitten.position);
    expect(snap.state).toBe('Lure');
    expect(snap.auraKind).toBe('deceptive_violet');

    // Moving > 12 units away returns to IdleOrPatrol
    const farKitten = makeKittenState({ position: { x: 0, y: 0, z: 13.5 } });
    sal.update(1 / 60, farKitten, false, false, physics);
    expect(sal.getSnapshot(farKitten.position).state).toBe('IdleOrPatrol');

    // Approach within 2.7 units -> Lure & canInteractTrust === true
    const closeKitten = makeKittenState({ position: { x: 0, y: 0, z: 1.8 } });
    sal.update(1 / 60, closeKitten, false, false, physics);
    snap = sal.getSnapshot(closeKitten.position);
    expect(snap.state).toBe('Lure');
    expect(snap.canInteractTrust).toBe(true);

    // Press F to trust -> BetrayAndChase revealing hiddenProp
    const betrayRes = sal.update(1 / 60, closeKitten, false, true, physics);
    expect(betrayRes.betrayed).toBe(true);
    expect(betrayRes.attackHit).toBe(true);
    expect(betrayRes.attackProp).toBe('spray_bottle');
    expect(sal.getSnapshot(closeKitten.position).state).toBe('BetrayAndChase');

    // Breaking > 12.5 units escapes chase -> SearchAndCooldown + outsmarted = true
    const escapedKitten = makeKittenState({ position: { x: 0, y: 0, z: 14.0 } });
    const escRes = sal.update(1 / 60, escapedKitten, false, false, physics);
    expect(escRes.escapedChase).toBe(true);
    snap = sal.getSnapshot(escapedKitten.position);
    expect(snap.state).toBe('SearchAndCooldown');
    expect(snap.outsmarted).toBe(true);
  });

  it('preserves outsmarted and trustResolved on resetToPatrol while returning chasing NPC to IdleOrPatrol', () => {
    const physics = new PhysicsWorld([makeGround()], [], []);

    // Obvious meanie: outsmarted then chasing again -> resetToPatrol keeps outsmarted
    const greg = new HumanNPC(makeObviousMeanieSpec());
    const near = makeKittenState({ position: { x: 0, y: 0, z: 5.0 } });
    greg.update(1 / 60, near, false, false, physics); // AlertChase
    greg.update(1 / 60, { ...near, hidden: true }, false, false, physics); // SearchAndCooldown (outsmarted=true)
    for (let i = 0; i < 200; i++) {
      greg.update(1 / 60, { ...near, hidden: true }, false, false, physics);
    }
    greg.update(1 / 60, near, false, false, physics); // AlertChase again
    expect(greg.getSnapshot(near.position).state).toBe('AlertChase');

    greg.resetToPatrol();
    const gregSnap = greg.getSnapshot(near.position);
    expect(gregSnap.state).toBe('IdleOrPatrol');
    expect(gregSnap.outsmarted).toBe(true);
    expect(gregSnap.position.x).toBeCloseTo(0, 2);
    expect(gregSnap.position.z).toBeCloseTo(0, 2);

    // Kind NPC: trustResolved preserved on resetToPatrol
    const maple = new HumanNPC(makeKindSpec());
    const close = makeKittenState({ position: { x: 1.5, y: 0, z: 0 } });
    maple.update(1 / 60, close, false, true, physics);
    maple.resetToPatrol();
    expect(maple.getSnapshot(close.position).trustResolved).toBe(true);
  });
});

describe('KittenController crouch & heart loop', () => {
  it('stays crouched under low furniture while canStandUp is false and respawns at checkpoint after 3 hits', () => {
    const bench: ColliderBox = {
      id: 'bench',
      minX: -2,
      maxX: 2,
      minY: 0.48,
      maxY: 0.9,
      minZ: -2,
      maxZ: 2,
      surface: 'wood',
      tag: 'bench',
      active: true,
    };
    const physics = new PhysicsWorld([makeGround(), bench], [], []);
    const cp: CheckpointDef = {
      id: 'cp_test',
      zone: 'park',
      position: { x: 0, y: 0, z: 0 },
      facingYaw: 0,
      label: 'Test Cushion',
    };
    const kitten = new KittenController(cp);

    // Crouch beneath bench, then release crouchHeld while still underneath
    kitten.update(1 / 60, neutralInput({ crouchHeld: true }), 0, physics);
    expect(kitten.getState().crouching).toBe(true);
    kitten.update(1 / 60, neutralInput({ crouchHeld: false }), 0, physics);
    expect(kitten.getState().crouching).toBe(true);

    // First hit applies damage and grants invulnerability; immediate follow-up hit is blocked
    expect(kitten.damage(1)).toBe(true);
    expect(kitten.getState().courageHearts).toBe(2);
    expect(kitten.damage(1)).toBe(false);
    expect(kitten.getState().courageHearts).toBe(2);

    // Clear invulnerable timer by advancing frames, then second hit applies
    for (let i = 0; i < 120; i++) {
      kitten.update(1 / 60, neutralInput(), 0, physics);
    }
    expect(kitten.damage(1)).toBe(true);
    expect(kitten.getState().courageHearts).toBe(1);

    // Clear invulnerable timer again, then third hit triggers checkpoint respawn with 3 hearts
    for (let i = 0; i < 120; i++) {
      kitten.update(1 / 60, neutralInput(), 0, physics);
    }
    expect(kitten.damage(1)).toBe(true);
    const events = kitten.update(1 / 60, neutralInput(), 0, physics);
    expect(events.respawnedAtCheckpoint).toBe(true);
    expect(kitten.getState().courageHearts).toBe(3);
  });
});
