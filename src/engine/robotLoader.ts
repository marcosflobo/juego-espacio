import {
  AnimationClip,
  AnimationMixer,
  BufferAttribute,
  Color,
  LoopRepeat,
  Mesh,
  PropertyBinding,
} from 'three';
import type { AnimationAction, Material, Object3D } from 'three';
import type { RobotClip, RobotVariantEntry } from '../contracts/assets.ts';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

const REQUIRED_CLIPS: readonly RobotClip[] = ['idle', 'turn', 'talk'];
const SLOT_NAMES = ['primary', 'secondary', 'accent', 'screen'] as const;
const SLOT_COLORS: Readonly<Record<(typeof SLOT_NAMES)[number], string>> = {
  primary: '#E8ECEF',
  secondary: '#8A949C',
  accent: '#F2C230',
  screen: '#2A9D8F',
};
const COLOR_TOLERANCE = 1 / 65535;
const CROSS_FADE_SECONDS = 0.2;

interface RobotVariantSpec {
  id: string;
  baseUrl: string;
  palette: Record<string, string> | undefined;
}

export interface RobotMotion {
  talking: boolean;
  turning: boolean;
}

export interface RobotInstance {
  readonly object: Object3D;
  update(dt: number, motion: RobotMotion): void;
  dispose(): void;
}

export function resolveRobotClip(
  motion: RobotMotion,
  actions: ReadonlyMap<RobotClip, AnimationAction>,
): RobotClip {
  if (motion.turning && actions.has('turn')) return 'turn';
  if (motion.talking && actions.has('talk')) return 'talk';
  return 'idle';
}

export class RobotLoader {
  private readonly loader = new GLTFLoader();
  private readonly gltfCache = new Map<string, Promise<GLTF>>();
  private readonly templates = new Map<string, Promise<Object3D>>();
  private clipsPromise: Promise<Map<RobotClip, AnimationClip>> | null = null;
  private readonly variants = new Map<string, RobotVariantSpec>();
  private readonly fallbackVariant: RobotVariantSpec | null;
  private readonly animationsUrl: string;

  constructor(
    animationsPath: string,
    variants: readonly RobotVariantEntry[],
    private readonly resolveAssetUrl: (path: string) => string,
  ) {
    this.animationsUrl = this.resolveAssetUrl(animationsPath);
    for (const variant of variants) {
      this.variants.set(variant.id, {
        id: variant.id,
        baseUrl: this.resolveAssetUrl(variant.base),
        palette: variant.palette,
      });
    }
    this.fallbackVariant = variants[0]
      ? {
          id: variants[0].id,
          baseUrl: this.resolveAssetUrl(variants[0].base),
          palette: variants[0].palette,
        }
      : null;
  }

  async createRobot(variantId: string): Promise<RobotInstance> {
    const variant = this.variants.get(variantId) ?? this.fallbackVariant;
    if (!variant) {
      throw new Error('Asset manifest has no robot variants');
    }
    const loaded = await Promise.all([this.loadVariantTemplate(variant), this.loadClips()]);
    const root = cloneSkinned(loaded[0]);
    return new AnimatedRobot(root, loaded[1]);
  }

  private loadVariantTemplate(variant: RobotVariantSpec): Promise<Object3D> {
    let promise = this.templates.get(variant.id);
    if (!promise) {
      promise = this.loadGltf(variant.baseUrl).then((gltf) => {
        const root = cloneSkinned(gltf.scene);
        applyRobotPalette(root, variant.palette);
        return root;
      });
      this.templates.set(variant.id, promise);
    }
    return promise;
  }

  private loadClips(): Promise<Map<RobotClip, AnimationClip>> {
    this.clipsPromise ??= this.loadGltf(this.animationsUrl).then((gltf) => {
      const clips = new Map<RobotClip, AnimationClip>();
      for (const name of REQUIRED_CLIPS) {
        const clip = AnimationClip.findByName(gltf.animations, name);
        if (clip) clips.set(name, clip);
      }
      for (const name of REQUIRED_CLIPS) {
        if (!clips.has(name)) throw new Error(this.animationsUrl + ': missing required clip ' + name);
      }
      return clips;
    });
    return this.clipsPromise;
  }

  private loadGltf(url: string): Promise<GLTF> {
    let promise = this.gltfCache.get(url);
    if (!promise) {
      promise = this.loader.loadAsync(url);
      this.gltfCache.set(url, promise);
    }
    return promise;
  }
}

