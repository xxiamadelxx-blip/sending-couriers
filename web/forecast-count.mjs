// Local count model. One fitted artifact per immutable facts/cutoff/zone, never per plan.
export const COUNT_CONFIG='hourly-count-7';
export const CF_BASELINE_DOW_HOUR='CF_BASELINE_DOW_HOUR';
const DAY=86400000,MAX_HISTORY_DAYS=90,stamp=d=>Date.parse(d+'T00:00:00Z'),wd=d=>(new Date(stamp(d)).getUTCDay()+6)%7;
const hash=v=>{let h=2166136261;for(const c of JSON.stringify(v))h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0).toString(16);};
const overlap=(a,b,c,d)=>Math.max(0,Math.min(b,d)-Math.max(a,c));
const recency=(date,target)=>Math.exp(-(stamp(target)-stamp(date))/DAY/35);
const fitsCache=new Map(),models=new Map(),indexes=new WeakMap();let trainingEnabled=true,fitRuns=0;
const remember=(cache,key,value,max=150)=>{cache.set(key,value);if(cache.size>max)cache.delete(cache.keys().next().value);return value;};
export function setCountTraining(enabled){trainingEnabled=enabled;}
export function countModelKey(input,date,zone=''){return history(input,date,zone).key;}
export function cachedCountModel(input,date,zone=''){return models.get(countModelKey(input,date,zone))??null;}
export function countDiagnostics(){return {fitRuns,models:models.size,fits:fitsCache.size};}
export function resetCountModels(){models.clear();fitsCache.clear();fitRuns=0;}
function index(input){let result=indexes.get(input);if(result)return result;const days=(Array.isArray(input)?input:Object.values(input)).slice().sort((a,b)=>a.date.localeCompare(b.date));result={days,signatures:new Map(days.map(d=>[d,hash([d.date,d.revision,vintageDay(d),d.orders,d.ordersConfirmed,d.completed,d.workingMin,d.workConfirmed,d.estimatedExposureJustified,d.orderEvidence,d.intervals,d.estimatedIntervals,d.exposureBlocks,d.conflicts,d.sourceConflicts,d.fieldSources,d.zone])]))};indexes.set(input,result);return result;}
function good(d){return !d.conflicts?.length&&!d.sourceConflicts?.length&&!Object.values(d.fieldSources??{}).some(s=>s.status==='CONFLICT');}
function history(input,date,zone=''){
 const idx=index(input),rows=idx.days.filter(d=>d.date<date&&d.completed&&good(d)&&(!zone||d.zone===zone)).slice(-MAX_HISTORY_DAYS);
 return {rows,key:COUNT_CONFIG+'-'+hash([zone,rows.map(d=>idx.signatures.get(d))]),totals:rows.filter(d=>d.ordersConfirmed&&d.orders!=null&&d.workingMin>0&&(d.workConfirmed||d.estimatedExposureJustified))};
}
function baseline(rows,date,minutes){
 // A weekday made only of reconstructed hours must not displace a usable
 // confirmed sample. Use estimated exposure only as a low-weight fallback.
 const confirmed=rows.filter(d=>d.workConfirmed);
 const pool=confirmed.length>=3?confirmed:rows;
 const same=pool.filter(d=>d.workConfirmed&&wd(d.date)===wd(date));
 const sample=(same.length>=3?same:pool).slice(-56);let count=0,hours=0;
 for(const d of sample){const w=recency(d.date,date)*(d.workConfirmed?1:.3);count+=w*d.orders;hours+=w*d.workingMin/60;}
 const rate=hours?count/hours:null;return {mean:rate==null?null:rate*minutes/60,rate,n:sample.length,sample,reconstructed:sample.filter(d=>!d.workConfirmed).length,count,hours,targetHours:minutes/60};
}
function union(ranges){const out=[];for(const i of ranges.slice().sort((a,b)=>a.start-b.start)){if(out.length&&i.start<=out.at(-1).end)out.at(-1).end=Math.max(out.at(-1).end,i.end);else out.push({start:i.start,end:i.end});}return out;}
const windows=plan=>union((plan.intervals??[]).filter(i=>i.state==='WORK'));
const eventTime=(o,kind)=>o.fieldSources?.[kind]?.status&&o.fieldSources[kind].status!=='CONFIRMED'?null:o[kind]??null;
export function exposureBins(d,kind='deliveredMin',step=60){
 if(!good(d)||!d.workConfirmed||!d.ordersConfirmed||d.orders==null)return [];
 const spans=windows(d);if(!spans.length||d.orderEvidence.length!==d.orders)return [];
 const times=d.orderEvidence.map(o=>eventTime(o,kind));
 if(times.some(t=>t==null||!spans.some(w=>t>=w.start&&t<w.end)))return [];
 const out=[];for(let start=0;start<1440;start+=step){const exposure=spans.reduce((n,w)=>n+overlap(start,start+step,w.start,w.end),0)/60;if(exposure>0)out.push({date:d.date,weekday:wd(d.date),hour:Math.floor(start/60),start,exposure,count:times.filter(t=>t>=start&&t<start+step).length,confirmed:true,timeKind:kind});}return out;
}
function allBins(rows,kind,step=60){return rows.flatMap(d=>{
 const full=exposureBins(d,kind,step);if(full.length)return full;
 return (d.exposureBlocks??[]).flatMap(b=>{
  if(!good(d)||b.status!=='CONFIRMED'||b.orders==null||b.state!=='WORK')return [];
  const events=d.orderEvidence.filter(o=>{const t=eventTime(o,kind);return t!=null&&t>=b.start&&t<b.end;});
  if(events.length!==b.orders)return [];
  return exposureBins({...d,workConfirmed:true,ordersConfirmed:true,intervals:[b],orders:b.orders,orderEvidence:events},kind,step);
 });});}
