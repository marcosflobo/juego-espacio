import * as THREE from 'three';
import type { PlanetId } from '../../contracts/content.ts';

export type SolarMapMode = 'landing' | 'planet-select';

export interface SolarMapPlanet {
  id: PlanetId;
  available: boolean;
}

export interface SolarMapMetrics {
  fps: number;
  drawCalls: number;
  triangles: number;
}

export interface SolarMapCallbacks {
  onHoverChange?: (planetId: PlanetId | null) => void;
  onFocusChange?: (planetId: PlanetId) => void;
  onActivate?: (planetId: PlanetId) => void;
}

export interface SolarMapSceneOptions extends SolarMapCallbacks {
  root: HTMLElement;
  planets: readonly SolarMapPlanet[];
  mode: SolarMapMode;
  reducedMotion: boolean;
}

interface PlanetVisual {
  id: PlanetId;
  root: THREE.Object3D;
  mesh: THREE.InstancedMesh;
  halo: THREE.Mesh;
  available: boolean;
  basePosition: THREE.Vector3;
  orbitRadius: number;
  orbitAngle: number;
  orbitSpeed: number;
  rotationSpeed: number;
  targetScale: number;
}

const PLANET_ORDER: readonly PlanetId[] = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];

const PLANET_CONFIG: Record<PlanetId, { voxelRadius: number; color: number; orbitRadius: number; orbitSpeed: number; rotationSpeed: number }> = {
  mercury: { voxelRadius: 2, color: 0xb9a48b, orbitRadius: 3.3, orbitSpeed: 0.9, rotationSpeed: 1.3 },
  venus: { voxelRadius: 3, color: 0xe9b58e, orbitRadius: 5.2, orbitSpeed: 0.78, rotationSpeed: 1.05 },
  earth: { voxelRadius: 3, color: 0x5ba4de, orbitRadius: 7.2, orbitSpeed: 0.65, rotationSpeed: 1.35 },
  mars: { voxelRadius: 2, color: 0xce6d4f, orbitRadius: 9.1, orbitSpeed: 0.57, rotationSpeed: 1.22 },
  jupiter: { voxelRadius: 4, color: 0xd3a57d, orbitRadius: 12.2, orbitSpeed: 0.42, rotationSpeed: 1.8 },
  saturn: { voxelRadius: 4, color: 0xdfc37f, orbitRadius: 15.2, orbitSpeed: 0.34, rotationSpeed: 1.55 },
  uranus: { voxelRadius: 3, color: 0x8dd7d4, orbitRadius: 18.1, orbitSpeed: 0.26, rotationSpeed: 1.12 },
  neptune: { voxelRadius: 3, color: 0x5d74d8, orbitRadius: 21.1, orbitSpeed: 0.22, rotationSpeed: 1.09 },
};

const SUN_COLOR = 0xffc15e;

export interface SolarMapSceneHandle {
  readonly root: HTMLDivElement;
  setMode(mode: SolarMapMode): void;
  setFocusedPlanet(planetId: PlanetId | null): void;
  focusStep(step: 1 | -1): PlanetId;
  activateFocusedPlanet(): void;
  getFocusedPlanet(): PlanetId | null;
  getMetrics(): SolarMapMetrics;
  dispose(): void;
}

