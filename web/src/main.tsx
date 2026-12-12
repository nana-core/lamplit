import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {App} from './App';
import {prefetch} from './api';
import './styles.css';

prefetch();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
