export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type ZoneId = 'backyard' | 'park' | 'market' | 'courtyard';

export type SurfaceType = 'grass' | 'stone' | 'wood' | 'water' | 'fabric' | 'dirt';

export type ColliderTag =
  | 'ground'
  | 'wall'
  | 'platform'
  | 'bench'
  | 'table'
  | 'gate'
  | 'fence'
  | 'step';

export interface ColliderBox {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  surface: SurfaceType;
  tag: ColliderTag;
  active: boolean;
  gateId?: string;
  zone?: ZoneId;
}

export interface HidingSpot {
  id: string;
  kind: 'bush' | 'bench' | 'table';
  center: Vec3;
  halfExtents: Vec3;
  requiresCrouch: boolean;
  zone: ZoneId;
}

export interface WaterHazard {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  surfaceY: number;
  safeRespawn: Vec3;
}

export interface GateDef {
  id: string;
  zone: ZoneId;
  position: Vec3;
  size: Vec3;
  hingeSide: 'left' | 'right' | 'slide';
  kind: 'picket_gate' | 'bakery_door' | 'vine_trellis';
  colliderId: string;
}

export interface CheckpointDef {
  id: string;
  zone: ZoneId;
  position: Vec3;
  facingYaw: number;
  label: string;
}

export type TreatType = 'milk' | 'fish' | 'pastry' | 'catnip';

export interface TreatDef {
  id: string;
  type: TreatType;
  zone: ZoneId;
  position: Vec3;
  healAmount: number;
  speedBoostSeconds?: number;
  grantedByNpcId?: string;
}

export type NPCDisposition = 'kind' | 'obvious_meanie' | 'disguised_meanie';

export type NPCAuraKind = 'warm_gold' | 'prickly_crimson' | 'deceptive_violet';

export type NPCState =
  | 'IdleOrPatrol'
  | 'ReactToMeow'
  | 'Lure'
  | 'FriendlyReward'
  | 'AlertChase'
  | 'BetrayAndChase'
  | 'SearchAndCooldown'
  | 'HappyIdle';

export type NPCPropType =
  | 'none'
  | 'watering_can'
  | 'fish_bucket'
  | 'whisk'
  | 'yarn_ball'
  | 'trowel'
  | 'broom'
  | 'spray_bottle'
  | 'net';

export interface NPCAppearance {
  shirtColor: number;
  pantsColor: number;
  hairColor: number;
  skinColor: number;
  hatType: 'sunhat' | 'beanie' | 'chef' | 'cap' | 'none';
  accessory: 'apron' | 'coat' | 'vest' | 'none';
}

export interface NPCSpec {
  id: string;
  name: string;
  zone: ZoneId;
  disposition: NPCDisposition;
  spawnPos: Vec3;
  patrolPoints: Vec3[];
  facingYaw: number;
  heldProp: NPCPropType;
  hiddenProp: NPCPropType;
  visionRange: number;
  visionAngleDeg: number;
  patrolSpeed: number;
  chaseSpeed: number;
  unlocksGateId?: string;
  rewardTreat?: TreatType;
  distractTargetNpcId?: string;
  distractTargetPos?: Vec3;
  appearance: NPCAppearance;
}

export interface NPCStateSnapshot {
  id: string;
  name: string;
  disposition: NPCDisposition;
  state: NPCState;
  position: Vec3;
  facingYaw: number;
  stateTimer: number;
  trustResolved: boolean;
  outsmarted: boolean;
  distractedByYarn: boolean;
  distanceToKitten: number;
  canInteractTrust: boolean;
  auraKind: NPCAuraKind;
}

export type KittenAction =
  | 'idle'
  | 'walk'
  | 'run'
  | 'crouch_idle'
  | 'crouch_walk'
  | 'jump'
  | 'fall'
  | 'meow'
  | 'nuzzle'
  | 'sniff'
  | 'hurt';

export interface KittenState {
  position: Vec3;
  velocity: Vec3;
  yaw: number;
  grounded: boolean;
  crouching: boolean;
  hidden: boolean;
  sniffing: boolean;
  action: KittenAction;
  surface: SurfaceType;
  courageHearts: number;
  maxHearts: number;
  invulnerableTimer: number;
  speedBoostTimer: number;
  coyoteTimer: number;
  jumpBufferTimer: number;
  meowTimer: number;
  nuzzleTimer: number;
  activeCheckpointId: string;
  currentZone: ZoneId;
}

export type GamePhase = 'title' | 'playing' | 'paused' | 'reunion' | 'summary';

export interface GameStats {
  elapsedSeconds: number;
  courageHearts: number;
  maxHearts: number;
  kindFriendsMade: number;
  totalKindFriends: number;
  meaniesOutsmarted: number;
  totalMeanies: number;
  treatsFound: number;
  totalTreats: number;
}

export interface ZoneAtmosphere {
  id: ZoneId;
  displayName: string;
  xCenter: number;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  ambientColor: number;
  ambientIntensity: number;
  lanternGlow: number;
}

export interface AudioSettings {
  masterMuted: boolean;
  bgmEnabled: boolean;
  sfxEnabled: boolean;
  volume: number;
}

export interface InputSnapshot {
  moveX: number;
  moveZ: number;
  jumpPressed: boolean;
  jumpHeld: boolean;
  crouchHeld: boolean;
  meowPressed: boolean;
  trustPressed: boolean;
  sniffHeld: boolean;
  pausePressed: boolean;
  cameraDeltaYaw: number;
  cameraDeltaPitch: number;
  cameraZoomDelta: number;
  pointerLocked: boolean;
}

export interface InteractionPrompt {
  text: string;
  keyBadge?: string;
  subtext?: string;
}

export interface HUDState {
  phase: GamePhase;
  zoneName: string;
  courageHearts: number;
  maxHearts: number;
  sniffing: boolean;
  hidden: boolean;
  speedBoostActive: boolean;
  prompt: InteractionPrompt | null;
  toastMessage: string | null;
  stats: GameStats;
  audio: AudioSettings;
  fps: number;
}

export interface KittenUpdateEvents {
  jumped: boolean;
  landed: boolean;
  landSurface: SurfaceType;
  stepTriggered: boolean;
  meowed: boolean;
  trustPressed: boolean;
  enteredBushId: string | null;
  fellInWater: WaterHazard | null;
  respawnedAtCheckpoint: boolean;
}

export interface NPCEventResult {
  reactedToMeow: boolean;
  kindReward: boolean;
  unlockGateId?: string;
  rewardTreat?: TreatType;
  distractTargetNpcId?: string;
  distractTargetPos?: Vec3;
  betrayed: boolean;
  startedChase: boolean;
  attackHit: boolean;
  attackProp?: NPCPropType;
  escapedChase: boolean;
}

export interface PawsDebugAPI {
  getPhase: () => GamePhase;
  getState: () => KittenState;
  getStats: () => GameStats;
  getNPCs: () => NPCStateSnapshot[];
  getFPS: () => number;
  teleportTo: (x: number, y: number, z: number) => void;
  triggerMeow: () => void;
  triggerTrust: () => void;
  setSniffing: (on: boolean | null) => void;
  forceReunion: () => void;
}

declare global {
  interface Window {
    __PAWS_DEBUG__?: PawsDebugAPI;
  }
}
