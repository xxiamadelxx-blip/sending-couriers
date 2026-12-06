import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../web/forecast-count.mjs';
import {FORECAST_VERSION, parseWindows, emptyForecast, predict} from '../web/forecast.mjs';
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

test('CF 20/30/50 observations are distinct dates when confirmed exposure has same-hour blocks',()=>{
 const records=[
  ['2026-09-07',[[600,660,4]]],
  ['2026-09-14',[[600,660,8]]],
  ['2026-09-21',[[600,660,12]]],
  ['2026-09-28',[[600,630,8],[630,660,8]]],
 ].map(([date,blocks])=>{
  const orders=blocks.reduce((n,b)=>n+b[2],0),row=day(date,orders);
  row.intervals=[];
  row.orderEvidence=blocks.flatMap(([start,end,count],block)=>Array.from({length:count},(_,i)=>({
   id:`${date}-${block}-${i}`,confirmed:true,deliveredMin:start+1+i,
  })));
  row.exposureBlocks=blocks.map(([start,end,count])=>({start,end,orders:count,state:'WORK',status:'CONFIRMED'}));
  return row;
 });
 const result=engine.cfBaselineDowHour(records,'2026-10-05',{
  workingMin:60,intervals:parseWindows('10:00–11:00'),
 });
 assert.ok(Math.abs(result.mean-13.2)<1e-8,`expected one weighted observation per weekday, got ${result.mean}`);
});

test('hourly challenger requires three distinct dates in each forecast hour',()=>{
 const bins=[
  ...Array.from({length:3},(_,i)=>({date:'2026-09-07',weekday:0,hour:10,start:600,
   exposure:.25,count:1,confirmed:true,timeKind:'deliveredMin'})),
  ...['2026-09-14','2026-09-21','2026-09-28'].map(date=>({date,weekday:0,hour:11,start:660,
   exposure:1,count:12,confirmed:true,timeKind:'deliveredMin'})),
 ];
 const parts=engine.independentHourlyParts(bins,'2026-10-05',[{start:600,end:660}],6);
 assert.equal(parts[0].weight,6,'three blocks on one date must fall back to the confirmed anchor');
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
test('CF day-of-week/hour model is the production base until a challenger wins on prospective as-of folds',()=>{
 const rows=Array.from({length:12},(_,i)=>({...day('2026-10-'+String(10+i),10+i%4),
  importedAt:'2026-10-25T10:00:00Z'}));
 const model=engine.prepareCountModel(rows,date);
 assert.ok(model.choice.results.length>=6);
 assert.equal(model.choice.vintageResults.length,0);
 assert.equal(model.choice.selected,'cf');
 const data=emptyForecast();
 data.days=Object.fromEntries(rows.map(row=>[row.date,row]));
 const forecast=predict(data,date,{workingMin:540,intervals:[],zone:''});
 assert.equal(forecast.selectedModel,engine.CF_BASELINE_DOW_HOUR);
});
test('walk-forward model selection includes all available history within its 90-record window',()=>{
 const first=Date.UTC(2026,7,21);
 const rows=Array.from({length:50},(_,i)=>{
  const date=new Date(first+i*86400000).toISOString().slice(0,10);
  return {...day(date,15+i%3),importedAt:date+'T21:00:00Z'};
 });
 const model=engine.prepareCountModel(rows,'2026-10-12');
 assert.equal(model.choice.results.length,47);
 assert.equal(model.choice.results[0].date,rows[3].date);
 assert.equal(model.choice.results.at(-1).date,rows.at(-1).date);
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
test('several reconstructed same weekdays cannot displace confirmed working days',()=>{
 const target='2026-12-06';
 const confirmed=['2026-11-25','2026-11-26','2026-11-28','2026-12-02'].map(d=>day(d,27,540));
 const unverified=['2026-11-08','2026-11-15','2026-11-22','2026-11-29'].map(d=>({
  ...day(d,43,540),workConfirmed:false,estimatedExposureJustified:true,intervals:[],orderEvidence:[]
 }));
 const forecast=engine.countForecast([...confirmed,...unverified],target,{workingMin:540,intervals:[],zone:''});
 assert.equal(forecast.central,27);
 assert.equal(forecast.estimatedExposureN,0);
});
test('live screen uses an actual count as of its recorded minute only with trustworthy work',async()=>{
 const {emptyForecast,saveDay,forecastScreenEstimate}=await import('../web/forecast.mjs');
 let data=emptyForecast();
 for(const d of ['2026-11-25','2026-11-26','2026-11-28','2026-12-02'])
  data=saveDay(data,{date:d,orders:27,ordersConfirmed:true,workingMin:540,workConfirmed:true,precision:'total'});
 const clock={date:'2026-12-06',minute:960},plan={workingMin:540,intervals:[],zone:''};
 const actual={date:clock.date,orders:10,ordersConfirmed:true,completed:false,asOfMinute:840,workingMin:300,workConfirmed:true,precision:'total'};
 const forecast=forecastScreenEstimate(saveDay(data,actual),clock,plan);
 assert.equal(forecast.central,22);
 assert.equal(forecast.observedOrders,10);
 assert.equal(forecast.observedAtMinute,840);
 assert.equal(forecastScreenEstimate(saveDay(data,{...actual,ordersScope:'video_slots'}),clock,plan).central,27);
 assert.equal(forecastScreenEstimate(saveDay(data,{...actual,asOfMinute:1000}),clock,plan).central,27);
 assert.equal(forecastScreenEstimate(saveDay(data,{...actual,workConfirmed:false}),clock,plan).central,27);
});
