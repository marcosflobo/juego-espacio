import * as THREE from 'three';
import type { PlanetId } from '../../contracts/content.ts';

export type SolarMapMode = 'landing' | 'planet-select';

export interface SolarMapPlanet {
  id: PlanetId;
  available: boolean;
}

export interface ProjectedCircle {
  id: PlanetId;
  x: number;
  y: number;
  r: number;
}

export interface SolarMapMetrics {
  fps: number;
  drawCalls: number;
  triangles: number;
  canvas: { width: number; height: number };
  planets: ProjectedCircle[];
  sun: { x: number; y: number; r: number } | null;
}

export interface SolarMapCallbacks {
  onHoverChange?: (planetId: PlanetId | null) => void;
  onFocusChange?: (planetId: PlanetId) => void;
  onActivate?: (planetId: PlanetId) => void;
}

export interface SolarMapSceneOptions extends SolarMapCallbacks {
  root: HTMLElement;
  planets: readonly SolarMapPlanet[];
  planetLabel: (planetId: PlanetId) => string;
  mode: SolarMapMode;
  reducedMotion: boolean;
}

interface PlanetVisual {
  id: PlanetId;
  root: THREE.Object3D;
  mesh: THREE.InstancedMesh;
  halo: THREE.Mesh;
  labelText: string;
  available: boolean;
  basePosition: THREE.Vector3;
  orbitAngle: number;
  orbitSpeed: number;
  rotationSpeed: number;
  bodyRadius: number;
  bodyScale: number;
  radiusMultiplier: number;
  targetScale: number;
}

const PLANET_ORDER: readonly PlanetId[] = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];

const PLANET_CONFIG: Record<
  PlanetId,
  {
    voxelRadius: number;
    color: number;
    bodyScale: number;
    orbitSpeed: number;
    rotationSpeed: number;
    radiusMultiplier: number;
    style: 'solid' | 'earth' | 'jupiter';
  }
