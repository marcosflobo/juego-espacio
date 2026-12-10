// Entry point. Phase 0 mounts the engine spike; Phase 1 replaces it with the real bootstrap.
import { mountSpike } from './spike';

const app = document.getElementById('app');
if (app) {
  // index.html carries no stylesheet yet: make the spike fill the viewport.
  document.body.style.margin = '0';
  document.body.style.overflow = 'hidden';
  Object.assign(app.style, { position: 'fixed', inset: '0' });
  mountSpike(app);
}
