import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyForecast,ensureForecast,evaluateForecasts,forecastCalibrationHistory,normalizeForecast,parseWindows,saveDay} from '../web/forecast.mjs';

const date='2026-10-01', zone='north', plan=parseWindows('10:00–12:00;18:00–20:00');
const at=clock=>new Date(date+'T'+clock+':00+03:00');
const event=(id,start,end)=>({id,acceptedMin:start,deliveredMin:end,confirmed:true});
function historicalPlan(){
  let f=emptyForecast();
  f=saveDay(f,{date:'2026-09-24',orders:12,ordersConfirmed:true,workConfirmed:true,workingMin:240,precision:'total'});
  return {...f,plans:{[date]:{workingMin:240,intervals:plan,precision:'intervals'}}};
}

test('morning remains original and nowcast saves the total, remaining, and actual checkpoint independently',()=>{
  let f=ensureForecast(historicalPlan(),at('09:00'));
  const morning=f.snapshots[0], prior=JSON.stringify(morning);
  f=saveDay(f,{date,orders:7,ordersConfirmed:true,completed:false,asOfMinute:660});
  const issued=ensureForecast(f,at('11:00'),'NOWCAST'), now=issued.snapshots[1];
  assert.equal(now.forecastBasis,'DAY_TOTAL');
  assert.equal(now.factAtIssue,7);
  assert.deepEqual(now.remainingForecast,{central:9,lower:now.lower-7,upper:now.upper-7});
  assert.equal(now.central,16);
  assert.equal(now.inputSummary.knownFactRevision,f.days[date].revision);
  assert.equal(JSON.stringify(issued.snapshots[0]),prior);
  assert.deepEqual(ensureForecast(issued,at('11:00'),'NOWCAST'),issued);
  assert.equal(normalizeForecast(issued).snapshots[1].remainingForecast.central,9);

  const stale=ensureForecast(issued,at('11:30'),'NOWCAST').snapshots.at(-1);
  assert.equal(stale.forecastBasis,'REMAINING_ONLY');
  assert.equal(stale.central,stale.remainingForecast.central);
  const closed=saveDay(issued,{date,orders:13,completed:true,ordersConfirmed:true,asOfMinute:1140});
  assert.equal(ensureForecast(closed,at('19:00'),'NOWCAST').snapshots.length,2);
  const scored=evaluateForecasts(closed,at('19:00'));
  assert.equal(scored.evaluations[1].signedError,-3);
  assert.equal(scored.evaluations[1].errorConvention,'actual-minus-forecast');
  assert.equal(scored.evaluations[1].kind,'NOWCAST');
  const corrected=evaluateForecasts(saveDay(scored,{date,orders:11,ordersConfirmed:true}),at('19:30'));
  assert.equal(corrected.evaluations.length,4);
  assert.deepEqual(corrected.evaluations.slice(0,2),scored.evaluations);
  assert.equal(JSON.stringify(corrected.snapshots[0]),prior);
});

test('completed work window uses confirmed completions, never starts/offline or imputed exposure',()=>{
  const base=historicalPlan();
  const morning={date,id:'morning-a',kind:'MORNING',timezone:'Europe/Moscow',central:10,lower:6,upper:14,
    atMinute:550,forecastBasis:'DAY_TOTAL',plannedIntervals:plan,intervalForecasts:[
      {start:600,end:720,central:6,lower:4,upper:9},{start:1080,end:1200,central:4,lower:2,upper:7}
    ]};
  let f=saveDay({...base,snapshots:[morning]},{date,orders:2,ordersConfirmed:true,completed:false,asOfMinute:720,
    workConfirmed:true,precision:'intervals',intervals:parseWindows('10:00–12:00'),evidenceComplete:true,
    orderEvidence:[event('a',630,650),event('b',631,650)]});
  f=evaluateForecasts(f,at('12:01'));
  assert.deepEqual(f.evaluations.map(e=>[e.scope,e.interval,e.fact,e.signedError]),[['INTERVAL',{start:600,end:720},2,-4]]);
  const noExposure=saveDay({...f,evaluations:[]},{date,workConfirmed:false});
  assert.equal(evaluateForecasts(noExposure,at('12:01')).evaluations.length,0);
});

test('calibration takes latest historical prospective revision, filtered by zone, scope and availability cutoff',()=>{
  const s={id:'a',kind:'MORNING',date:'2026-09-24',zone,timezone:'Europe/Moscow',uncalibratedCentral:30};
  const e={forecastId:'a',factDate:s.date,prospective:true,factRevision:1,fact:26,evaluatedAt:'2026-09-26T00:00:00Z'};
  const data={snapshots:[s,{...s,id:'b',kind:'NOWCAST'},{...s,id:'c',uncalibratedCentral:null}],
    evaluations:[e,{...e,factRevision:2,fact:28,evaluatedAt:'2026-09-27T00:00:00Z'},
      {...e,forecastId:'b',factRevision:9,fact:99},{...e,forecastId:'c',factRevision:9,fact:99},
      {...e,scope:'INTERVAL',factRevision:9,fact:99},{...e,prospective:false,factRevision:9,fact:99},
      {...e,factRevision:9,fact:99,evaluatedAt:'2026-10-02T00:00:00Z'}]};
  assert.deepEqual(forecastCalibrationHistory(data,date,zone),[{date:s.date,fact:28,cf:30}]);
  assert.deepEqual(forecastCalibrationHistory(data,date,'south'),[]);
});
