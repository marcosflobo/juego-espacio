import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  WebGLRenderer,
} from 'three';

export interface RenderContext {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  dispose(): void;
}

const SKY_COLOR = 0xd8a47f;

/** WebGL2 renderer, camera, Mars-like sky/fog and a hemisphere + sun rig (no shadows). */
export function createRenderContext(container: HTMLElement): RenderContext {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = false;
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color(SKY_COLOR);
  scene.fog = new Fog(SKY_COLOR, 22, 60);

  const camera = new PerspectiveCamera(60, 1, 0.1, 150);

  const hemi = new HemisphereLight(0xffe2c4, 0x4a2216, 1.6);
  scene.add(hemi);
  const sun = new DirectionalLight(0xfff0dc, 2.2);
  sun.position.set(18, 30, 12);
  sun.castShadow = false;
  scene.add(sun);

  const resize = (): void => {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize);

  return {
    renderer,
    scene,
    camera,
    dispose() {
      window.removeEventListener('resize', resize);
      renderer.setAnimationLoop(null);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
