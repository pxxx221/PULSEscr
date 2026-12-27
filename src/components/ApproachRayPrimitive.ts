import type {IChartApi,ISeriesApi,ISeriesPrimitive,IPrimitivePaneView,IPrimitivePaneRenderer,ISeriesPrimitiveAxisView,UTCTimestamp,SeriesAttachedParameter} from 'lightweight-charts';
import type {Timeframe} from '../types';
import {exactPrice,type LevelApproach} from '../utils/approachLevels';
import {locateTouch,raySpan,type ChartAnchor} from '../utils/approachRay';
const GOLD='#e6b96e', DARK='#16191f';
type Dot={x:number;y:number;origin:boolean;contained:boolean};
type Geometry={start:number;end:number;y:number;note:string;dots:Dot[]};
class RayRenderer implements IPrimitivePaneRenderer {
 constructor(private g:Geometry|null){}
 draw(target:any){
  const g=this.g;if(!g)return;
  target.useMediaCoordinateSpace(({context:ctx,mediaSize}:any)=>{
   if(g.y<0||g.y>mediaSize.height||g.start>=mediaSize.width)return;
   ctx.save();ctx.strokeStyle=GOLD;ctx.lineWidth=1;ctx.setLineDash([6,4]);
   ctx.beginPath();ctx.moveTo(g.start,Math.floor(g.y)+.5);ctx.lineTo(mediaSize.width,Math.floor(g.y)+.5);ctx.stroke();ctx.setLineDash([]);
   for(const d of g.dots){
    if(d.x<0||d.x>=mediaSize.width||d.y<0||d.y>=mediaSize.height)continue;
    ctx.beginPath();ctx.arc(d.x,d.y,d.origin?4:2.6,0,Math.PI*2);ctx.strokeStyle=GOLD;ctx.lineWidth=d.origin?1.8:1;ctx.fillStyle=d.origin||d.contained?DARK:GOLD;ctx.fill();ctx.stroke();
   }
   if(g.note){
    ctx.font='10px ui-monospace, monospace';ctx.textBaseline='middle';ctx.textAlign='left';
    const x=Math.max(3,Math.min(g.start+4,mediaSize.width-30)),y=g.y<18?g.y+10:g.y-10;
    const label=g.note,w=Math.min(mediaSize.width-x,Math.ceil(ctx.measureText(label).width+8));
    if(w>12){ctx.fillStyle='rgba(16,21,28,.94)';ctx.fillRect(x,y-7,w,14);ctx.fillStyle=GOLD;ctx.save();ctx.beginPath();ctx.rect(x,y-7,w,14);ctx.clip();ctx.fillText(label,x+4,y);ctx.restore()}
   }
   ctx.restore();
  });
 }
}
class RayPane implements IPrimitivePaneView {
 constructor(private source:ApproachRayPrimitive){}
 zOrder(){return 'top' as const}
 renderer(){return new RayRenderer(this.source.geometry)}
}
class RayAxis implements ISeriesPrimitiveAxisView{
 constructor(private source:ApproachRayPrimitive){}
 coordinate(){return this.source.geometry?.y??-100000}
 text(){return exactPrice(this.source.level.price)}
 textColor(){return DARK}
 backColor(){return GOLD}
 visible(){return this.source.geometry!==null}
 tickVisible(){return true}
}
// Independent, read-only chart primitive. Never writes user rays, hits, storage or market data.
export class ApproachRayPrimitive implements ISeriesPrimitive{
 geometry:Geometry|null=null;
 private chart:IChartApi|null=null;private series:ISeriesApi<'Candlestick'>|null=null;private pane=new RayPane(this);private axis=new RayAxis(this);private redraw:(()=>void)|null=null;
 private origin:ChartAnchor|null=null;private touches:{anchor:ChartAnchor;price:number;origin:boolean}[]=[];
 constructor(readonly level:LevelApproach,private tf:Timeframe){}
 attached(p:SeriesAttachedParameter){this.chart=p.chart as IChartApi;this.series=p.series as ISeriesApi<'Candlestick'>;this.redraw=p.requestUpdate;this.updateAllViews();p.requestUpdate()}
 detached(){this.geometry=null;this.chart=null;this.series=null;this.redraw=null}
 paneViews(){return [this.pane]}
 priceAxisViews(){return [this.axis]}
 updateAllViews(){
  this.geometry=null;const chart=this.chart,series=this.series;if(!chart||!series)return;
  const bars=series.data().flatMap(c=>typeof c.time==='number'&&'low' in c&&'high' in c?[{time:c.time,low:c.low,high:c.high}]:[]);
  if(!bars.length)return;
  this.origin=locateTouch({time:this.level.origin,price:this.level.price},this.level.tf,this.tf,this.level.side,bars);
  this.touches=this.level.touchPoints.map((p,i)=>({anchor:locateTouch(p,this.level.tf,this.tf,this.level.side,bars),price:p.price,origin:i===0}));
  const scale=chart.timeScale(),o=this.origin;if(!o||o.barTime===null)return;
  const x=scale.timeToCoordinate(o.barTime as UTCTimestamp),y=series.priceToCoordinate(this.level.price);
  const span=raySpan(x,scale.width());const height=chart.paneSize().height;
  if(!span||y===null||!Number.isFinite(y)||y<0||y>height)return;
  let note=o.kind==='before'?'← Начало до истории':o.kind==='unresolved'?'Источник не найден на этом ТФ':span.clipped?'← Начало слева':'';
  if(!note&&o.kind==='contained')note='Источник '+this.level.tf;
  const dots:Dot[]=[];const seen=new Set<string>();
  for(const p of this.touches){
   if(p.anchor.kind!=='exact'&&p.anchor.kind!=='contained'||p.anchor.barTime===null)continue;
   const px=scale.timeToCoordinate(p.anchor.barTime as UTCTimestamp),py=series.priceToCoordinate(p.price);
   if(px===null||py===null||px<span.start-.5||px>=span.end||py<0||py>height)continue;
   const k=p.anchor.barTime+'|'+exactPrice(p.price);if(seen.has(k))continue;seen.add(k);
   dots.push({x:px,y:py,origin:p.origin,contained:p.anchor.kind==='contained'});
  }
  this.geometry={...span,y,note,dots};
 }
}