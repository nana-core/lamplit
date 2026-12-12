import {useState, type FormEvent} from 'react';
import {api, ApiError} from '../api';

export function Pair({onPaired}: {onPaired: () => void}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (code.length !== 8 || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.pair(code);
      onPaired();
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'PAIR_INVALID' ? '码不对，或者已经过期了（60 秒）。在电脑上再要一个。'
        : err instanceof ApiError && err.code === 'PAIR_LOCKED' ? '配对暂时锁住了：一小时内输错太多次。一小时后再试。' : '连不上电脑上的 DD。电脑开着吗？');
      setCode('');
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="pair">
      <img className="pair-logo" src="/icon-192.png" alt="" aria-hidden="true" />
      <h1>连上电脑上的 DD</h1>
      <p>在电脑上 DD 的窗口里，侧栏「手机」→「连一台手机」，<br />把它给的 8 位数输进来。</p>
      <form onSubmit={(e) => void submit(e)}>
        <label htmlFor="pair-code" className="sr-only">8 位配对码</label>
        <input id="pair-code" className="pair-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={8} value={code} autoFocus
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} placeholder="········" disabled={busy} />
        <button type="submit" className="btn btn-primary pair-go" disabled={code.length !== 8 || busy}>{busy ? '在连…' : '连接'}</button>
      </form>
      {error && <p className="pair-error" role="alert">{error}</p>}
      <p className="pair-fine">60 秒内有效，用一次就废。连上以后这台手机会一直记着，电脑上侧栏「手机」里随时可以踢掉。</p>
    </main>
  );
}