> = {
  mercury: { voxelRadius: 2, color: 0xb9a38b, bodyScale: 0.58, orbitSpeed: 0.72, rotationSpeed: 1.3, radiusMultiplier: 1, style: 'solid' },
  venus: { voxelRadius: 2, color: 0xe7b48b, bodyScale: 0.62, orbitSpeed: 0.65, rotationSpeed: 1.12, radiusMultiplier: 1, style: 'solid' },
  earth: { voxelRadius: 2, color: 0x4ea2e8, bodyScale: 0.66, orbitSpeed: 0.62, rotationSpeed: 1.24, radiusMultiplier: 1, style: 'earth' },
  mars: { voxelRadius: 2, color: 0xcb6548, bodyScale: 0.6, orbitSpeed: 0.59, rotationSpeed: 1.11, radiusMultiplier: 1, style: 'solid' },
  jupiter: { voxelRadius: 3, color: 0xcd9f77, bodyScale: 0.82, orbitSpeed: 0.5, rotationSpeed: 1.02, radiusMultiplier: 1, style: 'jupiter' },
  saturn: { voxelRadius: 3, color: 0xe4c887, bodyScale: 0.76, orbitSpeed: 0.46, rotationSpeed: 1.04, radiusMultiplier: 1.42, style: 'solid' },
  uranus: { voxelRadius: 3, color: 0x8dd8d8, bodyScale: 0.68, orbitSpeed: 0.41, rotationSpeed: 1, radiusMultiplier: 1, style: 'solid' },
  neptune: { voxelRadius: 3, color: 0x5c75dd, bodyScale: 0.67, orbitSpeed: 0.37, rotationSpeed: 0.98, radiusMultiplier: 1, style: 'solid' },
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

  const label = document.createElement('div');
  label.className = 'ui-map-planet-label';
  label.hidden = true;
  mapRoot.append(label);
  root.append(mapRoot);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 180);
  camera.position.set(1.8, 18.5, 33);
  camera.lookAt(3.2, 0, -6.5);

  const ambient = new THREE.AmbientLight(0xb9d1ff, 0.78);
  const keyLight = new THREE.DirectionalLight(0xffddb4, 1.15);
  keyLight.position.set(13, 16, 8);
  scene.add(ambient, keyLight);

  const starField = createStarField();
  scene.add(starField.points);

  const beltRoot = new THREE.Object3D();
  const asteroidBelt = createAsteroidBelt();
  beltRoot.add(asteroidBelt);
  scene.add(beltRoot);

  const trackedGeometries = new Set<THREE.BufferGeometry>([starField.geometry, asteroidBelt.geometry]);
  const trackedMaterials = new Set<THREE.Material>([starField.material, asteroidBelt.material as THREE.Material]);
  const disposers: Array<() => void> = [];

  const registerMesh = (mesh: THREE.Mesh | THREE.InstancedMesh): void => {
    trackedGeometries.add(mesh.geometry);
    if (Array.isArray(mesh.material)) {
      for (const material of mesh.material) trackedMaterials.add(material);
    } else {
      trackedMaterials.add(mesh.material);
    }
  };

  const visualsById = new Map<PlanetId, PlanetVisual>();
  const pickables: THREE.Object3D[] = [];

  const sunRoot = new THREE.Object3D();
  const sun = createVoxelBody(6, SUN_COLOR, 'solid');
  sun.scale.setScalar(1.12);
  sunRoot.add(sun);
  scene.add(sunRoot);
  registerMesh(sun);

  for (const [index, id] of PLANET_ORDER.entries()) {
    const config = PLANET_CONFIG[id];
    const planet = planets.find((entry) => entry.id === id);
    if (!planet) continue;

    const rootNode = new THREE.Object3D();
    const body = createVoxelBody(config.voxelRadius, config.color, config.style);
    body.scale.setScalar(config.bodyScale);

    const halo = new THREE.Mesh(
      new THREE.RingGeometry(config.voxelRadius * 0.95, config.voxelRadius * 1.42, 42),
      new THREE.MeshBasicMaterial({ color: 0xffe6b8, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
    );
    halo.rotation.x = Math.PI * 0.5;
    halo.scale.setScalar(config.bodyScale);
    rootNode.add(halo, body);

    if (id === 'saturn') {
      const saturnRing = createSaturnRing(config.voxelRadius);
      saturnRing.scale.setScalar(config.bodyScale);
      rootNode.add(saturnRing);
      registerMesh(saturnRing);
    }
    if (id === 'uranus') body.rotation.z = THREE.MathUtils.degToRad(98);

    scene.add(rootNode);
    registerMesh(body);
    registerMesh(halo);

    const visual: PlanetVisual = {
      id,
      root: rootNode,
      mesh: body,
      halo,
      labelText: options.planetLabel(id),
      available: planet.available,
      basePosition: new THREE.Vector3(-15 + index * 4.8, 0, -6),
      orbitAngle: index * 0.7,
      orbitSpeed: config.orbitSpeed,
      rotationSpeed: config.rotationSpeed,
      bodyRadius: config.voxelRadius,
      bodyScale: config.bodyScale,
      radiusMultiplier: config.radiusMultiplier,
      targetScale: 1,
    };
    visualsById.set(id, visual);
    pickables.push(body);
  }

  const pointerRaycaster = new THREE.Raycaster();
  const layoutRaycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2(10, 10);
  const ndcPoint = new THREE.Vector2();
  const layoutPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const layoutHit = new THREE.Vector3();
  const tempWorld = new THREE.Vector3();
  const tempRight = new THREE.Vector3();
  const tempProjected = new THREE.Vector3();
  const tempProjectedEdge = new THREE.Vector3();
  const projectedPlanets: ProjectedCircle[] = [];
  let projectedSun: { x: number; y: number; r: number } | null = null;

  let mode: SolarMapMode = options.mode;
  let rafId = 0;
  let disposed = false;
  let lastTime = performance.now();
  let hoveredId: PlanetId | null = null;
  let focusedId: PlanetId | null = null;
  let fps = 0;
  let drawCalls = 0;
  let triangles = 0;
  let sampleFrames = 0;
  let sampleStart = performance.now();

  const updateLayout = (): void => {
    const visuals = PLANET_ORDER.map((id) => visualsById.get(id)).filter((entry): entry is PlanetVisual => Boolean(entry));
    if (visuals.length === 0) return;
    const left = -0.66;
    const right = 0.8;
    const rowY = mode === 'landing' ? 0.11 : 0.14;
    for (const [index, visual] of visuals.entries()) {
      const t = visuals.length <= 1 ? 0 : index / (visuals.length - 1);
      const ndcX = left + (right - left) * t;
      const point = pointOnGroundFromNdc(ndcX, rowY);
      if (!point) continue;
      visual.basePosition.copy(point);
      visual.basePosition.z += Math.sin(index * 0.6) * 0.46;
      visual.basePosition.y = 0.18 + (index % 2 === 0 ? 0.06 : -0.02);
      if (mode === 'planet-select') visual.root.position.copy(visual.basePosition);
    }

    const mars = visualsById.get('mars');
    const jupiter = visualsById.get('jupiter');
    if (mars && jupiter) {
      beltRoot.position.copy(mars.basePosition).lerp(jupiter.basePosition, 0.5);
      beltRoot.position.y = -0.12;
      beltRoot.position.z -= 0.32;
    }

    const sunAnchor = pointOnGroundFromNdc(-1.2, 0.09);
    if (sunAnchor) {
      sunRoot.position.copy(sunAnchor);
      sunRoot.position.y = 3.15;
      sunRoot.position.z -= 3.1;
    }
  };

  const highlightId = (): PlanetId | null => (mode === 'planet-select' ? hoveredId ?? focusedId : null);

  const refreshHighlights = (): void => {
    const activeId = highlightId();
    for (const visual of visualsById.values()) {
      const active = visual.id === activeId;
      visual.targetScale = active ? 1.15 : 1;
      const haloMaterial = visual.halo.material as THREE.MeshBasicMaterial;
      haloMaterial.opacity = active ? 0.86 : 0;
      haloMaterial.color.setHex(visual.available ? 0xffe6b8 : 0x8b9ab9);
    }

    if (!activeId) {
      label.hidden = true;
      return;
    }
    const visual = visualsById.get(activeId);
    if (!visual) return;
    label.textContent = visual.labelText;
    label.hidden = false;
  };

  const setHover = (planetId: PlanetId | null): void => {
    if (hoveredId === planetId) return;
    hoveredId = planetId;
    options.onHoverChange?.(planetId);
    refreshHighlights();
  };

  const updateHoverFromPointer = (): void => {
    if (mode !== 'planet-select') return;
    pointerRaycaster.setFromCamera(pointer, camera);
    const hit = pointerRaycaster.intersectObjects(pickables, false)[0];
    if (!hit || !(hit.object instanceof THREE.InstancedMesh)) {
      setHover(null);
      return;
    }
    const id = [...visualsById.values()].find((visual) => visual.mesh === hit.object)?.id ?? null;
    if (id) focusedId = id;
    setHover(id);
  };

  const syncModeInteractivity = (): void => {
    mapRoot.dataset.mode = mode;
    mapRoot.tabIndex = mode === 'planet-select' ? 0 : -1;
    mapRoot.setAttribute('aria-hidden', mode === 'landing' ? 'true' : 'false');
    mapRoot.style.pointerEvents = mode === 'planet-select' ? 'auto' : 'none';
    if (mode === 'landing') label.hidden = true;
  };

  const selectStep = (step: 1 | -1): PlanetId => {
    const currentIndex = focusedId ? PLANET_ORDER.indexOf(focusedId) : -1;
    const nextIndex = currentIndex < 0 ? (step === 1 ? 0 : PLANET_ORDER.length - 1) : (currentIndex + step + PLANET_ORDER.length) % PLANET_ORDER.length;
    focusedId = PLANET_ORDER[nextIndex] ?? PLANET_ORDER[0]!;
    options.onFocusChange?.(focusedId);
    refreshHighlights();
    return focusedId;
  };

  const onPointerMove = (event: PointerEvent): void => {
    const bounds = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - bounds.left) / Math.max(1, bounds.width)) * 2 - 1;
    pointer.y = -((event.clientY - bounds.top) / Math.max(1, bounds.height)) * 2 + 1;
    updateHoverFromPointer();
  };
  const onPointerLeave = (): void => setHover(null);
  const onClick = (): void => {
    const selected = hoveredId ?? focusedId;
    if (!selected || !visualsById.get(selected)?.available) return;
    options.onActivate?.(selected);
  };
  const onFocus = (): void => {
    if (mode !== 'planet-select') return;
    if (!focusedId) focusedId = PLANET_ORDER[0]!;
    options.onFocusChange?.(focusedId);
    refreshHighlights();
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
      if (!selected || !visualsById.get(selected)?.available) return;
      event.preventDefault();
      options.onActivate?.(selected);
    }
  };

  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('click', onClick);
  mapRoot.addEventListener('focus', onFocus);
  mapRoot.addEventListener('keydown', onKeyDown);
  disposers.push(
    () => canvas.removeEventListener('pointermove', onPointerMove),
    () => canvas.removeEventListener('pointerleave', onPointerLeave),
    () => canvas.removeEventListener('click', onClick),
    () => mapRoot.removeEventListener('focus', onFocus),
    () => mapRoot.removeEventListener('keydown', onKeyDown),
  );

  const resize = (): void => {
    const width = Math.max(1, mapRoot.clientWidth);
    const height = Math.max(1, mapRoot.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    updateLayout();
  };
  resize();
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(mapRoot);
  disposers.push(() => resizeObserver.disconnect());

  const tick = (now: number): void => {
    if (disposed) return;
    const dt = Math.min((now - lastTime) * 0.001, 0.05);
    lastTime = now;
    const motion = reducedMotion ? 0.2 : 1;
    const smooth = reducedMotion ? 1 : 1 - Math.exp(-10 * dt);

    sunRoot.rotation.y += dt * 0.1 * motion;

    let visualIndex = 0;
    for (const visual of visualsById.values()) {
      if (mode === 'landing') {
        visual.orbitAngle += dt * visual.orbitSpeed * 0.42 * motion;
        visual.root.position.set(
          visual.basePosition.x + Math.cos(visual.orbitAngle) * 0.38,
          visual.basePosition.y + Math.sin(visual.orbitAngle * 1.3) * 0.16,
          visual.basePosition.z + Math.sin(visual.orbitAngle) * 0.32,
        );
      } else {
        visual.root.position.lerp(visual.basePosition, smooth);
      }

      visual.mesh.rotation.y += dt * visual.rotationSpeed * motion;
      const next = reducedMotion ? visual.targetScale : visual.mesh.scale.x / visual.bodyScale + (visual.targetScale - visual.mesh.scale.x / visual.bodyScale) * Math.min(1, dt * 10);
      visual.mesh.scale.setScalar(next * visual.bodyScale);
      visual.halo.scale.setScalar(next * visual.bodyScale);
      if (visualIndex === 0 && mode === 'planet-select' && !focusedId && !hoveredId) focusedId = visual.id;
      visualIndex += 1;
    }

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

    updateProjectedMetrics();
    updateFloatingLabel();

    rafId = window.requestAnimationFrame(tick);
  };

  const updateProjectedMetrics = (): void => {
    projectedPlanets.length = 0;
    for (const id of PLANET_ORDER) {
      const visual = visualsById.get(id);
      if (!visual) continue;
      const scaleFactor = visual.mesh.scale.x / visual.bodyScale;
      const circle = projectCircle(visual.root.getWorldPosition(tempWorld), visual.bodyRadius * visual.bodyScale * visual.radiusMultiplier * scaleFactor);
      if (circle) projectedPlanets.push({ id, ...circle });
    }
    const sunCircle = projectCircle(sunRoot.getWorldPosition(tempWorld), 6 * 1.12);
    projectedSun = sunCircle ? { ...sunCircle } : null;
  };

  const updateFloatingLabel = (): void => {
    const activeId = highlightId();
    if (!activeId) {
      label.hidden = true;
      return;
    }
    const visual = visualsById.get(activeId);
    if (!visual) return;
    const scaleFactor = visual.mesh.scale.x / visual.bodyScale;
    const projected = projectCircle(visual.root.getWorldPosition(tempWorld), visual.bodyRadius * visual.bodyScale * scaleFactor);
    if (!projected) {
      label.hidden = true;
      return;
    }
    label.style.left = `${projected.x}px`;
    label.style.top = `${projected.y - projected.r - 8}px`;
    label.hidden = false;
  };

  function pointOnGroundFromNdc(x: number, y: number): THREE.Vector3 | null {
    ndcPoint.set(x, y);
    layoutRaycaster.setFromCamera(ndcPoint, camera);
    return layoutRaycaster.ray.intersectPlane(layoutPlane, layoutHit) ? layoutHit.clone() : null;
  }

  function projectCircle(center: THREE.Vector3, radiusWorld: number): { x: number; y: number; r: number } | null {
    tempProjected.copy(center).project(camera);
    if (tempProjected.z < -1 || tempProjected.z > 1) return null;
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const x = (tempProjected.x * 0.5 + 0.5) * width;
    const y = (-tempProjected.y * 0.5 + 0.5) * height;
    tempRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    tempProjectedEdge.copy(center).addScaledVector(tempRight, radiusWorld).project(camera);
    const edgeX = (tempProjectedEdge.x * 0.5 + 0.5) * width;
    const edgeY = (-tempProjectedEdge.y * 0.5 + 0.5) * height;
    const r = Math.max(1, Math.hypot(edgeX - x, edgeY - y));
    return { x, y, r };
  }

  syncModeInteractivity();
  updateLayout();
  refreshHighlights();
  rafId = window.requestAnimationFrame(tick);

  return {
    root: mapRoot,
    setMode(nextMode: SolarMapMode): void {
      if (mode === nextMode) return;
      mode = nextMode;
      hoveredId = null;
      updateLayout();
      syncModeInteractivity();
      refreshHighlights();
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
      if (!selected || !visualsById.get(selected)?.available) return;
      options.onActivate?.(selected);
    },
    getFocusedPlanet(): PlanetId | null {
      return focusedId;
    },
    getMetrics(): SolarMapMetrics {
      return {
        fps,
        drawCalls,
        triangles,
        canvas: { width: canvas.clientWidth, height: canvas.clientHeight },
        planets: projectedPlanets.map((entry) => ({ ...entry })),
        sun: projectedSun ? { ...projectedSun } : null,
      };
    },
    dispose(): void {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      for (const dispose of disposers) dispose();
      for (const geometry of trackedGeometries) geometry.dispose();
      for (const material of trackedMaterials) material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      mapRoot.remove();
    },
  };
}

