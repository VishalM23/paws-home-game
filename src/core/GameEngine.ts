import * as THREE from 'three';
import { AudioEngine } from '../audio/AudioEngine';
import { HumanNPC } from '../entities/HumanNPC';
import { KittenController } from '../entities/KittenController';
import { WorldInteractables } from '../entities/WorldInteractables';
import { HumanModel } from '../graphics/HumanModel';
import { KittenModel } from '../graphics/KittenModel';
import { MommyModel } from '../graphics/MommyModel';
import { ParticleSystem } from '../graphics/ParticleSystem';
import { ProceduralTextures } from '../graphics/ProceduralTextures';
import { SkyAndLighting } from '../graphics/SkyAndLighting';
import type {
  GamePhase,
  GameStats,
  HUDState,
  InteractionPrompt,
  KittenState,
  NPCStateSnapshot,
  PawsDebugAPI,
  Vec3,
} from '../types/game';
import { HUDManager } from '../ui/HUDManager';
import {
  CHECKPOINTS,
  GATES,
  HIDING_SPOTS,
  KITTEN_SPAWN,
  MOMMY_POSITION,
  NPC_SPECS,
  TREATS,
  WATER_HAZARDS,
  WORLD_BOUNDS,
  WORLD_COLLIDERS,
  ZONE_ATMOSPHERES,
} from '../world/LevelData';
import { WorldBuilder } from '../world/WorldBuilder';
import { CameraController } from './CameraController';
import { InputManager } from './InputManager';
import { PhysicsWorld } from './PhysicsWorld';

const REUNION_TRIGGER_DISTANCE = 2.3;
const REUNION_DURATION_SECONDS = 4.8;
const MOMMY_ECHO_DELAY_SECONDS = 0.32;
const DEFAULT_FACING_YAW = Math.PI * 0.5;

interface PendingEcho {
  remaining: number;
  pan: number;
  distance: number;
}

