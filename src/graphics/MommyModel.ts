import * as THREE from 'three';
import { Vec3 } from '../types/game';
import { ProceduralTextures } from './ProceduralTextures';

export class MommyModel {
  public readonly group = new THREE.Group();

  private readonly bodyGroup = new THREE.Group();
  private readonly chestGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly earLeft = new THREE.Group();
  private readonly earRight = new THREE.Group();
  private readonly eyelidLeft: THREE.Mesh;
  private readonly eyelidRight: THREE.Mesh;
  private readonly tailSegs: THREE.Group[] = [];
  private readonly cushionGlowMat: THREE.MeshBasicMaterial;

  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly fallbackTextures: THREE.Texture[] = [];

  private blinkTimer = 3.1;
  private blinkProgress = 0;
  private meowAlertTimer = 0;
  private headYawCurrent = 0;
  private readonly localWorldPos = new THREE.Vector3();

  constructor(textures?: ProceduralTextures) {
    const calicoMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures?.calicoFur ?? null,
        roughness: 0.78,
        metalness: 0.02,
      })
    );
    if (!textures?.calicoFur) {
      calicoMat.color.setHex(0xfff1dc);
    }

    const creamMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff5e4,
        roughness: 0.74,
        metalness: 0.02,
      })
    );
    const gingerMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe3843c,
        roughness: 0.76,
        metalness: 0.02,
      })
    );
    const espressoMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x5c3c28,
        roughness: 0.78,
        metalness: 0.02,
      })
    );
    const pinkMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf4a2b2,
        roughness: 0.65,
      })
    );
    const ribbonMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd94c5a,
        roughness: 0.55,
      })
    );
    const eyeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2a4f38, // warm emerald-hazel eyes
        roughness: 0.08,
        metalness: 0.1,
      })
    );
    const catchlightMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
      })
    );
    const cushionMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe6ad42,
        roughness: 0.72,
        metalness: 0.04,
      })
    );
    const pipingMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff0c4,
        roughness: 0.6,
      })
    );

    // Cozy golden velvet cushion
    const cushionGeo = this.trackGeo(new THREE.CylinderGeometry(0.68, 0.74, 0.16, 24));
    const cushionMesh = new THREE.Mesh(cushionGeo, cushionMat);
    cushionMesh.position.y = 0.08;
    cushionMesh.scale.set(1.06, 1.0, 0.96);
    cushionMesh.castShadow = true;
    cushionMesh.receiveShadow = true;
    this.group.add(cushionMesh);

    const cushionTopGeo = this.trackGeo(new THREE.SphereGeometry(0.66, 24, 12));
    cushionTopGeo.scale(1.04, 0.14, 0.94);
    const cushionTop = new THREE.Mesh(cushionTopGeo, cushionMat);
    cushionTop.position.y = 0.145;
    cushionTop.receiveShadow = true;
    this.group.add(cushionTop);

    const pipingGeo = this.trackGeo(new THREE.TorusGeometry(0.69, 0.022, 8, 28));
    pipingGeo.rotateX(Math.PI * 0.5);
    const piping = new THREE.Mesh(pipingGeo, pipingMat);
    piping.position.y = 0.145;
    piping.scale.set(1.05, 1.0, 0.95);
    this.group.add(piping);

    // Subtle warm golden glow ring beneath cushion
    const glowTex = textures?.softCircle ?? this.createFallbackGlowTexture();
    const glowGeo = this.trackGeo(new THREE.PlaneGeometry(1.9, 1.8));
    glowGeo.rotateX(-Math.PI * 0.5);
    this.cushionGlowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: glowTex,
        color: 0xffd578,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const glowPlane = new THREE.Mesh(glowGeo, this.cushionGlowMat);
    glowPlane.position.y = 0.015;
    this.group.add(glowPlane);

    // Mommy Cat Seated Gracefully on Cushion
    this.bodyGroup.position.set(0, 0.17, 0);
    this.group.add(this.bodyGroup);

    // Lower seated haunches
    const haunchGeo = this.trackGeo(new THREE.SphereGeometry(0.24, 20, 16));
    haunchGeo.scale(1.05, 0.92, 1.25);
    const haunch = new THREE.Mesh(haunchGeo, calicoMat);
    haunch.position.set(0, 0.18, -0.08);
    haunch.castShadow = true;
    haunch.receiveShadow = true;
    this.bodyGroup.add(haunch);

    // Graceful upright chest & torso
    this.chestGroup.position.set(0, 0.28, 0.12);
    this.bodyGroup.add(this.chestGroup);

    const torsoGeo = this.trackGeo(new THREE.CapsuleGeometry(0.165, 0.24, 10, 18));
    const torso = new THREE.Mesh(torsoGeo, calicoMat);
    torso.rotation.x = 0.18;
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.chestGroup.add(torso);

    const chestBibGeo = this.trackGeo(new THREE.SphereGeometry(0.14, 16, 14));
    chestBibGeo.scale(0.95, 1.25, 0.72);
    const chestBib = new THREE.Mesh(chestBibGeo, creamMat);
    chestBib.position.set(0, 0.02, 0.095);
    this.chestGroup.add(chestBib);

    // Ginger shoulder mantle patch
    const mantleGeo = this.trackGeo(new THREE.SphereGeometry(0.145, 14, 12));
    mantleGeo.scale(1.05, 0.85, 0.85);
    const mantle = new THREE.Mesh(mantleGeo, gingerMat);
    mantle.position.set(-0.04, 0.08, -0.06);
    this.chestGroup.add(mantle);

    // Neat rose ribbon collar
    const ribbonGeo = this.trackGeo(new THREE.TorusGeometry(0.135, 0.02, 8, 24));
    const ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
    ribbon.position.set(0, 0.18, 0.045);
    ribbon.rotation.x = Math.PI * 0.45;
    this.chestGroup.add(ribbon);

    // Front tucked paws
    const frontLegGeo = this.trackGeo(new THREE.CapsuleGeometry(0.044, 0.18, 6, 10));
    const pawGeo = this.trackGeo(new THREE.SphereGeometry(0.048, 12, 10));
    pawGeo.scale(1.0, 0.65, 1.25);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(frontLegGeo, creamMat);
      leg.position.set(side * 0.095, -0.14, 0.14);
      leg.rotation.x = -0.12;
      leg.castShadow = true;
      this.chestGroup.add(leg);

      const paw = new THREE.Mesh(pawGeo, creamMat);
      paw.position.set(side * 0.095, -0.25, 0.18);
      paw.castShadow = true;
      this.chestGroup.add(paw);
    }

    // Mommy's Expressive Head
    this.headGroup.position.set(0, 0.28, 0.07);
    this.chestGroup.add(this.headGroup);

    const headGeo = this.trackGeo(new THREE.SphereGeometry(0.175, 22, 18));
    headGeo.scale(1.04, 0.96, 1.0);
    const headMesh = new THREE.Mesh(headGeo, creamMat);
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);

    const headPatchGGeo = this.trackGeo(new THREE.SphereGeometry(0.11, 14, 12));
    headPatchGGeo.scale(0.96, 0.72, 0.96);
    const headPatchG = new THREE.Mesh(headPatchGGeo, gingerMat);
    headPatchG.position.set(0.068, 0.082, 0.01);
    headPatchG.rotation.z = -0.35;
    this.headGroup.add(headPatchG);

    const headPatchDGeo = this.trackGeo(new THREE.SphereGeometry(0.088, 14, 12));
    headPatchDGeo.scale(0.92, 0.68, 0.92);
    const headPatchD = new THREE.Mesh(headPatchDGeo, espressoMat);
    headPatchD.position.set(-0.072, 0.085, -0.015);
    headPatchD.rotation.z = 0.35;
    this.headGroup.add(headPatchD);

    // Muzzle & nose
    const muzzleGeo = this.trackGeo(new THREE.SphereGeometry(0.058, 12, 10));
    muzzleGeo.scale(1.15, 0.85, 0.92);
    const muzzle = new THREE.Mesh(muzzleGeo, creamMat);
    muzzle.position.set(0, -0.036, 0.145);
    this.headGroup.add(muzzle);

    const noseGeo = this.trackGeo(new THREE.SphereGeometry(0.02, 10, 8));
    noseGeo.scale(1.2, 0.85, 0.8);
    const nose = new THREE.Mesh(noseGeo, pinkMat);
    nose.position.set(0, -0.015, 0.19);
    this.headGroup.add(nose);

    // Glossy eyes with catchlights + eyelids
    const eyeGeo = this.trackGeo(new THREE.SphereGeometry(0.031, 14, 12));
    eyeGeo.scale(0.95, 1.12, 0.7);
    const catchGeo = this.trackGeo(new THREE.SphereGeometry(0.01, 8, 8));
    const lidGeo = this.trackGeo(
      new THREE.SphereGeometry(0.034, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)
    );
    lidGeo.scale(1.02, 1.15, 0.78);

    const buildEye = (side: number): THREE.Mesh => {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(side * 0.068, 0.018, 0.145);
      eyeGroup.rotation.y = side * 0.2;

      eyeGroup.add(new THREE.Mesh(eyeGeo, eyeMat));

      const c1 = new THREE.Mesh(catchGeo, catchlightMat);
      c1.position.set(0.009, 0.012, 0.02);
      eyeGroup.add(c1);

      const lid = new THREE.Mesh(lidGeo, creamMat);
      lid.rotation.x = -Math.PI * 0.52;
      eyeGroup.add(lid);

      this.headGroup.add(eyeGroup);
      return lid;
    };

    this.eyelidLeft = buildEye(1);
    this.eyelidRight = buildEye(-1);

    // Expressive ears
    const earOuterGeo = this.trackGeo(new THREE.ConeGeometry(0.066, 0.15, 12));
    const earInnerGeo = this.trackGeo(new THREE.ConeGeometry(0.038, 0.105, 10));

    const buildEar = (pivot: THREE.Group, side: number, mat: THREE.Material): void => {
      pivot.position.set(side * 0.102, 0.132, -0.01);
      pivot.rotation.z = -side * 0.26;
      pivot.rotation.x = 0.08;

      const outer = new THREE.Mesh(earOuterGeo, mat);
      outer.position.y = 0.068;
      outer.castShadow = true;
      pivot.add(outer);

      const inner = new THREE.Mesh(earInnerGeo, pinkMat);
      inner.position.set(0, 0.06, 0.02);
      pivot.add(inner);

      this.headGroup.add(pivot);
    };

    buildEar(this.earLeft, 1, espressoMat);
    buildEar(this.earRight, -1, gingerMat);

    // Curled Graceful 4-Segment Tail wrapping beside cushion
    let tailParent: THREE.Group = this.bodyGroup;
    const tailMats = [creamMat, gingerMat, espressoMat, creamMat];
    const segLen = [0.13, 0.125, 0.12, 0.11];
    const segRad = [0.044, 0.038, 0.032, 0.026];

    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Group();
      if (i === 0) {
        seg.position.set(0.14, 0.06, -0.25);
        seg.rotation.y = 0.65;
        seg.rotation.x = Math.PI * 0.35;
      } else {
        seg.position.set(0, segLen[i - 1], 0);
      }
      const geo = this.trackGeo(new THREE.CapsuleGeometry(segRad[i], segLen[i] * 0.72, 6, 10));
      const mesh = new THREE.Mesh(geo, tailMats[i]);
      mesh.position.y = segLen[i] * 0.5;
      mesh.castShadow = true;
      seg.add(mesh);
      tailParent.add(seg);
      this.tailSegs.push(seg);
      tailParent = seg;
    }
  }

  public update(
    dt: number,
    elapsed: number,
    kittenPos: Vec3,
    inReunion: boolean,
    justHeardMeow: boolean
  ): void {
    const safeDt = Math.min(dt, 0.05);

    if (justHeardMeow) {
      this.meowAlertTimer = 1.4;
    } else if (this.meowAlertTimer > 0) {
      this.meowAlertTimer = Math.max(0, this.meowAlertTimer - safeDt);
    }

    // Blinking
    this.blinkTimer -= safeDt;
    if (this.blinkTimer <= 0) {
      this.blinkProgress += safeDt * 6.8;
      if (this.blinkProgress >= Math.PI) {
        this.blinkProgress = 0;
        this.blinkTimer = 2.8 + Math.random() * 2.6;
      }
    }
    const blinkAmt = this.blinkProgress > 0 ? Math.sin(this.blinkProgress) : 0;

    // Gentle breathing
    const breath = Math.sin(elapsed * 2.1);
    this.chestGroup.scale.set(1 + breath * 0.015, 1, 1 + breath * 0.018);
    this.bodyGroup.position.y = 0.17 + breath * 0.004;

    // Look subtly toward Mochi when nearby
    this.group.getWorldPosition(this.localWorldPos);
    const dx = kittenPos.x - this.localWorldPos.x;
    const dz = kittenPos.z - this.localWorldPos.z;
    const distSq = dx * dx + dz * dz;

    let targetHeadYaw = 0;
    if (distSq < 225) {
      const worldAngle = Math.atan2(dx, dz);
      let rel = worldAngle - this.group.rotation.y;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      targetHeadYaw = THREE.MathUtils.clamp(rel, -0.65, 0.65);
    }
    this.headYawCurrent += (targetHeadYaw - this.headYawCurrent) * Math.min(1, safeDt * 4.5);

    // Reunion affectionate nuzzle vs calm expectant wait
    let happySquint = 0;
    let headPitch = 0.04;
    let headRoll = 0;
    let chestLean = 0;

    if (inReunion) {
      happySquint = 0.78;
      chestLean = 0.16;
      headPitch = 0.16 + Math.sin(elapsed * 3.4) * 0.06;
      headRoll = Math.sin(elapsed * 4.2) * 0.24;
    } else if (this.meowAlertTimer > 0) {
      const perk = Math.sin(Math.min(1, this.meowAlertTimer) * Math.PI * 0.5);
      headPitch = -0.14 * perk;
      headRoll = 0.12 * Math.sin(elapsed * 5.0) * perk;
    }

    this.chestGroup.rotation.x = THREE.MathUtils.lerp(
      this.chestGroup.rotation.x,
      chestLean,
      Math.min(1, safeDt * 6)
    );
    this.headGroup.rotation.y = this.headYawCurrent;
    this.headGroup.rotation.x = headPitch;
    this.headGroup.rotation.z = headRoll;

    // Eyelids
    const lidShut = Math.max(blinkAmt, happySquint);
    this.eyelidLeft.rotation.x = THREE.MathUtils.lerp(-Math.PI * 0.52, 0.06, lidShut);
    this.eyelidRight.rotation.x = THREE.MathUtils.lerp(-Math.PI * 0.52, 0.06, lidShut);

    // Ear swivel when hearing Mochi's meow
    const swivel = this.meowAlertTimer > 0 ? Math.sin(this.meowAlertTimer * 8) * 0.18 + 0.25 : 0;
    this.earLeft.rotation.x = 0.08 + swivel;
    this.earRight.rotation.x = 0.08 + swivel * 0.85;
    this.earLeft.rotation.y = swivel * 0.35;
    this.earRight.rotation.y = -swivel * 0.35;

    // Gentle tail curl sway
    const tailSpeed = inReunion ? 3.8 : 1.7;
    for (let i = 0; i < this.tailSegs.length; i++) {
      const seg = this.tailSegs[i];
      const wave = Math.sin(elapsed * tailSpeed - i * 0.6) * (inReunion ? 0.14 : 0.07);
      if (i === 0) {
        seg.rotation.y = 0.65 + wave;
      } else {
        seg.rotation.z = 0.35 + wave;
        seg.rotation.x = 0.22;
      }
    }

    // Soft cushion pulse
    this.cushionGlowMat.opacity = inReunion
      ? 0.48 + Math.sin(elapsed * 4.0) * 0.1
      : 0.3 + Math.sin(elapsed * 1.8) * 0.05;
  }

  private createFallbackGlowTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    const tex = new THREE.CanvasTexture(canvas);
    this.fallbackTextures.push(tex);
    return tex;
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.ownedGeometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.ownedMaterials.push(mat);
    return mat;
  }

  public dispose(): void {
    for (const geo of this.ownedGeometries) geo.dispose();
    for (const mat of this.ownedMaterials) mat.dispose();
    for (const tex of this.fallbackTextures) tex.dispose();
    this.ownedGeometries.length = 0;
    this.ownedMaterials.length = 0;
    this.fallbackTextures.length = 0;
  }
}
