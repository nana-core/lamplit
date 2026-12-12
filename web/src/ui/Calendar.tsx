export function Calendar({day, month, has, onMonth, onPick}: {day: string; month: string; has: Set<string>; onMonth: (m: string) => void; onPick: (d: string) => void}) {
  const [y, mo] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, mo - 1, 1)).getUTCDay(), days = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const prev = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`, next = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
  return (
    <div className="jm-cal">
      <div className="jm-cal-h"><button type="button" onClick={() => onMonth(prev)}>‹</button><b>{y}年{mo}月</b><button type="button" onClick={() => onMonth(next)}>›</button></div>
      <div className="jm-cal-g">
        {'日一二三四五六'.split('').map((x) => <span key={x}>{x}</span>)}
        {Array.from({length: first}, (_, i) => <i key={`b${i}`} />)}
        {Array.from({length: days}, (_, i) => {
          const k = `${month}-${String(i + 1).padStart(2, '0')}`;
          return <button type="button" key={k} className={`${k === day ? 'on' : ''}${has.has(k) ? ' has' : ''}`} disabled={!has.has(k)} onClick={() => onPick(k)}>{i + 1}</button>;
        })}
      </div>
    </div>
  );
}
