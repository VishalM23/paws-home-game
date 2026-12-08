import type {
  ColliderBox,
  HidingSpot,
  SurfaceType,
  Vec3,
  WaterHazard,
} from '../types/game';

const EPS = 1e-4;
const STEP_UP_HEIGHT = 0.16;
const KITTEN_DEFAULT_RADIUS = 0.28;

export interface MoveAndSlideResult {
  position: Vec3;
  velocity: Vec3;
  grounded: boolean;
  groundSurface: SurfaceType;
  hitWall: boolean;
}

/**
 * Headless-safe 3D AABB physics world for Mochi, hiding spots, water hazards, and raycasts.
 * Contains zero DOM or WebGL dependencies.
 */
export class PhysicsWorld {
  private readonly colliders: ColliderBox[];
  private readonly hidingSpots: readonly HidingSpot[];
  private readonly waterHazards: readonly WaterHazard[];
  private readonly worldMinX: number;
  private readonly worldMaxX: number;
  private readonly worldMinZ: number;
  private readonly worldMaxZ: number;
  private readonly hasGroundColliders: boolean;

  constructor(
    colliders: ColliderBox[],
    hidingSpots: HidingSpot[],
    waterHazards: WaterHazard[],
    worldMinX = -73.5,
    worldMaxX = 73.5,
    worldMinZ = -43.5,
    worldMaxZ = 43.5,
  ) {
    this.colliders = colliders.map((c) => ({ ...c }));
    this.hidingSpots = hidingSpots.map((s) => ({
      ...s,
      center: { ...s.center },
      halfExtents: { ...s.halfExtents },
    }));
    this.waterHazards = waterHazards.map((w) => ({
      ...w,
      safeRespawn: { ...w.safeRespawn },
    }));
    this.worldMinX = worldMinX;
    this.worldMaxX = worldMaxX;
    this.worldMinZ = worldMinZ;
    this.worldMaxZ = worldMaxZ;
    this.hasGroundColliders = this.colliders.some((c) => c.tag === 'ground');
  }

  public setGateActive(gateId: string, active: boolean): void {
    for (const box of this.colliders) {
      if (box.gateId === gateId) {
        box.active = active;
      }
    }
  }

  public getActiveColliders(): readonly ColliderBox[] {
    return this.colliders.filter((box) => box.active);
  }

