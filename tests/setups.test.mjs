import assert from 'node:assert/strict';import {test} from 'node:test';
import {pivots,trend,pullback,detectSetups,btcRelative} from '../src/utils/setups.ts';
const base=1800000000;
const bar=(t,p,v=100,w=.18)=>({time:t,open:p,high:p+w,low:p-w,close:p,volume:v});
export function fixture(dir=1){
 const h=Array.from({length:44},(_,i)=>bar(base+i*3600,100));
 const values=[96,99,102,105,107,105,103,101,100,102,104,108,111,109,107,105,104,105,106,108,109,110,110.2,110.4,110.5,110.6,110.7,110.8,110.9,111,111.1,111.2];
 values.forEach((v,i)=>h[12+i]=bar(base+(12+i)*3600,v,100,.12));
 const end=h.at(-1).time+3300, c=Array.from({length:70},(_,i)=>bar(end-(69-i)*300,105+Math.sin(i*.8)*.16,100,.18));
 [106,106.8,107.8,108.2,108.5,108.2,107.7,107.3,107.15].forEach((v,i)=>c[60+i]=bar(end-(69-60-i)*300,v,i>=5?60:180,.18));
 c[69]={...bar(end,107.4,45,.28),open:107.08,low:107.04,high:107.7};
 if(dir===-1){const flip=x=>({...x,open:220-x.open,high:220-x.low,low:220-x.high,close:220-x.close});return {h:h.map(flip),c:c.map(flip),btc:c.map(x=>bar(x.time,200))}}
 return {h,c,btc:c.map(x=>bar(x.time,200))};
}
for(const dir of [1,-1]){
 test('closed trend pullback mirror '+dir,()=>{const {h,c,btc}=fixture(dir);const t=trend(h);assert.equal(t?.direction,dir===1?'long':'short');const out=pullback('ALPHA/USDT',h,c,btc);assert(out,JSON.stringify(t));assert.equal(out.direction,t.direction);assert.equal(out.state,'confirmed');assert.equal(out.id,pullback('ALPHA/USDT',h,c,btc)?.id);assert(out.reasons.length>=3);assert.equal(detectSetups('ALPHA/USDT',h,c,btc).length,1)});
 test('early watch, no future reaction and invalid close '+dir,()=>{const {h,c,btc}=fixture(dir);const early=pullback('A',h,c.slice(0,-1),btc);assert.equal(early?.state,'watch');const last=c.at(-1);const invalid=dir===1?last.close-2:last.close+2;assert.equal(pullback('A',h,[...c.slice(0,-1),bar(last.time,invalid)],btc),null)});
}
test('two right closed bars required, equal spikes not considered',()=>{const c=[1,2,5,4,3].map((p,i)=>bar(base+i*300,p,1,.1));assert.equal(pivots(c.slice(0,-1)).length,0);assert.equal(pivots(c)[0].i,2);c[1].high=c[2].high;assert.equal(pivots(c).filter(p=>p.kind==='high').length,0)});
test('flat trend and first touch not patterns; unmatched BTC is unknown',()=>{const {h,c,btc}=fixture();assert.equal(trend(h.map(x=>bar(x.time,100))),null);assert.equal(pullback('A',h,c.map(x=>bar(x.time,107.15)),btc),null);assert.equal(btcRelative(c,btc.slice(0,-1)),null);assert.equal(btcRelative(c,btc),100*(c.at(-1).close/c.at(-13).close-1))});

