import { AnimationClip, AnimationMixer, Box3, LoopRepeat, Mesh, PropertyBinding } from 'three';
import type { AnimationAction, Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CharacterInstance, CharacterMotion } from './character.ts';
import { ProceduralAvatar } from './proceduralAvatar.ts';

export type HumanoidClipName = 'idle' | 'walk' | 'turn';
const CLIP_NAMES: readonly HumanoidClipName[] = ['idle', 'walk', 'turn'];

export interface AnimationThresholds {
  walkSpeed: number;
  turnRate: number;
  walkReferenceSpeed: number;
  crossFade: number;
}

export const DEFAULT_ANIMATION_THRESHOLDS: AnimationThresholds = {
  walkSpeed: 0.1,
  turnRate: 0.6,
  walkReferenceSpeed: 3.2,
  crossFade: 0.2,
};

export class CharacterLoader {
  private readonly loader = new GLTFLoader();
  private readonly gltfCache = new Map<string, Promise<GLTF>>();
  private clipsPromise: Promise<Map<HumanoidClipName, AnimationClip>> | null = null;

  constructor(private readonly animationsUrl: string) {}

  loadClips(): Promise<Map<HumanoidClipName, AnimationClip>> {
    this.clipsPromise ??= this.loadGltf(this.animationsUrl).then((gltf) => {
      const clips = new Map<HumanoidClipName, AnimationClip>();
      for (const name of CLIP_NAMES) {
        const clip = AnimationClip.findByName(gltf.animations, name);
        if (clip) clips.set(name, clip);
      }
      if (!clips.has('idle') || !clips.has('walk')) {
        throw new Error(`${this.animationsUrl}: missing required clips "idle" and/or "walk"`);
      }
      return clips;
    });
    return this.clipsPromise;
  }

  async createCharacter(url: string, thresholds = DEFAULT_ANIMATION_THRESHOLDS): Promise<CharacterInstance> {
    const [gltf, clips] = await Promise.all([this.loadGltf(url), this.loadClips()]);
    const root = cloneSkinned(gltf.scene);
    root.name = url;
    normaliseHeight(root);
    return new GltfCharacter(root, clips, thresholds);
  }

  private loadGltf(url: string): Promise<GLTF> {
    let promise = this.gltfCache.get(url);
    if (!promise) {
      promise = this.loader.loadAsync(url).then((gltf) => {
        gltf.scene.traverse((node) => {
          if (node instanceof Mesh && !node.geometry.hasAttribute('normal')) node.geometry.computeVertexNormals();
        });
        return gltf;
      });
      this.gltfCache.set(url, promise);
    }
    return promise;
  }
}

export async function createCharacterWithFallback(
  loader: CharacterLoader,
  modelUrl: string,
  fallbackColor: number,
): Promise<CharacterInstance> {
  try {
    return await loader.createCharacter(modelUrl);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.info(`[engine] Character GLB unavailable (${reason}); using procedural avatar.`);
    return new ProceduralAvatar(fallbackColor);
  }
}

function normaliseHeight(root: Object3D): void {
  const box = new Box3().setFromObject(root);
  const height = box.max.y - box.min.y;
  if (Number.isFinite(height) && height > 0 && (height < 0.5 || height > 4)) {
    root.scale.multiplyScalar(1.6 / height);
  }
}

function bindableClip(clip: AnimationClip, nodeNames: ReadonlySet<string>): AnimationClip {
  const tracks = clip.tracks.filter((track) => nodeNames.has(PropertyBinding.parseTrackName(track.name).nodeName));
  return tracks.length === clip.tracks.length ? clip : new AnimationClip(clip.name, clip.duration, tracks);
}

class GltfCharacter implements CharacterInstance {
  readonly source = 'glb' as const;
  private readonly mixer: AnimationMixer;
  private readonly actions = new Map<HumanoidClipName, AnimationAction>();
  private current: HumanoidClipName = 'idle';

  constructor(
    readonly object: Object3D,
    clips: ReadonlyMap<HumanoidClipName, AnimationClip>,
    private readonly thresholds: AnimationThresholds,
  ) {
    this.mixer = new AnimationMixer(object);
    const nodeNames = new Set<string>();
    object.traverse((node) => {
      if (node.name) nodeNames.add(PropertyBinding.sanitizeNodeName(node.name));
    });
    for (const [name, clip] of clips) {
      const action = this.mixer.clipAction(bindableClip(clip, nodeNames));
      action.setLoop(LoopRepeat, Infinity);
      this.actions.set(name, action);
    }
    this.actions.get('idle')?.play();
  }

  update(dt: number, motion: CharacterMotion): void {
    const t = this.thresholds;
    const absSpeed = Math.abs(motion.forwardSpeed);
    let next: HumanoidClipName = 'idle';
    if (absSpeed > t.walkSpeed) next = 'walk';
    else if (Math.abs(motion.turnRate) > t.turnRate && this.actions.has('turn')) next = 'turn';

    if (next != this.current) {
      const from = this.actions.get(this.current);
      const to = this.actions.get(next);
      if (to) {
        to.reset().setEffectiveWeight(1).play();
        if (from) to.crossFadeFrom(from, t.crossFade, false);
        this.current = next;
      }
    }

    const walk = this.actions.get('walk');
    if (walk) {
      const sign = motion.forwardSpeed < -1e-3 ? -1 : 1;
      const scale = Math.max(0.5, absSpeed / t.walkReferenceSpeed);
      walk.setEffectiveTimeScale(sign * scale);
      if (sign < 0 && walk.time <= 0.001) {
        walk.time = walk.getClip().duration;
      }
    }

    this.mixer.update(dt);
  }

  dispose(): void {
    this.mixer.stopAllAction();
  }
}
