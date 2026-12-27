// Public market observations only. Units: quote USDT; distances are basis points.
export type Ray = {id:string;price:number;type?:'HIGH'|'LOW'};
export type Status='empty'|'waiting'|'warmup'|'far'|'watch'|'absorbing'|'weakening'|'crossing'|'broken'|'reclaimed'|'stale';
export interface Reading {status:Status;price?:number;side?:'bid'|'ask';delta?:number;cvd?:number;book?:'less'|'more'|'flat';reasons:string[]}
type Sec={t:number;buy:number;sell:number;n:number;op:number;cl:number;lo:number;hi:number};
type Book={t:number;p:number;q:number};
const med=(v:number[])=>{const s=v.slice().sort((a,b)=>a-b);return s.length?s[Math.floor(s.length/2)]:0};
const vol=(x:Sec)=>x.buy+x.sell;
const STALE=6000, W=8;
export class LevelFlow {
 private bars:Sec[]=[]; private books:Book[]=[]; private lastId=-1; private lastBookId=-1;
 private last=0; private since=0; private cumulative=0; private key=''; private dir=0; private sinceRay=0;
 private crossed=0; private survived=false; private reclaim=0; private candidate=''; private repeatSec=-1; private repeats=0;
 private fixedBand=0;
 // Some PCs run seconds behind the exchange. Only a consistent, advancing LIVE
 // sequence may correct a future clock (up to 60s); never shift old prints forward.
 private clockOffset=0;private probes:{now:number;offset:number;id:number;e:number}[]=[];
 private offsetFromLive(e:number|undefined,t:number,id:number,now:number){
  if(this.clockOffset||this.last||e==null||!Number.isSafeInteger(e))return;
  const offset=e-now;
  if(offset<=1500||offset>60000||e-t<0||e-t>1500){this.probes=[];return}
  const previous=this.probes.at(-1),first=this.probes[0];
  if(previous&&(id<=previous.id||now<previous.now))return;
  if(first&&(Math.abs(offset-first.offset)>750||now-first.now>4000||e<previous!.e))this.probes=[];
  this.probes.push({now,offset,id,e});
  if(this.probes.length>=3&&now-this.probes[0].now>=500){
   this.clockOffset=med(this.probes.map(p=>p.offset));this.probes=[];
  }else if(this.probes.length>48)this.probes.splice(1,1);
 }
 reset(){this.clockOffset=0;this.probes=[];this.clearTape()}
 private clearTape(){this.bars=[];this.cumulative=0;this.last=0;this.lastId=-1;this.since=0;this.clearRay()}
 private clearRay(){this.key='';this.dir=0;this.sinceRay=0;this.crossed=0;this.survived=false;this.reclaim=0;this.candidate='';this.repeatSec=-1;this.repeats=0;this.fixedBand=0;this.bookLost()}
 bookLost(){this.books=[];this.lastBookId=-1}
 trade(m:{a:number;p:string|number;q:string|number;m:boolean;T:number;E?:number},now:number){
  const p=+m.p,q=+m.q,id=m.a;
  if(![p,q].every(Number.isFinite)||p<=0||q<=0||!Number.isSafeInteger(m.T)||!Number.isSafeInteger(id)||id<0||typeof m.m!=='boolean')return;
  this.offsetFromLive(m.E,m.T,id,now);const t=m.T-this.clockOffset;
  if(![p,q,t,id].every(Number.isFinite)||p<=0||q<=0||!Number.isFinite(p*q)||!Number.isSafeInteger(t)||!Number.isSafeInteger(id)||id<0||typeof m.m!=='boolean'||now-t>STALE||t-now>1500||t<this.last||id<=this.lastId)return;
  if(this.crossed && t-this.last>2200){this.crossed=0;this.survived=false}
  if(this.last && (t-this.last>STALE || id!==this.lastId+1))this.clearTape();
  if(!this.since)this.since=t;
  this.last=t;this.lastId=id;const quote=p*q,sec=Math.floor(t/1000);let b=this.bars.at(-1);
  if(!b||b.t!==sec){b={t:sec,buy:0,sell:0,n:0,op:p,cl:p,hi:p,lo:p};this.bars.push(b);this.bars=this.bars.filter(x=>x.t>=sec-65)}
  b[m.m?'sell':'buy']+=quote;b.n++;b.cl=p;b.hi=Math.max(b.hi,p);b.lo=Math.min(b.lo,p);this.cumulative+=(m.m?-1:1)*quote;
  // A return inside the boundary between UI samples invalidates continuity too.
  if(this.crossed&&this.fixedBand>0&&this.anchorPrice>0&&this.dir*(p/this.anchorPrice-1)*10000>=-this.fixedBand){this.crossed=0;this.survived=true}
 }
 private anchorPrice=0;
 depth(m:{u:number;E:number;b:[string,string][];a:[string,string][]},now:number){
  m={...m,E:m.E-this.clockOffset};
  if(!this.key||!this.dir||!Number.isSafeInteger(m.u)||m.u<=this.lastBookId||!Number.isFinite(m.E)||now-m.E>2200||m.E-now>1500)return;
  this.lastBookId=m.u;const rows=(this.dir===1?m.b:m.a)?.map(([p,q])=>[+p,+q]).filter(([p,q])=>p>0&&q>=0&&Number.isFinite(p*q));
  if(!rows||rows.length<2){this.books=[];return}const px=this.anchorPrice, ps=rows.map(x=>x[0]), near=rows.reduce((b,r)=>Math.abs(r[0]-px)<Math.abs(b[0]-px)?r:b);
  // Only compare a directly observed price. Disappearing outside the top-20 is NOT depletion.
  const tick=Math.min(...ps.slice(1).map((v,i)=>Math.abs(v-ps[i])).filter(x=>x>0));
  if(!Number.isFinite(tick)||px<Math.min(...ps)-tick*.501||px>Math.max(...ps)+tick*.501||Math.abs(near[0]-px)>Math.min(tick*.501,px*.0005)){this.books=[];return}
  const prev=this.books.at(-1);if(prev&&(prev.p!==near[0]||m.E-prev.t>2200))this.books=[];
  this.books.push({t:m.E,p:near[0],q:near[1]});this.books=this.books.filter(x=>m.E-x.t<=20000).slice(-180)
 }
 read(levels:Ray[],selected:string|null,now=Date.now()):Reading{
  const bare=(status:Status):Reading=>({status,reasons:[]});const usable=levels.filter(l=>l&&typeof l.id==='string'&&l.price>0&&Number.isFinite(l.price));
  if(!usable.length){this.clearRay();return bare('empty')}
  if(!this.last)return bare('waiting');if(now-this.last>STALE)return bare('stale');
  const end=this.bars.at(-1)!, cur=end.cl, closest=usable.reduce((b,v)=>Math.abs(v.price-cur)<Math.abs(b.price-cur)?v:b);
  const old=usable.find(l=>l.id+'@'+l.price===this.key);
  const level=usable.find(l=>l.id===selected)||(old&&Math.abs(cur-old.price)<=Math.abs(cur-closest.price)*1.2?old:closest);
  const key=level.id+'@'+level.price, scale=10000/level.price;
  const noise=med(this.bars.slice(-32,-W).map(b=>(b.hi-b.lo)*scale)), band=Math.max(2,Math.min(15,noise*1.5));
  if(this.key!==key){this.clearRay();this.key=key;this.anchorPrice=level.price;this.sinceRay=this.last;
   const first=(cur-level.price)*scale;
   this.dir=Math.abs(first)>band?Math.sign(first):(level.type==='LOW'?1:-1)}
  const dir=this.dir,dist=(cur-level.price)*scale*dir, out:Reading={status:'watch',price:level.price,side:dir===1?'bid':'ask',reasons:[]};
  const sec=end.t; const window=(i:number)=>this.bars.filter(b=>b.t>sec-W*(i+1)&&b.t<=sec-W*i);
  if(this.last-this.since<16000||this.last-this.sinceRay<8000){out.status='warmup';return out}
  const recent=window(0), prior=window(1),older=window(2);
  if(recent.length<4||prior.length<4||recent.reduce((s,b)=>s+b.n,0)<8){out.status='warmup';return out}
  const delta=(a:Sec[])=>a.reduce((s,b)=>s+b.buy-b.sell,0);out.delta=delta(recent);out.cvd=this.cumulative;
  const baseline=this.bars.filter(b=>b.t<=sec-W), total=recent.reduce((s,b)=>s+vol(b),0);
  const pressure=-dir*out.delta/Math.max(1,total)>=.38 && total>=Math.max(1,med(baseline.map(vol))*W*.8);
  const travel=(a:Sec[])=>-dir*(a.at(-1)!.cl-a[0].op)*scale;
  const pressureVol=(a:Sec[])=>a.reduce((s,b)=>s+(dir===1?b.sell:b.buy),0);
  const impact=(a:Sec[])=>Math.max(0,travel(a))/Math.max(1,pressureVol(a));
  const distBar=(b:Sec,away:boolean)=>dir*((dir===1?away?b.hi:b.lo:away?b.lo:b.hi)-level.price)*scale;
  const bounce=(a:Sec[])=>Math.max(...a.map(b=>distBar(b,true)));
  const touched=(a:Sec[])=>a.length>0&&Math.min(...a.map(b=>distBar(b,false)))<=band*1.25&&Math.max(...a.map(b=>distBar(b,true)))>=-band;
  const fresh=this.books.at(-1);if(fresh&&now-fresh.t<2200){
    const ref=this.books.filter(b=>fresh.t-b.t>=4000&&fresh.t-b.t<=11000);
    const current=this.books.filter(b=>fresh.t-b.t<1600);
    if(ref.length>=3&&current.length>=2){const q=med(ref.map(x=>x.q)),r=med(current.map(x=>x.q));if(q>0)out.book=r/q<.6?'less':r/q>1.3?'more':'flat'}
  }
  if(dist<-(this.crossed?this.fixedBand:band)){
   if(!this.crossed){this.crossed=this.last;this.fixedBand=band}
   if(this.last-this.crossed>=4500&&this.bars.filter(b=>b.t>=Math.floor(this.crossed/1000)).length>=4){out.status='broken';out.reasons=['Сделки остаются за уровнем ≥4,5 с'];}
   else{out.status='crossing';out.reasons=['Цена за границей, подтверждения пока нет']}
   this.candidate='';this.repeats=0;return out
  }else if(this.crossed){this.crossed=0;this.survived=true}
  if(this.survived&&dist>=0){this.reclaim=this.last;this.survived=false}
  if(this.reclaim && this.last-this.reclaim<5500){out.status='reclaimed';out.reasons=['Цена вернулась на исходную сторону'];return out}
  if(dist>Math.max(20,band*4)){
   this.candidate='';this.repeats=0;out.status='far';return out
  }
  const inZone=touched(recent), movement=travel(recent), weaker=touched(prior)&&touched(recent)&&bounce(prior)>band&&bounce(recent)<bounce(prior)*.65;
  const faster=movement>band*.55&&pressureVol(prior)>0&&impact(recent)>1.5*impact(prior);
  const persistent=(older.length>=4&&touched(older)&&touched(prior)&&bounce(older)>bounce(prior)&&weaker);
  let desired:Status='watch';
  if(inZone&&pressure){if(weaker)out.reasons.push('Отскок слабее');if(faster)out.reasons.push('Цена легче сдвигается потоком сделок');if(out.book==='less')out.reasons.push('Видимый объём на цене уменьшился');
   if(out.reasons.length>=2||persistent)desired='weakening';
   else if(Math.abs(movement)<=band&&Math.abs(dist)<=band*1.6){desired='absorbing';out.reasons=['Преобладают '+(dir===1?'продажи':'покупки')+', цена почти на месте']}}
  if(desired!==this.candidate){this.candidate=desired;this.repeats=1;this.repeatSec=sec}
  else if(sec!==this.repeatSec){this.repeats++;this.repeatSec=sec}
  out.status=this.repeats>=2?desired:'watch';if(out.status==='watch')out.reasons=[];return out
 }
}