  public moveAndSlide(
    position: Vec3,
    velocity: Vec3,
    radius: number,
    height: number,
    dt: number,
  ): MoveAndSlideResult {
    const pos: Vec3 = { x: position.x, y: position.y, z: position.z };
    const vel: Vec3 = { x: velocity.x, y: velocity.y, z: velocity.z };
    const active = this.getActiveColliders();

    let grounded = false;
    let groundSurface: SurfaceType = 'grass';
    let hitWall = false;

    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    const maxStepDist = Math.max(0.05, radius * 0.5);
    const totalDisp =
      Math.hypot(vel.x * safeDt, vel.y * safeDt, vel.z * safeDt);
    const steps = safeDt === 0 ? 1 : Math.max(1, Math.ceil(totalDisp / maxStepDist));
    const stepDt = safeDt / steps;

    for (let s = 0; s < steps; s++) {
      // 1. Horizontal X resolution
      const prevX = pos.x;
      let nextX = pos.x + vel.x * stepDt;

      for (const box of active) {
        if (pos.z + radius <= box.minZ + EPS || pos.z - radius >= box.maxZ - EPS) {
          continue;
        }
        if (
          pos.y + height <= box.minY + EPS ||
          pos.y >= box.maxY - STEP_UP_HEIGHT - EPS
        ) {
          continue;
        }

        if (nextX + radius > box.minX + EPS && nextX - radius < box.maxX - EPS) {
          if (vel.x > 0 && prevX + radius <= box.minX + EPS) {
            nextX = box.minX - radius;
            vel.x = 0;
            hitWall = true;
          } else if (vel.x < 0 && prevX - radius >= box.maxX - EPS) {
            nextX = box.maxX + radius;
            vel.x = 0;
            hitWall = true;
          } else {
            const pushLeft = nextX + radius - box.minX;
            const pushRight = box.maxX - (nextX - radius);
            if (pushLeft <= pushRight) {
              nextX = box.minX - radius;
              if (vel.x > 0) vel.x = 0;
            } else {
              nextX = box.maxX + radius;
              if (vel.x < 0) vel.x = 0;
            }
            hitWall = true;
          }
        }
      }

      if (nextX < this.worldMinX) {
        nextX = this.worldMinX;
        if (vel.x < 0) vel.x = 0;
        hitWall = true;
      } else if (nextX > this.worldMaxX) {
        nextX = this.worldMaxX;
        if (vel.x > 0) vel.x = 0;
        hitWall = true;
      }
      pos.x = nextX;

      // 2. Horizontal Z resolution
      const prevZ = pos.z;
      let nextZ = pos.z + vel.z * stepDt;

      for (const box of active) {
        if (pos.x + radius <= box.minX + EPS || pos.x - radius >= box.maxX - EPS) {
          continue;
        }
        if (
          pos.y + height <= box.minY + EPS ||
          pos.y >= box.maxY - STEP_UP_HEIGHT - EPS
        ) {
          continue;
        }

        if (nextZ + radius > box.minZ + EPS && nextZ - radius < box.maxZ - EPS) {
          if (vel.z > 0 && prevZ + radius <= box.minZ + EPS) {
            nextZ = box.minZ - radius;
            vel.z = 0;
            hitWall = true;
          } else if (vel.z < 0 && prevZ - radius >= box.maxZ - EPS) {
            nextZ = box.maxZ + radius;
            vel.z = 0;
            hitWall = true;
          } else {
            const pushBack = nextZ + radius - box.minZ;
            const pushFront = box.maxZ - (nextZ - radius);
            if (pushBack <= pushFront) {
              nextZ = box.minZ - radius;
              if (vel.z > 0) vel.z = 0;
            } else {
              nextZ = box.maxZ + radius;
              if (vel.z < 0) vel.z = 0;
            }
            hitWall = true;
          }
        }
      }

      if (nextZ < this.worldMinZ) {
        nextZ = this.worldMinZ;
        if (vel.z < 0) vel.z = 0;
        hitWall = true;
      } else if (nextZ > this.worldMaxZ) {
        nextZ = this.worldMaxZ;
        if (vel.z > 0) vel.z = 0;
        hitWall = true;
      }
      pos.z = nextZ;

      // 3. Vertical Y resolution (ceiling, landing, step-up snapping)
      const prevY = pos.y;
      let nextY = pos.y + vel.y * stepDt;

      if (vel.y > 0) {
        for (const box of active) {
          if (
            pos.x + radius <= box.minX + EPS ||
            pos.x - radius >= box.maxX - EPS ||
            pos.z + radius <= box.minZ + EPS ||
            pos.z - radius >= box.maxZ - EPS
          ) {
            continue;
          }

          if (prevY + height <= box.minY + EPS && nextY + height > box.minY) {
            nextY = Math.min(nextY, box.minY - height);
            vel.y = 0;
          }
        }
      }

      let stepGrounded = false;
      let stepSurface: SurfaceType = groundSurface;
      let bestSupportY = -Infinity;

      if (vel.y <= 0) {
        for (const box of active) {
          if (
            pos.x + radius <= box.minX + EPS ||
            pos.x - radius >= box.maxX - EPS ||
            pos.z + radius <= box.minZ + EPS ||
            pos.z - radius >= box.maxZ - EPS
          ) {
            continue;
          }

          if (prevY >= box.maxY - EPS && nextY <= box.maxY + EPS) {
            if (box.maxY > bestSupportY) {
              bestSupportY = box.maxY;
              stepSurface = box.surface;
              stepGrounded = true;
            }
          } else if (
            box.maxY - prevY > 0 &&
            box.maxY - prevY <= STEP_UP_HEIGHT + EPS &&
            prevY + height > box.minY + EPS
          ) {
            if (box.maxY > bestSupportY) {
              bestSupportY = box.maxY;
              stepSurface = box.surface;
              stepGrounded = true;
            }
          }
        }
      }

      if (stepGrounded) {
        nextY = bestSupportY;
        vel.y = 0;
        grounded = true;
        groundSurface = stepSurface;
      } else if (
        !this.hasGroundColliders &&
        vel.y <= 0 &&
        nextY <= 0 &&
        !this.isInsideWaterBounds(pos.x, pos.z)
      ) {
        nextY = 0;
        vel.y = 0;
        grounded = true;
        groundSurface = 'grass';
      } else {
        grounded = false;
      }

      pos.y = nextY;
    }

    return {
      position: pos,
      velocity: vel,
      grounded,
      groundSurface,
      hitWall,
    };
  }

