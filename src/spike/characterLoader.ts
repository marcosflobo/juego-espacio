import { AnimationClip, AnimationMixer, Box3, LoopRepeat, Mesh, PropertyBinding } from 'three';
import type { AnimationAction, Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CharacterInstance, CharacterMotion } from './character';
import { ProceduralAvatar } from './proceduralAvatar';

export type ClipName = 'idle' | 'walk' | 'turn';
const CLIP_NAMES: readonly ClipName[] = ['idle', 'walk', 'turn'];

export interface AnimationThresholds {
  /** Speed (m/s) above which the walk clip plays. */
  walkSpeed: number;
  /** Angular speed (rad/s) above which the turn clip plays while standing. */
  turnRate: number;
  /** Speed at which the walk clip plays at timeScale 1. */
  walkReferenceSpeed: number;
  crossFade: number;
}

export const DEFAULT_ANIMATION_THRESHOLDS: AnimationThresholds = {
  walkSpeed: 0.15,
  turnRate: 0.6,
  walkReferenceSpeed: 3.2,
  crossFade: 0.25,
};

/**
 * Loads character GLBs (mesh + armature, no clips) and one shared animation
 * GLB (armature + `idle`/`walk`/`turn`). Every character is a SkeletonUtils
 * clone with its own AnimationMixer; shared clips bind by bone name.
 */
export class CharacterLoader {
  private readonly loader = new GLTFLoader();
  private readonly gltfCache = new Map<string, Promise<GLTF>>();
  private clipsPromise: Promise<Map<ClipName, AnimationClip>> | null = null;

  constructor(private readonly animationsUrl: string) {}

  loadClips(): Promise<Map<ClipName, AnimationClip>> {
    this.clipsPromise ??= this.loadGltf(this.animationsUrl).then((gltf) => {
      const clips = new Map<ClipName, AnimationClip>();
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
        // Unlit-black guard for exports without normals (shared by every clone).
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

export interface CharacterSpec {
  url: string;
  /** Body colour of the procedural stand-in used when the GLB cannot be loaded. */
  fallbackColor: number;
}

/**
 * Loads every character; if any asset (character or shared clips) fails, all
 * characters fall back to procedural avatars and a single console.info is logged.
 */
export async function loadCharactersWithFallback(
  loader: CharacterLoader,
  specs: readonly CharacterSpec[],
): Promise<CharacterInstance[]> {
  try {
    return await Promise.all(specs.map((spec) => loader.createCharacter(spec.url)));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.info(`[spike] Character GLBs unavailable (${reason}); using procedural voxel avatars.`);
    return specs.map((spec) => new ProceduralAvatar(spec.fallbackColor));
  }
}

/** Only rescale when an asset is clearly authored in the wrong unit. */
function normaliseHeight(root: Object3D): void {
  const box = new Box3().setFromObject(root);
  const height = box.max.y - box.min.y;
  if (Number.isFinite(height) && height > 0 && (height < 0.5 || height > 4)) {
    root.scale.multiplyScalar(1.6 / height);
  }
}

/** Returns the shared clip, or a filtered copy if some tracks target missing bones. */
function bindableClip(clip: AnimationClip, nodeNames: ReadonlySet<string>): AnimationClip {
  const tracks = clip.tracks.filter((track) => nodeNames.has(PropertyBinding.parseTrackName(track.name).nodeName));
  return tracks.length === clip.tracks.length ? clip : new AnimationClip(clip.name, clip.duration, tracks);
}

class GltfCharacter implements CharacterInstance {
  readonly source = 'glb' as const;
  private readonly mixer: AnimationMixer;
  private readonly actions = new Map<ClipName, AnimationAction>();
  private current: ClipName = 'idle';

  constructor(
    readonly object: Object3D,
    clips: ReadonlyMap<ClipName, AnimationClip>,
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
    let next: ClipName = 'idle';
    if (motion.speed > t.walkSpeed) next = 'walk';
    else if (Math.abs(motion.turnRate) > t.turnRate && this.actions.has('turn')) next = 'turn';
    if (next !== this.current) {
      const from = this.actions.get(this.current);
      const to = this.actions.get(next);
      if (to) {
        to.reset().setEffectiveWeight(1).play();
        if (from) to.crossFadeFrom(from, t.crossFade, false);
        this.current = next;
      }
    }
    const walk = this.actions.get('walk');
    if (walk) walk.timeScale = Math.max(0.5, motion.speed / t.walkReferenceSpeed);
    this.mixer.update(dt);
  }
}