function createVoxelBody(radius: number, color: number, style: 'solid' | 'earth' | 'jupiter'): THREE.InstancedMesh {
  const points = voxelSpherePoints(radius);
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0.04, flatShading: true });
  const mesh = new THREE.InstancedMesh(geometry, material, points.length);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const matrix = new THREE.Matrix4();
  const base = new THREE.Color(color);
  const jupA = new THREE.Color(0xe4c49f);
  const jupB = new THREE.Color(0xb6845f);
  const earthOcean = new THREE.Color(0x4ea2e8);
  const earthLand = new THREE.Color(0x6ecb7d);
  for (const [index, point] of points.entries()) {
    matrix.makeTranslation(point.x, point.y, point.z);
    mesh.setMatrixAt(index, matrix);
    const shade = 0.84 + ((index % 7) / 7) * 0.28;
    let tint = base.clone();
    if (style === 'jupiter') tint = (Math.abs(point.y) % 2 === 0 ? jupA : jupB).clone();
    if (style === 'earth') tint = (point.x + point.y + point.z) % 3 === 0 ? earthLand.clone() : earthOcean.clone();
    mesh.setColorAt(index, tint.multiplyScalar(shade));
  }
  mesh.instanceColor!.needsUpdate = true;
  return mesh;
}

function createSaturnRing(radius: number): THREE.InstancedMesh {
  const count = 84;
  const geometry = new THREE.BoxGeometry(0.5, 0.1, 0.22);
  const material = new THREE.MeshStandardMaterial({ color: 0xe9d8a9, roughness: 0.95, metalness: 0.01, flatShading: true });
  const ring = new THREE.InstancedMesh(geometry, material, count);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    position.set(Math.cos(angle) * radius * 1.35, 0, Math.sin(angle) * radius * 1.35);
    quaternion.setFromAxisAngle(up, angle);
    matrix.compose(position, quaternion, scale);
    ring.setMatrixAt(index, matrix);
  }
  ring.rotation.x = THREE.MathUtils.degToRad(13);
  return ring;
}