export function createSolarMapScene(options: SolarMapSceneOptions): SolarMapSceneHandle {
  const { root, planets, reducedMotion } = options;
  const mapRoot = document.createElement('div');
  mapRoot.className = 'ui-solar-map';
  mapRoot.tabIndex = options.mode === 'planet-select' ? 0 : -1;

  const canvas = document.createElement('canvas');
  canvas.className = 'ui-solar-map-canvas';
  mapRoot.append(canvas);
  root.append(mapRoot);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 140);
  camera.position.set(0, 5.5, 25);
  camera.lookAt(0, 0.6, 0);

  const ambient = new THREE.AmbientLight(0xbcd2ff, 0.75);
  const keyLight = new THREE.DirectionalLight(0xffddb4, 1.15);
  keyLight.position.set(11, 16, 8);
  scene.add(ambient, keyLight);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2(10, 10);
  const disposers: Array<() => void> = [];
  const trackedGeometries = new Set<THREE.BufferGeometry>();
  const trackedMaterials = new Set<THREE.Material>();

  const registerMesh = (mesh: THREE.Mesh | THREE.InstancedMesh): void => {
    trackedGeometries.add(mesh.geometry);
    if (Array.isArray(mesh.material)) {
      for (const material of mesh.material) trackedMaterials.add(material);
    } else {
      trackedMaterials.add(mesh.material);
    }
  };

  addStarField(scene, registerMesh);
  addAsteroidBelt(scene, registerMesh);

  const visualsById = new Map<PlanetId, PlanetVisual>();
  const pickables: THREE.Object3D[] = [];

  const sun = createVoxelBody(5, SUN_COLOR);
  sun.position.set(0, 0, 0);
  scene.add(sun);
  registerMesh(sun);

  for (const [index, id] of PLANET_ORDER.entries()) {
    const config = PLANET_CONFIG[id];
    const planet = planets.find((entry) => entry.id === id);
    if (!planet) continue;

    const planetRoot = new THREE.Object3D();
    const body = createVoxelBody(config.voxelRadius, config.color);
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(config.voxelRadius * 0.65, config.voxelRadius * 1.05, 32),
      new THREE.MeshBasicMaterial({ color: 0xffde9f, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
    );
    halo.rotation.x = Math.PI * 0.5;
    body.scale.setScalar(0.35);
    halo.scale.setScalar(0.36);
    planetRoot.add(halo, body);
    scene.add(planetRoot);

    registerMesh(body);
    registerMesh(halo);

    const basePosition = new THREE.Vector3((index - 3.5) * 2.45, index % 2 === 0 ? 0.35 : -0.15, index % 3 === 0 ? -0.8 : 0.5);
    planetRoot.position.copy(basePosition);

    if (id === 'saturn') {
      const saturnRing = createSaturnRing(config.voxelRadius);
      saturnRing.scale.setScalar(0.35);
      planetRoot.add(saturnRing);
      registerMesh(saturnRing);
    }
    if (id === 'uranus') {
      body.rotation.z = THREE.MathUtils.degToRad(98);
    }

    const visual: PlanetVisual = {
      id,
      root: planetRoot,
      mesh: body,
      halo,
      available: planet.available,
      basePosition,
      orbitRadius: config.orbitRadius,
      orbitAngle: index * 0.68,
      orbitSpeed: config.orbitSpeed,
      rotationSpeed: config.rotationSpeed,
      targetScale: 1,
    };
    visualsById.set(id, visual);
    pickables.push(body);
  }

  let mode: SolarMapMode = options.mode;
  let rafId = 0;
  let disposed = false;
  let lastTime = performance.now();
  let hoveredId: PlanetId | null = null;
  let focusedId: PlanetId | null = null;
  let fps = 0;
  let sampleFrames = 0;
  let sampleStart = performance.now();
  let drawCalls = 0;
  let triangles = 0;
  let timeSinceRender = 0;

  const syncModeInteractivity = (): void => {
    mapRoot.dataset.mode = mode;
    mapRoot.tabIndex = mode === 'planet-select' ? 0 : -1;
    mapRoot.setAttribute('aria-hidden', mode === 'landing' ? 'true' : 'false');
    mapRoot.style.pointerEvents = mode === 'planet-select' ? 'auto' : 'none';
  };

  const setHover = (planetId: PlanetId | null): void => {
    if (hoveredId === planetId) return;
    hoveredId = planetId;
    options.onHoverChange?.(planetId);
  };

  const highlightId = (): PlanetId | null => hoveredId ?? focusedId;

  const refreshHighlights = (): void => {
    const activeId = highlightId();
    for (const visual of visualsById.values()) {
      const isActive = visual.id === activeId;
      visual.targetScale = isActive ? 1.12 : 1;
      const haloMaterial = visual.halo.material as THREE.MeshBasicMaterial;
      haloMaterial.opacity = isActive ? 0.78 : 0;
      haloMaterial.color.setHex(visual.available ? 0xffe6b8 : 0x8c98b6);
    }
  };

  const updateHoverFromPointer = (): void => {
    if (mode !== 'planet-select') return;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pickables, false);
    const top = hits[0];
    if (!top || !(top.object instanceof THREE.InstancedMesh)) {
      setHover(null);
      refreshHighlights();
      return;
    }
    const id = [...visualsById.values()].find((entry) => entry.mesh === top.object)?.id ?? null;
    setHover(id);
    if (id) focusedId = id;
    refreshHighlights();
  };

  const getPointer = (event: PointerEvent): void => {
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
  };

  const onPointerMove = (event: PointerEvent): void => {
    getPointer(event);
    updateHoverFromPointer();
  };

  const onPointerLeave = (): void => {
    setHover(null);
    refreshHighlights();
  };

  const onClick = (): void => {
    const selected = hoveredId ?? focusedId;
    if (!selected) return;
    if (!visualsById.get(selected)?.available) return;
    options.onActivate?.(selected);
  };

  const selectStep = (step: 1 | -1): PlanetId => {
    const ids = PLANET_ORDER;
    const currentIndex = focusedId ? ids.indexOf(focusedId) : -1;
    const base = currentIndex < 0 ? (step === 1 ? 0 : ids.length - 1) : (currentIndex + step + ids.length) % ids.length;
    focusedId = ids[base] ?? ids[0]!;
    options.onFocusChange?.(focusedId);
    refreshHighlights();
    return focusedId;
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (mode !== 'planet-select') return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      selectStep(1);
      return;
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      selectStep(-1);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      const selected = focusedId ?? hoveredId;
      if (!selected) return;
      event.preventDefault();
      if (visualsById.get(selected)?.available) options.onActivate?.(selected);
    }
  };

  const onFocus = (): void => {
    if (mode !== 'planet-select') return;
    if (!focusedId) focusedId = PLANET_ORDER[0]!;
    options.onFocusChange?.(focusedId);
    refreshHighlights();
  };

  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('click', onClick);
  mapRoot.addEventListener('keydown', onKeyDown);
  mapRoot.addEventListener('focus', onFocus);
  disposers.push(
    () => canvas.removeEventListener('pointermove', onPointerMove),
    () => canvas.removeEventListener('pointerleave', onPointerLeave),
    () => canvas.removeEventListener('click', onClick),
    () => mapRoot.removeEventListener('keydown', onKeyDown),
    () => mapRoot.removeEventListener('focus', onFocus),
  );

  const resize = (): void => {
    const width = Math.max(1, mapRoot.clientWidth);
    const height = Math.max(1, mapRoot.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  resize();
  const resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(mapRoot);
  disposers.push(() => resizeObserver.disconnect());

  const tick = (now: number): void => {
    if (disposed) return;
    const dt = Math.min((now - lastTime) * 0.001, 0.05);
    lastTime = now;
    timeSinceRender += dt;
    const motion = reducedMotion ? 0 : 1;
    const smooth = reducedMotion ? 1 : 1 - Math.exp(-10 * dt);

    for (const visual of visualsById.values()) {
      if (mode === 'landing') {
        visual.orbitAngle += dt * visual.orbitSpeed * 0.55 * (reducedMotion ? 0.2 : 1);
        visual.root.position.set(Math.cos(visual.orbitAngle) * visual.orbitRadius * 0.65, visual.basePosition.y, Math.sin(visual.orbitAngle) * visual.orbitRadius * 0.36);
      } else {
        visual.root.position.lerp(visual.basePosition, smooth);
      }

      visual.mesh.rotation.y += dt * visual.rotationSpeed * motion;
      const target = visual.targetScale;
      const current = visual.mesh.scale.x;
      const next = reducedMotion ? target : current + (target - current) * Math.min(1, dt * 10);
      visual.mesh.scale.setScalar(next * 0.35);
      visual.halo.scale.setScalar(next * 0.36);
    }

    const targetFps = import.meta.env.VITE_E2E === '1' ? 30 : 60;
    const renderStep = reducedMotion ? 1 / 12 : 1 / targetFps;
    if (timeSinceRender < renderStep) {
      if (!disposed) rafId = window.requestAnimationFrame(tick);
      return;
    }
    timeSinceRender = 0;

    renderer.render(scene, camera);
    drawCalls = renderer.info.render.calls;
    triangles = renderer.info.render.triangles;
    sampleFrames += 1;
    const elapsed = now - sampleStart;
    if (elapsed >= 1000) {
      fps = (sampleFrames * 1000) / elapsed;
      sampleFrames = 0;
      sampleStart = now;
    }

    if (!disposed) rafId = window.requestAnimationFrame(tick);
  };

  syncModeInteractivity();
  refreshHighlights();
  rafId = window.requestAnimationFrame(tick);

  return {
    root: mapRoot,
    setMode(nextMode: SolarMapMode): void {
      if (mode === nextMode) return;
      mode = nextMode;
      hoveredId = null;
      refreshHighlights();
      syncModeInteractivity();
    },
    setFocusedPlanet(planetId: PlanetId | null): void {
      focusedId = planetId;
      refreshHighlights();
    },
    focusStep(step: 1 | -1): PlanetId {
      return selectStep(step);
    },
    activateFocusedPlanet(): void {
      const selected = focusedId ?? hoveredId;
      if (!selected) return;
      if (!visualsById.get(selected)?.available) return;
      options.onActivate?.(selected);
    },
    getFocusedPlanet(): PlanetId | null {
      return focusedId;
    },
    getMetrics(): SolarMapMetrics {
      return { fps, drawCalls, triangles };
    },
    dispose(): void {
      disposed = true;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      for (const dispose of disposers) dispose();
      for (const geometry of trackedGeometries) geometry.dispose();
      for (const material of trackedMaterials) material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      mapRoot.remove();
    },
  };
}

function createVoxelBody(radius: number, color: number): THREE.InstancedMesh {
  const points = voxelSpherePoints(radius);
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0.04, flatShading: true });
  const mesh = new THREE.InstancedMesh(geometry, material, points.length);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const matrix = new THREE.Matrix4();
  const colorMixer = new THREE.Color(color);
  for (const [index, point] of points.entries()) {
    matrix.makeTranslation(point.x, point.y, point.z);
    mesh.setMatrixAt(index, matrix);
    const shade = 0.85 + ((index % 7) / 7) * 0.3;
    mesh.setColorAt(index, colorMixer.clone().multiplyScalar(shade));
  }
  mesh.instanceColor!.needsUpdate = true;
  return mesh;
}

