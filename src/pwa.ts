import { registerSW } from 'virtual:pwa-register';
import { useStore } from './store';

/**
 * Offline support (service worker made by vite-plugin-pwa). First visit: everything is cached, the user is told the app
 * now works without network. Later versions: the new one is downloaded in the background and only applied when the user
 * says so (see UpdateBanner): reloading would throw away an Excel list that is open.
 *
 * The worker is registered after the page has loaded and the browser is idle: its first job is to download the whole app
 * (about 6 MB), which must not compete with the download of the page the user is waiting for.
 */
export function setupPwa() {
  if (!('serviceWorker' in navigator)) return;
  const register = () => {
    const update = registerSW({
      immediate: true,
      onNeedRefresh() {
        useStore.getState().setApplyUpdate(() => update(true));
      },
      onOfflineReady() {
        useStore.getState().notify('App đã sẵn sàng: lần sau dùng được cả khi không có mạng.');
      },
    });
  };
  const whenIdle = () => ('requestIdleCallback' in window ? window.requestIdleCallback(register, { timeout: 4000 }) : void setTimeout(register, 2000));
  if (document.readyState === 'complete') whenIdle();
  else window.addEventListener('load', whenIdle, { once: true });
}
