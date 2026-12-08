import type { PhysicsWorld } from '../core/PhysicsWorld';
import type {
  CheckpointDef,
  InputSnapshot,
  KittenAction,
  KittenState,
  KittenUpdateEvents,
  SurfaceType,
  Vec3,
  ZoneId,
} from '../types/game';

const STAND_RADIUS = 0.28;
const STAND_HEIGHT = 0.62;
const CROUCH_HEIGHT = 0.36;

const WALK_SPEED = 4.2;
const RUN_SPEED = 6.2;
const CROUCH_SPEED = 2.6;
const SNIFF_SPEED = 3.8;
const SPEED_BOOST_MULTIPLIER = 1.35;

const JUMP_VELOCITY = 7.6;
const GRAVITY = -20.0;
const COYOTE_TIME = 0.13;
const JUMP_BUFFER_TIME = 0.14;

const MAX_HEARTS = 3;
const INVULNERABLE_DURATION = 1.8;
const HURT_DURATION = 0.35;
const MEOW_DURATION = 0.45;
const NUZZLE_DURATION = 0.55;

const TURN_SPEED = 14.0;
const STEP_STRIDE_DISTANCE = 1.15;

function cloneVec3(v: Vec3): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}

function getZoneForX(x: number): ZoneId {
  if (x < -35) return 'backyard';
  if (x < 10) return 'park';
  if (x < 50) return 'market';
  return 'courtyard';
}

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current: number, target: number, t: number): number {
  const diff = normalizeAngle(target - current);
  return normalizeAngle(current + diff * Math.min(1, Math.max(0, t)));
}

export class KittenController {
  private position: Vec3 = { x: 0, y: 0, z: 0 };
  private velocity: Vec3 = { x: 0, y: 0, z: 0 };
  private yaw = 0;
  private grounded = true;
  private crouching = false;
  private hidden = false;
  private sniffing = false;
  private action: KittenAction = 'idle';
  private surface: SurfaceType = 'grass';

  private courageHearts = MAX_HEARTS;
  private readonly maxHearts = MAX_HEARTS;
  private invulnerableTimer = 0;
  private speedBoostTimer = 0;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private meowTimer = 0;
  private nuzzleTimer = 0;
  private hurtTimer = 0;

  private activeCheckpoint: CheckpointDef;
  private activeCheckpointId: string;
  private currentZone: ZoneId;

  private stepAccumulator = 0;
  private lastHidingSpotId: string | null = null;
  private pendingRespawnedAtCheckpoint = false;

  constructor(initialCheckpoint: CheckpointDef) {
    this.activeCheckpoint = {
      ...initialCheckpoint,
      position: cloneVec3(initialCheckpoint.position),
    };
    this.activeCheckpointId = initialCheckpoint.id;
    this.currentZone = initialCheckpoint.zone;
    this.reset(initialCheckpoint);
  }

  public update(
    dt: number,
    input: InputSnapshot,
    cameraYaw: number,
    physics: PhysicsWorld
  ): KittenUpdateEvents {
    const safeDt = Math.max(dt, 0);
    const stepDt = Math.min(safeDt, 0.25);

    this.invulnerableTimer = Math.max(0, this.invulnerableTimer - safeDt);
    this.speedBoostTimer = Math.max(0, this.speedBoostTimer - safeDt);
    this.meowTimer = Math.max(0, this.meowTimer - safeDt);
    this.nuzzleTimer = Math.max(0, this.nuzzleTimer - safeDt);
    this.hurtTimer = Math.max(0, this.hurtTimer - safeDt);

    if (this.grounded) {
      this.coyoteTimer = COYOTE_TIME;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - safeDt);
    }