const features=b=>[0,1+b.weekday,8+b.hour];
export function fitPoisson(bins,target,alpha=0){
 fitRuns++;
 const rows=bins.filter(b=>b.confirmed&&b.exposure>0&&b.date<target),dates=new Set(rows.map(b=>b.date));
 if(dates.size<3||rows.length<16)return null;
 const groups=Array.from({length:32},(_,j)=>rows.filter(b=>features(b).includes(j)));
 const beta=Array(32).fill(0),count=rows.reduce((n,b)=>n+b.count,0),exposure=rows.reduce((n,b)=>n+b.exposure,0);
 beta[0]=Math.log(Math.max(.05,count/exposure));let iterations=0;
 for(let iter=0;iter<45;iter++){
  let maxChange=0;
  for(let j=0;j<beta.length;j++){
   let g=j===0?0:-3*beta[j],h=j===0?.001:3;
   for(const b of groups[j]){const x=features(b);const mu=b.exposure*Math.exp(x.reduce((n,k)=>n+beta[k],0)),weight=recency(b.date,target),v=1+alpha*mu;g+=weight*(b.count-mu)/v;h+=weight*mu/v;}
   const change=Math.max(-.5,Math.min(.5,g/h));beta[j]=Math.max(-6,Math.min(6,beta[j]+change));maxChange=Math.max(maxChange,Math.abs(change));
  }
  iterations=iter+1;if(maxChange<.0001)break;
 }
 let pearson=0,excess=0,den=0;
 for(const b of rows){const mu=b.exposure*Math.exp(features(b).reduce((n,j)=>n+beta[j],0));pearson+=(b.count-mu)**2/Math.max(.05,mu);excess+=(b.count-mu)**2-mu;den+=mu*mu;}
 return {type:alpha>0?'negative-binomial':'poisson-offset',beta,alpha,iterations,observations:rows.length,days:dates.size,dispersion:pearson/Math.max(1,rows.length-32),estimatedAlpha:Math.max(0,excess/Math.max(1,den)),offset:'log(confirmed exposure hours)',penalty:3};
}
function fitSet(rows,key){
 if(fitsCache.has(key))return fitsCache.get(key);
 const target=rows.at(-1)?.date??'1970-01-01';
 const series=[{kind:'deliveredMin',bins:allBins(rows,'deliveredMin')}];
 // One homogeneous target series. Missing completion times never turn into acceptance times.
 const chosen=series[0].bins.length?series[0]:{kind:null,bins:[]};
 const bins=chosen.bins,poisson=fitPoisson(bins,new Date(stamp(target)+DAY).toISOString().slice(0,10));
 const nb=poisson&&poisson.days>=28&&poisson.observations>=200&&poisson.dispersion>1.3&&poisson.estimatedAlpha>.05?fitPoisson(bins,new Date(stamp(target)+DAY).toISOString().slice(0,10),poisson.estimatedAlpha):null;
 const step=new Set(bins.map(b=>b.date)).size>=28?30:60,hourly=step===30?allBins(rows,chosen.kind,30):bins;
 return remember(fitsCache,key,{bins,poisson,nb,step,hourly,timeKind:chosen.kind});
}
function modelMean(fit,date,plan){const list=windows(plan);if(!fit||!list.length)return null;return list.reduce((n,w)=>{let sum=0;for(let h=0;h<24;h++)sum+=overlap(w.start,w.end,h*60,h*60+60)/60*Math.exp(fit.beta[0]+fit.beta[1+wd(date)]+fit.beta[8+h]);return n+sum;},0);}
function hourlyWeights(fits,date,plan,rate){
 const parts=windows(plan),usable=fits.hourly;if(new Set(usable.map(b=>b.date)).size<3)return parts.map(w=>({...w,weight:(w.end-w.start)*rate/60}));
 return parts.map(w=>{let weight=0;for(let m=0;m<1440;m+=fits.step){const exposure=overlap(w.start,w.end,m,m+fits.step)/60;if(!exposure)continue;
  const pool=usable.filter(b=>b.start===m),same=pool.filter(b=>b.weekday===wd(date)),sample=new Set(same.map(b=>b.date)).size>=3?same:pool;
  let y=rate*6,e=6;for(const b of sample){const rw=recency(b.date,date);y+=rw*b.count;e+=rw*b.exposure;}weight+=exposure*y/e;
 }return {...w,weight};});
}
const MODEL_CANDIDATES=['baseline','cf','simple','hourly','ewma','poisson','nb','adaptive'];
const CF_WEIGHTS=[.2,.3,.5];

