import { useEffect, useState } from 'react';
import { fetchMarketJson, isValidCandle, parseKlines, type MarketCandle } from '../services/marketData';
import type { Timeframe } from '../types';

interface Tape { bars: MarketCandle[]; state: 'loading'|'ready'|'stale'|'error'; }
type Tapes = Record<string,Tape>;
const LIMIT = 56;
const cache = new Map<string,{ at: number; bars: MarketCandle[] }>();
const bucket: Record<Timeframe,number> = {'1m':60,'5m':300,'15m':900,'1h':3600,'4h':14400,'1d':86400};
function merge(a:MarketCandle[], b:MarketCandle[]) {
  const values = new Map<number,MarketCandle>();
  for (const c of [...a,...b]) values.set(c.time,c);
  return [...values.values()].sort((x,y)=>x.time-y.time).slice(-LIMIT);
}
function remember(key:string,bars:MarketCandle[]) {
  cache.delete(key); cache.set(key,{at:Date.now(),bars});
  if(cache.size>72) cache.delete(cache.keys().next().value!);
}
// One combined candle socket and at most three parallel history requests for the visible page.
// No depth, trade, scanner or Telegram pipeline is started by a tile.
export function useBoardCandles(roster:string,tf:Timeframe) {
  const [result,setResult]=useState<{key:string;items:Tapes}>({key:'',items:{}});
  const key=tf+'|'+roster;
  useEffect(()=>{
    const symbols=roster.split('|').filter(Boolean).slice(0,9);
    const raw=new Map(symbols.map(s=>[s.replace('/',''),s]));
    let alive=true, socket:WebSocket|null=null, retry=0, failures=0, changed=true;
    const controller=new AbortController(), tapes:Tapes={}, lastEvent:Record<string,number>={};
    const historyReady=new Set<string>(), needRepair=new Set<string>(), pending=new Set<string>();
    const update=(s:string,bars:MarketCandle[],state:Tape['state'])=>{ tapes[s]={bars,state};changed=true; };
    for(const s of symbols) {
      const known=cache.get(tf+':'+s);update(s,known?.bars||[],known?'stale':'loading');
    }
    const publish=()=>{if(alive&&changed){changed=false;setResult({key,items:{...tapes}})}};
    publish();
    if(!symbols.length)return;
    const request=async(s:string)=>{
      if(pending.has(s))return;pending.add(s);const lastBeforeFetch=lastEvent[s]||0;
      try{
        const q=new URLSearchParams({symbol:s.replace('/',''),interval:tf,limit:String(LIMIT)});
        const rows=parseKlines(await fetchMarketJson('https://fapi.binance.com/fapi/v1/klines?'+q,7500,controller.signal));
        if(!alive)return;
        // A live candle received since this HTTP request began wins over its historical copy.
        const live=tapes[s].bars.filter(c=>c.time>=rows[rows.length-1].time && (lastEvent[s]||0)>lastBeforeFetch);
        const bars=merge(rows,live);
        historyReady.add(s);needRepair.delete(s);remember(tf+':'+s,bars);update(s,bars,'ready');
      }catch{if(alive){update(s,tapes[s].bars,tapes[s].bars.length?'stale':'error');needRepair.add(s);}}
      finally{pending.delete(s);}
    };
    let filling=false;
    const fill=async(list:string[])=>{if(filling||!alive)return;filling=true;let i=0;
      try{await Promise.all(Array.from({length:Math.min(3,list.length)},async()=>{while(alive&&i<list.length)await request(list[i++]);}));}finally{filling=false;}};
    void fill(symbols);
    const connect=()=>{
      if(!alive)return;
      const streams=symbols.map(s=>s.replace('/','').toLowerCase()+'@kline_'+tf).join('/');
      const reconnect=()=>{if(alive){for(const s of symbols)needRepair.add(s);retry=window.setTimeout(connect,Math.min(30000,2000*2**Math.min(failures++,4)));}};
      try{socket=new WebSocket('wss://fstream.binance.com/market/stream?streams='+streams);}catch{reconnect();return;}
      socket.onmessage=event=>{if(!alive)return;try{
        const data=JSON.parse(event.data), k=(data.data||data).k, s=raw.get(k?.s);
        if(!s||k.i!==tf)return;
        const c:MarketCandle={time:Math.floor(+k.t/1000),open:+k.o,high:+k.h,low:+k.l,close:+k.c,volume:Number(k.q??k.v)};
        if(!isValidCandle(c)||c.high<Math.max(c.open,c.close)||c.low>Math.min(c.open,c.close))return;
        const old=tapes[s].bars, last=old.at(-1);
        if(last&&c.time<last.time)return;
        if(last&&c.time-last.time>bucket[tf])needRepair.add(s);
        failures=0;lastEvent[s]=Date.now();
        const bars=merge(old,[c]);if(historyReady.has(s))remember(tf+':'+s,bars);
        update(s,bars,needRepair.has(s)?'stale':historyReady.has(s)?'ready':'loading');
      }catch{/* ignore malformed frames */}};
      socket.onerror=()=>{socket?.close();};socket.onclose=reconnect;
    };
    connect();
    const tick=window.setInterval(publish,350);
    const check=window.setInterval(()=>{const stale=symbols.filter(s=>needRepair.has(s)||Date.now()-(lastEvent[s]||0)>20000);if(stale.length)void fill(stale);},30000);
    return ()=>{alive=false;controller.abort();clearTimeout(retry);clearInterval(tick);clearInterval(check);
      if(socket){socket.onclose=null;socket.onerror=null;socket.onmessage=null;socket.close();}
    };
  },[key,roster,tf]);
  return result.key===key?result.items:{};
}