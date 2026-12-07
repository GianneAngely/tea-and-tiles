// App shells: Android (Capacitor) and desktop (Electron). On the web this only adds a screen wake lock while playing.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';

export const isAndroid = Capacitor.getPlatform() === 'android';
const Screen = registerPlugin<{ keepAwake(o: { on: boolean }): Promise<void> }>('TTScreen');

let want = false;
let lock: WakeLockSentinel | null = null;

/** Keep the screen on while a game runs. */
export function setAwake(on: boolean) {
  want = on;
  if (isAndroid) { Screen.keepAwake({ on }).catch(() => {}); return; }
  if (on && !lock && 'wakeLock' in navigator) {
    navigator.wakeLock.request('screen').then((l) => { lock = l; l.onrelease = () => { lock = null; }; }).catch(() => {});
  } else if (!on && lock) { void lock.release(); lock = null; }
}
// the browser drops a wake lock when the tab hides; take it again on return
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && want && !isAndroid) setAwake(true); });

/** Android: the system Back button goes to `back`; the app is already immersive, so the fullscreen buttons hide. */
export function initNative(back: () => void, background: (hidden: boolean) => void) {
  if (!isAndroid) return;
  document.body.classList.add('native');
  void App.addListener('backButton', back);
  // app paused (home button, screen off, a call): silence until it comes back
  void App.addListener('pause', () => background(true));
  void App.addListener('resume', () => background(false));
}

export function exitApp() { void App.exitApp(); }

/** Web build: offline cache + installable (Add to Home Screen). Not in the apps, not in dev. */
export function registerSW() {
  if (!import.meta.env.PROD || isAndroid || (location.protocol !== 'https:' && location.hostname !== 'localhost') || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js').catch(() => { /* e.g. blocked in a third-party iframe */ });
}
