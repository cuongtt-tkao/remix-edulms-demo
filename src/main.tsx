import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {AppErrorBoundary} from './components/AppErrorBoundary.tsx';
import {AppUpdateWatcher} from './components/AppUpdateWatcher.tsx';
import {initAppAutoUpdater} from './utils/appUpdater.ts';
import './index.css';

initAppAutoUpdater();

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
    <AppUpdateWatcher />
  </AppErrorBoundary>
);
