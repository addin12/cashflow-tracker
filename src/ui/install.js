// "Add to home screen": the browser offers it with an event; Settings keeps the offer until it is used (only where the browser makes one).
import { state } from './state.js';

export function initInstall() {
  registerOffline();
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); state.installEvt = e; });
  window.addEventListener('appinstalled', () => { state.installEvt = null; });
}

/** Outside Google: the service worker keeps the page, so the app opens without signal (src: the Worker's assets-src/sw.js). */
function registerOffline() {
  if (typeof google !== 'undefined' && google.script) return;
  if ('serviceWorker' in window.navigator) window.navigator.serviceWorker.register('/sw.js').catch(() => { /* the app works without it */ });
}

/** Shows the browser's own install dialog. */
export async function installApp() {
  const e = state.installEvt;
  if (!e) return;
  state.installEvt = null;
  try { e.prompt(); await e.userChoice; } catch (err) { /* the person closed it */ }
}
