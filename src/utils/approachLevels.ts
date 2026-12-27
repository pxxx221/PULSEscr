import type {MarketCandle} from '../services/marketData';
export type LevelTimeframe='5m'|'1h';
export type LevelSide='support'|'resistance';
export interface LevelTouch {time:number;price:number}
export interface ObservedLevel {
 id:string;symbol:string;tf:LevelTimeframe;side:LevelSide;price:number;touches:number;touchPoints:LevelTouch[];origin:number;lastTouch:number;confirmedAt:number;asOf:number;fineAsOf:number;tolerance:number;checkedAt:number;
}
export interface Quote {price:number;at:number;source:'ticker'|'snapshot';eventAt?:number}
export interface LevelApproach extends ObservedLevel {quote:Quote;distance:number}
export function decimals(value:number):number{
 if(!Number.isFinite(value))return 0;const [m,e]=Math.abs(value).toString().toLowerCase().split('e');
 return Math.max(0,Math.min(14,(m.split('.')[1]?.length||0)-Number(e||0)));
}
export function exactPrice(value:number){return Number.isFinite(value)?value.toFixed(decimals(value)):'—'}
export function pricePrecision(c:MarketCandle[],extra:number[]=[]){return Math.max(2,...extra.map(decimals),...c.flatMap(x=>[decimals(x.open),decimals(x.high),decimals(x.low),decimals(x.close)]))}
const median=(x:number[])=>{const s=x.slice().sort((a,b)=>a-b);return s.length?s[Math.floor(s.length/2)]:0};
const period=(tf:LevelTimeframe)=>tf==='1h'?3600:300;
const fresh=(asOf:number,tf:LevelTimeframe,now:number)=>asOf*1000<=now+2000&&now-asOf*1000<=period(tf)*1000+120000;
function validHistory(c:MarketCandle[],tf:LevelTimeframe,now:number){
 const p=period(tf);return c.length>=32&&c.every((x,i)=>[x.time,x.open,x.high,x.low,x.close].every(Number.isFinite)&&x.time%p===0&&x.low>0&&x.low<=Math.min(x.open,x.close)&&x.high>=Math.max(x.open,x.close)&&(!i||x.time-c[i-1].time===p))&&fresh(c.at(-1)!.time+p,tf,now);
}
function range(c:MarketCandle[],end:number){
 const start=Math.max(1,end-20),v=[];for(let i=start;i<end;i++)v.push(Math.max(c[i].high-c[i].low,Math.abs(c[i].high-c[i-1].close),Math.abs(c[i].low-c[i-1].close)));return median(v);
}
export function breached(c:MarketCandle,side:LevelSide,price:number,tolerance:number,quantum:number){
 const d=side==='support'?1:-1;const extreme=d===1?c.low:c.high;
 return d*(c.close-price)<-quantum*.5||d*(extreme-price)<-tolerance;
}
// Level always equals the wick of an already confirmed prominent pivot. Equal-price plateaus
// count once, separated touches must depart from the zone before re-entering it.
export function significantLevels(symbol:string,tf:LevelTimeframe,c:MarketCandle[],fine:MarketCandle[],now:number):ObservedLevel[]{
 if(!validHistory(c,tf,now)||!validHistory(fine,'5m',now))return [];
 const p=period(tf),asOf=c.at(-1)!.time+p,fineAsOf=fine.at(-1)!.time+300;
 if(tf==='1h'&&(fineAsOf<asOf||fine[0].time>asOf))return [];
 const result:ObservedLevel[]=[],quantum=10**-Math.max(...c.flatMap(x=>[decimals(x.open),decimals(x.high),decimals(x.low),decimals(x.close)]));
 for(const side of ['support','resistance'] as LevelSide[]){
  const d=side==='support'?1:-1,wick=(x:MarketCandle)=>d===1?x.low:x.high,dist=(price:number,x:number)=>d*(x-price);
  const pts:{i:number;price:number;atr:number}[]=[];
  for(let i=8;i<c.length-2;i++){
   const price=wick(c[i]),a=range(c,i);if(!a||price<=0)continue;
   const near=c.slice(i-2,i+3),eps=quantum*.1;
   // Rightmost equivalent wick on a plateau; two bars to the right must move away or equal.
   if(near.some(x=>dist(price,wick(x))< -eps)||[c[i+1],c[i+2]].some(x=>Math.abs(wick(x)-price)<eps))continue;
   const left=c.slice(i-3,i),right=c.slice(i+1,i+3);
   if(Math.max(...left.map(x=>dist(price,x.close)))<a*.65||Math.max(...right.map(x=>dist(price,x.close)))<a*.65)continue;
   pts.push({i,price,atr:a});
  }
  for(const anchor of pts){
   const {price,i,atr}=anchor;
   // At least the observed decimal increment; never a rounded/synthetic average line.
   const tol=Math.min(price*.003,Math.max(quantum,Math.min(atr*.28,price*.0015)));
   if(tol<=0||tol<quantum*.5)continue;
   const through=c.slice(i+1);if(through.some(x=>breached(x,side,price,tol,quantum)))continue;
   if(tf==='1h'&&fine.filter(x=>x.time>=asOf).some(x=>breached(x,side,price,tol,quantum)))continue;
   const touch=[anchor];for(const k of pts){
    const prev=touch.at(-1)!;
    if(k.i-prev.i<(tf==='1h'?3:4)||Math.abs(k.price-price)>tol)continue;
    if(Math.max(...c.slice(prev.i+1,k.i).map(x=>dist(price,x.close)))<Math.max(tol*2,atr*.65))continue;
    touch.push(k);
   }
   if(touch.length<(tf==='1h'?2:3))continue;
   const last=touch.at(-1)!;
   result.push({id:[symbol,tf,side,c[i].time,exactPrice(price)].join('|'),symbol,tf,side,price,touches:touch.length,touchPoints:touch.map(v=>({time:c[v.i].time,price:v.price})),origin:c[i].time,lastTouch:c[last.i].time,confirmedAt:c[last.i+2].time+p,asOf,fineAsOf,tolerance:tol,checkedAt:now});
  }
 }
 return result;
}
export function quoteIsFresh(q:Quote|undefined,now:number):q is Quote{
 return !!q&&Number.isFinite(q.price)&&q.price>0&&now-q.at>=-2000&&now-q.at<=(q.source==='ticker'?15000:60000)
 &&(q.source==='snapshot'||(Number.isFinite(q.eventAt)&&now-q.eventAt!<=20000&&q.eventAt!-now<=60000));
}
export function latestQuote(live:Quote|undefined,snapshot:Quote|undefined,now:number){
 const a=quoteIsFresh(live,now)?live:undefined,b=quoteIsFresh(snapshot,now)?snapshot:undefined;
 return a&&(!b||a.at>=b.at)?a:b;
}
export function nearestApproaches(levels:ObservedLevel[],quotes:Record<string,Quote|undefined>,now:number,maxDistance=.8){
 const nearest=new Map<string,LevelApproach>();
 for(const l of levels){
  const q=quotes[l.symbol];
  if(!quoteIsFresh(q,now)||!fresh(l.asOf,l.tf,now)||!fresh(l.fineAsOf,'5m',now)||now-l.checkedAt>150000)continue;
  const signed=q.price-l.price;
  if(l.side==='support'?signed<0:signed>0)continue;
  const distance=Math.abs(q.price/l.price-1)*100;if(distance>maxDistance+1e-10)continue;
  const row:LevelApproach={...l,quote:q,distance};
  const key=l.symbol+'|'+l.side,old=nearest.get(key);
  // Closeness first, with hourly sourced level preferred only for indistinguishable distances.
  if(!old||distance<old.distance-1e-9||(Math.abs(distance-old.distance)<=1e-9&&(l.tf==='1h'&&old.tf!=='1h'||l.tf===old.tf&&l.touches>old.touches)))nearest.set(key,row);
 }
 return [...nearest.values()].sort((a,b)=>a.distance-b.distance||b.touches-a.touches||a.symbol.localeCompare(b.symbol)||a.side.localeCompare(b.side));
}