function comparableRate(rows) {
 const last=rows.slice(-3),weights=CF_WEIGHTS.slice(-last.length);
 let orders=0,exposure=0;
 for(let i=0;i<last.length;i++){orders+=last[i].count*weights[i];exposure+=last[i].exposure*weights[i];}
 return exposure?orders/exposure:null;
}

function dailyConfirmed(totals,date){
 const rows=totals.filter(d=>d.date<date&&d.workConfirmed);
 const weekday=rows.filter(d=>wd(d.date)===wd(date));
 const match=weekday.length>=3?weekday:rows;
 return {rows,match,anchor:comparableRate(match.map(d=>({count:d.orders,exposure:d.workingMin/60})))};
}

function byExposureDay(bins, select) {
 const grouped=new Map();
 for(const b of bins) if(select(b)){
  const prev=grouped.get(b.date)??{count:0,exposure:0};
  prev.count+=b.count;prev.exposure+=b.exposure;grouped.set(b.date,prev);
 }
 return [...grouped].sort(([a],[b])=>a.localeCompare(b)).map(([,row])=>row);
}

function cfProjection(totals,bins,date,plan) {
 const daily=dailyConfirmed(totals,date);
 const work=windows(plan),workMin=work.reduce((n,w)=>n+w.end-w.start,0);
 const parts=[];
 const safeBins=bins.filter(b=>b.date<date);
 const totalRate=daily.anchor??comparableRate(byExposureDay(safeBins,()=>true));
 if(plan.workingMin===0)return {mean:0,parts,observations:0,weights:CF_WEIGHTS.slice()};
 if(totalRate==null||plan.workingMin==null)return {mean:null,parts,observations:0,weights:CF_WEIGHTS.slice()};
 if(!work.length||Math.abs(workMin-plan.workingMin)>1)
  return {mean:totalRate*plan.workingMin/60,parts,observations:daily.match.length,weights:CF_WEIGHTS.slice()};
 const targetDow=wd(date);
 for(const w of work){
  const windowRows=byExposureDay(safeBins,b=>b.weekday===targetDow&&b.start>=w.start&&b.start+60<=w.end);
  let weight=0;
  for(let m=0;m<1440;m+=60){
   const minutes=overlap(m,m+60,w.start,w.end);if(!minutes)continue;
   // A date can produce several confirmed sub-window bins for the same hour.
   // The CF weights belong to distinct comparable days, so combine exposure
   // blocks for a date before applying the 20/30/50 recency weights.
   const hour=byExposureDay(safeBins,b=>b.start===m);
   const same=hour.filter(b=>b.weekday===targetDow);
   const rate=(same.length>=3?comparableRate(same):null)
       ??(windowRows.length>=3?comparableRate(windowRows):null)
       ??(hour.length>=3?comparableRate(hour):null)
       ??totalRate;
   weight+=rate*minutes/60;
  }
  parts.push({...w,weight});
 }
 return {mean:parts.reduce((n,p)=>n+p.weight,0),parts,observations:daily.match.length||new Set(safeBins.map(b=>b.date)).size,weights:CF_WEIGHTS.slice()};
}

export function cfBaselineDowHour(input,date,plan) {
 const h=history(input,date,plan.zone);
 return cfProjection(h.totals,allBins(h.rows,'deliveredMin'),date,plan);
}

export function independentHourlyParts(bins,date,windows,anchor) {
 if(anchor==null||new Set(bins.map(b=>b.date)).size<3)return null;
 const weekday=wd(date);
 return windows.map(w=>{
  let weight=0;
  for(let m=0;m<1440;m+=60){
   const minutes=overlap(m,m+60,w.start,w.end);if(!minutes)continue;
   const hour=byExposureDay(bins,b=>b.start===m),same=hour.filter(b=>b.weekday===weekday);
   const sample=same.length>=3?same:hour;
   const hours=sample.reduce((n,b)=>n+b.exposure,0);
   const rate=sample.length>=3&&hours?sample.reduce((n,b)=>n+b.count,0)/hours:anchor;
   weight+=rate*minutes/60;
  }
  return {...w,weight};
 });
}

