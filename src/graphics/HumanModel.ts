import * as THREE from 'three';
import { NPCAuraKind, NPCPropType, NPCSpec, NPCStateSnapshot } from '../types/game';
import { ProceduralTextures } from './ProceduralTextures';

export class HumanModel {
  public readonly group = new THREE.Group();

  private readonly spec: NPCSpec;
  private readonly bodyRoot = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly armLeft = new THREE.Group();
  private readonly armRight = new THREE.Group();
  private readonly legLeft = new THREE.Group();
  private readonly legRight = new THREE.Group();

  private readonly rightHandAnchor = new THREE.Group();
  private readonly leftHandAnchor = new THREE.Group();
  private readonly hiddenPropPivot = new THREE.Group();
  private readonly hiddenPropMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly glintStar: THREE.Mesh | null = null;
  private readonly glintMat: THREE.MeshBasicMaterial | null = null;

  private readonly browLeft: THREE.Mesh;
  private readonly browRight: THREE.Mesh;
  private readonly smileMesh: THREE.Mesh;
  private readonly scowlMesh: THREE.Mesh;

  private readonly auraGroup = new THREE.Group();
  private readonly auraRingMat: THREE.MeshBasicMaterial;
  private readonly auraHaloMat: THREE.MeshBasicMaterial;

  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly fallbackTextures: THREE.Texture[] = [];

  private prevX: number;
  private prevZ: number;
  private walkPhase = 0;
  private revealBlend = 0;
  private currentScowl = 0;

