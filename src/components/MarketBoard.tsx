import { memo, useMemo } from 'react';
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Maximize2, Crosshair, Activity } from 'lucide-react';
import type { Timeframe, TickerData } from '../types';
import type { MarketCandle } from '../services/marketData';
import { useBoardCandles } from '../hooks/useBoardCandles';

const compact = new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1});
const fmt=(n:number)=>n>=1000?n.toLocaleString('en',{maximumFractionDigits:1}):n.toLocaleString('en',{minimumFractionDigits:2,maximumFractionDigits:n>=1?3:n>=.01?5:8});
const hhmm=(n:number,tf:Timeframe)=>new Date(n*1000).toLocaleString('ru',tf==='1d'?{day:'2-digit',month:'2-digit'}:{hour:'2-digit',minute:'2-digit'});
const Plot=memo(function Plot({bars,tf}:{bars:MarketCandle[];tf:Timeframe}){
  const paths=useMemo(()=>{
    const min=Math.min(...bars.map(b=>b.low)),max=Math.max(...bars.map(b=>b.high));
    const pad=Math.max((max-min)*.09,max*.00005), hi=max+pad,lo=min-pad;
    const y=(n:number)=>6+(hi-n)/(hi-lo)*82;
    const vmax=Math.max(1,...bars.map(b=>b.volume)),dx=100/bars.length, w=dx*.68, d=['','','','','',''];
    for(let i=0;i<bars.length;i++){
      const b=bars[i],x=(i+.5)*dx, up=b.close>=b.open?0:1, top=Math.min(y(b.open),y(b.close)),body=Math.max(.65,Math.abs(y(b.close)-y(b.open)));
      d[up]+='M'+x.toFixed(2)+' '+y(b.high).toFixed(2)+'V'+y(b.low).toFixed(2);
      d[2+up]+='M'+(x-w/2).toFixed(2)+' '+top.toFixed(2)+'h'+w.toFixed(2)+'v'+body.toFixed(2)+'h-'+w.toFixed(2)+'z';
      d[4+up]+='M'+(x-w/2).toFixed(2)+' 100v-'+(b.volume/vmax*13).toFixed(2)+'h'+w.toFixed(2)+'V100z';
    }
    const last=bars[bars.length-1];return {d,hi,lo,last,yl:y(last.close)};
  },[bars]);
  const {d,hi,lo,last,yl}=paths;
  return <div className="board-plot">
    <div className="board-paper"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {d.map((v,i)=><path key={i} d={v} vectorEffect="non-scaling-stroke" className={'p-'+i}/>)}
      <path d={'M0 '+yl+'H100'} vectorEffect="non-scaling-stroke" className="p-price"/>
    </svg></div>
    <div className="board-y"><small>{fmt(hi)}</small><b style={{top:yl+'%'}}>{fmt(last.close)}</b><small>{fmt(lo)}</small></div>
    <div className="board-x">{[0,Math.floor(bars.length/2),bars.length-1].map((n,i)=><span key={i}>{hhmm(bars[n].time,tf)}</span>)}</div>
  </div>;
});

export default function MarketBoard({symbols,markets,tf,dimension,page,pages,total,selected,select,focus,changePage,busy,waiting,source,hasError}:{
  symbols:string[];markets:Record<string,TickerData>;tf:Timeframe;dimension:number;page:number;pages:number;total:number;selected:string;
  select:(s:string)=>void;focus:(s:string)=>void;changePage:(n:number)=>void;busy:(v:boolean)=>void;waiting:boolean;source:string;hasError:boolean;
}){
  const tapes=useBoardCandles(symbols.join('|'),tf);
  return <div className="market-board">
    <div className="board-section"><div><i/><b>Обзор рынка</b><span>/</span><small>{source}</small></div><div className="board-pager">
      <small>{total ? (page*dimension**2+1)+'–'+Math.min(total,(page+1)*dimension**2)+' из '+total : '0 рынков'}</small>
      <button title="Предыдущая страница" aria-label="Предыдущая страница" disabled={page===0} onClick={()=>changePage(page-1)}><ChevronLeft size={14}/></button>
      <span>{page+1} / {pages}</span>
      <button title="Следующая страница" aria-label="Следующая страница" disabled={page>=pages-1} onClick={()=>changePage(page+1)}><ChevronRight size={14}/></button>
    </div></div>
    {!symbols.length?<div className="board-empty"><Activity size={26}/><b>{hasError?'Нет снимка рынка':waiting?'Подключаем рынки…':source.startsWith('Лидеры')?'Ждём подтверждённых лидеров':'Нет подходящих контрактов'}</b><span>{hasError?'Проверь соединение и обнови рынок.':waiting?'Получаем список контрактов Binance.':source.startsWith('Лидеры')?'Карточки появятся после сравнения двух временных окон.':'Измени поиск или параметры фильтра.'}</span></div>:
    <div className="board-grid" style={{'--grid-n':dimension} as React.CSSProperties} onPointerEnter={()=>busy(true)} onPointerLeave={()=>busy(false)} onFocus={()=>busy(true)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))busy(false)}}>
    {symbols.map((s,i)=>{const item=markets[s],t=tapes[s],bars=t?.bars,up=(item?.change??0)>=0;
      return <article key={s} className={'board-tile'+(selected===s?' selected':'')} aria-label={s+' '+tf} tabIndex={0} role="group"
        onClick={()=>select(s)} onDoubleClick={()=>focus(s)} onKeyDown={e=>{if(e.target!==e.currentTarget)return;if(e.key==='Enter'){e.preventDefault();focus(s)}if(e.key===' '){e.preventDefault();select(s)}}}>
        <div className="board-tile-head"><div className="tile-symbol"><small>{String(page*dimension**2+i+1).padStart(2,'0')}</small><strong>{s.split('/')[0]}</strong><span>USDT</span></div>
        <span className={'tile-change '+(up?'up':'down')}>{up?<ArrowUpRight size={12}/>:<ArrowDownRight size={12}/>} {item?(up?'+':'')+item.change.toFixed(2)+'%':'—'}</span>
        <button title={'В фокус: '+s} aria-label={'В фокус: '+s} onClick={e=>{e.stopPropagation();focus(s)}}><Maximize2 size={12}/></button></div>
        <div className="tile-meta"><span>{tf}</span><i/>Об. 24ч <b>{item?'$'+compact.format(item.volume):'—'}</b>{t?.state==='stale'&&<em>Нет обновления</em>}{t?.state==='loading'&&!!bars?.length&&<em>История загружается</em>}</div>
        <div className="tile-art"><span className="tile-watermark" aria-hidden="true">{s.split('/')[0]}</span>{bars?.length?<Plot bars={bars} tf={tf}/>:<div className="tile-loading"><Crosshair size={15}/><span>{t?.state==='error'?'Свечи недоступны':'Загрузка свечей…'}</span></div>}</div>
      </article>
    })}</div>}
  </div>;
}