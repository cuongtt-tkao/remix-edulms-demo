import { registerSW } from 'virtual:pwa-register';

export type AppUpdateState =
  | { status: 'idle' }
  | { status: 'reloading'; buildId?: string }
  | { status: 'deferred'; buildId?: string };

type Listener = (state: AppUpdateState) => void;

const RELOAD_GUARD_KEY = 'htl_last_auto_reload';
const RELOAD_COOLDOWN_MS = 25_000;
const CHECK_THROTTLE_MS = 20_000;
const PERIODIC_CHECK_MS = 3 * 60_000;

let initialized = false;
let lastCheckAt = 0;
let reloadScheduled = false;
let pendingBuildId: string | undefined;
let currentState: AppUpdateState = { status: 'idle' };
let swRegistration: ServiceWorkerRegistration | undefined;
const listeners = new Set<Listener>();

function emit(next: AppUpdateState) {
  currentState = next;
  listeners.forEach((fn) => {
    try {
      fn(next);
    } catch {
      // ignore listener errors
    }
  });
}

export function subscribeAppUpdate(listener: Listener): () => void {
  listeners.add(listener);
  listener(currentState);
  return () => {
    listeners.delete(listener);
  };
}

function getCurrentBuildId(): string {
  return typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : '';
}

function isUserBusyEditing(): boolean {
  if (typeof document === 'undefined') return false;
  const active = document.activeElement as HTMLElement | null;
  if (active) {
    const tag = active.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return true;
    }
    if (active.isContentEditable) {
      return true;
    }
  }
  // Trì hoãn nếu người dùng đang mở modal nhập liệu / xác nhận
  const openModal = document.querySelector('[role="dialog"], .fixed.inset-0.z-50');
  return Boolean(openModal);
}

function wasRecentlyReloaded(targetBuildId?: string): boolean {
  try {
    const raw = sessionStorage.getItem(RELOAD_GUARD_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { ts?: number; buildId?: string };
    const ts = Number(parsed?.ts || 0);
    if (Date.now() - ts < RELOAD_COOLDOWN_MS) {
      return true;
    }
    if (targetBuildId && parsed?.buildId === targetBuildId && Date.now() - ts < 5 * 60_000) {
      return true;
    }
  } catch {
    // ignore storage errors
  }
  return false;
}

function markReloadAttempt(targetBuildId?: string) {
  try {
    sessionStorage.setItem(
      RELOAD_GUARD_KEY,
      JSON.stringify({ ts: Date.now(), buildId: targetBuildId || 'sw' })
    );
  } catch {
    // ignore storage errors
  }
}

export async function applyAppUpdateNow(targetBuildId?: string): Promise<void> {
  if (reloadScheduled) return;
  const effectiveBuildId = targetBuildId || pendingBuildId;
  if (wasRecentlyReloaded(effectiveBuildId)) {
    emit({ status: 'idle' });
    return;
  }

  reloadScheduled = true;
  markReloadAttempt(effectiveBuildId);
  emit({ status: 'reloading', buildId: effectiveBuildId });

  try {
    if (swRegistration?.waiting) {
      swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
  } catch {
    // proceed with reload even if cache cleanup fails
  }

  window.setTimeout(() => {
    window.location.reload();
  }, 450);
}

function triggerUpdateFlow(targetBuildId?: string) {
  if (reloadScheduled) return;
  if (targetBuildId) pendingBuildId = targetBuildId;
  if (wasRecentlyReloaded(targetBuildId || pendingBuildId)) return;

  if (isUserBusyEditing()) {
    emit({ status: 'deferred', buildId: targetBuildId || pendingBuildId });
    return;
  }

  void applyAppUpdateNow(targetBuildId || pendingBuildId);
}

async function checkRemoteVersion(): Promise<void> {
  if (reloadScheduled || typeof navigator === 'undefined' || !navigator.onLine) return;
  const localBuildId = getCurrentBuildId();
  if (!localBuildId) return;

  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (!res.ok) return;
    const data = (await res.json()) as { buildId?: string };
    const remoteBuildId = typeof data?.buildId === 'string' ? data.buildId : '';
    if (remoteBuildId && remoteBuildId !== localBuildId) {
      triggerUpdateFlow(remoteBuildId);
    }
  } catch {
    // ignore transient network errors
  }
}

export async function checkForAppUpdates(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastCheckAt < CHECK_THROTTLE_MS) return;
  lastCheckAt = now;

  try {
    await swRegistration?.update();
  } catch {
    // ignore SW update check errors
  }

  await checkRemoteVersion();
}

export function initAppAutoUpdater(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const hasServiceWorker = 'serviceWorker' in navigator;
  const hadController = hasServiceWorker ? Boolean(navigator.serviceWorker.controller) : false;

  if (hasServiceWorker) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return;
      triggerUpdateFlow();
    });
  }

  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, reg) {
      if (reg) {
        swRegistration = reg;
      }
    },
    onNeedRefresh() {
      triggerUpdateFlow();
    },
  });

  // Kiểm tra build mới khi chunk động bị lỗi do vừa deploy phiên bản mới
  window.addEventListener('vite:preloadError', () => {
    triggerUpdateFlow();
  });

  // Kiểm tra ngay khi người dùng mở lại app/tab từ nền
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (currentState.status === 'deferred' && !isUserBusyEditing()) {
        void applyAppUpdateNow(pendingBuildId);
        return;
      }
      void checkForAppUpdates(false);
    }
  });

  window.addEventListener('focus', () => {
    if (currentState.status === 'deferred' && !isUserBusyEditing()) {
      void applyAppUpdateNow(pendingBuildId);
      return;
    }
    void checkForAppUpdates(false);
  });

  window.addEventListener('online', () => {
    void checkForAppUpdates(true);
  });

  // Nếu trước đó trì hoãn vì đang nhập form, tự cập nhật ngay khi người dùng đóng modal / rời ô nhập
  document.addEventListener('focusout', () => {
    if (currentState.status !== 'deferred') return;
    window.setTimeout(() => {
      if (currentState.status === 'deferred' && !isUserBusyEditing()) {
        void applyAppUpdateNow(pendingBuildId);
      }
    }, 600);
  });

  // Kiểm tra nhẹ sau khi mở trang 2 giây & định kỳ mỗi 3 phút
  window.setTimeout(() => {
    void checkForAppUpdates(true);
  }, 2000);

  window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void checkForAppUpdates(false);
    }
  }, PERIODIC_CHECK_MS);
}
