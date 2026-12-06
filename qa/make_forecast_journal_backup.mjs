#!/usr/bin/env node
// Build disposable state for same-signer upgrade retention checks.
// Every order count is synthetic; this does not evaluate forecast accuracy.
import {writeFileSync} from 'node:fs';
import {emptyState,updateSettings} from '../web/core.mjs';
import {
  addDays,
  emptyForecast,
  ensureForecast,
  evaluateForecasts,
  forecastClock,
  saveDay,
  saveProfile,
} from '../web/forecast.mjs';

const destination=process.argv[2];
if(!destination)throw new Error('Provide the backup output path.');
const date=forecastClock(emptyForecast()).date;
const beforeShift=new Date(`${date}T05:00:00.000Z`); // 08:00 Europe/Moscow
const afterShift=new Date(`${date}T17:00:00.000Z`); // 20:00 Europe/Moscow
const windows=[{start:600,end:840,state:'WORK',paymentCounted:'UNKNOWN'}];
const week=Array.from({length:7},()=>({intervals:windows,accountedMin:null}));
let forecast=saveProfile(emptyForecast(),{
  id:'qa-journal-retention',effectiveFrom:addDays(date,-35),zone:'QA synthetic only',
  timezone:'Europe/Moscow',outsidePayment:'UNKNOWN',week,
});
for(let n=1;n<=3;n++)forecast=saveDay(forecast,{
  date:addDays(date,-7*n),orders:8,ordersConfirmed:true,completed:true,
  workConfirmed:true,workingMin:240,intervals:windows,precision:'intervals',source:'manual',
},new Date(beforeShift.getTime()-n*7*86400000).toISOString());

forecast=ensureForecast(forecast,beforeShift,'MORNING');
const snapshot=forecast.snapshots.find(row=>row.date===date&&row.kind==='MORNING');
if(!snapshot||snapshot.central==null||snapshot.partialDayIssue)
  throw new Error(`Could not create an original morning forecast: ${JSON.stringify(snapshot)}`);

forecast=saveDay(forecast,{
  date,orders:9,ordersConfirmed:true,completed:true,asOfMinute:840,
  workConfirmed:true,workingMin:240,intervals:windows,precision:'intervals',source:'manual',
},afterShift.toISOString());
forecast=evaluateForecasts(forecast,afterShift);
const evaluation=forecast.evaluations.find(row=>row.forecastId===snapshot.id&&row.scope==='DAY');
if(!evaluation||evaluation.fact!==9||evaluation.signedError!==9-snapshot.central)
  throw new Error(`Could not create a consistent forecast evaluation: ${JSON.stringify(evaluation)}`);

const state=updateSettings(emptyState(),{
  theme:'light',soundEnabled:false,hapticsEnabled:false,
});
state.forecast=forecast;
writeFileSync(destination,JSON.stringify(state,null,2));
console.log(JSON.stringify({date,snapshotId:snapshot.id,snapshotCentral:snapshot.central,
  evaluationId:evaluation.id,evaluationError:evaluation.signedError,
  synthetic:true,accuracyEvaluated:false}));
