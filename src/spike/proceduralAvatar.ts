import { BoxGeometry, BufferAttribute, Color, Group, Mesh, MeshLambertMaterial } from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CharacterInstance, CharacterMotion } from './character';

interface VoxelBox {
  size: [number, number, number];
  at: [number, number, number];
  color: number;
}

function coloredBox(box: VoxelBox): BufferGeometry {
  const geometry = new BoxGeometry(...box.size).toNonIndexed();
  geometry.translate(...box.at);
  const c = new Color(box.color);
  const count = geometry.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let k = 0; k < count; k++) colors.set([c.r, c.g, c.b], k * 3);
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.deleteAttribute('uv');
  return geometry;
}

/**
 * Fallback avatar: a ~1.6 m voxel capsule merged into one draw call, with a
 * visor on +Z so the facing direction is readable. Animated procedurally.
 */
export class ProceduralAvatar implements CharacterInstance {
  readonly object = new Group();
  readonly source = 'procedural' as const;
  private readonly body: Mesh;
  private phase = 0;

  constructor(bodyColor: number) {
    const boxes: VoxelBox[] = [
      { size: [0.4, 0.2, 0.4], at: [0, 0.1, 0], color: bodyColor },
      { size: [0.6, 0.9, 0.6], at: [0, 0.65, 0], color: bodyColor },
      { size: [0.4, 0.2, 0.4], at: [0, 1.2, 0], color: bodyColor },
      { size: [0.5, 0.3, 0.5], at: [0, 1.4, 0], color: 0xeeeeee },
      { size: [0.4, 0.14, 0.06], at: [0, 1.42, 0.27], color: 0x1b2a3a },
      { size: [0.06, 0.18, 0.06], at: [0, 1.64, 0], color: 0x888888 },
      { size: [0.1, 0.1, 0.1], at: [0, 1.76, 0], color: 0xff5533 },
    ];
    const geometry = mergeGeometries(boxes.map(coloredBox));
    if (!geometry) throw new Error('ProceduralAvatar: geometry merge failed');
    this.body = new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    this.body.name = 'procedural-avatar-body';
    this.object.name = 'procedural-avatar';
    this.object.add(this.body);
  }

  update(dt: number, motion: CharacterMotion): void {
    const walk = Math.min(1, motion.speed / 3);
    this.phase += dt * (2 + motion.speed * 3.2);
    this.body.position.y = Math.abs(Math.sin(this.phase)) * 0.08 * walk + Math.sin(this.phase * 0.5) * 0.01;
    this.body.rotation.x = 0.08 * walk;
    this.body.rotation.z = -motion.turnRate * 0.04;
  }
}
