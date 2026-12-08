import * as THREE from 'three';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import { CheckpointDef, GateDef, TreatDef, TreatType, Vec3 } from '../types/game';
import { CHECKPOINTS, GATES, TREATS } from '../world/LevelData';

interface GateInstance {
  def: GateDef;
  pivot: THREE.Group;
  open: boolean;
  progress: number;
  baseZ: number;
}

interface CheckpointInstance {
  def: CheckpointDef;
  group: THREE.Group;
  rimMat: THREE.MeshStandardMaterial;
  cushionMat: THREE.MeshStandardMaterial;
}

interface TreatInstance {
  def: TreatDef;
  group: THREE.Group;
  baseY: number;
  collected: boolean;
  phase: number;
}

interface YarnBallInstance {
  group: THREE.Group;
  from: Vec3;
  to: Vec3;
  age: number;
  duration: number;
}

export class WorldInteractables {
  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();

  private readonly gates = new Map<string, GateInstance>();
  private readonly checkpoints: CheckpointInstance[] = [];
  private readonly treats = new Map<string, TreatInstance>();
  private readonly yarnBalls: YarnBallInstance[] = [];

  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private readonly disposableMats: THREE.Material[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root.name = 'WorldInteractablesRoot';
    this.scene.add(this.root);

    this.buildGates();
    this.buildCheckpoints();
    this.spawnInitialWorldTreats();
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.disposableGeos.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.disposableMats.push(mat);
    return mat;
  }

