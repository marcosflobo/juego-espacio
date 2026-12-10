import { Box3, Color, Fog, PerspectiveCamera, Raycaster, Vector3 } from 'three';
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
  const boxA = new Box3();
  const boxB = new Box3();
  const boxCenter = new Vector3();
  const boxCorner = new Vector3();
  const projected = new Vector3();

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

  const projectBox = (object: Object3D, camera: PerspectiveCamera, width: number, height: number, box: Box3) => {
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
      rect: {
        left,
        top,
        right,
        bottom,
        width: right - left,
        height: bottom - top,
        area: (right - left) * (bottom - top),
      } satisfies ScreenRect,
      centerWorld: box.getCenter(boxCenter.clone()),
    };
  };

  const hasTerrainOcclusion = (cameraPosition: Vector3, npcHead: Vector3): boolean => {
    if (!activeScene) return true;
    rayDirection.copy(npcHead).sub(cameraPosition);
    const distance = rayDirection.length();
    if (distance < 1e-3) return false;
    rayDirection.multiplyScalar(1 / distance);
    raycaster.set(cameraPosition, rayDirection);
    raycaster.near = 0.05;
    raycaster.far = Math.max(0.06, distance - 0.05);
    return raycaster.intersectObject(activeScene.instance.root, true).length > 0;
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
    const npcBody = projectBox(npc.object, camera, width, height, boxA);
    const avatarBody = projectBox(avatar.object, camera, width, height, boxB);

    const npcBodyCenter = npcBody ? projectPoint(npcBody.centerWorld, camera, width, height) : null;
    const avatarCenter = avatarBody ? projectPoint(avatarBody.centerWorld, camera, width, height) : null;

    const overlap = overlapArea(npcBody?.rect ?? null, avatarBody?.rect ?? null);
    const overlapRatio = npcBody?.rect.area ? overlap / npcBody.rect.area : 1;

    const ground = activeScene.instance.collision.groundHeight(camera.position.x, camera.position.z);
    const cameraGroundClearance = ground == null ? null : camera.position.y - ground;
    const cameraAboveGround = cameraGroundClearance != null && cameraGroundClearance >= 0.4 - 1e-3;

    const lineOfSightClear = !hasTerrainOcclusion(camera.position, bubbleWorld);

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
      lineOfSightClear;

    return {
      npcId,
      viewport: { width, height },
      npcHead,
      npcBodyCenter,
      avatarCenter,
      npcBodyBox: npcBody?.rect ?? null,
      avatarBox: avatarBody?.rect ?? null,
      overlapArea: overlap,
      overlapRatio,
      cameraGroundClearance,
      cameraAboveGround,
      lineOfSightClear,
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

  const pickConversationPose = (npc: NpcActor): CameraPose | null => {
    if (!player || !activeScene || !avatar) return null;

    const dx = npc.object.position.x - player.x;
    const dz = npc.object.position.z - player.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-4) return null;

    const inv = 1 / dist;
    const dirX = dx * inv;
    const dirZ = dz * inv;
    const sideX = dirZ;
    const sideZ = -dirX;

    let bestPose: CameraPose | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    const lookBaseY = npc.object.position.y + 1.1;
    const sideSigns: readonly number[] = [1, -1];
    const backOffsets: readonly number[] = [1.2, 1.8, 2.4];
    const sideOffsets: readonly number[] = [1.8, 2.4];
    const heights: readonly number[] = [1.8, 2.4, 3.0];

    for (const sideSign of sideSigns) {
      for (const back of backOffsets) {
        for (const side of sideOffsets) {
          for (const lift of heights) {
            const x = player.x - dirX * back + sideX * sideSign * side;
            const z = player.z - dirZ * back + sideZ * sideSign * side;
            const ground = activeScene.instance.collision.groundHeight(x, z);
            if (ground == null) continue;
            const y = Math.max(player.y, npc.object.position.y, ground) + lift;

            const pose: CameraPose = {
              camera: { x, y, z },
              look: {
                x: npc.object.position.x + sideX * sideSign * 0.15,
                y: lookBaseY,
                z: npc.object.position.z + sideZ * sideSign * 0.15,
              },
            };

            const report = evaluateConversationPose(pose, npc.npcId);
            if (!report) continue;

            let score = 0;
            if (!report.lineOfSightClear) score += 1_000;
            if (!report.cameraAboveGround) score += 1_000;
            if (!report.npcOnScreen) score += 500;
            if (!report.avatarOnScreen) score += 500;
            if (!report.npcInUpper60) score += 250;
            score += Math.max(0, report.overlapRatio - MAX_NPC_OVERLAP_RATIO) * 2_000;
            score += report.overlapRatio * 80;

            const npcXTarget = report.viewport.width * 0.42;
            const avatarXTarget = report.viewport.width * 0.62;
            score += Math.abs((report.npcBodyCenter?.x ?? npcXTarget) - npcXTarget) * 0.04;
            score += Math.abs((report.avatarCenter?.x ?? avatarXTarget) - avatarXTarget) * 0.025;

            if (score < bestScore) {
              bestScore = score;
              bestPose = pose;
            }
          }
        }
      }
    }

    return bestPose;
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
        cameraFollow.setFramingPose(pickConversationPose(activeConversationActor));
      } else {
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
      const yaw = npc.object.rotation.y;
      const x = npc.object.position.x - Math.sin(yaw) * 2.1;
      const z = npc.object.position.z - Math.cos(yaw) * 2.1;
      player.teleport(x, z, lookYaw(x, z, npc.object.position.x, npc.object.position.z));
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
