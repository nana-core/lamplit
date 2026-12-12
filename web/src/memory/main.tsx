import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {Memory} from './Memory';
import {isWhite} from '../theme';
import '../white/white.css';
import './page.css';
import './memory.css';

if (isWhite()) {
  const q = new URLSearchParams(location.search); q.set('pane', 'memory');
  location.replace(`/?${q}`);
} else {
  document.documentElement.dataset.shell = 'white';
  try { if (localStorage.getItem('dd-pink-night') === '1') document.documentElement.dataset.night = ''; } catch {  }
  createRoot(document.getElementById('root')!).render(<StrictMode><div className="wt-solo"><Memory /></div></StrictMode>);
}
