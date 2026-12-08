import type { PhysicsWorld } from '../core/PhysicsWorld';
import type {
  KittenState,
  NPCAuraKind,
  NPCDisposition,
  NPCEventResult,
  NPCSpec,
  NPCState,
  NPCStateSnapshot,
  Vec3,
} from '../types/game';

const MEOW_REACT_RANGE = 11.0;
const MEOW_REACT_DURATION = 1.6;
const MEOW_CHASE_RANGE = 8.5;

const LURE_ENTER_RANGE = 9.5;
const LURE_EXIT_RANGE = 12.0;
const DISGUISED_BUMP_RANGE = 1.35;

const TRUST_RANGE = 2.7;
const FRIENDLY_REWARD_DURATION = 1.4;

const CHASE_DURATION = 4.8;
const CHASE_LEASH_RANGE = 14.0;
const CHASE_ESCAPE_DISTANCE = 12.5;
const ATTACK_HIT_RANGE = 1.15;
const ATTACK_COOLDOWN_DURATION = 0.6;

const SEARCH_DURATION = 3.0;

const HIDDEN_VISION_RANGE = 1.8;
const CROUCH_VISION_MULTIPLIER = 0.55;
const DISTRACTED_VISION_RANGE = 2.0;

function cloneVec3(v: Vec3): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}

