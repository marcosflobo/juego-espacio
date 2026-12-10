import { Box3, Color, Fog, PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { AssetManifest } from '../contracts/assets.ts';
import type { PlanetContentFile, PlanetId } from '../contracts/content.ts';
import type { FrameStats } from '../contracts/debug.ts';
import type { EventBus } from '../contracts/events.ts';
import type { CollisionProvider, PlanetSceneInstance } from '../contracts/planet-scene.ts';
import type { GameSessionSnapshot } from '../contracts/session.ts';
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
const MAX_NPC_OVERLAP_RATIO = 0.15;
const LOS_CLEAR_THRESHOLD = 0.6;
const MAX_CAMERA_PITCH_DEG = 35;
const AVATAR_WINDOW_MAX_Y_RATIO = 0.68;
const SKY_BAND_NDC_Y = 0.72;
const SKY_CLEAR_DISTANCE = 120;
const SKY_CLEAR_MIN_HEIGHT = 0.6;
const SKY_SAMPLE_DISTANCES: readonly number[] = [10, 18, 30, 45, 65, 90, 120];
const FRAMING_REEVALUATE_FRAMES = 600;
const FRAMING_REEVALUATE_FRAMES_FAILING = 90;

const FRAMING_BACK_OFFSETS: readonly number[] = [1.1, 1.8, 2.7, 3.8];
const FRAMING_SIDE_OFFSETS: readonly number[] = [1.4, 2.2, 3.1, 3.9];
const FRAMING_HEIGHT_OFFSETS: readonly number[] = [1.4, 2.1, 3.0];
const FRAMING_LOOK_Y_OFFSETS: readonly number[] = [-0.05, 0.2];
const FRAMING_LOOK_SIDE_OFFSETS: readonly number[] = [0.12, 0.34];
const SKY_RAY_SAMPLE_X: readonly number[] = [-0.55, 0, 0.55];

interface ActiveScene {
  readonly planetId: PlanetId;
  readonly instance: PlanetSceneInstance;
  readonly npcActors: Map<string, NpcActor>;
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
  clear: boolean;
}

interface ConversationPoseSelection {
  pose: CameraPose | null;
  report: FramingReport | null;
  passed: boolean;
}

interface ScoredPoseCandidate {
  pose: CameraPose;
  report: FramingReport;
  score: number;
}

interface ConversationFramingState {
  npcId: string;
  pose: CameraPose | null;
  report: FramingReport | null;
  passed: boolean;
  refreshInFrames: number;
  repositioned: boolean;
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
  pitchDeg: number;
  skyVisible: boolean;
  avatarAboveWindow: boolean;
  npcInUpper60: boolean;
  npcOnScreen: boolean;
  avatarOnScreen: boolean;
  passes: boolean;
}

export interface GameEngine {
  readonly bridge: WorldScreenBridge;
  frameStats(): FrameStats;
  teleport(x: number, z: number): void;
  teleportToNpc(npcId: string): void;
  playerPosition(): { x: number; z: number } | null;
  cameraPosition(): { x: number; y: number; z: number } | null;
  framingReport(npcId: string): FramingReport | null;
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
  const losTargets = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const losNpcCenter = new Vector3();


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

    activeScene = { planetId, instance, npcActors };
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

  const projectBox = (object: Object3D, camera: PerspectiveCamera, width: number, height: number, box: Box3): ScreenRect | null => {
    box.setFromObject(object);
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

  const isOccludedByScene = (cameraPosition: Vector3, targetWorld: Vector3): boolean => {
    if (!activeScene) return true;
    rayDirection.copy(targetWorld).sub(cameraPosition);
    const distance = rayDirection.length();
    if (distance < 1e-3) return false;
    rayDirection.multiplyScalar(1 / distance);
    raycaster.set(cameraPosition, rayDirection);
    raycaster.near = 0.05;
    raycaster.far = Math.max(0.06, distance - 0.05);
    rayHits.length = 0;
    raycaster.intersectObject(activeScene.instance.root, true, rayHits);
    return rayHits.length > 0;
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

  const sampleLineOfSight = (cameraPosition: Vector3, npcObject: Object3D): FramingLineOfSight => {
    boxA.setFromObject(npcObject);
    if (boxA.isEmpty()) {
      return { visiblePoints: 0, totalPoints: 0, clearRatio: 0, clear: false };
    }

    const min = boxA.min;
    const max = boxA.max;
    const height = Math.max(0.01, max.y - min.y);
    const width = Math.max(0.01, max.x - min.x);

    losNpcCenter.set((min.x + max.x) * 0.5, (min.y + max.y) * 0.5, (min.z + max.z) * 0.5);

    losTargets[0]!.set(losNpcCenter.x, max.y - height * 0.06, losNpcCenter.z);
    losTargets[1]!.set(losNpcCenter.x, min.y + height * 0.74, losNpcCenter.z);
    losTargets[2]!.set(losNpcCenter.x, min.y + height * 0.46, losNpcCenter.z);
    losTargets[3]!.set(min.x + width * 0.2, min.y + height * 0.66, losNpcCenter.z);
    losTargets[4]!.set(max.x - width * 0.2, min.y + height * 0.66, losNpcCenter.z);

    let visiblePoints = 0;
    for (const target of losTargets) {
      if (!isOccludedByScene(cameraPosition, target)) visiblePoints += 1;
    }

    const totalPoints = losTargets.length;
    const clearRatio = totalPoints > 0 ? visiblePoints / totalPoints : 0;
    return {
      visiblePoints,
      totalPoints,
      clearRatio,
      clear: clearRatio >= LOS_CLEAR_THRESHOLD,
    };
  };

  const buildFramingReportFromCamera = (npcId: string, camera: PerspectiveCamera): FramingReport | null => {
    if (!activeScene || !avatar) return null;
    const npc = activeScene.npcActors.get(npcId);
    if (!npc) return null;

    const width = ctx.renderer.domElement.clientWidth || ctx.renderer.domElement.width;
    const height = ctx.renderer.domElement.clientHeight || ctx.renderer.domElement.height;

    npc.object.updateWorldMatrix(true, false);
    avatar.object.updateWorldMatrix(true, false);

    bubbleWorld.setFromMatrixPosition(npc.object.matrixWorld);
    bubbleWorld.y += NPC_HEAD_HEIGHT;

    const npcHead = projectPoint(bubbleWorld, camera, width, height);
    const npcBodyBox = projectBox(npc.object, camera, width, height, boxA);
    const avatarBox = projectBox(avatar.object, camera, width, height, boxB);

    const npcBodyCenter = npcBodyBox ? projectPoint(boxA.getCenter(boxCenter), camera, width, height) : null;
    const avatarCenter = avatarBox ? projectPoint(boxB.getCenter(boxCenter), camera, width, height) : null;

    const overlap = overlapArea(npcBodyBox, avatarBox);
    const overlapRatio = npcBodyBox?.area ? overlap / npcBodyBox.area : 1;

    const ground = activeScene.instance.collision.groundHeight(camera.position.x, camera.position.z);
    const cameraGroundClearance = ground == null ? null : camera.position.y - ground;
    const cameraAboveGround = cameraGroundClearance != null && cameraGroundClearance >= 0.4 - 1e-3;

    const lineOfSight = sampleLineOfSight(camera.position, npc.object);
    const lineOfSightClear = lineOfSight.clear;

    camera.getWorldDirection(rayDirection);
    const pitchDeg = Math.asin(Math.max(-1, Math.min(1, -rayDirection.y))) * (180 / Math.PI);
    const skyVisible = sampleSkyVisibility(camera);
    const avatarAboveWindow = (avatarCenter?.visible ?? false) && (avatarCenter?.y ?? height + 1) <= height * AVATAR_WINDOW_MAX_Y_RATIO;

    const npcInUpper60 =
      npcHead.visible &&
      npcHead.y <= height * UPPER_VIEWPORT_RATIO &&
      (npcBodyCenter?.visible ?? false) &&
      (npcBodyCenter?.y ?? height + 1) <= height * UPPER_VIEWPORT_RATIO;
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
      avatarAboveWindow;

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
      pitchDeg,
      skyVisible,
      avatarAboveWindow,
      npcInUpper60,
      npcOnScreen,
      avatarOnScreen,
      passes,
    };
  };

  const buildFramingReport = (npcId: string): FramingReport | null => buildFramingReportFromCamera(npcId, ctx.camera);

  const orientPlayerToNpc = (dt: number, npc: NpcActor): void => {
    if (!player) return;
    const targetYaw = lookYaw(player.x, player.z, npc.object.position.x, npc.object.position.z);
    const before = player.yaw;
    const delta = shortestAngle(player.yaw, targetYaw);
    player.yaw = wrapAngle(player.yaw + damp(0, delta, 12, dt));
    player.turnRate = shortestAngle(before, player.yaw) / Math.max(dt, 1e-4);
  };

  const evaluateConversationPose = (pose: CameraPose, npcId: string): FramingReport | null => {
    evalCamera.fov = ctx.camera.fov;
    evalCamera.aspect = ctx.camera.aspect;
    evalCamera.near = ctx.camera.near;
    evalCamera.far = ctx.camera.far;
    evalCamera.position.set(pose.camera.x, pose.camera.y, pose.camera.z);
    evalCamera.lookAt(pose.look.x, pose.look.y, pose.look.z);
    evalCamera.updateProjectionMatrix();
    evalCamera.updateMatrixWorld(true);
    return buildFramingReportFromCamera(npcId, evalCamera);
  };

  const scoreConversationReport = (report: FramingReport): number => {
    let score = 0;
    if (!report.lineOfSightClear) score += 2_200;
    if (!report.cameraAboveGround) score += 1_200;
    if (!report.npcOnScreen) score += 900;
    if (!report.avatarOnScreen) score += 600;
    if (!report.npcInUpper60) score += 700;
    if (!report.skyVisible) score += 1_400;
    if (!report.avatarAboveWindow) score += 1_200;

    score += Math.max(0, report.pitchDeg - MAX_CAMERA_PITCH_DEG) * 180;
    score += Math.max(0, report.pitchDeg - 31) * 45;
    score += Math.max(0, report.overlapRatio - MAX_NPC_OVERLAP_RATIO) * 4_000;
    score += Math.max(0, report.overlapRatio - 0.1) * 850;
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

  const pickConversationPose = (npc: NpcActor): ConversationPoseSelection => {
    if (!player || !activeScene || !avatar) {
      return { pose: null, report: null, passed: false };
    }

    const dx = npc.object.position.x - player.x;
    const dz = npc.object.position.z - player.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-4) {
      return { pose: null, report: null, passed: false };
    }

    const inv = 1 / dist;
    const dirX = dx * inv;
    const dirZ = dz * inv;
    const sideX = dirZ;
    const sideZ = -dirX;

    const sidePreference = Math.sign((player.x - npc.object.position.x) * sideX + (player.z - npc.object.position.z) * sideZ) || 1;
    const sideSigns: readonly number[] = [sidePreference, -sidePreference];

    let bestAny: ScoredPoseCandidate | null = null;
    let bestPassing: ScoredPoseCandidate | null = null;

    const lookBaseY = npc.object.position.y + 1.1;

    for (const sideSign of sideSigns) {
      for (const back of FRAMING_BACK_OFFSETS) {
        for (const side of FRAMING_SIDE_OFFSETS) {
          for (const lift of FRAMING_HEIGHT_OFFSETS) {
            for (const lookYOffset of FRAMING_LOOK_Y_OFFSETS) {
              for (const lookSideOffset of FRAMING_LOOK_SIDE_OFFSETS) {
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

                const report = evaluateConversationPose(pose, npc.npcId);
                if (!report) continue;

                const score = scoreConversationReport(report);
                const candidate: ScoredPoseCandidate = { pose, report, score };

                if (!bestAny || score < bestAny.score) bestAny = candidate;

                if (report.passes && (!bestPassing || score < bestPassing.score)) {
                  bestPassing = candidate;
                  if (score <= 260) {
                    return { pose, report, passed: true };
                  }
                }
              }
            }
          }
        }
      }
    }

    const selected = bestPassing ?? bestAny;
    return {
      pose: selected?.pose ?? null,
      report: selected?.report ?? null,
      passed: selected?.report.passes ?? false,
    };
  };

  const updateConversationFraming = (npc: NpcActor): CameraPose | null => {
    if (!player) return null;

    const cached = conversationFraming;
    if (cached && cached.npcId === npc.npcId && cached.refreshInFrames > 0 && cached.pose) {
      cached.refreshInFrames -= 1;
      return cached.pose;
    }

    const selection = pickConversationPose(npc);

    conversationFraming = {
      npcId: npc.npcId,
      pose: selection.pose,
      report: selection.report,
      passed: selection.passed,
      refreshInFrames: selection.passed ? FRAMING_REEVALUATE_FRAMES : FRAMING_REEVALUATE_FRAMES_FAILING,
      repositioned: false,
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

  let lastTime: number | null = null;
  ctx.renderer.setAnimationLoop((time: number) => {
    const frameMs = lastTime == null ? 0 : time - lastTime;
    lastTime = time;
    const dt = Math.min(frameMs / 1000, MAX_DELTA_SECONDS);

    const snapshot = options.getSnapshot();

    if (activeScene && player && cameraFollow) {
      const movementIntent = snapshot.exploration === 'free' ? input.intent() : NO_MOVE_INTENT;
      player.update(dt, movementIntent);

      let activeConversationActor: NpcActor | null = null;
      for (const [npcId, actor] of activeScene.npcActors) {
        const talking = snapshot.activeNpcId === npcId;
        if (talking) activeConversationActor = actor;
        actor.update(dt, player.x, player.z, talking);
      }

      if (activeConversationActor && snapshot.exploration === 'conversation') {
        orientPlayerToNpc(dt, activeConversationActor);
      }

      if (avatar) {
        avatar.object.position.set(player.x, player.y, player.z);
        avatar.object.rotation.y = player.yaw;
        avatar.update(dt, { forwardSpeed: player.measuredForwardSpeed, turnRate: player.turnRate });
      }

      if (activeConversationActor && snapshot.exploration === 'conversation') {
        const previousNpcId = conversationFraming?.npcId ?? null;
        const framingPose = updateConversationFraming(activeConversationActor);
        cameraFollow.setFramingPose(framingPose);
        if (framingPose && previousNpcId !== activeConversationActor.npcId) {
          cameraFollow.snap(player);
        }
      } else {
        conversationFraming = null;
        cameraFollow.setFramingPose(null);
      }

      proximity.update(player.x, player.z, activeScene.npcActors);
      cameraFollow.update(dt, player);

      sceneElapsed += dt;
      activeScene.instance.update?.(dt, sceneElapsed);
    }

    if ((import.meta.env.DEV || import.meta.env.VITE_E2E === '1') && window.__game && typeof (window.__game as unknown as Record<string, unknown>).framingReport !== 'function') {
      (window.__game as unknown as Record<string, unknown>).framingReport = (npcId: string) => buildFramingReport(npcId);
    }

    ctx.renderer.render(ctx.scene, ctx.camera);
    drawCalls = ctx.renderer.info.render.calls;
    triangles = ctx.renderer.info.render.triangles;
    if (frameMs > 0) frameStats.record(frameMs);
  });

  const api: GameEngine = {
    bridge,

    frameStats(): FrameStats {
      return frameStats.toContract(drawCalls, triangles);
    },

    teleport(x: number, z: number): void {
      if (!player || !cameraFollow) return;
      player.teleport(x, z, player.yaw);
      cameraFollow.snap(player);
    },

    teleportToNpc(npcId: string): void {
      if (!player || !cameraFollow || !activeScene) return;
      const npc = activeScene.npcActors.get(npcId);
      if (!npc) return;

      const startX = player.x;
      const startZ = player.z;
      let placed = false;

      const distances: readonly number[] = [1.45, 1.8, 2.15, 2.35];
      const angleSteps = 12;

      for (const distance of distances) {
        for (let i = 0; i < angleSteps; i += 1) {
          const angle = (Math.PI * 2 * i) / angleSteps;
          const x = npc.object.position.x + Math.sin(angle) * distance;
          const z = npc.object.position.z + Math.cos(angle) * distance;
          player.teleport(x, z, lookYaw(x, z, npc.object.position.x, npc.object.position.z));

          const moved = Math.hypot(player.x - x, player.z - z) < 0.12;
          if (moved) {
            placed = true;
            break;
          }
        }
        if (placed) break;
      }

      if (!placed && Math.hypot(player.x - startX, player.z - startZ) < 0.01) return;
      cameraFollow.snap(player);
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
