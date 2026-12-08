import * as THREE from 'three';
import { KittenState } from '../types/game';
import { ProceduralTextures } from './ProceduralTextures';

export class KittenModel {
  public readonly group = new THREE.Group();

  private readonly bodyRoot = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly chestGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly jawGroup = new THREE.Group();
  private readonly bellPivot = new THREE.Group();

  private readonly earLeft = new THREE.Group();
  private readonly earRight = new THREE.Group();

  private readonly eyeLeft = new THREE.Group();
  private readonly eyeRight = new THREE.Group();
  private readonly eyelidLeft: THREE.Mesh;
  private readonly eyelidRight: THREE.Mesh;

  private readonly legFL = new THREE.Group();
  private readonly legFR = new THREE.Group();
  private readonly legBL = new THREE.Group();
  private readonly legBR = new THREE.Group();

  private readonly tailSegs: THREE.Group[] = [];
  private readonly contactShadow: THREE.Mesh;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly fallbackTextures: THREE.Texture[] = [];

  private gaitPhase = 0;
  private idlePhase = 0;
  private blinkTimer = 2.6;
  private blinkProgress = 0;
  private earTwitchTimer = 1.8;
  private earTwitchLeft = 0;
  private earTwitchRight = 0;

  private currentBodyY = 0;
  private currentCrouchBlend = 0;
  private currentPuff = 1;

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
        color: 0xfff4e2,
        roughness: 0.76,
        metalness: 0.02,
      })
    );
    const gingerMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe6883f,
        roughness: 0.78,
        metalness: 0.02,
      })
    );
    const espressoMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x5c3b28,
        roughness: 0.8,
        metalness: 0.02,
      })
    );
    const pinkMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf4a0b2,
        roughness: 0.65,
        metalness: 0.0,
      })
    );
    const eyeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x221712,
        roughness: 0.08,
        metalness: 0.1,
      })
    );
    const catchlightMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
      })
    );
    const collarMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd83b3e,
        roughness: 0.55,
        metalness: 0.05,
      })
    );
    const bellMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffd25a,
        roughness: 0.25,
        metalness: 0.75,
        emissive: 0x553800,
        emissiveIntensity: 0.25,
      })
    );
    const mouthInnerMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd96b7c,
        roughness: 0.7,
      })
    );
    const whiskerMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfff8ef,
      })
    );

    this.group.add(this.bodyRoot);

    // Torso (scaled sphere/capsule feel, centered around y = 0.25)
    this.torsoGroup.position.set(0, 0.25, 0);
    this.bodyRoot.add(this.torsoGroup);

    const torsoGeo = this.trackGeo(new THREE.SphereGeometry(0.145, 20, 16));
    torsoGeo.scale(0.92, 0.92, 1.48);
    const torsoMesh = new THREE.Mesh(torsoGeo, calicoMat);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.torsoGroup.add(torsoMesh);

    // Cute cream belly patch
    const bellyGeo = this.trackGeo(new THREE.SphereGeometry(0.125, 16, 12));
    bellyGeo.scale(0.82, 0.74, 1.35);
    const bellyMesh = new THREE.Mesh(bellyGeo, creamMat);
    bellyMesh.position.set(0, -0.025, 0.01);
    this.torsoGroup.add(bellyMesh);

    // Calico saddle patches on back
    const gingerPatchGeo = this.trackGeo(new THREE.SphereGeometry(0.095, 14, 12));
    gingerPatchGeo.scale(1.0, 0.55, 1.2);
    const gingerPatch = new THREE.Mesh(gingerPatchGeo, gingerMat);
    gingerPatch.position.set(-0.04, 0.095, -0.02);
    gingerPatch.rotation.z = 0.28;
    this.torsoGroup.add(gingerPatch);

    const darkPatchGeo = this.trackGeo(new THREE.SphereGeometry(0.072, 12, 10));
    darkPatchGeo.scale(0.95, 0.5, 1.05);
    const darkPatch = new THREE.Mesh(darkPatchGeo, espressoMat);
    darkPatch.position.set(0.05, 0.088, -0.09);
    darkPatch.rotation.z = -0.3;
    this.torsoGroup.add(darkPatch);

    // Chest & Collar
    this.chestGroup.position.set(0, 0.05, 0.14);
    this.torsoGroup.add(this.chestGroup);

    const chestFluffGeo = this.trackGeo(new THREE.SphereGeometry(0.1, 14, 12));
    chestFluffGeo.scale(0.95, 0.9, 0.85);
    const chestFluff = new THREE.Mesh(chestFluffGeo, creamMat);
    chestFluff.castShadow = true;
    this.chestGroup.add(chestFluff);

    const collarGeo = this.trackGeo(new THREE.TorusGeometry(0.098, 0.017, 10, 22));
    const collar = new THREE.Mesh(collarGeo, collarMat);
    collar.position.set(0, 0.055, 0.02);
    collar.rotation.x = Math.PI * 0.44;
    collar.castShadow = true;
    this.chestGroup.add(collar);

    // Golden bell hanging at front of collar
    this.bellPivot.position.set(0, 0.032, 0.115);
    this.chestGroup.add(this.bellPivot);

    const bellRingGeo = this.trackGeo(new THREE.TorusGeometry(0.011, 0.003, 6, 12));
    const bellRing = new THREE.Mesh(bellRingGeo, bellMat);
    bellRing.position.set(0, -0.008, 0);
    this.bellPivot.add(bellRing);

    const bellGeo = this.trackGeo(new THREE.SphereGeometry(0.026, 12, 10));
    const bell = new THREE.Mesh(bellGeo, bellMat);
    bell.position.set(0, -0.032, 0.006);
    bell.castShadow = true;
    this.bellPivot.add(bell);

    // Head Group
    this.headGroup.position.set(0, 0.135, 0.18);
    this.torsoGroup.add(this.headGroup);

    const headGeo = this.trackGeo(new THREE.SphereGeometry(0.138, 22, 18));
    headGeo.scale(1.06, 0.96, 1.0);
    const headMesh = new THREE.Mesh(headGeo, creamMat);
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    this.headGroup.add(headMesh);

    // Puffy cheeks
    const cheekGeo = this.trackGeo(new THREE.SphereGeometry(0.064, 14, 12));
    cheekGeo.scale(1.1, 0.85, 0.92);
    const cheekL = new THREE.Mesh(cheekGeo, creamMat);
    cheekL.position.set(0.068, -0.032, 0.075);
    const cheekR = new THREE.Mesh(cheekGeo, creamMat);
    cheekR.position.set(-0.068, -0.032, 0.075);
    this.headGroup.add(cheekL, cheekR);

    // Calico head patches (ginger right brow, espresso left crown)
    const headGingerGeo = this.trackGeo(new THREE.SphereGeometry(0.088, 14, 12));
    headGingerGeo.scale(1.0, 0.72, 0.96);
    const headGinger = new THREE.Mesh(headGingerGeo, gingerMat);
    headGinger.position.set(-0.056, 0.065, 0.015);
    headGinger.rotation.z = 0.35;
    this.headGroup.add(headGinger);

    const headDarkGeo = this.trackGeo(new THREE.SphereGeometry(0.072, 14, 12));
    headDarkGeo.scale(0.95, 0.65, 0.92);
    const headDark = new THREE.Mesh(headDarkGeo, espressoMat);
    headDark.position.set(0.064, 0.072, -0.015);
    headDark.rotation.z = -0.35;
    this.headGroup.add(headDark);

    // Muzzle & pink nose
    const muzzleGeo = this.trackGeo(new THREE.SphereGeometry(0.046, 12, 10));
    muzzleGeo.scale(1.15, 0.82, 0.9);
    const muzzle = new THREE.Mesh(muzzleGeo, creamMat);
    muzzle.position.set(0, -0.028, 0.118);
    this.headGroup.add(muzzle);

    const noseGeo = this.trackGeo(new THREE.SphereGeometry(0.018, 10, 8));
    noseGeo.scale(1.2, 0.85, 0.8);
    const nose = new THREE.Mesh(noseGeo, pinkMat);
    nose.position.set(0, -0.012, 0.155);
    this.headGroup.add(nose);

    // Jaw / Mouth (opens on meow)
    this.jawGroup.position.set(0, -0.048, 0.116);
    this.headGroup.add(this.jawGroup);

    const mouthGeo = this.trackGeo(new THREE.SphereGeometry(0.024, 10, 8));
    mouthGeo.scale(1.1, 0.65, 0.8);
    const mouthMesh = new THREE.Mesh(mouthGeo, mouthInnerMat);
    mouthMesh.position.set(0, -0.004, 0.012);
    this.jawGroup.add(mouthMesh);
    this.jawGroup.scale.set(0.01, 0.01, 0.01);

    // Delicate whiskers
    const whiskerGeo = this.trackGeo(new THREE.CylinderGeometry(0.0022, 0.0014, 0.11, 5));
    whiskerGeo.rotateZ(Math.PI * 0.5);
    for (const side of [-1, 1]) {
      for (let w = 0; w < 2; w++) {
        const whisker = new THREE.Mesh(whiskerGeo, whiskerMat);
        whisker.position.set(side * 0.088, -0.026 + w * 0.014, 0.115);
        whisker.rotation.y = side * (0.24 - w * 0.1);
        whisker.rotation.z = side * (w === 0 ? -0.08 : 0.12);
        this.headGroup.add(whisker);
      }
    }

    // Glossy eyes with bright catchlights + eyelids for blinking
    const eyeGeo = this.trackGeo(new THREE.SphereGeometry(0.026, 14, 12));
    eyeGeo.scale(0.95, 1.15, 0.72);
    const catchGeo = this.trackGeo(new THREE.SphereGeometry(0.0085, 8, 8));
    const lidGeo = this.trackGeo(new THREE.SphereGeometry(0.0285, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55));
    lidGeo.scale(1.02, 1.18, 0.78);

    const buildEye = (group: THREE.Group, side: number): THREE.Mesh => {
      group.position.set(side * 0.056, 0.015, 0.114);
      group.rotation.y = side * 0.2;
      const eyeMesh = new THREE.Mesh(eyeGeo, eyeMat);
      group.add(eyeMesh);

      const catchMain = new THREE.Mesh(catchGeo, catchlightMat);
      catchMain.position.set(0.008, 0.011, 0.017);
      group.add(catchMain);

      const catchSub = new THREE.Mesh(catchGeo, catchlightMat);
      catchSub.scale.setScalar(0.5);
      catchSub.position.set(-0.007, -0.008, 0.016);
      group.add(catchSub);

      const lid = new THREE.Mesh(lidGeo, creamMat);
      lid.rotation.x = -Math.PI * 0.52;
      group.add(lid);
      this.headGroup.add(group);
      return lid;
    };

    this.eyelidLeft = buildEye(this.eyeLeft, 1);
    this.eyelidRight = buildEye(this.eyeRight, -1);

    // Articulated Ears (Left = espresso tip, Right = ginger tip)
    const earOuterGeo = this.trackGeo(new THREE.ConeGeometry(0.056, 0.125, 12));
    const earInnerGeo = this.trackGeo(new THREE.ConeGeometry(0.033, 0.088, 10));

    const buildEar = (
      pivot: THREE.Group,
      side: number,
      outerMat: THREE.Material
    ): void => {
      pivot.position.set(side * 0.082, 0.105, -0.005);
      pivot.rotation.z = -side * 0.28;
      pivot.rotation.x = 0.12;
      const outer = new THREE.Mesh(earOuterGeo, outerMat);
      outer.position.y = 0.055;
      outer.castShadow = true;
      pivot.add(outer);

      const inner = new THREE.Mesh(earInnerGeo, pinkMat);
      inner.position.set(0, 0.048, 0.018);
      inner.rotation.x = 0.08;
      pivot.add(inner);

      this.headGroup.add(pivot);
    };

    buildEar(this.earLeft, 1, espressoMat);
    buildEar(this.earRight, -1, gingerMat);

    // 4-Segment Hierarchical Tail
    let parentGroup: THREE.Group = this.torsoGroup;
    const segColors = [creamMat, gingerMat, espressoMat, creamMat];
    const segLengths = [0.095, 0.09, 0.085, 0.075];
    const segRadii = [0.036, 0.032, 0.028, 0.024];

    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Group();
      if (i === 0) {
        seg.position.set(0, 0.06, -0.185);
      } else {
        seg.position.set(0, segLengths[i - 1], 0);
      }
      const segGeo = this.trackGeo(
        new THREE.CapsuleGeometry(segRadii[i], segLengths[i] * 0.72, 6, 10)
      );
      const segMesh = new THREE.Mesh(segGeo, segColors[i]);
      segMesh.position.y = segLengths[i] * 0.5;
      segMesh.castShadow = true;
      seg.add(segMesh);
      parentGroup.add(seg);
      this.tailSegs.push(seg);
      parentGroup = seg;
    }

    // 4 Articulated Legs with cute cream paws
    const upperLegGeo = this.trackGeo(new THREE.CapsuleGeometry(0.036, 0.095, 6, 10));
    const pawGeo = this.trackGeo(new THREE.SphereGeometry(0.038, 12, 10));
    pawGeo.scale(1.0, 0.7, 1.2);

    const buildLeg = (
      pivot: THREE.Group,
      x: number,
      y: number,
      z: number,
      legMat: THREE.Material
    ): void => {
      pivot.position.set(x, y, z);
      const upper = new THREE.Mesh(upperLegGeo, legMat);
      upper.position.y = -0.075;
      upper.castShadow = true;
      pivot.add(upper);

      const paw = new THREE.Mesh(pawGeo, creamMat);
      paw.position.set(0, -0.145, 0.015);
      paw.castShadow = true;
      pivot.add(paw);
      this.bodyRoot.add(pivot);
    };

    buildLeg(this.legFL, 0.072, 0.17, 0.125, creamMat);
    buildLeg(this.legFR, -0.072, 0.17, 0.125, gingerMat);
    buildLeg(this.legBL, 0.078, 0.17, -0.12, espressoMat);
    buildLeg(this.legBR, -0.078, 0.17, -0.12, creamMat);

    // Grounded Contact Shadow
    const shadowTex = textures?.softCircle ?? this.createFallbackShadowTexture();
    const shadowGeo = this.trackGeo(new THREE.PlaneGeometry(0.68, 0.84));
    shadowGeo.rotateX(-Math.PI * 0.5);
    this.shadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        color: 0x261a14,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      })
    );
    this.contactShadow = new THREE.Mesh(shadowGeo, this.shadowMat);
    this.contactShadow.position.set(0, 0.014, 0);
    this.contactShadow.renderOrder = 1;
    this.group.add(this.contactShadow);
  }

  public update(dt: number, state: KittenState, speedHorizontal: number): void {
    const safeDt = Math.min(dt, 0.05);
    this.idlePhase += safeDt;

    // Position & facing yaw
    this.group.position.set(state.position.x, state.position.y, state.position.z);
    this.group.rotation.y = state.yaw;

    // Blinking state machine
    this.blinkTimer -= safeDt;
    if (this.blinkTimer <= 0) {
      this.blinkProgress += safeDt * 7.5;
      if (this.blinkProgress >= Math.PI) {
        this.blinkProgress = 0;
        this.blinkTimer = 2.4 + Math.random() * 2.8;
      }
    }
    const blinkAmount = this.blinkProgress > 0 ? Math.sin(this.blinkProgress) : 0;

    // Random subtle ear twitch
    this.earTwitchTimer -= safeDt;
    if (this.earTwitchTimer <= 0) {
      this.earTwitchTimer = 1.6 + Math.random() * 2.4;
      if (Math.random() > 0.4) {
        this.earTwitchLeft = 0.25;
      } else {
        this.earTwitchRight = 0.25;
      }
    }
    this.earTwitchLeft = Math.max(0, this.earTwitchLeft - safeDt * 2.4);
    this.earTwitchRight = Math.max(0, this.earTwitchRight - safeDt * 2.4);

    // Invulnerability flicker
    if (state.invulnerableTimer > 0) {
      const pulse = Math.sin(state.invulnerableTimer * 28);
      this.bodyRoot.visible = pulse > -0.35;
    } else {
      this.bodyRoot.visible = true;
    }

    // Crouch interpolation (must stay clearly under minY = 0.48)
    const targetCrouch =
      state.crouching || state.action === 'crouch_idle' || state.action === 'crouch_walk'
        ? 1
        : 0;
    this.currentCrouchBlend +=
      (targetCrouch - this.currentCrouchBlend) * Math.min(1, safeDt * 12);

    // Gait phase
    const moving = speedHorizontal > 0.25 && state.grounded;
    if (moving) {
      const freq = state.action === 'run' ? 14.5 : state.crouching ? 9.5 : 10.8;
      this.gaitPhase += safeDt * freq * Math.min(1.6, Math.max(0.65, speedHorizontal / 4.5));
    }

    const strideAmp = moving
      ? state.action === 'run'
        ? 0.68
        : state.crouching
          ? 0.42
          : 0.52
      : 0;

    // Default neutral pose targets
    let bodyY = -this.currentCrouchBlend * 0.125;
    let torsoPitch = this.currentCrouchBlend * 0.08;
    let torsoRoll = 0;
    let headPitch = 0;
    let headYaw = 0;
    let headRoll = 0;
    let earForward = 0;
    let earFlatten = this.currentCrouchBlend * 0.22;
    let tailBaseX = -0.35 + this.currentCrouchBlend * 0.55;
    let tailCurl = 0.34;
    let tailSwaySpeed = 2.6;
    let tailSwayAmp = 0.22;
    let targetPuff = 1.0;
    let mouthOpen = 0;
    let happySquint = 0;

    // Legs default
    let flAngle = 0;
    let frAngle = 0;
    let blAngle = 0;
    let brAngle = 0;

    if (!state.grounded || state.action === 'jump' || state.action === 'fall') {
      const vy = state.velocity.y;
      if (vy > 0.3) {
        // Ascent leap
        torsoPitch = -0.26;
        flAngle = -0.58;
        frAngle = -0.52;
        blAngle = 0.62;
        brAngle = 0.58;
        tailBaseX = 0.25;
        tailCurl = 0.15;
      } else {
        // Descent brace
        torsoPitch = 0.22;
        flAngle = 0.42;
        frAngle = 0.42;
        blAngle = -0.32;
        brAngle = -0.32;
        tailBaseX = -0.45;
      }
    } else if (moving) {
      const s1 = Math.sin(this.gaitPhase);
      const s2 = Math.sin(this.gaitPhase + Math.PI);
      const bounce = Math.abs(Math.sin(this.gaitPhase)) * (state.action === 'run' ? 0.048 : 0.026);
      bodyY += bounce;

      if (state.action === 'run') {
        // Bounding gallop
        const gallopA = Math.sin(this.gaitPhase);
        const gallopB = Math.sin(this.gaitPhase - 0.55);
        flAngle = gallopA * strideAmp;
        frAngle = gallopB * strideAmp;
        blAngle = -gallopA * strideAmp * 0.95;
        brAngle = -gallopB * strideAmp * 0.95;
        torsoPitch += Math.cos(this.gaitPhase) * 0.12;
      } else {
        // Cozy diagonal trot
        flAngle = s1 * strideAmp;
        brAngle = s1 * strideAmp;
        frAngle = s2 * strideAmp;
        blAngle = s2 * strideAmp;
        torsoRoll = Math.sin(this.gaitPhase) * 0.04;
      }
      tailSwaySpeed = state.action === 'run' ? 6.5 : 4.2;
      tailSwayAmp = 0.16;
    } else {
      // Gentle breathing idle
      bodyY += Math.sin(this.idlePhase * 2.4) * 0.008;
      headYaw = Math.sin(this.idlePhase * 0.9) * 0.08;
      headPitch = Math.sin(this.idlePhase * 1.4) * 0.03;
    }

    // Action overrides (meow, nuzzle, sniff, hurt)
    if (state.action === 'meow' || state.meowTimer > 0) {
      const meowFactor = state.meowTimer > 0 ? Math.min(1, state.meowTimer * 3.5) : 1;
      headPitch -= 0.28 * meowFactor;
      earForward += 0.26 * meowFactor;
      mouthOpen = Math.max(mouthOpen, meowFactor);
      tailBaseX = -0.58;
      tailCurl = 0.42;
    }

    if (state.action === 'nuzzle' || state.nuzzleTimer > 0) {
      happySquint = 0.72;
      headRoll = Math.sin(this.idlePhase * 5.2) * 0.24;
      headPitch = -0.14;
      earForward += 0.18;
      tailBaseX = -0.72;
      tailCurl = 0.48;
      tailSwaySpeed = 5.0;
      tailSwayAmp = 0.28;
    }

    if (state.action === 'sniff' || state.sniffing) {
      headPitch += 0.26 + Math.sin(this.idlePhase * 10.5) * 0.06;
      earForward += 0.24;
      torsoPitch += 0.08;
    }

    if (state.action === 'hurt') {
      bodyY += 0.045;
      torsoPitch = -0.2;
      earFlatten = 0.85;
      targetPuff = 1.42;
      tailBaseX = -0.65;
      tailCurl = -0.12;
      mouthOpen = 0.7;
    }

    // Apply body & torso transforms
    this.currentBodyY += (bodyY - this.currentBodyY) * Math.min(1, safeDt * 18);
    this.bodyRoot.position.y = this.currentBodyY;
    this.bodyRoot.scale.y = 1 - this.currentCrouchBlend * 0.18;

    this.torsoGroup.rotation.x = torsoPitch;
    this.torsoGroup.rotation.z = torsoRoll;

    // Head & Jaw
    this.headGroup.rotation.x = headPitch + this.currentCrouchBlend * 0.06;
    this.headGroup.rotation.y = headYaw;
    this.headGroup.rotation.z = headRoll;
    const jawScale = Math.max(0.01, mouthOpen);
    this.jawGroup.scale.set(jawScale, jawScale, jawScale);

    // Eyelids (blink or happy squint)
    const lidShut = Math.max(blinkAmount, happySquint);
    this.eyelidLeft.rotation.x = THREE.MathUtils.lerp(-Math.PI * 0.52, 0.05, lidShut);
    this.eyelidRight.rotation.x = THREE.MathUtils.lerp(-Math.PI * 0.52, 0.05, lidShut);

    // Ears
    this.earLeft.rotation.x = 0.12 + earForward + this.earTwitchLeft * 0.35;
    this.earRight.rotation.x = 0.12 + earForward + this.earTwitchRight * 0.35;
    this.earLeft.rotation.z = -0.28 - earFlatten - this.earTwitchLeft * 0.2;
    this.earRight.rotation.z = 0.28 + earFlatten + this.earTwitchRight * 0.2;

    // Legs
    this.legFL.rotation.x = flAngle;
    this.legFR.rotation.x = frAngle;
    this.legBL.rotation.x = blAngle;
    this.legBR.rotation.x = brAngle;

    // Collar bell jingle
    this.bellPivot.rotation.x =
      Math.sin(this.gaitPhase) * (moving ? 0.38 : 0.04) +
      Math.max(-0.4, Math.min(0.4, -state.velocity.y * 0.06));
    this.bellPivot.rotation.z = Math.cos(this.gaitPhase * 0.5) * (moving ? 0.18 : 0.03);

    // 4-Segment hierarchical tail animation + puff
    this.currentPuff += (targetPuff - this.currentPuff) * Math.min(1, safeDt * 10);
    for (let i = 0; i < this.tailSegs.length; i++) {
      const seg = this.tailSegs[i];
      const sway = Math.sin(this.idlePhase * tailSwaySpeed - i * 0.72) * tailSwayAmp;
      seg.rotation.z = sway;
      seg.rotation.x = i === 0 ? tailBaseX : tailCurl;
      seg.scale.set(this.currentPuff, 1, this.currentPuff);
    }

    // Contact shadow stays softly grounded beneath Mochi (fades slightly when high)
    const airHeight = Math.max(0, state.velocity.y !== 0 && !state.grounded ? 0.35 : 0);
    const shadowScale = 1 - airHeight * 0.25;
    this.contactShadow.scale.setScalar(shadowScale);
    this.shadowMat.opacity = state.grounded ? 0.42 : 0.24;
  }

  private createFallbackShadowTexture(): THREE.CanvasTexture {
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
