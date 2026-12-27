import assert from 'node:assert/strict';import {test} from 'node:test';
import {significantLevels,nearestApproaches,exactPrice,pricePrecision,latestQuote,breached} from '../src/utils/approachLevels.ts';
const base=1800000000;
function fixture(side='support',tf='5m',scale=1){
 const p=tf==='5m'?300:3600,d=side==='support'?1:-1,level=1.23456789*scale;
 const prices=[2.5,2.1,1.8,1.4,1.1,.8,1.2,1.6,1.3,1.2,1.5,1.6,1.5,1.4,1.6,1.5,1.3,1.2,1.6,1.4,1.3,1.5,1.7,1.5,1.4,1.6,1.7,1.5,1.6,1.7,1.6,1.5,1.6,1.7,1.6,1.4,1.3,1.1,1.2,.7];
 let c=prices.map((x,i)=>{const a=level+d*x*scale*.004,w=scale*.001;return {time:base+i*p,open:a,close:a,high:a+w,low:a-w,volume:100}});
 for(const i of [9,20,31]){if(d===1)c[i]={...c[i],low:level,open:level+scale*.002,close:level+scale*.002,high:level+scale*.004};else c[i]={...c[i],high:level,open:level-scale*.002,close:level-scale*.002,low:level-scale*.004};}
 // Normalize decimal grid to exact exchange-like strings.
 c=c.map(x=>({...x,open:+x.open.toFixed(13),close:+x.close.toFixed(13),high:+x.high.toFixed(13),low:+x.low.toFixed(13)}));
 const now=(c.at(-1).time+p)*1000+3000;
 const fine=tf==='5m'?c:Array.from({length:80},(_,i)=>({...c.at(-1),time:Math.floor((now-300000)/300000)*300-(79-i)*300}));
 return {c,fine,now,level:+level.toFixed(13)};
}
for(const side of ['support','resistance']){
 test(side+' exact repeated wick, not averaged, stable across refresh',()=>{
  const {c,fine,now,level}=fixture(side);const result=significantLevels('A/USDT','5m',c,fine,now).filter(x=>x.side===side&&x.price===level);
  assert(result.length);assert.equal(result[0].touches,3);assert.equal(result[0].price,side==='support'?c[9].low:c[9].high);
  const q={price:level*(side==='support'?1.004:.996),at:now,source:'ticker',eventAt:now};
  const shown=nearestApproaches(result,{'A/USDT':q},now);assert.equal(shown.length,1);assert(Math.abs(shown[0].distance-.4)<1e-8);
  assert.equal(nearestApproaches(result,{'A/USDT':{...q,price:level*(side==='support'?.998:1.002)}},now).length,0);
  assert.equal(nearestApproaches(result,{'A/USDT':{...q,price:level*(side==='support'?1.05:.95)}},now).length,0);
  assert.equal(nearestApproaches(result,{'A/USDT':q},now+16000).length,0);
  assert.equal(result[0].id,significantLevels('A/USDT','5m',c,fine,now+1000).find(l=>l.price===level&&l.side===side)?.id);
 });
 test(side+' broken, untouched and not-confirmed history rejected',()=>{
  const {c,fine,now,level}=fixture(side),d=side==='support'?1:-1;
  const broken=c.map(x=>({...x}));let x=broken[35],p=level-d*.004;Object.assign(x,{open:p,close:p,high:p+.001,low:p-.001});
  assert.equal(significantLevels('A','5m',broken,broken,now).filter(l=>l.side===side&&l.price===level).length,0);
  assert.equal(significantLevels('A','5m',c.slice(0,31),c.slice(0,31),now).length,0);
  const single=c.map((x,i)=>[20,31].includes(i)?{...x,high:x.close+.001,low:x.close-.001}:x);
  assert.equal(significantLevels('A','5m',single,single,now).filter(l=>l.price===level&&l.side===side).length,0);
 });
}
test('source freshness, malformed or missing candles, lower timeframe break invalidate higher line',()=>{
 const {c,fine,now,level}=fixture('support','1h');assert(significantLevels('A','1h',c,fine,now).some(l=>l.price===level));
 assert.equal(significantLevels('A','1h',c.filter((_,i)=>i!==10),fine,now).length,0);assert.equal(significantLevels('A','1h',c,fine,now+3600000).length,0);
 const newest=fine.at(-1),after=[...fine.slice(1),{...newest,time:newest.time+300,open:level-.01,close:level-.01,high:level-.009,low:level-.011}];assert(!significantLevels('A','1h',c,after,now+300000).some(l=>l.price===level&&l.side==='support'));
});
test('small decimal format exact; use freshest valid quote only',()=>{
 assert.equal(exactPrice(.000000123456),'0.000000123456');assert.equal(pricePrecision([],[.000000123456]),12);assert.equal(exactPrice(1000.00005),'1000.00005');
 const now=base*1000,q={price:.013579,at:now,source:'ticker',eventAt:now+12000},s={price:.0135,at:now-10000,source:'snapshot'};
 assert.equal(latestQuote(q,s,now),q);assert.equal(latestQuote({...q,at:now-16000},s,now),s);assert.equal(latestQuote(q,s,now+65000),undefined);
});

test('small actual wick survives round-trip, not a rounded label; closest per side only',()=>{
 const {c,fine,now,level}=fixture('support','5m',.001);
 const candidates=significantLevels('PEPE','5m',c,fine,now).filter(l=>l.side==='support'&&l.price===level);assert(candidates.length);
 const s=candidates[0],q={price:level*1.005,at:now,source:'snapshot'};
 const rows=nearestApproaches([s,{...s,id:'more-distant',price:s.price*.998},{...s,id:'nearer',price:s.price*1.002}],{PEPE:q},now);
 assert.equal(rows.length,1);assert.equal(rows[0].id,'nearer');assert.equal(Number(exactPrice(s.price)),s.price);assert(exactPrice(s.price).startsWith('0.001234567'));
});

test('real detector touch coordinates are preserved without changing the level or count',()=>{
 const {c,fine,now,level}=fixture('support','5m');const s=significantLevels('A','5m',c,fine,now).find(l=>l.price===level&&l.side==='support');assert(s);
 assert.deepEqual(s.touchPoints,[9,20,31].map(i=>({time:c[i].time,price:c[i].low})));
 assert.equal(s.touches,s.touchPoints.length);assert.equal(s.origin,s.touchPoints[0].time);assert.equal(s.lastTouch,s.touchPoints.at(-1).time);
});
