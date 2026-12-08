import * as THREE from 'three';
import type { InputSnapshot, Vec3 } from '../types/game';
import type { PhysicsWorld } from './PhysicsWorld';

const DEFAULT_YAW = Math.PI * 0.5; // Facing +X (West -> East progression)
const DEFAULT_PITCH = 0.28; // Low, grounded kitten-scale angle (~16 deg)
const MIN_PITCH = 0.06;
const MAX_PITCH = 0.78;

const DEFAULT_DISTANCE = 3.4;
const MIN_DISTANCE = 2.0;
const MAX_DISTANCE = 5.4;
const MIN_PULLBACK_DISTANCE = 0.65;
const WALL_CLEARANCE = 0.26;

const DEFAULT_FOV = 56;
const SNIFF_FOV = 48;
const SPEED_BOOST_FOV = 62;

const FOCUS_HEIGHT_OFFSET = 0.42;
const LANDING_DIP_IMPULSE = -0.14;
const MANUAL_ORBIT_AUTO_FOLLOW_DELAY = 1.35;

/**
 * Low, grounded spring-arm third-person camera tailored for kitten scale.
 */
export class CameraController {
  private readonly camera: THREE.PerspectiveCamera;

  private yaw = DEFAULT_YAW;
  private targetYaw = DEFAULT_YAW;
  private pitch = DEFAULT_PITCH;
  private targetPitch = DEFAULT_PITCH;

  private desiredDistance = DEFAULT_DISTANCE;
  private currentDistance = DEFAULT_DISTANCE;

  private currentFov = DEFAULT_FOV;
  private landingDip = 0;
  private manualOrbitCooldown = 0;

