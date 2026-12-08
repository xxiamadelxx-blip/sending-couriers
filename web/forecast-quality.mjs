const DAY_MS=86_400_000;
const validCount=v=>Number.isFinite(v)&&v>=0;
const mean=(sum,n)=>n?sum/n:null;
const earlier=(date,days)=>new Date(Date.parse(date+'T00:00:00Z')-days*DAY_MS).toISOString().slice(0,10);

/** Recompute signs from the immutable forecast and actual, including older records. */
export function forecastErrorSummary(pairs) {
 const rows=pairs.filter(r=>validCount(r.fact)&&validCount(r.predicted));
 let absolute=0,signed=0,squared=0,facts=0,covered=0,numberWithBand=0;
 const within={2:0,3:0,5:0};
 for(const r of rows) {
  const error=r.fact-r.predicted,abs=Math.abs(error);
  absolute+=abs;signed+=error;squared+=error*error;facts+=r.fact;
  for(const limit of [2,3,5]) if(abs<=limit)within[limit]++;
  if(typeof r.covered==='boolean'){numberWithBand++;covered+=Number(r.covered);}
 }
 const n=rows.length;
 return {n,mae:mean(absolute,n),bias:mean(signed,n),rmse:n?Math.sqrt(squared/n):null,
  wape:facts?absolute/facts:null,coverage:mean(covered,numberWithBand),
  within:Object.fromEntries([2,3,5].map(k=>[k,mean(within[k],n)]))};
}

function isNewer(a,b) {
 return !b||(a.factRevision??0)>(b.factRevision??0)
  ||((a.factRevision??0)===(b.factRevision??0)&&String(a.evaluatedAt)>String(b.evaluatedAt));
}

/** Latest fact revision for metrics; every revision is kept in the exported journal. */
export function savedForecastQuality(data,date) {
 const latest=new Map(),latestIntervals=new Map();
 const intervalKey=(id,start,end)=>[id,start,end].join('|');
 for(const e of data.evaluations??[]) {
  if(!validCount(e.fact)||e.factDate>date)continue;
  if(e.scope==='INTERVAL'&&e.interval) {
   const key=intervalKey(e.forecastId,e.interval.start,e.interval.end);
   if(isNewer(e,latestIntervals.get(key)))latestIntervals.set(key,e);
  } else if((e.scope??'DAY')==='DAY'&&isNewer(e,latest.get(e.forecastId)))latest.set(e.forecastId,e);
 }
 const snapshots=(data.snapshots??[]).filter(s=>s.kind==='MORNING'||s.kind==='NOWCAST');
 const rows=snapshots.slice().sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).map(s=>{
  const wholeDay=s.kind==='MORNING'||s.forecastBasis==='DAY_TOTAL';
  const e=wholeDay?latest.get(s.id):null;
  const fact=e?.factDate===s.date?e.fact:null;
  const covered=fact!=null&&validCount(s.lower)&&validCount(s.upper)?s.lower<=fact&&fact<=s.upper:null;
  return {id:s.id,date:s.date,createdAt:s.createdAt,kind:s.kind,modelVersion:s.modelVersion,
   predicted:s.central,lower:s.lower,upper:s.upper,fact,factRevision:fact==null?null:e.factRevision,
   error:fact!=null&&validCount(s.central)?fact-s.central:null,covered,wholeDay,
   prospective:fact!=null&&e.prospective===true&&s.partialDayIssue!==true,late:s.partialDayIssue===true};
 });
 const eligible=rows.filter(r=>r.prospective);
 const morning=eligible.filter(r=>r.kind==='MORNING'),nowcast=eligible.filter(r=>r.kind==='NOWCAST');
 const intervalRows=snapshots.filter(s=>s.kind==='MORNING'&&!s.partialDayIssue).flatMap(s=>(s.intervalForecasts??[]).flatMap(w=>{
  const e=latestIntervals.get(intervalKey(s.id,w.start,w.end));
  if(!e?.prospective||e.factDate!==s.date)return [];
  return [{start:w.start,fact:e.fact,predicted:w.central,covered:w.lower<=e.fact&&e.fact<=w.upper}];
 }));
 const previous=Object.values(data.days??{}).filter(d=>d.date<date&&d.completed===true&&
  !d.conflicts?.length&&!d.sourceConflicts?.length&&!Object.values(d.fieldSources??{}).some(s=>s.status==='CONFLICT'));
 const summaryFor=(rows,from,to)=>forecastErrorSummary(rows.filter(r=>r.date>=from&&r.date<to));
 return {
  historicalOrders:previous.filter(d=>d.ordersConfirmed===true&&validCount(d.orders)).reduce((n,d)=>n+d.orders,0),
  confirmedWorkDays:previous.filter(d=>d.workConfirmed===true&&d.workingMin>0).length,
  evaluatedForecasts:rows.filter(r=>r.fact!=null&&validCount(r.predicted)).length,
  morning:forecastErrorSummary(morning),nowcast:forecastErrorSummary(nowcast),
  morningWindows:forecastErrorSummary(intervalRows.filter(r=>r.start<720)),
  laterWindows:forecastErrorSummary(intervalRows.filter(r=>r.start>=720)),
  recent7:summaryFor(morning,earlier(date,7),date),recent30:summaryFor(morning,earlier(date,30),date),
  previous7:summaryFor(morning,earlier(date,14),earlier(date,7)),rows
 };
}

export function forecastQualityExport(data,date,currentModel,backtest,process=null) {
 const {rows,...metrics}=savedForecastQuality(data,date);
 return {schema:'shift-control-forecast-journal-v1',exportAsOf:date,
  errorConvention:'actual-minus-forecast',currentModel,metrics,process,
  saved:{forecasts:data.snapshots??[],evaluations:data.evaluations??[],latestResults:rows},
  reconstructed:{label:'Walk-forward: not forecasts issued at the time',...backtest}};
}
