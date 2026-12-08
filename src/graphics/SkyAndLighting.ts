import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Vec3, ZoneAtmosphere } from '../types/game';

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunColor;
  uniform float uWarmth;

  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += amp * valueNoise(p);
      p = rot * p * 2.02 + vec2(13.1, 7.7);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float up = clamp(dir.y, 0.0, 1.0);

    // Golden-hour gradient from warm horizon to serene upper sky
    float horizonFactor = pow(max(1.0 - up, 1e-4), 2.2);
    vec3 midSky = mix(uZenithColor, uHorizonColor, 0.42);
    vec3 sky = mix(midSky, uZenithColor, smoothstep(0.18, 0.88, up));
    sky = mix(sky, uHorizonColor, horizonFactor);

    // Sun azimuth warm glow near horizon
    float sunDot = max(dot(dir, normalize(uSunDir)), 1e-4);
    float horizonGlow = pow(max(sunDot, 1e-4), 3.0) * (0.42 + 0.58 * horizonFactor);
    sky += uSunColor * horizonGlow * (0.35 + 0.25 * uWarmth);

    // Solar disc & soft halo
    float sunHalo = pow(max(sunDot, 1e-4), 14.0) * 0.55 + pow(max(sunDot, 1e-4), 90.0) * 0.9;
    float sunDisc = smoothstep(0.9972, 0.9988, sunDot);
    sky += uSunColor * sunHalo;
    sky += vec3(1.0, 0.96, 0.86) * sunDisc * 2.1;

    // Procedural fBm drifting golden-hour clouds above horizon
    if (dir.y > 0.02) {
      vec2 cloudUv = dir.xz / (dir.y + 0.22);
      cloudUv *= 1.15;
      cloudUv += vec2(uTime * 0.012, uTime * 0.005);
      float n1 = fbm(cloudUv);
      float n2 = fbm(cloudUv * 1.9 - vec2(uTime * 0.007, 0.0));
      float density = smoothstep(0.47, 0.78, n1 * 0.68 + n2 * 0.32);
      float cloudFade = smoothstep(0.02, 0.22, dir.y) * (1.0 - smoothstep(0.75, 0.99, dir.y));

      vec3 cloudBase = mix(vec3(1.0, 0.92, 0.84), uSunColor * 1.08, 0.35 + 0.45 * pow(max(sunDot, 1e-4), 2.0));
      vec3 cloudRim = vec3(1.0, 0.82, 0.60) * pow(max(sunDot, 1e-4), 4.0) * 0.55;
      sky = mix(sky, cloudBase + cloudRim, density * cloudFade * 0.62);
    }

    // Soft warm mist below horizon
    if (dir.y < 0.0) {
      sky = mix(uHorizonColor, uHorizonColor * 0.68, clamp(-dir.y * 3.0, 0.0, 1.0));
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

const SHADOW_FRUSTUM_HALF = 24;
const SHADOW_MAP_SIZE = 2048;

export class SkyAndLighting {
  private readonly scene: THREE.Scene;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly skyMesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly skyUniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uZenithColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uWarmth: { value: number };
  };

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly fog: THREE.FogExp2;

  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;
  private activeCamera: THREE.Camera | null = null;

  private readonly sunDir = new THREE.Vector3(0.62, 0.42, -0.66).normalize();
  private readonly sunRight = new THREE.Vector3();
  private readonly sunUp = new THREE.Vector3();
  private readonly tempVec = new THREE.Vector3();

  private readonly targetFogColor = new THREE.Color(0xf6d8b4);
  private readonly targetSunColor = new THREE.Color(0xffdfa8);
  private readonly targetAmbientColor = new THREE.Color(0xb8c8e8);
  private readonly scratchColor = new THREE.Color();
  private targetFogDensity = 0.0085;
  private targetSunIntensity = 1.85;
  private targetAmbientIntensity = 0.82;
  private targetLanternGlow = 0.4;
  private currentLanternGlow = 0.4;

  private readonly sortedAtmospheres: ZoneAtmosphere[] = [];

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, camera?: THREE.Camera) {
    this.scene = scene;
    this.renderer = renderer;

    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    // Precompute orthonormal light-space basis for texel-snapped shadows
    const worldUp = new THREE.Vector3(0, 1, 0);
    this.sunRight.crossVectors(worldUp, this.sunDir).normalize();
    this.sunUp.crossVectors(this.sunDir, this.sunRight).normalize();

    // Custom GLSL Golden-Hour Sky Dome
    this.skyUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: this.sunDir.clone() },
      uZenithColor: { value: new THREE.Color(0x6e92c4) },
      uHorizonColor: { value: new THREE.Color(0xf9c892) },
      uSunColor: { value: new THREE.Color(0xffe0a3) },
      uWarmth: { value: 0.5 },
    };

    const skyGeo = new THREE.SphereGeometry(280, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -10;
    this.scene.add(this.skyMesh);

    // Hemisphere fill light
    this.hemiLight = new THREE.HemisphereLight(0xc8daf6, 0x8d7252, this.targetAmbientIntensity);
    this.scene.add(this.hemiLight);

    // Main golden-hour shadow-casting sun light
    this.sunLight = new THREE.DirectionalLight(0xffdfa8, this.targetSunIntensity);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 120;
    this.sunLight.shadow.camera.left = -SHADOW_FRUSTUM_HALF;
    this.sunLight.shadow.camera.right = SHADOW_FRUSTUM_HALF;
    this.sunLight.shadow.camera.top = SHADOW_FRUSTUM_HALF;
    this.sunLight.shadow.camera.bottom = -SHADOW_FRUSTUM_HALF;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.025;
    this.sunLight.position.copy(this.sunDir).multiplyScalar(55);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Exponential golden-hour mist
    this.fog = new THREE.FogExp2(this.targetFogColor.getHex(), this.targetFogDensity);
    this.scene.fog = this.fog;

    if (camera) {
      this.initComposer(camera);
    }
  }

  public setCamera(camera: THREE.Camera): void {
    if (!this.composer) {
      this.initComposer(camera);
    } else if (this.renderPass) {
      this.activeCamera = camera;
      this.renderPass.camera = camera;
    }
  }

  private initComposer(camera: THREE.Camera): void {
    this.activeCamera = camera;
    const size = this.renderer.getSize(new THREE.Vector2());
    const width = Math.max(1, size.x);
    const height = Math.max(1, size.y);

    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);

    this.renderPass = new RenderPass(this.scene, camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.34, // subtle warm bloom strength
      0.55, // cozy soft radius
      0.83  // threshold so sunlit highlights, lanterns, fireflies & wisps glow gently
    );
    this.outputPass = new OutputPass();

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
  }

  public update(
    dt: number,
    elapsed: number,
    kittenPos: Vec3,
    currentX: number,
    atmospheres: readonly ZoneAtmosphere[]
  ): void {
    this.skyUniforms.uTime.value = elapsed;
    this.skyMesh.position.set(kittenPos.x, 0, kittenPos.z);

    // Smoothly interpolate zone atmosphere based on currentX
    if (atmospheres.length > 0) {
      this.computeBlendedAtmosphere(currentX, atmospheres);
    }

    const blend = 1 - Math.exp(-Math.max(0.001, dt) * 3.2);
    this.fog.color.lerp(this.targetFogColor, blend);
    this.fog.density += (this.targetFogDensity - this.fog.density) * blend;

    this.sunLight.color.lerp(this.targetSunColor, blend);
    this.sunLight.intensity += (this.targetSunIntensity - this.sunLight.intensity) * blend;

    this.hemiLight.color.lerp(this.targetAmbientColor, blend);
    this.hemiLight.intensity += (this.targetAmbientIntensity - this.hemiLight.intensity) * blend;

    this.currentLanternGlow += (this.targetLanternGlow - this.currentLanternGlow) * blend;

    // Subtle sky mood alignment with zone warmth
    this.skyUniforms.uHorizonColor.value.lerp(this.targetFogColor, blend * 0.45);
    this.skyUniforms.uSunColor.value.lerp(this.targetSunColor, blend * 0.6);
    this.skyUniforms.uWarmth.value = THREE.MathUtils.clamp(this.currentLanternGlow, 0.1, 1.5);

    // Texel-snapped shadow frustum tracking Mochi
    const worldUnitsPerTexel = (SHADOW_FRUSTUM_HALF * 2) / SHADOW_MAP_SIZE;
    this.tempVec.set(kittenPos.x, kittenPos.y, kittenPos.z);
    const projRight = this.tempVec.dot(this.sunRight);
    const projUp = this.tempVec.dot(this.sunUp);
    const projFwd = this.tempVec.dot(this.sunDir);

    const snappedRight = Math.round(projRight / worldUnitsPerTexel) * worldUnitsPerTexel;
    const snappedUp = Math.round(projUp / worldUnitsPerTexel) * worldUnitsPerTexel;

    this.sunLight.target.position
      .set(0, 0, 0)
      .addScaledVector(this.sunRight, snappedRight)
      .addScaledVector(this.sunUp, snappedUp)
      .addScaledVector(this.sunDir, projFwd);
    this.sunLight.target.updateMatrixWorld();

    this.sunLight.position
      .copy(this.sunLight.target.position)
      .addScaledVector(this.sunDir, 55);
  }

  private computeBlendedAtmosphere(
    currentX: number,
    atmospheres: readonly ZoneAtmosphere[]
  ): void {
    this.sortedAtmospheres.length = 0;
    for (let i = 0; i < atmospheres.length; i++) {
      this.sortedAtmospheres.push(atmospheres[i]);
    }
    this.sortedAtmospheres.sort((a, b) => a.xCenter - b.xCenter);

    const count = this.sortedAtmospheres.length;
    if (count === 1 || currentX <= this.sortedAtmospheres[0].xCenter) {
      this.applyTargetAtmosphere(this.sortedAtmospheres[0], this.sortedAtmospheres[0], 0);
      return;
    }
    const last = this.sortedAtmospheres[count - 1];
    if (currentX >= last.xCenter) {
      this.applyTargetAtmosphere(last, last, 0);
      return;
    }

    for (let i = 0; i < count - 1; i++) {
      const a = this.sortedAtmospheres[i];
      const b = this.sortedAtmospheres[i + 1];
      if (currentX >= a.xCenter && currentX <= b.xCenter) {
        const span = Math.max(0.0001, b.xCenter - a.xCenter);
        const linearT = THREE.MathUtils.clamp((currentX - a.xCenter) / span, 0, 1);
        const smoothT = linearT * linearT * (3 - 2 * linearT);
        this.applyTargetAtmosphere(a, b, smoothT);
        return;
      }
    }
  }

  private applyTargetAtmosphere(a: ZoneAtmosphere, b: ZoneAtmosphere, t: number): void {
    this.scratchColor.setHex(b.fogColor);
    this.targetFogColor.setHex(a.fogColor).lerp(this.scratchColor, t);
    this.scratchColor.setHex(b.sunColor);
    this.targetSunColor.setHex(a.sunColor).lerp(this.scratchColor, t);
    this.scratchColor.setHex(b.ambientColor);
    this.targetAmbientColor.setHex(a.ambientColor).lerp(this.scratchColor, t);

    this.targetFogDensity = THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, t);
    this.targetSunIntensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t);
    this.targetAmbientIntensity = THREE.MathUtils.lerp(a.ambientIntensity, b.ambientIntensity, t);
    this.targetLanternGlow = THREE.MathUtils.lerp(a.lanternGlow, b.lanternGlow, t);
  }

  public getLanternGlow(): number {
    return this.currentLanternGlow;
  }

  public resize(width: number, height: number): void {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    const pixelRatio = this.renderer.getPixelRatio();
    if (this.composer) {
      this.composer.setPixelRatio(pixelRatio);
      this.composer.setSize(safeW, safeH);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(safeW * pixelRatio, safeH * pixelRatio);
    }
  }

  public render(camera?: THREE.Camera): void {
    if (camera) {
      this.setCamera(camera);
    }
    if (this.composer && this.activeCamera) {
      this.composer.render();
    } else if (this.activeCamera) {
      this.renderer.render(this.scene, this.activeCamera);
    }
  }

  public dispose(): void {
    this.skyMesh.geometry.dispose();
    this.skyMesh.material.dispose();
    this.scene.remove(this.skyMesh);
    this.scene.remove(this.hemiLight);
    this.scene.remove(this.sunLight);
    this.scene.remove(this.sunLight.target);
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
    }
    if (this.bloomPass) {
      this.bloomPass.dispose();
    }
    if (this.outputPass) {
      this.outputPass.dispose();
    }
    if (this.composer) {
      this.composer.dispose();
    }
    this.composer = null;
    this.renderPass = null;
    this.bloomPass = null;
    this.outputPass = null;
  }
}
