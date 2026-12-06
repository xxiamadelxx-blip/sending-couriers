// Local count model. One fitted artifact per immutable facts/cutoff/zone, never per plan.
import { CF_BASELINE_DOW_HOUR, cfBaselineDowHour, calibrationBias } from './forecast-adaptive.mjs';
export const COUNT_CONFIG='hourly-count-6';
const DAY=86400000,stamp=d=>Date.parse(d+'T00:00:00Z'),wd=d=>(new Date(stamp(d)).getUTCDay()+6)%7;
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
function index(input){let result=indexes.get(input);if(result)return result;const days=(Array.isArray(input)?input:Object.values(input)).slice().sort((a,b)=>a.date.localeCompare(b.date));result={days,signatures:new Map(days.map(d=>[d,hash([d.date,d.revision,d.orders,d.ordersConfirmed,d.completed,d.workingMin,d.workConfirmed,d.estimatedExposureJustified,d.orderEvidence,d.intervals,d.estimatedIntervals,d.exposureBlocks,d.conflicts,d.sourceConflicts,d.fieldSources,d.zone])]))};indexes.set(input,result);return result;}
function good(d){return !d.conflicts?.length&&!d.sourceConflicts?.length&&!Object.values(d.fieldSources??{}).some(s=>s.status==='CONFLICT');}
function history(input,date,zone=''){
 const idx=index(input),rows=idx.days.filter(d=>d.date<date&&d.completed&&good(d)&&(!zone||d.zone===zone)).slice(-90);
 return {rows,key:COUNT_CONFIG+'-'+hash([date,zone,rows.map(d=>idx.signatures.get(d))]),totals:rows.filter(d=>d.ordersConfirmed&&d.orders!=null&&d.workingMin>0&&(d.workConfirmed||d.estimatedExposureJustified))};
}
function baseline(rows,date,minutes){
 const same=rows.filter(d=>wd(d.date)===wd(date)),sample=(same.length>=3?same:rows).slice(-56);let count=0,hours=0;
 for(const d of sample){const w=recency(d.date,date)*(d.workConfirmed?1:.3);count+=w*d.orders;hours+=w*d.workingMin/60;}
 const rate=hours?count/hours:null;return {mean:rate==null?null:rate*minutes/60,rate,n:sample.length,sample,reconstructed:sample.filter(d=>!d.workConfirmed).length,count,hours,targetHours:minutes/60};
}
function union(ranges){const out=[];for(const i of ranges.slice().sort((a,b)=>a.start-b.start)){if(out.length&&i.start<=out.at(-1).end)out.at(-1).end=Math.max(out.at(-1).end,i.end);else out.push({start:i.start,end:i.end});}return out;}
const windows=plan=>union((plan.intervals??[]).filter(i=>i.state==='WORK'));
const eventTime=(o,kind)=>o?.confirmed===true&&(!o.fieldSources?.[kind]?.status||o.fieldSources[kind].status==='CONFIRMED')
 &&Number.isInteger(o[kind])?o[kind]:null;
export function exposureBins(d,kind='deliveredMin',step=60){
 if(!good(d)||!d.workConfirmed||!d.ordersConfirmed||d.orders==null)return [];
 const spans=windows(d);if(!spans.length||d.orderEvidence.length!==d.orders)return [];
 const times=d.orderEvidence.map(o=>eventTime(o,kind));
 if(times.some(t=>t==null||!spans.some(w=>t>=w.start&&t<w.end)))return [];
 const out=[];for(let start=0;start<1440;start+=step)for(const [windowIndex,w] of spans.entries()){
  const left=Math.max(start,w.start),right=Math.min(start+step,w.end),exposure=Math.max(0,right-left)/60;
  if(exposure>0)out.push({date:d.date,weekday:wd(d.date),hour:Math.floor(start/60),start,exposure,
   count:times.filter(t=>t>=left&&t<right).length,windowIndex,confirmed:true,timeKind:kind});
 }return out;
}
function allBins(rows,kind,step=60){return rows.flatMap(d=>{
 const full=exposureBins(d,kind,step);if(full.length)return full;
 return (d.exposureBlocks??[]).flatMap((b,windowIndex)=>{
  if(!good(d)||b.status!=='CONFIRMED'||b.orders==null||b.state!=='WORK')return [];
  const events=d.orderEvidence.filter(o=>{const t=eventTime(o,kind);return t!=null&&t>=b.start&&t<b.end;});
  if(events.length!==b.orders)return [];
  return exposureBins({...d,workConfirmed:true,ordersConfirmed:true,intervals:[b],orders:b.orders,orderEvidence:events},kind,step).map(row=>({...row,windowIndex}));
 });});}
