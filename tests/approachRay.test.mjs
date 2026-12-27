import assert from 'node:assert/strict';import {test} from 'node:test';
import {locateTouch,raySpan} from '../src/utils/approachRay.ts';
const t=1800000000;
const bars=(n=12,step=300,start=t)=>Array.from({length:n},(_,i)=>({time:start+i*step,low:1589,high:1595}));
test('same TF anchor is exactly the source wick, no earlier extension',()=>{
 const c=bars();c[4].low=1588.25;assert.deepEqual(locateTouch({time:t+1200,price:1588.25},'5m','5m','support',c),{kind:'exact',barTime:t+1200});
 assert.deepEqual(raySpan(184,600),{start:184,end:600,clipped:false});assert.equal(raySpan(600,600),null);assert.equal(raySpan(null,600),null);
});
for(const [target,step,i] of [['5m',300,7],['15m',900,2]])test('hourly source maps to real matching wick on '+target,()=>{
 const c=bars(3600/step,step);c[i].low=1588.25;
 assert.deepEqual(locateTouch({time:t,price:1588.25},'1h',target,'support',c),{kind:'exact',barTime:t+i*step});
 c[i].low=1588.24;assert.deepEqual(locateTouch({time:t,price:1588.25},'1h',target,'support',[...c,{time:t+3600,low:1590,high:1595}]),{kind:'unresolved',barTime:t+3600});
});
test('small decimal resistance, exact wick on finer chart; coarse bar contains actual source',()=>{
 const c=bars();for(const b of c){b.low=.0012;b.high=.00123}c[9].high=.00123456789;
 assert.deepEqual(locateTouch({time:t,price:.00123456789},'1h','5m','resistance',c),{kind:'exact',barTime:t+2700});
 assert.deepEqual(locateTouch({time:t+2700,price:.00123456789},'5m','1h','resistance',[{time:t,low:.0012,high:.00125}]),{kind:'contained',barTime:t});
});
test('history not loaded, gap, partial interval and future anchor never become fake points',()=>{
 const c=bars(12,300,t+7200);assert.deepEqual(locateTouch({time:t,price:1588.25},'1h','5m','support',c),{kind:'before',barTime:t+7200});
 assert.deepEqual(raySpan(-125,600),{start:0,end:600,clipped:true});
 const partial=bars(12,300,t+1200);partial[0].low=1588.25;
 assert.deepEqual(locateTouch({time:t,price:1588.25},'1h','5m','support',partial),{kind:'unresolved',barTime:t+3600});
 assert.deepEqual(locateTouch({time:t+14400,price:1588.25},'1h','5m','support',partial),{kind:'after',barTime:null});
 assert.deepEqual(locateTouch({time:t,price:1588.25},'1h','5m','support',bars().filter((_,i)=>i!==3)),{kind:'unresolved',barTime:null});
});