function candidateValues(totals,date,plan,fits,priorErrors=[]){
 const base=baseline(totals,date,plan.workingMin),weights=hourlyWeights(fits,date,plan,base.rate??0);
 const workWindows=windows(plan);
 const precise=workWindows.length&&Math.abs(workWindows.reduce((n,w)=>n+w.end-w.start,0)-plan.workingMin)<1;
 const legacyHours=precise&&fits.bins.length?weights.reduce((n,w)=>n+w.weight,0):null;
 if(legacyHours!=null)base.mean=legacyHours;
 const daily=dailyConfirmed(totals,date);
 const hourlyParts=precise?independentHourlyParts(fits.bins,date,workWindows,daily.anchor):null;
 const meanRate=weightsByDay=>{
  let orders=0,exposure=0;
  for(const d of daily.match){const w=weightsByDay(d);orders+=w*d.orders;exposure+=w*d.workingMin/60;}
  return exposure?orders/exposure*plan.workingMin/60:null;
 };
 const cf=cfProjection(totals,fits.bins,date,plan),correction=calibrationFactor(priorErrors,date);
 const simple=daily.match.length?daily.match.reduce((n,d)=>n+d.orders*plan.workingMin/d.workingMin,0)/daily.match.length:null;
 const means={baseline:base.mean,cf:cf.mean,hourly:hourlyParts?.reduce((n,p)=>n+p.weight,0)??null,
  simple,ewma:meanRate(d=>recency(d.date,date)),
  poisson:precise?modelMean(fits.poisson,date,plan):null,nb:precise?modelMean(fits.nb,date,plan):null,
  adaptive:cf.mean!=null&&correction.n>=6?cf.mean*correction.factor:null};
 return {base,cf,correction,weights,workWindows,hourlyParts,precise,means};
}

export function calibrationFactor(records,date){
 const earlier=records.filter(r=>r.date<date&&Number.isFinite(r.fact)&&Number.isFinite(r.cf)&&r.cf>=0);
 const same=earlier.filter(r=>wd(r.date)===wd(date));
 const sample=(same.length>=6?same:earlier).slice(-30);
 const total=sample.reduce((s,r)=>s+r.cf,0);
 const ratio=total?sample.reduce((s,r)=>s+r.fact-r.cf,0)/total:0;
 const offset=sample.length>=6?Math.max(-.2,Math.min(.2,ratio*sample.length/(sample.length+6))):0;
 return {factor:1+offset,n:sample.length,scope:same.length>=6?'weekday':'all-days'};
}

function metrics(records,key){
 const r=records.filter(r=>r[key]!=null),n=r.length;
 const abs=r.reduce((s,r)=>s+Math.abs(r.fact-r[key]),0),total=r.reduce((s,r)=>s+r.fact,0);
 return {n,mae:n?abs/n:null,wape:total?abs/total:null,bias:n?r.reduce((s,r)=>s+r.fact-r[key],0)/n:null,
  rmse:n?Math.sqrt(r.reduce((s,r)=>s+(r.fact-r[key])**2,0)/n):null};
}
function vintageDay(row){
 const marks=[row.confirmedAt,row.importedAt,...(row.revisions??[]).map(r=>r.at)]
  .map(v=>typeof v==='string'&&v?Date.parse(v):NaN).filter(Number.isFinite);
 return marks.length?Math.floor(Math.max(...marks)/DAY):null;
}
function observedBefore(row,target){
 // Use a conservative UTC cutoff; time of day cannot change midnight eligibility.
 const known=vintageDay(row);
 return row.date<target&&known!=null&&known<stamp(target)/DAY;
}
function choiceFold(d,train,raw,key,errors) {
 if(train.filter(r=>r.workConfirmed).length<3)return null;
 const fold=fitSet(raw,key);
 const {means}=candidateValues(train,d.date,{workingMin:d.workingMin,intervals:d.intervals},fold,errors);
 if(means.baseline==null)return null;
 return {date:d.date,fact:d.orders,
  ...Object.fromEntries(MODEL_CANDIDATES.map(k=>[k,means[k]==null?null:Math.round(means[k])])),
  trainCutoff:raw.at(-1)?.date??train.at(-1).date,workingMin:d.workingMin};
}
function selection(totals,rows,key){
 const results=[],vintageResults=[];
 for(const d of totals.filter(d=>d.workConfirmed).slice(-MAX_HISTORY_DAYS)){
  const train=totals.filter(r=>r.date<d.date),raw=rows.filter(r=>r.date<d.date);
  const recentErrors=results.filter(r=>r.date<d.date);
  const retro=choiceFold(d,train,raw,key+'-fold-'+d.date,recentErrors);
  if(retro)results.push(retro);
  const vintages=train.filter(r=>observedBefore(r,d.date)),rawVintages=raw.filter(r=>observedBefore(r,d.date));
  const trueFold=choiceFold(d,vintages,rawVintages,key+'-asof-'+d.date,vintageResults);
  if(trueFold)vintageResults.push(trueFold);
 }
 // CF is the declared reference model. A challenger replaces it only after
 // enough matched forecasts that were genuinely known before each target.
 let selected='cf';
 const common=vintageResults.filter(r=>['baseline','cf','simple','ewma'].every(k=>r[k]!=null));
 const stats={};
 for(const name of MODEL_CANDIDATES){
  const matched=common.filter(r=>r[name]!=null&&r[selected]!=null);
  const m=metrics(matched,name),other=metrics(matched,selected);
  stats[name]={...metrics(results,name),comparisonN:m.n,comparedWith:selected,matchedMAE:m.mae,matchedOtherMAE:other.mae};
  if(m.n>=6&&m.mae<other.mae*.95)selected=name;
 }
 return {selected,stats,results,vintageResults,
  method:'walk-forward; promotion requires matched folds with revisions known as of target; retrospective rows are diagnostic'};
}
function median(values){
 if(!values.length)return null;
 const x=values.sort((a,b)=>a-b),mid=Math.floor(x.length/2);
 return x.length%2?x[mid]:(x[mid-1]+x[mid])/2;
}

