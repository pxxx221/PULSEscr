import type {MarketCandle} from '../services/marketData';
import type {Timeframe} from '../types';
import type {LevelSide,LevelTimeframe,LevelTouch} from './approachLevels';
export function sourceTime(seconds:number){return new Date(seconds*1000).toLocaleString('ru-RU',{timeZone:'UTC',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})+' UTC'}
export const periods:Record<Timeframe,number>={'1m':60,'5m':300,'15m':900,'1h':3600,'4h':14400,'1d':86400};
type Bar=Pick<MarketCandle,'time'|'low'|'high'>;
export type ChartAnchor={kind:'exact'|'contained'|'before'|'after'|'unresolved';barTime:number|null};
const samePrice=(a:number,b:number)=>Math.abs(a-b)<=Number.EPSILON*Math.max(Math.abs(a),Math.abs(b))*8;
// Map ONLY to actually loaded candle times. The source time is a candle opening,
// not the instant the trade hit its wick. On a finer interval find a true matching wick
// within the full covered source candle; never just draw a dot at the hour opening.
export function locateTouch(point:LevelTouch,source:LevelTimeframe,target:Timeframe,side:LevelSide,bars:readonly Bar[]):ChartAnchor {
 if(!bars.length||!Number.isFinite(point.time)||!Number.isFinite(point.price)||point.price<=0)return {kind:'after',barTime:null};
 const s=periods[source],t=periods[target],end=point.time+s,first=bars[0].time,last=bars.at(-1)!.time;
 if(end<=first)return {kind:'before',barTime:first};
 if(point.time>=last+t)return {kind:'after',barTime:null};
 const wick=(b:Bar)=>side==='support'?b.low:b.high;
 if(t>=s){
  const open=Math.floor(point.time/t)*t;
  const b=bars.find(x=>x.time===open);
  if(b&&(t===s?samePrice(wick(b),point.price):b.low<=point.price&&b.high>=point.price))return {kind:t===s?'exact':'contained',barTime:b.time};
 }else{
  const members=bars.filter(x=>x.time>=point.time&&x.time<end);
  const complete=members.length===s/t&&members.every((v,i)=>v.time===point.time+i*t);
  if(complete){
   const b=members.find(x=>samePrice(wick(x),point.price));
   if(b)return {kind:'exact',barTime:b.time};
  }
 }
 // The origin is known historically, but this interval's exact matching bar is not.
 // Only continue from a bar AFTER the source interval, without an origin marker.
 const next=bars.find(x=>x.time>=end);
 return {kind:'unresolved',barTime:next?.time??null};
}
export function raySpan(originX:number|null,width:number){
 if(originX===null||!Number.isFinite(originX)||!Number.isFinite(width)||width<=0||originX>=width)return null;
 return {start:Math.max(0,originX),end:width,clipped:originX<0};
}