function createSaturnRing(radius: number): THREE.InstancedMesh {
  const count = 72;
  const geometry = new THREE.BoxGeometry(0.58, 0.12, 0.28);
  const material = new THREE.MeshStandardMaterial({ color: 0xe7d6a5, roughness: 0.95, metalness: 0.01, flatShading: true });
  const ring = new THREE.InstancedMesh(geometry, material, count);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    position.set(Math.cos(angle) * radius * 1.9, 0, Math.sin(angle) * radius * 1.9);
    quaternion.setFromAxisAngle(up, angle);
    matrix.compose(position, quaternion, scale);
    ring.setMatrixAt(index, matrix);
  }
  ring.rotation.x = THREE.MathUtils.degToRad(12);
  return ring;
}

function addStarField(scene: THREE.Scene, registerMesh: (mesh: THREE.Mesh | THREE.InstancedMesh) => void): void {
  const count = 220;
  const positions = new Float32Array(count * 3);
  for (let index = 0; index < count; index += 1) {
    const x = THREE.MathUtils.randFloatSpread(120);
    const y = THREE.MathUtils.randFloatSpread(70);
    const z = THREE.MathUtils.randFloatSpread(120);
    positions[index * 3] = x;
    positions[index * 3 + 1] = y;
    positions[index * 3 + 2] = z;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({ size: 0.23, color: 0xf3f8ff, transparent: true, opacity: 0.75 });
  const points = new THREE.Points(geometry, material);
  scene.add(points);
  registerMesh(points as unknown as THREE.Mesh);
}

function addAsteroidBelt(scene: THREE.Scene, registerMesh: (mesh: THREE.Mesh | THREE.InstancedMesh) => void): void {
  const count = 96;
  const geometry = new THREE.BoxGeometry(0.16, 0.16, 0.16);
  const material = new THREE.MeshStandardMaterial({ color: 0x8b8da6, roughness: 1, metalness: 0.01, flatShading: true });
  const belt = new THREE.InstancedMesh(geometry, material, count);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const axis = new THREE.Vector3(0, 1, 0);
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    const radius = 11 + (index % 9) * 0.22;
    position.set(Math.cos(angle) * radius, THREE.MathUtils.randFloatSpread(0.45), Math.sin(angle) * radius * 0.45);
    quaternion.setFromAxisAngle(axis, angle * 0.4);
    const scalar = 0.85 + (index % 4) * 0.2;
    scale.set(scalar, scalar, scalar);
    matrix.compose(position, quaternion, scale);
    belt.setMatrixAt(index, matrix);
  }
  scene.add(belt);
  registerMesh(belt);
}

function voxelSpherePoints(radius: number): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  const limit = radius * radius + 0.3;
  for (let x = -radius; x <= radius; x += 1) {
    for (let y = -radius; y <= radius; y += 1) {
      for (let z = -radius; z <= radius; z += 1) {
        const distanceSq = x * x + y * y + z * z;
        if (distanceSq > limit) continue;
        points.push(new THREE.Vector3(x, y, z));
      }
    }
  }
  return points;
}
