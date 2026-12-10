import { CharacterLoader, loadCharactersWithFallback } from './characterLoader';
import type { CharacterInstance } from './character';
import { GridCollider } from './collision';
import type { SpikeDebugApi, SpikeStats } from './debugApi';
import { FrameStats } from './frameStats';
import { KeyboardInput } from './input';
import { PlayerController } from './playerController';
import { createRenderContext } from './renderContext';
import { createRockField } from './rocks';
import { StatsOverlay } from './statsOverlay';
import { VoxelTerrain } from './terrain';
import { buildTerrainMeshes } from './terrainMesh';
import { ThirdPersonCamera } from './thirdPersonCamera';

const MAX_DELTA_SECONDS = 0.1;
const PLAYER_RADIUS = 0.3;
const MAX_STEP_HEIGHT = 0.5;
const ROCK_COUNT = 150;
const SPAWN = { x: 0, z: 0, yaw: 0 };
const COMPANION = { x: 1.6, z: 3, yaw: Math.PI * 0.85, radius: 0.35 };

const assetUrl = (path: string): string => `${import.meta.env.BASE_URL}${path}`;

export interface SpikeHandle {
  dispose(): void;
}

/** Mounts the Phase 0 engine validation scene into `container`. */
export function mountSpike(container: HTMLElement): SpikeHandle {
  const ctx = createRenderContext(container);
  const { renderer, scene, camera } = ctx;

  const terrain = new VoxelTerrain();
  const rockField = createRockField(terrain, {
    count: ROCK_COUNT,
    seed: terrain.seed + 1,
    keepClear: [
      { x: SPAWN.x, z: SPAWN.z, radius: 5 },
      { x: COMPANION.x, z: COMPANION.z, radius: 1.5 },
    ],
  });
  scene.add(buildTerrainMeshes(terrain));
  scene.add(rockField.mesh);

  const collider = new GridCollider(terrain, PLAYER_RADIUS, MAX_STEP_HEIGHT);
  collider.obstacles.push({ x: COMPANION.x, z: COMPANION.z, radius: COMPANION.radius });
  const player = new PlayerController(collider);
  player.teleport(SPAWN.x, SPAWN.z, SPAWN.yaw);
  const follow = new ThirdPersonCamera(camera, terrain);
  follow.snap(player);
  const input = new KeyboardInput();

  let playerCharacter: CharacterInstance | null = null;
  let companionCharacter: CharacterInstance | null = null;
  let characterSource: SpikeStats['characterSource'] = 'loading';
  let disposed = false;
  const loader = new CharacterLoader(assetUrl('assets/test/animations.glb'));
  void loadCharactersWithFallback(loader, [
    { url: assetUrl('assets/test/avatar-a.glb'), fallbackColor: 0x3f7fbf },
    { url: assetUrl('assets/test/avatar-b.glb'), fallbackColor: 0xd9822b },
  ]).then(([a, b]) => {
    if (disposed || !a || !b) return;
    playerCharacter = a;
    companionCharacter = b;
    characterSource = a.source;
    const companionGround = terrain.heightAt(COMPANION.x, COMPANION.z);
    b.object.position.set(COMPANION.x, companionGround, COMPANION.z);
    b.object.rotation.y = COMPANION.yaw;
    scene.add(a.object, b.object);
  });

  const frameStats = new FrameStats();
  const overlay = new StatsOverlay(container);
  let drawCalls = 0;
  let triangles = 0;
  const readStats = (): SpikeStats => ({ ...frameStats.snapshot(), drawCalls, triangles, characterSource });

  let lastTime: number | null = null;
  renderer.setAnimationLoop((time: number) => {
    const cpuStart = performance.now();
    const frameMs = lastTime === null ? 0 : time - lastTime;
    lastTime = time;
    const dt = Math.min(frameMs / 1000, MAX_DELTA_SECONDS);

    player.update(dt, input.intent());
    if (playerCharacter) {
      playerCharacter.object.position.set(player.x, player.y, player.z);
      playerCharacter.object.rotation.y = player.yaw;
      playerCharacter.update(dt, { speed: player.measuredSpeed, turnRate: player.turnRate });
    }
    companionCharacter?.update(dt, { speed: 0, turnRate: 0 });
    follow.update(dt, player);

    renderer.render(scene, camera);
    drawCalls = renderer.info.render.calls;
    triangles = renderer.info.render.triangles;
    if (frameMs > 0) frameStats.record(frameMs, performance.now() - cpuStart);
    overlay.update(dt, readStats);
  });

  const api: SpikeDebugApi = {
    stats: readStats,
    player: {
      get x() {
        return player.x;
      },
      get y() {
        return player.y;
      },
      get z() {
        return player.z;
      },
      get yaw() {
        return player.yaw;
      },
    },
    teleport(x, z, yaw) {
      player.teleport(x, z, yaw);
      follow.snap(player);
    },
    heightAt: (x, z) => terrain.heightAt(x, z),
    rocks: () => rockField.rocks.map(({ x, z, halfSize }) => ({ x, z, halfSize })),
    terrain: { width: terrain.width, depth: terrain.depth, cellSize: terrain.cellSize },
  };
  window.__spike = api;

  return {
    dispose() {
      disposed = true;
      input.dispose();
      overlay.dispose();
      ctx.dispose();
      if (window.__spike === api) delete window.__spike;
    },
  };
}
