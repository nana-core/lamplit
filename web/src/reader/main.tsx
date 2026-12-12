import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {Reader} from './Reader';
import {isWhite} from '../theme';
import {WhiteFrame} from '../white/WhiteFrame';
import {AvatarsProvider} from '../ui/Avatars';
import './reader.css';
import './reader-white.css';

const id = new URLSearchParams(location.search).get('id');
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isWhite() ? <AvatarsProvider><WhiteFrame active="书房" menu={false}><Reader id={id} /></WhiteFrame></AvatarsProvider> : <Reader id={id} />}
  </StrictMode>,
);