function applyRobotPalette(root: Object3D, palette: Record<string, string> | undefined): void {
  if (!palette) return;

  const slotSource = SLOT_NAMES.map((slot) => ({ slot, color: new Color(SLOT_COLORS[slot]) }));
  const slotTarget = new Map<string, Color>();
  for (const slot of SLOT_NAMES) {
    const override = palette[slot];
    if (!override) continue;
    slotTarget.set(slot, new Color(override));
  }

  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const colorAttribute = node.geometry.getAttribute('color');
    if (!(colorAttribute instanceof BufferAttribute) || colorAttribute.itemSize < 3) return;

    const geometry = node.geometry.clone();
    const colors = geometry.getAttribute('color');
    if (!(colors instanceof BufferAttribute) || colors.itemSize < 3) {
      geometry.dispose();
      return;
    }

    const slotByVertex = new Array<string | null>(colors.count);
    for (let i = 0; i < colors.count; i += 1) {
      const r = colors.getX(i);
      const g = colors.getY(i);
      const b = colors.getZ(i);
      let matched: string | null = null;
      for (const source of slotSource) {
        if (
          Math.abs(source.color.r - r) <= COLOR_TOLERANCE &&
          Math.abs(source.color.g - g) <= COLOR_TOLERANCE &&
          Math.abs(source.color.b - b) <= COLOR_TOLERANCE
        ) {
          matched = source.slot;
          break;
        }
      }
      slotByVertex[i] = matched;
    }

    let changed = false;
    for (let i = 0; i < colors.count; i += 1) {
      const slot = slotByVertex[i];
      if (!slot) continue;
      const target = slotTarget.get(slot);
      if (!target) continue;
      colors.setXYZ(i, target.r, target.g, target.b);
      changed = true;
    }
    if (changed) colors.needsUpdate = true;

    node.geometry = geometry;
  });
}

class AnimatedRobot implements RobotInstance {
  private readonly mixer: AnimationMixer;
  private readonly actions = new Map<RobotClip, AnimationAction>();
  private current: RobotClip = 'idle';

  constructor(
    readonly object: Object3D,
    clips: ReadonlyMap<RobotClip, AnimationClip>,
  ) {
    this.mixer = new AnimationMixer(object);
    const nodeNames = new Set<string>();
    object.traverse((node) => {
      if (node.name) nodeNames.add(PropertyBinding.sanitizeNodeName(node.name));
    });
    for (const pair of clips.entries()) {
      const name = pair[0];
      const clip = pair[1];
      const tracks = clip.tracks.filter((track) => nodeNames.has(PropertyBinding.parseTrackName(track.name).nodeName));
      const bindable = tracks.length === clip.tracks.length ? clip : new AnimationClip(clip.name, clip.duration, tracks);
      const action = this.mixer.clipAction(bindable);
      action.setLoop(LoopRepeat, Infinity);
      this.actions.set(name, action);
    }
    const idle = this.actions.get('idle');
    idle?.reset().setEffectiveWeight(1).play();
    for (const action of this.actions.values()) {
      if (action === idle) continue;
      action.reset().setEffectiveWeight(0).play();
      action.paused = true;
    }
    this.mixer.update(0);
    for (const action of this.actions.values()) {
      if (action === idle) continue;
      action.paused = false;
      action.stop();
    }
    idle?.reset().setEffectiveWeight(1).play();
  }

  update(dt: number, motion: RobotMotion): void {
    const next = resolveRobotClip(motion, this.actions);

    if (next !== this.current) {
      const from = this.actions.get(this.current);
      const to = this.actions.get(next);
      if (to) {
        to.reset().setEffectiveWeight(1).play();
        if (from) to.crossFadeFrom(from, CROSS_FADE_SECONDS, false);
        this.current = next;
      }
    }

    this.mixer.update(dt);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    disposeObject(this.object);
  }
}

function disposeObject(root: Object3D): void {
  const disposedMaterials = new Set<Material>();
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    if (Array.isArray(node.material)) {
      for (const material of node.material) {
        if (disposedMaterials.has(material)) continue;
        disposedMaterials.add(material);
        material.dispose();
      }
    } else if (!disposedMaterials.has(node.material)) {
      disposedMaterials.add(node.material);
      node.material.dispose();
    }
  });
}
