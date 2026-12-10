import { BoxGeometry, Color, Group, Mesh, MeshLambertMaterial, SphereGeometry } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { damp, shortestAngle, wrapAngle } from './math.ts';

const FALLBACK_VARIANT_COLORS: Readonly<Record<string, number>> = {
  'robot-red': 0xd86a5a,
  'robot-ochre': 0xd7b26a,
  'robot-white': 0xd9dfe8,
  'robot-teal': 0x5ab6a8,
  'robot-blue': 0x6a8ad8,
};

function buildFallbackRobot(variantId: string): Group {
  const bodyColor = FALLBACK_VARIANT_COLORS[variantId] ?? 0xa2b0c2;
  const bodyMaterial = new MeshLambertMaterial({ color: new Color(bodyColor), flatShading: true });
  const darkMaterial = new MeshLambertMaterial({ color: 0x24303a, flatShading: true });
  const group = new Group();

  const body = new Mesh(new BoxGeometry(0.6, 0.7, 0.45), bodyMaterial);
  body.position.y = 0.9;
  group.add(body);

  const head = new Mesh(new BoxGeometry(0.45, 0.35, 0.4), bodyMaterial);
  head.position.y = 1.35;
  group.add(head);

  const visor = new Mesh(new BoxGeometry(0.35, 0.14, 0.04), darkMaterial);
  visor.position.set(0, 1.35, 0.22);
  group.add(visor);

  const wheel = new Mesh(new SphereGeometry(0.22, 8, 8), darkMaterial);
  wheel.scale.set(1, 0.55, 1);
  wheel.position.y = 0.25;
  group.add(wheel);

  return group;
}

async function loadOptionalRobotModel(url: string | null): Promise<Group | null> {
  if (!url) return null;
  try {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    const group = new Group();
    group.add(gltf.scene);
    return group;
  } catch {
    return null;
  }
}

export class NpcActor {
  readonly object = new Group();
  private talkPhase = 0;
  private targetYaw = 0;

  private constructor(
    public readonly npcId: string,
    private readonly body: Group,
  ) {
    this.object.add(body);
  }

  static async create(options: {
    npcId: string;
    variantId: string;
    modelUrl: string | null;
  }): Promise<NpcActor> {
    const loaded = await loadOptionalRobotModel(options.modelUrl);
    const body = loaded ?? buildFallbackRobot(options.variantId);
    return new NpcActor(options.npcId, body);
  }

  update(dt: number, playerX: number, playerZ: number, talking: boolean): void {
    if (talking) {
      const dx = playerX - this.object.position.x;
      const dz = playerZ - this.object.position.z;
      this.targetYaw = Math.atan2(dx, dz);
      const delta = shortestAngle(this.object.rotation.y, this.targetYaw);
      this.object.rotation.y = wrapAngle(this.object.rotation.y + damp(0, delta, 10, dt));
      this.talkPhase += dt * 5;
      this.body.position.y = Math.sin(this.talkPhase) * 0.03;
    } else {
      this.body.position.y = damp(this.body.position.y, 0, 10, dt);
    }
  }

  dispose(): void {
    this.object.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      node.geometry.dispose();
      if (Array.isArray(node.material)) {
        for (const material of node.material) material.dispose();
      } else {
        node.material.dispose();
      }
    });
  }
}