  constructor(spec: NPCSpec, textures?: ProceduralTextures) {
    this.spec = spec;
    this.prevX = spec.spawnPos.x;
    this.prevZ = spec.spawnPos.z;

    const { appearance } = spec;

    const skinMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: appearance.skinColor,
        roughness: 0.72,
      })
    );
    const shirtMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: appearance.shirtColor,
        roughness: 0.78,
      })
    );
    const pantsMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: appearance.pantsColor,
        roughness: 0.82,
      })
    );
    const hairMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: appearance.hairColor,
        roughness: 0.85,
      })
    );
    const shoeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4b3628,
        roughness: 0.8,
      })
    );
    const eyeWhiteMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    const pupilMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x201815, roughness: 0.15 })
    );
    const lipMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x8f433b, roughness: 0.65 })
    );

    this.group.position.set(spec.spawnPos.x, spec.spawnPos.y, spec.spawnPos.z);
    this.group.rotation.y = spec.facingYaw;
    this.group.add(this.bodyRoot);

    // Legs (hip at y = 0.76)
    const legGeo = this.trackGeo(new THREE.CapsuleGeometry(0.095, 0.48, 6, 12));
    const shoeGeo = this.trackGeo(new THREE.SphereGeometry(0.11, 10, 8));
    shoeGeo.scale(0.95, 0.62, 1.42);

    const buildLeg = (pivot: THREE.Group, x: number): void => {
      pivot.position.set(x, 0.76, 0);
      const legMesh = new THREE.Mesh(legGeo, pantsMat);
      legMesh.position.y = -0.34;
      legMesh.castShadow = true;
      legMesh.receiveShadow = true;
      pivot.add(legMesh);

      const shoeMesh = new THREE.Mesh(shoeGeo, shoeMat);
      shoeMesh.position.set(0, -0.69, 0.045);
      shoeMesh.castShadow = true;
      pivot.add(shoeMesh);
      this.bodyRoot.add(pivot);
    };

    buildLeg(this.legLeft, 0.125);
    buildLeg(this.legRight, -0.125);

    // Torso (waist at y = 0.76, torso center +0.34)
    this.torsoGroup.position.set(0, 0.76, 0);
    this.bodyRoot.add(this.torsoGroup);

    const torsoGeo = this.trackGeo(new THREE.CapsuleGeometry(0.215, 0.38, 8, 16));
    torsoGeo.scale(1.08, 1.0, 0.84);
    const torsoMesh = new THREE.Mesh(torsoGeo, shirtMat);
    torsoMesh.position.y = 0.34;
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.torsoGroup.add(torsoMesh);

    // Accessory (apron / coat / vest)
    this.buildAccessory(appearance.accessory, appearance.shirtColor);

    // Arms (shoulders at y = 0.56 relative to torsoGroup)
    const armGeo = this.trackGeo(new THREE.CapsuleGeometry(0.068, 0.36, 6, 10));
    const handGeo = this.trackGeo(new THREE.SphereGeometry(0.068, 10, 8));

    const buildArm = (
      pivot: THREE.Group,
      handAnchor: THREE.Group,
      x: number
    ): void => {
      pivot.position.set(x, 0.56, 0);
      const sleeveMesh = new THREE.Mesh(armGeo, shirtMat);
      sleeveMesh.position.y = -0.22;
      sleeveMesh.castShadow = true;
      pivot.add(sleeveMesh);

      const handMesh = new THREE.Mesh(handGeo, skinMat);
      handMesh.position.y = -0.45;
      handMesh.castShadow = true;
      pivot.add(handMesh);

      handAnchor.position.set(0, -0.46, 0.04);
      pivot.add(handAnchor);
      this.torsoGroup.add(pivot);
    };

    buildArm(this.armLeft, this.leftHandAnchor, 0.285);
    buildArm(this.armRight, this.rightHandAnchor, -0.285);

    // Head Group (neck/head above torso)
    this.headGroup.position.set(0, 0.72, 0);
    this.torsoGroup.add(this.headGroup);

    const neckGeo = this.trackGeo(new THREE.CylinderGeometry(0.075, 0.09, 0.1, 10));
    const neck = new THREE.Mesh(neckGeo, skinMat);
    neck.position.y = 0.02;
    this.headGroup.add(neck);

    const headGeo = this.trackGeo(new THREE.SphereGeometry(0.215, 20, 16));
    headGeo.scale(0.96, 1.04, 0.96);
    const headMesh = new THREE.Mesh(headGeo, skinMat);
    headMesh.position.y = 0.22;
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    this.headGroup.add(headMesh);

    // Cute nose
    const noseGeo = this.trackGeo(new THREE.SphereGeometry(0.032, 10, 8));
    noseGeo.scale(0.9, 1.1, 1.15);
    const nose = new THREE.Mesh(noseGeo, skinMat);
    nose.position.set(0, 0.21, 0.205);
    this.headGroup.add(nose);

    // Hair base
    const hairCapGeo = this.trackGeo(
      new THREE.SphereGeometry(0.226, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56)
    );
    const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
    hairCap.position.set(0, 0.235, -0.02);
    hairCap.rotation.x = -0.22;
    hairCap.castShadow = true;
    this.headGroup.add(hairCap);

    // Hat
    this.buildHat(appearance.hatType, hairMat);

    // Eyes with catchlights
    const scleraGeo = this.trackGeo(new THREE.SphereGeometry(0.036, 12, 10));
    scleraGeo.scale(1.0, 1.12, 0.6);
    const pupilGeo = this.trackGeo(new THREE.SphereGeometry(0.021, 10, 8));
    const catchGeo = this.trackGeo(new THREE.SphereGeometry(0.008, 6, 6));

    for (const side of [-1, 1]) {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(side * 0.078, 0.245, 0.175);
      eyeGroup.rotation.y = side * 0.16;

      eyeGroup.add(new THREE.Mesh(scleraGeo, eyeWhiteMat));
      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.position.z = 0.012;
      eyeGroup.add(pupil);

      const catchlight = new THREE.Mesh(catchGeo, eyeWhiteMat);
      catchlight.position.set(0.008, 0.01, 0.026);
      eyeGroup.add(catchlight);

      this.headGroup.add(eyeGroup);
    }

    // Animated Eyebrows
    const browGeo = this.trackGeo(new THREE.CapsuleGeometry(0.012, 0.062, 4, 8));
    browGeo.rotateZ(Math.PI * 0.5);
    this.browLeft = new THREE.Mesh(browGeo, hairMat);
    this.browLeft.position.set(0.078, 0.308, 0.195);
    this.browRight = new THREE.Mesh(browGeo, hairMat);
    this.browRight.position.set(-0.078, 0.308, 0.195);
    this.headGroup.add(this.browLeft, this.browRight);

    // Animated Mouth (Smile vs Scowl)
    const smileGeo = this.trackGeo(new THREE.TorusGeometry(0.048, 0.011, 6, 12, Math.PI));
    this.smileMesh = new THREE.Mesh(smileGeo, lipMat);
    this.smileMesh.position.set(0, 0.15, 0.192);
    this.smileMesh.rotation.z = Math.PI;
    this.headGroup.add(this.smileMesh);

    const scowlGeo = this.trackGeo(new THREE.TorusGeometry(0.045, 0.012, 6, 12, Math.PI));
    this.scowlMesh = new THREE.Mesh(scowlGeo, lipMat);
    this.scowlMesh.position.set(0, 0.125, 0.192);
    this.headGroup.add(this.scowlMesh);

    // Held Prop in Right Hand
    if (spec.heldProp !== 'none') {
      const heldGroup = this.buildProp(spec.heldProp, false);
      this.rightHandAnchor.add(heldGroup);
    }

    // Hidden Prop behind back/coat (swings forward on betrayal, glints on sniff)
    this.hiddenPropPivot.position.set(-0.14, 0.16, -0.18);
    this.torsoGroup.add(this.hiddenPropPivot);

    if (spec.hiddenProp !== 'none') {
      const hiddenGroup = this.buildProp(spec.hiddenProp, true);
      hiddenGroup.position.set(0, 0, -0.1);
      hiddenGroup.rotation.x = 0.25;
      this.hiddenPropPivot.add(hiddenGroup);

      // Subtle glint star visible only when sniffing === true
      const starGeo = this.trackGeo(new THREE.OctahedronGeometry(0.085, 0));
      this.glintMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xf4e3ff,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      this.glintStar = new THREE.Mesh(starGeo, this.glintMat);
      this.glintStar.position.set(0, 0.05, -0.15);
      this.glintStar.visible = false;
      this.hiddenPropPivot.add(this.glintStar);
    }

    // Grounded Contact Shadow
    const shadowTex = textures?.softCircle ?? this.createFallbackCircleTexture();
    const shadowGeo = this.trackGeo(new THREE.PlaneGeometry(1.15, 1.15));
    shadowGeo.rotateX(-Math.PI * 0.5);
    const shadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        color: 0x261a14,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      })
    );
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.y = 0.014;
    shadow.renderOrder = 1;
    this.group.add(shadow);

    // Subtle Sniff-Only Emotional Aura Ring (Zero GOOD/BAD text labels)
    const auraColor = this.getAuraHex(
      spec.disposition === 'kind'
        ? 'warm_gold'
        : spec.disposition === 'obvious_meanie'
          ? 'prickly_crimson'
          : 'deceptive_violet'
    );
    const ringGeo = this.trackGeo(new THREE.RingGeometry(0.62, 0.78, 32));
    ringGeo.rotateX(-Math.PI * 0.5);
    this.auraRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: auraColor,
        transparent: true,
        opacity: 0.58,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const auraRing = new THREE.Mesh(ringGeo, this.auraRingMat);
    auraRing.position.y = 0.025;
    this.auraGroup.add(auraRing);

    const haloGeo = this.trackGeo(new THREE.PlaneGeometry(1.75, 1.75));
    haloGeo.rotateX(-Math.PI * 0.5);
    this.auraHaloMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        color: auraColor,
        transparent: true,
        opacity: 0.3,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const auraHalo = new THREE.Mesh(haloGeo, this.auraHaloMat);
    auraHalo.position.y = 0.02;
    this.auraGroup.add(auraHalo);

    this.auraGroup.visible = false;
    this.group.add(this.auraGroup);
  }

  private buildAccessory(
    accessory: NPCSpec['appearance']['accessory'],
    shirtColor: number
  ): void {
    if (accessory === 'none') return;

    if (accessory === 'apron') {
      const apronMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xfbf6ea, roughness: 0.78 })
      );
      const bibGeo = this.trackGeo(new THREE.BoxGeometry(0.28, 0.3, 0.04));
      const bib = new THREE.Mesh(bibGeo, apronMat);
      bib.position.set(0, 0.38, 0.18);
      bib.castShadow = true;
      this.torsoGroup.add(bib);

      const skirtGeo = this.trackGeo(new THREE.CylinderGeometry(0.22, 0.27, 0.34, 14, 1, false, -Math.PI * 0.45, Math.PI * 0.9));
      const skirt = new THREE.Mesh(skirtGeo, apronMat);
      skirt.position.set(0, 0.06, 0.03);
      skirt.castShadow = true;
      this.torsoGroup.add(skirt);
    } else if (accessory === 'coat') {
      const coatColor = new THREE.Color(shirtColor).multiplyScalar(0.82);
      const coatMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: coatColor,
          roughness: 0.75,
          side: THREE.DoubleSide,
        })
      );
      // Long coat tails wrapping sides and back (provides silhouette cover for hidden net)
      const tailGeo = this.trackGeo(
        new THREE.CylinderGeometry(0.23, 0.3, 0.52, 16, 1, true, Math.PI * 0.35, Math.PI * 1.3)
      );
      const coatTails = new THREE.Mesh(tailGeo, coatMat);
      coatTails.position.set(0, -0.02, -0.01);
      coatTails.castShadow = true;
      this.torsoGroup.add(coatTails);

      // Lapel buttons
      const btnGeo = this.trackGeo(new THREE.SphereGeometry(0.02, 8, 6));
      const btnMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x3b2c25, roughness: 0.4 })
      );
      for (let i = 0; i < 3; i++) {
        const btn = new THREE.Mesh(btnGeo, btnMat);
        btn.position.set(0.04, 0.22 + i * 0.12, 0.195);
        this.torsoGroup.add(btn);
      }
    } else if (accessory === 'vest') {
      const vestColor = new THREE.Color(shirtColor).lerp(new THREE.Color(0x3a2e28), 0.45);
      const vestMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: vestColor, roughness: 0.76 })
      );
      const vestGeo = this.trackGeo(new THREE.CylinderGeometry(0.228, 0.222, 0.44, 16));
      vestGeo.scale(1.06, 1.0, 0.85);
      const vest = new THREE.Mesh(vestGeo, vestMat);
      vest.position.set(0, 0.34, 0);
      vest.castShadow = true;
      this.torsoGroup.add(vest);
    }
  }

  private buildHat(
    hatType: NPCSpec['appearance']['hatType'],
    hairMat: THREE.Material
  ): void {
    if (hatType === 'none') {
      const bunGeo = this.trackGeo(new THREE.SphereGeometry(0.085, 10, 8));
      const bun = new THREE.Mesh(bunGeo, hairMat);
      bun.position.set(0, 0.35, -0.16);
      this.headGroup.add(bun);
      return;
    }

    if (hatType === 'sunhat') {
      const strawMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xebd18c, roughness: 0.85 })
      );
      const ribbonMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x74a57f, roughness: 0.65 })
      );
      const brimGeo = this.trackGeo(new THREE.CylinderGeometry(0.36, 0.38, 0.028, 22));
      const brim = new THREE.Mesh(brimGeo, strawMat);
      brim.position.set(0, 0.38, -0.01);
      brim.rotation.x = -0.08;
      brim.castShadow = true;
      this.headGroup.add(brim);

      const crownGeo = this.trackGeo(new THREE.CylinderGeometry(0.17, 0.2, 0.13, 18));
      const crown = new THREE.Mesh(crownGeo, strawMat);
      crown.position.set(0, 0.44, -0.01);
      crown.rotation.x = -0.08;
      crown.castShadow = true;
      this.headGroup.add(crown);

      const bandGeo = this.trackGeo(new THREE.CylinderGeometry(0.195, 0.2, 0.032, 18));
      const band = new THREE.Mesh(bandGeo, ribbonMat);
      band.position.set(0, 0.4, -0.01);
      band.rotation.x = -0.08;
      this.headGroup.add(band);
    } else if (hatType === 'beanie') {
      const knitMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x4c7c94, roughness: 0.88 })
      );
      const domeGeo = this.trackGeo(
        new THREE.SphereGeometry(0.225, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)
      );
      const dome = new THREE.Mesh(domeGeo, knitMat);
      dome.position.set(0, 0.26, -0.02);
      dome.rotation.x = -0.18;
      dome.castShadow = true;
      this.headGroup.add(dome);

      const pomGeo = this.trackGeo(new THREE.SphereGeometry(0.055, 10, 8));
      const pom = new THREE.Mesh(pomGeo, knitMat);
      pom.position.set(0, 0.47, -0.07);
      this.headGroup.add(pom);
    } else if (hatType === 'chef') {
      const whiteMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68 })
      );
      const bandGeo = this.trackGeo(new THREE.CylinderGeometry(0.195, 0.195, 0.11, 18));
      const band = new THREE.Mesh(bandGeo, whiteMat);
      band.position.set(0, 0.41, -0.01);
      band.castShadow = true;
      this.headGroup.add(band);

      const puffGeo = this.trackGeo(new THREE.SphereGeometry(0.23, 16, 12));
      puffGeo.scale(1.02, 0.78, 1.02);
      const puff = new THREE.Mesh(puffGeo, whiteMat);
      puff.position.set(0, 0.55, -0.01);
      puff.castShadow = true;
      this.headGroup.add(puff);
    } else if (hatType === 'cap') {
      const capMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x5c5163, roughness: 0.75 })
      );
      const crownGeo = this.trackGeo(
        new THREE.SphereGeometry(0.222, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52)
      );
      const crown = new THREE.Mesh(crownGeo, capMat);
      crown.position.set(0, 0.26, -0.01);
      crown.castShadow = true;
      this.headGroup.add(crown);

      const visorGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.2, 0.022, 12, 1, false, -Math.PI * 0.4, Math.PI * 0.8));
      const visor = new THREE.Mesh(visorGeo, capMat);
      visor.position.set(0, 0.33, 0.12);
      visor.rotation.x = 0.15;
      this.headGroup.add(visor);
    }
  }

  private buildProp(propType: NPCPropType, isHiddenProp: boolean): THREE.Group {
    const g = new THREE.Group();

    const makePropMat = (color: number, roughness = 0.55, metalness = 0.1): THREE.MeshStandardMaterial => {
      const mat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color,
          roughness,
          metalness,
        })
      );
      if (isHiddenProp) {
        this.hiddenPropMaterials.push(mat);
      }
      return mat;
    };

    switch (propType) {
      case 'watering_can': {
        const tinMat = makePropMat(0x69a88c, 0.4, 0.35);
        const body = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.1, 0.12, 0.22, 12)), tinMat);
        body.position.set(0, -0.08, 0.06);
        const spout = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.018, 0.032, 0.22, 8)), tinMat);
        spout.position.set(0, -0.02, 0.19);
        spout.rotation.x = 0.9;
        const rose = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.04, 0.02, 0.03, 10)), makePropMat(0xe2b94e, 0.35, 0.5));
        rose.position.set(0, 0.04, 0.27);
        rose.rotation.x = 0.9;
        g.add(body, spout, rose);
        break;
      }
      case 'fish_bucket': {
        const bucketMat = makePropMat(0x7c9cb0, 0.45, 0.35);
        const fishMat = makePropMat(0xe6955a, 0.45, 0.15);
        const bucket = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.11, 0.09, 0.22, 12)), bucketMat);
        bucket.position.set(0, -0.13, 0.04);
        const fish = new THREE.Mesh(this.trackGeo(new THREE.CapsuleGeometry(0.035, 0.1, 4, 8)), fishMat);
        fish.position.set(0.02, -0.01, 0.06);
        fish.rotation.z = 0.4;
        g.add(bucket, fish);
        break;
      }
      case 'whisk': {
        const woodMat = makePropMat(0xc48c55, 0.7, 0.05);
        const steelMat = makePropMat(0xdbe2e8, 0.25, 0.75);
        const handle = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.018, 0.02, 0.2, 8)), woodMat);
        handle.rotation.x = Math.PI * 0.45;
        handle.position.set(0, 0, 0.06);
        const loops = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.055, 10, 8)), steelMat);
        loops.scale.set(0.75, 0.75, 1.45);
        loops.position.set(0, 0.02, 0.2);
        g.add(handle, loops);
        break;
      }
      case 'yarn_ball': {
        const yarnMat = makePropMat(0xf06c8e, 0.85, 0.0);
        const ball = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.11, 14, 12)), yarnMat);
        ball.position.set(0, 0.02, 0.08);
        g.add(ball);
        break;
      }
      case 'trowel': {
        const woodMat = makePropMat(0xb67e49, 0.7, 0.05);
        const metalMat = makePropMat(0xbcc6cf, 0.3, 0.7);
        const handle = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.018, 0.02, 0.16, 8)), woodMat);
        handle.rotation.x = Math.PI * 0.5;
        handle.position.set(0, 0, 0.06);
        const blade = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.05, 0.16, 4)), metalMat);
        blade.rotation.x = Math.PI * 0.5;
        blade.scale.set(1.2, 1.0, 0.35);
        blade.position.set(0, 0, 0.2);
        g.add(handle, blade);
        break;
      }
      case 'broom': {
        const woodMat = makePropMat(0xa56d3c, 0.75, 0.05);
        const strawMat = makePropMat(0xd8b45c, 0.9, 0.0);
        const staff = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 1.15, 8)), woodMat);
        staff.position.set(0, 0.22, 0.08);
        staff.rotation.x = 0.25;
        const bristles = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.12, 0.3, 10)), strawMat);
        bristles.scale.set(1.2, 1.0, 0.55);
        bristles.position.set(0, -0.34, -0.06);
        bristles.rotation.x = 0.25;
        g.add(staff, bristles);
        break;
      }
      case 'spray_bottle': {
        const bottleMat = makePropMat(0x52b6d8, 0.32, 0.12);
        const nozzleMat = makePropMat(0xf4f4f6, 0.4, 0.1);
        const bottle = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.06, 0.075, 0.22, 10)), bottleMat);
        bottle.position.set(0, 0, 0.02);
        const neck = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.025, 0.04, 0.07, 8)), nozzleMat);
        neck.position.set(0, 0.13, 0.02);
        const nozzle = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.035, 0.045, 0.11)), nozzleMat);
        nozzle.position.set(0, 0.17, 0.05);
        g.add(bottle, neck, nozzle);
        break;
      }
      case 'net': {
        const poleMat = makePropMat(0x8a5b36, 0.75, 0.05);
        const rimMat = makePropMat(0x88949e, 0.35, 0.65);
        const meshMat = makePropMat(0xdce6eb, 0.85, 0.0);
        const pole = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.92, 8)), poleMat);
        pole.position.set(0, 0.12, 0);
        pole.rotation.x = 0.25;
        const rim = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.18, 0.015, 8, 18)), rimMat);
        rim.position.set(0, 0.58, 0.15);
        rim.rotation.x = Math.PI * 0.45;
        const bag = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.17, 0.28, 12)), meshMat);
        bag.position.set(0, 0.5, 0.24);
        bag.rotation.x = -Math.PI * 0.65;
        g.add(pole, rim, bag);
        break;
      }
      case 'none':
      default:
        break;
    }

    g.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
      }
    });
    return g;
  }

  public update(
    dt: number,
    snapshot: NPCStateSnapshot,
    sniffing: boolean,
    elapsed: number
  ): void {
    const safeDt = Math.min(dt, 0.05);

    // Position & facing
    this.group.position.set(snapshot.position.x, snapshot.position.y, snapshot.position.z);
    this.group.rotation.y = snapshot.facingYaw;

    // Estimate horizontal motion speed for walk cycle
    const dx = snapshot.position.x - this.prevX;
    const dz = snapshot.position.z - this.prevZ;
    this.prevX = snapshot.position.x;
    this.prevZ = snapshot.position.z;
    const speed = safeDt > 0.0001 ? Math.hypot(dx, dz) / safeDt : 0;

    if (speed > 0.15) {
      this.walkPhase += safeDt * Math.min(14, 4.5 + speed * 2.1);
    }

    // Aura ring visibility: strictly ONLY when sniffing === true
    this.auraGroup.visible = sniffing;
    if (sniffing) {
      const auraHex = this.getAuraHex(snapshot.auraKind);
      this.auraRingMat.color.setHex(auraHex);
      this.auraHaloMat.color.setHex(auraHex);
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 4.5);
      this.auraRingMat.opacity = 0.42 + pulse * 0.26;
      this.auraHaloMat.opacity = 0.2 + pulse * 0.16;
      this.auraGroup.scale.setScalar(0.96 + pulse * 0.08);
    }

    // Subtle hidden-prop glint when sniffing === true
    if (this.spec.hiddenProp !== 'none') {
      const glintStrength = sniffing ? 0.45 + 0.55 * Math.max(0, Math.sin(elapsed * 5.8)) : 0;
      for (const mat of this.hiddenPropMaterials) {
        mat.emissive.setHex(sniffing ? 0xd0a8ff : 0x000000);
        mat.emissiveIntensity = sniffing ? 0.35 + glintStrength * 0.85 : 0;
      }
      if (this.glintStar && this.glintMat) {
        this.glintStar.visible = sniffing;
        if (sniffing) {
          this.glintStar.rotation.y = elapsed * 3.2;
          this.glintStar.rotation.z = elapsed * 2.1;
          const s = 0.6 + glintStrength * 0.9;
          this.glintStar.scale.setScalar(s);
          this.glintMat.opacity = 0.35 + glintStrength * 0.6;
        }
      }
    }

    // Hidden prop reveal blend (behind back vs swung forward in BetrayAndChase)
    const shouldReveal = snapshot.state === 'BetrayAndChase';
    this.revealBlend += ((shouldReveal ? 1 : 0) - this.revealBlend) * Math.min(1, safeDt * 10);
    // Swing hiddenPropPivot around torso from behind (-0.18 Z) out to the front-left (+0.26 Z)
    const swingAngle = this.revealBlend * 2.55;
    this.hiddenPropPivot.position.set(
      -0.14 - Math.sin(swingAngle) * 0.22,
      0.16 + this.revealBlend * 0.24,
      -0.18 + this.revealBlend * 0.52
    );
    this.hiddenPropPivot.rotation.y = -swingAngle;
    this.hiddenPropPivot.rotation.x = this.revealBlend * 0.45;

    // Facial expression target (scowl vs warm smile)
    const isAngry =
      snapshot.state === 'AlertChase' ||
      snapshot.state === 'BetrayAndChase' ||
      snapshot.state === 'SearchAndCooldown' ||
      (this.spec.disposition === 'obvious_meanie' && !snapshot.distractedByYarn);
    this.currentScowl += ((isAngry ? 1 : 0) - this.currentScowl) * Math.min(1, safeDt * 9);

    this.browLeft.rotation.z = THREE.MathUtils.lerp(0.12, -0.38, this.currentScowl);
    this.browRight.rotation.z = THREE.MathUtils.lerp(-0.12, 0.38, this.currentScowl);
    this.browLeft.position.y = THREE.MathUtils.lerp(0.312, 0.294, this.currentScowl);
    this.browRight.position.y = THREE.MathUtils.lerp(0.312, 0.294, this.currentScowl);

    const smileScale = Math.max(0.01, 1 - this.currentScowl * 1.15);
    const scowlScale = Math.max(0.01, this.currentScowl * 1.1 - 0.1);
    this.smileMesh.scale.setScalar(smileScale);
    this.scowlMesh.scale.setScalar(scowlScale);

    // Limb & body animations by NPCState
    const isMoving = speed > 0.15;
    const legSwing = isMoving ? Math.sin(this.walkPhase) * 0.55 : 0;
    this.legLeft.rotation.x = legSwing;
    this.legRight.rotation.x = -legSwing;

    let bodyY = isMoving ? Math.abs(Math.sin(this.walkPhase)) * 0.03 : 0;
    let torsoPitch = 0;
    let headPitch = 0;
    let headYaw = 0;
    let armLRotX = isMoving ? -legSwing * 0.7 : 0;
    let armLRotZ = 0.08;
    let armRRotX = isMoving ? legSwing * 0.6 : -0.12;
    let armRRotZ = -0.08;

    switch (snapshot.state) {
      case 'IdleOrPatrol': {
        if (!isMoving) {
          bodyY += Math.sin(elapsed * 2.0) * 0.008;
          headYaw = Math.sin(elapsed * 0.85) * 0.12;
        }
        if (snapshot.distractedByYarn) {
          headPitch = 0.28;
          armRRotX = -0.35;
        }
        break;
      }
      case 'ReactToMeow': {
        if (this.spec.disposition === 'kind') {
          // Warm kneel/lean toward Mochi
          bodyY = -0.14;
          torsoPitch = 0.24;
          headPitch = 0.15;
          armLRotX = -0.45;
          armRRotX = -0.45;
        } else if (this.spec.disposition === 'obvious_meanie') {
          // Scowls & raises broom/arm
          torsoPitch = -0.06;
          armRRotX = -1.25;
          headPitch = 0.1;
        } else {
          // Disguised meanie perks up sweetly
          headYaw = Math.sin(elapsed * 4.0) * 0.12;
          armLRotX = -0.65;
        }
        break;
      }
      case 'Lure': {
        // Beckoning wave ("pspsps") while keeping hiddenProp behind back!
        const wave = Math.sin(elapsed * 6.2);
        torsoPitch = 0.12;
        headPitch = 0.12;
        armLRotX = -1.25 + wave * 0.28;
        armLRotZ = 0.32 + wave * 0.15;
        armRRotX = 0.38; // keeps right hand tucked neutrally while hidden arm stays behind back
        break;
      }
      case 'FriendlyReward': {
        // Warm kneel & gentle gift offer
        bodyY = -0.18;
        torsoPitch = 0.28;
        headPitch = 0.22;
        armLRotX = -0.75;
        armRRotX = -0.75;
        break;
      }
      case 'HappyIdle': {
        bodyY += Math.sin(elapsed * 2.4) * 0.01;
        headYaw = Math.sin(elapsed * 1.4) * 0.14;
        armLRotX = -0.35 + Math.sin(elapsed * 3.0) * 0.12;
        break;
      }
      case 'AlertChase': {
        // Brisk angry pursuit raising broom/prop forward
        torsoPitch = 0.18;
        armRRotX = -1.35 + Math.sin(elapsed * 12) * 0.25;
        armLRotX = -0.5 + legSwing * 0.7;
        break;
      }
      case 'BetrayAndChase': {
        // Aggressive lunge & chase with revealed hidden prop swung forward
        torsoPitch = 0.2;
        armLRotX = -1.1 + Math.sin(elapsed * 11) * 0.3;
        armRRotX = -0.8 + legSwing * 0.6;
        break;
      }
      case 'SearchAndCooldown': {
        // Looking around left and right
        headYaw = Math.sin(elapsed * 2.6) * 0.62;
        headPitch = 0.12;
        armLRotX = -0.45;
        armRRotX = -0.35;
        break;
      }
    }

    this.bodyRoot.position.y = bodyY;
    this.torsoGroup.rotation.x = THREE.MathUtils.lerp(
      this.torsoGroup.rotation.x,
      torsoPitch,
      Math.min(1, safeDt * 10)
    );
    this.headGroup.rotation.x = THREE.MathUtils.lerp(
      this.headGroup.rotation.x,
      headPitch,
      Math.min(1, safeDt * 10)
    );
    this.headGroup.rotation.y = THREE.MathUtils.lerp(
      this.headGroup.rotation.y,
      headYaw,
      Math.min(1, safeDt * 10)
    );
    this.armLeft.rotation.x = THREE.MathUtils.lerp(
      this.armLeft.rotation.x,
      armLRotX,
      Math.min(1, safeDt * 12)
    );
    this.armLeft.rotation.z = armLRotZ;
    this.armRight.rotation.x = THREE.MathUtils.lerp(
      this.armRight.rotation.x,
      armRRotX,
      Math.min(1, safeDt * 12)
    );
    this.armRight.rotation.z = armRRotZ;
  }

  private getAuraHex(kind: NPCAuraKind): number {
    switch (kind) {
      case 'warm_gold':
        return 0xffd166;
      case 'prickly_crimson':
        return 0xe64545;
      case 'deceptive_violet':
        return 0x9e62ea;
    }
  }

  private createFallbackCircleTexture(): THREE.CanvasTexture {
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
