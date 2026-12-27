import {useState} from 'react';
import {Target,RefreshCw,ArrowUpRight,ArrowDownRight} from 'lucide-react';
import type {Setup,SetupKind} from '../utils/setups';
import type {useSetups} from '../hooks/useSetups';
import './setups.css';
export const setupName:Record<SetupKind,string>={pullback:'Откат по тренду',compression:'Сжатие',shift:'Смена структуры'};
export function SetupsPanel({scanner,onOpen,minVolume}:{scanner:ReturnType<typeof useSetups>;onOpen:(s:Setup)=>void;minVolume:number}){
 const {report,refresh}=scanner;const [kind,setKind]=useState<'all'|SetupKind>('all'),[direction,setDirection]=useState('all');
 const rows=report.rows.filter(x=>(kind==='all'||x.kind===kind)&&(direction==='all'||x.direction===direction));
 return <div className="setup-panel"><div className="setup-heading"><div><h2><Target size={19}/> Сетапы <small>β</small></h2><p>Наблюдения по закрытым свечам · не команды на сделку</p></div><button onClick={refresh} disabled={report.busy} title="Обновить список"><RefreshCw size={15}/> Обновить</button></div>
 <div className="setup-summary"><b>{report.done} / {report.selected}</b> проверено · {report.eligible} по фильтру · до 36 с наибольшим 24ч оборотом · от {Math.max(10,minVolume)} млн USDT <span>{report.busy?'Проверяем…':report.at?'Скан '+new Date(report.at).toLocaleTimeString():'—'}</span></div>
 {report.failure&&<div className="setup-failure" role="status">{report.failure}{report.errors?' · ошибок '+report.errors:''}</div>}
 <div className="setup-filters"><label>Тип <select aria-label="Тип сетапа" value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="all">Все</option><option value="pullback">Откат</option></select></label><label>Сторона <select aria-label="Сторона" value={direction} onChange={e=>setDirection(e.target.value)}><option value="all">Все</option><option value="long">Лонг</option><option value="short">Шорт</option></select></label><span>Ближайшие к уровню сверху</span></div>
 <div className="setup-list">{!rows.length?<div className="setup-empty">{report.busy?'Ищем подтверждённую структуру…':!report.done?'Нет доступных данных для сканирования':'По заданным условиям совпадений нет'}<small>Откат: HH/HL или LL/LH на 1ч, возврат к прежнему уровню на 5м. RS: разница доходности с BTC за 1ч, в п.п.</small></div>:rows.map(s=><button className="setup-row" key={s.id} data-setup-kind={s.kind} onClick={()=>onOpen(s)}>
 <span><strong>{s.symbol}</strong><small>{setupName[s.kind]}</small></span><span className={'setup-side '+s.direction}>{s.direction==='long'?<ArrowUpRight size={14}/>:<ArrowDownRight size={14}/>} {s.direction==='long'?'Лонг':'Шорт'}<small>{s.state==='confirmed'?'Реакция':'Наблюдение'}</small></span><span><strong>{s.level.toPrecision(6)}</strong><small>{s.distance.toFixed(2)}% до уровня</small></span><span className="setup-rs"><strong>{s.relative==null?'—':(s.relative>0?'+':'')+s.relative.toFixed(2)+' п.п.'}</strong><small>RS/BTC · 1ч</small></span><span className="setup-reason">{s.reasons.join(' · ')}<small>5м {new Date(s.asOf*1000).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</small></span><span className="setup-open">Фокус ↗</span></button>)}</div>
 </div>
}