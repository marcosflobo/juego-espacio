// Run against the local Vite server after temporarily replacing manifest robotVariants
// with public/assets/characters/robots/robots.json.
import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', e => errors.push(`page: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('response', r => { if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`); });
const screenshots = 'docs/evidence/f4-02';

try {
  for (const planet of ['mars', 'jupiter']) {
    const loaded = new Set();
    const onResponse = response => {
      if (response.status() === 200 && response.url().includes('/assets/characters/robots/')) {
        loaded.add(response.url().split('/').pop());
      }
    };
    page.on('response', onResponse);
    await page.goto('http://localhost:4198/?devinput=1');
    await page.waitForFunction(() => !!window.__game);
    await page.evaluate(async () => {
      const { RobotLoader } = await import('/src/engine/robotLoader.ts');
      window.robotMotionEvidence = { idle: 0, talk: 0, turn: 0 };
      const create = RobotLoader.prototype.createRobot;
      RobotLoader.prototype.createRobot = async function (...args) {
        const instance = await create.apply(this, args);
        const update = instance.update.bind(instance);
        instance.update = (dt, motion) => {
          const head = instance.object.getObjectByName('head');
          const before = head.quaternion.clone();
          update(dt, motion);
          const clip = motion.talking ? 'talk' : motion.turning ? 'turn' : 'idle';
          if (before.angleTo(head.quaternion) > 0.000001) window.robotMotionEvidence[clip]++;
        };
        return instance;
      };
    });
    await page.evaluate(id => window.__game.quickStart('explorer-1', id), planet);
    await page.waitForFunction(() => window.__game.snapshot().screen === 'exploring');
    await page.waitForTimeout(1000);
    for (let i = 1; i <= 5; i++) {
      const npc = `${planet}-npc-${String(i).padStart(2, '0')}`;
      await page.evaluate(id => window.__game.teleportToNpc(id), npc);
      await page.waitForFunction(id => window.__game.snapshot().activeNpcId === id, npc);
      await page.waitForTimeout(500);
      if (i === 1) await page.screenshot({ path: `${screenshots}/${planet}-conversation.png` });
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => window.__game.snapshot().exploration === 'free');
    }
    page.off('response', onResponse);
    if (loaded.size !== 5) throw Error(`${planet}: expected five new models, loaded ${[...loaded]}`);
    const motion = await page.evaluate(() => window.robotMotionEvidence);
    if (!motion.idle || !motion.talk) throw Error(`${planet}: missing in-game motion: ${JSON.stringify(motion)}`);
    console.log(`${planet}: five new GLBs, five conversations; in-game motion ${JSON.stringify(motion)}: ${[...loaded]}`);
  }

  // Use the project's actual RobotLoader so the sheet also tests the runtime
  // palette conversion, skeleton cloning and shared animation transitions.
  await page.goto('http://localhost:4198/');
  const report = await page.evaluate(async () => {
    const THREE = await import('/node_modules/.vite/deps/three.js');
    const { RobotLoader } = await import('/src/engine/robotLoader.ts');
    const manifest = await (await fetch('/assets/manifest.json')).json();
    const loader = new RobotLoader(manifest.robotAnimations, manifest.robotVariants, x => '/' + x);
    document.body.innerHTML = '';
    document.body.style.cssText = 'margin:0;background:#111b2d;color:white;font:18px sans-serif';
    const title = document.createElement('h2');
    title.textContent = 'Robots exploradores · variantes y paletas del juego';
    title.style.cssText = 'text-align:center;margin:20px';
    document.body.append(title);
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(1440, 770);
    renderer.setClearColor(0x111b2d);
    document.body.append(renderer.domElement);
    const labels = document.createElement('div');
    labels.style.cssText = 'display:flex;justify-content:space-around;text-align:center';
    labels.innerHTML = manifest.robotVariants.map(v => `<span>${v.id}</span>`).join('');
    document.body.append(labels);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x63728e, 2));
    const light = new THREE.DirectionalLight(0xffffff, 2);
    light.position.set(1, 4, 5);
    scene.add(light);
    const camera = new THREE.OrthographicCamera(-3.1, 3.1, 1.65, -1.65, 0.1, 20);
    camera.position.set(0, 1.8, 8);
    camera.lookAt(0, 0.65, 0);
    const result = [];
    for (let i = 0; i < manifest.robotVariants.length; i++) {
      const variant = manifest.robotVariants[i];
      const instance = await loader.createRobot(variant.id);
      instance.object.position.x = (i - 2) * 1.15;
      instance.object.rotation.y = -0.22;
      scene.add(instance.object);
      const colors = new Set();
      instance.object.traverse(n => {
        if (!n.isMesh) return;
        const c = n.geometry.getAttribute('color');
        for (let j = 0; j < c.count; j++) {
          colors.add(new THREE.Color().setRGB(c.getX(j), c.getY(j), c.getZ(j)).getHexString());
        }
      });
      const missing = Object.values(variant.palette).filter(hex => !colors.has(hex.slice(1).toLowerCase()));
      if (missing.length) throw Error(`${variant.id}: unmatched recolored slots: ${missing}`);
      const bone = instance.object.getObjectByName('head');
      const sample = () => [...bone.position.toArray(), ...bone.quaternion.toArray()];
      const motions = [
        ['idle', { talking: false, turning: false }],
        ['turn', { talking: false, turning: true }],
        ['talk', { talking: true, turning: false }],
      ];
      const deltas = {};
      for (const [name, motion] of motions) {
        for (let n = 0; n < 20; n++) instance.update(1 / 60, motion);
        const before = sample();
        for (let n = 0; n < 12; n++) instance.update(1 / 60, motion);
        const after = sample();
        const delta = Math.max(...before.map((v, k) => Math.abs(v - after[k])));
        if (delta < 0.00001) throw Error(`${variant.id}: ${name} head did not animate`);
        deltas[name] = delta;
      }
      result.push({ id: variant.id, colors: [...colors], deltas });
    }
    renderer.render(scene, camera);
    return result;
  });
  console.log('Loader palette and animation checks:', JSON.stringify(report));
  await page.screenshot({ path: `${screenshots}/robots-sheet.png` });
  if (errors.length) throw Error(errors.join('\n'));
  console.log('No console, page or HTTP errors.');
} finally {
  await browser.close();
}