const workMinutes=spans=>spans.reduce((sum,row)=>sum+row.end-row.start,0);
const inWork=(minute,spans)=>Number.isInteger(minute)&&minute>=0&&minute<1440&&spans.some(span=>minute>=span.start&&minute<span.end);
const median=values=>{
 if(!values.length)return null;
 const sorted=values.slice().sort((a,b)=>a-b),mid=Math.floor(sorted.length/2);
 return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
};
function verifiedWorkDay(day){
 if(!day?.completed||!day.ordersConfirmed||!Number.isInteger(day.orders)||day.orders<0||!day.workConfirmed||!good(day))return null;
 const spans=windows(day),minutes=workMinutes(spans);
 return spans.length&&minutes>0?{day,spans,minutes}:null;
}
function uniqueOrders(day){
 const rows=Array.isArray(day.orderEvidence)?day.orderEvidence:[];
 if(rows.length!==day.orders)return null;
 const ids=new Set();
 for(const row of rows){if(typeof row?.id!=='string'||!row.id||ids.has(row.id)||row.confirmed!==true)return null;ids.add(row.id);}
 return rows;
}
function clippedBusyRanges(rows,spans){
 const clipped=[];
 for(const row of rows){
  const start=eventTime(row,'acceptedMin'),end=eventTime(row,'deliveredMin');
  if(start==null||end==null||end<=start||end-start>1440||!inWork(start,spans))return null;
  for(const span of spans){const left=Math.max(start,span.start),right=Math.min(end,span.end);if(left<right)clipped.push([left,right]);}
 }
 clipped.sort((a,b)=>a[0]-b[0]);const out=[];
 for(const range of clipped){const active=out.at(-1);if(active&&range[0]<=active[1])active[1]=Math.max(active[1],range[1]);else out.push(range.slice());}
 return out;
}
/** Confirmed-only descriptive rates. These do not change the order-count forecast. */
export function orderProcessDiagnostics(input,date){
 const all=(Array.isArray(input)?input:Object.values(input??{})).filter(day=>day?.date<date),daily=all.map(verifiedWorkDay).filter(Boolean);
 const arrivals=[],completions=[],durations=[],interarrivals=[],waits=[],workloads=[],evidenceDays=[];
 for(const row of daily){
  const {day,spans,minutes}=row,orders=uniqueOrders(day);
  if(orders){
   evidenceDays.push({day,orders});
   const accepted=orders.map(order=>eventTime(order,'acceptedMin'));
   const delivered=orders.map(order=>eventTime(order,'deliveredMin'));
   if(accepted.every(value=>inWork(value,spans)))arrivals.push({orders:accepted.length,minutes});
   if(delivered.every(value=>inWork(value,spans)))completions.push({orders:delivered.length,minutes});
   if(accepted.every(value=>inWork(value,spans))){
    const sorted=accepted.slice().sort((a,b)=>a-b);
    for(let i=1;i<sorted.length;i++)interarrivals.push(spans.reduce((sum,span)=>sum+overlap(sorted[i-1],sorted[i],span.start,span.end),0));
   }
   const busyRanges=clippedBusyRanges(orders,spans);
   if(busyRanges){
    const busy=busyRanges.reduce((sum,range)=>sum+range[1]-range[0],0);workloads.push({minutes,busy});
    for(const span of spans){const within=busyRanges.filter(range=>range[0]>=span.start&&range[1]<=span.end);
     for(let i=1;i<within.length;i++){const gap=within[i][0]-within[i-1][1];if(gap>0)waits.push(gap);}}
   }
  }
  for(const order of day.orderEvidence??[]){
   const start=eventTime(order,'acceptedMin'),end=eventTime(order,'deliveredMin');
   if(start!=null&&end!=null&&start<1440&&inWork(start,spans)&&end>start&&end-start<=1440)durations.push(end-start);
  }
 }
 const rate=rows=>{const minutes=rows.reduce((sum,row)=>sum+row.minutes,0),orders=rows.reduce((sum,row)=>sum+row.orders,0);
  return {orders,workHours:minutes/60,rate:minutes?orders*60/minutes:null,days:rows.length};};
 const workMin=workloads.reduce((sum,row)=>sum+row.minutes,0),busyMin=workloads.reduce((sum,row)=>sum+row.busy,0);
 const tagged=new Map();let totalEvidenceOrders=0;
 for(const {day,orders} of evidenceDays){
  totalEvidenceOrders+=orders.length;
  for(const order of orders)if(typeof order.multiOrderId==='string'&&order.multiOrderId.trim()){
   const key=`${day.date}:${order.multiOrderId.trim()}`,group=tagged.get(key)??{orders:0};group.orders++;tagged.set(key,group);
  }
 }
 const taggedOrders=[...tagged.values()].reduce((sum,group)=>sum+group.orders,0),multiGroups=[...tagged.values()].filter(group=>group.orders>1);
 const multiOrders=multiGroups.reduce((sum,group)=>sum+group.orders,0);
 const targetStamp=stamp(date),weekRate=(start,end)=>{
  const rows=daily.filter(row=>stamp(row.day.date)>=start&&stamp(row.day.date)<end),minutes=rows.reduce((sum,row)=>sum+row.minutes,0),orders=rows.reduce((sum,row)=>sum+row.day.orders,0);
  return {days:rows.length,rate:minutes?orders*60/minutes:null};
 };
 const recent=weekRate(targetStamp-7*DAY,targetStamp),previous=weekRate(targetStamp-14*DAY,targetStamp-7*DAY);
 return {
  arrival:rate(arrivals),completion:rate(completions),
  duration:{n:durations.length,meanMin:durations.length?durations.reduce((sum,value)=>sum+value,0)/durations.length:null,medianMin:median(durations)},
  interarrival:{n:interarrivals.length,medianMin:median(interarrivals)},wait:{n:waits.length,medianMin:median(waits)},
  workload:{days:workloads.length,workMin,busyMin:workloads.length?busyMin:null,idleMin:workloads.length?Math.max(0,workMin-busyMin):null,load:workMin?busyMin/workMin:null},
  multiOrder:{taggedOrders,multiOrders,groups:multiGroups.length,coverage:totalEvidenceOrders?taggedOrders/totalEvidenceOrders:null,share:taggedOrders?multiOrders/taggedOrders:null},
  weeklyTrend:{recentDays:recent.days,previousDays:previous.days,recentRate:recent.rate,previousRate:previous.rate,
   changePerHour:recent.rate==null||previous.rate==null?null:recent.rate-previous.rate},
 };
}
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
function fitSet(rows,targetDate){
 const fitKey=history(rows,targetDate).key;if(fitsCache.has(fitKey))return fitsCache.get(fitKey);
 const bins=allBins(rows,'deliveredMin'),arrivalBins=allBins(rows,'acceptedMin'),visibleBins=allBins(rows,'visibleMin');
 // Arrival and visible times are kept separate; only confirmed completion
 // events may fit a model whose target is the app's completed-order count.
 const chosen={kind:new Set(bins.map(b=>b.date)).size? 'deliveredMin':null,bins};
 const poisson=fitPoisson(bins,targetDate);
 const nb=poisson&&poisson.days>=28&&poisson.observations>=200&&poisson.dispersion>1.3&&poisson.estimatedAlpha>.05?fitPoisson(bins,targetDate,poisson.estimatedAlpha):null;
 const step=new Set(bins.map(b=>b.date)).size>=28?30:60,hourly=step===30?allBins(rows,chosen.kind,30):bins;
 return remember(fitsCache,fitKey,{bins,arrivalBins,visibleBins,processDiagnostics:orderProcessDiagnostics(rows,targetDate),poisson,nb,step,hourly,timeKind:chosen.kind});
}
function modelMean(fit,date,plan){const list=windows(plan);if(!fit||!list.length)return null;return list.reduce((n,w)=>{let sum=0;for(let h=0;h<24;h++)sum+=overlap(w.start,w.end,h*60,h*60+60)/60*Math.exp(fit.beta[0]+fit.beta[1+wd(date)]+fit.beta[8+h]);return n+sum;},0);}
function hourlyWeights(fits,date,plan,rate){
 const parts=windows(plan),usable=fits.hourly;if(new Set(usable.map(b=>b.date)).size<3)return parts.map(w=>({...w,weight:(w.end-w.start)*rate/60}));
 return parts.map(w=>{let weight=0;for(let m=0;m<1440;m+=fits.step){const exposure=overlap(w.start,w.end,m,m+fits.step)/60;if(!exposure)continue;
  const pool=usable.filter(b=>b.start===m),same=pool.filter(b=>b.weekday===wd(date)),sample=new Set(same.map(b=>b.date)).size>=3?same:pool;
  let y=rate*6,e=6;for(const b of sample){const rw=recency(b.date,date);y+=rw*b.count;e+=rw*b.exposure;}weight+=exposure*y/e;
 }return {...w,weight};});
}
function pooledMean(rows,date,minutes,mode='simple'){
 const eligible=rows.filter(d=>d.date<date),same=eligible.filter(d=>wd(d.date)===wd(date));
 const sample=mode==='exponential'?eligible:(same.length>=3?same:eligible);
 let count=0,hours=0;
 for(const d of sample){const weight=(d.workConfirmed?1:.3)*(mode==='exponential'?recency(d.date,date):1);count+=weight*d.orders;hours+=weight*d.workingMin/60;}
 return hours?count/hours*minutes/60:null;
}
function candidates(totals,rows,date,plan){
 const base=baseline(totals,date,plan.workingMin),fits=fitSet(rows,date),weights=hourlyWeights(fits,date,plan,base.rate??0);
 const precise=windows(plan).length&&Math.abs(windows(plan).reduce((n,w)=>n+w.end-w.start,0)-plan.workingMin)<1;
 const hourly=weights.reduce((n,w)=>n+w.weight,0);
 const cf=precise?cfBaselineDowHour(fits.hourly,date,windows(plan),{fallbackRate:base.rate,step:fits.step}):{central:null,intervals:[]};
 return {base,fits,weights,precise,hourly,simple:pooledMean(totals,date,plan.workingMin,'simple'),
  exponential:pooledMean(totals,date,plan.workingMin,'exponential'),cf,
  poisson:modelMean(fits.poisson,date,plan),nb:modelMean(fits.nb,date,plan)};
}
function metrics(records,key){const r=records.filter(r=>r[key]!=null),n=r.length,errors=r.map(r=>r.fact-r[key]),abs=errors.reduce((s,e)=>s+Math.abs(e),0),squared=errors.reduce((s,e)=>s+e*e,0),total=r.reduce((s,r)=>s+r.fact,0);return {n,mae:n?abs/n:null,rmse:n?Math.sqrt(squared/n):null,wape:total?abs/total:null,bias:n?errors.reduce((s,e)=>s+e,0)/n:null};}
function intervalFacts(day,kind){
 if(!day||!good(day)||!day.workConfirmed||!day.ordersConfirmed||day.orders==null
     ||day.orderEvidence.length!==day.orders)return [];
 const spans=windows(day),times=day.orderEvidence.map(row=>eventTime(row,kind));
 if(!spans.length||times.some(value=>value==null||!spans.some(span=>value>=span.start&&value<span.end)))return [];
 return spans.map((span,windowIndex)=>({date:day.date,windowIndex,start:span.start,end:span.end,
  fact:times.filter(value=>value>=span.start&&value<span.end).length}));
}
function intervalCandidates(c,day,date,train,raw){
 const facts=intervalFacts(day,c.fits.timeKind);if(!facts.length||!c.precise)return [];
 const result=[];
 for(const [index,fact] of facts.entries()){
  const span={start:fact.start,end:fact.end,state:'WORK'},minutes=span.end-span.start;
  const poisson=c.fits.poisson?modelMean(c.fits.poisson,date,{intervals:[span]}):null;
  const nb=c.fits.nb?modelMean(c.fits.nb,date,{intervals:[span]}):null;
  result.push({...fact,trainCutoff:raw.at(-1)?.date??train.at(-1)?.date??null,
   baseline:Math.round(c.base.rate*minutes/60),simple:c.simple==null?null:Math.round(c.simple*(minutes/60)/Math.max(1,c.base.targetHours)),
   exponential:c.exponential==null?null:Math.round(c.exponential*(minutes/60)/Math.max(1,c.base.targetHours)),
   hourly:c.weights[index]?.weight==null?null:Math.round(c.weights[index].weight),
   [CF_BASELINE_DOW_HOUR]:c.cf.intervals[index]?.central==null?null:Math.round(c.cf.intervals[index].central),
   poisson:poisson==null?null:Math.round(poisson),nb:nb==null?null:Math.round(nb)});
 }
 return result;
}
function selection(totals,rows){
 const results=[],intervalResults=[];
 for(const d of totals.filter(d=>d.workConfirmed).slice(-90)){
  const train=totals.filter(r=>r.date<d.date),raw=rows.filter(r=>r.date<d.date);if(train.length<3)continue;
  const c=candidates(train,raw,d.date,{workingMin:d.workingMin,intervals:d.intervals});
  intervalResults.push(...intervalCandidates(c,d,d.date,train,raw));
  if(c.base.mean!=null)results.push({date:d.date,fact:d.orders,baseline:Math.round(c.base.mean),simple:c.simple==null?null:Math.round(c.simple),
   exponential:c.exponential==null?null:Math.round(c.exponential),hourly:c.precise?Math.round(c.hourly):null,
   [CF_BASELINE_DOW_HOUR]:c.precise&&c.cf.central!=null?Math.round(c.cf.central):null,
   poisson:c.poisson==null?null:Math.round(c.poisson),nb:c.nb==null?null:Math.round(c.nb),
   trainCutoff:raw.at(-1)?.date??train.at(-1).date,workingMin:d.workingMin});
 }
 let selected='baseline';const stats={baseline:metrics(results,'baseline')};
 for(const name of ['simple','exponential','hourly',CF_BASELINE_DOW_HOUR,'poisson','nb']){
  const common=results.filter(r=>r[name]!=null&&r.baseline!=null),m=metrics(common,name),b=metrics(common,'baseline');
  stats[name]={...m,baselineMAE:b.mae,comparisonN:common.length,comparedWith:'baseline'};
 }
 const eligible=Object.keys(stats).filter(name=>name!=='baseline'&&stats[name].n>=6&&stats[name].mae!=null
  &&stats[name].baselineMAE!=null&&stats[name].mae<stats[name].baselineMAE*.95)
  .sort((a,b)=>stats[a].mae-stats[b].mae);
 if(eligible.length)selected=eligible[0];
 const intervalNames=['simple','exponential','hourly',CF_BASELINE_DOW_HOUR,'poisson','nb'];
 const intervalStats={baseline:metrics(intervalResults,'baseline')};
 for(const name of intervalNames){const common=intervalResults.filter(row=>row[name]!=null&&row.baseline!=null),m=metrics(common,name),b=metrics(common,'baseline');
  intervalStats[name]={...m,baselineMAE:b.mae,comparisonN:common.length,comparisonDays:new Set(common.map(row=>row.date)).size,comparedWith:'uniform interval productivity'};}
 const intervalEligible=intervalNames.filter(name=>intervalStats[name].comparisonDays>=6&&intervalStats[name].mae!=null
  &&intervalStats[name].baselineMAE!=null&&intervalStats[name].mae<intervalStats[name].baselineMAE*.95)
  .sort((a,b)=>intervalStats[a].mae-intervalStats[b].mae);
 const intervalSelected=intervalEligible[0]??'baseline';
 return {selected,intervalSelected,stats,results,intervalStats,intervalResults,
  method:'walk-forward; train date < target; matched baseline dates; scenarios excluded',
  intervalMethod:'walk-forward by confirmed complete work window; at least 6 held-out dates; same earlier-only training'};
}
export function prepareCountModel(input,date,zone=''){
 const h=history(input,date,zone);if(models.has(h.key))return models.get(h.key);
 const fits=fitSet(h.rows,date),choice=selection(h.totals,h.rows);
 return remember(models,h.key,{config:COUNT_CONFIG,key:h.key,zone,targetDate:date,cutoff:h.rows.at(-1)?.date??null,fits,choice});
}
export function exportCountModels(){return [...models.values()];}
const validCountDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(stamp(d));
const nonnegativeCount=n=>Number.isFinite(n)&&n>=0;
function validCountBin(b) {
 return Boolean(b&&validCountDate(b.date)&&Number.isInteger(b.weekday)&&b.weekday>=0&&b.weekday<=6
  &&Number.isInteger(b.hour)&&b.hour>=0&&b.hour<=23&&Number.isInteger(b.start)&&b.start>=0&&b.start<1440
  &&(b.windowIndex==null||Number.isInteger(b.windowIndex)&&b.windowIndex>=0&&b.windowIndex<=20)
  &&Number.isFinite(b.exposure)&&b.exposure>0&&b.exposure<=1&&Number.isInteger(b.count)&&b.count>=0&&b.confirmed===true);
}
function validChoiceResult(r) {
 return Boolean(r&&validCountDate(r.date)&&nonnegativeCount(r.fact)&&nonnegativeCount(r.baseline)
  &&['simple','exponential','hourly',CF_BASELINE_DOW_HOUR,'poisson','nb'].every(k=>r[k]==null||nonnegativeCount(r[k])));
}
function validIntervalChoiceResult(r) {
 return Boolean(r&&validCountDate(r.date)&&Number.isInteger(r.windowIndex)&&r.windowIndex>=0&&r.windowIndex<=20
  &&Number.isInteger(r.start)&&r.start>=0&&r.start<1440&&Number.isInteger(r.end)&&r.end>r.start&&r.end<=1440
  &&nonnegativeCount(r.fact)&&nonnegativeCount(r.baseline)
  &&['simple','exponential','hourly',CF_BASELINE_DOW_HOUR,'poisson','nb'].every(k=>r[k]==null||nonnegativeCount(r[k])));
}
function validModelFit(f) {
 return !f||(Array.isArray(f.beta)&&f.beta.length===32
  &&!f.beta.some(b=>!Number.isFinite(b)||Math.abs(b)>12)
  &&nonnegativeCount(f.alpha)&&nonnegativeCount(f.dispersion)&&nonnegativeCount(f.estimatedAlpha));
}
function validProcessDiagnostics(s){
 const integer=n=>Number.isInteger(n)&&n>=0,number=n=>n==null||Number.isFinite(n)&&n>=0,ratio=n=>n==null||Number.isFinite(n)&&n>=0&&n<=1;
 const rateRow=row=>row&&integer(row.orders)&&number(row.workHours)&&number(row.rate)&&integer(row.days);
 return Boolean(s&&rateRow(s.arrival)&&rateRow(s.completion)
  &&s.duration&&integer(s.duration.n)&&number(s.duration.meanMin)&&number(s.duration.medianMin)
  &&s.interarrival&&integer(s.interarrival.n)&&number(s.interarrival.medianMin)
  &&s.wait&&integer(s.wait.n)&&number(s.wait.medianMin)
  &&s.workload&&integer(s.workload.days)&&number(s.workload.workMin)&&number(s.workload.busyMin)
  &&number(s.workload.idleMin)&&ratio(s.workload.load)
  &&s.multiOrder&&integer(s.multiOrder.taggedOrders)&&integer(s.multiOrder.multiOrders)
  &&integer(s.multiOrder.groups)&&s.multiOrder.multiOrders<=s.multiOrder.taggedOrders
  &&ratio(s.multiOrder.coverage)&&ratio(s.multiOrder.share)
  &&s.weeklyTrend&&integer(s.weeklyTrend.recentDays)&&integer(s.weeklyTrend.previousDays)
  &&number(s.weeklyTrend.recentRate)&&number(s.weeklyTrend.previousRate)
  &&(s.weeklyTrend.changePerHour==null||Number.isFinite(s.weeklyTrend.changePerHour)));
}
function validCountValidation(q) {
 if(!Number.isInteger(q.n)||q.n<0||q.n>90||!Array.isArray(q.results)||q.results.length>90)return false;
 if(q.results.some(r=>!r||!validCountDate(r.date)||!nonnegativeCount(r.fact)||!nonnegativeCount(r.predicted)
  ||!nonnegativeCount(r.baseline)||!Number.isFinite(r.error)||typeof r.covered!=='boolean'))return false;
 return ['mae','rmse','wape','bias','smape','baselineMAE','coverage'].every(k=>q[k]==null||Number.isFinite(q[k]));
}
export function validCountModel(a){
 if(a?.config!==COUNT_CONFIG||typeof a.key!=='string'||!a.fits||!a.choice||!['baseline','simple','exponential','hourly',CF_BASELINE_DOW_HOUR,'poisson','nb'].includes(a.choice.selected))return false;
 if(a.choice.intervalSelected!=null&&!['baseline','simple','exponential','hourly',CF_BASELINE_DOW_HOUR,'poisson','nb'].includes(a.choice.intervalSelected))return false;
 if(!Array.isArray(a.fits.bins)||a.fits.bins.length>5000||!Array.isArray(a.fits.hourly)||a.fits.hourly.length>5000||!Array.isArray(a.choice.results)||a.choice.results.length>90)return false;
 if(a.choice.intervalResults!=null&&(!Array.isArray(a.choice.intervalResults)||a.choice.intervalResults.length>1800||a.choice.intervalResults.some(r=>!validIntervalChoiceResult(r))))return false;
 if(![30,60].includes(a.fits.step)||![null,'deliveredMin'].includes(a.fits.timeKind))return false;
 if(!Array.isArray(a.fits.arrivalBins)||a.fits.arrivalBins.length>5000
  ||!Array.isArray(a.fits.visibleBins)||a.fits.visibleBins.length>5000)return false;
 if(a.fits.processDiagnostics!=null&&!validProcessDiagnostics(a.fits.processDiagnostics))return false;
 if([...a.fits.bins,...a.fits.hourly,...a.fits.arrivalBins,...a.fits.visibleBins].some(b=>!validCountBin(b)))return false;
 if(a.choice.results.some(r=>!validChoiceResult(r)))return false;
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
function countForecastWithArtifact(h,date,plan,meta,workingMin,artifact,{captureInputs=false}={}){
 const fits=artifact.fits,choice=artifact.choice;
 const {totals,partialOnly}=countForecastTotals(h.totals,fits.bins);
 if(!totals.length)return insufficientCountForecast(meta,'Не хватает истории с известной работой');
 const base=baseline(totals,date,workingMin),weights=hourlyWeights(fits,date,plan,base.rate),workWindows=windows(plan);
 const precise=workWindows.length&&Math.abs(workWindows.reduce((n,w)=>n+w.end-w.start,0)-workingMin)<1;
 const cf=precise?cfBaselineDowHour(fits.hourly,date,workWindows,{fallbackRate:base.rate,step:fits.step}):{central:null,intervals:[]};
 const dailySelected=choice.selected??'baseline';
 const requested=precise?(choice.intervalSelected??dailySelected):dailySelected;
 const candidate=requested==='nb'?fits.nb:requested==='poisson'?fits.poisson:null;
 const fit=precise?candidate:null;
 const means={
  baseline:base.mean,
  simple:pooledMean(totals,date,workingMin,'simple'),
  exponential:pooledMean(totals,date,workingMin,'exponential'),
  hourly:precise?weights.reduce((n,w)=>n+w.weight,0):null,
  [CF_BASELINE_DOW_HOUR]:precise?cf.central:null,
  poisson:fit&&requested==='poisson'?modelMean(fit,date,plan):null,
  nb:fit&&requested==='nb'?modelMean(fit,date,plan):null,
 };
 const rawMean=means[requested]??base.mean;
 if(!Number.isFinite(rawMean)||rawMean>1000000)
  return insufficientCountForecast(meta,'Проверьте длительность работы и аномальные итоги истории',false,undefined);
 const selected=means[requested]!=null?requested:'baseline';
 const validationRows=precise&&selected===choice.intervalSelected?choice.intervalResults:choice.results;
 const usedChoice={...choice,selected,results:validationRows};
 const selectedFit=selected==='nb'||selected==='poisson'?fit:null;
 const calibration=calibrationBias(plan.calibrationObservations??[],{date,weekday:wd(date),kind:plan.predictionKind??'MORNING',scope:'DAY'});
 const mean=Math.max(0,rawMean+calibration.bias);
 if(calibration.applied)usedChoice.results=choice.results.map(row=>({...row,[selected]:row[selected]==null?null:row[selected]+calibration.bias}));
 const b={central:Math.round(mean),...countBand(mean,base,usedChoice,selectedFit)};
 let parts=selectedFit?workWindows.map(w=>({...w,weight:modelMean(selectedFit,date,{intervals:[{...w,state:'WORK'}]})}))
  :selected===CF_BASELINE_DOW_HOUR?cf.intervals.map(w=>({...w,weight:w.central??0}))
  :(selected==='hourly'||precise&&fits.hourly.length)?weights
  :workWindows.map(w=>({...w,weight:Math.max(0,w.end-w.start)*mean/Math.max(1,workingMin)}));
 const windowCalibration=workWindows.map((_,windowIndex)=>calibrationBias(plan.calibrationObservations??[],
  {date,weekday:wd(date),kind:plan.predictionKind??'MORNING',scope:'INTERVAL',windowIndex}));
 if(precise&&windowCalibration.some(row=>row.applied)) {
  const average=windowCalibration.reduce((sum,row)=>sum+row.bias,0)/Math.max(1,windowCalibration.length);
  parts=parts.map((part,index)=>({...part,weight:Math.max(0,part.weight-average+windowCalibration[index].bias)}));
 }
 const intervalForecasts=precise?allocateForecastIntervals(parts,b):[];
 const assessment=countForecastAssessment(base,fits,partialOnly,precise,plan.assumption);
 const modelLabels={
  baseline:'weighted-count-baseline',simple:'simple-comparable-mean',exponential:'exponentially-weighted-mean',
  hourly:'hourly-exposure', [CF_BASELINE_DOW_HOUR]:CF_BASELINE_DOW_HOUR,
 };
 const result={...meta,...b,intervalForecasts,confidence:assessment.confidence,baseline:Math.round(base.mean),comparableN:base.n,reasons:assessment.reasons,
  selectedModel:selectedFit?.type??modelLabels[selected]??'weighted-count-baseline',fit:selectedFit??fits.poisson,timeKind:fits.timeKind,
  processDiagnostics:fits.processDiagnostics??orderProcessDiagnostics(h.rows,date),
  calibration,windowCalibration:windowCalibration.map((row,index)=>({windowIndex:index,...row})),selection:{selected,dailySelected,intervalSelected:choice.intervalSelected??dailySelected,
   stats:choice.stats,intervalStats:choice.intervalStats,method:choice.method,intervalMethod:choice.intervalMethod},
  features:['exposure','weekday','recency',...(fits.bins.length?['hourly order events']:[])],estimatedExposureN:base.reconstructed};
 if(captureInputs)result.inputSlice={format:1,cutoff:artifact.cutoff??meta.trainingCutoff,sourceHash:meta.sourceHash,timeKind:fits.timeKind,step:fits.step,
  days:totals.slice(-90).map(d=>[d.date,d.orders,d.workingMin,d.workConfirmed?1:0,d.estimatedExposureJustified?1:0]),
  bins:fits.hourly.map(({date,start,exposure,count,windowIndex})=>[date,start,exposure,count,windowIndex??0]),processDiagnostics:fits.processDiagnostics??orderProcessDiagnostics(h.rows,date)};
 return result;
}
export function countForecast(input,date,plan,options={}){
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
 return countForecastWithArtifact(h,date,plan,meta,workingMin,artifact,options);
}
export function validateCounts(input,cutoff,modelVersion,zone=''){
 const cached=models.get(history(input,cutoff,zone).key);if(cached?.validation)return cached.validation;
 if(!trainingEnabled)return {n:0,mae:null,wape:null,bias:null,smape:null,baselineMAE:null,coverage:null,results:[],preparing:true,method:'validation pending'};
 const rows=history(input,cutoff,zone).totals,results=[];
 for(const d of rows.filter(d=>d.workConfirmed).slice(-90)){
  const p=countForecast(input,d.date,{workingMin:d.workingMin,intervals:d.intervals,zone:d.zone,modelVersion});if(p.central==null||p.comparableN<3)continue;
  results.push({date:d.date,fact:d.orders,predicted:p.central,baseline:p.baseline,error:d.orders-p.central,covered:d.orders>=p.lower&&d.orders<=p.upper,trainCutoff:p.trainingCutoff,model:p.selectedModel});
 }
 const n=results.length,total=results.reduce((s,r)=>s+r.fact,0);return {n,mae:n?results.reduce((s,r)=>s+Math.abs(r.error),0)/n:null,rmse:n?Math.sqrt(results.reduce((s,r)=>s+r.error*r.error,0)/n):null,wape:total?results.reduce((s,r)=>s+Math.abs(r.error),0)/total:null,bias:n?results.reduce((s,r)=>s+r.error,0)/n:null,smape:n?results.reduce((s,r)=>s+(r.fact+r.predicted?2*Math.abs(r.error)/(r.fact+r.predicted):0),0)/n:null,baselineMAE:n?results.reduce((s,r)=>s+Math.abs(r.baseline-r.fact),0)/n:null,coverage:n?results.filter(r=>r.covered).length/n:null,results,method:'walk-forward; confirmed held-out days; nested selection only earlier dates; scenarios excluded'};
}