/** Analysis only: operational observations do not become features without validation. */
export function orderProcessFacts(input,date,zone=''){
 const h=history(input,date,zone);
 const rates=Array.from({length:24},(_,hour)=>({hour,accepted:0,completed:0,busyMinutes:0,onlineMinutes:0}));
 const durations=[],waits=[];
 let paired=0,multiple=0,completeDays=0;
 for(const d of h.rows){
  const spans=windows(d);
  if(!spans.length||!d.workConfirmed||!d.ordersConfirmed||d.orderEvidence?.length!==d.orders)continue;
  const pairs=d.orderEvidence.filter(o=>o.confirmed).map(o=>({
   start:eventTime(o,'acceptedMin'),end:eventTime(o,'deliveredMin')
  }));
  if(pairs.length!==d.orders||pairs.some(p=>p.start==null||p.end==null||p.end<=p.start))continue;
  pairs.sort((a,b)=>a.start-b.start);
  completeDays++;
  let furthest=-Infinity;
  for(let i=0;i<pairs.length;i++){
   const pair=pairs[i];durations.push(pair.end-pair.start);paired++;
   if(pair.start<furthest||pairs[i+1]?.start<pair.end)multiple++;
   furthest=Math.max(furthest,pair.end);
   const started=Math.floor(pair.start/60),ended=Math.floor(pair.end/60);
   if(rates[started]&&spans.some(w=>pair.start>=w.start&&pair.start<w.end))rates[started].accepted++;
   if(rates[ended]&&spans.some(w=>pair.end>=w.start&&pair.end<w.end))rates[ended].completed++;
  }
  const busy=union(pairs);
  for(const w of spans){
   let end=w.start;
   for(const p of busy){
    const l=Math.max(w.start,p.start),r=Math.min(w.end,p.end);
    if(l>=r)continue;
    if(l>end)waits.push(l-end);
    end=Math.max(end,r);
   }
   if(end<w.end)waits.push(w.end-end);
  }
  for(const row of rates){
   const start=row.hour*60,end=start+60;
   for(const w of spans){
    const l=Math.max(w.start,start),r=Math.min(w.end,end);
    if(l>=r)continue;
    row.onlineMinutes+=r-l;
    row.busyMinutes+=busy.reduce((n,b)=>n+overlap(l,r,b.start,b.end),0);
   }
  }
 }
 const week=offset=>{
  const min=stamp(date)-(offset+7)*DAY,max=stamp(date)-offset*DAY;
  const rows=h.totals.filter(d=>d.workConfirmed&&stamp(d.date)>=min&&stamp(d.date)<max);
  const minutes=rows.reduce((n,d)=>n+d.workingMin,0);
  return {days:rows.length,ordersPerHour:minutes?rows.reduce((n,d)=>n+d.orders,0)*60/minutes:null};
 };
 return {completeDays,paired,multiOrderShare:paired?multiple/paired:null,medianDeliveryMin:median(durations),
  medianWaitMin:median(waits),recentWeek:week(0),previousWeek:week(7),
  hours:rates.map(r=>({...r,acceptedRate:r.onlineMinutes?r.accepted*60/r.onlineMinutes:null,
   completedRate:r.onlineMinutes?r.completed*60/r.onlineMinutes:null,
   utilization:r.onlineMinutes?r.busyMinutes/r.onlineMinutes:null}))};
}