function distance3D(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function getAuraKind(disposition: NPCDisposition): NPCAuraKind {
  switch (disposition) {
    case 'kind':
      return 'warm_gold';
    case 'obvious_meanie':
      return 'prickly_crimson';
    case 'disguised_meanie':
      return 'deceptive_violet';
  }
}

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class HumanNPC {
  private readonly spec: NPCSpec;
  private readonly auraKind: NPCAuraKind;

  private state: NPCState = 'IdleOrPatrol';
  private position: Vec3;
  private facingYaw: number;
  private stateTimer = 0;

  private trustResolved = false;
  private outsmarted = false;
  private distractedByYarn = false;
  private distractTimer = 0;
  private distractTarget: Vec3 | null = null;

  private patrolIndex = 0;
  private attackCooldown = 0;

  constructor(spec: NPCSpec) {
    this.spec = {
      ...spec,
      spawnPos: cloneVec3(spec.spawnPos),
      patrolPoints: spec.patrolPoints.map(cloneVec3),
      distractTargetPos: spec.distractTargetPos
        ? cloneVec3(spec.distractTargetPos)
        : undefined,
    };
    this.auraKind = getAuraKind(spec.disposition);
    this.position = cloneVec3(spec.spawnPos);
    this.facingYaw = spec.facingYaw;
  }

  public update(
    dt: number,
    kitten: KittenState,
    meowedThisFrame: boolean,
    trustThisFrame: boolean,
    physics: PhysicsWorld
  ): NPCEventResult {
    const stepDt = Math.max(dt, 0);
    this.attackCooldown = Math.max(0, this.attackCooldown - stepDt);

    if (this.distractedByYarn) {
      this.distractTimer -= stepDt;
      if (this.distractTimer <= 0) {
        this.distractedByYarn = false;
        this.distractTimer = 0;
        this.distractTarget = null;
      }
    }

    const result: NPCEventResult = {
      reactedToMeow: false,
      kindReward: false,
      betrayed: false,
      startedChase: false,
      attackHit: false,
      escapedChase: false,
    };

    const distToKitten = distance3D(this.position, kitten.position);
    const canTrust = this.isTrustEligible(distToKitten);

    if (trustThisFrame && canTrust) {
      if (this.spec.disposition === 'kind') {
        this.state = 'FriendlyReward';
        this.stateTimer = FRIENDLY_REWARD_DURATION;
        this.trustResolved = true;
        this.faceToward(kitten.position);

        result.kindReward = true;
        if (this.spec.unlocksGateId !== undefined) {
          result.unlockGateId = this.spec.unlocksGateId;
        }
        if (this.spec.rewardTreat !== undefined) {
          result.rewardTreat = this.spec.rewardTreat;
        }
        if (this.spec.distractTargetNpcId !== undefined) {
          result.distractTargetNpcId = this.spec.distractTargetNpcId;
        }
        if (this.spec.distractTargetPos !== undefined) {
          result.distractTargetPos = cloneVec3(this.spec.distractTargetPos);
        }
        return result;
      } else {
        this.state = 'BetrayAndChase';
        this.stateTimer = CHASE_DURATION;
        this.trustResolved = true;
        this.distractedByYarn = false;
        this.distractTimer = 0;
        this.distractTarget = null;
        this.faceToward(kitten.position);

        result.betrayed = true;
        result.startedChase = true;
        if (kitten.invulnerableTimer <= 0 && this.attackCooldown <= 0) {
          result.attackHit = true;
          result.attackProp = this.getAttackProp();
          this.attackCooldown = ATTACK_COOLDOWN_DURATION;
        }
        return result;
      }
    }

    if (
      meowedThisFrame &&
      distToKitten <= MEOW_REACT_RANGE &&
      !this.distractedByYarn &&
      this.state !== 'HappyIdle' &&
      this.state !== 'FriendlyReward' &&
      this.state !== 'AlertChase' &&
      this.state !== 'BetrayAndChase'
    ) {
      this.state = 'ReactToMeow';
      this.stateTimer = MEOW_REACT_DURATION;
      this.faceToward(kitten.position);
      result.reactedToMeow = true;
      return result;
    }

    switch (this.state) {
      case 'IdleOrPatrol':
        this.updateIdleOrPatrol(stepDt, kitten, distToKitten, physics, result);
        break;
      case 'ReactToMeow':
        this.updateReactToMeow(stepDt, kitten, physics, result);
        break;
      case 'Lure':
        this.updateLure(kitten, distToKitten, result);
        break;
      case 'FriendlyReward':
        this.stateTimer -= stepDt;
        this.faceToward(kitten.position);
        if (this.stateTimer <= 0) {
          this.state = 'HappyIdle';
          this.stateTimer = 0;
        }
        break;
      case 'HappyIdle':
        if (distToKitten < 8.0) {
          this.faceToward(kitten.position);
        }
        break;
      case 'AlertChase':
      case 'BetrayAndChase':
        this.updateChase(stepDt, kitten, distToKitten, result);
        break;
      case 'SearchAndCooldown':
        this.stateTimer -= stepDt;
        this.facingYaw = normalizeAngle(
          this.facingYaw + Math.sin(this.stateTimer * 3.0) * 1.4 * stepDt
        );
        if (this.stateTimer <= 0) {
          this.state = 'IdleOrPatrol';
          this.stateTimer = 0;
        }
        break;
    }

    return result;
  }

  private updateIdleOrPatrol(
    dt: number,
    kitten: KittenState,
    distToKitten: number,
    physics: PhysicsWorld,
    result: NPCEventResult
  ): void {
    if (this.distractedByYarn && this.distractTarget) {
      const speed = this.spec.patrolSpeed > 0 ? this.spec.patrolSpeed : 1.8;
      this.moveToward(this.distractTarget, speed, dt);
    } else if (this.spec.patrolPoints.length > 1 && this.spec.patrolSpeed > 0) {
      const target = this.spec.patrolPoints[this.patrolIndex];
      const arrived = this.moveToward(target, this.spec.patrolSpeed, dt);
      if (arrived) {
        this.patrolIndex = (this.patrolIndex + 1) % this.spec.patrolPoints.length;
      }
    } else {
      const home =
        this.spec.patrolPoints.length === 1
          ? this.spec.patrolPoints[0]
          : this.spec.spawnPos;
      const distHome = Math.hypot(
        home.x - this.position.x,
        home.z - this.position.z
      );
      if (distHome > 0.15) {
        const returnSpeed =
          this.spec.patrolSpeed > 0 ? this.spec.patrolSpeed : 2.0;
        this.moveToward(home, returnSpeed, dt);
      } else {
        this.facingYaw = this.spec.facingYaw;
      }
    }

    if (this.spec.disposition === 'obvious_meanie') {
      if (this.canSeeKitten(kitten, physics)) {
        this.state = 'AlertChase';
        this.stateTimer = CHASE_DURATION;
        this.distractedByYarn = false;
        this.distractTimer = 0;
        this.distractTarget = null;
        result.startedChase = true;
      }
    } else if (this.spec.disposition === 'disguised_meanie') {
      if (distToKitten < DISGUISED_BUMP_RANGE && !kitten.hidden) {
        this.state = 'AlertChase';
        this.stateTimer = CHASE_DURATION;
        this.faceToward(kitten.position);
        result.startedChase = true;
      } else if (distToKitten <= LURE_ENTER_RANGE && !kitten.hidden) {
        this.state = 'Lure';
        this.faceToward(kitten.position);
      }
    }
  }

  private updateReactToMeow(
    dt: number,
    kitten: KittenState,
    physics: PhysicsWorld,
    result: NPCEventResult
  ): void {
    this.stateTimer -= dt;
    this.faceToward(kitten.position);

    if (this.stateTimer > 0) {
      return;
    }

    this.stateTimer = 0;
    if (this.spec.disposition === 'kind') {
      this.state = this.trustResolved ? 'HappyIdle' : 'IdleOrPatrol';
    } else if (this.spec.disposition === 'obvious_meanie') {
      if (this.canSeeKitten(kitten, physics, MEOW_CHASE_RANGE)) {
        this.state = 'AlertChase';
        this.stateTimer = CHASE_DURATION;
        result.startedChase = true;
      } else {
        this.state = 'SearchAndCooldown';
        this.stateTimer = SEARCH_DURATION;
      }
    } else {
      this.state = 'Lure';
    }
  }

  private updateLure(
    kitten: KittenState,
    distToKitten: number,
    result: NPCEventResult
  ): void {
    this.faceToward(kitten.position);

    if (distToKitten < DISGUISED_BUMP_RANGE && !kitten.hidden) {
      this.state = 'AlertChase';
      this.stateTimer = CHASE_DURATION;
      result.startedChase = true;
      return;
    }

    if (distToKitten > LURE_EXIT_RANGE || kitten.hidden) {
      this.state = 'IdleOrPatrol';
    }
  }

  private updateChase(
    dt: number,
    kitten: KittenState,
    distToKitten: number,
    result: NPCEventResult
  ): void {
    this.stateTimer -= dt;

    const distFromSpawn = distance3D(this.position, this.spec.spawnPos);
    if (
      kitten.hidden ||
      distToKitten > CHASE_ESCAPE_DISTANCE ||
      distFromSpawn > CHASE_LEASH_RANGE ||
      this.stateTimer <= 0
    ) {
      this.state = 'SearchAndCooldown';
      this.stateTimer = SEARCH_DURATION;
      this.outsmarted = true;
      result.escapedChase = true;
      return;
    }

    const chaseSpeed = this.spec.chaseSpeed > 0 ? this.spec.chaseSpeed : 4.6;
    this.moveToward(kitten.position, chaseSpeed, dt);

    // Clamp pursuit strictly within leash radius of spawnPos
    const dxSpawn = this.position.x - this.spec.spawnPos.x;
    const dzSpawn = this.position.z - this.spec.spawnPos.z;
    const xzSpawnDist = Math.hypot(dxSpawn, dzSpawn);
    if (xzSpawnDist > CHASE_LEASH_RANGE) {
      const scale = CHASE_LEASH_RANGE / xzSpawnDist;
      this.position.x = this.spec.spawnPos.x + dxSpawn * scale;
      this.position.z = this.spec.spawnPos.z + dzSpawn * scale;
    }

    const newDistToKitten = distance3D(this.position, kitten.position);
    if (
      newDistToKitten < ATTACK_HIT_RANGE &&
      kitten.invulnerableTimer <= 0 &&
      this.attackCooldown <= 0
    ) {
      result.attackHit = true;
      result.attackProp = this.getAttackProp();
      this.attackCooldown = ATTACK_COOLDOWN_DURATION;
    }
  }

  private canSeeKitten(
    kitten: KittenState,
    physics: PhysicsWorld,
    maxRangeOverride?: number
  ): boolean {
    let effectiveRange = maxRangeOverride ?? this.spec.visionRange;

    if (this.distractedByYarn) {
      effectiveRange = Math.min(effectiveRange, DISTRACTED_VISION_RANGE);
    }
    if (kitten.hidden) {
      effectiveRange = Math.min(effectiveRange, HIDDEN_VISION_RANGE);
    } else if (kitten.crouching) {
      effectiveRange *= CROUCH_VISION_MULTIPLIER;
    }

    const dx = kitten.position.x - this.position.x;
    const dy = kitten.position.y - this.position.y;
    const dz = kitten.position.z - this.position.z;
    const dist = Math.hypot(dx, dy, dz);

    if (dist > effectiveRange) {
      return false;
    }

    const xzDist = Math.hypot(dx, dz);
    if (xzDist > 1e-4) {
      const forwardX = Math.sin(this.facingYaw);
      const forwardZ = Math.cos(this.facingYaw);
      const dot = (dx / xzDist) * forwardX + (dz / xzDist) * forwardZ;
      const halfAngleRad = ((this.spec.visionAngleDeg * 0.5) * Math.PI) / 180;
      if (dot < Math.cos(halfAngleRad)) {
        return false;
      }
    }

    const from: Vec3 = {
      x: this.position.x,
      y: this.position.y + 1.25,
      z: this.position.z,
    };
    const to: Vec3 = {
      x: kitten.position.x,
      y: kitten.position.y + (kitten.crouching ? 0.22 : 0.35),
      z: kitten.position.z,
    };

    return physics.hasLineOfSight(from, to);
  }

  private moveToward(target: Vec3, speed: number, dt: number): boolean {
    const dx = target.x - this.position.x;
    const dz = target.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.15) {
      return true;
    }

    this.facingYaw = Math.atan2(dx, dz);
    const step = Math.min(dist, speed * dt);
    this.position.x += (dx / dist) * step;
    this.position.z += (dz / dist) * step;
    return dist - step <= 0.15;
  }

  private faceToward(target: Vec3): void {
    const dx = target.x - this.position.x;
    const dz = target.z - this.position.z;
    if (Math.hypot(dx, dz) > 1e-4) {
      this.facingYaw = Math.atan2(dx, dz);
    }
  }

  private isTrustEligible(distanceToKitten: number): boolean {
    return (
      !this.trustResolved &&
      distanceToKitten <= TRUST_RANGE &&
      (this.state === 'IdleOrPatrol' ||
        this.state === 'ReactToMeow' ||
        this.state === 'Lure')
    );
  }

  private getAttackProp() {
    if (
      this.spec.disposition === 'disguised_meanie' &&
      this.spec.hiddenProp !== 'none'
    ) {
      return this.spec.hiddenProp;
    }
    return this.spec.heldProp;
  }

  public distract(targetPos: Vec3, duration = 14): void {
    if (
      this.state !== 'IdleOrPatrol' &&
      this.state !== 'ReactToMeow' &&
      this.state !== 'AlertChase'
    ) {
      return;
    }
    this.state = 'IdleOrPatrol';
    this.stateTimer = 0;
    this.distractedByYarn = true;
    this.distractTimer = duration;
    this.distractTarget = cloneVec3(targetPos);
    this.outsmarted = true;
  }

  public resetToPatrol(): void {
    this.position = cloneVec3(this.spec.spawnPos);
    this.facingYaw = this.spec.facingYaw;
    this.state =
      this.trustResolved && this.spec.disposition === 'kind'
        ? 'HappyIdle'
        : 'IdleOrPatrol';
    this.stateTimer = 0;
    this.patrolIndex = 0;
    this.distractedByYarn = false;
    this.distractTimer = 0;
    this.distractTarget = null;
    this.attackCooldown = 0;
  }

  public getSnapshot(kittenPos: Vec3): NPCStateSnapshot {
    const distanceToKitten = distance3D(this.position, kittenPos);
    return {
      id: this.spec.id,
      name: this.spec.name,
      disposition: this.spec.disposition,
      state: this.state,
      position: cloneVec3(this.position),
      facingYaw: this.facingYaw,
      stateTimer: this.stateTimer,
      trustResolved: this.trustResolved,
      outsmarted: this.outsmarted,
      distractedByYarn: this.distractedByYarn,
      distanceToKitten,
      canInteractTrust: this.isTrustEligible(distanceToKitten),
      auraKind: this.auraKind,
    };
  }

  public reset(): void {
    this.position = cloneVec3(this.spec.spawnPos);
    this.facingYaw = this.spec.facingYaw;
    this.state = 'IdleOrPatrol';
    this.stateTimer = 0;
    this.trustResolved = false;
    this.outsmarted = false;
    this.distractedByYarn = false;
    this.distractTimer = 0;
    this.distractTarget = null;
    this.patrolIndex = 0;
    this.attackCooldown = 0;
  }
}
