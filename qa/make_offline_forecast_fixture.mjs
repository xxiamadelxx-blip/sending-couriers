#!/usr/bin/env node
// Synthetic fixture for checking the production Android forecast path offline.
// It is functional test data only and is never used to measure model accuracy.
import {writeFileSync} from 'node:fs';
import {
  addDays,
  emptyForecast,
  forecastClock,
  importDays,
  planDay,
  predict,
} from '../web/forecast.mjs';

const destination=process.argv[2];
if(!destination)throw new Error('Provide the fixture output path.');
const forecast=emptyForecast(),date=forecastClock(forecast).date;
const days=Array.from({length:3},(_,index)=>({
  date:addDays(date,-7*(index+1)),
  timezone:'Europe/Moscow',
  zone:'QA synthetic only',
  orders:8,
  ordersConfirmed:true,
  ordersScope:'daily',
  completed:true,
  workConfirmed:true,
  workingMin:240,
  intervals:[{start:600,end:840,state:'WORK',paymentCounted:'UNKNOWN'}],
  precision:'intervals',
  source:'manual',
}));
const history=importDays(forecast,days,'QA synthetic functional fixture');
const inferred=planDay(history,date);
const testPlan={...inferred,workingMin:inferred.workingMin,slotMin:840,intervals:[],precision:'total',mode:'simple'};
const result=predict(history,date,planDay(history,date,{[date]:testPlan}));
if(result.central!==8||result.comparableN!==3)
  throw new Error(`Fixture does not produce the expected functional result: ${JSON.stringify({date,result})}`);

writeFileSync(destination,JSON.stringify({
  format:'forecast-history-1',
  days,
  source:'QA synthetic functional fixture',
},null,2));
console.log(JSON.stringify({date,forecast:result.central,comparableDays:result.comparableN,
  modelVersion:result.modelVersion,synthetic:true,accuracyEvaluated:false}));
