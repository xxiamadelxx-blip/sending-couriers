import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../web/forecast-count.mjs';
import {FORECAST_VERSION, parseWindows} from '../web/forecast.mjs';
const date='2026-10-26', days=['2026-10-05','2026-10-12','2026-10-19'];
function day(date,count,minutes=60){
 const intervals=[{start:600,end:600+minutes,state:'WORK'}];
 return {date,revision:1,orders:count,ordersConfirmed:true,completed:true,workingMin:minutes,workConfirmed:true,
   intervals,orderEvidence:Array.from({length:count},(_,i)=>({id:date+'-'+i,confirmed:true,deliveredMin:601+i})),zone:''};
}
test('legacy CF reference weights the three comparable exposures rather than averaging rates',()=>{
 const records=[day(days[0],4,30),day(days[1],6),day(days[2],8,45),day(date,99)].slice(0,4);
 const p=engine.cfBaselineDowHour(records,date,{workingMin:60,intervals:parseWindows('10:00–11:00')});
 assert.ok(Math.abs(p.mean-(.2*4+.3*6+.5*8)/(.2*.5+.3*1+.5*.75))<1e-8);
 assert.equal(p.observations,3);
 assert.deepEqual(p.weights,[.2,.3,.5]);
});
test('CF integrates different hours and excludes unavailable windows and future data',()=>{
 const records=days.map(d=>{
   const r=day(d,5);
   r.intervals=[{start:600,end:660,state:'WORK'},{start:720,end:780,state:'UNAVAILABLE'},{start:1080,end:1140,state:'WORK'}];
   r.workingMin=120;
   r.orderEvidence[4].deliveredMin=1100;
   return r;
 });
 const plan={workingMin:120,intervals:parseWindows('10:00–11:00;18:00–19:00'),modelVersion:FORECAST_VERSION};
 const base=engine.cfBaselineDowHour(records,date,plan);
 assert.deepEqual(base.parts.map(x=>Math.round(x.weight)),[4,1]);
 assert.equal(Math.round(base.mean),5);
 const future=day('2026-11-02',40);
 assert.deepEqual(engine.cfBaselineDowHour([...records,future],date,plan),base);
 assert.equal(engine.cfBaselineDowHour([{...records[0],workConfirmed:false}],date,plan).mean,null);
});

test('calibration ignores future residuals, shrinks small samples, and caps persistent error',()=>{
 const rows=days.map(date=>({date,fact:30,cf:20}));
 assert.equal(engine.calibrationFactor(rows,date).factor,1);
 const verified=Array.from({length:7},(_,i)=>({date:'2026-10-'+String(10+i),fact:35,cf:20}));
 assert.equal(engine.calibrationFactor([...verified,{date:'2026-11-09',fact:0,cf:200}],date).factor,1.2);
});
test('parallel orders count twice but cannot double the occupied minutes',()=>{
 const r=day(days[0],2);r.orderEvidence=[{id:'a',acceptedMin:600,deliveredMin:625,confirmed:true},
  {id:'b',acceptedMin:602,deliveredMin:626,confirmed:true}];
 const stats=engine.orderProcessFacts([r],date);
 assert.equal(stats.hours[10].completed,2);
 assert.equal(stats.hours[10].busyMinutes,26);
 assert.equal(stats.hours[10].onlineMinutes,60);
 assert.equal(stats.medianWaitMin,34);
 assert.equal(stats.multiOrderShare,1);
});
test('retrospective bulk imports cannot promote a model using revisions unknown at each held-out date',()=>{
 const rows=Array.from({length:12},(_,i)=>({...day('2026-10-'+String(10+i),10+i%4),
  importedAt:'2026-10-25T10:00:00Z'}));
 const model=engine.prepareCountModel(rows,date);
 assert.ok(model.choice.results.length>=6);
 assert.equal(model.choice.vintageResults.length,0);
 assert.equal(model.choice.selected,'baseline');
});

test('intraday pace is gated by independent prior issued-error days and cannot dominate the model',async()=>{
 const {nowcastPaceFactor}=await import('../web/forecast.mjs');
 const snapshots=Array.from({length:12},(_,i)=>({id:'s'+i,date:'2026-10-'+String(i+10),
  kind:'NOWCAST',forecastBasis:'DAY_TOTAL',zone:'',timezone:'Europe/Moscow',atMinute:720,
  expectedThrough:5,rawRemainingCentral:10,factAtIssue:10}));
 const evaluations=snapshots.map((s,i)=>({forecastId:s.id,factDate:s.date,factRevision:1,
  fact:22,prospective:true,evaluatedAt:'2026-10-'+String(i+11)+'T10:00:00Z'}));
 assert.equal(nowcastPaceFactor({snapshots:snapshots.slice(0,8),evaluations},date,'',720,10,5).factor,1);
 assert.equal(nowcastPaceFactor({snapshots,evaluations},date,'',720,10,5).factor,1.2);
 const futureEvaluations=evaluations.map(e=>({...e,evaluatedAt:'2026-11-02T10:00:00Z'}));
 assert.equal(nowcastPaceFactor({snapshots,evaluations:futureEvaluations},date,'',720,10,5).factor,1);
});
