import assert from 'node:assert/strict';import {test} from 'node:test';import {LevelFlow} from '../src/utils/levelFlow.ts';
const base=1700000000000;
function rig(dir=1){let id=200,bi=8,t=base,s;const eng=new LevelFlow(),levels=[{id:'one',price:100,type:dir===1?'LOW':'HIGH'}],states=[];
 const add=(basis,qty=5,m=dir===1,bq,bookValid=true)=>{t+=500;const p=100+dir*basis/100,trade={a:++id,p,q:qty,m,T:t};eng.trade(trade,t);
  if(bq!=null){const r=[['100',String(bq)],['99.99','10']],a=[['100',String(bq)],['100.01','10']];eng.depth({E:t,u:++bi,b:bookValid?r:[['99.80','20'],['99.79','20']],a:bookValid?a:[['100.2','20'],['100.21','20']]},t)}
  s=eng.read(levels,null,t);states.push(s.status);return s};
 return {eng,levels,add,states,get t(){return t},get s(){return s},get id(){return id}}}
for(const dir of [1,-1]){
 test('absorption, CVD/quote delta and stale '+dir,()=>{const r=rig(dir);for(let i=0;i<55;i++)r.add(0,5);assert.equal(r.s.status,'absorbing');assert.equal(r.s.side,dir===1?'bid':'ask');assert.ok(Math.abs(r.s.delta)>=7500);assert.equal(r.s.cvd,-dir*55*500);
 const m={a:r.id,q:5,m:true,T:r.t,p:100};r.eng.trade(m,r.t);assert.equal(r.eng.read(r.levels,null,r.t).cvd,r.s.cvd);assert.equal(r.eng.read(r.levels,null,r.t+6001).status,'stale');assert.equal(r.eng.read(r.levels,null,r.t+6001).delta,undefined)});
 test('weakening with shrinking bounce and observed size '+dir,()=>{const r=rig(dir);for(let i=0;i<50;i++)r.add(i%16===3?12:0,5,dir===1,150);for(let i=0;i<20;i++)r.add(i<2?2:0,5,dir===1,25);
 assert.ok(r.states.includes('weakening'),JSON.stringify(r.states));assert.ok(['less','flat'].includes(r.s.book)); r.add(0,5,dir===1,25,false);assert.equal(r.s.book,undefined)});
 test('short excursion vs sustained break and recovery '+dir,()=>{const r=rig(dir);for(let i=0;i<49;i++)r.add(0);assert.equal(r.add(-8).status,'crossing');r.add(-8);assert.equal(r.add(2).status,'reclaimed');for(let i=0;i<15;i++)r.add(-8);assert.equal(r.s.status,'broken');assert.equal(r.add(2).status,'reclaimed')});
}
test('reset on a trade gap and isolation after ray edit / delete',()=>{const r=rig();for(let i=0;i<50;i++)r.add(1);assert.equal(r.eng.read([{id:'one',type:'HIGH',price:101}],null,r.t).status,'warmup');assert.equal(r.eng.read([],null,r.t).status,'empty');r.eng.trade({a:r.id+3,T:r.t+100,p:101,q:7,m:false},r.t+100);assert.equal(r.eng.read(r.levels,null,r.t+100).status,'warmup');r.eng.reset();assert.equal(r.eng.read(r.levels,null,r.t+100).status,'waiting')});
test('thin tape, balanced trades and distant ray do not signal',()=>{const r=rig();for(let i=0;i<64;i++)r.add(0,2,i%2===0);assert.equal(r.s.status,'watch');for(let i=0;i<12;i++)r.add(100);assert.equal(r.s.status,'far');assert.equal(r.s.book,undefined);r.eng.trade({a:10000,T:r.t,p:100,q:50,m:'no'},r.t);assert.equal(r.eng.read(r.levels,null,r.t).cvd,r.s.cvd)});
test('BD snapshot cannot create a warning without actual trade imbalance',()=>{const r=rig();for(let i=0;i<65;i++)r.add(0,5,i%2===0,i<53?100:10);assert.notEqual(r.s.status,'weakening')});
test('isolated prints separated by a long pause cannot confirm a break',()=>{const r=rig();for(let i=0;i<50;i++)r.add(0);assert.equal(r.add(-8).status,'crossing');r.eng.trade({a:r.id+1,p:99.92,q:5,T:r.t+4700,m:true},r.t+4700);assert.notEqual(r.eng.read(r.levels,null,r.t+4700).status,'broken')});

test('behind-exchange clock: advancing samples qualify; old/replayed/future outliers cannot calibrate or sustain live data',()=>{
 const eng=new LevelFlow(),levels=[{id:'one',price:100,type:'LOW'}];let id=2,t=base;
 const feed=(time,seq,off=12000,delay=70)=>eng.trade({a:seq,p:100,q:1,m:false,T:time+off-delay,E:time+off},time);
 feed(t,id);feed(t,++id);assert.equal(eng.read(levels,null,t).status,'waiting');
 t+=500;feed(t,++id,54000);assert.equal(eng.read(levels,null,t).status,'waiting');
 for(let i=0;i<42;i++){t+=500;feed(t,++id);eng.read(levels,null,t)}
 assert(Number.isFinite(eng.read(levels,null,t).delta));assert.equal(eng.read(levels,null,t+7000).status,'stale');
 eng.reset();for(let i=0;i<8;i++){t+=500;feed(t,++id,-12000)}assert.equal(eng.read(levels,null,t).status,'waiting');
 for(let i=0;i<8;i++){t+=500;feed(t,++id,15000,9000)}assert.equal(eng.read(levels,null,t).status,'waiting');
});
