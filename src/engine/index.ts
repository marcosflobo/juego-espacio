import { Color, Fog } from 'three';
import type { AssetManifest } from '../contracts/assets.ts';
import type { PlanetContentFile, PlanetId } from '../contracts/content.ts';
import type { FrameStats } from '../contracts/debug.ts';
import type { EventBus } from '../contracts/events.ts';
import type { GameSessionSnapshot } from '../contracts/session.ts';
import { createCharacterWithFallback, CharacterLoader } from './characterLoader.ts';
import type { CharacterInstance } from './character.ts';
import { FrameStatsCollector } from './frameStats.ts';
import { KeyboardInput, NO_MOVE_INTENT } from './input.ts';
import { NpcActor } from './npcActor.ts';
import { PlayerController } from './playerController.ts';
import { ProximitySystem } from './proximity.ts';
import { createRenderContext } from './renderContext.ts';
import { ThirdPersonCamera } from './thirdPersonCamera.ts';
import type { RuntimeSceneManager } from '../scenes/runtime/index.ts';
import type { PlanetSceneInstance } from '../contracts/planet-scene.ts';

const MAX_DELTA_SECONDS = 0.1;
const AVATAR_FALLBACK_COLORS: Readonly<Record<string, number>> = {
  'avatar-a': 0x3f7fbf,
  'avatar-b': 0xd9822b,
};

export const DEV_ASSET_MANIFEST: AssetManifest = {
  version: 1,
  avatars: [
    { id: 'avatar-a', name: { es: 'Avatar A' }, model: 'assets/test/avatar-a.glb' },
    { id: 'avatar-b', name: { es: 'Avatar B' }, model: 'assets/test/avatar-b.glb' },
  ],
  humanoidAnimations: 'assets/test/animations.glb',
  robotAnimations: 'assets/test/animations.glb',
  robotVariants: [
    { id: 'robot-red', base: 'assets/test/robot-base.glb' },
    { id: 'robot-ochre', base: 'assets/test/robot-base.glb' },
    { id: 'robot-white', base: 'assets/test/robot-base.glb' },
    { id: 'robot-teal', base: 'assets/test/robot-base.glb' },
    { id: 'robot-blue', base: 'assets/test/robot-base.glb' },
  ],
  audio: [],
};

interface ActiveScene {
  readonly planetId: PlanetId;
  readonly instance: PlanetSceneInstance;
  readonly npcActors: Map<string, NpcActor>;
}

export interface GameEngine {
  frameStats(): FrameStats;
  teleport(x: number, z: number): void;
  teleportToNpc(npcId: string): void;
  playerPosition(): { x: number; z: number } | null;
  dispose(): void;
}

export interface GameEngineOptions {
  container: HTMLElement;
  bus: EventBus;
  getSnapshot: () => GameSessionSnapshot;
  sceneManager: RuntimeSceneManager;
  planets: readonly PlanetContentFile[];
  manifest?: AssetManifest;
}

function assetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path}`;
}

async function optionalRobotModelUrl(path: string): Promise<string | null> {
  try {
    const response = await fetch(assetUrl(path), { method: 'HEAD' });
    return response.ok ? assetUrl(path) : null;
  } catch {
    return null;
  }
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

export function createGameEngine(options: GameEngineOptions): GameEngine {
  const manifest = options.manifest ?? DEV_ASSET_MANIFEST;
  const planetsById = new Map<PlanetId, PlanetContentFile>();
  for (const planet of options.planets) {
    planetsById.set(planet.planet.id, planet);
  }

  const ctx = createRenderContext(options.container);
  const input = new KeyboardInput();
  const frameStats = new FrameStatsCollector(120);
  const proximity = new ProximitySystem(options.bus);
  const characterLoader = new CharacterLoader(assetUrl(manifest.humanoidAnimations));
  const robotModelUrlPromise = optionalRobotModelUrl('assets/test/robot-base.glb');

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
    const loaded = await createCharacterWithFallback(characterLoader, assetUrl(entry.model), fallbackColor);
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

    const instance = await options.sceneManager.loadById(content.planet.environment.sceneModule, assetUrl);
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
    const robotModelUrl = await robotModelUrlPromise;

    for (const npc of content.npcs) {
      const spawn = instance.npcSpawns[npc.spawnId];
      if (!spawn) continue;
      const actor = await NpcActor.create({ npcId: npc.id, variantId: npc.appearanceVariant, modelUrl: robotModelUrl });
      if (disposed || token !== loadToken) {
        actor.dispose();
        continue;
      }
      const y = instance.collision.groundHeight(spawn.position.x, spawn.position.z) ?? spawn.position.y;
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

  let lastTime: number | null = null;
  ctx.renderer.setAnimationLoop((time: number) => {
    const frameMs = lastTime == null ? 0 : time - lastTime;
    lastTime = time;
    const dt = Math.min(frameMs / 1000, MAX_DELTA_SECONDS);

    const snapshot = options.getSnapshot();

    if (activeScene && player && cameraFollow) {
      const movementIntent = snapshot.exploration === 'free' ? input.intent() : NO_MOVE_INTENT;
      player.update(dt, movementIntent);

      if (avatar) {
        avatar.object.position.set(player.x, player.y, player.z);
        avatar.object.rotation.y = player.yaw;
        avatar.update(dt, { forwardSpeed: player.measuredForwardSpeed, turnRate: player.turnRate });
      }

      for (const [npcId, actor] of activeScene.npcActors) {
        actor.update(dt, player.x, player.z, snapshot.activeNpcId === npcId);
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
      player.teleport(x, z, player.yaw);
      cameraFollow.snap(player);
    },

    playerPosition(): { x: number; z: number } | null {
      if (!player) return null;
      return { x: player.x, z: player.z };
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
