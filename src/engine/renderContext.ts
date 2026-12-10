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
  ambientLight: HemisphereLight;
  sunLight: DirectionalLight;
  dispose(): void;
}

export function createRenderContext(container: HTMLElement): RenderContext {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = false;
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color(0x15151b);
  scene.fog = new Fog(0x15151b, 30, 70);

  const camera = new PerspectiveCamera(60, 1, 0.1, 150);

  const ambientLight = new HemisphereLight(0xffe2c4, 0x4a2216, 1.6);
  scene.add(ambientLight);
  const sunLight = new DirectionalLight(0xfff0dc, 2.2);
  sunLight.position.set(18, 30, 12);
  scene.add(sunLight);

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
    ambientLight,
    sunLight,
    dispose(): void {
      window.removeEventListener('resize', resize);
      renderer.setAnimationLoop(null);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
