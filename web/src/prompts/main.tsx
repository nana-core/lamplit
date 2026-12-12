import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {Prompts} from './Prompts';
import {isWhite} from '../theme';
import {WhiteFrame} from '../white/WhiteFrame';
import {AvatarsProvider} from '../ui/Avatars';
import '../white/white.css';
import '../memory/page.css';
import '../memory/memory.css';
import './prompts.css';

const framed = isWhite();
document.documentElement.dataset.shell = 'white';
if (!framed) { try { if (localStorage.getItem('dd-pink-night') === '1') document.documentElement.dataset.night = ''; } catch {  } }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {framed ? <AvatarsProvider><WhiteFrame active="基底"><Prompts /></WhiteFrame></AvatarsProvider> : <div className="wt-solo"><Prompts /></div>}
  </StrictMode>,
);