export function prepareCountModel(input,date,zone=''){
 const h=history(input,date,zone);if(models.has(h.key))return models.get(h.key);
 const fits=fitSet(h.rows,h.key),choice=selection(h.totals,h.rows,h.key);
 return remember(models,h.key,{config:COUNT_CONFIG,key:h.key,zone,cutoff:h.rows.at(-1)?.date??null,fits,choice,process:orderProcessFacts(input,date,zone)});
}
export function exportCountModels(){return [...models.values()];}
const validCountDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(stamp(d));
const nonnegativeCount=n=>Number.isFinite(n)&&n>=0;
function validCountBin(b) {
 return Boolean(b&&validCountDate(b.date)&&Number.isInteger(b.weekday)&&b.weekday>=0&&b.weekday<=6
  &&Number.isInteger(b.hour)&&b.hour>=0&&b.hour<=23&&Number.isInteger(b.start)&&b.start>=0&&b.start<1440
  &&Number.isFinite(b.exposure)&&b.exposure>0&&b.exposure<=1&&Number.isInteger(b.count)&&b.count>=0&&b.confirmed===true);
}
function validChoiceResult(r) {
 return Boolean(r&&validCountDate(r.date)&&nonnegativeCount(r.fact)&&nonnegativeCount(r.baseline)
  &&MODEL_CANDIDATES.every(k=>r[k]==null||nonnegativeCount(r[k])));
}
function validModelFit(f) {
 return !f||(Array.isArray(f.beta)&&f.beta.length===32
  &&!f.beta.some(b=>!Number.isFinite(b)||Math.abs(b)>12)
  &&nonnegativeCount(f.alpha)&&nonnegativeCount(f.dispersion)&&nonnegativeCount(f.estimatedAlpha));
}
function validCountValidation(q) {
 if(!Number.isInteger(q.n)||q.n<0||q.n>90||!Array.isArray(q.results)||q.results.length>90)return false;
 if(q.results.some(r=>!r||!validCountDate(r.date)||!nonnegativeCount(r.fact)||!nonnegativeCount(r.predicted)
  ||!nonnegativeCount(r.baseline)||!Number.isFinite(r.error)||typeof r.covered!=='boolean'))return false;
 return ['mae','wape','bias','smape','rmse','baselineMAE','coverage'].every(k=>q[k]==null||Number.isFinite(q[k]));
}
export function validCountModel(a){
 if(a?.config!==COUNT_CONFIG||typeof a.key!=='string'||!a.fits||!a.choice||!MODEL_CANDIDATES.includes(a.choice.selected))return false;
 if(!Array.isArray(a.fits.bins)||a.fits.bins.length>5000||!Array.isArray(a.fits.hourly)||a.fits.hourly.length>5000||!Array.isArray(a.choice.results)||a.choice.results.length>90)return false;
 if(![30,60].includes(a.fits.step)||![null,'deliveredMin','acceptedMin','visibleMin'].includes(a.fits.timeKind))return false;
 if([...a.fits.bins,...a.fits.hourly].some(b=>!validCountBin(b)))return false;
 if(a.choice.results.some(r=>!validChoiceResult(r)))return false;
 if(a.choice.vintageResults!=null&&(!Array.isArray(a.choice.vintageResults)||a.choice.vintageResults.length>90||a.choice.vintageResults.some(r=>!validChoiceResult(r))))return false;
 if(!validModelFit(a.fits.poisson)||!validModelFit(a.fits.nb))return false;
 if(a.validation&&!validCountValidation(a.validation))return false;
 return true;
}
export function installCountModels(artifacts){for(const a of artifacts??[]){
 if(!validCountModel(a))continue;
 remember(models,a.key,a);remember(fitsCache,a.key,a.fits);
}}
function countBand(mean,base,choice,fit){
 const residual=choice.results.filter(r=>r[choice.selected]!=null&&r[choice.selected]>0).map(r=>(r.fact-r[choice.selected])/Math.sqrt(r[choice.selected])).sort((a,b)=>a-b);
 const alpha=Math.max(fit?.alpha??0,1/Math.max(.5,base.count+.5)),predictiveMean=mean===0?.5*base.targetHours/Math.max(.01,base.hours):mean,variance=predictiveMean+alpha*predictiveMean*predictiveMean;
 if(residual.length>=20){const q=p=>residual[Math.min(residual.length-1,Math.floor((residual.length-1)*p))];return {lower:Math.max(0,Math.floor(mean+Math.min(0,q(.05))*Math.sqrt(Math.max(1,mean)))),upper:Math.max(Math.round(mean),Math.ceil(mean+Math.max(0,q(.95))*Math.sqrt(Math.max(1,mean)))),bandMethod:'walk-forward residual quantiles',coverageTarget:.9};}
 // Gamma-Poisson posterior predictive. Normal tail approximation only for large means.
 const r=1/alpha,p=r/(r+predictiveMean);let mass=Math.pow(p,r),cdf=mass,lower=0,upper=0;
 if(predictiveMean>200||!Number.isFinite(mass)||mass===0)return {lower:Math.max(0,Math.floor(predictiveMean-1.64485362695147*Math.sqrt(Math.max(1,variance)))),upper:Math.ceil(predictiveMean+1.64485362695147*Math.sqrt(Math.max(1,variance))),bandMethod:'gamma-poisson predictive (large mean approximation)',coverageTarget:.9};
 const cap=Math.ceil(predictiveMean+12*Math.sqrt(Math.max(1,variance))+100);let lowFound=cdf>=.05;
 for(let k=1;k<=cap;k++){mass*=((k-1+r)/k)*(1-p);cdf+=mass;if(!lowFound&&cdf>=.05){lower=k;lowFound=true;}if(cdf>=.95){upper=k;break;}upper=k;}
 return {lower:Math.min(Math.round(mean),lower),upper:Math.max(Math.round(mean),upper),bandMethod:'gamma-poisson predictive',coverageTarget:.9};
}
function allocateForecastIntervals(parts, forecast) {
 const total = parts.reduce((sum, part) => sum + part.weight, 0);
 let cumulative = 0;
 return parts.map(part => {
  const before = cumulative;
  cumulative += total ? part.weight / total : 0;
  const central = Math.round(forecast.central * cumulative) - Math.round(forecast.central * before);
  const fraction = total ? part.weight / total : 0;
  return {
   start: part.start,
   end: part.end,
   central,
   lower: Math.min(central, Math.floor(forecast.lower * fraction)),
   upper: Math.max(central, Math.ceil(forecast.upper * fraction))
  };
 });
}

