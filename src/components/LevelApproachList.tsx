import {useEffect,useRef,useState} from 'react';
import {exactPrice,latestQuote,nearestApproaches,type LevelApproach,type Quote,type ObservedLevel,type LevelSide} from '../utils/approachLevels';
import {sourceTime} from '../utils/approachRay';
import type {TickerData} from '../types';
const fmt=(t:number)=>new Date(t).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'});
const sideName=(s:LevelSide)=>s==='support'?'Поддержка':'Сопротивление';
export function LevelApproachList({levels,live,markets,snapshotAt,marketFailure,onOpen,busy,done}:{levels:ObservedLevel[];live:Record<string,Quote>;markets:Record<string,TickerData>;snapshotAt:number;marketFailure:string|null;onOpen:(s:LevelApproach)=>void;busy:boolean;done:number}){
 const [now,setNow]=useState(Date.now),[side,setSide]=useState<'all'|LevelSide>('all'),[distance,setDistance]=useState(.8);
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t)},[]);
 const quotes:Record<string,Quote|undefined>={};
 for(const l of levels)if(!(l.symbol in quotes))quotes[l.symbol]=latestQuote(live[l.symbol],markets[l.symbol]?{price:markets[l.symbol].price,at:snapshotAt,source:'snapshot'}:undefined,now);
 const broken=useRef(new Set<string>());
 // A live excursion across the tolerance invalidates the displayed level for this visit,
 // even if the price returns before the next closed-candle history check.
 for(const l of levels){const q=quotes[l.symbol];if(q?.source==='ticker'&&(l.side==='support'?q.price<l.price-l.tolerance:q.price>l.price+l.tolerance))broken.current.add(l.id)}
 if(broken.current.size>4096){for(const id of broken.current){if(!levels.some(l=>l.id===id))broken.current.delete(id)}}
 const rows=marketFailure?[]:nearestApproaches(levels,quotes,now,distance).filter(l=>!broken.current.has(l.id)&&(side==='all'||l.side===side));
 return <><div className="setup-filters"><label>Расстояние <select aria-label="Расстояние до уровня" value={distance} onChange={e=>setDistance(Number(e.target.value))}><option value={.3}>до 0,3%</option><option value={.8}>до 0,8%</option><option value={1.5}>до 1,5%</option></select></label><label>Тип уровня <select aria-label="Тип уровня" value={side} onChange={e=>setSide(e.target.value as typeof side)}><option value="all">Все</option><option value="support">Поддержка</option><option value="resistance">Сопротивление</option></select></label><span>Ближайшие подтверждённые уровни · до 2 на монету</span></div>
 <div className="setup-list approach-list">{rows.length===0?<div className="setup-empty">{busy?'Проверяем уровни…':!done||marketFailure?'Нет свежих данных для сканирования':levels.length&&!Object.values(quotes).some(Boolean)?'Ждём свежую цену':'Рядом с подтверждёнными уровнями пока пусто'}<small>Только горизонтальные уровни 1ч / 5м с повторными разнесёнными касаниями; точная цена берётся из исторического экстремума. Проверяем закрытые свечи.</small></div>:rows.map(s=><button className="setup-row approach-row" key={s.id} data-level-id={s.id} data-level-price={exactPrice(s.price)} data-level-tf={s.tf} onClick={()=>onOpen(s)}>
 <span><strong>{s.symbol}</strong><small>{sideName(s.side)} · {s.tf}</small></span>
 <span><small>Уровень</small><strong className="approach-level">{exactPrice(s.price)}</strong></span>
 <span><small>Расстояние</small><strong>{s.distance.toFixed(2)}%</strong></span>
 <span><small>Цена {s.quote.source==='ticker'?'· лента':'· снимок'}</small><strong>{exactPrice(s.quote.price)}</strong><small>{fmt(s.quote.at)}</small></span>
 <span><strong>{s.touches} кас.</strong><small>От {sourceTime(s.origin)}</small><small>Свечи до {fmt(s.fineAsOf*1000)}</small></span><span className="setup-open">Фокус ↗</span>
 </button>)}</div></>
}