function createStarField(): { points: THREE.Points; geometry: THREE.BufferGeometry; material: THREE.PointsMaterial } {
  const count = 220;
  const positions = new Float32Array(count * 3);
  for (let index = 0; index < count; index += 1) {
    positions[index * 3] = THREE.MathUtils.randFloatSpread(140);
    positions[index * 3 + 1] = THREE.MathUtils.randFloatSpread(76);
    positions[index * 3 + 2] = THREE.MathUtils.randFloatSpread(140);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({ size: 0.22, color: 0xf3f8ff, transparent: true, opacity: 0.72 });
  return { points: new THREE.Points(geometry, material), geometry, material };
}

function createAsteroidBelt(): THREE.InstancedMesh {
  const count = 88;
  const geometry = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  const material = new THREE.MeshStandardMaterial({ color: 0x8b8da6, roughness: 1, metalness: 0.01, flatShading: true });
  const belt = new THREE.InstancedMesh(geometry, material, count);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const axis = new THREE.Vector3(0, 1, 0);
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    const radius = 4.2 + (index % 7) * 0.17;
    position.set(Math.cos(angle) * radius, THREE.MathUtils.randFloatSpread(0.3), Math.sin(angle) * radius * 0.48);
    quaternion.setFromAxisAngle(axis, angle * 0.45);
    const scalar = 0.84 + (index % 4) * 0.18;
    scale.set(scalar, scalar, scalar);
    matrix.compose(position, quaternion, scale);
    belt.setMatrixAt(index, matrix);
  }
  return belt;
}

function voxelSpherePoints(radius: number): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  const limit = radius * radius + 0.3;
  for (let x = -radius; x <= radius; x += 1) {
    for (let y = -radius; y <= radius; y += 1) {
      for (let z = -radius; z <= radius; z += 1) {
        if (x * x + y * y + z * z <= limit) points.push(new THREE.Vector3(x, y, z));
      }
    }
  }
  return points;
}
