import { Box3, Color, Fog, PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { Material } from 'three';
import type { AssetManifest } from '../contracts/assets.ts';
import type { PlanetContentFile, PlanetId } from '../contracts/content.ts';
import type { FrameStats } from '../contracts/debug.ts';
import type { EventBus } from '../contracts/events.ts';
import type { CollisionProvider, PlanetSceneInstance } from '../contracts/planet-scene.ts';
import type { GameSessionSnapshot } from '../contracts/session.ts';
import { DEFAULT_PROXIMITY_RADIUS } from '../contracts/session.ts';
import type { WorldScreenBridge } from '../contracts/ui-bridge.ts';
import type { RuntimeSceneManager } from '../scenes/runtime/index.ts';
import { createCharacterWithFallback, CharacterLoader } from './characterLoader.ts';
import type { CharacterInstance } from './character.ts';
import { FrameStatsCollector } from './frameStats.ts';
import { KeyboardInput, NO_MOVE_INTENT } from './input.ts';
import { damp, shortestAngle, wrapAngle } from './math.ts';
import { NpcActor } from './npcActor.ts';
import { PlayerController } from './playerController.ts';
import { ProximitySystem } from './proximity.ts';
import { createRenderContext } from './renderContext.ts';
import { RobotLoader } from './robotLoader.ts';
import type { CameraPose } from './thirdPersonCamera.ts';
import { ThirdPersonCamera } from './thirdPersonCamera.ts';

const MAX_DELTA_SECONDS = 0.1;
const AVATAR_FALLBACK_COLORS: Readonly<Record<string, number>> = {
  'avatar-a': 0x3f7fbf,
  'avatar-b': 0xd9822b,
};
const NPC_HEAD_HEIGHT = 1.3;
const UPPER_VIEWPORT_RATIO = 0.6;
const UPPER_VIEWPORT_MAX_MARGIN_PX = 6;
const MAX_NPC_OVERLAP_RATIO = 0.15;
const LOS_CLEAR_THRESHOLD = 0.6;
const NON_OCCLUDING_LAYER = 30;
const MAX_CAMERA_PITCH_DEG = 35;
const AVATAR_WINDOW_MAX_Y_RATIO = 0.68;
const NPC_MIN_HEIGHT_RATIO = 0.1;
const NPC_HEAD_MIN_Y_RATIO = 0.15;
const SKY_BAND_NDC_Y = 0.72;
const SKY_CLEAR_DISTANCE = 120;
const SKY_CLEAR_MIN_HEIGHT = 0.6;
const SKY_SAMPLE_DISTANCES: readonly number[] = [10, 18, 30, 45, 65, 90, 120];
const FRAMING_REEVALUATE_FRAMES_FAILING = 1;
const CAMERA_SETTLE_POSITION_EPS = 0.1;
const CAMERA_SETTLE_ANGLE_EPS_DEG = 2.5;
const MAX_FALLBACK_FULL_EVALUATIONS = 2;
const MAX_PASSING_FULL_EVALUATIONS = 2;
const FRAME_PROFILE_LIMIT = 240;
const POSE_TIMING_LIMIT = 80;
const FRAMING_RETRY_MOVEMENT_THRESHOLD = 0.2;
const FRAMING_RETRY_COOLDOWN_SECONDS = 1.5;
const TELEPORT_NAV_CELL_SIZE = 0.5;
const TELEPORT_NAV_EXTRA_MARGIN = 6;
const TELEPORT_NAV_MAX_CELLS = 400_000;
const TELEPORT_SEGMENT_SAMPLE_STEP = 0.25;
const TELEPORT_EPS = 1e-4;
const FRAMING_SEGMENT_SAMPLE_COUNT = 4;
const FRAMING_NAV_PENALTY_OUTSIDE_WALKABLE = 8_000;
const FRAMING_NAV_PENALTY_UNREACHABLE = 6_000;
const FRAMING_NAV_PENALTY_LEVEL_BIAS = 3_600;
const FRAMING_NAV_PENALTY_SEGMENT_NPC = 5_200;
const FRAMING_NAV_PENALTY_SEGMENT_AVATAR = 3_200;

interface FramingSearchProfile {
  backOffsets: readonly number[];
  sideOffsets: readonly number[];
  heightOffsets: readonly number[];
  lookYOffsets: readonly number[];
  lookSideOffsets: readonly number[];
}

const FRAMING_SEARCH_PROFILES: readonly FramingSearchProfile[] = [
  {
    backOffsets: [1.1, 1.8, 2.7, 3.8],
    sideOffsets: [1.0, 1.8, 2.7, 3.5],
    heightOffsets: [1.4, 2.1, 3.0, 3.8],
    lookYOffsets: [-0.3, -0.05, 0.2],
    lookSideOffsets: [0.12, 0.34],
  },
];
const SKY_RAY_SAMPLE_X: readonly number[] = [-0.55, 0, 0.55];

interface ActiveScene {
  readonly planetId: PlanetId;
  readonly instance: PlanetSceneInstance;
  readonly npcActors: Map<string, NpcActor>;
  readonly occluders: Object3D[];
  teleportReachability: TeleportReachabilityGrid | null;
  teleportReachabilityBuilt: boolean;
}

interface TeleportReachabilityGrid {
  readonly cellSize: number;
  readonly minX: number;
  readonly minZ: number;
  readonly width: number;
  readonly height: number;
  readonly groundByCell: Float32Array;
  readonly walkableByCell: Uint8Array;
  readonly reachableByCell: Uint8Array;
}

interface ScreenProjection {
  x: number;
  y: number;
  visible: boolean;
}

interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
  area: number;
}

interface FramingLineOfSight {
  visiblePoints: number;
  totalPoints: number;
  clearRatio: number;
  headClear: boolean;
  clear: boolean;
}

interface FramePhaseSample {
  timestamp: number;
  totalMs: number;
  playerMs: number;
  npcMs: number;
  framingMs: number;
  proximityMs: number;
  cameraMs: number;
  sceneMs: number;
  renderMs: number;
  conversation: boolean;
}

interface DebugTimingSnapshot {
  framePhases: FramePhaseSample[];
  poseSelectionMs: number[];
}

interface FramingEvaluationOptions {
  skipOcclusionChecks?: boolean;
  cachedNpcBounds?: Box3;
  cachedAvatarBounds?: Box3;
}

interface QuickCandidateCache {
  passing: QuickPoseCandidate[];
  fallback: QuickPoseCandidate[];
}

interface ConversationPoseSelection {
  pose: CameraPose | null;
  report: FramingReport | null;
  passed: boolean;
  nextPhase: 'passing' | 'fallback';
  nextOffset: number;
  quickCandidates: QuickCandidateCache;
  bestSoFar: ScoredPoseCandidate | null;
  exhausted: boolean;
}

interface ScoredPoseCandidate {
  pose: CameraPose;
  report: FramingReport;
  score: number;
}

interface QuickPoseCandidate {
  pose: CameraPose;
  report: FramingReport;
  score: number;
}

interface CameraSettleState {
  settled: boolean;
  positionError: number;
  orientationErrorDeg: number;
}

interface ConversationFramingState {
  npcId: string;
  pose: CameraPose | null;
  passed: boolean;
  refreshInFrames: number;
  searchPhase: 'passing' | 'fallback';
  retryOffset: number;
  quickCandidates: QuickCandidateCache;
  bestSoFar: ScoredPoseCandidate | null;
  exhausted: boolean;
  searchAnchorPlayerX: number;
  searchAnchorPlayerZ: number;
  searchAnchorNpcX: number;
  searchAnchorNpcZ: number;
  nextSearchAllowedAt: number;
  repositioned: boolean;
  debugSettled: boolean;
}

export type DebugTeleportFailureReason =
  | 'scene-not-ready'
  | 'npc-not-found'
  | 'state-blocked'
  | 'no-valid-placement'
  | 'target-not-activated';

export interface DebugTeleportResult {
  ok: boolean;
  reason: DebugTeleportFailureReason | null;
  npcId: string;
  exploration: GameSessionSnapshot['exploration'] | null;
  activeNpcId: string | null;
  targetDistance: number | null;
  nearestOtherDistance: number | null;
}

export interface FramingReport {
  npcId: string;
  viewport: { width: number; height: number };
  npcHead: ScreenProjection | null;
  npcBodyCenter: ScreenProjection | null;
  avatarCenter: ScreenProjection | null;
  npcBodyBox: ScreenRect | null;
  avatarBox: ScreenRect | null;
  overlapArea: number;
  overlapRatio: number;
  cameraGroundClearance: number | null;
  cameraAboveGround: boolean;
  lineOfSightClear: boolean;
  lineOfSightFraction: number;
  lineOfSightHeadClear: boolean;
  pitchDeg: number;
  skyVisible: boolean;
  avatarAboveWindow: boolean;
  npcHeightRatio: number;
  npcLargeEnough: boolean;
  npcHeadBelowHud: boolean;
  cameraSettled: boolean;
  cameraPositionError: number;
  cameraOrientationErrorDeg: number;
  npcInUpper60: boolean;
  npcOnScreen: boolean;
  avatarOnScreen: boolean;
  passes: boolean;
}

export interface GameEngine {
  readonly bridge: WorldScreenBridge;
  frameStats(): FrameStats;
  teleport(x: number, z: number): void;
  teleportToNpc(npcId: string): DebugTeleportResult;
  worldReady(): boolean;
  playerPosition(): { x: number; z: number } | null;
  cameraPosition(): { x: number; y: number; z: number } | null;
  framingReport(npcId: string): FramingReport | null;
  settleCamera(): FramingReport | null;
  debugTimings(): DebugTimingSnapshot;
  dispose(): void;
}

export interface GameEngineOptions {
  container: HTMLElement;
  bus: EventBus;
  getSnapshot: () => GameSessionSnapshot;
  sceneManager: RuntimeSceneManager;
  planets: readonly PlanetContentFile[];
  manifest: AssetManifest;
}

function makeAssetUrl(path: string): string {
  const normalized = path.startsWith('/') ? path.slice(1) : path;
  return import.meta.env.BASE_URL + normalized;
}