    if (input.jumpPressed) {
      this.jumpBufferTimer = JUMP_BUFFER_TIME;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - safeDt);
    }

    this.sniffing = input.sniffHeld;

    if (input.crouchHeld) {
      this.crouching = true;
    } else if (this.crouching) {
      if (physics.canStandUp(this.position, STAND_RADIUS, STAND_HEIGHT)) {
        this.crouching = false;
      }
    }

    // Camera-relative horizontal movement consistent with CameraController.getForwardAndRightXZ():
    // forward = (sin(cameraYaw), cos(cameraYaw)), right = (-cos(cameraYaw), sin(cameraYaw))
    const forwardX = Math.sin(cameraYaw);
    const forwardZ = Math.cos(cameraYaw);
    const rightX = -Math.cos(cameraYaw);
    const rightZ = Math.sin(cameraYaw);

    const rawWishX = rightX * input.moveX + forwardX * input.moveZ;
    const rawWishZ = rightZ * input.moveX + forwardZ * input.moveZ;
    const rawLen = Math.hypot(rawWishX, rawWishZ);
    const inputMag = Math.min(1, rawLen);
    const dirX = rawLen > 1e-5 ? rawWishX / rawLen : 0;
    const dirZ = rawLen > 1e-5 ? rawWishZ / rawLen : 0;

    let baseSpeed: number;
    if (this.crouching) {
      baseSpeed = CROUCH_SPEED;
    } else if (this.sniffing) {
      baseSpeed = SNIFF_SPEED;
    } else if (inputMag > 0 && inputMag < 0.65) {
      baseSpeed = WALK_SPEED;
    } else {
      baseSpeed = RUN_SPEED;
    }

    if (this.speedBoostTimer > 0) {
      baseSpeed *= SPEED_BOOST_MULTIPLIER;
    }

    const targetVx = dirX * baseSpeed * inputMag;
    const targetVz = dirZ * baseSpeed * inputMag;

    if (this.hurtTimer > 0) {
      const hurtBlend = Math.min(1, 6.0 * stepDt);
      this.velocity.x += (targetVx - this.velocity.x) * hurtBlend;
      this.velocity.z += (targetVz - this.velocity.z) * hurtBlend;
    } else if (this.grounded) {
      this.velocity.x = targetVx;
      this.velocity.z = targetVz;
    } else {
      const airRate = rawLen > 1e-5 ? 18.0 : 8.0;
      const airBlend = Math.min(1, airRate * stepDt);
      this.velocity.x += (targetVx - this.velocity.x) * airBlend;
      this.velocity.z += (targetVz - this.velocity.z) * airBlend;
    }

    if (rawLen > 1e-5) {
      const targetYaw = Math.atan2(dirX, dirZ);
      this.yaw = lerpAngle(this.yaw, targetYaw, TURN_SPEED * stepDt);
    }

    let jumped = false;
    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.velocity.y = JUMP_VELOCITY;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      jumped = true;
    }

    this.velocity.y = Math.max(-30, this.velocity.y + GRAVITY * stepDt);

    const prevGrounded = this.grounded;
    const activeHeight = this.crouching ? CROUCH_HEIGHT : STAND_HEIGHT;
    const moved = physics.moveAndSlide(
      this.position,
      this.velocity,
      STAND_RADIUS,
      activeHeight,
      stepDt
    );

    this.position = cloneVec3(moved.position);
    this.velocity = cloneVec3(moved.velocity);
    this.grounded = moved.grounded;
    this.surface = moved.groundSurface;

    const landed = !prevGrounded && this.grounded;
    const landSurface = this.surface;
    if (this.grounded) {
      this.coyoteTimer = COYOTE_TIME;
    }

    const hidingSpot = physics.checkHidingSpot(this.position, this.crouching);
    this.hidden = hidingSpot !== null;
    let enteredBushId: string | null = null;
    if (
      hidingSpot !== null &&
      hidingSpot.kind === 'bush' &&
      hidingSpot.id !== this.lastHidingSpotId
    ) {
      enteredBushId = hidingSpot.id;
    }
    this.lastHidingSpotId = hidingSpot ? hidingSpot.id : null;

    const fellInWater = physics.checkWaterHazard(this.position);

    let meowed = false;
    if (input.meowPressed) {
      meowed = true;
      this.meowTimer = MEOW_DURATION;
    }

    const trustPressed = input.trustPressed;
    if (trustPressed) {
      this.nuzzleTimer = NUZZLE_DURATION;
    }

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    let stepTriggered = false;
    if (this.grounded && horizSpeed > 0.4) {
      this.stepAccumulator += horizSpeed * stepDt;
      if (this.stepAccumulator >= STEP_STRIDE_DISTANCE) {
        this.stepAccumulator -= STEP_STRIDE_DISTANCE;
        stepTriggered = true;
      }
    } else {
      this.stepAccumulator = 0;
    }

    this.currentZone = getZoneForX(this.position.x);
    this.action = this.computeAction(horizSpeed);

    const respawnedAtCheckpoint = this.pendingRespawnedAtCheckpoint;
    this.pendingRespawnedAtCheckpoint = false;

    return {
      jumped,
      landed,
      landSurface,
      stepTriggered,
      meowed,
      trustPressed,
      enteredBushId,
      fellInWater,
      respawnedAtCheckpoint,
    };
  }

  private computeAction(horizSpeed: number): KittenAction {
    if (this.hurtTimer > 0) return 'hurt';
    if (!this.grounded) return this.velocity.y > 0.35 ? 'jump' : 'fall';
    if (this.nuzzleTimer > 0) return 'nuzzle';
    if (this.meowTimer > 0) return 'meow';
    if (this.crouching) {
      return horizSpeed > 0.3 ? 'crouch_walk' : 'crouch_idle';
    }
    if (this.sniffing && horizSpeed <= 0.3) {
      return 'sniff';
    }
    if (horizSpeed > 4.8) return 'run';
    if (horizSpeed > 0.3) return 'walk';
    return 'idle';
  }

  public damage(amount = 1, knockbackDir?: Vec3): boolean {
    if (this.invulnerableTimer > 0 || amount <= 0) {
      return false;
    }

    this.courageHearts = Math.max(0, this.courageHearts - amount);

    if (this.courageHearts <= 0) {
      this.respawnAt(
        this.activeCheckpoint.position,
        this.activeCheckpoint.facingYaw,
        true
      );
      this.pendingRespawnedAtCheckpoint = true;
      return true;
    }

    this.invulnerableTimer = INVULNERABLE_DURATION;
    this.hurtTimer = HURT_DURATION;

    if (knockbackDir) {
      const kLen = Math.hypot(knockbackDir.x, knockbackDir.z);
      if (kLen > 1e-5) {
        const kx = knockbackDir.x / kLen;
        const kz = knockbackDir.z / kLen;
        this.velocity.x = kx * 6.5;
        this.velocity.z = kz * 6.5;
        this.velocity.y = Math.max(this.velocity.y, 3.8);
        this.grounded = false;
      }
    }

    return true;
  }

  public heal(amount = 1): void {
    if (amount <= 0) return;
    this.courageHearts = Math.min(this.maxHearts, this.courageHearts + amount);
  }

  public applySpeedBoost(seconds: number): void {
    if (seconds <= 0) return;
    this.speedBoostTimer = Math.max(this.speedBoostTimer, seconds);
  }

  public setCheckpoint(cp: CheckpointDef): void {
    this.activeCheckpoint = {
      ...cp,
      position: cloneVec3(cp.position),
    };
    this.activeCheckpointId = cp.id;
  }

  public respawnAt(pos: Vec3, yaw: number, restoreFullHearts = false): void {
    this.position = cloneVec3(pos);
    this.velocity = { x: 0, y: 0, z: 0 };
    this.yaw = yaw;
    this.grounded = true;
    this.crouching = false;
    this.hurtTimer = 0;
    this.coyoteTimer = COYOTE_TIME;
    this.jumpBufferTimer = 0;
    this.stepAccumulator = 0;
    this.invulnerableTimer = 0;
    this.currentZone = getZoneForX(this.position.x);
    this.action = 'idle';
    if (restoreFullHearts) {
      this.courageHearts = this.maxHearts;
    }
  }

  public getState(): KittenState {
    return {
      position: cloneVec3(this.position),
      velocity: cloneVec3(this.velocity),
      yaw: this.yaw,
      grounded: this.grounded,
      crouching: this.crouching,
      hidden: this.hidden,
      sniffing: this.sniffing,
      action: this.action,
      surface: this.surface,
      courageHearts: this.courageHearts,
      maxHearts: this.maxHearts,
      invulnerableTimer: this.invulnerableTimer,
      speedBoostTimer: this.speedBoostTimer,
      coyoteTimer: this.coyoteTimer,
      jumpBufferTimer: this.jumpBufferTimer,
      meowTimer: this.meowTimer,
      nuzzleTimer: this.nuzzleTimer,
      activeCheckpointId: this.activeCheckpointId,
      currentZone: this.currentZone,
    };
  }

  public reset(checkpoint: CheckpointDef): void {
    this.setCheckpoint(checkpoint);
    this.courageHearts = this.maxHearts;
    this.invulnerableTimer = 0;
    this.speedBoostTimer = 0;
    this.meowTimer = 0;
    this.nuzzleTimer = 0;
    this.hurtTimer = 0;
    this.hidden = false;
    this.sniffing = false;
    this.surface = 'grass';
    this.lastHidingSpotId = null;
    this.pendingRespawnedAtCheckpoint = false;
    this.respawnAt(checkpoint.position, checkpoint.facingYaw, true);
  }
}