import {compression} from '../src/utils/setups.ts';
export function squeezeFixture(dir=1){
 const c=Array.from({length:60},(_,i)=>bar(base+i*300,100+(i%2?.6:-.6),100,.6));
 for(let i=0;i<12;i++){
  const p=i%3===0?100.50:i%3===1?100.02:100.48;c.push({...bar(base+(60+i)*300,p,30,.07),open:p});
 }
 if(dir===-1)return c.map(x=>({...x,open:220-x.open,high:220-x.low,low:220-x.high,close:220-x.close}));return c;
}
for(const dir of [1,-1]){
 test('compressed near boundary, no wick-only confirmation, genuine closed breakout '+dir,()=>{
  const c=squeezeFixture(dir),w=compression('A',c,[]);assert.equal(w?.state,'watch');assert.equal(w?.direction,dir===1?'long':'short');const t=c.at(-1).time+300,l=w.level;
  const wick={time:t,open:l-dir*.12,close:l-dir*.08,high:l+(dir===1?1:.1),low:l-(dir===1?.1:1),volume:60};
  assert.notEqual(compression('A',[...c,wick],[])?.state,'confirmed');
  const breakBar={...bar(t,l+dir*.85,80,.12),open:l-dir*.12};breakBar.high=Math.max(breakBar.high,breakBar.open);breakBar.low=Math.min(breakBar.low,breakBar.open);
  const a=compression('A',[...c,breakBar],[]);assert.equal(a?.state,'confirmed');assert.equal(a?.level,w.level);assert.equal(a?.id,w.id);
  assert.notEqual(compression('A',[...c,breakBar,bar(t+300,l-dir*.2)],[])?.state,'confirmed')
 });
}
test('no historical hindsight or fake compression on flat/volatile markets',()=>{const c=squeezeFixture();assert.equal(compression('A',c.map(x=>bar(x.time,100,1,.01)),[]),null);assert.equal(compression('A',c.map((x,i)=>bar(x.time,100+(i%2?1:-1),1,1)),[]),null)});

import {structureShift,closedHistory} from '../src/utils/setups.ts';
export function shiftFixture(dir=1){
 const c=Array.from({length:44},(_,i)=>bar(base+i*300,111+Math.sin(i*.26)*.2,100,.18));
 [111,114,117,115,113,110,107,104,107,109,112,110,106,103,100,103,106,109,113.8].forEach((p,i)=>c[25+i]=bar(base+(25+i)*300,p,100,.18));
 c[43]={...c[43],open:109,low:108.8,high:114.0};
 if(dir===-1)return c.map(x=>({...x,open:220-x.open,high:220-x.low,low:220-x.high,close:220-x.close}));return c;
}
for(const dir of [1,-1]){
 test('last opposing swing broken, then actual closed retest '+dir,()=>{
  const c=shiftFixture(dir),w=structureShift('A',c,[]);
  assert.equal(structureShift('A',c.slice(0,-1),[]),null);
  assert.equal(w?.state,'watch');assert.equal(w?.direction,dir===1?'long':'short');
  const t=c.at(-1).time+300,l=w.level,far=bar(t,l+dir*.8,1,.05);assert.equal(structureShift('A',[...c,far],[])?.state,'watch');
  const x={...bar(t,l+dir*.75,60,.08),open:l+dir*.05};x.high=Math.max(x.high,l+dir*.05,l-dir*.08);x.low=Math.min(x.low,l+dir*.05,l-dir*.08);
  const a=structureShift('A',[...c,x],[]);assert.equal(a?.state,'confirmed');assert.equal(a?.id,w.id);
  assert.equal(structureShift('A',[...c,bar(t,l-dir*1.5)],[]),null)
 });
}
test('closed history rejects stale, duplicates and gaps; removes the newest partial bar',()=>{
 const period=300,now=base*1000+90*period*1000+2000,a=Array.from({length:91},(_,i)=>{const t=base*1000+i*period*1000;return [t,100,103,99,102,1,t+period*1000-1,102,10]});
 assert.equal(closedHistory(a,period,now).length,90);
 assert.throws(()=>closedHistory(a.filter((_,i)=>i!==12),period,now));assert.throws(()=>closedHistory(a,period,now+3600000));assert.throws(()=>closedHistory([...a,[...a[10].slice(0,4),101,...a[10].slice(5)]],period,now));
})
