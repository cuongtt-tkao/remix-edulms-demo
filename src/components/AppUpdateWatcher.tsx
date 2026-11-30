import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  applyAppUpdateNow,
  AppUpdateState,
  subscribeAppUpdate,
} from '../utils/appUpdater';

export const AppUpdateWatcher: React.FC = () => {
  const [state, setState] = useState<AppUpdateState>({ status: 'idle' });

  useEffect(() => {
    return subscribeAppUpdate(setState);
  }, []);

  if (state.status === 'idle') return null;

  if (state.status === 'reloading') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[120] px-4 py-2.5 rounded-2xl bg-slate-900/95 dark:bg-slate-800/95 text-white shadow-xl border border-white/15 flex items-center gap-2 text-xs font-bold whitespace-nowrap backdrop-blur-md"
      >
        <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-400 shrink-0" />
        <span>Đang cập nhật phiên bản mới...</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[120] px-3.5 py-2 rounded-2xl bg-blue-900/95 dark:bg-slate-900/95 text-white shadow-xl border border-blue-400/30 flex items-center gap-2.5 text-xs font-semibold max-w-[92vw] backdrop-blur-md"
    >
      <RefreshCw className="w-3.5 h-3.5 text-sky-300 shrink-0" />
      <span className="truncate">Đã có phiên bản mới (sẽ tự cập nhật sau khi nhập xong)</span>
      <button
        type="button"
        onClick={() => void applyAppUpdateNow(state.buildId)}
        className="px-2.5 py-1 rounded-xl bg-white text-blue-900 font-extrabold text-[11px] hover:bg-blue-50 transition shrink-0 cursor-pointer whitespace-nowrap"
      >
        Cập nhật ngay
      </button>
    </div>
  );
};
