import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {installZoomLock} from './utils/lockZoom.ts';

installZoomLock();

createRoot(document.getElementById('root')!).render(<App />);