interface NPCRecord {
  id: string;
  spec: (typeof NPC_SPECS)[number];
  ai: HumanNPC;
  model: HumanModel;
}

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;

  private readonly input: InputManager;
  private readonly physics: PhysicsWorld;
  private readonly cameraController: CameraController;

  private readonly textures: ProceduralTextures;
  private readonly skyAndLighting: SkyAndLighting;
  private readonly kittenModel: KittenModel;
  private readonly mommyModel: MommyModel;
  private readonly particleSystem: ParticleSystem;
  private readonly worldBuilder: WorldBuilder;
  private readonly worldInteractables: WorldInteractables;

  private readonly kittenController: KittenController;
  private readonly npcs: NPCRecord[] = [];

  private readonly audio: AudioEngine;
  private readonly hud: HUDManager;

  private phase: GamePhase = 'title';
  private elapsedSeconds = 0;
  private totalTime = 0;
  private reunionElapsed = 0;
  private reunionHeartTimer = 0;
  private treatsFoundCount = 0;
  private mommyEarPerkPending = false;

  private toastMessage: string | null = null;
  private toastTimer = 0;

  private readonly pendingEchoes: PendingEcho[] = [];
  private debugSniffOverride: boolean | null = null;
  private debugMeowPending = false;
  private debugTrustPending = false;

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private fps = 60;
  private disposed = false;

  constructor(container: HTMLElement) {
    this.container = container;

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(56, width / height, 0.1, 420);

    this.input = new InputManager(this.renderer.domElement);
    this.physics = new PhysicsWorld(
      WORLD_COLLIDERS,
      HIDING_SPOTS,
      WATER_HAZARDS,
      WORLD_BOUNDS.minX,
      WORLD_BOUNDS.maxX,
      WORLD_BOUNDS.minZ,
      WORLD_BOUNDS.maxZ
    );
    this.cameraController = new CameraController(this.camera);

    this.textures = new ProceduralTextures();
    this.skyAndLighting = new SkyAndLighting(this.scene, this.renderer, this.camera);
    this.skyAndLighting.setCamera(this.camera);

    this.worldBuilder = new WorldBuilder(this.scene, this.textures);
    this.worldInteractables = new WorldInteractables(this.scene);
    this.particleSystem = new ParticleSystem(this.scene, this.textures);

    this.kittenModel = new KittenModel(this.textures);
    this.scene.add(this.kittenModel.group);

    this.mommyModel = new MommyModel(this.textures);
    this.mommyModel.group.position.set(MOMMY_POSITION.x, 0.45, MOMMY_POSITION.z);
    this.mommyModel.group.rotation.y = -Math.PI * 0.5;
    this.scene.add(this.mommyModel.group);

    this.kittenController = new KittenController(CHECKPOINTS[0]);
    this.kittenController.respawnAt(KITTEN_SPAWN, DEFAULT_FACING_YAW, true);

    for (const spec of NPC_SPECS) {
      const ai = new HumanNPC(spec);
      const model = new HumanModel(spec, this.textures);
      this.scene.add(model.group);
      this.npcs.push({ id: spec.id, spec, ai, model });
    }

    this.audio = new AudioEngine();
    this.hud = new HUDManager(
      this.container,
      this.audio.getSettings(),
      this.input.isPointerLockEnabled(),
      {
        onStartGame: () => this.startGame(),
        onResumeGame: () => this.resumeGame(),
        onPauseGame: () => this.pauseGame(),
        onRestartGame: () => this.restartJourney(),
        onAudioSettingsChange: (partial) => this.audio.setSettings(partial),
        onPointerLockChange: (enabled) => {
          this.input.setPointerLockEnabled(enabled);
          this.hud.setPointerLockEnabled(enabled);
        },
      }
    );

    window.addEventListener('resize', this.onResize);
    this.installDebugAPI();

    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public startGame(): void {
    this.audio.unlock();
    if (this.phase === 'title') {
      this.phase = 'playing';
      this.showToast('Follow Mommy’s golden scent east across the neighborhood!', 4.2);
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
    }
  }

  public pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.exitPointerLockIfActive();
  }

  public resumeGame(): void {
    this.audio.unlock();
    if (this.phase === 'paused') {
      this.phase = 'playing';
    }
  }

  public restartJourney(): void {
    this.audio.unlock();

    this.kittenController.reset(CHECKPOINTS[0]);
    this.kittenController.respawnAt(KITTEN_SPAWN, DEFAULT_FACING_YAW, true);

    for (const npc of this.npcs) {
      npc.ai.reset();
    }

    this.worldInteractables.reset();
    for (const gate of GATES) {
      this.physics.setGateActive(gate.id, true);
    }

    this.cameraController.reset(DEFAULT_FACING_YAW);
    this.elapsedSeconds = 0;
    this.reunionElapsed = 0;
    this.reunionHeartTimer = 0;
    this.treatsFoundCount = 0;
    this.mommyEarPerkPending = false;
    this.pendingEchoes.length = 0;
    this.debugMeowPending = false;
    this.debugTrustPending = false;
    this.phase = 'playing';
    this.showToast('New journey begun! Press E to Meow, Shift to Sniff.', 3.8);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    window.removeEventListener('resize', this.onResize);
    if (typeof window !== 'undefined' && window.__PAWS_DEBUG__) {
      delete window.__PAWS_DEBUG__;
    }

    this.hud.dispose();
    this.audio.dispose();
    this.input.dispose();

    this.kittenModel.dispose();
    this.mommyModel.dispose();
    for (const npc of this.npcs) {
      npc.model.dispose();
    }
    this.particleSystem.dispose();
    this.worldInteractables.dispose();
    this.worldBuilder.dispose();
    this.textures.dispose();
    this.skyAndLighting.dispose();

    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private readonly onResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.skyAndLighting.resize(width, height);
  };

  private readonly loop = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = (nowMs - this.lastFrameMs) / 1000;
    this.lastFrameMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (rawDt > 0.0005) {
      const instantFps = Math.min(240, 1 / rawDt);
      this.fps = this.fps * 0.9 + instantFps * 0.1;
    }

    this.totalTime += dt;
    this.tick(dt);
  };

  private tick(dt: number): void {
    const input = this.input.poll();

    if (input.pausePressed) {
      if (this.phase === 'playing') {
        this.pauseGame();
      } else if (this.phase === 'paused') {
        this.resumeGame();
      }
    }

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastTimer = 0;
        this.toastMessage = null;
      }
    }

    let chaseIntensity = 0;
    let prompt: InteractionPrompt | null = null;
    let state = this.kittenController.getState();

    if (this.phase === 'playing') {
      this.elapsedSeconds += dt;

      if (this.debugSniffOverride !== null) {
        input.sniffHeld = this.debugSniffOverride;
      }
      if (this.debugMeowPending) {
        input.meowPressed = true;
        this.debugMeowPending = false;
      }
      if (this.debugTrustPending) {
        input.trustPressed = true;
        this.debugTrustPending = false;
      }

      const prevHearts = state.courageHearts;
      const kEvents = this.kittenController.update(
        dt,
        input,
        this.cameraController.getYaw(),
        this.physics
      );
      state = this.kittenController.getState();

      // Handle KittenUpdateEvents
      if (kEvents.jumped) {
        this.audio.playPawTap(state.surface);
      }
      if (kEvents.landed) {
        this.audio.playPawTap(kEvents.landSurface);
        this.particleSystem.emitPawDust(state.position, kEvents.landSurface);
      }
      if (kEvents.stepTriggered) {
        this.audio.playPawTap(state.surface);
        this.particleSystem.emitPawDust(state.position, state.surface);
      }
      if (kEvents.enteredBushId) {
        this.worldBuilder.triggerBushRustle(kEvents.enteredBushId);
        this.particleSystem.emitBushLeaves(state.position);
      }
      if (kEvents.meowed) {
        this.handleKittenMeowed(state);
      }
      if (kEvents.fellInWater) {
        this.audio.playHazardSfx('splash');
        this.particleSystem.emitSplash(state.position);

        if (state.invulnerableTimer <= 0) {
          const preWaterHearts = state.courageHearts;
          this.kittenController.damage(1);
          state = this.kittenController.getState();
          if (preWaterHearts <= 1) {
            this.resetChasingNPCs();
            this.showToast('Splash! Back at the cozy cushion checkpoint.', 3.2);
          } else {
            this.kittenController.respawnAt(
              kEvents.fellInWater.safeRespawn,
              state.yaw,
              false
            );
            state = this.kittenController.getState();
            this.showToast('Splash! Hopped safely back onto the bank.', 2.4);
          }
        } else {
          this.kittenController.respawnAt(
            kEvents.fellInWater.safeRespawn,
            state.yaw,
            false
          );
          state = this.kittenController.getState();
        }
      }
      if (kEvents.respawnedAtCheckpoint && prevHearts > 0) {
        this.resetChasingNPCs();
        this.showToast('Back at the cozy cushion! Take a deep breath.', 3.2);
      }

      // Update delayed Mommy echo audio queue
      this.updatePendingEchoes(dt);

      // Determine the single closest NPC eligible for Trust (F)
      const snapshotsPre = this.npcs.map((n) => ({
        record: n,
        snap: n.ai.getSnapshot(state.position),
      }));

      let closestTrustId: string | null = null;
      let closestTrustDist = Infinity;
      let nearestPromptNpc: NPCStateSnapshot | null = null;
      let nearestNpcDist = 7.0;

      for (const { snap } of snapshotsPre) {
        if (snap.canInteractTrust && snap.distanceToKitten < closestTrustDist) {
          closestTrustDist = snap.distanceToKitten;
          closestTrustId = snap.id;
        }
        if (
          !snap.trustResolved &&
          snap.distanceToKitten < nearestNpcDist &&
          snap.state !== 'AlertChase' &&
          snap.state !== 'BetrayAndChase'
        ) {
          nearestNpcDist = snap.distanceToKitten;
          nearestPromptNpc = snap;
        }
      }

      // Step each NPC AI and handle NPCEventResult
      const updatedSnapshots: NPCStateSnapshot[] = [];
      for (const item of this.npcs) {
        const trustForThisNpc =
          kEvents.trustPressed && item.id === closestTrustId;
        const ev = item.ai.update(
          dt,
          state,
          kEvents.meowed,
          trustForThisNpc,
          this.physics
        );
        const snap = item.ai.getSnapshot(state.position);
        updatedSnapshots.push(snap);

        if (ev.kindReward) {
          this.audio.playChime('reward');
          this.audio.playPurr(1.5);
          this.particleSystem.emitHearts(snap.position, 10);

          if (ev.unlockGateId) {
            const opened = this.worldInteractables.openGate(
              ev.unlockGateId,
              this.physics
            );
            if (opened) {
              this.audio.playChime('gate');
            }
          }

          if (ev.rewardTreat) {
            const treatDef =
              TREATS.find((t) => t.grantedByNpcId === item.id) ??
              TREATS.find((t) => t.type === ev.rewardTreat);
            if (treatDef) {
              this.worldInteractables.spawnNpcTreat(treatDef);
            }
          }

          if (ev.distractTargetNpcId && ev.distractTargetPos) {
            this.worldInteractables.spawnYarnBall(
              snap.position,
              ev.distractTargetPos
            );
            const target = this.npcs.find(
              (n) => n.id === ev.distractTargetNpcId
            );
            target?.ai.distract(ev.distractTargetPos, 14);
            this.showToast(
              `${snap.name} tossed a yarn ball to distract the grumpy guard!`,
              3.5
            );
          } else {
            this.showToast(`${snap.name} welcomed Mochi with a treat!`, 3.2);
          }
        }

        if (ev.betrayed || ev.attackHit) {
          const awayDir: Vec3 = {
            x: state.position.x - snap.position.x,
            y: 0,
            z: state.position.z - snap.position.z,
          };

          if (ev.attackProp === 'spray_bottle') {
            this.audio.playHazardSfx('spray');
            this.particleSystem.emitWaterSpray(
              {
                x: snap.position.x,
                y: snap.position.y + 1.05,
                z: snap.position.z,
              },
              awayDir
            );
          } else if (ev.attackProp === 'net') {
            this.audio.playHazardSfx('net');
          } else {
            this.audio.playHazardSfx('grumble');
          }

          if (ev.attackHit) {
            const beforeDamageHearts =
              this.kittenController.getState().courageHearts;
            const applied = this.kittenController.damage(1, awayDir);
            state = this.kittenController.getState();
            if (applied && beforeDamageHearts <= 1) {
              this.resetChasingNPCs();
              this.showToast(
                'Back at the cozy cushion! Try sneaking or another route.',
                3.4
              );
            } else if (ev.betrayed) {
              this.showToast(
                `Watch out! ${snap.name} wasn’t friendly after all!`,
                3.0
              );
            }
          }
        } else if (ev.startedChase) {
          this.audio.playHazardSfx('grumble');
          this.showToast(`Run or hide! ${snap.name} spotted Mochi!`, 2.6);
        }

        if (ev.escapedChase) {
          this.showToast(`Outsmarted ${snap.name}!`, 2.4);
        }

        if (
          snap.state === 'AlertChase' ||
          snap.state === 'BetrayAndChase'
        ) {
          const distFactor = Math.max(0.25, 1 - snap.distanceToKitten / 14);
          chaseIntensity = Math.max(chaseIntensity, distFactor);
        }

        item.model.update(dt, snap, state.sniffing, this.totalTime);
      }

      // WorldInteractables update (gates, checkpoints, treats, yarn balls)
      const worldEvents = this.worldInteractables.update(
        dt,
        this.totalTime,
        state.position,
        state.activeCheckpointId
      );

      if (worldEvents.activatedCheckpoint) {
        this.kittenController.setCheckpoint(worldEvents.activatedCheckpoint);
        this.audio.playChime('checkpoint');
        this.showToast(
          `Checkpoint saved: ${worldEvents.activatedCheckpoint.label}`,
          2.8
        );
        state = this.kittenController.getState();
      }

      for (const treat of worldEvents.collectedTreats) {
        this.treatsFoundCount += 1;
        this.kittenController.heal(treat.healAmount);
        if (treat.speedBoostSeconds) {
          this.kittenController.applySpeedBoost(treat.speedBoostSeconds);
        }
        this.audio.playChime('treat');
        this.particleSystem.emitHearts(state.position, 6);
        const treatMsg = treat.speedBoostSeconds
          ? `Yummy ${treat.type}! Courage restored & speed boost!`
          : `Yummy ${treat.type}! Courage Heart restored!`;
        this.showToast(treatMsg, 2.8);
        state = this.kittenController.getState();
      }

      // Contextual prompt (strictly natural prompts, zero GOOD/BAD labels)
      if (closestTrustId) {
        const trustSnap = updatedSnapshots.find((s) => s.id === closestTrustId);
        if (trustSnap) {
          prompt = {
            keyBadge: 'F',
            text: `Trust & Nuzzle ${trustSnap.name}`,
            subtext: 'Or press E to Meow & watch their reaction first',
          };
        }
      } else if (nearestPromptNpc) {
        prompt = {
          keyBadge: 'E',
          text: `Meow near ${nearestPromptNpc.name}`,
          subtext: 'Hold Shift to Sniff their mood & hidden clues',
        };
      } else if (this.elapsedSeconds < 7.0) {
        prompt = {
          keyBadge: 'E',
          text: 'Press E to Meow',
          subtext: 'Hear Mommy’s echo & follow her golden scent trail',
        };
      }

      // Camera & models
      const horizSpeed = Math.hypot(state.velocity.x, state.velocity.z);
      this.cameraController.update(
        dt,
        state.position,
        state.yaw,
        input.moveX,
        input.moveZ,
        state.grounded,
        kEvents.landed,
        state.sniffing,
        state.speedBoostTimer > 0,
        input,
        this.physics
      );
      this.kittenModel.update(dt, state, horizSpeed);

      // Check Reunion trigger
      const distToMommy = Math.hypot(
        state.position.x - MOMMY_POSITION.x,
        state.position.y - MOMMY_POSITION.y,
        state.position.z - MOMMY_POSITION.z
      );
      if (distToMommy <= REUNION_TRIGGER_DISTANCE) {
        this.enterReunion();
      }
    } else if (this.phase === 'reunion') {
      this.reunionElapsed += dt;
      this.reunionHeartTimer -= dt;
      if (this.reunionHeartTimer <= 0) {
        this.reunionHeartTimer = 0.72;
        this.particleSystem.emitHearts(MOMMY_POSITION, 8);
      }

      this.cameraController.updateReunionOrbit(
        dt,
        MOMMY_POSITION,
        this.reunionElapsed
      );

      const nuzzleState: KittenState = {
        ...state,
        position: { x: MOMMY_POSITION.x - 0.85, y: 0.45, z: MOMMY_POSITION.z },
        yaw: Math.PI * 0.5,
        grounded: true,
        action: 'nuzzle',
        nuzzleTimer: 1.0,
        invulnerableTimer: 0,
      };
      this.kittenModel.update(dt, nuzzleState, 0);

      for (const item of this.npcs) {
        const snap = item.ai.getSnapshot(nuzzleState.position);
        item.model.update(dt, snap, false, this.totalTime);
      }

      if (this.reunionElapsed >= REUNION_DURATION_SECONDS) {
        this.phase = 'summary';
      }
    } else {
      // 'title', 'paused', or 'summary': gentle scenic view
      if (this.phase === 'title') {
        this.cameraController.update(
          dt,
          state.position,
          state.yaw,
          0,
          0,
          state.grounded,
          false,
          false,
          false,
          input,
          this.physics
        );
      } else if (this.phase === 'summary') {
        this.reunionElapsed += dt;
        this.cameraController.updateReunionOrbit(
          dt,
          MOMMY_POSITION,
          this.reunionElapsed
        );
      }
      this.kittenModel.update(dt, state, 0);
      for (const item of this.npcs) {
        const snap = item.ai.getSnapshot(state.position);
        item.model.update(dt, snap, false, this.totalTime);
      }
    }

    // Shared atmospheric, world, mommy, particle, audio, and HUD updates
    const activeState = this.kittenController.getState();
    this.skyAndLighting.update(
      dt,
      this.totalTime,
      activeState.position,
      activeState.position.x,
      ZONE_ATMOSPHERES
    );
    this.worldBuilder.update(
      dt,
      this.totalTime,
      activeState.position,
      this.skyAndLighting.getLanternGlow()
    );

    const earPerk = this.mommyEarPerkPending;
    this.mommyEarPerkPending = false;
    this.mommyModel.update(
      dt,
      this.totalTime,
      activeState.position,
      this.phase === 'reunion' || this.phase === 'summary',
      earPerk
    );

    this.particleSystem.update(
      dt,
      this.totalTime,
      activeState.position,
      MOMMY_POSITION,
      this.phase === 'playing' && activeState.sniffing
    );

    this.audio.update(
      dt,
      activeState.currentZone,
      chaseIntensity,
      this.phase === 'playing'
    );

    const hudState: HUDState = {
      phase: this.phase,
      zoneName: this.getZoneDisplayName(activeState.currentZone),
      courageHearts: activeState.courageHearts,
      maxHearts: activeState.maxHearts,
      sniffing: this.phase === 'playing' && activeState.sniffing,
      hidden: this.phase === 'playing' && activeState.hidden,
      speedBoostActive:
        this.phase === 'playing' && activeState.speedBoostTimer > 0,
      prompt,
      toastMessage: this.toastMessage,
      stats: this.computeStats(activeState),
      audio: this.audio.getSettings(),
      fps: this.fps,
    };
    this.hud.update(hudState);

    this.skyAndLighting.render(this.camera);
  }

  private handleKittenMeowed(state: KittenState): void {
    this.audio.playMeow();
    this.mommyEarPerkPending = true;
    this.particleSystem.emitMeowScentWisps(MOMMY_POSITION, state.position);

    const dx = MOMMY_POSITION.x - state.position.x;
    const dz = MOMMY_POSITION.z - state.position.z;
    const dist = Math.hypot(dx, dz);

    const { right } = this.cameraController.getForwardAndRightXZ();
    const pan =
      dist > 0.01
        ? Math.max(-1, Math.min(1, (dx * right.x + dz * right.z) / dist))
        : 0;

    this.pendingEchoes.push({
      remaining: MOMMY_ECHO_DELAY_SECONDS,
      pan,
      distance: dist,
    });
  }

  private updatePendingEchoes(dt: number): void {
    for (let i = this.pendingEchoes.length - 1; i >= 0; i--) {
      this.pendingEchoes[i].remaining -= dt;
      if (this.pendingEchoes[i].remaining <= 0) {
        const echo = this.pendingEchoes[i];
        this.pendingEchoes.splice(i, 1);
        this.audio.playMommyEcho(echo.pan, echo.distance);
      }
    }
  }

  private resetChasingNPCs(): void {
    for (const npc of this.npcs) {
      npc.ai.resetToPatrol();
    }
  }

  private enterReunion(): void {
    if (this.phase === 'reunion' || this.phase === 'summary') return;
    this.phase = 'reunion';
    this.reunionElapsed = 0;
    this.reunionHeartTimer = 0;
    this.toastMessage = null;
    this.toastTimer = 0;
    this.exitPointerLockIfActive();

    this.kittenController.respawnAt(
      { x: MOMMY_POSITION.x - 0.85, y: 0.45, z: MOMMY_POSITION.z },
      Math.PI * 0.5,
      false
    );
    this.audio.playChime('reunion');
    this.audio.playPurr(3.2);
    this.particleSystem.emitHearts(MOMMY_POSITION, 16);
  }

  private showToast(message: string, duration = 3.0): void {
    this.toastMessage = message;
    this.toastTimer = duration;
  }

  private getZoneDisplayName(zoneId: KittenState['currentZone']): string {
    const found = ZONE_ATMOSPHERES.find((z) => z.id === zoneId);
    return found ? found.displayName : 'Sunlit Backyard';
  }

  private computeStats(state = this.kittenController.getState()): GameStats {
    let kindFriendsMade = 0;
    let totalKindFriends = 0;
    let meaniesOutsmarted = 0;
    let totalMeanies = 0;

    for (const item of this.npcs) {
      const snap = item.ai.getSnapshot(state.position);
      if (item.spec.disposition === 'kind') {
        totalKindFriends += 1;
        if (snap.trustResolved) kindFriendsMade += 1;
      } else {
        totalMeanies += 1;
        if (snap.outsmarted) meaniesOutsmarted += 1;
      }
    }

    return {
      elapsedSeconds: this.elapsedSeconds,
      courageHearts: state.courageHearts,
      maxHearts: state.maxHearts,
      kindFriendsMade,
      totalKindFriends,
      meaniesOutsmarted,
      totalMeanies,
      treatsFound: this.treatsFoundCount,
      totalTreats: TREATS.length,
    };
  }

  private getNPCSnapshots(): NPCStateSnapshot[] {
    const pos = this.kittenController.getState().position;
    return this.npcs.map((n) => n.ai.getSnapshot(pos));
  }

  private exitPointerLockIfActive(): void {
    if (
      typeof document !== 'undefined' &&
      document.pointerLockElement === this.renderer.domElement
    ) {
      try {
        document.exitPointerLock?.();
      } catch {
        // Ignore browser pointer lock exit errors.
      }
    }
  }

  private installDebugAPI(): void {
    if (typeof window === 'undefined') return;
    const api: PawsDebugAPI = {
      getPhase: () => this.phase,
      getState: () => this.kittenController.getState(),
      getStats: () => this.computeStats(),
      getNPCs: () => this.getNPCSnapshots(),
      getFPS: () => Math.round(this.fps),
      teleportTo: (x: number, y: number, z: number) => {
        const yaw = this.kittenController.getState().yaw;
        this.kittenController.respawnAt({ x, y, z }, yaw, false);
        this.cameraController.reset(yaw);
      },
      triggerMeow: () => {
        this.debugMeowPending = true;
      },
      triggerTrust: () => {
        this.debugTrustPending = true;
      },
      setSniffing: (on: boolean | null) => {
        this.debugSniffOverride = on;
      },
      forceReunion: () => {
        if (this.phase === 'title' || this.phase === 'paused') {
          this.phase = 'playing';
        }
        this.enterReunion();
      },
    };
    window.__PAWS_DEBUG__ = api;
  }
}
