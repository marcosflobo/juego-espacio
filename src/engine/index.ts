import { Color, Fog, Vector3 } from 'three';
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
import { ThirdPersonCamera } from './thirdPersonCamera.ts';

const MAX_DELTA_SECONDS = 0.1;
const AVATAR_FALLBACK_COLORS: Readonly<Record<string, number>> = {
  'avatar-a': 0x3f7fbf,
  'avatar-b': 0xd9822b,
};
const NPC_BUBBLE_HEIGHT = 1.3;

interface ActiveScene {
  readonly planetId: PlanetId;
  readonly instance: PlanetSceneInstance;
  readonly npcActors: Map<string, NpcActor>;
}

export interface GameEngine {
  readonly bridge: WorldScreenBridge;
  frameStats(): FrameStats;
  teleport(x: number, z: number): void;
  teleportToNpc(npcId: string): void;
  playerPosition(): { x: number; z: number } | null;
  cameraPosition(): { x: number; y: number; z: number } | null;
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

  const orientPlayerToNpc = (dt: number, npc: NpcActor): void => {
    if (!player) return;
    const targetYaw = lookYaw(player.x, player.z, npc.object.position.x, npc.object.position.z);
    const before = player.yaw;
    const delta = shortestAngle(player.yaw, targetYaw);
    player.yaw = wrapAngle(player.yaw + damp(0, delta, 12, dt));
    player.turnRate = shortestAngle(before, player.yaw) / Math.max(dt, 1e-4);
  };

  const bridge: WorldScreenBridge = {
    npcBubbleAnchor(npcId: string) {
      if (!activeScene) return null;
      const actor = activeScene.npcActors.get(npcId);
      if (!actor) return null;

      actor.object.updateWorldMatrix(true, false);
      bubbleWorld.setFromMatrixPosition(actor.object.matrixWorld);
      bubbleWorld.y += NPC_BUBBLE_HEIGHT;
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
      for (const pair of activeScene.npcActors.entries()) {
        const npcId = pair[0];
        const actor = pair[1];
        const talking = snapshot.activeNpcId === npcId;
        if (talking) activeConversationActor = actor;
        actor.update(dt, player.x, player.z, talking);
      }

      if (activeConversationActor && snapshot.exploration === 'conversation') {
        orientPlayerToNpc(dt, activeConversationActor);
        cameraFollow.setConversationTarget({
          x: activeConversationActor.object.position.x,
          y: activeConversationActor.object.position.y,
          z: activeConversationActor.object.position.z,
        });
      } else {
        cameraFollow.setConversationTarget(null);
      }

      if (avatar) {
        avatar.object.position.set(player.x, player.y, player.z);
        avatar.object.rotation.y = player.yaw;
        avatar.update(dt, { forwardSpeed: player.measuredForwardSpeed, turnRate: player.turnRate });
      }

      proximity.update(player.x, player.z, activeScene.npcActors);
      cameraFollow.update(dt, player);

      sceneElapsed += dt;
      activeScene.instance.update?.(dt, sceneElapsed);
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