function applyEnvironment(scene: PlanetSceneInstance, ctx: ReturnType<typeof createRenderContext>): void {
  const env = scene.environment;
  ctx.scene.background = new Color(env.background);
  ctx.scene.fog = env.fog ? new Fog(env.fog.color, env.fog.near, env.fog.far) : null;
  ctx.ambientLight.color.setHex(env.ambientLight.color);
  ctx.ambientLight.intensity = env.ambientLight.intensity;
  ctx.sunLight.color.setHex(env.sunLight.color);
  ctx.sunLight.intensity = env.sunLight.intensity;
  ctx.sunLight.position.set(env.sunLight.direction.x, env.sunLight.direction.y, env.sunLight.direction.z);
}

function lookYaw(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(toX - fromX, toZ - fromZ);
}

function groundAt(collision: CollisionProvider, x: number, z: number, fallback: number): number {
  const sampled = collision.groundHeight(x, z);
  return sampled == null ? fallback : sampled;
}

function teleportGridCellPosition(grid: TeleportReachabilityGrid, index: number): { x: number; z: number } {
  const i = index % grid.width;
  const j = Math.floor(index / grid.width);
  return {
    x: grid.minX + i * grid.cellSize,
    z: grid.minZ + j * grid.cellSize,
  };
}

function findNearbyTeleportCell(
  grid: TeleportReachabilityGrid,
  x: number,
  z: number,
  predicate: (index: number) => boolean,
): number | null {
  const centerI = Math.round((x - grid.minX) / grid.cellSize);
  const centerJ = Math.round((z - grid.minZ) / grid.cellSize);
  if (centerI < 0 || centerJ < 0 || centerI >= grid.width || centerJ >= grid.height) return null;

  const maxRadius = 2;
  let bestIndex = -1;
  let bestDist2 = Number.POSITIVE_INFINITY;
  for (let radius = 0; radius <= maxRadius; radius += 1) {
    const minI = Math.max(0, centerI - radius);
    const maxI = Math.min(grid.width - 1, centerI + radius);
    const minJ = Math.max(0, centerJ - radius);
    const maxJ = Math.min(grid.height - 1, centerJ + radius);
    for (let j = minJ; j <= maxJ; j += 1) {
      for (let i = minI; i <= maxI; i += 1) {
        if (radius > 0 && i > minI && i < maxI && j > minJ && j < maxJ) continue;
        const index = j * grid.width + i;
        if (!predicate(index)) continue;
        const nodeX = grid.minX + i * grid.cellSize;
        const nodeZ = grid.minZ + j * grid.cellSize;
        const dx = nodeX - x;
        const dz = nodeZ - z;
        const dist2 = dx * dx + dz * dz;
        if (dist2 < bestDist2 || (dist2 === bestDist2 && (bestIndex < 0 || index < bestIndex))) {
          bestDist2 = dist2;
          bestIndex = index;
        }
      }
    }
    if (bestIndex >= 0) return bestIndex;
  }
  return null;
}

function overlapArea(a: ScreenRect | null, b: ScreenRect | null): number {
  if (!a || !b) return 0;
  const left = Math.max(a.left, b.left);
  const right = Math.min(a.right, b.right);
  if (right <= left) return 0;
  const top = Math.max(a.top, b.top);
  const bottom = Math.min(a.bottom, b.bottom);
  if (bottom <= top) return 0;
  return (right - left) * (bottom - top);
}

