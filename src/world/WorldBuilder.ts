import * as THREE from 'three';
import { ProceduralTextures } from '../graphics/ProceduralTextures';
import { Vec3 } from '../types/game';
import { HIDING_SPOTS, WATER_HAZARDS, WORLD_COLLIDERS } from './LevelData';

interface SwayingTree {
  canopy: THREE.Group;
  phase: number;
  speed: number;
  amplitude: number;
}

interface FlutterItem {
  mesh: THREE.Object3D;
  phase: number;
  baseRotX: number;
  baseRotZ: number;
  amplitude: number;
}

interface BushState {
  group: THREE.Group;
  center: Vec3;
  rustleTimer: number;
  phase: number;
}

export class WorldBuilder {
  private readonly scene: THREE.Scene;
  private readonly textures: ProceduralTextures;
  private readonly root = new THREE.Group();

  private readonly disposableGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];

  private readonly lanternMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly lanternLights: { light: THREE.PointLight; baseIntensity: number }[] = [];

  private pondMaterial: THREE.ShaderMaterial | null = null;
  private readonly lilyPads: { mesh: THREE.Object3D; baseY: number; phase: number }[] = [];
  private duckGroup: THREE.Group | null = null;

  private readonly trees: SwayingTree[] = [];
  private readonly flutterItems: FlutterItem[] = [];
  private readonly bushes = new Map<string, BushState>();

  private grassUniformTime = { value: 0 };
  private flowerUniformTime = { value: 0 };

  constructor(scene: THREE.Scene, textures: ProceduralTextures) {
    this.scene = scene;
    this.textures = textures;
    this.root.name = 'WorldRoot';
    this.scene.add(this.root);

    this.buildTerrain();
    this.buildDuckPond();
    this.buildOuterPerimeterAndDividers();
    this.buildZone1Backyard();
    this.buildZone2Park();
    this.buildZone3Market();
    this.buildZone4Courtyard();
    this.buildTrees();
    this.buildBushes();
    this.buildGrassAndWildflowers();
    this.buildLanterns();
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.disposableGeometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.disposableMaterials.push(mat);
    return mat;
  }

  private cloneTiledTexture(tex: THREE.Texture, repeatX: number, repeatY: number): THREE.Texture {
    const cloned = tex.clone();
    cloned.wrapS = THREE.RepeatWrapping;
    cloned.wrapT = THREE.RepeatWrapping;
    cloned.repeat.set(repeatX, repeatY);
    cloned.needsUpdate = true;
    return cloned;
  }

  private buildTerrain(): void {
    // Zone 1: Backyard grass
    const grassTexBack = this.cloneTiledTexture(this.textures.grass, 14, 28);
    const grassMatBack = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: grassTexBack,
        roughness: 0.92,
        metalness: 0.0,
      })
    );
    const backGround = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(40, 90)), grassMatBack);
    backGround.rotation.x = -Math.PI / 2;
    backGround.position.set(-55, 0, 0);
    backGround.receiveShadow = true;
    this.root.add(backGround);

    // Zone 2: Willow Park grass (framed around pond x in [-18, -4], z in [-1, 15])
    const grassTexPark = this.cloneTiledTexture(this.textures.grass, 16, 30);
    const grassMatPark = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: grassTexPark,
        color: 0xe6f2dc,
        roughness: 0.9,
      })
    );
    const parkGroundSegments: [number, number, number, number][] = [
      [-26.5, 0, 17, 90], // West of pond [-35, -18]
      [3, 0, 14, 90], // East of pond [-4, 10]
      [-11, -23, 14, 44], // North of pond [-18, -4], [-45, -1]
      [-11, 30, 14, 30], // South of pond [-18, -4], [15, 45]
    ];
    for (const [cx, cz, w, d] of parkGroundSegments) {
      const seg = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(w, d)), grassMatPark);
      seg.rotation.x = -Math.PI / 2;
      seg.position.set(cx, 0, cz);
      seg.receiveShadow = true;
      this.root.add(seg);
    }

    // Park dirt/cobble footpaths
    const pathMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd9c29c,
        roughness: 0.95,
      })
    );
    const westPath = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(16, 4.2)), pathMat);
    westPath.rotation.x = -Math.PI / 2;
    westPath.position.set(-27.5, 0.015, 0);
    westPath.receiveShadow = true;
    this.root.add(westPath);

    const eastPath = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(13.5, 4.4)), pathMat);
    eastPath.rotation.x = -Math.PI / 2;
    eastPath.position.set(3.25, 0.015, 0);
    eastPath.receiveShadow = true;
    this.root.add(eastPath);

    // Zone 3: Market Alley cobblestone
    const cobbleTex = this.cloneTiledTexture(this.textures.cobblestone, 16, 32);
    const cobbleMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: cobbleTex,
        roughness: 0.85,
        metalness: 0.04,
      })
    );
    const marketGround = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(40, 90)), cobbleMat);
    marketGround.rotation.x = -Math.PI / 2;
    marketGround.position.set(30, 0, 0);
    marketGround.receiveShadow = true;
    this.root.add(marketGround);

    // Zone 4: Golden Courtyard warm stone + garden lawn borders
    const courtyardCobble = this.cloneTiledTexture(this.textures.cobblestone, 10, 24);
    const courtyardMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: courtyardCobble,
        color: 0xffeed6,
        roughness: 0.8,
      })
    );
    const courtyardGround = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(25, 90)), courtyardMat);
    courtyardGround.rotation.x = -Math.PI / 2;
    courtyardGround.position.set(62.5, 0, 0);
    courtyardGround.receiveShadow = true;
    this.root.add(courtyardGround);

    // Golden Courtyard lush grass beds flanking the main walk
    const gardenPatchMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: grassTexBack,
        color: 0xeef5cc,
        roughness: 0.9,
      })
    );
    for (const zCenter of [-16, 18]) {
      const patch = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(20, 14)), gardenPatchMat);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(60, 0.015, zCenter);
      patch.receiveShadow = true;
      this.root.add(patch);
    }
  }

  private buildDuckPond(): void {
    const pond = WATER_HAZARDS[0];
    if (!pond) return;
    const width = pond.maxX - pond.minX;
    const depth = pond.maxZ - pond.minZ;
    const cx = (pond.minX + pond.maxX) * 0.5;
    const cz = (pond.minZ + pond.maxZ) * 0.5;

    // Pond basin floor & stone rim
    const basinMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b5c5e,
        roughness: 0.95,
      })
    );
    const basin = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(width, depth)), basinMat);
    basin.rotation.x = -Math.PI / 2;
    basin.position.set(cx, -0.35, cz);
    basin.receiveShadow = true;
    this.root.add(basin);

    // Pond stone bank border strips
    const bankMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9aa39a,
        roughness: 0.9,
      })
    );
    const bankWalls: [number, number, number, number][] = [
      [cx, pond.minZ - 0.25, width + 0.8, 0.5],
      [cx, pond.maxZ + 0.25, width + 0.8, 0.5],
      [pond.minX - 0.25, cz, 0.5, depth],
      [pond.maxX + 0.25, cz, 0.5, depth],
    ];
    for (const [bx, bz, bw, bd] of bankWalls) {
      const bank = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(bw, 0.42, bd)), bankMat);
      bank.position.set(bx, -0.18, bz);
      bank.receiveShadow = true;
      this.root.add(bank);
    }

    // Animated GLSL water surface
    this.pondMaterial = this.trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        uniforms: {
          uTime: { value: 0 },
          uDeepColor: { value: new THREE.Color(0x2d7f8f) },
          uShallowColor: { value: new THREE.Color(0x63c2b8) },
          uSunColor: { value: new THREE.Color(0xffe6a3) },
        },
        vertexShader: `
          uniform float uTime;
          varying vec2 vUv;
          varying float vWave;
          void main() {
            vUv = uv;
            vec3 pos = position;
            float w1 = sin(pos.x * 1.4 + uTime * 2.1) * cos(pos.y * 1.2 + uTime * 1.6);
            float w2 = sin(pos.x * 3.1 - uTime * 2.8 + pos.y * 2.4) * 0.45;
            vWave = (w1 + w2) * 0.035;
            pos.z += vWave;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uDeepColor;
          uniform vec3 uShallowColor;
          uniform vec3 uSunColor;
          varying vec2 vUv;
          varying float vWave;
          void main() {
            float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
            float shallowMix = smoothstep(0.0, 0.22, edgeDist);
            vec3 base = mix(uShallowColor, uDeepColor, shallowMix);

            float ripple = sin(vUv.x * 36.0 + uTime * 2.4 + sin(vUv.y * 24.0 - uTime * 1.7));
            float glint = smoothstep(0.84, 0.99, ripple * 0.5 + 0.5 + vWave * 7.5);
            vec3 col = base + uSunColor * glint * 0.55;
            float alpha = mix(0.76, 0.88, shallowMix);
            gl_FragColor = vec4(col, alpha);
          }
        `,
      })
    );

    const waterMesh = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(width, depth, 28, 28)),
      this.pondMaterial
    );
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(cx, pond.surfaceY, cz);
    this.root.add(waterMesh);

    // Lily pads + pink blossoms
    const lilyMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x4ca65b, roughness: 0.75 })
    );
    const lotusMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf7a8b8, roughness: 0.6 })
    );
    const lilyGeo = this.trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 14, 1, false, 0.2, Math.PI * 1.8));
    const lotusGeo = this.trackGeo(new THREE.ConeGeometry(0.14, 0.14, 6));

    const lilyPositions: [number, number, boolean][] = [
      [-15.8, 3.6, true],
      [-13.5, 5.2, false],
      [-8.5, 4.2, true],
      [-6.5, 6.8, false],
      [-15.2, 12.8, false],
      [-9.8, 13.4, true],
      [-6.2, 12.2, false],
    ];
    lilyPositions.forEach(([lx, lz, hasFlower], idx) => {
      const padGroup = new THREE.Group();
      const pad = new THREE.Mesh(lilyGeo, lilyMat);
      pad.rotation.y = idx * 1.1;
      padGroup.add(pad);
      if (hasFlower) {
        const flower = new THREE.Mesh(lotusGeo, lotusMat);
        flower.position.y = 0.08;
        flower.rotation.x = Math.PI;
        padGroup.add(flower);
      }
      padGroup.position.set(lx, pond.surfaceY + 0.02, lz);
      this.root.add(padGroup);
      this.lilyPads.push({ mesh: padGroup, baseY: pond.surfaceY + 0.02, phase: idx * 0.9 });
    });

    // Cute swimming bobbing duck
    const duck = new THREE.Group();
    const whiteMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.6 }));
    const beakMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf49d37, roughness: 0.5 }));
    const eyeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.2 }));

    const body = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.26, 12, 10)), whiteMat);
    body.scale.set(1.0, 0.78, 1.35);
    body.castShadow = true;
    duck.add(body);

    const head = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.15, 10, 10)), whiteMat);
    head.position.set(0, 0.24, 0.2);
    head.castShadow = true;
    duck.add(head);

    const beak = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.06, 0.14, 6)), beakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.22, 0.36);
    duck.add(beak);

    for (const sx of [-0.07, 0.07]) {
      const eye = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.024, 6, 6)), eyeMat);
      eye.position.set(sx, 0.27, 0.31);
      duck.add(eye);
    }

    const tail = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.1, 0.2, 6)), whiteMat);
    tail.rotation.x = -Math.PI * 0.35;
    tail.position.set(0, 0.14, -0.34);
    duck.add(tail);

    duck.position.set(-11, pond.surfaceY + 0.08, 4.5);
    this.root.add(duck);
    this.duckGroup = duck;
  }

  private buildOuterPerimeterAndDividers(): void {
    const picketMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf6efe2,
        roughness: 0.85,
      })
    );
    const woodPostMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.wood,
        color: 0xd9b894,
        roughness: 0.88,
      })
    );
    const stoneWallMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.stucco,
        color: 0xe6dac6,
        roughness: 0.88,
      })
    );
    const darkStoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb9afa0,
        roughness: 0.9,
      })
    );
    const trellisWoodMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.wood,
        color: 0x9c7248,
        roughness: 0.85,
      })
    );

    // Outer perimeter visual fencing
    for (const col of WORLD_COLLIDERS) {
      if (
        col.id === 'perim_west' ||
        col.id === 'perim_east' ||
        col.id === 'perim_north' ||
        col.id === 'perim_south'
      ) {
        const w = col.maxX - col.minX;
        const h = col.maxY - col.minY;
        const d = col.maxZ - col.minZ;
        const mat = col.id === 'perim_east' ? stoneWallMat : picketMat;
        const mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
        mesh.position.set((col.minX + col.maxX) * 0.5, (col.minY + col.maxY) * 0.5, (col.minZ + col.maxZ) * 0.5);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.root.add(mesh);
      }
    }

    // Zone 1 -> 2 Picket Fence divider at x = -35 (skipping gate_backyard!)
    const picketFenceSegments = WORLD_COLLIDERS.filter(
      (c) => c.id.startsWith('backyard_fence_')
    );
    const railGeoH = this.trackGeo(new THREE.BoxGeometry(0.14, 0.14, 1));
    const slatGeo = this.trackGeo(new THREE.BoxGeometry(0.16, 1, 0.34));
    for (const seg of picketFenceSegments) {
      const h = seg.maxY - seg.minY;
      const lenZ = seg.maxZ - seg.minZ;
      const cx = (seg.minX + seg.maxX) * 0.5;
      const cz = (seg.minZ + seg.maxZ) * 0.5;

      // Rails
      for (const railY of [0.35, h - 0.25]) {
        const rail = new THREE.Mesh(railGeoH, woodPostMat);
        rail.scale.set(1, 1, lenZ);
        rail.position.set(cx, railY, cz);
        rail.castShadow = true;
        this.root.add(rail);
      }
      // Pickets
      const step = 0.65;
      for (let z = seg.minZ + 0.3; z <= seg.maxZ - 0.3; z += step) {
        const slat = new THREE.Mesh(slatGeo, picketMat);
        slat.scale.set(1, h, 1);
        slat.position.set(cx, h * 0.5, z);
        slat.castShadow = true;
        slat.receiveShadow = true;
        this.root.add(slat);
      }
    }

    // Zone 2 -> 3 Stone Wall & Open Arches at x = 10
    for (const col of WORLD_COLLIDERS) {
      if (col.id.startsWith('park_exit_')) {
        const w = col.maxX - col.minX;
        const h = col.maxY - col.minY;
        const d = col.maxZ - col.minZ;
        const mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), stoneWallMat);
        mesh.position.set((col.minX + col.maxX) * 0.5, (col.minY + col.maxY) * 0.5, (col.minZ + col.maxZ) * 0.5);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.root.add(mesh);
      }
    }
    // Arch pillars flanking park arches
    for (const zPos of [-21, -15, -4, 4]) {
      const pillar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.1, 3.6, 0.7)), darkStoneMat);
      pillar.position.set(10, 1.8, zPos);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      this.root.add(pillar);
    }

    // Zone 3 -> 4 Stone Wall & Open Arch at x = 50
    for (const col of WORLD_COLLIDERS) {
      if (col.id.startsWith('market_exit_')) {
        const w = col.maxX - col.minX;
        const h = col.maxY - col.minY;
        const d = col.maxZ - col.minZ;
        const mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), stoneWallMat);
        mesh.position.set((col.minX + col.maxX) * 0.5, (col.minY + col.maxY) * 0.5, (col.minZ + col.maxZ) * 0.5);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.root.add(mesh);
      }
    }
    for (const zPos of [-4.5, 4.5]) {
      const pillar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.2, 3.8, 0.8)), darkStoneMat);
      pillar.position.set(50, 1.9, zPos);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      this.root.add(pillar);
    }

    // Zone 4 Trellis divider at x = 62 (skipping gate_vine_trellis!)
    for (const col of WORLD_COLLIDERS) {
      if (col.id.startsWith('courtyard_trellis_')) {
        const w = col.maxX - col.minX;
        const h = col.maxY - col.minY;
        const d = col.maxZ - col.minZ;
        const mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), trellisWoodMat);
        mesh.position.set((col.minX + col.maxX) * 0.5, (col.minY + col.maxY) * 0.5, (col.minZ + col.maxZ) * 0.5);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.root.add(mesh);
      } else if (col.id === 'courtyard_planter_low_wall') {
        const w = col.maxX - col.minX;
        const h = col.maxY - col.minY;
        const d = col.maxZ - col.minZ;
        const mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w + 0.2, h, d)), stoneWallMat);
        mesh.position.set((col.minX + col.maxX) * 0.5, (col.minY + col.maxY) * 0.5, (col.minZ + col.maxZ) * 0.5);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.root.add(mesh);
      }
    }
  }

  private buildZone1Backyard(): void {
    const woodMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.wood, color: 0xd4a472, roughness: 0.85 })
    );
    const cottageMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.stucco, color: 0xf7e7cf, roughness: 0.85 })
    );
    const roofMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xb85c44, roughness: 0.82 })
    );

    // Cottage & Porch Deck
    for (const id of ['backyard_porch_deck', 'backyard_porch_step', 'backyard_cottage_wall', 'backyard_crate_1', 'backyard_crate_2']) {
      const col = WORLD_COLLIDERS.find((c) => c.id === id);
      if (!col) continue;
      const w = col.maxX - col.minX;
      const h = col.maxY - col.minY;
      const d = col.maxZ - col.minZ;
      const mat = id === 'backyard_cottage_wall' ? cottageMat : woodMat;
      const mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
      mesh.position.set((col.minX + col.maxX) * 0.5, (col.minY + col.maxY) * 0.5, (col.minZ + col.maxZ) * 0.5);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.root.add(mesh);
    }

    // Cottage pitched roof
    const roof = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(8.2, 2.8, 4)), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(-72.5, 5.2, 0);
    roof.castShadow = true;
    this.root.add(roof);

    // Flowerbeds in Backyard
    const bedFrameMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x8f6241, roughness: 0.9 }));
    const soilMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.95 }));
    const flowerColors = [0xff7b9c, 0xffd166, 0xa8dadc, 0xf4a261];
    const flowerMats = flowerColors.map((c) =>
      this.trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.65 }))
    );

    for (const [fx, fz] of [
      [-58, -10],
      [-46, 11],
      [-41, -7],
    ]) {
      const bed = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(5.2, 0.26, 2.2)), bedFrameMat);
      bed.position.set(fx, 0.13, fz);
      bed.receiveShadow = true;
      this.root.add(bed);

      const soil = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(4.8, 0.28, 1.8)), soilMat);
      soil.position.set(fx, 0.14, fz);
      this.root.add(soil);

      for (let i = 0; i < 6; i++) {
        const bloom = new THREE.Mesh(
          this.trackGeo(new THREE.SphereGeometry(0.18, 7, 7)),
          flowerMats[i % flowerMats.length]
        );
        bloom.position.set(fx - 1.9 + i * 0.75, 0.36, fz + ((i % 2) - 0.5) * 0.6);
        this.root.add(bloom);
      }
    }

    // Fluttering Laundry Line in Backyard
    const poleMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x7c5838, roughness: 0.88 }));
    const ropeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xd8cbb8, roughness: 0.9 }));
    const p1 = new THREE.Vector3(-60, 0, -14);
    const p2 = new THREE.Vector3(-48, 0, -14);
    for (const p of [p1, p2]) {
      const pole = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.1, 0.12, 3.3, 8)), poleMat);
      pole.position.set(p.x, 1.65, p.z);
      pole.castShadow = true;
      this.root.add(pole);
    }
    const rope = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 12.0, 6)), ropeMat);
    rope.rotation.z = Math.PI / 2;
    rope.position.set(-54, 3.05, -14);
    this.root.add(rope);

    const clothColors = [0xffb5a7, 0xfcd5ce, 0xa2d2ff, 0xfff1a8, 0xcdeac0];
    const clothGeo = this.trackGeo(new THREE.PlaneGeometry(0.85, 1.05, 1, 2));
    clothGeo.translate(0, -0.52, 0);
    for (let i = 0; i < 5; i++) {
      const cMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: clothColors[i],
          side: THREE.DoubleSide,
          roughness: 0.85,
        })
      );
      const cloth = new THREE.Mesh(clothGeo, cMat);
      cloth.position.set(-58.5 + i * 2.25, 3.05, -14);
      cloth.castShadow = true;
      this.root.add(cloth);
      this.flutterItems.push({
        mesh: cloth,
        phase: i * 1.15,
        baseRotX: 0,
        baseRotZ: 0,
        amplitude: 0.22,
      });
    }
  }

  private buildZone2Park(): void {
    const woodMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.wood, color: 0xc49566, roughness: 0.85 })
    );
    const darkWoodMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x6c4c34, roughness: 0.9 })
    );
    const stoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.cobblestone, color: 0xb8b2a6, roughness: 0.88 })
    );
    const gazeboRoofMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x7a9a7e, roughness: 0.8 })
    );

    // Bridge ramps, deck, and stepping stones
    for (const col of WORLD_COLLIDERS) {
      if (col.id.startsWith('park_bridge_') || col.id.startsWith('park_stone_')) {
        const w = col.maxX - col.minX;
        const h = col.maxY - col.minY;
        const d = col.maxZ - col.minZ;
        const isStone = col.id.startsWith('park_stone_');
        if (isStone) {
          const stone = new THREE.Mesh(
            this.trackGeo(new THREE.CylinderGeometry(w * 0.48, w * 0.52, h, 10)),
            stoneMat
          );
          stone.position.set((col.minX + col.maxX) * 0.5, (col.minY + col.maxY) * 0.5, (col.minZ + col.maxZ) * 0.5);
          stone.castShadow = true;
          stone.receiveShadow = true;
          this.root.add(stone);
        } else {
          const mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), woodMat);
          mesh.position.set((col.minX + col.maxX) * 0.5, (col.minY + col.maxY) * 0.5, (col.minZ + col.maxZ) * 0.5);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          this.root.add(mesh);
        }
      }
    }

    // Bridge decorative railings along outer edges (z = -2.55 and z = +2.55)
    for (const rz of [-2.52, 2.52]) {
      const topRail = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(14.2, 0.1, 0.1)), darkWoodMat);
      topRail.position.set(-11, 1.15, rz);
      topRail.castShadow = true;
      this.root.add(topRail);
      for (let px = -17.5; px <= -4.5; px += 2.6) {
        const post = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.12, 0.72, 0.12)), darkWoodMat);
        post.position.set(px, 0.85, rz);
        post.castShadow = true;
        this.root.add(post);
      }
    }

    // Park benches (matching minY = 0.48 seat underside so Mochi crouches underneath!)
    for (const col of WORLD_COLLIDERS) {
      if (col.tag === 'bench') {
        const w = col.maxX - col.minX;
        const d = col.maxZ - col.minZ;
        const cx = (col.minX + col.maxX) * 0.5;
        const cz = (col.minZ + col.maxZ) * 0.5;

        const seat = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, 0.14, d)), woodMat);
        seat.position.set(cx, col.minY + 0.07, cz);
        seat.castShadow = true;
        seat.receiveShadow = true;
        this.root.add(seat);

        const backrest = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, 0.36, 0.12)), woodMat);
        backrest.position.set(cx, col.minY + 0.32, col.minZ + 0.08);
        backrest.castShadow = true;
        this.root.add(backrest);

        // Thin end legs positioned at outer X ends
        for (const lx of [col.minX + 0.14, col.maxX - 0.14]) {
          for (const lz of [col.minZ + 0.12, col.maxZ - 0.12]) {
            const leg = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.1, col.minY, 0.1)), darkWoodMat);
            leg.position.set(lx, col.minY * 0.5, lz);
            leg.castShadow = true;
            this.root.add(leg);
          }
        }
      }
    }

    // Stone Gazebo at (-12, 0, 19)
    for (const col of WORLD_COLLIDERS) {
      if (col.id.startsWith('park_gazebo_')) {
        const w = col.maxX - col.minX;
        const h = col.maxY - col.minY;
        const d = col.maxZ - col.minZ;
        const mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), stoneMat);
        mesh.position.set((col.minX + col.maxX) * 0.5, (col.minY + col.maxY) * 0.5, (col.minZ + col.maxZ) * 0.5);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.root.add(mesh);
      }
    }
    const gazeboRoof = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(4.9, 2.2, 6)), gazeboRoofMat);
    gazeboRoof.position.set(-12, 4.1, 19);
    gazeboRoof.castShadow = true;
    this.root.add(gazeboRoof);
  }

  private buildZone3Market(): void {
    const stuccoWarm = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.stucco, color: 0xf4dec0, roughness: 0.85 })
    );
    const stuccoTerracotta = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.stucco, color: 0xe7b698, roughness: 0.85 })
    );
    const woodMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.wood, color: 0xc28f5c, roughness: 0.85 })
    );
    const darkMetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3f3d3b, roughness: 0.65, metalness: 0.35 })
    );
    const stoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.cobblestone, color: 0xd4c8b4, roughness: 0.88 })
    );

    // Bakery building & shortcut wall
    for (const col of WORLD_COLLIDERS) {
      if (col.id.startsWith('market_bakery_')) {
        const w = col.maxX - col.minX;
        const h = col.maxY - col.minY;
        const d = col.maxZ - col.minZ;
        const mat = col.id === 'market_bakery_building' ? stuccoWarm : stuccoTerracotta;
        const mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
        mesh.position.set((col.minX + col.maxX) * 0.5, (col.minY + col.maxY) * 0.5, (col.minZ + col.maxZ) * 0.5);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.root.add(mesh);
      }
    }
    // Bakery sign board & shopfront roof trim
    const bakeryRoof = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(18.6, 0.4, 7.8)), stuccoTerracotta);
    bakeryRoof.position.set(29, 4.3, -10.85);
    bakeryRoof.castShadow = true;
    this.root.add(bakeryRoof);

    // Decorative market shop facades along south border (z > 8.2, behind awnings)
    const facadePositions: [number, number, number, number][] = [
      [28, 7.6, 5.2, 0xf2d3b1],
      [35, 7.6, 5.2, 0xe8c5b0],
      [42, 7.6, 5.2, 0xf5deb8],
    ];
    for (const [fx, fz, fw, color] of facadePositions) {
      const facadeMat = this.trackMat(
        new THREE.MeshStandardMaterial({ map: this.textures.stucco, color, roughness: 0.85 })
      );
      const wall = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(fw, 4.2, 0.5)), facadeMat);
      wall.position.set(fx, 2.1, fz + 0.5);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.root.add(wall);
    }

    // Parkour crates & Courtyard Arch Ledge
    for (const col of WORLD_COLLIDERS) {
      if (col.id.startsWith('market_crate_') || col.id === 'market_courtyard_arch_ledge') {
        const w = col.maxX - col.minX;
        const h = col.maxY - col.minY;
        const d = col.maxZ - col.minZ;
        const mat = col.id === 'market_courtyard_arch_ledge' ? stoneMat : woodMat;
        const mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
        mesh.position.set((col.minX + col.maxX) * 0.5, (col.minY + col.maxY) * 0.5, (col.minZ + col.maxZ) * 0.5);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.root.add(mesh);
      }
    }

    // 3 Striped Awnings (x = 28, 35, 42; z = 6; widthX = 4.4, depthZ = 2.6, maxY = 2.45)
    const redAwningMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.awningRedCream, roughness: 0.78 })
    );
    const tealAwningMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.awningTealCream, roughness: 0.78 })
    );
    const awningIds = ['market_awning_1', 'market_awning_2', 'market_awning_3'];
    awningIds.forEach((id, idx) => {
      const col = WORLD_COLLIDERS.find((c) => c.id === id);
      if (!col) return;
      const w = col.maxX - col.minX;
      const h = col.maxY - col.minY;
      const d = col.maxZ - col.minZ;
      const cx = (col.minX + col.maxX) * 0.5;
      const cy = (col.minY + col.maxY) * 0.5;
      const cz = (col.minZ + col.maxZ) * 0.5;
      const mat = idx % 2 === 0 ? redAwningMat : tealAwningMat;

      const canopy = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
      canopy.position.set(cx, cy, cz);
      canopy.castShadow = true;
      canopy.receiveShadow = true;
      this.root.add(canopy);

      // Support poles on the back edge (z = 7.2) so front stays open
      for (const px of [col.minX + 0.15, col.maxX - 0.15]) {
        const pole = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.06, 0.06, col.minY, 8)), darkMetalMat);
        pole.position.set(px, col.minY * 0.5, col.maxZ - 0.15);
        pole.castShadow = true;
        this.root.add(pole);
      }
    });

    // Café tables (minY = 0.48 underside clearance with central slender pedestal!)
    for (const col of WORLD_COLLIDERS) {
      if (col.tag === 'table') {
        const w = col.maxX - col.minX;
        const d = col.maxZ - col.minZ;
        const cx = (col.minX + col.maxX) * 0.5;
        const cz = (col.minZ + col.maxZ) * 0.5;

        const radius = Math.min(w, d) * 0.48;
        const top = new THREE.Mesh(
          this.trackGeo(new THREE.CylinderGeometry(radius, radius, 0.12, 16)),
          woodMat
        );
        top.position.set(cx, col.minY + 0.06, cz);
        top.castShadow = true;
        top.receiveShadow = true;
        this.root.add(top);

        // Slender corner legs so center underneath is roomy for crouching Mochi
        for (const lx of [col.minX + 0.18, col.maxX - 0.18]) {
          for (const lz of [col.minZ + 0.18, col.maxZ - 0.18]) {
            const leg = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.05, 0.05, col.minY, 8)), darkMetalMat);
            leg.position.set(lx, col.minY * 0.5, lz);
            leg.castShadow = true;
            this.root.add(leg);
          }
        }
        // Decorative teacup on top
        const cupMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xfff8ef, roughness: 0.4 }));
        const cup = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.11, 0.08, 0.14, 10)), cupMat);
        cup.position.set(cx + 0.25, col.minY + 0.19, cz - 0.1);
        this.root.add(cup);
      }
    }

    // Fluttering Market Bunting across the cobblestone alley
    const buntingColors = [0xff6b6b, 0xffd93d, 0x6bcb77, 0x4d96ff, 0xff9f1c];
    const flagGeo = this.trackGeo(new THREE.ConeGeometry(0.24, 0.46, 3));
    flagGeo.rotateX(Math.PI);
    flagGeo.translate(0, -0.23, 0);

    for (const bx of [18, 28, 38, 46]) {
      const wire = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 13, 6)), darkMetalMat);
      wire.rotation.x = Math.PI / 2;
      wire.position.set(bx, 3.85, 0);
      this.root.add(wire);

      for (let i = 0; i < 8; i++) {
        const fMat = this.trackMat(
          new THREE.MeshStandardMaterial({
            color: buntingColors[(i + bx) % buntingColors.length],
            roughness: 0.75,
          })
        );
        const flag = new THREE.Mesh(flagGeo, fMat);
        flag.position.set(bx, 3.84, -5.2 + i * 1.48);
        this.root.add(flag);
        this.flutterItems.push({
          mesh: flag,
          phase: bx * 0.3 + i * 0.7,
          baseRotX: 0,
          baseRotZ: 0,
          amplitude: 0.28,
        });
      }
    }
  }

  private buildZone4Courtyard(): void {
    const stoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.cobblestone, color: 0xf2dfc2, roughness: 0.82 })
    );
    const woodMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.wood, color: 0xc9965b, roughness: 0.85 })
    );
    const leafMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x67a353, roughness: 0.85 })
    );

    for (const col of WORLD_COLLIDERS) {
      if (
        col.id.startsWith('courtyard_crate_') ||
        col.id.startsWith('courtyard_west_planter_') ||
        col.id.startsWith('courtyard_porch_')
      ) {
        const w = col.maxX - col.minX;
        const h = col.maxY - col.minY;
        const d = col.maxZ - col.minZ;
        const mat = col.surface === 'wood' ? woodMat : stoneMat;
        const mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
        mesh.position.set((col.minX + col.maxX) * 0.5, (col.minY + col.maxY) * 0.5, (col.minZ + col.maxZ) * 0.5);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.root.add(mesh);

        if (col.id.startsWith('courtyard_west_planter_')) {
          const hedge = new THREE.Mesh(
            this.trackGeo(new THREE.BoxGeometry(w * 0.82, 0.35, d * 0.82)),
            leafMat
          );
          hedge.position.set((col.minX + col.maxX) * 0.5, col.maxY + 0.16, (col.minZ + col.maxZ) * 0.5);
          hedge.castShadow = true;
          this.root.add(hedge);
        }
      }
    }

    // Sanctuary pergola posts framing Mommy's porch
    const pergolaWood = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.wood, color: 0x9b6b43, roughness: 0.85 })
    );
    for (const pz of [-6.5, 6.5]) {
      const post = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.45, 3.6, 0.45)), pergolaWood);
      post.position.set(66.4, 2.25, pz);
      post.castShadow = true;
      this.root.add(post);
    }
    const beam = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.5, 0.4, 14.5)), pergolaWood);
    beam.position.set(66.4, 4.1, 0);
    beam.castShadow = true;
    this.root.add(beam);
  }

  private buildTrees(): void {
    const trunkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.wood, color: 0x735238, roughness: 0.92 })
    );
    const backyardLeafMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x6cb057, roughness: 0.82 })
    );
    const willowLeafMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x78b86a, roughness: 0.82 })
    );
    const courtyardLeafMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x9ec458, roughness: 0.8 })
    );

    const trunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.28, 0.44, 3.0, 8));
    const crownGeo = this.trackGeo(new THREE.DodecahedronGeometry(1.7, 1));
    const subCrownGeo = this.trackGeo(new THREE.DodecahedronGeometry(1.15, 1));

    const treeDefs: [number, number, number, THREE.Material][] = [
      // Backyard
      [-68, -16, 1.15, backyardLeafMat],
      [-55, 18, 1.25, backyardLeafMat],
      [-43, -20, 1.05, backyardLeafMat],
      [-42, 22, 1.2, backyardLeafMat],
      // Willow Park
      [-28, 16, 1.35, willowLeafMat],
      [-21, -24, 1.25, willowLeafMat],
      [-7, -23, 1.3, willowLeafMat],
      [4, 17, 1.3, willowLeafMat],
      [2, -23, 1.15, willowLeafMat],
      // Golden Courtyard
      [53, -18, 1.15, courtyardLeafMat],
      [54, 19, 1.2, courtyardLeafMat],
      [67, -15, 1.25, courtyardLeafMat],
      [68, 17, 1.2, courtyardLeafMat],
    ];

    treeDefs.forEach(([tx, tz, scale, leafMat], i) => {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 1.5;
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      tree.add(trunk);

      const canopy = new THREE.Group();
      canopy.position.y = 3.1;

      const mainCrown = new THREE.Mesh(crownGeo, leafMat);
      mainCrown.castShadow = true;
      canopy.add(mainCrown);

      const leftCrown = new THREE.Mesh(subCrownGeo, leafMat);
      leftCrown.position.set(-1.1, -0.35, 0.6);
      leftCrown.castShadow = true;
      canopy.add(leftCrown);

      const rightCrown = new THREE.Mesh(subCrownGeo, leafMat);
      rightCrown.position.set(1.05, -0.25, -0.5);
      rightCrown.castShadow = true;
      canopy.add(rightCrown);

      tree.add(canopy);
      tree.position.set(tx, 0, tz);
      tree.scale.setScalar(scale);
      this.root.add(tree);

      this.trees.push({
        canopy,
        phase: i * 0.85,
        speed: 1.1 + (i % 3) * 0.2,
        amplitude: 0.045,
      });
    });
  }

  private buildBushes(): void {
    const bushDark = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x4b8a42, roughness: 0.88 }));
    const bushLight = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x67aa52, roughness: 0.85 }));
    const puffGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.75, 1));

    for (const spot of HIDING_SPOTS) {
      if (spot.kind !== 'bush') continue;
      const group = new THREE.Group();
      const offsets: [number, number, number, number, boolean][] = [
        [0, 0.62, 0, 1.05, false],
        [-0.55, 0.45, 0.35, 0.82, true],
        [0.55, 0.48, -0.3, 0.85, false],
        [0.15, 0.45, 0.55, 0.78, true],
      ];
      for (const [ox, oy, oz, sc, light] of offsets) {
        const puff = new THREE.Mesh(puffGeo, light ? bushLight : bushDark);
        puff.position.set(ox, oy, oz);
        puff.scale.setScalar(sc);
        puff.castShadow = true;
        puff.receiveShadow = true;
        group.add(puff);
      }
      group.position.set(spot.center.x, 0, spot.center.z);
      this.root.add(group);

      this.bushes.set(spot.id, {
        group,
        center: { ...spot.center },
        rustleTimer: 0,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private buildGrassAndWildflowers(): void {
    // Wind-swaying grass tufts via InstancedMesh + GPU vertex displacement
    const bladeGeo = this.trackGeo(new THREE.ConeGeometry(0.08, 0.46, 3));
    bladeGeo.translate(0, 0.23, 0);

    const grassMat = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x76b852,
      })
    );
    grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.grassUniformTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float hFactor = clamp(position.y / 0.46, 0.0, 1.0);
           vec4 worldBase = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           float sway = sin(uTime * 2.1 + worldBase.x * 0.35 + worldBase.z * 0.25) * 0.14 * hFactor;
           transformed.x += sway;
           transformed.z += sway * 0.4;`
        );
    };

    const grassPositions: [number, number, number][] = [];
    // Seeded pseudo-random for deterministic placement
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const isInsidePond = (x: number, z: number) =>
      x >= -19.2 && x <= -2.8 && z >= -2.2 && z <= 16.2;

    // 1100 grass tufts across Backyard, Park, and Courtyard garden pockets
    for (let i = 0; i < 1100; i++) {
      let x = -72 + rand() * 142;
      const z = -34 + rand() * 68;
      // Keep cobblestone Market Alley lane & bakery clear of grass tufts
      if (x >= 10 && x <= 50) continue;
      // Keep Courtyard center stone path & porch clear
      if (x >= 50 && Math.abs(z) < 11.5) continue;
      if (isInsidePond(x, z)) continue;
      // Keep Backyard porch clear
      if (x <= -68 && Math.abs(z) < 6.5) continue;
      grassPositions.push([x, 0, z]);
    }

    const grassInst = new THREE.InstancedMesh(bladeGeo, grassMat, grassPositions.length);
    grassInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    grassPositions.forEach(([gx, gy, gz], idx) => {
      dummy.position.set(gx, gy, gz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      const s = 0.75 + rand() * 0.75;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      grassInst.setMatrixAt(idx, dummy.matrix);

      tint.setHSL(0.26 + (rand() - 0.5) * 0.04, 0.48, 0.44 + rand() * 0.12);
      grassInst.setColorAt(idx, tint);
    });
    grassInst.instanceMatrix.needsUpdate = true;
    if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
    this.root.add(grassInst);

    // Wildflowers InstancedMesh (~320 blossoms)
    const flowerGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.11, 0));
    flowerGeo.translate(0, 0.34, 0);
    const flowerMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0xffffff })
    );
    flowerMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.flowerUniformTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec4 worldBase = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           float sway = sin(uTime * 2.0 + worldBase.x * 0.4 + worldBase.z * 0.3) * 0.11;
           transformed.x += sway;`
        );
    };

    const flowerPositions: [number, number][] = [];
    for (let i = 0; i < 320; i++) {
      const x = -71 + rand() * 140;
      const z = -28 + rand() * 56;
      if (x >= 10 && x <= 50) continue;
      if (x >= 50 && Math.abs(z) < 11.5) continue;
      if (isInsidePond(x, z)) continue;
      if (x <= -68 && Math.abs(z) < 6.5) continue;
      flowerPositions.push([x, z]);
    }

    const palette = [0xffe066, 0xff8fab, 0xa8dadc, 0xffffff, 0xffb703];
    const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerPositions.length);
    flowerPositions.forEach(([fx, fz], idx) => {
      dummy.position.set(fx, 0, fz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.8 + rand() * 0.55);
      dummy.updateMatrix();
      flowerInst.setMatrixAt(idx, dummy.matrix);
      tint.setHex(palette[idx % palette.length]);
      flowerInst.setColorAt(idx, tint);
    });
    flowerInst.instanceMatrix.needsUpdate = true;
    if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
    this.root.add(flowerInst);
  }

  private buildLanterns(): void {
    const postMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3a3734, roughness: 0.7, metalness: 0.35 })
    );
    const postGeo = this.trackGeo(new THREE.CylinderGeometry(0.08, 0.12, 3.2, 8));
    const capGeo = this.trackGeo(new THREE.ConeGeometry(0.32, 0.25, 6));
    const glassGeo = this.trackGeo(new THREE.BoxGeometry(0.28, 0.36, 0.28));

    const lanternSpots: [number, number, boolean][] = [
      // Backyard porch lantern
      [-68.6, -3.5, false],
      // Park path lanterns
      [-32, -3.2, false],
      [-19, -3.2, false],
      [6, -3.2, false],
      // Market Alley warm lanterns (with subtle point lights!)
      [16, -6.2, true],
      [28, -6.2, false],
      [40, -6.2, true],
      [48, 3.6, false],
      // Golden Courtyard sanctuary lanterns
      [53.5, 4.5, true],
      [64.5, -5.2, false],
      [64.5, 5.2, true],
    ];

    lanternSpots.forEach(([lx, lz, addLight]) => {
      const group = new THREE.Group();
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.y = 1.6;
      post.castShadow = true;
      group.add(post);

      const glassMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffdf9e,
          emissive: new THREE.Color(0xffa938),
          emissiveIntensity: 0.9,
          roughness: 0.25,
        })
      );
      this.lanternMaterials.push(glassMat);

      const glass = new THREE.Mesh(glassGeo, glassMat);
      glass.position.y = 3.28;
      group.add(glass);

      const cap = new THREE.Mesh(capGeo, postMat);
      cap.position.y = 3.55;
      group.add(cap);

      group.position.set(lx, 0, lz);
      this.root.add(group);

      if (addLight) {
        const pt = new THREE.PointLight(0xffb85c, 2.4, 15, 1.6);
        pt.position.set(lx, 3.25, lz);
        this.root.add(pt);
        this.lanternLights.push({ light: pt, baseIntensity: 2.4 });
      }
    });
  }

  public triggerBushRustle(spotId: string): void {
    const bush = this.bushes.get(spotId);
    if (bush) {
      bush.rustleTimer = 0.65;
    }
  }

  public update(dt: number, elapsed: number, kittenPos: Vec3, lanternGlowMultiplier: number): void {
    this.grassUniformTime.value = elapsed;
    this.flowerUniformTime.value = elapsed;

    // Pond shader & floating lily pads
    if (this.pondMaterial) {
      this.pondMaterial.uniforms.uTime.value = elapsed;
    }
    for (const pad of this.lilyPads) {
      pad.mesh.position.y = pad.baseY + Math.sin(elapsed * 1.8 + pad.phase) * 0.018;
      pad.mesh.rotation.z = Math.sin(elapsed * 1.3 + pad.phase) * 0.03;
    }

    // Swimming duck oval orbit inside pond [-14.5..-7.5, 1.5..6.5]
    if (this.duckGroup) {
      const angle = elapsed * 0.38;
      const dx = -11.0 + Math.cos(angle) * 3.4;
      const dz = 4.2 + Math.sin(angle) * 2.1;
      const nextAngle = angle + 0.02;
      const nx = -11.0 + Math.cos(nextAngle) * 3.4;
      const nz = 4.2 + Math.sin(nextAngle) * 2.1;
      this.duckGroup.position.set(
        dx,
        -0.08 + Math.sin(elapsed * 3.2) * 0.025,
        dz
      );
      this.duckGroup.rotation.y = Math.atan2(nx - dx, nz - dz);
      this.duckGroup.rotation.z = Math.sin(elapsed * 2.5) * 0.05;
    }

    // Swaying trees
    for (const tree of this.trees) {
      tree.canopy.rotation.z = Math.sin(elapsed * tree.speed + tree.phase) * tree.amplitude;
      tree.canopy.rotation.x = Math.cos(elapsed * tree.speed * 0.75 + tree.phase) * tree.amplitude * 0.6;
    }

    // Fluttering laundry & market bunting
    for (const item of this.flutterItems) {
      item.mesh.rotation.x = item.baseRotX + Math.sin(elapsed * 3.4 + item.phase) * item.amplitude;
      item.mesh.rotation.z = item.baseRotZ + Math.cos(elapsed * 2.6 + item.phase) * item.amplitude * 0.45;
    }

    // Rustling bushes
    for (const bush of this.bushes.values()) {
      if (bush.rustleTimer > 0) {
        bush.rustleTimer = Math.max(0, bush.rustleTimer - dt);
        const strength = (bush.rustleTimer / 0.65) * 0.16;
        bush.group.rotation.z = Math.sin(elapsed * 28 + bush.phase) * strength;
        bush.group.rotation.x = Math.cos(elapsed * 24 + bush.phase) * strength * 0.7;
        const bounce = 1 + Math.sin(elapsed * 22) * strength * 0.4;
        bush.group.scale.set(bounce, 1 / Math.sqrt(bounce), bounce);
      } else {
        // Gentle proximity rustle if Mochi is right inside
        const dx = kittenPos.x - bush.center.x;
        const dz = kittenPos.z - bush.center.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < 1.8) {
          bush.group.rotation.z = Math.sin(elapsed * 9 + bush.phase) * 0.04;
        } else {
          bush.group.rotation.z *= 0.85;
          bush.group.rotation.x *= 0.85;
        }
        bush.group.scale.set(1, 1, 1);
      }
    }

    // Lantern glow scaling with zone atmosphere
    const glow = Math.max(0.15, lanternGlowMultiplier);
    for (const mat of this.lanternMaterials) {
      mat.emissiveIntensity = 0.85 * glow;
    }
    for (const { light, baseIntensity } of this.lanternLights) {
      light.intensity = baseIntensity * glow;
    }
  }

  public dispose(): void {
    this.scene.remove(this.root);
    for (const geo of this.disposableGeometries) {
      geo.dispose();
    }
    for (const mat of this.disposableMaterials) {
      mat.dispose();
    }
    this.disposableGeometries.length = 0;
    this.disposableMaterials.length = 0;
  }
}