function insufficientCountForecast(meta,reason,preparing=false,selectedModel='baseline'){
 const result={...meta,central:null,lower:null,upper:null,confidence:'insufficient',baseline:null,reasons:[reason]};
 if(selectedModel!==undefined)result.selectedModel=selectedModel;
 if(preparing)result.preparing=true;
 return result;
}
function countForecastTotals(historyTotals,bins){
 const partialOnly=!historyTotals.length;
 if(!partialOnly)return {totals:historyTotals,partialOnly};
 const byDate=new Map();
 for(const b of bins){
  const row=byDate.get(b.date)??{date:b.date,orders:0,workingMin:0,workConfirmed:true};
  row.orders+=b.count;row.workingMin+=b.exposure*60;byDate.set(b.date,row);
 }
 return {totals:[...byDate.values()],partialOnly};
}
function countForecastAssessment(base,fits,partialOnly,precise,assumption){
 const low=partialOnly||base.n<5||base.reconstructed>0||!precise||!!assumption;
 const confidence=low?'low':base.n<15?'limited':'moderate';
 const reasons=[
  base.n>=3?'Личная история с учётом дня недели и свежести':'Мало сопоставимых наблюдений',
  base.reconstructed?`${base.reconstructed} реконструкций в baseline с весом0,3; не подтверждённые часы`:'Подтверждённая экспозиция',
  fits.timeKind?`Единый тип времени: ${fits.timeKind}; интервалы${fits.step}мин`:'Недостаточно данных для почасового профиля',
  precise?'Личные паузы исключены':'Время суток неизвестно; только дневная оценка'
 ];
 return {confidence,reasons};
}
function countForecastWithArtifact(h,date,plan,meta,workingMin,artifact){
 const fits=artifact.fits,choice=artifact.choice;
 const {totals,partialOnly}=countForecastTotals(h.totals,fits.bins);
 if(!totals.length)return insufficientCountForecast(meta,'Не хватает истории с известной работой');
 const evidence=new Map((choice.vintageResults??[]).map(r=>[r.date,r]));
 for(const r of plan.calibrationHistory??[]) if(r.date<date) evidence.set(r.date,r);
 const {base,weights,workWindows,hourlyParts,precise,cf,correction,means:alternatives}=candidateValues(totals,date,plan,fits,
  [...evidence.values()].sort((a,b)=>a.date.localeCompare(b.date)));
 const selected=alternatives[choice.selected]!=null?choice.selected:'baseline';
 const mean=alternatives[selected], fit=selected==='poisson'?fits.poisson:selected==='nb'?fits.nb:null;
 if(!Number.isFinite(mean)||mean>1000000)
  return insufficientCountForecast(meta,'Проверьте длительность работы и аномальные итоги истории',false,undefined);
 const usedChoice={...choice,selected};
 const b={central:Math.round(mean),...countBand(mean,base,usedChoice,fit)};
 const parts=fit?workWindows.map(w=>({...w,weight:modelMean(fit,date,{intervals:[{...w,state:'WORK'}]})}))
   :['cf','adaptive'].includes(selected)?cf.parts
   :selected==='hourly'?hourlyParts
   :['simple','ewma'].includes(selected)?workWindows.map(w=>({...w,weight:w.end-w.start}))
   :weights;
 const intervalForecasts=precise?allocateForecastIntervals(parts,b):[];
 const assessment=countForecastAssessment(base,fits,partialOnly,precise,plan.assumption);
 const names={baseline:'weighted-count-baseline',cf:CF_BASELINE_DOW_HOUR,hourly:'hourly-confirmed-exposure',
  simple:'comparable-days-average',ewma:'exponential-exposure',adaptive:'adaptive-cf'};
 const selectedModel=fit?.type??names[selected];
 return {...meta,...b,intervalForecasts,confidence:assessment.confidence,baseline:Math.round(base.mean),comparableN:base.n,
  reasons:assessment.reasons,selectedModel,fit:fit??fits.poisson,timeKind:fits.timeKind,selection:{...choice,selected,results:undefined,vintageResults:undefined},
  features:['exposure','weekday','recency',...(fits.bins.length?['hourly completed orders']:[])],
  uncalibratedCentral:cf.mean==null?null:Math.round(cf.mean),
  coefficients:{cfComparableWeights:cf.weights,...(selected==='adaptive'?{adaptive:correction}:{})},
  estimatedExposureN:base.reconstructed};
}
export function countForecast(input,date,plan){
 const h=history(input,date,plan.zone),workingMin=plan.workingMin,cutoff=new Date(stamp(date)-DAY).toISOString().slice(0,10);
 const meta={comparableN:h.totals.length,modelVersion:plan.modelVersion,trainingCutoff:cutoff,sourceHash:h.key,workingMin,intervalForecasts:[]};
 if(workingMin===0)return {...meta,central:0,lower:0,upper:0,confidence:'rest',baseline:0,reasons:['День отдыха'],selectedModel:'baseline'};
 if(workingMin==null)return insufficientCountForecast(meta,'Укажите рабочие интервалы');
 if(!h.rows.length)return insufficientCountForecast(meta,'Не хватает истории с известной работой');
 const artifact=models.get(h.key)??(trainingEnabled?prepareCountModel(input,date,plan.zone):null);
 if(!artifact)return insufficientCountForecast(meta,'Модель готовится по сохранённой истории',true,undefined);
 // Reconstructed day lengths may support an anchored baseline, but cannot establish
 // a personal order rate on their own. Confirmed sub-windows provide that anchor too.
 if(!h.totals.some(d=>d.workConfirmed)&&!artifact.fits.bins.length)
  return insufficientCountForecast(meta,'Не хватает подтверждённого рабочего времени');
 return countForecastWithArtifact(h,date,plan,meta,workingMin,artifact);
}
export function validateCounts(input,cutoff,modelVersion,zone=''){
 const cached=models.get(history(input,cutoff,zone).key);if(cached?.validation)return cached.validation;
 if(!trainingEnabled)return {n:0,mae:null,wape:null,bias:null,smape:null,baselineMAE:null,coverage:null,results:[],preparing:true,method:'validation pending'};
 const rows=history(input,cutoff,zone).totals,results=[];
 for(const d of rows.filter(d=>d.workConfirmed).slice(-90)){
  const p=countForecast(input,d.date,{workingMin:d.workingMin,intervals:d.intervals,zone:d.zone,modelVersion});if(p.central==null||p.comparableN<3)continue;
  results.push({date:d.date,fact:d.orders,predicted:p.central,baseline:p.baseline,error:d.orders-p.central,covered:d.orders>=p.lower&&d.orders<=p.upper,trainCutoff:p.trainingCutoff,model:p.selectedModel});
 }
 const n=results.length,total=results.reduce((s,r)=>s+r.fact,0);return {n,mae:n?results.reduce((s,r)=>s+Math.abs(r.error),0)/n:null,wape:total?results.reduce((s,r)=>s+Math.abs(r.error),0)/total:null,bias:n?results.reduce((s,r)=>s+r.error,0)/n:null,smape:n?results.reduce((s,r)=>s+(r.fact+r.predicted?2*Math.abs(r.error)/(r.fact+r.predicted):0),0)/n:null,rmse:n?Math.sqrt(results.reduce((s,r)=>s+r.error**2,0)/n):null,baselineMAE:n?results.reduce((s,r)=>s+Math.abs(r.baseline-r.fact),0)/n:null,coverage:n?results.filter(r=>r.covered).length/n:null,results,method:'walk-forward; confirmed held-out days; nested selection only earlier dates; scenarios excluded'};
}