export function createGameEngine(options: GameEngineOptions): GameEngine {
  const manifest = options.manifest;
  const planetsById = new Map<PlanetId, PlanetContentFile>();
  for (const planet of options.planets) {
    planetsById.set(planet.planet.id, planet);
  }

  const ctx = createRenderContext(options.container);
  const input = new KeyboardInput();
  const frameStats = new FrameStatsCollector(120);
  const proximity = new ProximitySystem(options.bus);
  const characterLoader = new CharacterLoader(makeAssetUrl(manifest.humanoidAnimations));
  const robotLoader = new RobotLoader(manifest.robotAnimations, manifest.robotVariants, makeAssetUrl);

  const bubbleWorld = new Vector3();
  const bubbleClip = new Vector3();
  const rayDirection = new Vector3();
  const raycaster = new Raycaster();
  const evalCamera = new PerspectiveCamera();
  const skyRayNdc = new Vector2();
  const boxA = new Box3();
  const boxB = new Box3();
  const boxCenter = new Vector3();
  const boxCorner = new Vector3();
  const projected = new Vector3();
  const losTargets = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const losNpcCenter = new Vector3();
  const settleTargetCamera = new Vector3();
  const settleTargetLook = new Vector3();
  const settleActualForward = new Vector3();
  const settleTargetForward = new Vector3();
  const searchNpcBounds = new Box3();
  const searchAvatarBounds = new Box3();
  const isDebugTimingEnabled =
    (import.meta.env.DEV || import.meta.env.VITE_E2E === '1') &&
    new URLSearchParams(window.location.search).has('debugtimings');
  const framePhases: FramePhaseSample[] = [];
  const poseSelectionTimings: number[] = [];


  let drawCalls = 0;
  let triangles = 0;

  let player: PlayerController | null = null;
  let cameraFollow: ThirdPersonCamera | null = null;
  let avatar: CharacterInstance | null = null;
  let avatarId: string | null = null;
  let activeScene: ActiveScene | null = null;
  let sceneElapsed = 0;
  let disposed = false;
  let loadToken = 0;
  let conversationFraming: ConversationFramingState | null = null;

  const appendFramePhase = (sample: FramePhaseSample): void => {
    framePhases.push(sample);
    if (framePhases.length > FRAME_PROFILE_LIMIT) framePhases.shift();
  };

  const appendPoseTiming = (valueMs: number): void => {
    poseSelectionTimings.push(valueMs);
    if (poseSelectionTimings.length > POSE_TIMING_LIMIT) poseSelectionTimings.shift();
  };

  const readDebugTimings = (): DebugTimingSnapshot => ({
    framePhases: framePhases.map((sample) => ({ ...sample })),
    poseSelectionMs: [...poseSelectionTimings],
  });

  const findAvatarEntry = (id: string | null) => {
    const fallback = manifest.avatars[0];
    if (!fallback) return null;
    if (!id) return fallback;
    return manifest.avatars.find((entry) => entry.id === id) ?? fallback;
  };

  const attachAvatar = async (targetAvatarId: string | null, token: number): Promise<void> => {
    if (!activeScene || !player) return;
    const entry = findAvatarEntry(targetAvatarId);
    if (!entry) return;
    if (avatar && avatarId === entry.id) return;

    if (avatar) {
      ctx.scene.remove(avatar.object);
      avatar.dispose?.();
      avatar = null;
    }

    const fallbackColor = AVATAR_FALLBACK_COLORS[entry.id] ?? 0x7087aa;
    const loaded = await createCharacterWithFallback(characterLoader, makeAssetUrl(entry.model), fallbackColor);
    if (disposed || token !== loadToken) {
      loaded.dispose?.();
      return;
    }

    avatar = loaded;
    avatarId = entry.id;
    ctx.scene.add(avatar.object);
    avatar.object.position.set(player.x, player.y, player.z);
    avatar.object.rotation.y = player.yaw;
  };

  const unloadScene = (): void => {
    if (!activeScene) return;

    for (const actor of activeScene.npcActors.values()) {
      ctx.scene.remove(actor.object);
      actor.dispose();
    }

    ctx.scene.remove(activeScene.instance.root);
    activeScene.instance.dispose();

    player = null;
    cameraFollow = null;
    activeScene = null;
    conversationFraming = null;
    proximity.reset();
  };

  const loadSceneForPlanet = async (planetId: PlanetId, selectedAvatarId: string | null): Promise<void> => {
    const content = planetsById.get(planetId);
    if (!content) return;

    loadToken += 1;
    const token = loadToken;
    unloadScene();

    const instance = await options.sceneManager.loadById(content.planet.environment.sceneModule, makeAssetUrl);
    if (disposed || token !== loadToken) {
      instance.dispose();
      return;
    }

    applyEnvironment(instance, ctx);
    ctx.scene.add(instance.root);

    player = new PlayerController(instance.collision);
    player.teleport(instance.playerSpawn.position.x, instance.playerSpawn.position.z, instance.playerSpawn.yaw);
    cameraFollow = new ThirdPersonCamera(ctx.camera, instance.collision);
    cameraFollow.snap(player);

    const npcActors = new Map<string, NpcActor>();

    for (const npc of content.npcs) {
      const spawn = instance.npcSpawns[npc.spawnId];
      if (!spawn) continue;
      const actor = await NpcActor.create({ npcId: npc.id, variantId: npc.appearanceVariant, robotLoader });
      if (disposed || token !== loadToken) {
        actor.dispose();
        continue;
      }
      const y = groundAt(instance.collision, spawn.position.x, spawn.position.z, spawn.position.y);
      actor.object.position.set(spawn.position.x, y, spawn.position.z);
      actor.object.rotation.y = spawn.yaw;
      ctx.scene.add(actor.object);
      npcActors.set(npc.id, actor);
    }

    if (disposed || token !== loadToken) {
      for (const actor of npcActors.values()) actor.dispose();
      instance.dispose();
      return;
    }

    activeScene = {
      planetId,
      instance,
      npcActors,
      occluders: collectOccluders(instance.root),
      teleportReachability: null,
      teleportReachabilityBuilt: false,
    };
    sceneElapsed = 0;
    conversationFraming = null;
    proximity.reset();

    await attachAvatar(selectedAvatarId, token);
    if (disposed || token !== loadToken) return;

    options.bus.emit('world/loaded', { planetId });
  };

  const onSessionChanged = ({ snapshot }: { snapshot: GameSessionSnapshot }): void => {
    if (snapshot.screen !== 'exploring' || !snapshot.planetId) {
      unloadScene();
      return;
    }

    if (!activeScene || activeScene.planetId !== snapshot.planetId) {
      void loadSceneForPlanet(snapshot.planetId, snapshot.avatarId);
      return;
    }

    if (snapshot.avatarId !== avatarId) {
      void attachAvatar(snapshot.avatarId, loadToken);
    }
  };

  const unsubscribe = options.bus.on('session/changed', onSessionChanged);

  const projectPoint = (world: Vector3, camera: PerspectiveCamera, width: number, height: number): ScreenProjection => {
    projected.copy(world).project(camera);
    return {
      x: (projected.x * 0.5 + 0.5) * width,
      y: (-projected.y * 0.5 + 0.5) * height,
      visible:
        projected.z >= -1 &&
        projected.z <= 1 &&
        projected.x >= -1 &&
        projected.x <= 1 &&
        projected.y >= -1 &&
        projected.y <= 1,
    };
  };

  const projectBounds = (box: Box3, camera: PerspectiveCamera, width: number, height: number): ScreenRect | null => {
    if (box.isEmpty()) return null;

    const min = box.min;
    const max = box.max;
    let left = Number.POSITIVE_INFINITY;
    let right = Number.NEGATIVE_INFINITY;
    let top = Number.POSITIVE_INFINITY;
    let bottom = Number.NEGATIVE_INFINITY;
    let any = false;

    for (const x of [min.x, max.x]) {
      for (const y of [min.y, max.y]) {
        for (const z of [min.z, max.z]) {
          boxCorner.set(x, y, z);
          projected.copy(boxCorner).project(camera);
          if (!Number.isFinite(projected.x) || !Number.isFinite(projected.y) || !Number.isFinite(projected.z)) continue;
          const sx = (projected.x * 0.5 + 0.5) * width;
          const sy = (-projected.y * 0.5 + 0.5) * height;
          left = Math.min(left, sx);
          right = Math.max(right, sx);
          top = Math.min(top, sy);
          bottom = Math.max(bottom, sy);
          any = true;
        }
      }
    }

    if (!any || right <= left || bottom <= top) return null;

    return {
      left,
      top,
      right,
      bottom,
      width: right - left,
      height: bottom - top,
      area: (right - left) * (bottom - top),
    };
  };

  const rayHits: ReturnType<Raycaster['intersectObject']> = [];

  const isDescendantOf = (object: Object3D, root: Object3D): boolean => {
    let node: Object3D | null = object;
    while (node) {
      if (node === root) return true;
      node = node.parent;
    }
    return false;
  };

  const materialOccludes = (material: Material | null | undefined): boolean => {
    if (!material) return true;
    const withVisible = material as Material & { visible?: boolean };
    if (withVisible.visible === false) return false;

    const withOpacity = material as Material & { transparent?: boolean; opacity?: number; depthWrite?: boolean };
    if (typeof withOpacity.opacity === 'number' && withOpacity.opacity <= 0.02) return false;
    if (withOpacity.transparent && typeof withOpacity.opacity === 'number' && withOpacity.opacity < 0.98) return false;
    if (withOpacity.transparent && withOpacity.depthWrite === false) return false;
    return true;
  };

  const objectOccludes = (object: Object3D): boolean => {
    if (object.userData?.nonOccluding === true) return false;
    if (object.layers.isEnabled(NON_OCCLUDING_LAYER)) return false;
    const renderable = object as Object3D & { material?: Material | Material[] };
    const material = renderable.material;
    if (!material) return true;
    if (Array.isArray(material)) return material.some((entry) => materialOccludes(entry));
    return materialOccludes(material);
  };

  const collectOccluders = (root: Object3D): Object3D[] => {
    const occluders: Object3D[] = [];
    root.traverse((node) => {
      if (!objectOccludes(node)) return;
      occluders.push(node);
    });
    return occluders;
  };

  const isOccludedByScene = (cameraPosition: Vector3, targetWorld: Vector3, npcRoot: Object3D): boolean => {
    if (!activeScene || !avatar) return true;
    rayDirection.copy(targetWorld).sub(cameraPosition);
    const distance = rayDirection.length();
    if (distance < 1e-3) return false;
    rayDirection.multiplyScalar(1 / distance);
    raycaster.set(cameraPosition, rayDirection);
    raycaster.near = 0.05;
    raycaster.far = Math.max(0.06, distance - 0.05);
    rayHits.length = 0;
    raycaster.intersectObjects(activeScene.occluders, false, rayHits);
    for (const hit of rayHits) {
      const object = hit.object;
      if (isDescendantOf(object, npcRoot)) continue;
      if (isDescendantOf(object, avatar.object)) continue;
      if (!objectOccludes(object)) continue;
      return true;
    }
    return false;
  };

  const sampleSkyVisibility = (camera: PerspectiveCamera): boolean => {
    if (!activeScene) return false;

    let clearRays = 0;
    for (const x of SKY_RAY_SAMPLE_X) {
      skyRayNdc.set(x, SKY_BAND_NDC_Y);
      raycaster.setFromCamera(skyRayNdc, camera);

      let rayBlocked = false;
      for (const distance of SKY_SAMPLE_DISTANCES) {
        if (distance > SKY_CLEAR_DISTANCE) break;
        const sampleX = camera.position.x + raycaster.ray.direction.x * distance;
        const sampleY = camera.position.y + raycaster.ray.direction.y * distance;
        const sampleZ = camera.position.z + raycaster.ray.direction.z * distance;
        const ground = activeScene.instance.collision.groundHeight(sampleX, sampleZ);
        if (ground != null && sampleY <= ground + SKY_CLEAR_MIN_HEIGHT) {
          rayBlocked = true;
          break;
        }
      }

      if (!rayBlocked) clearRays += 1;
    }

    return clearRays >= 2;
  };

  const sampleLineOfSight = (cameraPosition: Vector3, npcObject: Object3D, npcBounds?: Box3): FramingLineOfSight => {
    const bounds = npcBounds ?? boxA.setFromObject(npcObject);
    if (bounds.isEmpty()) {
      return { visiblePoints: 0, totalPoints: 0, clearRatio: 0, headClear: false, clear: false };
    }

    const min = bounds.min;
    const max = bounds.max;
    const height = Math.max(0.01, max.y - min.y);
    const width = Math.max(0.01, max.x - min.x);

    losNpcCenter.set((min.x + max.x) * 0.5, (min.y + max.y) * 0.5, (min.z + max.z) * 0.5);

    losTargets[0]!.set(losNpcCenter.x, max.y - height * 0.06, losNpcCenter.z); // head
    losTargets[1]!.set(losNpcCenter.x, min.y + height * 0.5, losNpcCenter.z); // center
    losTargets[2]!.set(min.x + width * 0.18, min.y + height * 0.7, losNpcCenter.z); // upper-left contour
    losTargets[3]!.set(max.x - width * 0.18, min.y + height * 0.7, losNpcCenter.z); // upper-right contour
    losTargets[4]!.set(min.x + width * 0.22, min.y + height * 0.32, losNpcCenter.z); // lower-left contour
    losTargets[5]!.set(max.x - width * 0.22, min.y + height * 0.32, losNpcCenter.z); // lower-right contour

    let visiblePoints = 0;
    const visibleMask = [false, false, false, false, false, false];
    let index = 0;
    for (const target of losTargets) {
      if (!isOccludedByScene(cameraPosition, target, npcObject)) {
        visiblePoints += 1;
        visibleMask[index] = true;
      }
      index += 1;
    }

    const totalPoints = losTargets.length;
    const clearRatio = totalPoints > 0 ? visiblePoints / totalPoints : 0;
    const topVisible = visibleMask[0] ?? false;
    const clear = clearRatio >= LOS_CLEAR_THRESHOLD && topVisible;
    return {
      visiblePoints,
      totalPoints,
      clearRatio,
      headClear: topVisible,
      clear,
    };
  };

  const buildFramingReportFromCamera = (
    npcId: string,
    camera: PerspectiveCamera,
    options: FramingEvaluationOptions = {},
  ): FramingReport | null => {
    const skipOcclusionChecks = options.skipOcclusionChecks === true;
    if (!activeScene || !avatar) return null;
    const npc = activeScene.npcActors.get(npcId);
    if (!npc) return null;
    camera.updateMatrixWorld(true);

    const width = ctx.renderer.domElement.clientWidth || ctx.renderer.domElement.width;
    const height = ctx.renderer.domElement.clientHeight || ctx.renderer.domElement.height;

    npc.object.updateWorldMatrix(true, false);
    avatar.object.updateWorldMatrix(true, false);

    bubbleWorld.setFromMatrixPosition(npc.object.matrixWorld);
    bubbleWorld.y += NPC_HEAD_HEIGHT;

    const npcHead = projectPoint(bubbleWorld, camera, width, height);
    const npcBounds = options.cachedNpcBounds ?? boxA.setFromObject(npc.object);
    const avatarBounds = options.cachedAvatarBounds ?? boxB.setFromObject(avatar.object);
    const npcBodyBox = projectBounds(npcBounds, camera, width, height);
    const avatarBox = projectBounds(avatarBounds, camera, width, height);

    const npcBodyCenter = npcBodyBox ? projectPoint(npcBounds.getCenter(boxCenter), camera, width, height) : null;
    const avatarCenter = avatarBox ? projectPoint(avatarBounds.getCenter(boxCenter), camera, width, height) : null;

    const overlap = overlapArea(npcBodyBox, avatarBox);
    const overlapRatio = npcBodyBox?.area ? overlap / npcBodyBox.area : 1;

    const ground = activeScene.instance.collision.groundHeight(camera.position.x, camera.position.z);
    const cameraGroundClearance = ground == null ? null : camera.position.y - ground;
    const cameraAboveGround = cameraGroundClearance != null && cameraGroundClearance >= 0.4 - 1e-3;

    const lineOfSight = skipOcclusionChecks
      ? { visiblePoints: 0, totalPoints: 0, clearRatio: 0, headClear: false, clear: false }
      : sampleLineOfSight(camera.position, npc.object, npcBounds);
    const lineOfSightClear = lineOfSight.clear;

    camera.getWorldDirection(rayDirection);
    const pitchDeg = Math.asin(Math.max(-1, Math.min(1, -rayDirection.y))) * (180 / Math.PI);
    const skyVisible = skipOcclusionChecks ? false : sampleSkyVisibility(camera);
    const avatarAboveWindow = (avatarCenter?.visible ?? false) && (avatarCenter?.y ?? height + 1) <= height * AVATAR_WINDOW_MAX_Y_RATIO;
    const npcHeightRatio = npcBodyBox ? npcBodyBox.height / Math.max(1, height) : 0;
    const npcLargeEnough = npcHeightRatio >= NPC_MIN_HEIGHT_RATIO;
    const npcHeadBelowHud = npcHead.visible && npcHead.y >= height * NPC_HEAD_MIN_Y_RATIO;

    const npcInUpper60 =
      npcHead.visible &&
      npcHead.y <= height * UPPER_VIEWPORT_RATIO + UPPER_VIEWPORT_MAX_MARGIN_PX &&
      (npcBodyCenter?.visible ?? false) &&
      (npcBodyCenter?.y ?? height + 1) <= height * UPPER_VIEWPORT_RATIO + UPPER_VIEWPORT_MAX_MARGIN_PX;
    const npcOnScreen = npcHead.visible && (npcBodyCenter?.visible ?? false);
    const avatarOnScreen = avatarCenter?.visible ?? false;

    const passes =
      npcOnScreen &&
      npcInUpper60 &&
      avatarOnScreen &&
      overlapRatio <= MAX_NPC_OVERLAP_RATIO &&
      cameraAboveGround &&
      lineOfSightClear &&
      pitchDeg <= MAX_CAMERA_PITCH_DEG &&
      skyVisible &&
      avatarAboveWindow &&
      npcLargeEnough &&
      npcHeadBelowHud;

    return {
      npcId,
      viewport: { width, height },
      npcHead,
      npcBodyCenter,
      avatarCenter,
      npcBodyBox,
      avatarBox,
      overlapArea: overlap,
      overlapRatio,
      cameraGroundClearance,
      cameraAboveGround,
      lineOfSightClear,
      lineOfSightFraction: lineOfSight.clearRatio,
      lineOfSightHeadClear: lineOfSight.headClear,
      pitchDeg,
      skyVisible,
      avatarAboveWindow,
      npcHeightRatio,
      npcLargeEnough,
      npcHeadBelowHud,
      cameraSettled: false,
      cameraPositionError: Number.POSITIVE_INFINITY,
      cameraOrientationErrorDeg: Number.POSITIVE_INFINITY,
      npcInUpper60,
      npcOnScreen,
      avatarOnScreen,
      passes,
    };
  };

  const measureConversationCameraSettle = (npcId: string): CameraSettleState => {
    const framing = conversationFraming;
    if (!framing || framing.npcId !== npcId || !framing.pose) {
      return {
        settled: false,
        positionError: Number.POSITIVE_INFINITY,
        orientationErrorDeg: Number.POSITIVE_INFINITY,
      };
    }

    settleTargetCamera.set(framing.pose.camera.x, framing.pose.camera.y, framing.pose.camera.z);
    settleTargetLook.set(framing.pose.look.x, framing.pose.look.y, framing.pose.look.z);

    const positionError = settleTargetCamera.distanceTo(ctx.camera.position);
    ctx.camera.getWorldDirection(settleActualForward);
    settleTargetForward.copy(settleTargetLook).sub(settleTargetCamera);
    if (settleTargetForward.lengthSq() < 1e-6) {
      return {
        settled: positionError <= CAMERA_SETTLE_POSITION_EPS,
        positionError,
        orientationErrorDeg: 0,
      };
    }

    settleTargetForward.normalize();
    const dot = Math.max(-1, Math.min(1, settleActualForward.dot(settleTargetForward)));
    const orientationErrorDeg = Math.acos(dot) * (180 / Math.PI);
    const settled = framing.debugSettled || (positionError <= CAMERA_SETTLE_POSITION_EPS && orientationErrorDeg <= CAMERA_SETTLE_ANGLE_EPS_DEG);
    return {
      settled,
      positionError,
      orientationErrorDeg,
    };
  };

  const buildFramingReport = (npcId: string): FramingReport | null => {
    const report = buildFramingReportFromCamera(npcId, ctx.camera);
    if (!report) return null;

    const snapshot = options.getSnapshot();
    if (snapshot.exploration === 'conversation' && snapshot.activeNpcId === npcId) {
      const settle = measureConversationCameraSettle(npcId);
      report.cameraSettled = settle.settled;
      report.cameraPositionError = settle.positionError;
      report.cameraOrientationErrorDeg = settle.orientationErrorDeg;
      return report;
    }

    report.cameraSettled = true;
    report.cameraPositionError = 0;
    report.cameraOrientationErrorDeg = 0;
    return report;
  };

  const orientPlayerToNpc = (dt: number, npc: NpcActor): void => {
    if (!player) return;
    const targetYaw = lookYaw(player.x, player.z, npc.object.position.x, npc.object.position.z);
    const before = player.yaw;
    const delta = shortestAngle(player.yaw, targetYaw);
    player.yaw = wrapAngle(player.yaw + damp(0, delta, 12, dt));
    player.turnRate = shortestAngle(before, player.yaw) / Math.max(dt, 1e-4);
  };

  const syncAvatarToPlayerInstant = (): void => {
    if (!player || !avatar) return;
    avatar.object.position.set(player.x, player.y, player.z);
    avatar.object.rotation.y = player.yaw;
    avatar.update(0, { forwardSpeed: 0, turnRate: 0 });
    avatar.object.updateWorldMatrix(true, false);
  };

  const evaluateConversationPose = (
    pose: CameraPose,
    npcId: string,
    options: FramingEvaluationOptions = {},
  ): FramingReport | null => {
    evalCamera.fov = ctx.camera.fov;
    evalCamera.aspect = ctx.camera.aspect;
    evalCamera.near = ctx.camera.near;
    evalCamera.far = ctx.camera.far;
    evalCamera.position.set(pose.camera.x, pose.camera.y, pose.camera.z);
    evalCamera.lookAt(pose.look.x, pose.look.y, pose.look.z);
    evalCamera.updateProjectionMatrix();
    evalCamera.updateMatrixWorld(true);
    return buildFramingReportFromCamera(npcId, evalCamera, options);
  };

  const quickPosePasses = (report: FramingReport): boolean => {
    return (
      report.npcOnScreen &&
      report.npcInUpper60 &&
      report.avatarOnScreen &&
      report.overlapRatio <= MAX_NPC_OVERLAP_RATIO &&
      report.cameraAboveGround &&
      report.pitchDeg <= MAX_CAMERA_PITCH_DEG &&
      report.avatarAboveWindow &&
      report.npcLargeEnough &&
      report.npcHeadBelowHud
    );
  };

  const scoreConversationReportQuick = (report: FramingReport): number => {
    let score = 0;
    if (!report.cameraAboveGround) score += 1_200;
    if (!report.npcOnScreen) score += 900;
    if (!report.avatarOnScreen) score += 2_500;
    if (!report.npcInUpper60) score += 700;
    if (!report.avatarAboveWindow) score += 4_000;
    if (!report.npcLargeEnough) score += 1_500;
    if (!report.npcHeadBelowHud) score += 1_000;

    score += Math.max(0, report.pitchDeg - MAX_CAMERA_PITCH_DEG) * 180;
    score += Math.max(0, report.pitchDeg - 31) * 45;
    score += Math.max(0, (report.cameraGroundClearance ?? 0) - 2.8) * 2_000;
    score += Math.max(0, report.overlapRatio - MAX_NPC_OVERLAP_RATIO) * 30_000;
    score += Math.max(0, report.overlapRatio - 0.1) * 8_000;
    score += Math.max(0, (report.avatarCenter?.y ?? report.viewport.height + 1) - report.viewport.height * AVATAR_WINDOW_MAX_Y_RATIO) * 80;
    score += Math.max(0, ((report.avatarBox?.height ?? 0) / Math.max(1, report.viewport.height)) - 0.78) * 7_000;
    score += Math.max(0, NPC_MIN_HEIGHT_RATIO - report.npcHeightRatio) * 9_000;
    score += Math.max(0, report.viewport.height * NPC_HEAD_MIN_Y_RATIO - (report.npcHead?.y ?? 0)) * 2.8;
    score += report.overlapRatio * 180;

    const npcXTarget = report.viewport.width * 0.4;
    const avatarXTarget = report.viewport.width * 0.7;
    const npcYTarget = report.viewport.height * 0.44;
    const avatarYTarget = report.viewport.height * 0.58;
    const shoulderSeparationTarget = report.viewport.width * 0.3;

    const npcX = report.npcBodyCenter?.x ?? npcXTarget;
    const avatarX = report.avatarCenter?.x ?? avatarXTarget;
    const npcY = report.npcBodyCenter?.y ?? npcYTarget;
    const avatarY = report.avatarCenter?.y ?? avatarYTarget;

    score += Math.abs(npcX - npcXTarget) * 0.06;
    score += Math.abs(avatarX - avatarXTarget) * 0.04;
    score += Math.abs(npcY - npcYTarget) * 0.05;
    score += Math.abs(avatarY - avatarYTarget) * 0.04;

    const shoulderSeparation = avatarX - npcX;
    score += Math.abs(shoulderSeparation - shoulderSeparationTarget) * 0.05;
    if (shoulderSeparation < report.viewport.width * 0.14) score += 260;

    const verticalLayering = avatarY - npcY;
    score += Math.abs(verticalLayering - report.viewport.height * 0.14) * 0.03;

    return score;
  };

  const scoreConversationReport = (report: FramingReport): number => {
    let score = 0;
    if (!report.lineOfSightClear) score += 9_000;
    if (!report.cameraAboveGround) score += 1_200;
    if (!report.npcOnScreen) score += 900;
    if (!report.avatarOnScreen) score += 2_500;
    if (!report.npcInUpper60) score += 700;
    if (!report.skyVisible) score += 1_400;
    if (!report.avatarAboveWindow) score += 4_000;
    if (!report.npcLargeEnough) score += 1_500;
    if (!report.npcHeadBelowHud) score += 1_000;
    if (!report.lineOfSightHeadClear) score += 9_000;
    score += Math.max(0, LOS_CLEAR_THRESHOLD - report.lineOfSightFraction) * 12_000;

    score += Math.max(0, report.pitchDeg - MAX_CAMERA_PITCH_DEG) * 180;
    score += Math.max(0, report.pitchDeg - 31) * 45;
    score += Math.max(0, (report.cameraGroundClearance ?? 0) - 2.8) * 2_000;
    score += Math.max(0, report.overlapRatio - MAX_NPC_OVERLAP_RATIO) * 30_000;
    score += Math.max(0, report.overlapRatio - 0.1) * 8_000;
    score += Math.max(0, (report.avatarCenter?.y ?? report.viewport.height + 1) - report.viewport.height * AVATAR_WINDOW_MAX_Y_RATIO) * 80;
    score += Math.max(0, ((report.avatarBox?.height ?? 0) / Math.max(1, report.viewport.height)) - 0.78) * 7_000;
    score += Math.max(0, NPC_MIN_HEIGHT_RATIO - report.npcHeightRatio) * 9_000;
    score += Math.max(0, report.viewport.height * NPC_HEAD_MIN_Y_RATIO - (report.npcHead?.y ?? 0)) * 2.8;
    score += report.overlapRatio * 180;

    const npcXTarget = report.viewport.width * 0.4;
    const avatarXTarget = report.viewport.width * 0.7;
    const npcYTarget = report.viewport.height * 0.44;
    const avatarYTarget = report.viewport.height * 0.58;
    const shoulderSeparationTarget = report.viewport.width * 0.3;

    const npcX = report.npcBodyCenter?.x ?? npcXTarget;
    const avatarX = report.avatarCenter?.x ?? avatarXTarget;
    const npcY = report.npcBodyCenter?.y ?? npcYTarget;
    const avatarY = report.avatarCenter?.y ?? avatarYTarget;

    score += Math.abs(npcX - npcXTarget) * 0.06;
    score += Math.abs(avatarX - avatarXTarget) * 0.04;
    score += Math.abs(npcY - npcYTarget) * 0.05;
    score += Math.abs(avatarY - avatarYTarget) * 0.04;

    const shoulderSeparation = avatarX - npcX;
    score += Math.abs(shoulderSeparation - shoulderSeparationTarget) * 0.05;
    if (shoulderSeparation < report.viewport.width * 0.14) score += 260;

    const verticalLayering = avatarY - npcY;
    score += Math.abs(verticalLayering - report.viewport.height * 0.14) * 0.03;

    return score;
  };

  const segmentCrossesSolidAtFeet = (
    fromX: number,
    fromZ: number,
    fromGround: number,
    toX: number,
    toZ: number,
    toGround: number,
    radius: number,
  ): boolean => {
    if (!activeScene) return true;
    const collision = activeScene.instance.collision;
    const sampleCount = FRAMING_SEGMENT_SAMPLE_COUNT;
    for (let step = 1; step < sampleCount; step += 1) {
      const t = step / sampleCount;
      const sampleX = fromX + (toX - fromX) * t;
      const sampleZ = fromZ + (toZ - fromZ) * t;
      const sampleGround = collision.groundHeight(sampleX, sampleZ);
      if (sampleGround == null) return true;
      const maxGround = Math.max(fromGround, toGround, sampleGround);
      if (collision.isBlocked(sampleX, sampleZ, radius, maxGround + 0.02)) {
        return true;
      }
    }
    return false;
  };

  const conversationPlacementPenalty = (npc: NpcActor, pose: CameraPose): number => {
    if (!player || !activeScene) return FRAMING_NAV_PENALTY_OUTSIDE_WALKABLE;

    const grid = teleportReachabilityGridForScene(activeScene, player.tuning.radius);
    if (!grid) return FRAMING_NAV_PENALTY_OUTSIDE_WALKABLE;

    const collision = activeScene.instance.collision;
    const cameraGround = collision.groundHeight(pose.camera.x, pose.camera.z);
    const npcGround = collision.groundHeight(npc.object.position.x, npc.object.position.z);
    const avatarGround = collision.groundHeight(player.x, player.z);
    if (cameraGround == null || npcGround == null || avatarGround == null) {
      return FRAMING_NAV_PENALTY_OUTSIDE_WALKABLE;
    }

    let penalty = 0;
    const cameraCell = findNearbyTeleportCell(grid, pose.camera.x, pose.camera.z, (index) => grid.walkableByCell[index] === 1);
    if (cameraCell == null) {
      penalty += FRAMING_NAV_PENALTY_OUTSIDE_WALKABLE;
    } else {
      if (grid.reachableByCell[cameraCell] !== 1) penalty += FRAMING_NAV_PENALTY_UNREACHABLE;
      const cameraCellGround = grid.groundByCell[cameraCell] ?? cameraGround;
      const levelDelta = Math.abs(cameraCellGround - npcGround);
      const sameLevelBiasStart = collision.maxStepHeight * 0.55;
      if (levelDelta > sameLevelBiasStart) {
        penalty += FRAMING_NAV_PENALTY_LEVEL_BIAS + (levelDelta - sameLevelBiasStart) * 2_400;
      }
    }

    if (segmentCrossesSolidAtFeet(pose.camera.x, pose.camera.z, cameraGround, npc.object.position.x, npc.object.position.z, npcGround, 0.06)) {
      penalty += FRAMING_NAV_PENALTY_SEGMENT_NPC;
    }
    if (segmentCrossesSolidAtFeet(pose.camera.x, pose.camera.z, cameraGround, player.x, player.z, avatarGround, 0.06)) {
      penalty += FRAMING_NAV_PENALTY_SEGMENT_AVATAR;
    }

    return penalty;
  };

  const buildQuickCandidateCache = (
    npc: NpcActor,
    cachedQuickBoundsOptions: FramingEvaluationOptions,
    sideX: number,
    sideZ: number,
    dirX: number,
    dirZ: number,
    sidePreference: number,
  ): QuickCandidateCache => {
    const sideSigns: readonly number[] = [sidePreference, -sidePreference];
    const fallbackQuickCandidates: QuickPoseCandidate[] = [];
    const passingQuickCandidates: QuickPoseCandidate[] = [];
    const lookBaseY = npc.object.position.y + 1.1;

    for (const profile of FRAMING_SEARCH_PROFILES) {
      for (const sideSign of sideSigns) {
        for (const back of profile.backOffsets) {
          for (const side of profile.sideOffsets) {
            for (const lift of profile.heightOffsets) {
              for (const lookYOffset of profile.lookYOffsets) {
                for (const lookSideOffset of profile.lookSideOffsets) {
                  if (!player || !activeScene) continue;
                  const x = player.x - dirX * back + sideX * sideSign * side;
                  const z = player.z - dirZ * back + sideZ * sideSign * side;
                  const ground = activeScene.instance.collision.groundHeight(x, z);
                  if (ground == null) continue;
                  const cameraStandY = Math.max(player.y, npc.object.position.y, ground) + 0.7;
                  if (activeScene.instance.collision.isBlocked(x, z, 0.25, cameraStandY)) continue;
                  const y = Math.max(player.y, npc.object.position.y, ground) + lift;

                  const pose: CameraPose = {
                    camera: { x, y, z },
                    look: {
                      x: npc.object.position.x + sideX * sideSign * lookSideOffset,
                      y: lookBaseY + lookYOffset,
                      z: npc.object.position.z + sideZ * sideSign * lookSideOffset,
                    },
                  };

                  const quickReport = evaluateConversationPose(pose, npc.npcId, cachedQuickBoundsOptions);
                  if (!quickReport) continue;
                  const quickScore =
                    scoreConversationReportQuick(quickReport) +
                    conversationPlacementPenalty(npc, pose) -
                    side * 700 -
                    back * 400 -
                    Math.max(0, lift - 2.2) * 120;
                  const quickCandidate = { pose, report: quickReport, score: quickScore };
                  fallbackQuickCandidates.push(quickCandidate);
                  if (quickPosePasses(quickReport)) passingQuickCandidates.push(quickCandidate);
                }
              }
            }
          }
        }
      }
    }

    passingQuickCandidates.sort((a, b) => a.score - b.score);
    fallbackQuickCandidates.sort((a, b) => a.score - b.score);
    return {
      passing: passingQuickCandidates,
      fallback: fallbackQuickCandidates,
    };
  };

  const pickConversationPose = (
    npc: NpcActor,
    previous: ConversationFramingState | null,
  ): ConversationPoseSelection => {
    const selectionStart = isDebugTimingEnabled ? performance.now() : 0;
    const finishSelection = (selection: ConversationPoseSelection): ConversationPoseSelection => {
      if (isDebugTimingEnabled) appendPoseTiming(performance.now() - selectionStart);
      return selection;
    };

    if (!player || !activeScene || !avatar) {
      return finishSelection({
        pose: null,
        report: null,
        passed: false,
        nextPhase: 'passing',
        nextOffset: 0,
        quickCandidates: previous?.quickCandidates ?? { passing: [], fallback: [] },
        bestSoFar: previous?.bestSoFar ?? null,
        exhausted: true,
      });
    }

    const dx = npc.object.position.x - player.x;
    const dz = npc.object.position.z - player.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-4) {
      return finishSelection({
        pose: null,
        report: null,
        passed: false,
        nextPhase: 'passing',
        nextOffset: 0,
        quickCandidates: previous?.quickCandidates ?? { passing: [], fallback: [] },
        bestSoFar: previous?.bestSoFar ?? null,
        exhausted: true,
      });
    }

    npc.object.updateWorldMatrix(true, false);
    avatar.object.updateWorldMatrix(true, false);
    searchNpcBounds.setFromObject(npc.object);
    searchAvatarBounds.setFromObject(avatar.object);
    const cachedBoundsOptions: FramingEvaluationOptions = {
      cachedNpcBounds: searchNpcBounds,
      cachedAvatarBounds: searchAvatarBounds,
    };
    const cachedQuickBoundsOptions: FramingEvaluationOptions = {
      cachedNpcBounds: searchNpcBounds,
      cachedAvatarBounds: searchAvatarBounds,
      skipOcclusionChecks: true,
    };

    const inv = 1 / dist;
    const dirX = dx * inv;
    const dirZ = dz * inv;
    const sideX = dirZ;
    const sideZ = -dirX;

    const sidePreference = Math.sign((player.x - npc.object.position.x) * sideX + (player.z - npc.object.position.z) * sideZ) || 1;
    let bestAny: ScoredPoseCandidate | null = previous?.bestSoFar ?? null;
    let bestPassingScore = Number.POSITIVE_INFINITY;
    const quickCandidates =
      previous?.quickCandidates && (previous.quickCandidates.passing.length > 0 || previous.quickCandidates.fallback.length > 0)
        ? previous.quickCandidates
        : buildQuickCandidateCache(npc, cachedQuickBoundsOptions, sideX, sideZ, dirX, dirZ, sidePreference);

    const searchPhase = previous?.searchPhase ?? 'passing';
    const searchOffset = previous?.retryOffset ?? 0;

    if (searchPhase === 'passing' && quickCandidates.passing.length > 0) {
      const boundedStart = Math.max(0, Math.min(searchOffset, quickCandidates.passing.length - 1));
      for (const candidate of quickCandidates.passing.slice(boundedStart, boundedStart + MAX_PASSING_FULL_EVALUATIONS)) {
        const report = evaluateConversationPose(candidate.pose, npc.npcId, cachedBoundsOptions);
        if (!report) continue;
        const score = scoreConversationReport(report);
        const fullCandidate: ScoredPoseCandidate = { pose: candidate.pose, report, score };
        if (bestAny == null || score < bestAny.score) bestAny = fullCandidate;
        if (report.passes && score < bestPassingScore) {
          bestPassingScore = score;
          return finishSelection({
            pose: candidate.pose,
            report,
            passed: true,
            nextPhase: 'passing',
            nextOffset: 0,
            quickCandidates,
            bestSoFar: fullCandidate,
            exhausted: false,
          });
        }
      }
      const nextOffset = boundedStart + MAX_PASSING_FULL_EVALUATIONS;
      if (nextOffset < quickCandidates.passing.length) {
        return finishSelection({
          pose: bestAny?.pose ?? previous?.pose ?? null,
          report: bestAny?.report ?? previous?.bestSoFar?.report ?? null,
          passed: false,
          nextPhase: 'passing',
          nextOffset,
          quickCandidates,
          bestSoFar: bestAny,
          exhausted: false,
        });
      }
    }

    if (quickCandidates.fallback.length > 0) {
      const fallbackStart = searchPhase === 'fallback' ? searchOffset : 0;
      const boundedStart = Math.max(0, Math.min(fallbackStart, quickCandidates.fallback.length - 1));
      for (const candidate of quickCandidates.fallback.slice(boundedStart, boundedStart + MAX_FALLBACK_FULL_EVALUATIONS)) {
        const report = evaluateConversationPose(candidate.pose, npc.npcId, cachedBoundsOptions);
        if (!report) continue;
        const score = scoreConversationReport(report);
        const fullCandidate: ScoredPoseCandidate = { pose: candidate.pose, report, score };
        if (bestAny == null || score < bestAny.score) bestAny = fullCandidate;
        if (report.passes && score < bestPassingScore) {
          bestPassingScore = score;
          return finishSelection({
            pose: candidate.pose,
            report,
            passed: true,
            nextPhase: 'fallback',
            nextOffset: 0,
            quickCandidates,
            bestSoFar: fullCandidate,
            exhausted: false,
          });
        }
      }
      const nextOffset = boundedStart + MAX_FALLBACK_FULL_EVALUATIONS;
      if (nextOffset < quickCandidates.fallback.length) {
        return finishSelection({
          pose: bestAny?.pose ?? previous?.pose ?? null,
          report: bestAny?.report ?? previous?.bestSoFar?.report ?? null,
          passed: false,
          nextPhase: 'fallback',
          nextOffset,
          quickCandidates,
          bestSoFar: bestAny,
          exhausted: false,
        });
      }
    }

    const selected = bestAny;
    if (!selected) {
      const fallbackPose: CameraPose = {
        camera: {
          x: player.x - dirX * 2.2 + sideX * sidePreference * 1.8,
          y: Math.max(player.y, npc.object.position.y) + 2.2,
          z: player.z - dirZ * 2.2 + sideZ * sidePreference * 1.8,
        },
        look: {
          x: npc.object.position.x,
          y: npc.object.position.y + 1.15,
          z: npc.object.position.z,
        },
      };
      const fallbackReport = evaluateConversationPose(fallbackPose, npc.npcId, cachedBoundsOptions);
      return finishSelection({
        pose: fallbackPose,
        report: fallbackReport,
        passed: fallbackReport?.passes ?? false,
        nextPhase: 'fallback',
        nextOffset: 0,
        quickCandidates,
        bestSoFar: fallbackReport ? { pose: fallbackPose, report: fallbackReport, score: scoreConversationReport(fallbackReport) } : null,
        exhausted: true,
      });
    }

    return finishSelection({
      pose: selected.pose,
      report: selected.report,
      passed: false,
      nextPhase: 'fallback',
      nextOffset: 0,
      quickCandidates,
      bestSoFar: selected,
      exhausted: true,
    });
  };

  const updateConversationFraming = (npc: NpcActor): CameraPose | null => {
    if (!player) return null;

    const cached = conversationFraming;
    if (cached && cached.npcId === npc.npcId && cached.refreshInFrames > 0 && cached.pose) {
      cached.refreshInFrames -= 1;
      return cached.pose;
    }

    const movedSinceSearch =
      cached &&
      (Math.hypot(player.x - cached.searchAnchorPlayerX, player.z - cached.searchAnchorPlayerZ) > FRAMING_RETRY_MOVEMENT_THRESHOLD ||
        Math.hypot(npc.object.position.x - cached.searchAnchorNpcX, npc.object.position.z - cached.searchAnchorNpcZ) > FRAMING_RETRY_MOVEMENT_THRESHOLD);
    if (cached && cached.exhausted && !cached.passed && !movedSinceSearch && sceneElapsed < cached.nextSearchAllowedAt && cached.pose) {
      cached.refreshInFrames = Number.MAX_SAFE_INTEGER;
      return cached.pose;
    }

    const previous = cached && cached.npcId === npc.npcId ? cached : null;
    const selection = pickConversationPose(npc, previous);

    conversationFraming = {
      npcId: npc.npcId,
      pose: selection.pose,
      passed: selection.passed,
      refreshInFrames: selection.passed || selection.exhausted ? Number.MAX_SAFE_INTEGER : FRAMING_REEVALUATE_FRAMES_FAILING,
      searchPhase: selection.nextPhase,
      retryOffset: selection.passed || selection.exhausted ? 0 : selection.nextOffset,
      quickCandidates: selection.quickCandidates,
      bestSoFar: selection.bestSoFar,
      exhausted: selection.exhausted,
      searchAnchorPlayerX: player.x,
      searchAnchorPlayerZ: player.z,
      searchAnchorNpcX: npc.object.position.x,
      searchAnchorNpcZ: npc.object.position.z,
      nextSearchAllowedAt:
        selection.passed || !selection.exhausted || movedSinceSearch ? sceneElapsed : sceneElapsed + FRAMING_RETRY_COOLDOWN_SECONDS,
      repositioned: false,
      debugSettled: false,
    };

    return selection.pose;
  };

  const bridge: WorldScreenBridge = {
    npcBubbleAnchor(npcId: string) {
      if (!activeScene) return null;
      const actor = activeScene.npcActors.get(npcId);
      if (!actor) return null;

      actor.object.updateWorldMatrix(true, false);
      bubbleWorld.setFromMatrixPosition(actor.object.matrixWorld);
      bubbleWorld.y += NPC_HEAD_HEIGHT;
      bubbleClip.copy(bubbleWorld).project(ctx.camera);

      const width = ctx.renderer.domElement.clientWidth || ctx.renderer.domElement.width;
      const height = ctx.renderer.domElement.clientHeight || ctx.renderer.domElement.height;
      const x = (bubbleClip.x * 0.5 + 0.5) * width;
      const y = (-bubbleClip.y * 0.5 + 0.5) * height;
      const visible =
        bubbleClip.z >= -1 &&
        bubbleClip.z <= 1 &&
        x >= 0 &&
        x <= width &&
        y >= 0 &&
        y <= height;

      return { x, y, visible };
    },
  };

  const buildTeleportReachabilityGrid = (scene: ActiveScene, radius: number): TeleportReachabilityGrid | null => {
    const spawn = scene.instance.playerSpawn.position;
    let minX = spawn.x;
    let maxX = spawn.x;
    let minZ = spawn.z;
    let maxZ = spawn.z;
    for (const actor of scene.npcActors.values()) {
      minX = Math.min(minX, actor.object.position.x);
      maxX = Math.max(maxX, actor.object.position.x);
      minZ = Math.min(minZ, actor.object.position.z);
      maxZ = Math.max(maxZ, actor.object.position.z);
    }

    const cellSize = TELEPORT_NAV_CELL_SIZE;
    const minGridX = Math.floor((minX - TELEPORT_NAV_EXTRA_MARGIN) / cellSize) * cellSize;
    const maxGridX = Math.ceil((maxX + TELEPORT_NAV_EXTRA_MARGIN) / cellSize) * cellSize;
    const minGridZ = Math.floor((minZ - TELEPORT_NAV_EXTRA_MARGIN) / cellSize) * cellSize;
    const maxGridZ = Math.ceil((maxZ + TELEPORT_NAV_EXTRA_MARGIN) / cellSize) * cellSize;

    const width = Math.max(1, Math.round((maxGridX - minGridX) / cellSize) + 1);
    const height = Math.max(1, Math.round((maxGridZ - minGridZ) / cellSize) + 1);
    const cellCount = width * height;
    if (cellCount > TELEPORT_NAV_MAX_CELLS) return null;

    const collision = scene.instance.collision;
    const groundByCell = new Float32Array(cellCount);
    const walkableByCell = new Uint8Array(cellCount);
    const reachableByCell = new Uint8Array(cellCount);
    for (let j = 0; j < height; j += 1) {
      const z = minGridZ + j * cellSize;
      for (let i = 0; i < width; i += 1) {
        const index = j * width + i;
        const x = minGridX + i * cellSize;
        const ground = collision.groundHeight(x, z);
        if (ground == null) continue;
        groundByCell[index] = ground;
        if (!collision.isBlocked(x, z, radius, ground)) {
          walkableByCell[index] = 1;
        }
      }
    }

    const grid: TeleportReachabilityGrid = {
      cellSize,
      minX: minGridX,
      minZ: minGridZ,
      width,
      height,
      groundByCell,
      walkableByCell,
      reachableByCell,
    };

    const startIndex = findNearbyTeleportCell(grid, spawn.x, spawn.z, (index) => walkableByCell[index] === 1);
    if (startIndex == null) return null;

    const queue = new Int32Array(cellCount);
    const neighborOffsets: readonly [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    let head = 0;
    let tail = 0;
    queue[tail++] = startIndex;
    reachableByCell[startIndex] = 1;

    while (head < tail) {
      const current = queue[head++]!;
      const currentI = current % width;
      const currentJ = Math.floor(current / width);
      const currentGround = groundByCell[current]!;

      for (const [di, dj] of neighborOffsets) {
        const nextI = currentI + di;
        const nextJ = currentJ + dj;
        if (nextI < 0 || nextJ < 0 || nextI >= width || nextJ >= height) continue;
        const nextIndex = nextJ * width + nextI;
        if (reachableByCell[nextIndex] === 1 || walkableByCell[nextIndex] !== 1) continue;

        const nextGround = groundByCell[nextIndex]!;
        if (nextGround - currentGround > collision.maxStepHeight + TELEPORT_EPS) continue;

        const nextX = minGridX + nextI * cellSize;
        const nextZ = minGridZ + nextJ * cellSize;
        const standY = Math.max(currentGround, nextGround);
        let blocked = collision.isBlocked(nextX, nextZ, radius, standY);
        if (blocked && nextGround > currentGround && nextGround - currentGround <= collision.maxStepHeight + TELEPORT_EPS) {
          blocked = collision.isBlocked(nextX, nextZ, radius, nextGround + 0.02);
        }
        if (blocked) continue;

        reachableByCell[nextIndex] = 1;
        queue[tail++] = nextIndex;
      }
    }

    return grid;
  };

  const teleportReachabilityGridForScene = (scene: ActiveScene, radius: number): TeleportReachabilityGrid | null => {
    if (scene.teleportReachabilityBuilt) return scene.teleportReachability;
    scene.teleportReachability = buildTeleportReachabilityGrid(scene, radius);
    scene.teleportReachabilityBuilt = true;
    return scene.teleportReachability;
  };

  const canWalkToTeleportCandidate = (
    scene: ActiveScene,
    grid: TeleportReachabilityGrid,
    x: number,
    z: number,
    radius: number,
  ): boolean => {
    const targetCell = findNearbyTeleportCell(grid, x, z, (index) => grid.walkableByCell[index] === 1);
    if (targetCell == null || grid.reachableByCell[targetCell] !== 1) return false;

    const collision = scene.instance.collision;
    const targetGround = collision.groundHeight(x, z);
    if (targetGround == null) return false;
    if (collision.isBlocked(x, z, radius, targetGround)) return false;

    const anchor = teleportGridCellPosition(grid, targetCell);
    const anchorGround = collision.groundHeight(anchor.x, anchor.z);
    if (anchorGround == null) return false;

    const dx = x - anchor.x;
    const dz = z - anchor.z;
    const distance = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(distance / TELEPORT_SEGMENT_SAMPLE_STEP));
    let previousGround = anchorGround;
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      const sampleX = anchor.x + dx * t;
      const sampleZ = anchor.z + dz * t;
      const sampleGround = collision.groundHeight(sampleX, sampleZ);
      if (sampleGround == null) return false;
      if (sampleGround - previousGround > collision.maxStepHeight + TELEPORT_EPS) return false;
      const standY = Math.max(previousGround, sampleGround);
      let blocked = collision.isBlocked(sampleX, sampleZ, radius, standY);
      if (blocked && sampleGround > previousGround && sampleGround - previousGround <= collision.maxStepHeight + TELEPORT_EPS) {
        blocked = collision.isBlocked(sampleX, sampleZ, radius, sampleGround + 0.02);
      }
      if (blocked) return false;
      previousGround = sampleGround;
    }

    return true;
  };

  const hasClearSegmentToNpc = (
    scene: ActiveScene,
    fromX: number,
    fromZ: number,
    npcX: number,
    npcZ: number,
    radius: number,
  ): boolean => {
    const collision = scene.instance.collision;
    const fromGround = collision.groundHeight(fromX, fromZ);
    if (fromGround == null) return false;
    const toGround = collision.groundHeight(npcX, npcZ);
    if (toGround == null) return false;

    const dx = npcX - fromX;
    const dz = npcZ - fromZ;
    const distance = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(distance / TELEPORT_SEGMENT_SAMPLE_STEP));
    let previousGround = fromGround;
    for (let step = 1; step < steps; step += 1) {
      const t = step / steps;
      const sampleX = fromX + dx * t;
      const sampleZ = fromZ + dz * t;
      const sampleGround = collision.groundHeight(sampleX, sampleZ);
      if (sampleGround == null) return false;
      if (sampleGround - previousGround > collision.maxStepHeight + TELEPORT_EPS) return false;
      const standY = Math.max(previousGround, sampleGround, toGround);
      let blocked = collision.isBlocked(sampleX, sampleZ, radius, standY);
      if (blocked && sampleGround > previousGround && sampleGround - previousGround <= collision.maxStepHeight + TELEPORT_EPS) {
        blocked = collision.isBlocked(sampleX, sampleZ, radius, sampleGround + 0.02);
      }
      if (blocked) return false;
      previousGround = sampleGround;
    }

    return true;
  };

  let lastTime: number | null = null;
  const executeDebugTeleportToNpc = (npcId: string): DebugTeleportResult => {
    const snapshot = options.getSnapshot();
    if (!player || !cameraFollow || !activeScene || snapshot.screen !== 'exploring') {
      return {
        ok: false,
        reason: 'scene-not-ready',
        npcId,
        exploration: snapshot.screen === 'exploring' ? snapshot.exploration : null,
        activeNpcId: snapshot.activeNpcId,
        targetDistance: null,
        nearestOtherDistance: null,
      };
    }

    if (snapshot.exploration === 'ended' || (snapshot.exploration === 'conversation' && snapshot.activeNpcId !== npcId)) {
      return {
        ok: false,
        reason: 'state-blocked',
        npcId,
        exploration: snapshot.exploration,
        activeNpcId: snapshot.activeNpcId,
        targetDistance: null,
        nearestOtherDistance: null,
      };
    }

    const npc = activeScene.npcActors.get(npcId);
    if (!npc) {
      return {
        ok: false,
        reason: 'npc-not-found',
        npcId,
        exploration: snapshot.exploration,
        activeNpcId: snapshot.activeNpcId,
        targetDistance: null,
        nearestOtherDistance: null,
      };
    }

    type Candidate = { x: number; z: number; targetDistance: number; nearestOtherDistance: number; score: number };

    const interactionRadius = DEFAULT_PROXIMITY_RADIUS;
    const targetRadius = interactionRadius * 0.84;
    const minAcceptedRadius = interactionRadius * 0.3;
    const maxAcceptedRadius = interactionRadius * 0.99;
    const distances: readonly number[] = [
      interactionRadius * 0.2,
      interactionRadius * 0.35,
      interactionRadius * 0.5,
      interactionRadius * 0.65,
      interactionRadius * 0.8,
      interactionRadius * 0.92,
      interactionRadius * 0.99,
    ];
    const angleSteps = 96;
    const otherNpcs = [...activeScene.npcActors.values()].filter((actor) => actor.npcId !== npcId);
    const teleportGrid = teleportReachabilityGridForScene(activeScene, player.tuning.radius);
    if (!teleportGrid) {
      return {
        ok: false,
        reason: 'no-valid-placement',
        npcId,
        exploration: snapshot.exploration,
        activeNpcId: snapshot.activeNpcId,
        targetDistance: null,
        nearestOtherDistance: null,
      };
    }

    const candidates: Candidate[] = [];
    for (const distance of distances) {
      for (let i = 0; i < angleSteps; i += 1) {
        const angle = (Math.PI * 2 * i) / angleSteps;
        const x = npc.object.position.x + Math.sin(angle) * distance;
        const z = npc.object.position.z + Math.cos(angle) * distance;
        const ground = activeScene.instance.collision.groundHeight(x, z);
        if (ground == null) continue;
        if (activeScene.instance.collision.isBlocked(x, z, player.tuning.radius, ground)) continue;
        if (!canWalkToTeleportCandidate(activeScene, teleportGrid, x, z, player.tuning.radius)) continue;
        if (!hasClearSegmentToNpc(activeScene, x, z, npc.object.position.x, npc.object.position.z, player.tuning.radius)) continue;

        const targetDistance = Math.hypot(x - npc.object.position.x, z - npc.object.position.z);
        if (targetDistance < minAcceptedRadius || targetDistance > maxAcceptedRadius) continue;

        let nearestOtherDistance = Number.POSITIVE_INFINITY;
        for (const otherNpc of otherNpcs) {
          const otherDistance = Math.hypot(x - otherNpc.object.position.x, z - otherNpc.object.position.z);
          if (otherDistance < nearestOtherDistance) nearestOtherDistance = otherDistance;
        }
        if (!Number.isFinite(nearestOtherDistance)) nearestOtherDistance = 99_999;

        const outsideOthers = nearestOtherDistance > interactionRadius + 0.05;
        const score =
          (outsideOthers ? 30_000 : 0) +
          nearestOtherDistance * 180 -
          Math.abs(targetDistance - targetRadius) * 120;
        const candidate: Candidate = { x, z, targetDistance, nearestOtherDistance, score };
        candidates.push(candidate);
      }
    }

    if (candidates.length === 0) {
      return {
        ok: false,
        reason: 'no-valid-placement',
        npcId,
        exploration: snapshot.exploration,
        activeNpcId: snapshot.activeNpcId,
        targetDistance: null,
        nearestOtherDistance: null,
      };
    }

    candidates.sort((a, b) => b.score - a.score);
    const selected = candidates[0]!;

    player.teleport(selected.x, selected.z, lookYaw(selected.x, selected.z, npc.object.position.x, npc.object.position.z));
    syncAvatarToPlayerInstant();
    conversationFraming = null;
    const settledTargetDistance = Math.hypot(player.x - npc.object.position.x, player.z - npc.object.position.z);
    let settledNearestOther = Number.POSITIVE_INFINITY;
    for (const otherNpc of otherNpcs) {
      const otherDistance = Math.hypot(player.x - otherNpc.object.position.x, player.z - otherNpc.object.position.z);
      if (otherDistance < settledNearestOther) settledNearestOther = otherDistance;
    }
    if (!Number.isFinite(settledNearestOther)) settledNearestOther = 99_999;

    for (const otherNpcId of activeScene.npcActors.keys()) {
      if (otherNpcId !== npcId) options.bus.emit('npc/proximity-exit', { npcId: otherNpcId });
    }
    proximity.reset();
    cameraFollow.snap(player);
    options.bus.emit('npc/proximity-enter', { npcId });
    proximity.update(player.x, player.z, activeScene.npcActors);

    const after = options.getSnapshot();
    const ok = after.exploration === 'conversation' && after.activeNpcId === npcId;
    return {
      ok,
      reason: ok ? null : 'target-not-activated',
      npcId,
      exploration: after.exploration,
      activeNpcId: after.activeNpcId,
      targetDistance: settledTargetDistance,
      nearestOtherDistance: settledNearestOther,
    };
  };

  ctx.renderer.setAnimationLoop((time: number) => {
    const profileFrameStart = isDebugTimingEnabled ? performance.now() : 0;
    let playerMs = 0;
    let npcMs = 0;
    let framingMs = 0;
    let proximityMs = 0;
    let cameraMs = 0;
    let sceneMs = 0;
    let renderMs = 0;
    const frameMs = lastTime == null ? 0 : time - lastTime;
    lastTime = time;
    const dt = Math.min(frameMs / 1000, MAX_DELTA_SECONDS);

    const snapshot = options.getSnapshot();

    if (activeScene && player && cameraFollow) {
      const stepStart = isDebugTimingEnabled ? performance.now() : 0;
      const movementIntent = snapshot.exploration === 'free' ? input.intent() : NO_MOVE_INTENT;
      player.update(dt, movementIntent);
      if (isDebugTimingEnabled) playerMs = performance.now() - stepStart;

      let activeConversationActor: NpcActor | null = null;
      const npcStart = isDebugTimingEnabled ? performance.now() : 0;
      for (const [npcId, actor] of activeScene.npcActors) {
        const talking = snapshot.activeNpcId === npcId;
        if (talking) activeConversationActor = actor;
        actor.update(dt, player.x, player.z, talking);
      }
      if (isDebugTimingEnabled) npcMs = performance.now() - npcStart;

      if (activeConversationActor && snapshot.exploration === 'conversation') {
        orientPlayerToNpc(dt, activeConversationActor);
      }

      if (avatar) {
        avatar.object.position.set(player.x, player.y, player.z);
        avatar.object.rotation.y = player.yaw;
        avatar.update(dt, { forwardSpeed: player.measuredForwardSpeed, turnRate: player.turnRate });
      }

      if (activeConversationActor && snapshot.exploration === 'conversation') {
        const framingStart = isDebugTimingEnabled ? performance.now() : 0;
        const previousNpcId = conversationFraming?.npcId ?? null;
        const framingPose = updateConversationFraming(activeConversationActor);
        cameraFollow.setFramingPose(framingPose);
        if (framingPose && previousNpcId !== activeConversationActor.npcId) {
          cameraFollow.snap(player);
        }
        if (isDebugTimingEnabled) framingMs = performance.now() - framingStart;
      } else {
        conversationFraming = null;
        cameraFollow.setFramingPose(null);
      }

      const proximityStart = isDebugTimingEnabled ? performance.now() : 0;
      proximity.update(player.x, player.z, activeScene.npcActors);
      if (isDebugTimingEnabled) proximityMs = performance.now() - proximityStart;
      const cameraStart = isDebugTimingEnabled ? performance.now() : 0;
      cameraFollow.update(dt, player);
      if (isDebugTimingEnabled) cameraMs = performance.now() - cameraStart;

      const sceneStart = isDebugTimingEnabled ? performance.now() : 0;
      sceneElapsed += dt;
      activeScene.instance.update?.(dt, sceneElapsed);
      if (isDebugTimingEnabled) sceneMs = performance.now() - sceneStart;
    }

    if ((import.meta.env.DEV || import.meta.env.VITE_E2E === '1') && window.__game && typeof (window.__game as unknown as Record<string, unknown>).framingReport !== 'function') {
      (window.__game as unknown as Record<string, unknown>).framingReport = (npcId: string) => buildFramingReport(npcId);
    }

    const renderStart = isDebugTimingEnabled ? performance.now() : 0;
    ctx.renderer.render(ctx.scene, ctx.camera);
    if (isDebugTimingEnabled) renderMs = performance.now() - renderStart;
    drawCalls = ctx.renderer.info.render.calls;
    triangles = ctx.renderer.info.render.triangles;
    if (frameMs > 0) frameStats.record(frameMs);
    if (isDebugTimingEnabled) {
      appendFramePhase({
        timestamp: time,
        totalMs: performance.now() - profileFrameStart,
        playerMs,
        npcMs,
        framingMs,
        proximityMs,
        cameraMs,
        sceneMs,
        renderMs,
        conversation: snapshot.exploration === 'conversation',
      });
    }
  });

  const api: GameEngine = {
    bridge,

    frameStats(): FrameStats {
      return frameStats.toContract(drawCalls, triangles);
    },

    teleport(x: number, z: number): void {
      if (!player || !cameraFollow || !activeScene) return;
      player.teleport(x, z, player.yaw);
      syncAvatarToPlayerInstant();
      cameraFollow.snap(player);
      proximity.update(player.x, player.z, activeScene.npcActors);
    },

    teleportToNpc(npcId: string): DebugTeleportResult {
      return executeDebugTeleportToNpc(npcId);
    },

    worldReady(): boolean {
      if (!activeScene || !player || !cameraFollow || disposed) return false;
      const snapshot = options.getSnapshot();
      return snapshot.screen === 'exploring' && snapshot.planetId === activeScene.planetId;
    },

    playerPosition(): { x: number; z: number } | null {
      if (!player) return null;
      return { x: player.x, z: player.z };
    },

    cameraPosition(): { x: number; y: number; z: number } | null {
      if (!cameraFollow) return null;
      return { x: cameraFollow.camera.position.x, y: cameraFollow.camera.position.y, z: cameraFollow.camera.position.z };
    },

    framingReport(npcId: string): FramingReport | null {
      return buildFramingReport(npcId);
    },

    settleCamera(): FramingReport | null {
      if (!cameraFollow || !player || !activeScene) return null;
      const snapshot = options.getSnapshot();
      if (snapshot.exploration !== 'conversation' || !snapshot.activeNpcId) return null;
      const activeNpcId = snapshot.activeNpcId;
      const activeNpc = activeScene.npcActors.get(activeNpcId);
      if (!activeNpc) return null;

      let pose =
        conversationFraming?.npcId === activeNpcId && conversationFraming.pose && conversationFraming.passed
          ? conversationFraming.pose
          : updateConversationFraming(activeNpc);
      if (!pose) return null;

      let guard = 0;
      while (conversationFraming && !conversationFraming.passed && !conversationFraming.exhausted && guard < 8) {
        guard += 1;
        const recomputed = updateConversationFraming(activeNpc);
        if (!recomputed) break;
        pose = recomputed;
      }
      if (!pose) return null;

      syncAvatarToPlayerInstant();
      cameraFollow.setFramingPose(pose);
      ctx.camera.position.set(pose.camera.x, pose.camera.y, pose.camera.z);
      ctx.camera.lookAt(pose.look.x, pose.look.y, pose.look.z);
      ctx.camera.updateProjectionMatrix();
      ctx.camera.updateMatrixWorld(true);
      ctx.renderer.render(ctx.scene, ctx.camera);

      conversationFraming = {
        npcId: activeNpcId,
        pose: {
          camera: { ...pose.camera },
          look: { ...pose.look },
        },
        passed: true,
        refreshInFrames: Number.MAX_SAFE_INTEGER,
        searchPhase: 'passing',
        retryOffset: 0,
        quickCandidates: conversationFraming?.quickCandidates ?? { passing: [], fallback: [] },
        bestSoFar: conversationFraming?.bestSoFar ?? null,
        exhausted: true,
        searchAnchorPlayerX: player.x,
        searchAnchorPlayerZ: player.z,
        searchAnchorNpcX: activeNpc.object.position.x,
        searchAnchorNpcZ: activeNpc.object.position.z,
        nextSearchAllowedAt: sceneElapsed + FRAMING_RETRY_COOLDOWN_SECONDS,
        repositioned: conversationFraming?.repositioned ?? false,
        debugSettled: true,
      };
      conversationFraming.passed = true;
      return buildFramingReport(activeNpcId);
    },

    debugTimings(): DebugTimingSnapshot {
      return readDebugTimings();
    },

    dispose(): void {
      disposed = true;
      unsubscribe();
      input.dispose();
      unloadScene();
      if (avatar) {
        ctx.scene.remove(avatar.object);
        avatar.dispose?.();
      }
      ctx.dispose();
    },
  };

  return api;
}
