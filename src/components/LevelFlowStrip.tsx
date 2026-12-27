import {useEffect,useRef,useState} from 'react';
import {LevelFlow,Ray,Reading,Status} from '../utils/levelFlow';
import './levelFlow.css';
const labels:Record<Status,string>={empty:'Поставьте луч клавишей H',waiting:'Ждём сделки',warmup:'Набираем историю',far:'Вне зоны',watch:'Наблюдение',absorbing:'Возможно поглощение',weakening:'Уровень слабеет',crossing:'Прокол?',broken:'За уровнем',reclaimed:'Возврат после прокола',stale:'Нет свежих сделок'};
const fmt=(v:number)=>new Intl.NumberFormat('ru-RU',{notation:'compact',maximumFractionDigits:1,signDisplay:'exceptZero'}).format(v);
export function LevelFlowStrip({engine,levels,selected,symbol}:{engine:LevelFlow;levels:Ray[];selected:string|null;symbol:string}){
 const ref=useRef({levels,selected});ref.current={levels,selected};
 const [reading,update]=useState<Reading>({status:'waiting',reasons:[]});const [detail,details]=useState(false);
 const has=levels.length>0;
 useEffect(()=>{const poll=()=>update(engine.read(ref.current.levels,ref.current.selected));poll();const task=window.setInterval(poll,500);return()=>window.clearInterval(task)},[engine,levels,selected]);
 useEffect(()=>{if(!has)return;let done=false,ws:WebSocket|null=null,retry=0,attempt=0;
 const connect=()=>{if(done)return;ws=new WebSocket('wss://fstream.binance.com/public/ws/'+symbol.toLowerCase()+'@depth20@500ms');const thisWS=ws;
 ws.onmessage=e=>{if(done||ws!==thisWS)return;try{const m=JSON.parse(e.data);if(m.s===symbol&&m.e==='depthUpdate'&&Array.isArray(m.a)&&Array.isArray(m.b)){engine.depth(m,Date.now());attempt=0}}catch{}};
 ws.onclose=()=>{if(done)return;engine.bookLost();retry=window.setTimeout(connect,Math.min(20000,1300*2**Math.min(attempt++,4)))};
 ws.onerror=()=>thisWS.close()};connect();return()=>{done=true;window.clearTimeout(retry);ws?.close();engine.bookLost()}
 },[engine,has,symbol]);
 const {status,price,side,delta,cvd,book,reasons}=reading, bookText=book==='more'?'объём вырос':book==='less'?'объём уменьшился':book==='flat'?'без явного сдвига':'нет сравнимых снимков';
 return <section className="lf-strip" data-level-flow={status} aria-label="Реакция на уровень">
 <button className="lf-info" onClick={()=>details(!detail)} aria-expanded={detail} title="Как читать реакцию на уровень">Уровень <small>β</small></button>
 {price!==undefined&&<span className="lf-price">{side==='bid'?'Поддержка':'Сопротивление'} {price.toLocaleString('ru-RU',{maximumSignificantDigits:9})}</span>}
 <strong className={'lf-'+status} role="status">{labels[status]}</strong>
 {delta!==undefined&&<span className="lf-delta" title="Агрессивные покупки минус продажи, текущая секунда и семь предыдущих">Δ 8с <b>{fmt(delta)}</b> USDT</span>}
 {detail&&<div className="lf-detail"><b>{reasons.join(' · ')||'Контекст цены, не команда на вход.'}</b><span>CVD с начала непрерывного потока: {cvd==null?'—':fmt(cvd)+' USDT'}. Стакан: {bookText}.</span><span>В Фокусе следим за выбранным лучом, иначе за ближайшим. После смены тикера, таймфрейма или обрыва идёт новый прогрев. Объём в стакане могут снять. Оценка экспериментальная.</span></div>}
 </section>
}