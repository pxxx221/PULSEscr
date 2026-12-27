import {useEffect,useRef,useState} from 'react';
import {fetchMarketJson,marketError,type MarketCandle} from '../services/marketData';
import {detectSetups,rankSetups,closedHistory,type Setup} from '../utils/setups';
import {significantLevels,type ObservedLevel} from '../utils/approachLevels';
import type {TickerData} from '../types';
// Drop the last row (potentially in flight), regardless of client clock. Require exact contiguous time buckets
// and realistic OHLC/quote turnover; partial/old/gapped histories do not qualify.
const MAX=36,MIN=10_000_000;
const LIMIT=90;
type Entry={bars:MarketCandle[];at:number};
type Report={rows:Setup[];levels:ObservedLevel[];eligible:number;selected:number;done:number;errors:number;busy:boolean;at:number;failure:string;symbols:string[]};
const initial:Report={rows:[],levels:[],eligible:0,selected:0,done:0,errors:0,busy:false,at:0,failure:'',symbols:[]};
export function useSetups(active:boolean,markets:Record<string,TickerData>,minVolume:number,lastRefreshed:Date|null,marketFailure:string|null){
 const inputs=useRef({markets,minVolume,lastRefreshed,marketFailure});inputs.current={markets,minVolume,lastRefreshed,marketFailure};
 const cache=useRef(new Map<string,Entry>()),retryAt=useRef(0),lastStart=useRef(0),[report,setReport]=useState<Report>(initial),[nonce,refresh]=useState(0);
 useEffect(()=>{
  if(!active)return;
  let alive=true,busy=false,next=0,failures=0;const controller=new AbortController();
  const pull=async(symbol:string,tf:'1h'|'5m',force:boolean)=>{
   const period=tf==='1h'?3600:300,key=symbol+tf,now=Date.now(),old=cache.current.get(key);
   const expires=old?(old.bars.at(-1)!.time+2*period)*1000+20000:0;
   if(!force&&old&&now<expires&&now-old.at<period*1000)return old.bars;
   if(now<retryAt.current||!alive)throw Error('Пауза запросов');
   const url='https://fapi.binance.com/fapi/v1/klines?'+new URLSearchParams({symbol:symbol.replace('/',''),interval:tf,limit:String(LIMIT)});
   try {
    const bars=closedHistory(await fetchMarketJson(url,8000,controller.signal),period,Date.now());
    if(!alive)throw Error('Закрыто');cache.current.set(key,{bars,at:Date.now()});if(cache.current.size>180)cache.current.delete(cache.current.keys().next().value!);
    failures=0;return bars;
   }catch(e){if(!alive)throw e;if(/HTTP (418|429|403|451)/.test(marketError(e))||++failures>=3)retryAt.current=Date.now()+180000;throw e}
  };
  const run=async()=>{
   if(!alive||busy)return;const now=Date.now(),src=inputs.current;
   if(src.marketFailure||!src.lastRefreshed||now-src.lastRefreshed.getTime()>180000){setReport({...initial,failure:src.marketFailure?'Нет свежей статистики рынка':'Ждём статистику рынка'});return}
   if(now<retryAt.current){setReport(p=>({...p,rows:[],levels:[],busy:false,failure:'Пауза Binance · повтор через '+Math.ceil((retryAt.current-now)/1000)+' с'}));return}
   if(now-lastStart.current<15000)return;lastStart.current=now;
   const picks=Object.values(src.markets).filter(x=>x.volume>=Math.max(MIN,src.minVolume*1000000)&&x.price>0&&/^[A-Z0-9]+\/USDT$/.test(x.symbol)).sort((a,b)=>b.volume-a.volume||a.symbol.localeCompare(b.symbol));
   const symbols=picks.slice(0,MAX).map(x=>x.symbol),r:Report={...initial,eligible:picks.length,selected:symbols.length,busy:true,at:now,symbols};
   busy=true;setReport({...r});
   const publish=()=>{if(alive)setReport({...r,rows:r.rows.slice().sort(rankSetups),levels:r.levels.slice()})};
   try{
    if(!symbols.length)return;
    // Relative-strength context belongs only to the old strategies. It must not gate plain levels.
    let btc:MarketCandle[]=[];try{btc=await pull('BTC/USDT','5m',false)}catch{}
    let at=0;
    await Promise.all(Array.from({length:2},async()=>{
     while(alive&&at<symbols.length&&Date.now()>=retryAt.current){
      const symbol=symbols[at++];try{
       const h=await pull(symbol,'1h',false);await new Promise(ok=>setTimeout(ok,200));if(!alive)return;
       const c=await pull(symbol,'5m',false);
       if(alive){const now=Date.now();r.levels.push(...significantLevels(symbol,'1h',h,c,now),...significantLevels(symbol,'5m',c,c,now));r.rows.push(...detectSetups(symbol,h,c,btc));r.done++}
      }catch(e){r.errors++;r.failure=marketError(e)}
      publish();await new Promise(ok=>setTimeout(ok,350));
     }
    }));
   }catch(e){r.failure=marketError(e);r.errors=Math.max(1,r.errors)}
   finally{busy=false;r.busy=false;r.at=Date.now();if(Date.now()<retryAt.current){r.rows=[];r.levels=[];r.failure='Доступ Binance ограничен · пауза 3 минуты'}publish();next=Date.now()+45000;}
  };
  void run();const timer=setInterval(()=>{if(Date.now()>=next)void run()},5000);
  return ()=>{alive=false;controller.abort();clearInterval(timer)};
 },[active,minVolume,nonce]);
 return {report,refresh:()=>{if(!report.busy)refresh(n=>n+1)}}
}