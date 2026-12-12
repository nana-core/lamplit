import {ago} from './common';
import {useCallback, useEffect, useState} from 'react';
import {api} from '../api';
import {enablePush, isIOS, isStandalone, pushSupported} from '../push';
import {errorText} from '../useShell';
import type {DevicesView} from '../types';

export function PhoneCard({via}: {via: 'local' | 'remote'}) {
  const [d, setD] = useState<DevicesView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => { api.devices().then((x) => { setD(x); setErr(null); }, (e) => setErr(errorText(e))); }, []);
  useEffect(() => { load(); }, [load]);
  if (err) return <div className="garden phone"><p className="ctx-note bad pad">{err}</p></div>;
  if (!d) return <div className="garden phone"><p className="ctx-note pad">读取中…</p></div>;
  return via === 'remote' ? <ThisPhone d={d} /> : <Devices d={d} reload={load} />;
}

function Devices({d, reload}: {d: DevicesView; reload: () => void}) {
  const [code, setCode] = useState<{code: string; expiresAt: number; url: string} | null>(null);
  const [left, setLeft] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!code) return;
    const tick = () => {
      const s = Math.max(0, Math.round((code.expiresAt - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) { setCode(null); reload(); }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [code, reload]);
  useEffect(() => { if (!code) return; const t = setInterval(reload, 3000); return () => clearInterval(t); }, [code, reload]);
  if (!d.remote) return <div className="garden phone"><p className="ctx-note pad">手机通道没开。</p></div>;
  const ask = async () => {
    setMsg(null);
    try { setCode(await api.pairCode()); }
    catch (e) { setMsg(errorText(e) === 'PAIR_LOCKED' ? '配对锁住了：一小时内输错太多次（不是你的话，有人在猜）。一小时后自己解开。' : errorText(e)); }
  };
  const kick = async (id: string, name: string) => {
    if (!window.confirm(`踢掉「${name}」？那台手机要重新配对才能再打开 DD。`)) return;
    try { await api.revokeDevice(id); reload(); } catch (e) { setMsg(errorText(e)); }
  };
  return (
    <div className="garden phone">
      <div className="rows">
        <div className="row"><span>地址</span><span className="phone-url">{d.remote.replace(/^https:\/\//, '')}</span></div>
      </div>
      {code ? (
        <div className="pair-show" role="status">
          <div className="pair-digits" aria-label={`配对码 ${code.code}`}>{code.code.slice(0, 4)} {code.code.slice(4)}</div>
          <p className="ctx-note">手机上打开上面的地址，输这 8 位。还剩 {left} 秒，用一次就废。</p>
        </div>
      ) : (
        <p className="pad"><button type="button" className="btn btn-small" onClick={() => void ask()}>连一台手机</button></p>
      )}
      {msg && <p className="ctx-note bad pad" role="alert">{msg}</p>}
      {d.devices.length > 0 && (
        <ul className="phone-list" aria-label="连过的手机">
          {d.devices.map((x) => (
            <li key={x.id}>
              <span>{x.name}<small> · {ago(x.lastSeenAt)}{x.push ? ' · 通知开' : ''}</small></span>
              <button type="button" className="link-btn" onClick={() => void kick(x.id, x.name)}>踢掉</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ThisPhone({d}: {d: DevicesView}) {
  const me = d.devices.find((x) => x.id === d.current);
  const [on, setOn] = useState<boolean | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.pushInfo().then((p) => setOn(p.subscribed && typeof Notification !== 'undefined' && Notification.permission === 'granted'), () => setOn(false)); }, []);
  const needsHome = isIOS() && !isStandalone();
  const enable = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await enablePush();
      if (r === 'ok') { setOn(true); setMsg('开好了。'); }
      else setMsg(r === 'denied' ? '系统没允许：到 设置 → 通知 → DD 里打开。' : '这里收不了通知。');
    } catch (e) { setMsg(errorText(e)); }
    finally { setBusy(false); }
  };
  const off = async () => { setBusy(true); try { await api.pushUnsubscribe(); setOn(false); } catch (e) { setMsg(errorText(e)); } finally { setBusy(false); } };
  const test = async () => { setBusy(true); try { const r = await api.pushTest(); setMsg(r.result === 'sent' ? '发了一条，锁屏看看。' : `没发出去（${r.result}）`); } catch (e) { setMsg(errorText(e)); } finally { setBusy(false); } };
  return (
    <div className="garden phone">
      <div className="rows">
        <div className="row"><span>这台</span><span>{me?.name ?? '手机'}</span></div>
        <div className="row"><span>通知</span><span className={on ? '' : 'muted'}>{on === null ? '…' : on ? '开' : '关'}</span></div>
      </div>
      {needsHome ? (
        <p className="ctx-note pad">要收通知：Safari 里点分享 → 添加到主屏幕，再从主屏幕上的 DD 打开。</p>
      ) : !pushSupported() ? (
        <p className="ctx-note pad">这个浏览器收不了通知。</p>
      ) : (
        <p className="pad phone-acts">
          {on
            ? <><button type="button" className="btn btn-small" disabled={busy} onClick={() => void test()}>试一下</button><button type="button" className="link-btn" disabled={busy} onClick={() => void off()}>关掉</button></>
            : <button type="button" className="btn btn-small" disabled={busy} onClick={() => void enable()}>打开通知</button>}
        </p>
      )}
      <p className="ctx-note pad">DD 说了话、你没在看他的时候，锁屏上会出现他那句话的开头。</p>
      {msg && <p className="ctx-note pad" role="status">{msg}</p>}
    </div>
  );
}
