import type { MarketCandle } from '../services/marketData';
export type Direction='long'|'short';
export type SetupKind='pullback'|'compression'|'shift';
export type SetupState='watch'|'confirmed';
export interface Setup {id:string;symbol:string;kind:SetupKind;direction:Direction;state:SetupState;level:number;otherLevel?:number;since:number;asOf:number;close:number;distance:number;relative:number|null;volumeRatio?:number;reasons:string[]}
type Pivot={i:number;price:number;kind:'high'|'low'};
const median=(xs:number[])=>{const s=xs.slice().sort((a,b)=>a-b);return s.length?s[Math.floor(s.length/2)]:0};
// Only complete, contiguous bars are supplied by the scanner. Confirm swing by two CLOSED bars on each side.
export function pivots(c:MarketCandle[],radius=2):Pivot[]{
 const result:Pivot[]=[];
 for(let i=radius;i<c.length-radius;i++){
  const n=c.slice(i-radius,i+radius+1).filter((_,j)=>j!==radius);
  const h=n.every(v=>c[i].high>v.high),l=n.every(v=>c[i].low<v.low);
  if(h!==l)result.push({i,price:h?c[i].high:c[i].low,kind:h?'high':'low'});
 }
 return result;
}
export function atr(c:MarketCandle[],length=14){
 const start=Math.max(1,c.length-length),r:number[]=[];
 for(let i=start;i<c.length;i++)r.push(Math.max(c[i].high-c[i].low,Math.abs(c[i].high-c[i-1].close),Math.abs(c[i].low-c[i-1].close)));
 return median(r);
}
export function btcRelative(c:MarketCandle[],btc:MarketCandle[]):number|null{
 const a=c.at(-1),start=c.at(-13);
 if(!a||!start||a.time-start.time!==3600)return null;
 const x=btc.find(b=>b.time===a.time),y=btc.find(b=>b.time===start.time);
 return x&&y?100*(a.close/start.close-x.close/y.close):null;
}
export function makeSetup(symbol:string,kind:SetupKind,direction:Direction,state:SetupState,level:number,since:number,last:MarketCandle,btc:MarketCandle[],c:MarketCandle[],reasons:string[],otherLevel?:number,volumeRatio?:number):Setup {
 return {id:[symbol,kind,direction,since].join('|'),symbol,kind,direction,state,level,otherLevel,since,asOf:last.time+300,close:last.close,distance:Math.abs(last.close/level-1)*100,relative:btcRelative(c,btc),volumeRatio,reasons};
}
export function trend(c:MarketCandle[]):{direction:Direction;level:number;floor:number;since:number;reason:string}|null {
 if(c.length<32)return null;
 const p=pivots(c),h=p.filter(x=>x.kind==='high').slice(-2),l=p.filter(x=>x.kind==='low').slice(-2);
 if(h.length!==2||l.length!==2)return null;
 const a=atr(c),last=c.at(-1)!;
 if(!a||c.length-Math.max(h[1].i,l[1].i)>24)return null;
 if(h[1].price-h[0].price>a*.2&&l[1].price-l[0].price>a*.2&&last.close>l[1].price)
 return {direction:'long',level:h[0].price,floor:l[1].price,since:c[h[0].i].time,reason:'1ч: HH/HL'};
 if(h[0].price-h[1].price>a*.2&&l[0].price-l[1].price>a*.2&&last.close<l[1].price)
 return {direction:'short',level:l[0].price,floor:h[1].price,since:c[l[0].i].time,reason:'1ч: LL/LH'};
 return null;
}
export function pullback(symbol:string,h:MarketCandle[],c:MarketCandle[],btc:MarketCandle[]):Setup|null{
 const t=trend(h);if(!t||c.length<32)return null;
 const last=c.at(-1)!,a=atr(c),d=t.direction==='long'?1:-1,level=t.level;
 if(a<=0||Math.abs(last.close/level-1)>0.025)return null;
 const dist=(x:number)=>d*(x-level),edge=(x:MarketCandle)=>d===1?x.low:x.high;
 // A breakout must have been observed AFTER the hourly pivot; a retracement is not a first touch.
 let b=-1;for(let i=Math.max(0,c.length-49);i<c.length-2;i++){
  if(c[i].time>=t.since+3600&&dist(c[i].close)>=a*.7&&dist(c[i-1]?.close??level)<=a*.35)b=i;
 }
 if(b<0)return null;
 const leg=c.slice(b+1),recent=leg.slice(-4);
 if(leg.length<2||Math.max(...c.slice(b,-1).map(x=>dist(x.close)))<a*1.6
 ||leg.some(x=>dist(x.close)<-a*.45||d*(x.close-t.floor)<0))return null;
 const near=recent.some(x=>Math.abs(edge(x)-level)<=a*.70||dist(edge(x))<0&&dist(edge(x))>=-a*.45);
 if(!near||dist(last.close)<-a*.25||dist(last.close)>a*1.6)return null;
 const prev=leg.at(-2),ratio=median(leg.slice(-5).map(x=>x.volume))/Math.max(1,median(c.slice(Math.max(0,b-8),b+1).map(x=>x.volume)));
 const response=!!prev&&d*(last.close-last.open)>a*.35&&d*(last.close-prev.close)>a*.25&&dist(last.close)>a*.15&&dist(edge(last))>=-a*.65;
 const reasons=[t.reason,'5м: возврат к бывшему '+(d===1?'максимуму':'минимуму')];
 if(ratio<.85)reasons.push('Объём отката ниже');
 if(response)reasons.push('Реакция закрытой свечи');
 return makeSetup(symbol,'pullback',t.direction,response?'confirmed':'watch',level,t.since,last,btc,c,reasons,undefined,ratio);
}
export function compression(symbol:string,c:MarketCandle[],btc:MarketCandle[]):Setup|null{
 if(c.length<42)return null;
 const last=c.at(-1)!;
 // Evaluate a range using exclusively the twelve bars preceding a candidate break, not the breakout bar.
 const box=(end:number)=>{
  const prior=c.slice(end-36,end-12),r=c.slice(end-12,end);if(prior.length!==24||r.length!==12)return null;
  const a=atr(prior,20),small=atr(r,10),high=Math.max(...r.map(x=>x.high)),low=Math.min(...r.map(x=>x.low)),width=high-low;
  if(a<=0||width<a*.12||width>a*3.1||small>a*.68)return null;
  const touch=(d:number)=>{let n=0,prev=-10;for(let i=0;i<r.length;i++){if(i-prev>=3&&(d===1?high-r[i].high:r[i].low-low)<=a*.28){n++;prev=i}}return n};
  const closest=(v:number,d:number)=>d===1?high-v:v-low;
  return {r,high,low,a,width,small,touch,closest};
 };
 // At most the last three closed bars can originate a break. Require the price to remain beyond
 // the level at close and not to have closed back inside the box. A wick cannot confirm a break.
 for(let i=c.length-3;i<c.length;i++){
  const b=box(i);if(!b)continue;
  for(const d of [1,-1]){
   const level=d===1?b.high:b.low,breakBar=c[i],prior=c[i-1];
   if(b.touch(d)<2||b.closest(prior.close,d)>b.a*.8||d*(breakBar.close-level)<b.a*.25||d*(breakBar.close-breakBar.open)<b.a*.25)continue;
   if(c.slice(i).some(x=>d*(x.close-level)<0)||d*(last.close-level)>b.a*2.5)continue;
   return makeSetup(symbol,'compression',d===1?'long':'short','confirmed',level,b.r[0].time,last,btc,c,['5м: узкий диапазон','Касания: '+b.touch(d),'Закрытие за границей'],d===1?b.low:b.high);
  }
 }
 const b=box(c.length);if(!b)return null;
 const d=b.high-last.close<=last.close-b.low?1:-1,level=d===1?b.high:b.low;
 if(b.touch(d)<2||b.closest(last.close,d)>b.a*.8)return null;
 return makeSetup(symbol,'compression',d===1?'long':'short','watch',level,b.r[0].time,last,btc,c,['5м: диапазон '+(b.width/b.a).toFixed(1)+' ATR','Касания: '+b.touch(d),'Волатильность '+(b.small/b.a*100).toFixed(0)+'% от фона'],d===1?b.low:b.high);
}
export function structureShift(symbol:string,c:MarketCandle[],btc:MarketCandle[]):Setup|null{
 if(c.length<38)return null;
 const last=c.at(-1)!;
 // Reconstruct the structure as it existed BEFORE the observed break; pivots formed later are not eligible.
 for(let i=c.length-1;i>=c.length-13;i--){
  const pre=c.slice(0,i),p=pivots(pre),h=p.filter(x=>x.kind==='high').slice(-2),l=p.filter(x=>x.kind==='low').slice(-2),a=atr(pre),b=c[i];
  if(h.length!==2||l.length!==2||a<=0||i-Math.max(h[1].i,l[1].i)>18)continue;
  const down=h[1].price<h[0].price-a*.2&&l[1].price<l[0].price-a*.2,up=h[1].price>h[0].price+a*.2&&l[1].price>l[0].price+a*.2;
  const d=down?1:up?-1:0;if(!d)continue;
  const swing=d===1?h[1]:l[1],level=swing.price,dist=(price:number)=>d*(price-level);
  if(i-swing.i>24||dist(pre.at(-1)!.close)>0||dist(b.close)<a*.35||d*(b.close-b.open)<a*.30)continue;
  // There is no retest on the break bar itself.
  const after=c.slice(i+1);if(after.some(x=>dist(x.close)<-a*.25)||dist(last.close)<-a*.06||dist(last.close)>a*2.2)continue;
  let retest=-1;for(let j=0;j<after.length;j++){
    const x=after[j],edge=d===1?x.low:x.high;
    if(dist(edge)>=-a*.65&&dist(edge)<=a*.45&&dist(x.close)>=a*.12&&d*(x.close-x.open)>=a*.15){retest=j;break}
  }
  const reasons=['5м: '+(d===1?'LL/LH → пробой LH':'HH/HL → пробой HL'),retest<0?'Ретест ещё не подтверждён':'Ретест закрытой свечой'];
  return makeSetup(symbol,'shift',d===1?'long':'short',retest<0?'watch':'confirmed',level,c[swing.i].time,last,btc,c,reasons);
 }
 return null;
}
export function detectSetups(symbol:string,h:MarketCandle[],c:MarketCandle[],btc:MarketCandle[]):Setup[]{
 const p=pullback(symbol,h,c,btc),q=compression(symbol,c,btc),s=structureShift(symbol,c,btc);return [p,q,s].filter((item):item is Setup=>item!==null);
}
export function rankSetups(a:Setup,b:Setup){return a.distance-b.distance||Number(b.state==='confirmed')-Number(a.state==='confirmed')||a.symbol.localeCompare(b.symbol)||a.id.localeCompare(b.id)}
export function closedHistory(raw:unknown,period:number,now:number):MarketCandle[]{
 if(!Array.isArray(raw))throw Error('Некорректная история');
 const by=new Map<number,MarketCandle>();
 for(const r of raw){
  if(!Array.isArray(r)||r.length<8)throw Error('Неполная свеча');
  const [ms,o,h,l,c,v,end,q]=r.map(Number);
  if(![ms,o,h,l,c,v,end,q].every(Number.isFinite)||ms% (period*1000)!==0||end!==ms+period*1000-1||l<=0||o<l||c<l||h<o||h<c||q<0)throw Error('Повреждённая свеча');
  const bar={time:ms/1000,open:o,high:h,low:l,close:c,volume:q};
  const old=by.get(bar.time);if(old&&JSON.stringify(old)!==JSON.stringify(bar))throw Error('Дубликаты свечей');
  by.set(bar.time,bar);
 }
 const rows=[...by.values()].sort((a,b)=>a.time-b.time);rows.pop();
 const complete=rows.filter(b=>(b.time+period)*1000<=now+2000);
 if(complete.length<32||complete.some((c,i)=>i>0&&c.time-complete[i-1].time!==period)||now-(complete.at(-1)!.time+period)*1000>period*1000+120000)throw Error('История неполная или устарела');
 return complete;
}
