import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {forecastErrorSummary,forecastQualityExport,savedForecastQuality} from '../web/forecast-quality.mjs';
import {emptyForecast,parseWindows} from '../web/forecast.mjs';
import {simpleForecastPlan} from '../web/forecast-ui.mjs';

const date='2026-10-28';
const issue=(id,date,kind='MORNING',extra={})=>({id,date,kind,createdAt:date+'T06:00:00Z',
 central:30,lower:26,upper:34,...extra});
const evaluate=(snapshot,fact,factRevision,extra={})=>({id:snapshot.id+'-'+factRevision,
 forecastId:snapshot.id,factDate:snapshot.date,evaluatedAt:snapshot.date+'T22:00:00Z',
 fact,factRevision,prospective:true,...extra});

test('quality separates versions, scopes and forecast issue types and keeps corrected fact revisions',()=>{
 const first=issue('morning','2026-10-25','MORNING',{intervalForecasts:[{start:600,end:900,central:16,lower:13,upper:19}]}),
 second=issue('older','2026-10-15'),
 late=issue('late','2026-10-26','MORNING',{partialDayIssue:true}),
 legacyNow=issue('old-now','2026-10-25','NOWCAST'),
 now=issue('new-now','2026-10-25','NOWCAST',{forecastBasis:'DAY_TOTAL',central:27});
 const data={snapshots:[first,second,legacyNow,now,late],evaluations:[
  evaluate(first,32,1),evaluate(first,26,2,{signedError:4}),evaluate(second,31,1),
  evaluate(legacyNow,22,1),evaluate(now,26,1),evaluate(late,4,1),
  evaluate(first,18,2,{scope:'INTERVAL',interval:{start:600,end:900}})],
  days:{one:{date:'2026-10-25',completed:true,ordersConfirmed:true,orders:26,workConfirmed:true,workingMin:540},
   two:{date:'2026-10-26',completed:true,ordersConfirmed:false,orders:999,workConfirmed:false,workingMin:120}}};
 const q=savedForecastQuality(data,date);
 assert.equal(q.morning.n,2);
 assert.equal(q.morning.bias,-1.5,'fact minus forecast, even when old sign in persisted row was reversed');
 assert.equal(q.morning.mae,2.5);
 assert.equal(q.morning.within[3],.5);
 assert.equal(q.nowcast.n,1,'legacy remaining-only nowcast is not a scored day total');
 assert.equal(q.recent7.mae,4);
 assert.equal(q.recent30.mae,2.5);
 assert.equal(q.previous7.mae,1);
 assert.equal(q.morningWindows.mae,2);
 assert.equal(q.laterWindows.n,0);
 assert.equal(q.historicalOrders,26);
 assert.equal(q.confirmedWorkDays,1);
 assert.equal(q.rows.find(r=>r.id===first.id).predicted,30);
 assert.equal(q.rows.find(r=>r.id===first.id).error,-4);
 const exported=forecastQualityExport(data,date,{version:'candidate'},{n:1,results:[{date:'2026-10-11'}]});
 assert.equal(exported.saved.evaluations.length,7);
 assert.equal(exported.saved.evaluations[1].signedError,4,'immutable legacy evaluation is not rewritten');
 assert.equal(exported.reconstructed.results[0].date,'2026-10-11');
 assert.match(exported.reconstructed.label,/not forecasts issued/);
});

test('zero-order work has meaningful errors, not an invented zero WAPE',()=>{
 const q=forecastErrorSummary([{fact:0,predicted:2,covered:false},{fact:0,predicted:0,covered:true}]);
 assert.equal(q.mae,1);
 assert.equal(q.rmse,Math.sqrt(2));
 assert.equal(q.bias,-1);
 assert.equal(q.wape,null);
 assert.equal(q.coverage,.5);
 assert.equal(forecastErrorSummary([]).within[5],null);
});

test('simple forecast keeps explicitly planned windows only when duration remains the same',()=>{
 const intervals=parseWindows('10:00–15:00; 18:00–22:00');
 const data={...emptyForecast(),plans:{[date]:{workingMin:540,slotMin:720,precision:'intervals',intervals}}};
 const exact=simpleForecastPlan(data,date,{workingMin:540,slotMin:780});
 assert.deepEqual(exact.intervals,intervals);
 assert.equal(exact.precision,'intervals');
 const changed=simpleForecastPlan(data,date,{workingMin:510,slotMin:780});
 assert.deepEqual(changed.intervals,[]);
 assert.equal(changed.precision,'total');
});

test('the default Forecast route exposes the existing timeline and the diagnostics export without adding tabs',async()=>{
 const code=await readFile(new URL('../web/forecast-ui.mjs',import.meta.url),'utf8');
 const simple=code.slice(code.indexOf('function simpleMarkup'),code.indexOf('function bindSimplePlanControls'));
 assert.match(simple,/data-tab="todayPlan"/);
 assert.match(simple,/data-tab="accuracy"/);
 assert.doesNotMatch(simple,/forecast-tabs/);
 assert.match(code,/nowcast\?\.remainingForecast\?\?nowcast/);
 assert.match(code,/Native\.exportFile\(name,text,'application\/json','save'\)/);
});
