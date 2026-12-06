// Local forecasting. No financial formulas, network calls or owner-specific history.
import {countForecast,validateCounts,validCountModel} from './forecast-count.mjs';
export const FORECAST_VERSION = 'local-hourly-6';
export const EXPOSURE_VERSION = 'ready-or-delivering-1';
const DAY = 86400000;
const copy = value => JSON.parse(JSON.stringify(value));
const fail = message => { throw new Error(message); };
const number = (value, max = 1000000) => value == null || typeof value==='string'&&!value.trim() ? null : ['string','number'].includes(typeof value)&&Number.isFinite(Number(value))&&Number(value)>=0&&Number(value)<=max ? Number(value) : fail('Проверьте числовые данные прогноза.');
const integer = (value, max = 1000000) => { const n = number(value,max); return n == null || Number.isInteger(n) ? n : fail('Нужно целое число.'); };
function orderNumber(value) {
  if(value==null||value==='') return null;
  if(typeof value==='number'&&Number.isSafeInteger(value)&&value>=0) return value;
  if(typeof value==='string'&&/^\d{1,40}(?:-\d{4,40})?$/.test(value)) return value;
  fail('Проверьте номер заказа.');
}
const knownZones=new Set();
function validZone(timezone){if(!knownZones.has(timezone)){try{localClock(timezone);}catch{fail('Проверьте часовой пояс факта.');}knownZones.add(timezone);}return timezone;}
export function dayStamp(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('Выберите дату.');
  const n = Date.parse(date+'T00:00:00Z');
  if (!Number.isFinite(n) || new Date(n).toISOString().slice(0,10) !== date || date < '1900-01-01' || date > '2200-12-31') fail('Проверьте дату.');
  return n;
}
export const addDays = (date, n) => new Date(dayStamp(date)+n*DAY).toISOString().slice(0,10);
export const weekday = date => (new Date(dayStamp(date)).getUTCDay()+6)%7;
export function localClock(timezone = 'Europe/Moscow', now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]));
  return {date:`${p.year}-${p.month}-${p.day}`,minute:Number(p.hour)*60+Number(p.minute)};
}
// A deterministic identity hash, not a cryptographic signature.
export function fingerprint(value) { const s = JSON.stringify(value); let h = 2166136261; for (let i=0;i<s.length;i++) h = Math.imul(h^s.charCodeAt(i),16777619); return (h>>>0).toString(16).padStart(8,'0'); }
export const minuteLabel = m => m === 1440 ? '24:00' : `${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
export function parseMinute(text) {
  if (!/^\d{1,2}:\d{2}$/.test(String(text))) fail('Время вводится как 09:30.');
  const [h,m] = text.split(':').map(Number);
  if (h>24 || m>59 || h===24 && m!==0) fail('Проверьте время.');
  return h*60+m;
}
export function parseWindows(text, state = 'WORK') {
  if (!String(text??'').trim()) return [];
  return String(text).split(/[;,\n]+/).filter(s=>s.trim()).map(s=>{
    const parts = s.trim().split(/\s*[—–-]\s*/); if(parts.length!==2) fail('Интервалы: 09:00–14:00; 17:00–21:00.');
    const start = parseMinute(parts[0]), rawEnd = parseMinute(parts[1]);
    if(start===1440 || start===rawEnd) fail('Начало и конец интервала должны различаться.');
    return {start,end:rawEnd<start ? rawEnd+1440 : rawEnd,state,paymentCounted:'UNKNOWN'};
  });
}
export const windowsText = intervals => (intervals??[]).map(i=>`${minuteLabel(i.start)}–${minuteLabel(i.end>1440?i.end-1440:i.end)}`).join('; ');
function intervals(input = [], overnight = false) {
  if (!Array.isArray(input) || input.length>100) fail('Слишком много интервалов.');
  return input.map(i=>{
    const start = integer(i.start,1439),end=integer(i.end,overnight?2880:1440);
    if(start==null || end==null || end<=start || end-start>1440 || !['WORK','UNAVAILABLE','UNKNOWN'].includes(i.state)) fail('Проверьте интервалы работы.');
    const paymentCounted = i.paymentCounted??'UNKNOWN';
    if(!['YES','NO','UNKNOWN'].includes(paymentCounted)) fail('Проверьте учёт часов.');
    return {start,end,state:i.state,paymentCounted,reason:String(i.reason??'OTHER').slice(0,40)};
  }).sort((a,b)=>a.start-b.start);
}
function union(ranges) { const out=[]; for(const [s,e] of ranges.slice().sort((a,b)=>a[0]-b[0])) { if(out.length && s<=out.at(-1)[1]) out.at(-1)[1]=Math.max(e,out.at(-1)[1]); else out.push([s,e]); } return out; }
const duration = ranges => union(ranges).reduce((n,[a,b])=>n+b-a,0);
export const workingMinutes = list => duration(intervals(list,true).filter(i=>i.state==='WORK').map(i=>[i.start,i.end]));
const overlap = (a,b) => Math.max(0,Math.min(a[1],b[1])-Math.max(a[0],b[0]));
function profile(input) {
  dayStamp(input.effectiveFrom);
  const timezone = String(input.timezone??'Europe/Moscow');
  try { localClock(timezone); } catch { fail('Проверьте часовой пояс, например Europe/Moscow.'); }
  if(!Array.isArray(input.week) || input.week.length!==7) fail('Нужен график на 7 дней.');
  const week = input.week.map(d=>{
    const list = intervals(d.intervals??[],true);
    // Breaks must be carved out, never double-counted as work.
    for(let i=0;i<list.length;i++) for(let j=i+1;j<list.length;j++) if(overlap([list[i].start,list[i].end],[list[j].start,list[j].end]) && list[i].state!==list[j].state) fail('Работа и личный перерыв пересекаются. Разделите рабочие окна.');
    return {intervals:list,accountedMin:number(d.accountedMin,1440)};
  });
  const outsidePayment = input.outsidePayment??'UNKNOWN';
  if(!['YES','NO','UNKNOWN'].includes(outsidePayment)) fail('Проверьте учёт личных пауз.');
  return {id:String(input.id??'local'),version:integer(input.version,100000)??1,effectiveFrom:input.effectiveFrom,createdAt:String(input.createdAt??new Date().toISOString()),zone:String(input.zone??'').slice(0,120),timezone,outsidePayment,week,weatherEnabled:input.weatherEnabled===true,weatherCity:String(input.weatherCity??'').slice(0,120)};
}
export function emptyForecast() { return {version:1,profiles:[],days:{},snapshots:[],evaluations:[],models:[],scenarios:[],imports:[],weather:null,location:null,typicalPlan:null,archive:{forecasts:[],accuracy:[],models:[],financialRules:[]},plans:{},weekConfig:null,trainedModel:null}; }
function weekConfiguration(input){
  if(input==null)return null;
  const c={workingMin:number(input.workingMin,1440),slotMin:number(input.slotMin,1440)};
  if(input.mode==='simple')c.mode='simple';
  if(Object.hasOwn(input,'intervals')){c.intervals=intervals(input.intervals,true).filter(i=>i.state==='WORK');c.precision=input.precision??(c.intervals.length?'intervals':'total');if(c.precision==='intervals')c.workingMin=workingMinutes(c.intervals);}
  if(c.slotMin!=null&&c.workingMin>c.slotMin)fail('Рабочее время не может превышать номинальный слот.');
  return c;
}
export function assertForecastCapacity(data) {
  weekConfiguration(data.weekConfig);
  for(const p of Object.values(data.plans??{}))weekConfiguration(p);
  if(data.profiles.length>500||Object.keys(data.days).length>5000||data.snapshots.length>10000||data.evaluations.length>20000||data.scenarios.length>1000||data.models.length>1000||data.imports.length>1000||Object.keys(data.plans??{}).length>5000||Object.values(data.archive??{}).some(v=>!Array.isArray(v)||v.length>5000)) fail('Достигнут предел локальной истории прогноза. Сохраните JSON-копию. Запись отменена, прежние данные сохранены.');
}
export function profileFor(data,date) { return data.profiles.filter(p=>p.effectiveFrom<=date).sort((a,b)=>a.effectiveFrom.localeCompare(b.effectiveFrom)||a.version-b.version).at(-1)??null; }
export function currentProfile(data,now=new Date()) {
  const sorted=data.profiles.slice().sort((a,b)=>a.effectiveFrom.localeCompare(b.effectiveFrom)||a.version-b.version);
  let active=null;
  for(const p of sorted) if(p.effectiveFrom<=localClock(active?.timezone??p.timezone,now).date) active=p;
  return active;
}
export const forecastClock=(data,now=new Date())=>localClock(currentProfile(data,now)?.timezone??data.location?.timezone??data.typicalPlan?.timezone??'Europe/Moscow',now);
export function saveProfile(data,input,now=new Date().toISOString()) {
  const p = profile({...input,version:Math.max(0,...data.profiles.map(p=>p.version))+1,createdAt:now});
  return {...data,profiles:[...data.profiles,p]};
}
function profileDayPlan(data,date,previous,p) {
  if(!p)return inferredPlan(data,date);
  const current=p.week[weekday(date)],prev=p.week[(weekday(date)+6)%7],list=[...current.intervals.map(i=>({...i,end:Math.min(i.end,1440)})),...(previous?[]:prev.intervals.filter(i=>i.end>1440).map(i=>({...i,start:0,end:i.end-1440})))];
  const work=workingMinutes(list),accounted=current.accountedMin??(p.outsidePayment==='NO'?work:!list.length?0:null);
  return {date,profileVersion:p.version,intervals:list,workingMin:work,accountedMin:accounted,rest:!work};
}
function applyWeekConfig(base,data,own) {
  // Shared durations remain the default on subsequent days; a saved date plan
  // still takes precedence over these defaults.
  if(!own&&data.weekConfig){const preset=weekConfiguration(data.weekConfig),precise=preset.precision==='intervals'&&preset.intervals?.length;const list=precise?preset.intervals:[];base={...base,intervals:list,workingMin:precise?workingMinutes(list):preset.workingMin,slotMin:preset.slotMin,rest:preset.workingMin===0,assumption:'Планируемое время работы'};}
  return base;
}
function applyDatePlan(base,own) {
  const precise=own&&(own.precision==='intervals'||own.intervals?.length>0);
  if(own){const list=precise?intervals(own.intervals??[],true).map(i=>({...i,end:Math.min(i.end,1440)})):[];base={...base,...own,intervals:list,workingMin:precise?workingMinutes(list):number(own.workingMin,1440),accountedMin:number(own.accountedMin,1440),rest:own.workingMin===0,assumption:precise?null:'Заданная длительность; время суток неизвестно'};}
  return {base,precise};
}
function applyOvernightCarry(base,data,own,previous,precise) {
  const carry=(previous?.intervals??[]).filter(i=>i.state==='WORK'&&i.end>1440).map(i=>({...i,start:0,end:i.end-1440}));
  if(carry.length&&!(own?.mode==='simple'||!own&&data.weekConfig?.mode==='simple')){if(own&&!precise&&own.workingMin!=null)fail('Ночная работа пересекает следующий день с заданной суммой. Укажите его рабочие окна.');base.intervals=[...base.intervals,...carry];base.workingMin=workingMinutes(base.intervals);base.rest=base.workingMin===0;}
  return base;
}
export function planDay(data,date,overrides={}) {
  const p=profileFor(data,date),own=overrides[date]??data.plans?.[date],previous=overrides[addDays(date,-1)]??data.plans?.[addDays(date,-1)];
  let base=profileDayPlan(data,date,previous,p);
  base=applyWeekConfig(base,data,own);
  const saved=applyDatePlan(base,own);
  return applyOvernightCarry(saved.base,data,own,previous,saved.precise);
}
export function saveForecastHours(data,date,slotMin,workingMin) {
  dayStamp(date);
  const value=weekConfiguration({slotMin,workingMin,intervals:[],precision:'total'});
  if(value.slotMin==null||value.workingMin==null)fail('Укажите длительность слота и рабочее время.');
  const simple={slotMin:value.slotMin,workingMin:value.workingMin,intervals:[],precision:'total',mode:'simple'};
  return {...data,weekConfig:simple,plans:{...data.plans,[date]:simple}};
}
function normalizedOrderFieldSources(o) {
  return Object.fromEntries(['visibleMin','acceptedMin','deliveredMin'].map(k=>{const status=o.fieldSources?.[k]?.status??(o[k]==null?'UNKNOWN':o.confirmed?'CONFIRMED':'RECONSTRUCTED');if(!['CONFIRMED','RECONSTRUCTED','UNKNOWN','CONFLICT'].includes(status))fail('Проверьте источник времени заказа.');return [k,{status,source:String(o.fieldSources?.[k]?.source??o.source??'').slice(0,200)}];}));
}

function normalizeOrderEvidence(input=[]) {
  if(!Array.isArray(input)||input.length>2000) fail('Слишком много заказов за день.');
  const ids=new Set();
  return input.map(o=>{
    const id=String(o.id??'').slice(0,160); if(!id||ids.has(id)) fail('Повторяется идентификатор заказа.'); ids.add(id);
    const acceptedMin=number(o.acceptedMin,2880),deliveredMin=number(o.deliveredMin,2880),visibleMin=number(o.visibleMin,1440);
    if(acceptedMin!=null && deliveredMin!=null && deliveredMin<acceptedMin) fail('Завершение заказа раньше принятия.');
    const capture = o.capture && typeof o.capture.slotId === 'string' && o.capture.slotId
      ? {slotId:o.capture.slotId.slice(0,120),startedAt:String(o.capture.startedAt??'').slice(0,16),
        completedAt:String(o.capture.completedAt??'').slice(0,16),totalKopecks:integer(o.capture.totalKopecks,Number.MAX_SAFE_INTEGER),
        tipsKopecks:integer(o.capture.tipsKopecks,Number.MAX_SAFE_INTEGER),
        bonusKopecks:integer(o.capture.bonusKopecks,Number.MAX_SAFE_INTEGER)}
      : null;
    return {id,...(capture?{capture}:{}),visibleMin,acceptedMin,deliveredMin,orderNumber:orderNumber(o.orderNumber),source:String(o.source??'manual').slice(0,200),confidence:String(o.confidence??'').slice(0,100),note:String(o.note??'').slice(0,1000),workingInterval:String(o.workingInterval??'').slice(0,100),fieldSources:normalizedOrderFieldSources(o),completeness:acceptedMin!=null&&deliveredMin!=null?'FULL':'PARTIAL',confirmed:o.confirmed===true};
  });
}
function normalizeVideoSlots(input=[]) {
  if(!Array.isArray(input)||input.length>100)fail('Слишком много видео-слотов за день.');
  const seen=new Set();
  return input.map(slot=>{
    const slotId=String(slot.slotId??'').trim().slice(0,120),orderCount=integer(slot.orderCount,1000000);
    if(!slotId||orderCount==null||seen.has(slotId))fail('Повторяется или повреждён идентификатор видео-слота.');
    seen.add(slotId);
    const conflicts=Array.isArray(slot.conflicts)?slot.conflicts.slice(0,10).map(row=>({
      orderCount:integer(row.orderCount,1000000),sourceHash:String(row.sourceHash??'').slice(0,64),
      source:String(row.source??'').slice(0,200)
    })).filter(row=>row.orderCount!=null):[];
    return {slotId,orderCount,sourceHash:String(slot.sourceHash??'').slice(0,64),
      source:String(slot.source??'').slice(0,200),startedAt:String(slot.startedAt??'').slice(0,40),
      completedAt:String(slot.completedAt??'').slice(0,40),conflicts};
  });
}
function orderEvidenceFacts(orders, orderRows, isComplete) {
  const orderRanges=orderRows
    .filter(order=>order.confirmed&&order.acceptedMin!=null&&order.deliveredMin!=null)
    .map(order=>[Math.max(0,order.acceptedMin),Math.min(1440,order.deliveredMin)])
    .filter(([start,end])=>start<end);
  const hasUnknownDeliveryDuration=orderRows.some(order=>
    order.confirmed&&order.acceptedMin!=null&&order.acceptedMin===order.deliveredMin
  );
  const complete=isComplete===true&&orders!=null&&orderRows.length===orders
    &&orderRows.every(order=>order.confirmed&&order.acceptedMin!=null&&order.deliveredMin!=null);
  return {
    orderRanges,
    hasUnknownDeliveryDuration,
    onOrderMin:!hasUnknownDeliveryDuration&&orderRanges.length?duration(orderRanges):null,
    complete
  };
}
function normalizeFieldSources(input, source, orders, workingMin) {
  const fields=[
    ['orders',input.ordersConfirmed===true,orders],
    ['workingMin',input.workConfirmed===true,workingMin],
    ['appAccountedMin',input.accountedConfirmed===true,input.appAccountedMin]
  ];
  const normalized={};
  for(const [key,confirmed,value] of fields) {
    const given=input.fieldSources?.[key];
    const kind=given?.kind??(value==null?'UNKNOWN':confirmed?'FACT':'ASSUMPTION');
    if(!['FACT','ASSUMPTION','UNKNOWN'].includes(kind))fail('Проверьте происхождение поля.');
    const status=given?.status??(value==null?'UNKNOWN':confirmed?'CONFIRMED':'RECONSTRUCTED');
    if(!['CONFIRMED','RECONSTRUCTED','UNKNOWN','CONFLICT'].includes(status))fail('Проверьте статус источника.');
    normalized[key]={source:String(given?.source??source).slice(0,200),kind,status,note:String(given?.note??'').slice(0,3000)};
  }
  return normalized;
}
function reconcileDayOrderEvidence(input,list,orders,orderEvidence,precision,workConfirmed) {
  const orderFacts=orderEvidenceFacts(orders,orderEvidence,input.evidenceComplete);
  // Equal displayed minutes preserve the timestamps, but the hidden seconds
  // leave the duration unknown; they are not proof of zero time on delivery.
  const pause=list.filter(i=>i.state==='UNAVAILABLE').map(i=>[i.start,i.end]);
  const conflicts=[...(input.sourceConflicts??[]).map(String).slice(0,50)];
  if(orders!=null&&orderEvidence.length>orders) conflicts.push('Список содержит больше заказов, чем подтверждённый итог. Проверьте возможные дубликаты.');
  if(orderFacts.orderRanges.some(a=>pause.some(b=>overlap(a,b)>0))) conflicts.push('Личная пауза пересекается с выполняемой доставкой. Уточните время.');
  const workRanges=list.filter(i=>i.state==='WORK').map(i=>[i.start,i.end]);
  const busyInside=duration(orderFacts.orderRanges.flatMap(orderRange=>workRanges
    .map(workRange=>[Math.max(orderRange[0],workRange[0]),Math.min(orderRange[1],workRange[1])])
    .filter(([start,end])=>start<end)));
  if(workConfirmed&&precision==='intervals'&&orderFacts.onOrderMin!=null&&busyInside<orderFacts.onOrderMin&&!conflicts.length)
    conflicts.push('Доставка выходит за подтверждённые рабочие окна. Уточните рабочее время.');
  return {orderFacts,pause,conflicts,busyInside};
}
function assertDayIntervalsHaveNoConflicts(list) {
  for(let i=0;i<list.length;i++) for(let j=i+1;j<list.length;j++) {
    const a=list[i],b=list[j];
    if(a.state!==b.state&&overlap([a.start,a.end],[b.start,b.end]))
      fail('Рабочий интервал пересекается с паузой.');
  }
}
function normalizeDayFacts(input,list) {
  const orders=integer(input.orders),orderEvidence=normalizeOrderEvidence(input.orderEvidence);
  const precision=input.precision??'unknown';
  if(!['unknown','total','intervals'].includes(precision))fail('Проверьте точность времени.');
  const workConfirmed=input.workConfirmed===true;
  const timezone=validZone(String(input.timezone??'Europe/Moscow'));
  const workingMin=precision==='intervals' ? duration(list.filter(i=>i.state==='WORK').map(i=>[i.start,i.end])) : number(input.workingMin,1440);
  if(precision==='total' && workingMin==null) fail('Укажите суммарное время работы.');
  const {orderFacts,pause,conflicts,busyInside}=reconcileDayOrderEvidence(input,list,orders,orderEvidence,precision,workConfirmed);
  return {orders,orderEvidence,precision,workConfirmed,timezone,workingMin,orderFacts,pause,conflicts,busyInside};
}
function normalizeDaySourceMetadata(input,orders,workingMin) {
  const source=String(input.source??'manual').slice(0,200);
  const fieldSources=normalizeFieldSources(input,source,orders,workingMin);
  const suppliedOrderSource=String(input.fieldSources?.orders?.source??'');
  const defaultOrdersScope=source.startsWith('video:')&&(!suppliedOrderSource||suppliedOrderSource.startsWith('video:'))?'video_slots':'daily';
  const ordersScope=input.ordersScope??defaultOrdersScope;
  if(!['daily','video_slots'].includes(ordersScope))fail('Проверьте область итога заказов.');
  const videoSlots=normalizeVideoSlots(input.videoSlots??[]);
  return {source,fieldSources,ordersScope,videoSlots};
}
function dayExposureMetrics(list,facts) {
  const {precision,workConfirmed,workingMin,orderFacts,pause,conflicts,busyInside}=facts;
  return {
    unavailableMin:workConfirmed&&precision==='intervals'?duration(pause):null,
    availableNoOrderMin:workConfirmed&&precision==='intervals'&&orderFacts.complete&&!orderFacts.hasUnknownDeliveryDuration&&!conflicts.length?Math.max(0,workingMin-busyInside):null,
    countedNonWorkingMin:workConfirmed?duration(list.filter(i=>i.state==='UNAVAILABLE'&&i.paymentCounted==='YES').map(i=>[i.start,i.end])):null,
    unknownMin:precision==='intervals'?1440-duration(list.filter(i=>i.state!=='UNKNOWN').map(i=>[i.start,i.end])):null
  };
}
function normalizeDay(input) {
  dayStamp(input.date);
  const list=intervals(input.intervals??[]);
  assertDayIntervalsHaveNoConflicts(list);
  const facts=normalizeDayFacts(input,list);
  const metadata=normalizeDaySourceMetadata(input,facts.orders,facts.workingMin);
  const exposure=dayExposureMetrics(list,facts);
  return {date:input.date,timezone:facts.timezone,zone:String(input.zone??'').slice(0,120),profileVersion:integer(input.profileVersion,100000),fieldSources:metadata.fieldSources,
    orders:facts.orders,ordersConfirmed:input.ordersConfirmed===true,completed:input.completed!==false,asOfMinute:integer(input.asOfMinute,1440),appAccountedMin:number(input.appAccountedMin,1440),accountedConfirmed:input.accountedConfirmed===true,
    intervals:list,precision:facts.precision,workingMin:facts.workingMin,workConfirmed:facts.workConfirmed,unavailableMin:exposure.unavailableMin,
    onOrderMin:facts.orderFacts.onOrderMin,availableNoOrderMin:exposure.availableNoOrderMin,
    countedNonWorkingMin:exposure.countedNonWorkingMin,
    unknownMin:exposure.unknownMin,
    orderEvidence:facts.orderEvidence,evidenceComplete:facts.orderFacts.complete,rawComplete:facts.orders!=null&&facts.orderEvidence.length===facts.orders,sourceNotes:Array.isArray(input.sourceNotes)?input.sourceNotes.slice(0,20).map(v=>String(v).slice(0,3000)):[],estimatedIntervals:intervals(input.estimatedIntervals??[]),estimatedExposureJustified:input.estimatedExposureJustified===true,exposureBlocks:(input.exposureBlocks??[]).slice(0,100).map(b=>({...intervals([b])[0],orders:integer(b.orders),status:String(b.status),source:String(b.source??'').slice(0,300)})),conflicts:facts.conflicts,sourceConflicts:(input.sourceConflicts??[]).map(String).slice(0,50),
    source:metadata.source,sourceHash:String(input.sourceHash??'').slice(0,160),ordersScope:metadata.ordersScope,videoSlots:metadata.videoSlots,revision:integer(input.revision,100000)??1,
    importedAt:String(input.importedAt??''),confirmedAt:String(input.confirmedAt??''),manualTime:input.manualTime===true,
    revisions:Array.isArray(input.revisions)?input.revisions.slice(-100).map(r=>({revision:integer(r.revision,100000),at:String(r.at),precision:String(r.precision),workingMin:number(r.workingMin,1440),intervals:intervals(r.intervals??[]),source:String(r.source??''),manual:r.manual===true})):[]};
}
function safeRecords(input,max,label) { if(!Array.isArray(input)||input.length>max) fail(`Слишком много записей: ${label}.`); return copy(input); }
function recordId(value){if(typeof value!=='string'||!value||value.length>300)fail('Повреждён идентификатор прогноза.');return value;}
function timestamp(value){if(typeof value!=='string'||!Number.isFinite(Date.parse(value)))fail('Повреждено время записи прогноза.');return value;}
function signed(value){if(typeof value!=='number'||!Number.isFinite(value)||Math.abs(value)>1000000)fail('Повреждена оценка ошибки.');return value;}
function evaluation(e){
  dayStamp(e.factDate);
  const scope=e.scope===undefined?undefined:e.scope;
  if(scope!==undefined&&!['DAY','INTERVAL'].includes(scope)) fail('Повреждена область оценки прогноза.');
  if(e.kind!==undefined&&!['MORNING','NOWCAST'].includes(e.kind)) fail('Повреждён тип оценки прогноза.');
  if(e.errorConvention!==undefined&&e.errorConvention!=='actual-minus-forecast') fail('Повреждён знак ошибки прогноза.');
  let interval;
  if(scope==='INTERVAL'){
    const start=integer(e.interval?.start,1439),end=integer(e.interval?.end,1440);
    if(start==null||end==null||end<=start) fail('Повреждён интервал оценки прогноза.');
    interval={start,end};
  }
  return {id:recordId(e.id),forecastId:recordId(e.forecastId),factDate:e.factDate,factRevision:integer(e.factRevision,100000),
    evaluatedAt:timestamp(e.evaluatedAt),fact:integer(e.fact),signedError:signed(e.signedError),
    absoluteError:number(e.absoluteError),percentageError:number(e.percentageError),covered:e.covered===true,prospective:e.prospective===true,
    ...(scope?{scope}:{}),...(e.kind?{kind:e.kind}:{}),...(e.errorConvention?{errorConvention:e.errorConvention}:{}),...(interval?{interval}:{})};
}
function model(m){
  dayStamp(m.trainingDataCutoff);const q=m.validation??{};const validation={};
  for(const k of ['n','mae','wape','smape','rmse','coverage','baselineMAE'])validation[k]=number(q[k]);
  if(q.rmse!==undefined)validation.rmse=number(q.rmse);
  validation.bias=q.bias==null?null:signed(q.bias);validation.method=String(q.method??'').slice(0,200);
  return {...copy(m),id:recordId(m.id),trainedAt:timestamp(m.trainedAt),validation,features:Array.isArray(m.features)?m.features.slice(0,30).map(v=>String(v).slice(0,100)):[]};
}
function scenario(s){
  dayStamp(s.start);recordId(s.id);timestamp(s.createdAt);if(!s.overrides||typeof s.overrides!=='object'||Array.isArray(s.overrides)||Object.keys(s.overrides).length>7)fail('Повреждён сценарий.');
  const overrides={};for(const [date,d] of Object.entries(s.overrides)){dayStamp(date);if(date<s.start||date>addDays(s.start,6))fail('День сценария выходит за неделю.');overrides[date]={workingMin:number(d.workingMin,1440),accountedMin:number(d.accountedMin,1440),slotMin:number(d.slotMin,1440),accountingAssumption:d.accountingAssumption===true,intervals:intervals(d.intervals??[],true),...(d.precision?{precision:d.precision}:{})};}
  return {...copy(s),name:String(s.name??'План').slice(0,80),overrides};
}
function snapshot(s) {
  dayStamp(s.date); if(!['MORNING','NOWCAST','SCENARIO'].includes(s.kind)||typeof s.id!=='string'||!s.id||!Number.isFinite(Date.parse(s.createdAt))) fail('Повреждён выпуск прогноза.');
  dayStamp(s.trainingCutoff);recordId(s.id);timestamp(s.createdAt);
  if(!Array.isArray(s.reasons)||s.reasons.length>20)fail('Повреждены основания прогноза.');
  const c=number(s.central),l=number(s.lower),u=number(s.upper);
  if(c!=null && (l==null||u==null||l>c||c>u)) fail('Повреждён диапазон прогноза.');
  if(s.forecastBasis!==undefined&&!['DAY_TOTAL','REMAINING_ONLY'].includes(s.forecastBasis)) fail('Повреждён горизонт выпуска прогноза.');
  if(s.forecastBasis&&s.kind==='NOWCAST'){
    const remaining=s.remainingForecast??{},rc=number(remaining.central),rl=number(remaining.lower),ru=number(remaining.upper);
    const fact=s.forecastBasis==='DAY_TOTAL'?integer(s.factAtIssue):0;
    if(fact==null||[rc,rl,ru].some(v=>v==null)||rl>rc||rc>ru||rc+fact!==c||rl+fact!==l||ru+fact!==u)
      fail('Повреждён внутридневной прогноз.');
  }
  let parts;
  if(s.intervalForecasts!=null) {
    if(!Array.isArray(s.intervalForecasts)||s.intervalForecasts.length>100)fail('Повреждён прогноз рабочих окон.');
    parts=s.intervalForecasts.map(w=>{
      const start=integer(w.start,1439),end=integer(w.end,1440),central=integer(w.central),lower=integer(w.lower),upper=integer(w.upper);
      if([start,end,central,lower,upper].some(v=>v==null)||end<=start||lower>central||central>upper)fail('Повреждён диапазон рабочего окна.');
      return {start,end,central,lower,upper};
    });
  }
  return {...copy(s),...(parts?{intervalForecasts:parts}:{}),central:c,lower:l,upper:u,comparableN:integer(s.comparableN,100000)??0,reasons:s.reasons.map(v=>String(v).slice(0,500)),baseline:number(s.baseline),workingMin:number(s.workingMin,1440),timezone:validZone(String(s.timezone??'Europe/Moscow'))};
}
function normalizeForecastArchive(input) {
  const archive = {};
  for (const key of ['forecasts', 'accuracy', 'models', 'financialRules']) {
    archive[key] = safeRecords(input?.[key] ?? [], 5000, 'архив ' + key).map(record => {
      recordId(record.id);
      if (key === 'forecasts') {
        if (record.date != null) dayStamp(record.date);
        for (const field of ['central', 'lower', 'upper', 'factAddedLater', 'absoluteError', 'percentageError']) {
          record[field] = number(record[field]);
        }
      }
      return record;
    });
    if (new Set(archive[key].map(record => record.id)).size !== archive[key].length) {
      fail('Повторяется запись архива.');
    }
  }
  return archive;
}

function normalizeForecastFacts(input,result) {
  result.profiles=safeRecords(input.profiles??[],500,'профили').map(profile);
  if(new Set(result.profiles.map(p=>p.version)).size!==result.profiles.length) fail('Повторяется версия рабочего профиля.');
  if(!input.days||typeof input.days!=='object'||Array.isArray(input.days)||Object.keys(input.days).length>5000) fail('Проверьте историю прогноза.');
  for(const [key,value] of Object.entries(input.days)) { dayStamp(key); if(value.date!==key) fail('Дата факта не совпадает.'); result.days[key]=normalizeDay(value); }
}
function normalizeForecastRecords(input,result) {
  result.snapshots=safeRecords(input.snapshots??[],10000,'прогнозы').map(snapshot);
  if(new Set(result.snapshots.map(s=>s.id)).size!==result.snapshots.length) fail('Повторяется выпуск прогноза.');
  result.evaluations=safeRecords(input.evaluations??[],20000,'оценки').map(evaluation);
  result.models=safeRecords(input.models??[],1000,'модели').map(model);
  result.scenarios=safeRecords(input.scenarios??[],1000,'сценарии').map(scenario);
  result.imports=safeRecords(input.imports??[],1000,'импорт').map(s=>{recordId(s.id);timestamp(s.at);return {...s,days:integer(s.days,5000),changed:integer(s.changed,5000),conflicts:integer(s.conflicts,100000)};});
}
function normalizeForecastPlans(input,result) {
  if(Object.keys(input.plans??{}).length>5000)fail('Слишком много планов.');
  for(const [date,p] of Object.entries(input.plans??{})){dayStamp(date);const v=weekConfiguration(p);result.plans[date]={workingMin:v.workingMin,...(Object.hasOwn(p,'slotMin')?{slotMin:v.slotMin}:{}),...(v.intervals?{intervals:v.intervals,precision:v.precision}:{}),...(v.mode?{mode:v.mode}:{})};}
}

function normalizeForecastEnvironment(input,result) {
  result.weather=input.weather==null?null:copy(input.weather);
  result.location=input.location==null?null:{weatherCity:String(input.location.weatherCity??'').slice(0,120),timezone:validZone(String(input.location.timezone??'Europe/Moscow')),source:String(input.location.source??'settings').slice(0,200)};
  if(input.typicalPlan)result.typicalPlan={intervals:intervals(input.typicalPlan.intervals??[]),timezone:validZone(String(input.typicalPlan.timezone??'Europe/Moscow')),zone:String(input.typicalPlan.zone??'').slice(0,120),source:String(input.typicalPlan.source??'history').slice(0,200),status:'RECONSTRUCTED'};
}

function restoreLegacyExposureJustification(input,result) {
  // Legacy imports already contain source-tagged reconstructed totals. They stay reconstructed.
  for(const d of Object.values(result.days))if(d.source.startsWith('sheets_import:')&&!d.manualTime&&!d.workConfirmed&&d.workingMin>0&&!d.estimatedIntervals.length&&!input.days[d.date].fieldSources?.workingMin?.status)d.estimatedExposureJustified=true;
}

function normalizeForecastSettings(input,result) {
  normalizeForecastPlans(input,result);
  result.weekConfig=weekConfiguration(input.weekConfig);
  result.trainedModel=validCountModel(input.trainedModel)?copy(input.trainedModel):null;
  normalizeForecastEnvironment(input,result);
  result.archive = normalizeForecastArchive(input.archive);
  restoreLegacyExposureJustification(input,result);
}
export function normalizeForecast(input) {
  if(input==null) return emptyForecast();
  if(input.version!==1) fail('Версия прогноза пока не поддерживается.');
  const result=emptyForecast();
  normalizeForecastFacts(input,result);
  normalizeForecastRecords(input,result);
  normalizeForecastSettings(input,result);
  return result;
}
function mergeForecastKeyed(left,right,key,immutable=false) {
  const map=new Map(left.map(value=>[value[key],value]));
  for(const value of right) {
    if(immutable&&map.has(value[key])&&JSON.stringify(map.get(value[key]))!==JSON.stringify(value))fail('В копии изменён зафиксированный прогноз или профиль. Импорт отменён.');
    map.set(value[key],value);
  }
  return [...map.values()];
}
function mergeForecastArchive(current,incoming) {
  return Object.fromEntries(['forecasts','accuracy','models','financialRules'].map(key=>[key,mergeForecastKeyed(current[key],incoming[key],'id',true)]));
}
function mergeForecastTimeFacts(old,incoming,sourceConflicts) {
  let day=incoming;
  if(old.manualTime) {
    if(JSON.stringify([old.intervals,old.workingMin,old.precision])!==JSON.stringify([day.intervals,day.workingMin,day.precision]))sourceConflicts.push('В копии другие рабочие часы. Сохранено ручное уточнение; подтвердите время дня.');
    day={...day,intervals:old.intervals,workingMin:old.workingMin,precision:old.precision,workConfirmed:old.workConfirmed,manualTime:true,revisions:old.revisions};
  }
  if(old.accountedConfirmed&&day.accountedConfirmed&&old.appAccountedMin!==day.appAccountedMin) {
    sourceConflicts.push('В копии другие часы Яндекса. Сохранён подтверждённый знаменатель; уточните день.');
    day={...day,appAccountedMin:old.appAccountedMin};
  }
  return day;
}
function mergeForecastOrderFacts(old,day,incoming,slots,sourceConflicts,oldDaily,incomingDaily,dailyConflict) {
  if(dailyConflict) {
    sourceConflicts.push('В копии другой итог заказов. Сохранён подтверждённый итог; уточните день.');
    day={...day,orders:old.orders,ordersConfirmed:true,ordersScope:'daily',fieldSources:{...day.fieldSources,orders:old.fieldSources.orders}};
  } else if(oldDaily) day={...day,orders:old.orders,ordersConfirmed:true,ordersScope:'daily',fieldSources:{...day.fieldSources,orders:old.fieldSources.orders}};
  else if(incomingDaily) day={...day,orders:incoming.orders,ordersConfirmed:true,ordersScope:'daily'};
  else if(slots.length) {
    const slotConflict=slots.some(slot=>slot.conflicts.length>0);
    day={...day,orders:slots.reduce((sum,slot)=>sum+slot.orderCount,0),ordersConfirmed:true,ordersScope:'video_slots',
      fieldSources:{...day.fieldSources,orders:{source:'video_slots',kind:'FACT',status:slotConflict?'CONFLICT':'CONFIRMED',note:'Сумма отдельных подтверждённых видео-слотов за дату.'}}};
    if(slotConflict)sourceConflicts.push('Видео-слоты содержат разные итоги для одного идентификатора; проверьте источник.');
  }
  return day;
}
function mergeForecastDay(old,incoming) {
  const sourceConflicts=[...new Set([...old.sourceConflicts,...incoming.sourceConflicts])];
  const slots=mergeVideoSlots(old.videoSlots,incoming.videoSlots);
  const oldDaily=old.ordersConfirmed&&old.ordersScope!=='video_slots';
  const incomingDaily=incoming.ordersConfirmed&&incoming.ordersScope!=='video_slots';
  const dailyConflict=oldDaily&&incomingDaily&&old.orders!==incoming.orders;
  if(oldDaily||incomingDaily) {
    for(let i=sourceConflicts.length-1;i>=0;i--)if(sourceConflicts[i].startsWith('Видео-слот '))sourceConflicts.splice(i,1);
  }
  let day=mergeForecastTimeFacts(old,incoming,sourceConflicts);
  day=mergeForecastOrderFacts(old,day,incoming,slots,sourceConflicts,oldDaily,incomingDaily,dailyConflict);
  return normalizeDay({...day,videoSlots:slots,orderEvidence:mergeVideoEvidence(old.orderEvidence,day.orderEvidence),sourceConflicts:[...new Set(sourceConflicts)]});
}
function mergeForecastDays(current,incoming) {
  const days={...current};
  for(const day of Object.values(incoming)) {
    const old=days[day.date];
    if(!old) {days[day.date]=day;continue;}
    days[day.date]=mergeForecastDay(old,day);
  }
  return days;
}
function mergeForecastState(current,incoming,days) {
  return normalizeForecast({...current,days,profiles:mergeForecastKeyed(current.profiles,incoming.profiles,'version',true),snapshots:mergeForecastKeyed(current.snapshots,incoming.snapshots,'id',true),evaluations:mergeForecastKeyed(current.evaluations,incoming.evaluations,'id',true),models:mergeForecastKeyed(current.models,incoming.models,'id',true),scenarios:mergeForecastKeyed(current.scenarios,incoming.scenarios,'id'),imports:mergeForecastKeyed(current.imports,incoming.imports,'id',true),weather:current.weather??incoming.weather,trainedModel:current.trainedModel??incoming.trainedModel,plans:{...incoming.plans,...current.plans},weekConfig:incoming.weekConfig??current.weekConfig,location:current.location??incoming.location,typicalPlan:current.typicalPlan??incoming.typicalPlan,archive:mergeForecastArchive(current.archive,incoming.archive)});
}
export function mergeForecast(current,incoming) {
  if(incoming==null)return current??emptyForecast();
  const a=normalizeForecast(current??emptyForecast()),b=normalizeForecast(incoming);
  return mergeForecastState(a,b,mergeForecastDays(a.days,b.days));
}
export function saveDay(data,input,now=new Date().toISOString()) {
  const old=data.days[input.date],p=profileFor(data,input.date);
  const revisions=[...(old?.revisions??[])];
  if(old) revisions.push({revision:old.revision,at:now,precision:old.precision,workingMin:old.workingMin,intervals:old.intervals,source:old.source,manual:old.manualTime});
  const fieldSources={...(old?.fieldSources??{})};
  for(const key of ['orders','workingMin','appAccountedMin'])if(Object.hasOwn(input,key)||key==='workingMin'&&Object.hasOwn(input,'intervals'))delete fieldSources[key];
  const next=normalizeDay({...old,source:'manual',timezone:p?.timezone??old?.timezone,zone:p?.zone??old?.zone,profileVersion:p?.version,fieldSources,...input,revision:(old?.revision??0)+1,revisions,confirmedAt:now,manualTime:true});
  return {...data,days:{...data.days,[next.date]:next}};
}
export function saveTimeline(data,input,now=new Date().toISOString()) {
  // Split overnight intervals by local calendar date, never shift using the device/VPN timezone.
  const list=intervals(input.intervals??[],true),own=list.map(i=>({...i,end:Math.min(1440,i.end)}));
  let result=saveDay(data,{...input,intervals:own},now);
  const spill=list.filter(i=>i.end>1440).map(i=>({...i,start:0,end:i.end-1440}));
  if(spill.length) {
    const date=addDays(input.date,1),previous=result.days[date];
    result=saveDay(result,{...previous,date,precision:'intervals',intervals:[...(previous?.intervals??[]),...spill],workConfirmed:true},now);
  }
  return result;
}
function mergeVideoEvidence(existing=[],incoming=[]) {
  const rows=existing.slice();
  for(const order of incoming) {
    const index=order.orderNumber?rows.findIndex(row=>row.orderNumber===order.orderNumber):rows.findIndex(row=>row.id===order.id);
    if(index<0){rows.push(order);continue;}
    const richness=row=>Number(row.visibleMin!=null)+Number(row.acceptedMin!=null)+Number(row.deliveredMin!=null)+Number(row.confirmed)*2;
    if(richness(order)>richness(rows[index]))rows[index]=order;
  }
  return rows;
}
function mergeVideoSlots(existing=[],incoming=[]) {
  const rows=normalizeVideoSlots(existing),seen=new Map(rows.map((slot,index)=>[slot.slotId,index]));
  for(const slot of normalizeVideoSlots(incoming)) {
    const index=seen.get(slot.slotId);
    if(index==null){seen.set(slot.slotId,rows.length);rows.push(slot);continue;}
    const prior=rows[index],conflicts=[...(prior.conflicts??[]),...(slot.conflicts??[])];
    if(prior.orderCount!==slot.orderCount)conflicts.push({orderCount:slot.orderCount,sourceHash:slot.sourceHash,source:slot.source});
    const unique=[];
    for(const row of conflicts)if(!unique.some(value=>value.orderCount===row.orderCount&&value.sourceHash===row.sourceHash))unique.push(row);
    rows[index]={...prior,conflicts:unique.slice(-10)};
  }
  return rows;
}
function mergeVideoSlotRecord(old,input,inputSource,suppliedSlotId) {
  const orderCount=integer(input.slotOrderCount??input.orders,1000000);
  if(orderCount==null)fail('Видео-слот не содержит подтверждённого количества заказов.');
  const slotId=suppliedSlotId||`legacy:${String(input.sourceHash??inputSource).slice(-120)}`;
  const slot={slotId,orderCount,sourceHash:String(input.sourceHash??'').slice(0,64),source:String(inputSource).slice(0,200),
    startedAt:String(input.startedAt??'').slice(0,40),completedAt:String(input.completedAt??'').slice(0,40),conflicts:[]};
  const slots=(old?.videoSlots??[]).slice(),slotIndex=slots.findIndex(item=>item.slotId===slotId);
  let slotAdded=false,slotConflictAdded=false,slotConflict=false;
  if(slotIndex<0){slots.push(slot);slotAdded=true;}
  else if(slots[slotIndex].orderCount!==orderCount) {
    slotConflict=true;
    const existing=slots[slotIndex],rows=[...(existing.conflicts??[])];
    if(!rows.some(row=>row.orderCount===orderCount&&row.sourceHash===slot.sourceHash)) {
      rows.push({orderCount,sourceHash:slot.sourceHash,source:slot.source});
      slots[slotIndex]={...existing,conflicts:rows.slice(-10)};slotConflictAdded=true;
    }
  }
  return {orderCount,slotId,slots,slotAdded,slotConflictAdded,slotConflict};
}
function videoSlotSourceConflicts(old,parsed,{orderCount,slotId,slotConflict},hasDailyTotal) {
  const staleMismatch=`Заказы: сохранено ${old?.orders}, новый источник ${orderCount}. Подтвердите итог дня.`;
  const repairedLegacyConflict=Boolean(hasDailyTotal&&old?.source?.startsWith('video:')&&old.sourceConflicts?.includes(staleMismatch));
  let sourceConflicts=[...new Set([...(old?.sourceConflicts??[]),...parsed.sourceConflicts])];
  if(repairedLegacyConflict)sourceConflicts=sourceConflicts.filter(item=>item!==staleMismatch);
  if(slotConflict&&!hasDailyTotal)sourceConflicts.push(`Видео-слот ${slotId}: источники расходятся по числу заказов.`);
  sourceConflicts=[...new Set(sourceConflicts)];
  return {repairedLegacyConflict,sourceConflicts};
}

function videoSlotFieldSources(old,parsed,hasDailyTotal,repairedLegacyConflict,sourceConflicts,slotConflict) {
  const fieldSources={...parsed.fieldSources,...(old?.fieldSources??{})};
  if(hasDailyTotal) {
    if(repairedLegacyConflict&&!sourceConflicts.some(item=>item.startsWith('Заказы:'))
        &&old.fieldSources?.orders?.source&&!old.fieldSources.orders.source.startsWith('video:'))
      fieldSources.orders={...old.fieldSources.orders,status:'CONFIRMED'};
  } else {
    fieldSources.orders={source:'video_slots',kind:'FACT',status:slotConflict?'CONFLICT':'CONFIRMED',
      note:'Сумма отдельных подтверждённых видео-слотов за дату.'};
  }
  return fieldSources;
}

function mergeVideoSlotSources(old,parsed,slotState) {
  const {slots,slotConflict}=slotState;
  const hasDailyTotal=Boolean(old?.ordersConfirmed&&old.ordersScope!=='video_slots');
  const {repairedLegacyConflict,sourceConflicts}=videoSlotSourceConflicts(old,parsed,slotState,hasDailyTotal);
  const fieldSources=videoSlotFieldSources(old,parsed,hasDailyTotal,repairedLegacyConflict,sourceConflicts,slotConflict);
  return {hasDailyTotal,repairedLegacyConflict,sourceConflicts,fieldSources,
    dailyOrders:hasDailyTotal?old.orders:slots.reduce((sum,item)=>sum+item.orderCount,0)};
}
function mergeVideoSlotEvidence(old,parsed,hasDailyTotal,slotAdded) {
  const oldEvidence=old?.orderEvidence??[],incomingEvidence=parsed.orderEvidence;
  const videoOnlyOrEmpty=oldEvidence.every(row=>row.source?.startsWith('video:'));
  const mergedEvidence=videoOnlyOrEmpty?mergeVideoEvidence(oldEvidence,incomingEvidence):oldEvidence;
  const evidenceAdded=mergedEvidence.length>oldEvidence.length
    ||videoOnlyOrEmpty&&mergedEvidence.some((row,i)=>row!==oldEvidence[i]);
  const orderEvidence=hasDailyTotal
    ?mergedEvidence
    :mergeVideoEvidence(old?.ordersScope==='video_slots'?oldEvidence:[],slotAdded||evidenceAdded?incomingEvidence:[]);
  return {orderEvidence,evidenceAdded};
}
function preservedVideoSlotWorkFacts(old,parsed) {
  return {
    completed:old?.completed??parsed.completed,workingMin:old?.workingMin??parsed.workingMin,
    workConfirmed:old?.workConfirmed??parsed.workConfirmed,precision:old?.precision??parsed.precision,
    intervals:old?.intervals??parsed.intervals,estimatedIntervals:old?.estimatedIntervals??parsed.estimatedIntervals,
    estimatedExposureJustified:old?.estimatedExposureJustified||parsed.estimatedExposureJustified,
    exposureBlocks:old?.exposureBlocks?.length?old.exposureBlocks:parsed.exposureBlocks,
    appAccountedMin:old?.appAccountedMin??parsed.appAccountedMin,
    accountedConfirmed:old?.accountedConfirmed??parsed.accountedConfirmed
  };
}
function videoSlotEvidenceStatus(old,parsed,orderEvidence,dailyOrders,hasDailyTotal) {
  const evidenceMatchesTotal=orderEvidence.length===dailyOrders;
  return {
    evidenceComplete:hasDailyTotal
      ?Boolean((old.evidenceComplete||parsed.evidenceComplete)&&evidenceMatchesTotal)
      :Boolean(evidenceMatchesTotal&&parsed.evidenceComplete),
    rawComplete:hasDailyTotal?old.rawComplete:evidenceMatchesTotal
  };
}
function mergeVideoSlotDay(old,parsed,input,inputSource,suppliedSlotId,now) {
  const slotState=mergeVideoSlotRecord(old,input,inputSource,suppliedSlotId);
  const sourceState=mergeVideoSlotSources(old,parsed,slotState);
  const evidenceState=mergeVideoSlotEvidence(old,parsed,sourceState.hasDailyTotal,slotState.slotAdded);
  const {hasDailyTotal,repairedLegacyConflict,sourceConflicts,fieldSources,dailyOrders}=sourceState;
  const {slots}=slotState,{orderEvidence}=evidenceState;
  const merged={...(old??parsed),...parsed,
    source:hasDailyTotal?old.source:'video_slots',sourceHash:hasDailyTotal?old.sourceHash:fingerprint(slots.map(item=>[item.slotId,item.orderCount,item.sourceHash])),
    zone:old?.zone||parsed.zone,timezone:old?.timezone||parsed.timezone,
    orders:dailyOrders,ordersConfirmed:hasDailyTotal?old.ordersConfirmed:slots.length>0,
    ordersScope:hasDailyTotal?'daily':'video_slots',videoSlots:slots,fieldSources,orderEvidence,
    ...preservedVideoSlotWorkFacts(old,parsed),
    ...videoSlotEvidenceStatus(old,parsed,orderEvidence,dailyOrders,hasDailyTotal),
    sourceNotes:[...new Set([...(old?.sourceNotes??[]),...parsed.sourceNotes])].slice(0,20),
    manualTime:old?.manualTime??parsed.manualTime,confirmedAt:old?.confirmedAt??parsed.confirmedAt,
    importedAt:now,revision:(old?.revision??0)+1,revisions:old?.revisions??[],sourceConflicts};
  if(!slotState.slotAdded&&!slotState.slotConflictAdded&&!repairedLegacyConflict&&!evidenceState.evidenceAdded)return null;
  return normalizeDay(merged);
}

function initialHistorySourceConflicts(old,parsed,reconcilesVideoSlots) {
  return [...parsed.sourceConflicts,...(reconcilesVideoSlots
    ?(old.sourceConflicts??[]).filter(item=>!item.startsWith('Видео-слот '))
    :(old?.sourceConflicts??[]))];
}
function removeResolvedVideoDayConflict(old,parsed,sourceConflicts) {
  const oldOrderSource=String(old?.fieldSources?.orders?.source??'');
  const resolved=Boolean(old?.source?.startsWith('video:')&&old.ordersConfirmed
    &&old.fieldSources?.orders?.status==='CONFLICT'&&oldOrderSource&&!oldOrderSource.startsWith('video:')
    &&parsed.ordersConfirmed&&parsed.orders===old.orders);
  if(!resolved)return sourceConflicts;
  const mismatch=new RegExp('^Заказы: сохранено '+old.orders+', новый источник \\d+\\. Подтвердите итог дня\\.$');
  return sourceConflicts.filter(item=>!mismatch.test(item));
}
function historyGeographyConflict(old,input) {
  return old?.manualTime&&((input.zone&&input.zone!==old.zone)||(input.timezone&&input.timezone!==old.timezone));
}
function appendHistoryFactConflicts(old,parsed,reconcilesVideoSlots,sourceConflicts) {
  if(old?.ordersConfirmed&&parsed.ordersConfirmed&&old.orders!==parsed.orders&&!reconcilesVideoSlots)
    sourceConflicts.push('Заказы: сохранено '+old.orders+', новый источник '+parsed.orders+'. Подтвердите итог дня.');
  if(old?.accountedConfirmed&&parsed.accountedConfirmed&&old.appAccountedMin!==parsed.appAccountedMin)
    sourceConflicts.push('Часы Яндекса: сохранено '+old.appAccountedMin+' мин, новый источник '+parsed.appAccountedMin+' мин. Подтвердите итог дня.');
}
function resolveHistoryImportState(old,parsed,input) {
  const reconcilesVideoSlots=Boolean(old?.ordersScope==='video_slots'&&parsed.ordersConfirmed);
  let sourceConflicts=initialHistorySourceConflicts(old,parsed,reconcilesVideoSlots);
  sourceConflicts=removeResolvedVideoDayConflict(old,parsed,sourceConflicts);
  const geographyConflict=historyGeographyConflict(old,input);
  if(geographyConflict)sourceConflicts.push('Источник расходится с вручную выбранной местностью/часовым поясом. Сохранён ручной выбор.');
  appendHistoryFactConflicts(old,parsed,reconcilesVideoSlots,sourceConflicts);
  return {reconcilesVideoSlots,geographyConflict,sourceConflicts};
}
function preserveHistoryWork(old,parsed,merged) {
  if(old?.manualTime)return {...merged,intervals:old.intervals,workingMin:old.workingMin,precision:old.precision,
    workConfirmed:old.workConfirmed,manualTime:true,revisions:old.revisions,confirmedAt:old.confirmedAt,
    fieldSources:{...merged.fieldSources,workingMin:old.fieldSources.workingMin}};
  if(old?.workConfirmed&&!parsed.workConfirmed&&!(old.source===parsed.source&&old.source.startsWith('sheets_import:')))
    return {...merged,intervals:old.intervals,workingMin:old.workingMin,precision:old.precision,workConfirmed:true,
      fieldSources:{...merged.fieldSources,workingMin:old.fieldSources.workingMin}};
  return merged;
}
function reconcileHistoryOrderTotals(old,parsed,merged,reconcilesVideoSlots) {
  let result=merged;
  if(reconcilesVideoSlots)
    result={...result,ordersScope:'daily',sourceConflicts:[...new Set(result.sourceConflicts)],orderEvidence:parsed.orderEvidence};
  else if(old?.ordersConfirmed&&parsed.ordersConfirmed&&old.orders!==parsed.orders)
    result={...result,orders:old.orders,ordersConfirmed:old.ordersConfirmed,ordersScope:old.ordersScope,
      fieldSources:{...result.fieldSources,orders:{...old.fieldSources.orders,status:'CONFLICT'}}};
  if(old?.ordersConfirmed&&!parsed.ordersConfirmed)
    result={...result,orders:old.orders,ordersConfirmed:true,ordersScope:old.ordersScope,
      fieldSources:{...result.fieldSources,orders:old.fieldSources.orders}};
  return result;
}

function reconcileHistoryAccountedTime(old,parsed,result) {
  if(old?.accountedConfirmed&&!parsed.accountedConfirmed)
    result={...result,appAccountedMin:old.appAccountedMin,accountedConfirmed:true,
      fieldSources:{...result.fieldSources,appAccountedMin:old.fieldSources.appAccountedMin}};
  if(old?.accountedConfirmed&&parsed.accountedConfirmed&&old.appAccountedMin!==parsed.appAccountedMin)
    result={...result,appAccountedMin:old.appAccountedMin,
      fieldSources:{...result.fieldSources,appAccountedMin:{...old.fieldSources.appAccountedMin,status:'CONFLICT'}}};
  return result;
}

function reconcileHistoryFacts(old,parsed,merged,reconcilesVideoSlots) {
  let result=reconcileHistoryOrderTotals(old,parsed,merged,reconcilesVideoSlots);
  result=reconcileHistoryAccountedTime(old,parsed,result);
  if(!reconcilesVideoSlots) {
    const orders=new Map((old?.orderEvidence??[]).map(row=>[row.id,row]));
    for(const row of parsed.orderEvidence)orders.set(row.id,row);
    result={...result,orderEvidence:[...orders.values()]};
  }
  result.evidenceComplete=(old?.evidenceComplete||parsed.evidenceComplete)&&result.orderEvidence.length===result.orders;
  return result;
}
function mergeHistoryDay(data,old,parsed,input,incomingHash) {
  const state=resolveHistoryImportState(old,parsed,input);
  let merged={...parsed,zone:state.geographyConflict?old.zone:input.zone?parsed.zone:old?.zone??parsed.zone,
    timezone:state.geographyConflict?old.timezone:input.timezone?parsed.timezone:old?.timezone??profileFor(data,parsed.date)?.timezone??parsed.timezone,
    sourceHash:incomingHash,ordersScope:state.reconcilesVideoSlots?'daily':parsed.ordersConfirmed?'daily':old?.ordersScope??parsed.ordersScope,
    videoSlots:old?.videoSlots?.length?old.videoSlots:parsed.videoSlots,
    revision:(old?.revision??0)+1,revisions:old?.revisions??[],sourceConflicts:state.sourceConflicts};
  merged=preserveHistoryWork(old,parsed,merged);
  merged=reconcileHistoryFacts(old,parsed,merged,state.reconcilesVideoSlots);
  return normalizeDay(merged);
}


export function importDays(data,rows,source='history',now=new Date().toISOString()) {
  if(!Array.isArray(rows)||rows.length>5000) fail('Проверьте список дней.');
  const days={...data.days}; let changed=0,conflicts=0;
  for(const input of rows) {
    const inputSource=input.source??source;
    const suppliedSlotId=String(input.slotId??input.videoSlotId??'').trim();
    const isVideoSlot=Boolean(suppliedSlotId)||String(inputSource).startsWith('video:')&&input.ordersConfirmed===true;
    const parsed=normalizeDay({...input,source:inputSource,importedAt:now,...(isVideoSlot?{ordersScope:'video_slots'}:{})});
    const old=days[parsed.date];
    const incomingHash=fingerprint({...input,source:inputSource});
    if(!isVideoSlot&&old?.sourceHash===incomingHash) continue;
    if(isVideoSlot) {
      const merged=mergeVideoSlotDay(old,parsed,input,inputSource,suppliedSlotId,now);
      if(!merged)continue;
      days[parsed.date]=merged;changed++;conflicts+=merged.conflicts.length;
      continue;
    }
    const merged=mergeHistoryDay(data,old,parsed,input,incomingHash);
    days[parsed.date]=merged; changed++; conflicts+=merged.conflicts.length;
  }
  const id=`import-${fingerprint({rows,source})}`;
  if(!changed && data.imports.some(i=>i.id===id)) return data;
  return {...data,days,imports:[...data.imports.filter(i=>i.id!==id),{id,source,at:now,days:rows.length,changed,conflicts,parserVersion:'history-2',status:conflicts?'REVIEW':'IMPORTED'}]};
}
/** Read a video receipt from the persisted forecast day, never from an OCR dialog. */
export function videoImportReceipt(data,sourceHash=null,slotId=null) {
  const receipts=[];
  for(const d of Object.values(data?.days??{})) for(const slot of d.videoSlots??[]) {
    if(sourceHash!=null&&slot.sourceHash!==sourceHash||slotId!=null&&slot.slotId!==slotId)continue;
    const source=`video:${slot.sourceHash}`;
    const matchingEvidence=(d.orderEvidence??[]).filter(row=>row.source===source);
    const rows=matchingEvidence.length;
    const paired=matchingEvidence.filter(row=>row.acceptedMin!=null&&row.deliveredMin!=null&&row.confirmed).length;
    receipts.push({date:d.date,slotId:slot.slotId,sourceHash:slot.sourceHash,orders:slot.orderCount,
      rows,paired,dayOrders:d.orders,workConfirmed:d.workConfirmed===true,
      conflict:!!(d.conflicts?.length||d.sourceConflicts?.length||slot.conflicts?.length)});
  }
  receipts.sort((a,b)=>b.date.localeCompare(a.date)||b.slotId.localeCompare(a.slotId));
  return receipts[0]??null;
}
/** Rebuild forecast RAW from video orders already committed to Android SQLite. */
export function restoreVideoOrderEvidence(data,sourceHash,storedOrders,now=new Date().toISOString()) {
  if(!/^[0-9a-f]{64}$/.test(sourceHash)||!Array.isArray(storedOrders)||storedOrders.length>2000)
    fail('Неверный источник сохранённых заказов видео.');
  const source=`video:${sourceHash}`;
  let result=data;
  for(const d of Object.values(data.days)) {
    const slots=(d.videoSlots??[]).filter(slot=>slot.sourceHash===sourceHash);
    for(const slot of slots) {
      const start=slot.startedAt?.match(/T(\d{2}):(\d{2})/),end=slot.completedAt?.match(/T(\d{2}):(\d{2})/);
      const first=start?Number(start[1])*60+Number(start[2]):null;
      const last=end?Number(end[1])*60+Number(end[2]):null;
      const rows=storedOrders.filter(row=>row.date===d.date&&row.source===source
        &&(slots.length===1||first!=null&&last!=null&&row.visibleMin!=null
          &&row.visibleMin>=first&&row.visibleMin<=last));
      if(!rows.length)continue;
      result=importDays(result,[{date:d.date,slotId:slot.slotId,slotOrderCount:slot.orderCount,
        orders:slot.orderCount,ordersConfirmed:true,completed:true,source,sourceHash,
        startedAt:slot.startedAt,completedAt:slot.completedAt,orderEvidence:rows,
        evidenceComplete:rows.length===slot.orderCount
          &&rows.every(row=>row.confirmed&&row.acceptedMin!=null&&row.deliveredMin!=null),
        timezone:d.timezone,zone:d.zone,precision:'unknown',workConfirmed:false}],source,now);
    }
  }
  return result;
}
function groupFinanceSlotsByDate(entries) {
  const byDate=new Map();
  for(const entry of entries) {
    const list=byDate.get(entry.date);
    if(list) list.push(entry);
    else byDate.set(entry.date,[entry]);
  }
  return byDate;
}
function financeSlotTotals(list) {
  const orders=list.every(e=>e.dailyOrders!=null)?list.reduce((n,e)=>n+e.dailyOrders,0):null;
  const appAccountedMin=list.every(e=>e.dailyHours!=null)?list.reduce((n,e)=>n+e.dailyHours*60,0):null;
  return {orders,appAccountedMin,reliable:list.every(e=>!e.legacyReading)};
}
function unchangedFinanceSlotDay(old,sourceHash,orders,appAccountedMin,reliable,completed) {
  return old?.sourceHash===sourceHash&&old.ordersConfirmed===(orders!=null)&&old.accountedConfirmed===(appAccountedMin!=null&&reliable)&&old.completed===completed;
}

function normalizedFinanceSlotDay(data,date,old,clock,orders,appAccountedMin,reliable,sourceHash,completed) {
  const fieldSources={...old?.fieldSources};
  delete fieldSources.orders;delete fieldSources.appAccountedMin;
  const profile=old?.zone&&old?.timezone?null:profileFor(data,date);
  return normalizeDay({...old,date,zone:old?.zone??profile?.zone??'',timezone:old?.timezone??profile?.timezone??'Europe/Moscow',orders,appAccountedMin,ordersConfirmed:orders!=null,accountedConfirmed:appAccountedMin!=null&&reliable,fieldSources,completed,asOfMinute:date===clock.date?clock.minute:null,source:'finance-slots',sourceHash,revision:(old?.revision??0)+1});
}

function syncFinanceSlotDay(data,date,list,old,clock) {
  if(old&&old.source!=='finance-slots') return old;
  const {orders,appAccountedMin,reliable}=financeSlotTotals(list);
  if(appAccountedMin>1440) return old; // Legacy cumulative intervals are not a work day.
  const sourceHash=fingerprint(list.map(e=>[e.id,e.date,e.dailyOrders,e.dailyHours]));
  const completed=date<clock.date;
  if(unchangedFinanceSlotDay(old,sourceHash,orders,appAccountedMin,reliable,completed))return old;
  return normalizedFinanceSlotDay(data,date,old,clock,orders,appAccountedMin,reliable,sourceHash,completed);
}
function clearStaleFinanceSlotDays(days,byDate) {
  for(const [date,d] of Object.entries(days)) if(d.source==='finance-slots'&&!byDate.has(date)){
    if(!d.manualTime){delete days[date];continue;}
    if(d.orders!=null||d.appAccountedMin!=null||d.ordersConfirmed||d.accountedConfirmed){
      const fieldSources={...d.fieldSources};delete fieldSources.orders;delete fieldSources.appAccountedMin;
      days[date]=normalizeDay({...d,orders:null,ordersConfirmed:false,appAccountedMin:null,accountedConfirmed:false,fieldSources,revision:d.revision+1,sourceHash:null});
    }
  }
}
export function syncSlots(data,entries) {
  // Slot totals remain observations; they do not establish work intervals or availability.
  const byDate=groupFinanceSlotsByDate(entries),days={...data.days},clock=forecastClock(data);
  for(const [date,list] of byDate) {
    const day=syncFinanceSlotDay(data,date,list,days[date],clock);
    if(day) days[date]=day;
  }
  clearStaleFinanceSlotDays(days,byDate);
  return {...data,days};
}
function inferredHistoryRows(data,date) {
  const eligible=Object.values(data.days)
    .filter(d=>d.date<date&&d.completed&&!d.conflicts.length&&(d.workConfirmed||d.estimatedExposureJustified)&&d.workingMin>0)
    .sort((a,b)=>a.date.localeCompare(b.date))
    .slice(-28);
  const same=eligible.filter(d=>weekday(d.date)===weekday(date));
  return same.length>=3?same:eligible;
}

function repeatedWorkIntervals(rows,fallback) {
  const grouped=new Map();
  for(const d of rows) {
    const w=d.workConfirmed?d.intervals:d.estimatedIntervals;
    if(!w?.length)continue;
    const key=JSON.stringify(w.filter(i=>i.state==='WORK'));
    const g=grouped.get(key)??{n:0,list:w};
    g.n++;
    grouped.set(key,g);
  }
  const best=[...grouped.values()].sort((a,b)=>b.n-a.n)[0];
  return best?.n>=3?best.list:fallback;
}

export function inferredPlan(data,date) {
  const rows=inferredHistoryRows(data,date);
  const template=data.typicalPlan;
  let list=template?.intervals??[];
  if(!list.length)list=repeatedWorkIntervals(rows,list);
  const totals=rows.map(d=>d.workingMin).sort((a,b)=>a-b);
  const workingMin=list.length?workingMinutes(list):rows.length>=3?totals[Math.floor(totals.length/2)]:null;
  return {date,profileVersion:null,zone:template?.zone??rows.at(-1)?.zone??'',timezone:template?.timezone??rows.at(-1)?.timezone??'Europe/Moscow',intervals:list,workingMin,accountedMin:null,slotMin:null,rest:false,assumption:workingMin!=null?'Типовой график из истории — допущение':null,source:template?.source??'historical median'};
}
export function forecastCalibrationHistory(data,date,zone='') {
  const forecasts=new Map(data.snapshots.filter(s=>s.kind==='MORNING'&&!s.partialDayIssue&&s.date<date
    &&(s.zone??'')===zone&&Number.isFinite(s.uncalibratedCentral)).map(s=>[s.id,s]));
  const latest=new Map();
  for(const e of data.evaluations){
    const s=forecasts.get(e.forecastId);
    if(!s||!e.prospective||e.scope==='INTERVAL'||e.factDate!==s.date||!Number.isFinite(e.fact)) continue;
    const evaluatedAt=new Date(e.evaluatedAt);
    if(!Number.isFinite(evaluatedAt.getTime())||localClock(s.timezone,evaluatedAt).date>=date) continue;
    const previous=latest.get(s.date);
    if(!previous||e.factRevision>previous.e.factRevision||
        (e.factRevision===previous.e.factRevision&&e.evaluatedAt>previous.e.evaluatedAt)) latest.set(s.date,{e,s});
  }
  return [...latest].sort(([a],[b])=>a.localeCompare(b)).slice(-90)
    .map(([date,{e,s}])=>({date,fact:e.fact,cf:s.uncalibratedCentral}));
}
export function predict(data,date,plan=planDay(data,date)) {
  const profile=profileFor(data,date),zone=plan.zone??profile?.zone??'';
  return countForecast(data.days,date,{...plan,zone,modelVersion:FORECAST_VERSION,calibrationHistory:forecastCalibrationHistory(data,date,zone)});
}
export function backtest(data,cutoff){return validateCounts(data.days,cutoff,FORECAST_VERSION,planDay(data,cutoff).zone??profileFor(data,cutoff)?.zone??'');}
function forecastSnapshotRecord({estimate,id,date,kind,createdAt,signature,profile,fact,plan,clock,asOf,remainingMin,factAtIssue,remainingForecast,forecastBasis,expectedThrough,rawRemainingCentral,pace}) {
  const zone=profile?.zone??plan.zone??'';
  return {...estimate,id,date,kind,createdAt,signature,profileVersion:profile?.version??null,timezone:profile?.timezone??plan.timezone??'Europe/Moscow',zone,exposureDefinitionVersion:EXPOSURE_VERSION,
    plannedIntervals:copy(plan.intervals),atMinute:clock.minute,factAsOfMinute:asOf,remainingMin:kind==='NOWCAST'?remainingMin:null,
    factAtIssue:kind==='NOWCAST'?factAtIssue:null,forecastBasis,
    ...(remainingForecast?{remainingForecast,expectedThrough,rawRemainingCentral,pace}:{}),
    inputSummary:{planPrecision:plan.precision??null,plannedWorkingMin:plan.workingMin,sourceHash:estimate.sourceHash,
      trainingCutoff:estimate.trainingCutoff,knownFactRevision:kind==='NOWCAST'&&factAtIssue!=null?fact?.revision??null:null},
    partialDayIssue:kind==='MORNING'&&(clock.minute>(plan.intervals.filter(i=>i.state==='WORK')[0]?.start??0)||!!(fact?.ordersConfirmed||fact?.workConfirmed||fact?.accountedConfirmed))};
}
function forecastModelList(models,{modelId,estimate,profile,plan,createdAt,forecastData,date}) {
  if(models.some(m=>m.id===modelId)) return models;
  const {results,...validation}=backtest(forecastData,date);
  return [...models.slice(-199),{id:modelId,modelVersion:FORECAST_VERSION,profileVersion:profile?.version??null,zone:profile?.zone??plan.zone??'',trainedAt:createdAt,trainingDataCutoff:estimate.trainingCutoff,
    exposureDefinitionVersion:EXPOSURE_VERSION,features:estimate.features??['working exposure','weekday','recency 35 days'],type:estimate.selectedModel??'weighted-count-baseline',fit:estimate.fit??null,selection:estimate.selection??null,trainingN:estimate.comparableN,validation,sourceHash:estimate.sourceHash}];
}
/** Learn the relationship between current pace and the rest of the day from earlier issued nowcasts only. */
export function nowcastPaceFactor(data,date,zone,minute,done,expected){
  if(!Number.isFinite(expected)||expected<3||!Number.isFinite(done))return {factor:1,n:0};
  const snapshots=new Map(data.snapshots.filter(s=>s.kind==='NOWCAST'&&s.date<date&&(s.zone??'')===zone
    &&Math.abs((s.atMinute??-1440)-minute)<=120&&s.forecastBasis==='DAY_TOTAL'
    &&s.expectedThrough>=3&&Number.isFinite(s.rawRemainingCentral)&&s.rawRemainingCentral>0).map(s=>[s.id,s]));
  const byDay=new Map();
  for(const e of data.evaluations){
    const s=snapshots.get(e.forecastId);
    if(!s||!e.prospective||e.scope==='INTERVAL'||e.factDate!==s.date||e.fact<s.factAtIssue
      ||!Number.isFinite(Date.parse(e.evaluatedAt))||localClock(s.timezone,new Date(e.evaluatedAt)).date>=date)continue;
    const prev=byDay.get(s.date),near=Math.abs(s.atMinute-minute);
    if(prev&&(near>prev.near||(near===prev.near&&e.factRevision<=prev.revision)))continue;
    byDay.set(s.date,{near,revision:e.factRevision,x:(s.factAtIssue-s.expectedThrough)/s.expectedThrough,
      base:s.rawRemainingCentral,actual:e.fact-s.factAtIssue});
  }
  const rows=[...byDay].sort(([a],[b])=>a.localeCompare(b)).slice(-30).map(([,row])=>row);
  const coefficient=sample=>{
    let product=0,squared=0;
    for(const r of sample){const x=r.x*r.base;product+=x*(r.actual-r.base);squared+=x*x;}
    return squared?Math.max(0,Math.min(1,product/squared)):0;
  };
  const cap=delta=>Math.max(-.2,Math.min(.2,delta));
  let baseline=0,adjusted=0,n=0;
  for(let i=6;i<rows.length;i++){
    const r=rows[i],c=coefficient(rows.slice(0,i));
    baseline+=Math.abs(r.actual-r.base);
    adjusted+=Math.abs(r.actual-r.base*(1+cap(r.x*c)));
    n++;
  }
  return {factor:n>=6&&adjusted<baseline*.95?1+cap((done-expected)/expected*coefficient(rows)):1,n};
}

function forecastIssueEstimate(data,clock,kind,plan,fact) {
  if(kind!=='NOWCAST')return {asOf:clock.minute,remainingMin:null,estimate:predict(data,clock.date,plan),forecastBasis:'DAY_TOTAL'};
  // A finished actual is an evaluation input, never a new zero-error forecast.
  if(fact?.completed&&fact.ordersConfirmed)return null;
  const asOf=clock.minute;
  const remaining=plan.intervals.filter(i=>i.state==='WORK'&&i.end>asOf).map(i=>({...i,start:Math.max(asOf,i.start)}));
  const remainingMin=duration(remaining.map(i=>[i.start,i.end]));
  // Unknown start/end cannot be converted into a fictional hourly schedule.
  if(!plan.intervals.length||!remainingMin)return null;
  const projected=predict(data,clock.date,{...plan,intervals:remaining,workingMin:remainingMin});
  const knownThrough=fact?.asOfMinute??asOf;
  const factAtIssue=fact?.ordersConfirmed&&!fact.conflicts.length&&
    !fact.sourceConflicts.length&&knownThrough<=asOf?fact.orders:null;
  // Do not add a stale cumulative count to a forecast starting at the current
  // minute when orders in between could be missing.
  const dayTotal=factAtIssue!=null&&knownThrough===asOf;
  const elapsed=dayTotal&&fact.workConfirmed?fact.intervals.filter(i=>i.state==='WORK'&&i.start<asOf)
    .map(i=>({...i,end:Math.min(i.end,asOf)})):[];
  const elapsedMin=duration(elapsed.map(i=>[i.start,i.end]));
  const expectedThrough=elapsedMin?predict(data,clock.date,{...plan,intervals:elapsed,workingMin:elapsedMin}).central:null;
  const pace=dayTotal?nowcastPaceFactor(data,clock.date,plan.zone??'',asOf,factAtIssue,expectedThrough):{factor:1,n:0};
  const rawRemainingCentral=projected.central;
  let cumulative=0;
  const adjusted=pace.factor===1||projected.central==null?projected:{
    ...projected,central:Math.round(projected.central*pace.factor),
    lower:Math.floor(projected.lower*pace.factor),upper:Math.ceil(projected.upper*pace.factor),
    intervalForecasts:(projected.intervalForecasts??[]).map(w=>{
      const before=Math.round(cumulative*pace.factor);
      cumulative+=w.central;
      const central=Math.round(cumulative*pace.factor)-before;
      return {...w,central,lower:Math.min(central,Math.floor(w.lower*pace.factor)),
        upper:Math.max(central,Math.ceil(w.upper*pace.factor))};
    })
  };
  const remainingForecast={central:adjusted.central,lower:adjusted.lower,upper:adjusted.upper};
  const estimate=dayTotal&&adjusted.central!=null
    ? {...adjusted,central:adjusted.central+factAtIssue,lower:adjusted.lower+factAtIssue,upper:adjusted.upper+factAtIssue}
    : adjusted;
  return {asOf:factAtIssue!=null?knownThrough:asOf,remainingMin,estimate,factAtIssue,remainingForecast,
    forecastBasis:dayTotal?'DAY_TOTAL':'REMAINING_ONLY',expectedThrough,rawRemainingCentral,pace};

}

// A live screen may show a forecast as of the last trustworthy update,
// but this preview must not modify the morning forecast or its evaluation.
export function forecastScreenEstimate(data,clock,plan) {
  const fact=data.days[clock.date],known=fact?.asOfMinute;
  const usable=fact?.ordersConfirmed&&Number.isInteger(fact.orders)&&!fact.completed&&
    fact.ordersScope==='daily'&&Number.isInteger(known)&&known<=clock.minute&&
    !fact.conflicts.length&&!fact.sourceConflicts.length&&
    !Object.values(fact.fieldSources??{}).some(s=>s.status==='CONFLICT');
  if(usable){
    if(plan.intervals?.some(i=>i.state==='WORK')){
      const issue=forecastIssueEstimate(data,{...clock,minute:known},'NOWCAST',plan,fact);
      if(issue?.forecastBasis==='DAY_TOTAL'&&issue.estimate.central!=null)
        return {...issue.estimate,observedOrders:fact.orders,observedAtMinute:known};
    } else if(plan.workingMin!=null&&fact.workConfirmed&&Number.isFinite(fact.workingMin)&&fact.workingMin<=known){
      const remaining=Math.max(0,plan.workingMin-fact.workingMin);
      if(remaining>0){
        const prediction=predict(data,clock.date,{...plan,workingMin:remaining});
        if(prediction.central!=null)return {...prediction,central:prediction.central+fact.orders,
          lower:prediction.lower+fact.orders,upper:prediction.upper+fact.orders,
          observedOrders:fact.orders,observedAtMinute:known};
      }
    }
  }
  return predict(data,clock.date,plan);
}

export function ensureForecast(data,now=new Date(),kind='MORNING') {
  const p=currentProfile(data,now),clock=forecastClock(data,now);
  const existing=data.snapshots.filter(s=>s.date===clock.date&&s.kind===kind);
  if(kind==='MORNING'&&existing.length) return data;
  const plan=planDay(data,clock.date),fact=data.days[clock.date];
  const issue=forecastIssueEstimate(data,clock,kind,plan,fact);
  if(!issue||issue.estimate.central==null)return data;
  const {estimate,asOf}=issue;
  const signature=fingerprint({estimate,profile:p?.version??null,fact:fact?.revision,asOf:kind==='NOWCAST'?asOf:null,
    forecastBasis:issue.forecastBasis,factAtIssue:issue.factAtIssue,remainingForecast:issue.remainingForecast});
  if(kind==='NOWCAST'&&existing.at(-1)?.signature===signature) return data;
  const createdAt=now.toISOString(),id=`${kind}-${clock.date}-${fingerprint({createdAt,signature})}`;
  const result=forecastSnapshotRecord({...issue,id,date:clock.date,kind,createdAt,signature,profile:p,fact,plan,clock});
  const modelId=`${FORECAST_VERSION}-${estimate.sourceHash}-${p?.zone??plan.zone??''}`;
  const models=forecastModelList(data.models,{modelId,estimate,profile:p,plan,createdAt,forecastData:data,date:clock.date});
  return {...data,snapshots:[...data.snapshots,result],models};
}

function evaluatedOrderCount(d,start,end){
  if(!d.evidenceComplete||!d.workConfirmed||d.precision!=='intervals')return null;
  const work=d.intervals.filter(i=>i.state==='WORK').map(i=>[
    Math.max(start,i.start),Math.min(end,i.end)
  ]).filter(([a,b])=>b>a);
  if(duration(work)!==end-start)return null;
  const events=d.orderEvidence.map(row=>row.confirmed&&row.fieldSources?.deliveredMin?.status==='CONFIRMED'?row.deliveredMin:null);
  return events.some(t=>t==null)?null:events.filter(t=>t>=start&&t<end).length;
}
export function evaluateForecasts(data,now=new Date()) {
  const evaluations=[...data.evaluations],existing=new Set(evaluations.map(e=>e.id)),evaluatedAt=now.toISOString();
  for(const s of data.snapshots) {
    const d=data.days[s.date];
    if(!['MORNING','NOWCAST'].includes(s.kind)||s.central==null||!d?.ordersConfirmed||d.orders==null||
       d.conflicts.length||d.sourceConflicts.length) continue;
    const clock=localClock(s.timezone,now);
    if(s.date>clock.date)continue;
    const beforeIssue=!s.partialDayIssue;
    const endOfActual=d.intervals.reduce((end,w)=>w.state==='WORK'?Math.max(end,w.end):end,0);
    // An explicit same-day closure may be earlier than planned, but the
    // checkpoint cannot predate confirmed work or be in the future.
    const closed=d.completed&&(s.date<clock.date||(d.asOfMinute!=null&&d.asOfMinute>=endOfActual&&d.asOfMinute<=clock.minute));
    const append=(id,fact,prediction,scope,prospective,interval)=>{
      if(existing.has(id))return;
      existing.add(id);
      const signedError=fact-prediction.central, absoluteError=Math.abs(signedError);
      evaluations.push({id,forecastId:s.id,factDate:d.date,factRevision:d.revision,evaluatedAt,fact,
        signedError,absoluteError,percentageError:fact?absoluteError/fact:null,covered:fact>=prediction.lower&&fact<=prediction.upper,
        prospective,scope,kind:s.kind,errorConvention:'actual-minus-forecast',...(interval?{interval}:{})});
    };
    const id=`eval-${s.id}-${d.revision}`;
    if(closed&&(s.kind==='MORNING'||s.forecastBasis==='DAY_TOTAL'))append(id,d.orders,s,'DAY',beforeIssue);
    // Leave legacy NOWCAST amounts untouched: only newly issued intervals
    // have an unambiguous future-window interpretation.
    if(!s.forecastBasis)continue;
    const horizon=closed?1440:Math.min(d.asOfMinute??0,s.date===clock.date?clock.minute:1440);
    for(const part of s.intervalForecasts??[]){
      if(part.end>horizon||(s.atMinute??1440)>part.start)continue;
      const actual=evaluatedOrderCount(d,part.start,part.end);
      if(actual!=null)append(`${id}-${part.start}-${part.end}`,actual,part,'INTERVAL',true,{start:part.start,end:part.end});
    }
  }
  return {...data,evaluations};
}

export function forecastDay(data,date,overrides={}) {
  dayStamp(date);const plan=planDay(data,date,overrides);return {...plan,forecast:predict(data,date,plan),status:'SCENARIO'};
}
export function weekPlan(data,start,overrides={}) {
  dayStamp(start);
  const days=Array.from({length:7},(_,i)=>forecastDay(data,addDays(start,i),overrides));
  const known=days.every(d=>d.forecast.central!=null),knownHours=days.every(d=>d.accountedMin!=null);
  return {start,days,central:known?days.reduce((n,d)=>n+d.forecast.central,0):null,
    // Summed bands retain correlated day risk; no independent Poisson confidence claim.
    lower:known?days.reduce((n,d)=>n+d.forecast.lower,0):null,upper:known?days.reduce((n,d)=>n+d.forecast.upper,0):null,
    accountedMin:knownHours?days.reduce((n,d)=>n+d.accountedMin,0):null,workingMin:days.every(d=>d.workingMin!=null)?days.reduce((n,d)=>n+d.workingMin,0):null};
}
export function saveScenario(data,name,start,overrides,now=new Date().toISOString()) {
  const scenario=weekPlan(data,start,overrides),id=`scenario-${fingerprint({name,start,now})}`;
  return {...data,scenarios:[...data.scenarios.slice(-19),{id,name:String(name??'План').slice(0,80),start,createdAt:now,overrides:copy(overrides),snapshot:scenario}]};
}
function forecastReportDayLines(rows) { return rows.map(d=>`| ${d.date} | ${d.orders??'неизвестно'}${d.ordersConfirmed?'':' (не подтверждено)'} | ${d.workingMin??'неизвестно'}${d.workConfirmed?'':' (не подтверждено)'} | ${d.appAccountedMin??'неизвестно'} | ${d.unavailableMin??'неизвестно'} | ${d.precision} | ${d.revision} | ${d.source.replace(/[|\n]/g,' ')} | ${d.conflicts.join('; ').replace(/[|\n]/g,' ')} |`); }
function forecastReportSnapshotLines(data) { return data.snapshots.slice(-60).map(s=>`- ${s.id}: ${s.createdAt}; ${s.kind}; ${s.date}; ${s.central??'—'} [${s.lower??'—'}; ${s.upper??'—'}]; n=${s.comparableN}; cutoff=${s.trainingCutoff}; hash=${s.sourceHash}; profile=${s.profileVersion}; model=${s.modelVersion}; поздняя фиксация=${Boolean(s.partialDayIssue)}.`); }
function forecastReportModelLines(data) { return data.models.slice(-20).map(m=>`- ${m.id}: выбран ${m.type}; обновлён ${m.trainedAt}; cutoff=${m.trainingDataCutoff}; n=${m.trainingN??'—'}; MAE=${m.validation?.mae??'—'}; baseline MAE=${m.validation?.baselineMAE??'—'}; bias=${m.validation?.bias??'—'}; coverage=${m.validation?.coverage??'—'}; проверенных дней=${m.validation?.n??0}; обученный кандидат=${m.fit?.type??'нет достаточных данных'}; подтверждённых дат=${m.fit?.days??0}; окон=${m.fit?.observations??0}.`); }
function forecastReportHourStatusLines(rows) { return rows.map(d=>`- ${d.date}: работа=${d.fieldSources.workingMin.status}; учёт=${d.fieldSources.appAccountedMin.status}; RAW=${d.orderEvidence.length}/${d.orders??'неизвестно'}; перечень=${d.rawComplete?'полный':'частичный'}; временные поля=${d.evidenceComplete?'полные':'частичные'}.`); }
function forecastReportEvaluationLines(data) { return data.evaluations.slice(-60).map(e=>`- ${e.id}; факт v${e.factRevision}=${e.fact}; ошибка=${e.signedError}; в диапазоне=${e.covered}; без ретроспекции=${e.prospective}.`); }
export function forecastReport(data) {
  const rows=Object.values(data.days).sort((a,b)=>a.date.localeCompare(b.date));
  return ['','## Локальный прогноз',`Модель: ${FORECAST_VERSION}; экспозиция: ${EXPOSURE_VERSION}.`,`Профилей: ${data.profiles.length}; дней: ${rows.length}; выпусков: ${data.snapshots.length}; оценок: ${data.evaluations.length}; архивных выпусков: ${data.archive?.forecasts?.length??0}.`,
    'WORK = готовность принимать заказ или выполнение доставки. Часы Яндекса отдельно. UNKNOWN не является нулевым спросом.',
    '| Дата | Заказы | Рабочие мин | Часы Яндекса, мин | Паузы, мин | Точность | Ревизия | Источник | Конфликты |','|---|---:|---:|---:|---:|---|---:|---|---|',
    ...forecastReportDayLines(rows),
    '','Выпуски (неизменяемые):',...forecastReportSnapshotLines(data),
    'Реестр моделей:',...forecastReportModelLines(data),
    'Статусы часов:',...forecastReportHourStatusLines(rows),
    'Оценки ревизий:',...forecastReportEvaluationLines(data),
    'Персональные профили, полные снимки и журнал импорта находятся в JSON-копии. Сценарии не входят в обучение.',''].join('\n');
}
