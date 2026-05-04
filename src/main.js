import { initAuth } from './auth.js';
import { init } from './app.js';

document.addEventListener('DOMContentLoaded', async () => {
  const user = await initAuth();
  if (user) await init();
});
