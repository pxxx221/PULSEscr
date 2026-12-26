import { useEffect, useState } from 'react';
import { emptySnapshot, horizons, minGain, minVolumeRatio, type Horizon, type LeaderSnapshot } from '../utils/liveLeaders';

const money = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

export default function LiveLeaders({ roster, search, currentCoin, selectCoin, onRoster }: {
  roster: string; search: string; currentCoin: string; selectCoin: (symbol: string) => void; onRoster:(symbols:string[],source:string,signature:string)=>void;
}) {
  const [window, setWindow] = useState<Horizon>(30);
  const [snapshot, setSnapshot] = useState<LeaderSnapshot>(emptySnapshot);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setSnapshot(emptySnapshot());
    setFailed(false);
    if (!roster) return;
    const worker = new Worker(new URL('../services/liveLeaders.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<LeaderSnapshot>) => setSnapshot(event.data);
    worker.onerror = () => { worker.terminate(); setFailed(true); };
    worker.postMessage(roster.split('|'));
    return () => worker.terminate();
  }, [roster, attempt]);

  const board = snapshot.boards[window];
  const rows = board.rows.filter(row => row.symbol.includes(search.trim().toUpperCase().replace('/', '')));
  const ids=failed?'':rows.map(r=>r.symbol.slice(0,-4)+'/USDT').join('|');
  useEffect(()=>{onRoster(ids?ids.split('|'):[],'Лидеры · '+(window===30?'30с':'5м'),'leaders:'+window+':'+search);},[ids,window,search,onRoster]);
  const pending = Math.max(0, 2 * window - snapshot.elapsed);
  let message = 'Сейчас нет монет с подтверждённым ускорением.';
  if (failed) message = 'Не удалось запустить сканирование.';
  else if (!roster) message = 'Ожидаем список фьючерсов Binance…';
  else if (!snapshot.live) message = 'Ожидаем поток сделок в свечах Binance…';
  else if (!board.ready) message = pending ? `Накапливаем два окна для сравнения · ещё ≈${pending} с` : 'Ожидаем непрерывные данные по контрактам…';
  else if (board.rows.length && !rows.length) message = 'Среди лидеров нет совпадений по запросу.';
  return <>
    <div className="pulse-leader-controls">
      <div className="pulse-sort" aria-label="Окно ускорения">{horizons.map(value =>
        <button key={value} className={window === value ? 'active' : ''} aria-pressed={window === value} onClick={() => setWindow(value)}>{value === 30 ? '30 секунд' : '5 минут'}</button>
      )}</div>
      <details><summary>Условия отбора</summary>
        <p>Рост от {minGain[window]}% и быстрее предыдущего такого же окна. Оборот в USDT от {minVolumeRatio}× предыдущего окна. Вверху монеты с наибольшим ускорением. BTC на отбор не влияет.</p>
      </details>
    </div>
    <div className="pulse-market-list custom-scrollbar">
      {!failed && rows.map(row => {
        const coin = row.symbol.slice(0, -4) + '/USDT';
        return <button key={row.symbol} className="pulse-leader-row" aria-pressed={coin === currentCoin} onClick={() => selectCoin(coin)}>
          <b>{coin.split('/')[0]}</b><strong>+{row.gain.toFixed(2)}%</strong>
          <small>Ускор. +{row.acceleration.toFixed(2)} п.п.</small><small>${money.format(row.volume)} · {row.ratio.toFixed(1)}×</small>
        </button>;
      })}
      {(failed || !rows.length) && <div className="pulse-empty" role="status">{message}
        {failed && <button onClick={() => setAttempt(attempt + 1)}>Повторить</button>}
      </div>}
    </div>
    <div className="pulse-sidebar-bottom"><span>Сравнимые окна · {failed ? 0 : board.ready}</span><span>Лидеры · {failed ? 0 : board.rows.length}</span></div>
  </>;
}