  private readonly focusPos = new THREE.Vector3();
  private initialized = false;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
    this.reset(DEFAULT_YAW);
  }

  public reset(yaw = DEFAULT_YAW): void {
    this.yaw = yaw;
    this.targetYaw = yaw;
    this.pitch = DEFAULT_PITCH;
    this.targetPitch = DEFAULT_PITCH;
    this.desiredDistance = DEFAULT_DISTANCE;
    this.currentDistance = DEFAULT_DISTANCE;
    this.currentFov = DEFAULT_FOV;
    this.landingDip = 0;
    this.manualOrbitCooldown = 0;
    this.initialized = false;

    if (Math.abs(this.camera.fov - DEFAULT_FOV) > 0.01) {
      this.camera.fov = DEFAULT_FOV;
      this.camera.updateProjectionMatrix();
    }
  }

  public getYaw(): number {
    return this.yaw;
  }

  public getForwardAndRightXZ(): { forward: Vec3; right: Vec3 } {
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    return {
      forward: { x: sinY, y: 0, z: cosY },
      right: { x: -cosY, y: 0, z: sinY },
    };
  }

  public update(
    dt: number,
    targetPos: Vec3,
    kittenYaw: number,
    moveInputX: number,
    moveInputZ: number,
    grounded: boolean,
    justLanded: boolean,
    sniffing: boolean,
    speedBoost: boolean,
    input: InputSnapshot,
    physics: PhysicsWorld,
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);

    // 1. Apply manual orbit & wheel zoom
    if (
      Math.abs(input.cameraDeltaYaw) > 1e-4 ||
      Math.abs(input.cameraDeltaPitch) > 1e-4
    ) {
      this.targetYaw -= input.cameraDeltaYaw;
      this.targetPitch = clamp(
        this.targetPitch + input.cameraDeltaPitch,
        MIN_PITCH,
        MAX_PITCH,
      );
      this.manualOrbitCooldown = MANUAL_ORBIT_AUTO_FOLLOW_DELAY;
    } else if (this.manualOrbitCooldown > 0) {
      this.manualOrbitCooldown = Math.max(0, this.manualOrbitCooldown - safeDt);
    }

    if (Math.abs(input.cameraZoomDelta) > 1e-4) {
      this.desiredDistance = clamp(
        this.desiredDistance + input.cameraZoomDelta,
        MIN_DISTANCE,
        MAX_DISTANCE,
      );
    }

    // 2. Gentle auto-follow behind Mochi when moving forward/sideways without manual drag
    const moveMag = Math.hypot(moveInputX, moveInputZ);
    if (
      this.manualOrbitCooldown <= 0 &&
      moveMag > 0.1 &&
      moveInputZ >= -0.2
    ) {
      const angleDiff = shortestAngleDiff(this.targetYaw, kittenYaw);
      const followStrength = 0.85 * (0.45 + 0.55 * Math.abs(moveInputX));
      this.targetYaw += angleDiff * Math.min(1, followStrength * safeDt);
    }

    // 3. Smooth yaw & pitch damping
    const rotAlpha = 1 - Math.exp(-14 * safeDt);
    this.yaw += shortestAngleDiff(this.yaw, this.targetYaw) * rotAlpha;
    this.pitch += (this.targetPitch - this.pitch) * rotAlpha;

    // 4. Landing dip impulse & spring recovery
    if (justLanded) {
      this.landingDip = LANDING_DIP_IMPULSE;
    } else {
      const dipAlpha = 1 - Math.exp(-10 * safeDt);
      this.landingDip += (0 - this.landingDip) * dipAlpha;
    }

    // 5. Smooth target tracking (tighter vertically when grounded)
    const desiredFocusX = targetPos.x;
    const desiredFocusY = targetPos.y + FOCUS_HEIGHT_OFFSET + this.landingDip;
    const desiredFocusZ = targetPos.z;

    if (!this.initialized) {
      this.focusPos.set(desiredFocusX, desiredFocusY, desiredFocusZ);
      this.initialized = true;
    } else {
      const xzAlpha = 1 - Math.exp(-15 * safeDt);
      const yAlpha = 1 - Math.exp(-(grounded ? 13 : 8.5) * safeDt);
      this.focusPos.x += (desiredFocusX - this.focusPos.x) * xzAlpha;
      this.focusPos.y += (desiredFocusY - this.focusPos.y) * yAlpha;
      this.focusPos.z += (desiredFocusZ - this.focusPos.z) * xzAlpha;
    }

    // 6. Wall pullback via physics raycast from focus point back toward camera
    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);
    const armDirX = -Math.sin(this.yaw) * cosP;
    const armDirY = sinP;
    const armDirZ = -Math.cos(this.yaw) * cosP;

    const focusVec: Vec3 = {
      x: this.focusPos.x,
      y: this.focusPos.y,
      z: this.focusPos.z,
    };
    const hitDist = physics.raycastDistance(
      focusVec,
      { x: armDirX, y: armDirY, z: armDirZ },
      this.desiredDistance,
    );

    const obstructedTarget =
      hitDist < this.desiredDistance - 0.01
        ? Math.max(MIN_PULLBACK_DISTANCE, hitDist - WALL_CLEARANCE)
        : this.desiredDistance;

    const distRate = obstructedTarget < this.currentDistance ? 20 : 7;
    const distAlpha = 1 - Math.exp(-distRate * safeDt);
    this.currentDistance += (obstructedTarget - this.currentDistance) * distAlpha;

    const camX = this.focusPos.x + armDirX * this.currentDistance;
    const camY = Math.max(
      targetPos.y + 0.14,
      this.focusPos.y + armDirY * this.currentDistance,
    );
    const camZ = this.focusPos.z + armDirZ * this.currentDistance;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(this.focusPos);

    // 7. Subtle FOV shift on sniffing / speedBoost
    const targetFov = sniffing
      ? SNIFF_FOV
      : speedBoost
        ? SPEED_BOOST_FOV
        : DEFAULT_FOV;
    const fovAlpha = 1 - Math.exp(-7.5 * safeDt);
    const nextFov = this.currentFov + (targetFov - this.currentFov) * fovAlpha;
    if (Math.abs(nextFov - this.camera.fov) > 0.005) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
    this.currentFov = nextFov;
  }

  public updateReunionOrbit(
    dt: number,
    centerPos: Vec3,
    elapsed: number,
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    const orbitAngle = elapsed * 0.42 - Math.PI * 0.35;
    const radius = 3.15 + Math.sin(elapsed * 0.55) * 0.25;
    const height = centerPos.y + 1.15 + Math.sin(elapsed * 0.7) * 0.18;

    const targetCamX = centerPos.x + Math.cos(orbitAngle) * radius;
    const targetCamZ = centerPos.z + Math.sin(orbitAngle) * radius;

    const alpha = 1 - Math.exp(-3.8 * safeDt);
    if (!this.initialized) {
      this.camera.position.set(targetCamX, height, targetCamZ);
      this.focusPos.set(centerPos.x, centerPos.y + 0.38, centerPos.z);
      this.initialized = true;
    } else {
      this.camera.position.x += (targetCamX - this.camera.position.x) * alpha;
      this.camera.position.y += (height - this.camera.position.y) * alpha;
      this.camera.position.z += (targetCamZ - this.camera.position.z) * alpha;

      this.focusPos.x += (centerPos.x - this.focusPos.x) * alpha;
      this.focusPos.y += (centerPos.y + 0.38 - this.focusPos.y) * alpha;
      this.focusPos.z += (centerPos.z - this.focusPos.z) * alpha;
    }

    this.camera.lookAt(this.focusPos);

    const reunionFov = 50;
    const fovAlpha = 1 - Math.exp(-3.5 * safeDt);
    const nextFov = this.currentFov + (reunionFov - this.currentFov) * fovAlpha;
    if (Math.abs(nextFov - this.camera.fov) > 0.005) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
    this.currentFov = nextFov;
  }
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}