  public canStandUp(position: Vec3, radius: number, standHeight: number): boolean {
    const topY = position.y + standHeight;
    for (const box of this.colliders) {
      if (!box.active) continue;
      if (box.maxY <= position.y + EPS || box.minY >= topY - EPS) {
        continue;
      }
      if (
        position.x + radius > box.minX + EPS &&
        position.x - radius < box.maxX - EPS &&
        position.z + radius > box.minZ + EPS &&
        position.z - radius < box.maxZ - EPS
      ) {
        return false;
      }
    }
    return true;
  }

  public checkHidingSpot(position: Vec3, crouching: boolean): HidingSpot | null {
    for (const spot of this.hidingSpots) {
      if (spot.requiresCrouch && !crouching) {
        continue;
      }
      if (
        Math.abs(position.x - spot.center.x) <= spot.halfExtents.x &&
        Math.abs(position.z - spot.center.z) <= spot.halfExtents.z &&
        position.y + 0.35 >= spot.center.y - spot.halfExtents.y &&
        position.y <= spot.center.y + spot.halfExtents.y
      ) {
        return spot;
      }
    }
    return null;
  }

  public checkWaterHazard(position: Vec3): WaterHazard | null {
    for (const hazard of this.waterHazards) {
      if (
        position.x < hazard.minX ||
        position.x > hazard.maxX ||
        position.z < hazard.minZ ||
        position.z > hazard.maxZ
      ) {
        continue;
      }

      if (position.y > hazard.surfaceY + 0.05) {
        continue;
      }

      // Check if Mochi is standing safely atop a stepping stone or bridge collider
      let onBridgeOrStone = false;
      for (const box of this.colliders) {
        if (!box.active || box.tag === 'ground') continue;
        if (box.maxY <= hazard.surfaceY) continue;

        if (
          position.x + KITTEN_DEFAULT_RADIUS > box.minX &&
          position.x - KITTEN_DEFAULT_RADIUS < box.maxX &&
          position.z + KITTEN_DEFAULT_RADIUS > box.minZ &&
          position.z - KITTEN_DEFAULT_RADIUS < box.maxZ &&
          position.y >= box.maxY - 0.08
        ) {
          onBridgeOrStone = true;
          break;
        }
      }

      if (!onBridgeOrStone) {
        return hazard;
      }
    }
    return null;
  }

  public raycastDistance(origin: Vec3, dir: Vec3, maxDistance: number): number {
    const len = Math.hypot(dir.x, dir.y, dir.z);
    if (len < 1e-8 || maxDistance <= 0) {
      return maxDistance;
    }

    const dx = dir.x / len;
    const dy = dir.y / len;
    const dz = dir.z / len;

    let closest = maxDistance;

    for (const box of this.colliders) {
      if (!box.active) continue;

      const tHit = intersectRayAABB(origin, dx, dy, dz, box, closest);
      if (tHit !== null && tHit < closest) {
        closest = tHit;
      }
    }

    return closest;
  }

  public hasLineOfSight(from: Vec3, to: Vec3): boolean {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1e-5) {
      return true;
    }

    const hitDist = this.raycastDistance(
      from,
      { x: dx / dist, y: dy / dist, z: dz / dist },
      dist,
    );
    return hitDist >= dist - 0.05;
  }

  private isInsideWaterBounds(x: number, z: number): boolean {
    for (const hazard of this.waterHazards) {
      if (
        x >= hazard.minX &&
        x <= hazard.maxX &&
        z >= hazard.minZ &&
        z <= hazard.maxZ
      ) {
        return true;
      }
    }
    return false;
  }
}

function intersectRayAABB(
  origin: Vec3,
  dx: number,
  dy: number,
  dz: number,
  box: ColliderBox,
  maxDistance: number,
): number | null {
  let tMin = 0;
  let tMax = maxDistance;

  // X slab
  if (Math.abs(dx) < 1e-8) {
    if (origin.x < box.minX || origin.x > box.maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (box.minX - origin.x) * inv;
    let t2 = (box.maxX - origin.x) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  // Y slab
  if (Math.abs(dy) < 1e-8) {
    if (origin.y < box.minY || origin.y > box.maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (box.minY - origin.y) * inv;
    let t2 = (box.maxY - origin.y) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  // Z slab
  if (Math.abs(dz) < 1e-8) {
    if (origin.z < box.minZ || origin.z > box.maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (box.minZ - origin.z) * inv;
    let t2 = (box.maxZ - origin.z) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  return tMin;
}