  private buildGates(): void {
    const picketMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xfff8ec, roughness: 0.78 })
    );
    const woodMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xa87447, roughness: 0.82 })
    );
    const brassMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe9c46a, roughness: 0.35, metalness: 0.65 })
    );
    const vineMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x5c9e47, roughness: 0.8 })
    );
    const blossomMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffd166,
        emissive: new THREE.Color(0xffb703),
        emissiveIntensity: 0.25,
        roughness: 0.5,
      })
    );

    for (const def of GATES) {
      const pivot = new THREE.Group();
      const panel = new THREE.Group();

      const halfZ = def.size.z * 0.5;
      if (def.hingeSide === 'left') {
        pivot.position.set(def.position.x, def.position.y, def.position.z - halfZ);
        panel.position.set(0, def.size.y * 0.5, halfZ);
      } else if (def.hingeSide === 'right') {
        pivot.position.set(def.position.x, def.position.y, def.position.z + halfZ);
        panel.position.set(0, def.size.y * 0.5, -halfZ);
      } else {
        pivot.position.set(def.position.x, def.position.y, def.position.z);
        panel.position.set(0, def.size.y * 0.5, 0);
      }

      if (def.kind === 'picket_gate') {
        // Horizontal crossbars
        for (const ry of [-def.size.y * 0.28, def.size.y * 0.28]) {
          const bar = new THREE.Mesh(
            this.trackGeo(new THREE.BoxGeometry(0.18, 0.14, def.size.z - 0.12)),
            woodMat
          );
          bar.position.y = ry;
          bar.castShadow = true;
          panel.add(bar);
        }
        // Pickets
        const count = 6;
        for (let i = 0; i < count; i++) {
          const pz = -halfZ + 0.28 + (i / (count - 1)) * (def.size.z - 0.56);
          const slat = new THREE.Mesh(
            this.trackGeo(new THREE.BoxGeometry(0.16, def.size.y - 0.1, 0.28)),
            picketMat
          );
          slat.position.z = pz;
          slat.castShadow = true;
          slat.receiveShadow = true;
          panel.add(slat);
        }
        const latch = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.1, 8, 8)), brassMat);
        latch.position.set(-0.14, 0.05, halfZ - 0.25);
        panel.add(latch);
      } else if (def.kind === 'bakery_door') {
        const doorFrame = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(0.26, def.size.y, def.size.z)),
          woodMat
        );
        doorFrame.castShadow = true;
        doorFrame.receiveShadow = true;
        panel.add(doorFrame);

        // Glass window inset
        const windowMat = this.trackMat(
          new THREE.MeshStandardMaterial({
            color: 0xffe8b5,
            emissive: new THREE.Color(0xffbd59),
            emissiveIntensity: 0.35,
            roughness: 0.25,
          })
        );
        const glass = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(0.3, def.size.y * 0.42, def.size.z * 0.62)),
          windowMat
        );
        glass.position.y = 0.3;
        panel.add(glass);

        const handle = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.36, 0.24, 0.1)), brassMat);
        handle.position.set(0, -0.1, halfZ - 0.35);
        panel.add(handle);
      } else {
        // vine_trellis
        const frame = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(0.2, def.size.y, def.size.z)),
          woodMat
        );
        frame.scale.set(1, 0.08, 1);
        frame.position.y = def.size.y * 0.45;
        panel.add(frame);

        for (let i = -2; i <= 2; i++) {
          const bar = new THREE.Mesh(
            this.trackGeo(new THREE.BoxGeometry(0.14, def.size.y, 0.14)),
            woodMat
          );
          bar.position.z = i * 0.72;
          bar.castShadow = true;
          panel.add(bar);
        }
        for (let i = 0; i < 6; i++) {
          const leaf = new THREE.Mesh(
            this.trackGeo(new THREE.DodecahedronGeometry(0.3, 0)),
            vineMat
          );
          leaf.position.set(
            (i % 2 === 0 ? 1 : -1) * 0.12,
            -0.5 + (i % 3) * 0.52,
            -1.2 + i * 0.48
          );
          leaf.castShadow = true;
          panel.add(leaf);

          if (i % 2 === 0) {
            const flower = new THREE.Mesh(
              this.trackGeo(new THREE.SphereGeometry(0.11, 7, 7)),
              blossomMat
            );
            flower.position.copy(leaf.position).add(new THREE.Vector3(0.14, 0.1, 0));
            panel.add(flower);
          }
        }
      }

      pivot.add(panel);
      this.root.add(pivot);
      this.gates.set(def.id, {
        def,
        pivot,
        open: false,
        progress: 0,
        baseZ: pivot.position.z,
      });
    }
  }

  private buildCheckpoints(): void {
    const baseGeo = this.trackGeo(new THREE.CylinderGeometry(0.95, 1.05, 0.18, 20));
    const cushionGeo = this.trackGeo(new THREE.SphereGeometry(0.82, 18, 10));
    cushionGeo.scale(1, 0.28, 1);
    const rimGeo = this.trackGeo(new THREE.TorusGeometry(0.92, 0.08, 10, 28));

    for (const def of CHECKPOINTS) {
      const group = new THREE.Group();

      const cushionMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xf4a261,
          emissive: new THREE.Color(0xff9f43),
          emissiveIntensity: 0.12,
          roughness: 0.75,
        })
      );
      const rimMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffe5a3,
          emissive: new THREE.Color(0xffbe55),
          emissiveIntensity: 0.25,
          roughness: 0.35,
        })
      );

      const base = new THREE.Mesh(
        baseGeo,
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0xb56548, roughness: 0.85 }))
      );
      base.position.y = 0.09;
      base.receiveShadow = true;
      group.add(base);

      const cushion = new THREE.Mesh(cushionGeo, cushionMat);
      cushion.position.y = 0.2;
      cushion.castShadow = true;
      cushion.receiveShadow = true;
      group.add(cushion);

      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.16;
      group.add(rim);

      group.position.set(def.position.x, def.position.y, def.position.z);
      this.root.add(group);

      this.checkpoints.push({ def, group, rimMat, cushionMat });
    }
  }

  private createTreatMesh(type: TreatType): THREE.Group {
    const group = new THREE.Group();

    const haloMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffe082,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      })
    );
    const halo = new THREE.Mesh(this.trackGeo(new THREE.RingGeometry(0.32, 0.44, 18)), haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = -0.18;
    group.add(halo);

    if (type === 'milk') {
      const bowlMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xa2d2ff, roughness: 0.4 }));
      const milkMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: new THREE.Color(0xfff5d6),
          emissiveIntensity: 0.25,
          roughness: 0.2,
        })
      );
      const saucer = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.32, 0.2, 0.14, 14)), bowlMat);
      saucer.castShadow = true;
      group.add(saucer);
      const pool = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.26, 0.26, 0.04, 14)), milkMat);
      pool.position.y = 0.06;
      group.add(pool);
    } else if (type === 'fish') {
      const fishMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x72b5d8,
          emissive: new THREE.Color(0x3a86ff),
          emissiveIntensity: 0.2,
          roughness: 0.35,
        })
      );
      const body = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.22, 10, 8)), fishMat);
      body.scale.set(1.35, 0.72, 0.65);
      body.castShadow = true;
      group.add(body);
      const tail = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.14, 0.22, 4)), fishMat);
      tail.rotation.z = -Math.PI / 2;
      tail.position.x = -0.32;
      group.add(tail);
    } else if (type === 'pastry') {
      const doughMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xe6a15c,
          emissive: new THREE.Color(0xd48238),
          emissiveIntensity: 0.18,
          roughness: 0.6,
        })
      );
      const berryMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.35 }));
      const tart = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.28, 0.24, 0.16, 12)), doughMat);
      tart.castShadow = true;
      group.add(tart);
      const berry = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.11, 8, 8)), berryMat);
      berry.position.y = 0.12;
      group.add(berry);
    } else {
      // catnip
      const leafMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x52b788,
          emissive: new THREE.Color(0x40916c),
          emissiveIntensity: 0.28,
          roughness: 0.55,
        })
      );
      const ribbonMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xff758f, roughness: 0.45 }));
      for (let i = 0; i < 3; i++) {
        const leaf = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.13, 0.34, 6)), leafMat);
        leaf.position.set(Math.cos(i * 2.1) * 0.1, 0.04, Math.sin(i * 2.1) * 0.1);
        leaf.rotation.z = (i - 1) * 0.28;
        leaf.castShadow = true;
        group.add(leaf);
      }
      const tie = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.14, 0.035, 6, 12)), ribbonMat);
      tie.rotation.x = Math.PI / 2;
      tie.position.y = -0.06;
      group.add(tie);
    }

    return group;
  }

  private spawnTreatEntity(def: TreatDef): void {
    if (this.treats.has(def.id)) return;
    const group = this.createTreatMesh(def.type);
    const baseY = def.position.y + 0.28;
    group.position.set(def.position.x, baseY, def.position.z);
    this.root.add(group);
    this.treats.set(def.id, {
      def,
      group,
      baseY,
      collected: false,
      phase: Math.random() * Math.PI * 2,
    });
  }

  private spawnInitialWorldTreats(): void {
    for (const treat of TREATS) {
      if (!treat.grantedByNpcId) {
        this.spawnTreatEntity(treat);
      }
    }
  }

  public spawnNpcTreat(treat: TreatDef): void {
    this.spawnTreatEntity(treat);
  }

  public spawnYarnBall(from: Vec3, to: Vec3): void {
    const group = new THREE.Group();
    const yarnMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff6b8b,
        emissive: new THREE.Color(0xff477e),
        emissiveIntensity: 0.2,
        roughness: 0.72,
      })
    );
    const ball = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.28, 12, 12)), yarnMat);
    ball.castShadow = true;
    group.add(ball);

    const stripeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xffc2d1, roughness: 0.7 }));
    const ring = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.27, 0.04, 6, 16)), stripeMat);
    group.add(ring);

    group.position.set(from.x, from.y + 0.8, from.z);
    this.root.add(group);

    this.yarnBalls.push({
      group,
      from: { x: from.x, y: from.y + 0.8, z: from.z },
      to: { x: to.x, y: to.y + 0.28, z: to.z },
      age: 0,
      duration: 14.5,
    });
  }

  public openGate(gateId: string, physics: PhysicsWorld): boolean {
    const inst = this.gates.get(gateId);
    if (!inst) return false;
    const wasOpen = inst.open;
    inst.open = true;
    physics.setGateActive(gateId, false);
    return !wasOpen;
  }

  public isGateOpen(gateId: string): boolean {
    return this.gates.get(gateId)?.open ?? false;
  }

  public update(
    dt: number,
    elapsed: number,
    kittenPos: Vec3,
    activeCheckpointId: string
  ): { activatedCheckpoint: CheckpointDef | null; collectedTreats: TreatDef[] } {
    // Animate gates smoothly open/closed
    for (const gate of this.gates.values()) {
      const target = gate.open ? 1 : 0;
      const diff = target - gate.progress;
      if (Math.abs(diff) > 0.001) {
        gate.progress += Math.sign(diff) * Math.min(Math.abs(diff), dt * 2.4);
      } else {
        gate.progress = target;
      }

      if (gate.def.hingeSide === 'left') {
        gate.pivot.rotation.y = gate.progress * (Math.PI * 0.56);
      } else if (gate.def.hingeSide === 'right') {
        gate.pivot.rotation.y = -gate.progress * (Math.PI * 0.56);
      } else {
        gate.pivot.position.z = gate.baseZ - gate.progress * (gate.def.size.z * 0.92);
      }
    }

    // Checkpoints pulse & activation
    let activatedCheckpoint: CheckpointDef | null = null;
    for (const cp of this.checkpoints) {
      const isActive = cp.def.id === activeCheckpointId;
      if (isActive) {
        const pulse = 0.55 + Math.sin(elapsed * 3.4) * 0.25;
        cp.rimMat.emissiveIntensity = pulse;
        cp.cushionMat.emissiveIntensity = 0.22 + Math.sin(elapsed * 3.4) * 0.08;
      } else {
        cp.rimMat.emissiveIntensity = 0.14;
        cp.cushionMat.emissiveIntensity = 0.05;
      }

      if (!isActive && !activatedCheckpoint) {
        const dx = kittenPos.x - cp.def.position.x;
        const dz = kittenPos.z - cp.def.position.z;
        const dy = Math.abs(kittenPos.y - cp.def.position.y);
        if (dx * dx + dz * dz < 1.75 * 1.75 && dy < 1.5) {
          activatedCheckpoint = cp.def;
        }
      }
    }

    // Treats bob, spin & collect
    const collectedTreats: TreatDef[] = [];
    for (const treat of this.treats.values()) {
      if (treat.collected) continue;
      treat.group.position.y = treat.baseY + Math.sin(elapsed * 2.8 + treat.phase) * 0.09;
      treat.group.rotation.y = elapsed * 1.6 + treat.phase;

      const dx = kittenPos.x - treat.def.position.x;
      const dz = kittenPos.z - treat.def.position.z;
      const dy = Math.abs(kittenPos.y - treat.def.position.y);
      if (dx * dx + dz * dz < 1.2 * 1.2 && dy < 1.25) {
        treat.collected = true;
        treat.group.visible = false;
        collectedTreats.push(treat.def);
      }
    }

    // Mina's tossed yarn balls
    for (let i = this.yarnBalls.length - 1; i >= 0; i--) {
      const yb = this.yarnBalls[i];
      yb.age += dt;
      if (yb.age >= yb.duration) {
        this.root.remove(yb.group);
        this.yarnBalls.splice(i, 1);
        continue;
      }
      const flightTime = 0.85;
      if (yb.age < flightTime) {
        const t = yb.age / flightTime;
        const arcY = Math.sin(t * Math.PI) * 2.1;
        yb.group.position.set(
          yb.from.x + (yb.to.x - yb.from.x) * t,
          yb.from.y + (yb.to.y - yb.from.y) * t + arcY,
          yb.from.z + (yb.to.z - yb.from.z) * t
        );
        yb.group.rotation.x += dt * 7;
        yb.group.rotation.z += dt * 5;
      } else {
        const restAge = yb.age - flightTime;
        const bounce = Math.abs(Math.sin(restAge * 5.0)) * Math.exp(-restAge * 1.8) * 0.45;
        yb.group.position.set(yb.to.x, yb.to.y + bounce, yb.to.z);
        yb.group.rotation.y += dt * 2.2;
      }
    }

    return { activatedCheckpoint, collectedTreats };
  }

  public reset(): void {
    for (const gate of this.gates.values()) {
      gate.open = false;
      gate.progress = 0;
      gate.pivot.rotation.y = 0;
      gate.pivot.position.z = gate.baseZ;
    }

    // Remove NPC-granted treats and restore world-placed treats
    for (const [id, treat] of this.treats.entries()) {
      if (treat.def.grantedByNpcId) {
        this.root.remove(treat.group);
        this.treats.delete(id);
      } else {
        treat.collected = false;
        treat.group.visible = true;
      }
    }

    for (const yb of this.yarnBalls) {
      this.root.remove(yb.group);
    }
    this.yarnBalls.length = 0;
  }

  public dispose(): void {
    this.scene.remove(this.root);
    for (const g of this.disposableGeos) {
      g.dispose();
    }
    for (const m of this.disposableMats) {
      m.dispose();
    }
    this.disposableGeos.length = 0;
    this.disposableMats.length = 0;
  }
}
