import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {Poker} from './Poker';
import {isWhite} from '../theme';
import './page.css';
import './poker.css';
import './play.css';
import './poker-white.css';

if (isWhite()) location.replace('/?pane=poker');
else createRoot(document.getElementById('root')!).render(<StrictMode><Poker /></StrictMode>);
