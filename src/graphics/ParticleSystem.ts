import * as THREE from 'three';
import { SurfaceType, Vec3 } from '../types/game';
import { ProceduralTextures } from './ProceduralTextures';

const PARTICLE_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;

  varying float vAlpha;
  varying vec3 vColor;

  uniform float uPixelRatio;

  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio * (280.0 / max(0.8, -mvPosition.z));
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const PARTICLE_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vec2 uv = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y);
    vec4 tex = texture2D(uMap, uv);
    float alpha = tex.a * vAlpha;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(tex.rgb * vColor, alpha);
  }
`;

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  age: number;
  life: number;
  startSize: number;
  endSize: number;
  r: number;
  g: number;
  b: number;
  baseAlpha: number;
  swirlAmp: number;
  swirlPhase: number;
}

interface AmbientMote {
  ox: number;
  oy: number;
  oz: number;
  speed: number;
  phase: number;
  size: number;
  isFirefly: boolean;
}

const AMBIENT_COUNT = 140;
const SOFT_POOL_SIZE = 420;
const HEART_POOL_SIZE = 72;

export class ParticleSystem {
  private readonly scene: THREE.Scene;

  private readonly ambientPoints: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly ambientMotes: AmbientMote[] = [];
  private readonly ambientPos: Float32Array;
  private readonly ambientSize: Float32Array;
  private readonly ambientAlpha: Float32Array;
  private readonly ambientColor: Float32Array;

  private readonly softPoints: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly softPool: PooledParticle[] = [];
  private softCursor = 0;
  private readonly softPos: Float32Array;
  private readonly softSize: Float32Array;
  private readonly softAlpha: Float32Array;
  private readonly softColor: Float32Array;

  private readonly heartPoints: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly heartPool: PooledParticle[] = [];
  private heartCursor = 0;
  private readonly heartPos: Float32Array;
  private readonly heartSize: Float32Array;
  private readonly heartAlpha: Float32Array;
  private readonly heartColor: Float32Array;

  private sniffEmitCooldown = 0;
  private ambientCenterX = -66;
  private ambientCenterZ = 0;
  private initializedAmbient = false;

  constructor(scene: THREE.Scene, textures: ProceduralTextures) {
    this.scene = scene;

    // 1. Ambient Fireflies & Pollen
    this.ambientPos = new Float32Array(AMBIENT_COUNT * 3);
    this.ambientSize = new Float32Array(AMBIENT_COUNT);
    this.ambientAlpha = new Float32Array(AMBIENT_COUNT);
    this.ambientColor = new Float32Array(AMBIENT_COUNT * 3);

    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const isFirefly = i % 3 !== 0;
      const mote: AmbientMote = {
        ox: (Math.random() - 0.5) * 34,
        oy: 0.35 + Math.random() * 3.8,
        oz: (Math.random() - 0.5) * 34,
        speed: 0.5 + Math.random() * 1.1,
        phase: Math.random() * Math.PI * 2,
        size: isFirefly ? 0.36 + Math.random() * 0.24 : 0.18 + Math.random() * 0.14,
        isFirefly,
      };
      this.ambientMotes.push(mote);

      if (isFirefly) {
        this.ambientColor[i * 3] = 1.2;
        this.ambientColor[i * 3 + 1] = 1.02;
        this.ambientColor[i * 3 + 2] = 0.45;
      } else {
        this.ambientColor[i * 3] = 1.0;
        this.ambientColor[i * 3 + 1] = 0.96;
        this.ambientColor[i * 3 + 2] = 0.78;
      }
      this.ambientSize[i] = mote.size;
      this.ambientAlpha[i] = 0.5;
    }

    this.ambientPoints = this.createPointsSystem(
      AMBIENT_COUNT,
      this.ambientPos,
      this.ambientSize,
      this.ambientAlpha,
      this.ambientColor,
      textures.softCircle,
      THREE.AdditiveBlending
    );
    this.scene.add(this.ambientPoints);

    // 2. Pooled Soft Particles (dust, leaves, water spray, splash, scent trails)
    this.softPos = new Float32Array(SOFT_POOL_SIZE * 3);
    this.softSize = new Float32Array(SOFT_POOL_SIZE);
    this.softAlpha = new Float32Array(SOFT_POOL_SIZE);
    this.softColor = new Float32Array(SOFT_POOL_SIZE * 3);
    this.initPool(this.softPool, SOFT_POOL_SIZE);

    this.softPoints = this.createPointsSystem(
      SOFT_POOL_SIZE,
      this.softPos,
      this.softSize,
      this.softAlpha,
      this.softColor,
      textures.softCircle,
      THREE.NormalBlending
    );
    this.scene.add(this.softPoints);

    // 3. Pooled Heart Sprites
    this.heartPos = new Float32Array(HEART_POOL_SIZE * 3);
    this.heartSize = new Float32Array(HEART_POOL_SIZE);
    this.heartAlpha = new Float32Array(HEART_POOL_SIZE);
    this.heartColor = new Float32Array(HEART_POOL_SIZE * 3);
    this.initPool(this.heartPool, HEART_POOL_SIZE);

    this.heartPoints = this.createPointsSystem(
      HEART_POOL_SIZE,
      this.heartPos,
      this.heartSize,
      this.heartAlpha,
      this.heartColor,
      textures.heartSprite,
      THREE.NormalBlending
    );
    this.scene.add(this.heartPoints);
  }

  private initPool(pool: PooledParticle[], count: number): void {
    for (let i = 0; i < count; i++) {
      pool.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 0,
        drag: 0,
        age: 0,
        life: 1,
        startSize: 0.2,
        endSize: 0.2,
        r: 1,
        g: 1,
        b: 1,
        baseAlpha: 1,
        swirlAmp: 0,
        swirlPhase: 0,
      });
    }
  }

  private createPointsSystem(
    count: number,
    pos: Float32Array,
    size: Float32Array,
    alpha: Float32Array,
    color: Float32Array,
    map: THREE.Texture,
    blending: THREE.Blending
  ): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(pos, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const sizeAttr = new THREE.BufferAttribute(size, 1);
    sizeAttr.setUsage(THREE.DynamicDrawUsage);
    const alphaAttr = new THREE.BufferAttribute(alpha, 1);
    alphaAttr.setUsage(THREE.DynamicDrawUsage);
    const colorAttr = new THREE.BufferAttribute(color, 3);
    colorAttr.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute('position', posAttr);
    geo.setAttribute('aSize', sizeAttr);
    geo.setAttribute('aAlpha', alphaAttr);
    geo.setAttribute('aColor', colorAttr);

    const pixelRatio =
      typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

    const mat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      uniforms: {
        uMap: { value: map },
        uPixelRatio: { value: pixelRatio },
      },
      transparent: true,
      depthWrite: false,
      blending,
    });

    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 4;
    // Initialize vertex count implicitly by pos length; ensure zeroed alphas start invisible
    for (let i = 0; i < count; i++) {
      if (alpha[i] === undefined) alpha[i] = 0;
    }
    return points;
  }

  private spawnSoft(opts: Omit<PooledParticle, 'active' | 'age'>): void {
    const p = this.softPool[this.softCursor];
    this.softCursor = (this.softCursor + 1) % SOFT_POOL_SIZE;
    p.active = true;
    p.age = 0;
    p.x = opts.x;
    p.y = opts.y;
    p.z = opts.z;
    p.vx = opts.vx;
    p.vy = opts.vy;
    p.vz = opts.vz;
    p.gravity = opts.gravity;
    p.drag = opts.drag;
    p.life = opts.life;
    p.startSize = opts.startSize;
    p.endSize = opts.endSize;
    p.r = opts.r;
    p.g = opts.g;
    p.b = opts.b;
    p.baseAlpha = opts.baseAlpha;
    p.swirlAmp = opts.swirlAmp;
    p.swirlPhase = opts.swirlPhase;
  }

  private spawnHeart(opts: Omit<PooledParticle, 'active' | 'age'>): void {
    const p = this.heartPool[this.heartCursor];
    this.heartCursor = (this.heartCursor + 1) % HEART_POOL_SIZE;
    p.active = true;
    p.age = 0;
    p.x = opts.x;
    p.y = opts.y;
    p.z = opts.z;
    p.vx = opts.vx;
    p.vy = opts.vy;
    p.vz = opts.vz;
    p.gravity = opts.gravity;
    p.drag = opts.drag;
    p.life = opts.life;
    p.startSize = opts.startSize;
    p.endSize = opts.endSize;
    p.r = opts.r;
    p.g = opts.g;
    p.b = opts.b;
    p.baseAlpha = opts.baseAlpha;
    p.swirlAmp = opts.swirlAmp;
    p.swirlPhase = opts.swirlPhase;
  }

  public emitPawDust(pos: Vec3, surface: SurfaceType): void {
    let r = 0.88;
    let g = 0.82;
    let b = 0.7;
    if (surface === 'grass') {
      r = 0.72;
      g = 0.86;
      b = 0.56;
    } else if (surface === 'stone') {
      r = 0.84;
      g = 0.81;
      b = 0.77;
    } else if (surface === 'wood') {
      r = 0.86;
      g = 0.72;
      b = 0.54;
    } else if (surface === 'water') {
      r = 0.8;
      g = 0.94;
      b = 1.0;
    }

    const count = 4;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.35 + Math.random() * 0.65;
      this.spawnSoft({
        x: pos.x + (Math.random() - 0.5) * 0.16,
        y: pos.y + 0.04,
        z: pos.z + (Math.random() - 0.5) * 0.16,
        vx: Math.cos(ang) * spd,
        vy: 0.35 + Math.random() * 0.45,
        vz: Math.sin(ang) * spd,
        gravity: surface === 'water' ? -3.2 : -0.4,
        drag: 2.2,
        life: 0.38 + Math.random() * 0.22,
        startSize: 0.14,
        endSize: 0.34,
        r,
        g,
        b,
        baseAlpha: 0.45,
        swirlAmp: 0,
        swirlPhase: 0,
      });
    }
  }

  public emitBushLeaves(pos: Vec3): void {
    const count = 12;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.8 + Math.random() * 1.4;
      const goldenLeaf = Math.random() > 0.68;
      this.spawnSoft({
        x: pos.x + (Math.random() - 0.5) * 0.55,
        y: pos.y + 0.35 + Math.random() * 0.45,
        z: pos.z + (Math.random() - 0.5) * 0.55,
        vx: Math.cos(ang) * spd,
        vy: 1.2 + Math.random() * 1.4,
        vz: Math.sin(ang) * spd,
        gravity: -3.8,
        drag: 1.5,
        life: 0.75 + Math.random() * 0.45,
        startSize: 0.2,
        endSize: 0.14,
        r: goldenLeaf ? 0.88 : 0.42,
        g: goldenLeaf ? 0.78 : 0.76,
        b: goldenLeaf ? 0.32 : 0.34,
        baseAlpha: 0.85,
        swirlAmp: 0.7,
        swirlPhase: Math.random() * Math.PI * 2,
      });
    }
  }

  public emitWaterSpray(origin: Vec3, dir: Vec3): void {
    const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const dx = dir.x / len;
    const dy = dir.y / len;
    const dz = dir.z / len;

    const count = 22;
    for (let i = 0; i < count; i++) {
      const spd = 4.2 + Math.random() * 2.8;
      this.spawnSoft({
        x: origin.x,
        y: origin.y + 0.05,
        z: origin.z,
        vx: dx * spd + (Math.random() - 0.5) * 1.2,
        vy: dy * spd + 0.6 + (Math.random() - 0.5) * 0.8,
        vz: dz * spd + (Math.random() - 0.5) * 1.2,
        gravity: -6.5,
        drag: 1.4,
        life: 0.42 + Math.random() * 0.25,
        startSize: 0.14,
        endSize: 0.32,
        r: 0.76,
        g: 0.94,
        b: 1.0,
        baseAlpha: 0.72,
        swirlAmp: 0,
        swirlPhase: 0,
      });
    }
  }

  public emitSplash(pos: Vec3): void {
    const count = 26;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 2.4;
      this.spawnSoft({
        x: pos.x + (Math.random() - 0.5) * 0.3,
        y: pos.y + 0.08,
        z: pos.z + (Math.random() - 0.5) * 0.3,
        vx: Math.cos(ang) * spd,
        vy: 2.2 + Math.random() * 2.5,
        vz: Math.sin(ang) * spd,
        gravity: -9.5,
        drag: 0.8,
        life: 0.5 + Math.random() * 0.3,
        startSize: 0.18,
        endSize: 0.26,
        r: 0.82,
        g: 0.96,
        b: 1.0,
        baseAlpha: 0.8,
        swirlAmp: 0,
        swirlPhase: 0,
      });
    }
  }

  public emitHearts(pos: Vec3, count = 8): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.35 + Math.random() * 0.75;
      this.spawnHeart({
        x: pos.x + (Math.random() - 0.5) * 0.55,
        y: pos.y + 0.55 + Math.random() * 0.35,
        z: pos.z + (Math.random() - 0.5) * 0.55,
        vx: Math.cos(ang) * spd,
        vy: 0.95 + Math.random() * 0.7,
        vz: Math.sin(ang) * spd,
        gravity: 0.15,
        drag: 0.9,
        life: 1.15 + Math.random() * 0.55,
        startSize: 0.34,
        endSize: 0.48,
        r: 1.0,
        g: 0.92,
        b: 0.96,
        baseAlpha: 0.95,
        swirlAmp: 0.45,
        swirlPhase: Math.random() * Math.PI * 2,
      });
    }
  }

  public emitScentTrail(fromMommy: Vec3, towardKitten: Vec3, intense: boolean): void {
    const dx = fromMommy.x - towardKitten.x;
    const dy = fromMommy.y - towardKitten.y;
    const dz = fromMommy.z - towardKitten.z;
    const dist = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    const uz = dz / dist;

    // Spawn a ribbon of golden scent motes stretching ahead from Mochi toward Mommy
    const maxSpan = Math.min(dist, 24);
    const count = intense ? 5 : 2;
    for (let i = 0; i < count; i++) {
      const along = 1.6 + Math.random() * Math.max(2, maxSpan - 1.6);
      const driftSpd = 0.65 + Math.random() * 0.55;
      this.spawnSoft({
        x: towardKitten.x + ux * along + (Math.random() - 0.5) * 0.9,
        y: Math.max(0.35, towardKitten.y + 0.45 + uy * along * 0.25 + (Math.random() - 0.5) * 0.45),
        z: towardKitten.z + uz * along + (Math.random() - 0.5) * 0.9,
        vx: ux * driftSpd,
        vy: 0.16 + Math.random() * 0.2,
        vz: uz * driftSpd,
        gravity: 0,
        drag: 0.4,
        life: intense ? 1.35 + Math.random() * 0.45 : 1.0,
        startSize: intense ? 0.34 : 0.24,
        endSize: intense ? 0.58 : 0.38,
        r: 1.2,
        g: 0.98,
        b: 0.45,
        baseAlpha: intense ? 0.82 : 0.48,
        swirlAmp: 0.55,
        swirlPhase: Math.random() * Math.PI * 2,
      });
    }
  }

  public emitMeowScentWisps(fromMommy: Vec3, towardKitten: Vec3): void {
    const toKittenX = towardKitten.x - fromMommy.x;
    const toKittenY = towardKitten.y - fromMommy.y;
    const toKittenZ = towardKitten.z - fromMommy.z;
    const dist = Math.hypot(toKittenX, toKittenY, toKittenZ) || 1;
    const ux = toKittenX / dist;
    const uy = toKittenY / dist;
    const uz = toKittenZ / dist;

    // Spawn warm golden wisps drifting FROM Mommy's direction TOWARD Mochi
    // Both near Mommy and along the visible corridor ahead of Mochi so the player sees the directional answer immediately!
    const count = 24;
    for (let i = 0; i < count; i++) {
      const nearMochi = i < 16;
      const distFromKitten = nearMochi
        ? 2.2 + Math.random() * Math.min(20, dist)
        : Math.max(0.5, dist - Math.random() * 6);

      const startX = towardKitten.x - ux * distFromKitten + (Math.random() - 0.5) * 1.1;
      const startY = Math.max(0.45, towardKitten.y + 0.55 - uy * distFromKitten * 0.25 + (Math.random() - 0.5) * 0.5);
      const startZ = towardKitten.z - uz * distFromKitten + (Math.random() - 0.5) * 1.1;

      const driftSpeed = 2.4 + Math.random() * 1.4;
      this.spawnSoft({
        x: startX,
        y: startY,
        z: startZ,
        vx: ux * driftSpeed,
        vy: 0.25 + Math.random() * 0.25,
        vz: uz * driftSpeed,
        gravity: 0,
        drag: 0.35,
        life: 1.5 + Math.random() * 0.6,
        startSize: 0.38,
        endSize: 0.72,
        r: 1.22,
        g: 0.98,
        b: 0.42,
        baseAlpha: 0.9,
        swirlAmp: 0.75,
        swirlPhase: Math.random() * Math.PI * 2,
      });
    }
  }

  public update(
    dt: number,
    elapsed: number,
    kittenPos: Vec3,
    mommyPos: Vec3,
    sniffing: boolean
  ): void {
    const safeDt = Math.min(dt, 0.05);

    // Emit continuous golden scent trail when holding Shift (Sniff)
    if (sniffing) {
      this.sniffEmitCooldown -= safeDt;
      if (this.sniffEmitCooldown <= 0) {
        this.sniffEmitCooldown = 0.08;
        this.emitScentTrail(mommyPos, kittenPos, true);
      }
    } else {
      this.sniffEmitCooldown = 0;
    }

    // 1. Update ambient fireflies / pollen wrapped around Mochi
    if (!this.initializedAmbient) {
      this.ambientCenterX = kittenPos.x;
      this.ambientCenterZ = kittenPos.z;
      this.initializedAmbient = true;
    } else {
      this.ambientCenterX = kittenPos.x;
      this.ambientCenterZ = kittenPos.z;
    }

    const wrapSpan = 34;
    const halfSpan = wrapSpan * 0.5;
    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const m = this.ambientMotes[i];
      const worldX = this.ambientCenterX + ((((m.ox - this.ambientCenterX + elapsed * 0.35 * m.speed) % wrapSpan) + wrapSpan) % wrapSpan) - halfSpan;
      const worldZ = this.ambientCenterZ + ((((m.oz - this.ambientCenterZ + Math.sin(elapsed * 0.4 + m.phase) * 1.4) % wrapSpan) + wrapSpan) % wrapSpan) - halfSpan;
      const worldY = m.oy + Math.sin(elapsed * m.speed + m.phase) * 0.35;

      this.ambientPos[i * 3] = worldX;
      this.ambientPos[i * 3 + 1] = worldY;
      this.ambientPos[i * 3 + 2] = worldZ;

      const twinkle = m.isFirefly
        ? 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(elapsed * 2.8 + m.phase * 2.0))
        : 0.25 + 0.25 * Math.sin(elapsed * 1.7 + m.phase);
      this.ambientAlpha[i] = twinkle;
    }
    this.markDirty(this.ambientPoints);

    // 2. Update pooled soft particles
    this.stepPool(
      this.softPool,
      this.softPos,
      this.softSize,
      this.softAlpha,
      this.softColor,
      safeDt,
      elapsed
    );
    this.markDirty(this.softPoints);

    // 3. Update pooled heart particles
    this.stepPool(
      this.heartPool,
      this.heartPos,
      this.heartSize,
      this.heartAlpha,
      this.heartColor,
      safeDt,
      elapsed
    );
    this.markDirty(this.heartPoints);
  }

  private stepPool(
    pool: PooledParticle[],
    posArr: Float32Array,
    sizeArr: Float32Array,
    alphaArr: Float32Array,
    colorArr: Float32Array,
    dt: number,
    elapsed: number
  ): void {
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active) {
        alphaArr[i] = 0;
        sizeArr[i] = 0;
        continue;
      }

      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        alphaArr[i] = 0;
        sizeArr[i] = 0;
        continue;
      }

      const t = p.age / p.life;
      p.vy += p.gravity * dt;
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vz *= damp;

      const swirlX = p.swirlAmp > 0 ? Math.cos(elapsed * 3.5 + p.swirlPhase) * p.swirlAmp * dt : 0;
      const swirlZ = p.swirlAmp > 0 ? Math.sin(elapsed * 3.5 + p.swirlPhase) * p.swirlAmp * dt : 0;

      p.x += p.vx * dt + swirlX;
      p.y += p.vy * dt;
      p.z += p.vz * dt + swirlZ;

      posArr[i * 3] = p.x;
      posArr[i * 3 + 1] = p.y;
      posArr[i * 3 + 2] = p.z;

      sizeArr[i] = THREE.MathUtils.lerp(p.startSize, p.endSize, t);

      // Smooth fade-in then fade-out envelope
      const fadeIn = Math.min(1, t * 5);
      const fadeOut = 1 - Math.pow(t, 1.6);
      alphaArr[i] = p.baseAlpha * fadeIn * fadeOut;

      colorArr[i * 3] = p.r;
      colorArr[i * 3 + 1] = p.g;
      colorArr[i * 3 + 2] = p.b;
    }
  }

  private markDirty(points: THREE.Points): void {
    const geo = points.geometry;
    (geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true;
  }

  public dispose(): void {
    for (const points of [this.ambientPoints, this.softPoints, this.heartPoints]) {
      points.geometry.dispose();
      points.material.dispose();
      this.scene.remove(points);
    }
  }
}
