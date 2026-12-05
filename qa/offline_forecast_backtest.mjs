/** Run locally on the owner's private export. Output contains model metrics, not raw order rows. */
import {readFileSync} from 'node:fs';
import {FORECAST_VERSION, normalizeForecast} from '../web/forecast.mjs';
import {prepareCountModel} from '../web/forecast-count.mjs';

const [path,reviewPath,...imports]=process.argv.slice(2);
if(!path)throw new Error('Usage: node qa/offline_forecast_backtest.mjs BACKUP.json [SOURCE-REVIEW.json] [ARCHIVE-IMPORT.json ...]');
const raw=JSON.parse(readFileSync(path,'utf8'));
const f=normalizeForecast(raw.forecast??raw);
const reviews=reviewPath?JSON.parse(readFileSync(reviewPath,'utf8')):{};
const historical=new Map(Object.entries(f.days));
for(const file of imports){
  const imported=JSON.parse(readFileSync(file,'utf8'));
  if(!Array.isArray(imported.days))throw new Error('Expected day records in supplemental import.');
  for(const d of imported.days){
    if(historical.has(d.date))throw new Error('Overlapping source date requires source adjudication: '+d.date);
    const parsed=normalizeForecast({version:1,days:{[d.date]:d}}).days[d.date];
    historical.set(d.date,parsed);
  }
}
const ordered=[...historical.values()].filter(d=>d.date>='2026-08-21').sort((a,b)=>a.date.localeCompare(b.date));
if(!ordered.length)throw new Error('No eligible source dates.');
const excluded=new Set(reviews.exclude??[]);
const calendar=new Date(Date.parse(ordered.at(-1).date+'T00:00:00Z')+86400000).toISOString().slice(0,10);
const good=d=>!d.conflicts?.length&&!d.sourceConflicts?.length&&
  !Object.values(d.fieldSources??{}).some(s=>s.status==='CONFLICT');
const eligible=d=>d.completed&&d.ordersConfirmed&&d.workConfirmed&&d.orders!=null&&d.workingMin>0&&good(d);
function result(days){
  const confirmed=days.filter(eligible);
  const a=prepareCountModel(confirmed,calendar,'');
  const metrics={};
  for(const name of ['baseline','cf','simple','hourly','ewma','poisson','nb','adaptive']){
    const rows=a.choice.results.filter(r=>r[name]!=null&&r.baseline!=null);
    const errors=rows.map(r=>r.fact-r[name]);
    const n=errors.length,absolute=errors.reduce((s,e)=>s+Math.abs(e),0);
    const count=rows.reduce((s,r)=>s+r.fact,0);
    metrics[name]={n,mae:n?absolute/n:null,bias:n?errors.reduce((s,e)=>s+e,0)/n:null,
      rmse:n?Math.sqrt(errors.reduce((s,e)=>s+e*e,0)/n):null,wape:count?absolute/count:null};
  }
  return {confirmedDays:confirmed.map(d=>d.date),folds:a.choice.results.map(r=>({date:r.date,trainCutoff:r.trainCutoff})),
    metrics,selected:a.choice.selected,asOfFolds:a.choice.vintageResults.length,sufficientForSelection:a.choice.vintageResults.length>=6};
}
const base=ordered.filter(d=>!excluded.has(d.date));
const dayMap=new Map(base.map(d=>[d.date,d]));
for(const reviewed of reviews.confirmedWindows??[]){
  const d=dayMap.get(reviewed.date);
  if(!d?.ordersConfirmed||!d.completed||d.orders!==reviewed.orders||!reviewed.provenance)continue;
  const intervals=reviewed.work.map(([start,end])=>({start,end,state:'WORK',paymentCounted:'UNKNOWN'}));
  // Retrospective review changes only the diagnostic copy, not the import or app state.
  // For a count-only confirmation discard positional evidence, not the observed total.
  const row=normalizeForecast({version:1,days:{[d.date]:{
    ...d,intervals,precision:'intervals',workConfirmed:true,
    orderEvidence:reviewed.countOnly?[]:d.orderEvidence,evidenceComplete:reviewed.countOnly?false:d.evidenceComplete,
    conflicts:[],fieldSources:{...d.fieldSources,workingMin:{kind:'FACT',status:'CONFIRMED',source:'reviewed-history'}}
  }}}).days[d.date];
  dayMap.set(d.date,row);
}
console.log(JSON.stringify({version:FORECAST_VERSION,mode:'retrospective actual exposure; not pre-shift issuances',
  archiveCoverage:{from:ordered[0]?.date,to:ordered.at(-1)?.date,days:ordered.length,
    orderCountDays:ordered.filter(d=>d.ordersConfirmed).length,existingForecasts:f.snapshots.length,existingEvaluations:f.evaluations.length},
  exclusionCount:excluded.size,strict:result(base),...(reviewPath?{supplementary:result([...dayMap.values()])}:{})},null,2));
