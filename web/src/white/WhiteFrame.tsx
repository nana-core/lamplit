import {useCallback, useEffect, useState, type ReactNode} from 'react';
import {api} from '../api';
import {ModelPicker} from '../ui/ModelPicker';
import type {SessionInfo, StatusView} from '../types';
import {useNarrow} from '../mobile';
import {MenuBtn} from './WhiteLayout';
import {WhiteSide} from './WhiteSide';
import './white.css';
import './white-phone.css';

export function WhiteFrame({active, children, menu = true}: {active: string; children: ReactNode; menu?: boolean}) {
  const narrow = useNarrow();
  const [drawer, setDrawer] = useState(false);
  useEffect(() => { if (!narrow) setDrawer(false); }, [narrow]);
  useEffect(() => {
    if (!drawer) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [drawer]);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [st, setSt] = useState<StatusView | null>(null);
  const [reach, setReach] = useState(true);
  const loadStatus = useCallback(() => api.status().then((x) => { setSt(x); setReach(true); }).catch(() => setReach(false)), []);
  useEffect(() => {
    api.session().then(setSession).catch(() => {});
    void loadStatus();
    const t = setInterval(() => void loadStatus(), 20_000);
    const back = () => { if (document.visibilityState === 'visible') void loadStatus(); };
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', back); };
  }, [loadStatus]);
  const control = async (patch: {model?: string; effort?: string}) => {
    await api.controls(patch);
    await loadStatus();
  };
  const modelLine = st && session ? <ModelPicker model={st.presence.model} effort={st.presence.effort} models={session.models}
    efforts={session.efforts ?? ['low', 'medium', 'high', 'max']} busy={st.presence.busy} onChange={control} compact /> : null;
  return (
    <div className={`wt-app wt-frame${narrow ? ' narrow' : ''}${narrow && drawer ? ' drawer' : ''}`}>
      {narrow && <div className="wt-scrim" onClick={() => setDrawer(false)} aria-hidden="true" />}
      <WhiteSide active={active} dot={{busy: !!st?.presence.busy, online: !!st && reach, calling: !!st?.wake?.running}} modelLine={modelLine} hidden={narrow && !drawer} />
      <main className="wt-panel">
        {narrow && menu && <MenuBtn className="float" onClick={() => setDrawer(true)} />}
        <div className="wt-body">{children}</div>
      </main>
    </div>
  );
}
