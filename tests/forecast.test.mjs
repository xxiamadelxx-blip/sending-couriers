import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyForecast,saveProfile,planDay,inferredPlan,parseWindows,saveDay,saveTimeline,importDays,normalizeForecast,predict,backtest,ensureForecast,evaluateForecasts,weekPlan,saveScenario,localClock,addDays,syncSlots,forecastClock,mergeForecast,videoImportReceipt,restoreVideoOrderEvidence,forecastReport} from '../web/forecast.mjs';
import {emptyState,normalizeState,mergeImport,upsertEntry,calculate,forecastFinances,setPaymentTerms} from '../web/core.mjs';
import {COUNT_CONFIG,validCountModel,resetCountModels,installCountModels,exportCountModels} from '../web/forecast-count.mjs';
const profile=(data=emptyForecast(),patch={})=>saveProfile(data,{effectiveFrom:'2026-01-01',timezone:'Europe/Moscow',zone:'Test',outsidePayment:'UNKNOWN',week:Array.from({length:7},()=>({intervals:parseWindows('09:00–14:00;17:00–21:00'),accountedMin:840})),...patch},'2026-01-01T00:00:00Z');
const confirmed=(date,orders=27)=>({date,orders,ordersConfirmed:true,precision:'intervals',intervals:[...parseWindows('09:00–14:00;17:00–21:00'),...parseWindows('07:00–09:00;14:00–17:00','UNAVAILABLE')],workConfirmed:true,appAccountedMin:840,accountedConfirmed:true});
test('same displayed minute does not become known zero delivery duration',()=>{
 const entry={...confirmed('2026-10-01',2),orderEvidence:[{id:'same-minute',visibleMin:600,acceptedMin:600,deliveredMin:600,confirmed:true},{id:'ordinary',visibleMin:630,acceptedMin:610,deliveredMin:630,confirmed:true}],evidenceComplete:true};
 const d=saveDay(profile(),entry).days[entry.date];
 assert.equal(d.orderEvidence.length,2);assert.equal(d.availableNoOrderMin,null);assert.equal(d.onOrderMin,null);
});
test('daily normalization preserves provenance and is stable after reload',()=>{
 const date='2026-10-01',raw={...confirmed(date,1),source:'manual',orderEvidence:[{id:'order-1',visibleMin:615,acceptedMin:600,deliveredMin:630,source:'manual',confirmed:true,fieldSources:{acceptedMin:{status:'CONFIRMED',source:'receipt'},deliveredMin:{status:'CONFIRMED',source:'receipt'}}}],evidenceComplete:true};
 const before=JSON.stringify(raw),first=normalizeForecast({...emptyForecast(),days:{[date]:raw}}),saved=JSON.parse(JSON.stringify(first)),reloaded=normalizeForecast(saved),day=reloaded.days[date];
 assert.deepEqual(reloaded,first);assert.equal(JSON.stringify(raw),before);
 assert.equal(day.orderEvidence[0].fieldSources.acceptedMin.status,'CONFIRMED');
 assert.equal(day.orderEvidence[0].fieldSources.deliveredMin.source,'receipt');
 assert.equal(day.onOrderMin,30);assert.equal(day.availableNoOrderMin,510);
});
function history(n=30) { let d=profile();for(let i=0;i<n;i++)d=saveDay(d,confirmed(addDays('2026-09-01',i),27+i%3));return d; }
test('forecast report keeps sorted rows, section order and sanitized source text',()=>{
 const day=(date,patch={})=>({date,orders:4,ordersConfirmed:true,workingMin:390,workConfirmed:true,appAccountedMin:840,unavailableMin:450,precision:'intervals',revision:3,source:'manual',conflicts:[],fieldSources:{workingMin:{status:'CONFIRMED'},appAccountedMin:{status:'CONFIRMED'}},orderEvidence:[{id:'o1'}],rawComplete:true,evidenceComplete:true,...patch});
 const report=forecastReport({profiles:[{}],days:{'2026-10-02':day('2026-10-02'),'2026-10-01':day('2026-10-01',{ordersConfirmed:false,workConfirmed:false,source:'video|import\nsource',conflicts:['order|count\nconflict'],fieldSources:{workingMin:{status:'UNKNOWN'},appAccountedMin:{status:'CONFIRMED'}},rawComplete:false,evidenceComplete:false})},snapshots:[],models:[],evaluations:[],archive:{forecasts:[]}});
 const lines=report.split('\n'),first='| 2026-10-01 | 4 (не подтверждено) | 390 (не подтверждено) | 840 | 450 | intervals | 3 | video import source | order count conflict |',second='| 2026-10-02 | 4 | 390 | 840 | 450 | intervals | 3 | manual |  |';
 assert.ok(lines.includes('Профилей: 1; дней: 2; выпусков: 0; оценок: 0; архивных выпусков: 0.'));
 assert.ok(lines.includes(first));assert.ok(lines.includes(second));assert.ok(lines.indexOf(first)<lines.indexOf(second));
 const sections=['Выпуски (неизменяемые):','Реестр моделей:','Статусы часов:','Оценки ревизий:'],sectionIndexes=sections.map(x=>lines.indexOf(x));
 assert.ok(sectionIndexes.every(i=>i>=0));assert.deepEqual(sectionIndexes,[...sectionIndexes].sort((a,b)=>a-b));
 assert.ok(lines.includes('- 2026-10-01: работа=UNKNOWN; учёт=CONFIRMED; RAW=1/4; перечень=частичный; временные поля=частичные.'));
});
test('schema 1–6 migration retains money, slots, unknowns, forecast backup and old merge',()=>{
 let s=emptyState();s=upsertEntry(s,{date:'2026-10-01',dailyHours:14,dailyOrders:27,reward:2400,tips:80});s.forecast=history(5);
 const before=calculate(s,'2026-09-18');const reloaded=normalizeState(JSON.parse(JSON.stringify(s)));
 assert.equal(reloaded.schemaVersion,6);assert.deepEqual(reloaded.forecast,s.forecast);assert.deepEqual(calculate(reloaded,'2026-09-18'),before);
 const merged=mergeImport(reloaded,{schemaVersion:5,entries:[],settings:{},closures:{}});assert.deepEqual(merged.forecast,s.forecast);
 for(const v of [1,2,3,4,5,6])assert.equal(normalizeState({schemaVersion:v,entries:[]}).schemaVersion,6);
 assert.throws(()=>normalizeState({...s,schemaVersion:7}));assert.throws(()=>normalizeForecast({...s.forecast,version:2}));
});
test('14-hour report / 9-hour work: pauses excluded from demand, financial axis unchanged',()=>{
 const data=saveDay(profile(),confirmed('2026-10-01'));const d=data.days['2026-10-01'];
 assert.equal(d.workingMin,540);assert.equal(d.unavailableMin,300);assert.equal(d.orders/(d.workingMin/60),3);assert.equal(d.orders/(d.appAccountedMin/60),27/14);
 assert.equal(d.availableNoOrderMin,null);assert.equal(d.countedNonWorkingMin,0);
 const unknown=saveDay(data,{date:d.date,appAccountedMin:null,accountedConfirmed:false}).days[d.date];assert.equal(unknown.appAccountedMin,null);
});
test('ready with no orders is WORK; offline switch does not remove ongoing delivery; pause conflict retained',()=>{
 let data=saveDay(profile(),{date:'2026-10-01',orders:0,ordersConfirmed:true,precision:'intervals',intervals:parseWindows('09:00–18:00'),workConfirmed:true,evidenceComplete:true});
 assert.equal(data.days['2026-10-01'].workingMin,540);assert.equal(data.days['2026-10-01'].unavailableMin,0);assert.equal(data.days['2026-10-01'].availableNoOrderMin,540);
 data=saveDay(data,{...confirmed('2026-10-02'),orderEvidence:[{id:'order',acceptedMin:13*60+50,deliveredMin:14*60+20,confirmed:true}],orders:1});
 assert.equal(data.days['2026-10-02'].orderEvidence.length,1);assert.equal(data.days['2026-10-02'].onOrderMin,30);assert.ok(data.days['2026-10-02'].conflicts.length);
 assert.equal(predict(data,'2026-10-03').comparableN,1);
});
test('total-only work never invents time bins; unknown and reconstruction never train',()=>{
 let data=profile();data=saveDay(data,{date:'2026-10-01',orders:27,ordersConfirmed:true,workingMin:540,workConfirmed:true,precision:'total'});
 assert.deepEqual(data.days['2026-10-01'].intervals,[]);assert.equal(predict(data,'2026-10-02').central,27);
 const changed=importDays(data,[{date:'2026-09-30',orders:1000,ordersConfirmed:true,workingMin:540,precision:'total',workConfirmed:false,source:'reconstruction'}]);assert.equal(predict(changed,'2026-10-02').central,27);
});
test('repeated imports preserve manual correction, show source disagreement and keep complete facts',()=>{
 const row={...confirmed('2026-10-01'),workConfirmed:false,intervals:[]};let data=importDays(profile(),[row],'test');data=saveDay(data,confirmed('2026-10-01'));
 const once=importDays(data,[row],'test');assert.deepEqual(once,data);
 const conflict=importDays(data,[{...row,orders:30}],'new-source');assert.equal(conflict.days[row.date].orders,27);assert.equal(conflict.days[row.date].workingMin,540);assert.ok(conflict.days[row.date].conflicts.length);
 const partial=importDays(data,[{date:row.date,orders:null,precision:'unknown'}],'partial');assert.equal(partial.days[row.date].orders,27);assert.equal(partial.days[row.date].appAccountedMin,840);
});
test('overlapping same-state intervals form a union; opposite states reject; overnight splits local days',()=>{
 let data=saveTimeline(profile(),{date:'2026-10-01',orders:0,ordersConfirmed:true,precision:'intervals',intervals:parseWindows('22:00–02:00'),workConfirmed:true});
 assert.equal(data.days['2026-10-01'].workingMin,120);assert.equal(data.days['2026-10-02'].workingMin,120);
 data=saveDay(data,{date:'2026-10-03',precision:'intervals',workConfirmed:true,intervals:parseWindows('09:00–12:00;11:00–15:00')});assert.equal(data.days['2026-10-03'].workingMin,360);
 assert.throws(()=>saveDay(data,{date:'2026-10-04',precision:'intervals',intervals:[...parseWindows('09:00–15:00'),...parseWindows('12:00–13:00','UNAVAILABLE')]}));
});
test('profile changes are versioned, future-only, with zero mandatory lunch and distinct payment time',()=>{
 let data=profile();const old=planDay(data,'2026-10-01');data=saveProfile(data,{...data.profiles[0],effectiveFrom:'2026-10-02',outsidePayment:'NO',week:Array.from({length:7},()=>({intervals:parseWindows('10:00–19:00')}))});
 assert.deepEqual(planDay(data,'2026-10-01'),old);assert.equal(planDay(data,'2026-10-02').workingMin,540);assert.equal(planDay(data,'2026-10-02').accountedMin,540);
 const fresh=emptyForecast();assert.equal(planDay(fresh,'2026-10-01').workingMin,null);
});
test('immutable daily snapshot, no future leakage, separate nowcast and evaluation revisions',()=>{
 let data=history();const now=new Date('2026-10-01T03:00:00Z');data=ensureForecast(data,now);const morning=JSON.stringify(data.snapshots[0]);assert.equal(data.models.length,1);const model=JSON.stringify(data.models[0]);
 assert.equal(data.snapshots[0].trainingCutoff,'2026-09-30');
 data=saveDay(data,{...confirmed('2026-10-01',300),completed:false,asOfMinute:1020});data=ensureForecast(data,new Date('2026-10-01T14:00:00Z'));assert.equal(data.snapshots.length,1);assert.equal(JSON.stringify(data.snapshots[0]),morning);
 data=ensureForecast(data,new Date('2026-10-01T14:00:00Z'),'NOWCAST');assert.equal(data.snapshots.length,2);assert.equal(data.snapshots[1].remainingMin,240);assert.equal(data.snapshots[1].factAtIssue,300);assert.equal(data.snapshots[1].central,data.snapshots[1].factAtIssue+data.snapshots[1].remainingCentral);assert.equal(data.snapshots[0].inputSliceRef,data.models[0].id);assert.ok(data.models[0].inputSlice.days.length);assert.equal(data.models.length,1);assert.equal(JSON.stringify(data.models[0]),model);
 data=evaluateForecasts(data,new Date('2026-10-02T04:00:00Z'));assert.equal(data.evaluations.length,0,'unfinished day cannot evaluate a whole-day forecast');
 const originalForecast=data.snapshots[0].central;
 data=saveDay(data,{date:'2026-10-01',completed:true});data=evaluateForecasts(data,new Date('2026-10-02T04:00:00Z'));assert.equal(data.evaluations.length,2);assert.equal(data.evaluations[0].signedError,300-originalForecast,'error is factual minus forecast');assert.equal(data.evaluations[1].signedError,300-data.snapshots[1].central);data=saveDay(data,confirmed('2026-10-01',0));data=evaluateForecasts(data,new Date('2026-10-02T04:00:00Z'));assert.equal(data.evaluations.length,4);assert.equal(data.evaluations.at(-1).percentageError,null);assert.equal(JSON.stringify(data.snapshots[0]),morning);
 const withoutFuture=predict(data,'2026-10-01');data=saveDay(data,confirmed('2026-10-10',10000));assert.deepEqual(predict(data,'2026-10-01'),withoutFuture);
});
test('walk-forward has no in-sample error and reports baseline, sample size and calibration honestly',()=>{
 const data=history(),quality=backtest(data,'2026-10-01');assert.ok(quality.n>10);for(const k of ['mae','bias','wape','smape','coverage','baselineMAE'])assert.ok(Number.isFinite(quality[k]));
 assert.equal(backtest(profile(),'2026-10-01').n,0);assert.equal(predict(profile(),'2026-10-01').central,null);
});
test('week scenarios never train or change facts, rest is explicit zero, saved scenario stays separate',()=>{
 let data=history();const old=JSON.stringify(data.days),base=weekPlan(data,'2026-10-01'),overrides={'2026-10-01':{workingMin:0,accountedMin:240}};
 const edited=weekPlan(data,'2026-10-01',overrides);assert.equal(edited.days[0].forecast.central,0);assert.equal(edited.days[0].accountedMin,240);assert.ok(edited.central<base.central);
 data=saveScenario(data,'Test','2026-10-01',overrides);assert.equal(JSON.stringify(data.days),old);assert.equal(data.scenarios.length,1);assert.deepEqual(predict(data,'2026-10-01'),predict({...data,scenarios:[]},'2026-10-01'));
});
test('manual slot totals are recognized automatically; same-date slots are not double-counted in forecast finances',()=>{
 let s=upsertEntry(emptyState(),{date:'2026-10-01',dailyHours:14,dailyOrders:27,reward:0});s.forecast=syncSlots(profile(),s.entries);assert.equal(s.forecast.days['2026-10-01'].workConfirmed,false);assert.equal(s.forecast.days['2026-10-01'].ordersConfirmed,true);
 s.forecast=saveDay(s.forecast,confirmed('2026-10-01'));const f=forecastFinances(s,'2026-10-01',{},'2026-10-02');assert.equal(f.weekFinancial.rows[0].orders,27);assert.equal(f.weekFinancial.rows[0].accountedMin,840);
});
test('slot sync sums complete dates, keeps partial totals unknown and marks legacy time unconfirmed',()=>{
 const data=profile(),clock=forecastClock(data),past=addDays(clock.date,-1),unknown=addDays(clock.date,-2);
 const synced=syncSlots(data,[
  {id:'today-a',date:clock.date,dailyHours:3,dailyOrders:5},
  {id:'today-b',date:clock.date,dailyHours:4,dailyOrders:7},
  {id:'legacy-a',date:past,dailyHours:1.5,dailyOrders:4,legacyReading:true},
  {id:'legacy-b',date:past,dailyHours:0.5,dailyOrders:3},
  {id:'partial-a',date:unknown,dailyHours:1,dailyOrders:null},
  {id:'partial-b',date:unknown,dailyHours:null,dailyOrders:3}
 ]);
 const today=synced.days[clock.date],legacy=synced.days[past],partial=synced.days[unknown];
 assert.equal(today.orders,12);assert.equal(today.appAccountedMin,420);assert.equal(today.ordersConfirmed,true);assert.equal(today.accountedConfirmed,true);
 assert.equal(today.completed,false);assert.ok(today.asOfMinute>=0&&today.asOfMinute<1440);assert.equal(today.workConfirmed,false);
 assert.equal(legacy.orders,7);assert.equal(legacy.appAccountedMin,120);assert.equal(legacy.ordersConfirmed,true);assert.equal(legacy.accountedConfirmed,false);assert.equal(legacy.completed,true);
 assert.equal(partial.orders,null);assert.equal(partial.appAccountedMin,null);assert.equal(partial.ordersConfirmed,false);assert.equal(partial.accountedConfirmed,false);
});
test('slot sync is idempotent for unchanged records and revises changed source facts',()=>{
 const data=profile(),date=forecastClock(data).date,entries=[
  {id:'first',date,dailyHours:3,dailyOrders:5},
  {id:'second',date,dailyHours:4,dailyOrders:7}
 ];
 const first=syncSlots(data,entries),original=first.days[date],again=syncSlots(first,entries);
 assert.deepEqual(again.days[date],original);
 const revised=syncSlots(first,[{...entries[0],dailyOrders:6},entries[1]]);
 assert.equal(revised.days[date].orders,13);assert.equal(revised.days[date].revision,original.revision+1);assert.notEqual(revised.days[date].sourceHash,original.sourceHash);
});
test('slot sync preserves other day sources and cleans stale finance facts without erasing manual time',()=>{
 const date=addDays(forecastClock(profile()).date,-3),manual=saveDay(profile(),{...confirmed(date,9),source:'sheet-import'});
 const protectedDay=syncSlots(manual,[{id:'slot',date,dailyHours:4,dailyOrders:8}]).days[date];
 assert.deepEqual(protectedDay,manual.days[date]);
 const seeded=syncSlots(profile(),[
  {id:'remove',date:addDays(date,-1),dailyHours:2,dailyOrders:4},
  {id:'keep',date,dailyHours:2,dailyOrders:4}
 ]);
 const keep={...seeded.days[date],manualTime:true,precision:'total',workingMin:360,workConfirmed:true};
 const withManualTime={...seeded,days:{...seeded.days,[date]:keep}};
 const refreshed=syncSlots(withManualTime,[{id:'keep',date,dailyHours:3,dailyOrders:5}]).days[date];
 assert.equal(refreshed.workingMin,360);assert.equal(refreshed.workConfirmed,true);assert.equal(refreshed.manualTime,true);
 const cleaned=syncSlots(withManualTime,[]),retained=cleaned.days[date];
 assert.equal(cleaned.days[addDays(date,-1)],undefined);
 assert.equal(retained.manualTime,true);assert.equal(retained.workingMin,360);assert.equal(retained.workConfirmed,true);
 assert.equal(retained.orders,null);assert.equal(retained.appAccountedMin,null);assert.equal(retained.ordersConfirmed,false);assert.equal(retained.accountedConfirmed,false);
 assert.equal(retained.sourceHash,'');assert.equal(retained.revision,keep.revision+1);
 assert.equal(retained.fieldSources.orders.status,'UNKNOWN');assert.equal(retained.fieldSources.appAccountedMin.status,'UNKNOWN');
});
test('slot sync accepts 24 hours and ignores cumulative totals above one day',()=>{
 const data=profile(),date=addDays(forecastClock(data).date,-5),atLimit=syncSlots(data,[{id:'limit',date,dailyHours:24,dailyOrders:0}]);
 assert.equal(atLimit.days[date].appAccountedMin,1440);assert.equal(atLimit.days[date].accountedConfirmed,true);
 const tooLong=[{id:'first',date,dailyHours:12,dailyOrders:4},{id:'second',date,dailyHours:13,dailyOrders:3}];
 assert.equal(syncSlots(data,tooLong).days[date],undefined);
 assert.deepEqual(syncSlots(atLimit,tooLong).days[date],atLimit.days[date]);
});
test('profile timezone is independent of VPN/device; minimum hours and critical pace version with existing terms',()=>{
 assert.equal(localClock('Asia/Vladivostok',new Date('2026-10-01T16:00:00Z')).date,'2026-10-02');
 let s=setPaymentTerms(emptyState(),{effectivePeriodStart:'2026-10-02',hourlyRate:400,basePace:1.85,premiumPace:2.8,paceBonusPercent:5,cycleBonusPercent:5,minimumHours:90,criticalPace:1.8});
 s=upsertEntry(s,{date:'2026-10-03',dailyHours:80,dailyOrders:148,reward:0});const c=calculate(s,'2026-10-02').paymentConditions;assert.equal(c.minimumHours,90);assert.equal(c.missingHours,10);assert.equal(c.paceMet,true);assert.equal(c.status,'risk');
});
test('a future timezone profile cannot shift the current date or snapshot',()=>{
 let data=profile();data=saveProfile(data,{...data.profiles[0],effectiveFrom:'2026-11-01',timezone:'Asia/Vladivostok'});
 const now=new Date('2026-10-01T19:30:00Z');assert.equal(forecastClock(data,now).date,'2026-10-01');data=saveDay(data,{...confirmed('2026-09-30'),zone:'Test'});data=ensureForecast(data,now);assert.equal(data.snapshots[0].date,'2026-10-01');assert.equal(data.snapshots[0].atMinute,1350);
});
test('a higher imported revision cannot replace manual time or a confirmed payment denominator',()=>{
 const data=saveDay(profile(),confirmed('2026-10-01'));
 let incoming=saveDay(profile(),{...confirmed('2026-10-01'),workingMin:300,precision:'total',intervals:[],appAccountedMin:540});incoming.days['2026-10-01'].revision=99;incoming.days['2026-10-01'].manualTime=false;
 const merged=mergeForecast(data,incoming);assert.equal(merged.days['2026-10-01'].workingMin,540);assert.equal(merged.days['2026-10-01'].appAccountedMin,840);assert.ok(merged.days['2026-10-01'].conflicts.length);
 const imported=importDays(data,[{...confirmed('2026-10-01'),appAccountedMin:540}]);assert.equal(imported.days['2026-10-01'].appAccountedMin,840);assert.ok(imported.days['2026-10-01'].conflicts.length);
});
test('forecast state merge unions video slots once and gives a daily total authority',()=>{
 const date='2026-10-13',slot=(slotId,orders,hash)=>({date,orders,ordersConfirmed:true,ordersScope:'video_slots',completed:true,workConfirmed:false,workingMin:null,precision:'unknown',slotId,source:`video:${hash}`,sourceHash:hash});
 const first=importDays(emptyForecast(),[slot('341234567',9,'a'.repeat(64))],'video_import','2026-10-31T12:00:00Z');
 const second=importDays(importDays(emptyForecast(),[slot('341234567',9,'a'.repeat(64))],'video_import','2026-10-31T12:00:00Z'),[slot('341234568',12,'b'.repeat(64))],'video_import','2026-10-31T12:01:00Z');
 const merged=mergeForecast(first,second),day=merged.days[date];
 assert.equal(day.orders,21);assert.equal(day.ordersScope,'video_slots');assert.equal(day.videoSlots.length,2);assert.deepEqual(day.sourceConflicts,[]);
 const daily=importDays(emptyForecast(),[{date,orders:26,ordersConfirmed:true,completed:true,workConfirmed:false,workingMin:481,precision:'total',estimatedExposureJustified:true,source:'sheets_import:history'}],'sheets_import:history');
 const reconciled=mergeForecast(merged,daily).days[date];
 assert.equal(reconciled.orders,26);assert.equal(reconciled.ordersScope,'daily');assert.equal(reconciled.videoSlots.length,2);assert.equal(reconciled.workingMin,481);assert.deepEqual(reconciled.sourceConflicts,[]);
});
test('forecast merge rejects edits to an immutable saved snapshot',()=>{
 let current=history();current=ensureForecast(current,new Date('2026-10-01T03:00:00Z'));
 const incoming=JSON.parse(JSON.stringify(current));assert.ok(incoming.snapshots.length);incoming.snapshots[0].partialDayIssue=!incoming.snapshots[0].partialDayIssue;
 assert.throws(()=>mergeForecast(current,incoming),/зафиксированный прогноз или профиль/);
});
test('today financial projection keeps the confirmed fact and predicts only the remaining plan',()=>{
 let s=emptyState();s.forecast=history();s.forecast=saveDay(s.forecast,{...confirmed('2026-10-01',100),completed:false,asOfMinute:17*60});
 let r=forecastFinances(s,'2026-10-01',{},'2026-10-01').weekFinancial.rows[0];assert.ok(r.orders>100&&r.orders<127);assert.equal(r.source,'fact+remaining');assert.equal(r.workingMin,540);assert.equal(r.accountedMin,840);
 s.forecast=saveDay(s.forecast,{date:'2026-10-01',completed:true});r=forecastFinances(s,'2026-10-01',{},'2026-10-01').weekFinancial.rows[0];assert.equal(r.orders,100);assert.equal(r.source,'fact');assert.equal(r.workingMin,540);assert.equal(r.accountedMin,840);
});
test('interval scenarios union overlaps and split midnight without shifting payment assumptions',()=>{
 const data=history(),start='2026-10-01';let week=weekPlan(data,start,{[start]:{workingMin:420,accountedMin:840,intervals:parseWindows('09:00–12:00;11:00–15:00')}});
 assert.equal(week.days[0].workingMin,360);
 week=weekPlan(data,start,{[start]:{workingMin:240,accountedMin:840,intervals:parseWindows('22:00–02:00')}});
 assert.equal(week.days[0].workingMin,120);assert.equal(week.days[1].workingMin,660);assert.equal(week.days[0].accountedMin,840);
});
test('first import can retain explicit source conflicts, and unfinished past totals remain incomplete',()=>{
 const imported=importDays(profile(),[{...confirmed('2026-10-01'),sourceConflicts:['Two sheets disagree']}]);assert.equal(imported.days['2026-10-01'].conflicts.length,1);
 let s=emptyState();s.forecast=saveDay(profile(),{...confirmed('2026-10-01',1),completed:false,asOfMinute:600});const rows=forecastFinances(s,'2026-10-01',{},'2026-10-02').weekFinancial.rows;assert.equal(rows[0].orders,null);
});
test('zero-count work retains uncertainty, and explicit historical zone supports later forecasts',()=>{
 let d=saveProfile(emptyForecast(),{effectiveFrom:'2026-10-02',zone:'My zone',week:Array.from({length:7},()=>({intervals:parseWindows('09:00–18:00'),accountedMin:540}))});
 d=saveDay(d,{date:'2026-10-01',zone:'My zone',timezone:'Europe/Moscow',orders:0,ordersConfirmed:true,workingMin:540,workConfirmed:true,precision:'total'});
 const p=predict(d,'2026-10-02');assert.equal(p.central,0);assert.ok(p.upper>0);assert.equal(p.comparableN,1);
 const unknown=importDays({...d,days:{}},[{date:'2026-10-01',orders:27,ordersConfirmed:true,workingMin:540,workConfirmed:true,precision:'total'}]);assert.equal(predict(unknown,'2026-10-02').central,null,'unknown zone is not mixed with selected district');
});
test('default-equivalent old payment rules can restore after new optional rule fields were saved',()=>{
 const rule={effectivePeriodStart:'2026-10-02',hourlyRate:400,basePace:1.85,premiumPace:2.8,paceBonusPercent:5,cycleBonusPercent:5};
 const s=setPaymentTerms(emptyState(),{...rule,minimumHours:80,criticalPace:1.85});assert.deepEqual(mergeImport(s,{schemaVersion:5,entries:[],settings:{paymentRules:[rule]}}).settings.paymentRules,s.settings.paymentRules);
});
test('invalid forecast record fields reject before state replacement',()=>{
 const data=history();assert.throws(()=>saveDay(data,{date:'2026-10-01',orders:true}));assert.throws(()=>normalizeForecast({...data,evaluations:[{id:'bad',forecastId:'x',factDate:'2026-10-01',factRevision:1,evaluatedAt:'2026-10-02T00:00:00Z',fact:'<img src=x>',signedError:0,absoluteError:0}]}));
});
test('video receipt survives persisted state reload and distinguishes rows from the slot total',()=>{
 const date='2026-11-01',hash='a'.repeat(64),source=`video:${hash}`;
 const imported={date,slotId:'341234567',source,sourceHash:hash,orders:28,slotOrderCount:28,
  ordersConfirmed:true,completed:true,workConfirmed:false,workingMin:null,precision:'unknown',
  orderEvidence:Array.from({length:28},(_,i)=>({id:`video-row-${i}`,visibleMin:480+i,
   source,confidence:'LIST_ROW_CROSSCHECKED',confirmed:false}))};
 const first=importDays(emptyForecast(),[imported],source,'2026-11-01T20:00:00Z');
 const saved=normalizeForecast(JSON.parse(JSON.stringify(first)));
 assert.deepEqual(videoImportReceipt(saved,hash,imported.slotId),{
  date,slotId:imported.slotId,sourceHash:hash,orders:28,rows:28,paired:0,
  dayOrders:28,workConfirmed:false,conflict:false});
 assert.equal(videoImportReceipt(saved,'b'.repeat(64),imported.slotId),null);
 assert.deepEqual(importDays(saved,[imported],source,'2026-11-01T20:01:00Z'),saved);
 assert.equal(predict(saved,'2026-11-02').comparableN,0,'unknown work must not train the hourly model');
});
test('an existing daily total no longer discards video rows, and old 0/28 state repairs from native facts',()=>{
 const date='2026-11-01',hash='b'.repeat(64),source=`video:${hash}`;
 const base=importDays(emptyForecast(),[{date,orders:28,ordersConfirmed:true,source:'manual'}],'manual');
 const slot={date,slotId:'348093482',source,sourceHash:hash,orders:28,ordersConfirmed:true,
  startedAt:'2026-11-01T09:58',completedAt:'2026-11-01T22:00'};
 const rows=Array.from({length:28},(_,i)=>({id:`m5-${i}`,date,visibleMin:720+i*20,source,
  acceptedMin:i<18?710+i*20:null,deliveredMin:i<18?720+i*20:null,confirmed:i<18}));
 const direct=importDays(base,[{...slot,orderEvidence:rows}],source);
 assert.equal(videoImportReceipt(direct,hash,slot.slotId).rows,28);
 assert.equal(videoImportReceipt(direct,hash,slot.slotId).paired,18);
 const broken=importDays(base,[slot],source);
 assert.equal(videoImportReceipt(broken,hash,slot.slotId).rows,0);
 const repaired=restoreVideoOrderEvidence(broken,hash,rows);
 const saved=normalizeForecast(JSON.parse(JSON.stringify(repaired)));
 assert.equal(videoImportReceipt(saved,hash,slot.slotId).rows,28);
 assert.equal(videoImportReceipt(saved,hash,slot.slotId).paired,18);
 assert.equal(saved.days[date].orders,28);
 assert.deepEqual(restoreVideoOrderEvidence(saved,hash,rows).days,saved.days);
 assert.equal(predict(saved,'2026-11-02').comparableN,0);
});
test('two video slots retain their separate rows under one confirmed daily count',()=>{
 const date='2026-11-01',first='a'.repeat(64),second='b'.repeat(64);
 let data=importDays(emptyForecast(),[{date,orders:2,ordersConfirmed:true,source:'manual'}]);
 for(const [index,hash] of [first,second].entries()) {
  const source=`video:${hash}`;
  data=importDays(data,[{date,slotId:`slot-${index}`,sourceHash:hash,source,orders:1,
   ordersConfirmed:true,orderEvidence:[{id:`order-${index}`,source,visibleMin:600+index*30}]}],source);
 }
 assert.equal(data.days[date].orders,2);
 assert.equal(data.days[date].orderEvidence.length,2);
 assert.equal(videoImportReceipt(data,second,'slot-1').rows,1);
});
test('time recovery enriches the same 28 saved orders without recounting a day',()=>{
 const date='2026-11-01',hash='c'.repeat(64),source=`video:${hash}`;
 const slot={date,slotId:'348093482',source,sourceHash:hash,orders:28,ordersConfirmed:true};
 const rows=Array.from({length:28},(_,i)=>({id:`video-order-${i}`,source,date,
   visibleMin:720+i*20,acceptedMin:i<14?710+i*20:null,
   deliveredMin:i<14?720+i*20:null,confirmed:i<14}));
 let data=importDays(emptyForecast(),[{...slot,orderEvidence:rows}],source);
 assert.equal(videoImportReceipt(data,hash,slot.slotId).paired,14);
 const enriched=rows.map((row,i)=>({...row,acceptedMin:710+i*20,
   deliveredMin:720+i*20,confirmed:true}));
 data=restoreVideoOrderEvidence(data,hash,enriched);
 assert.equal(videoImportReceipt(data,hash,slot.slotId).paired,28);
 assert.equal(data.days[date].orders,28);
 assert.equal(data.days[date].orderEvidence.length,28);
 assert.equal(data.days[date].evidenceComplete,true);
});
test('window forecasts exclude pauses, preserve total counts and remain absent for total-only time',()=>{
 const d=history(),p=predict(d,'2026-10-01');assert.equal(p.intervalForecasts.length,2);assert.equal(p.intervalForecasts.reduce((n,w)=>n+w.central,0),p.central);assert.deepEqual(p.intervalForecasts.map(w=>[w.start,w.end]),[[540,840],[1020,1260]]);assert.deepEqual(predict(d,'2026-10-01',{workingMin:540}).intervalForecasts,[]);
});
test('imported interval forecasts reject malformed lists, booleans and reversed bands before replacement',()=>{
 const d=ensureForecast(history(),new Date('2026-10-01T03:00:00Z'));
 for(const intervals of [{length:1},[{start:true,end:840,central:10,lower:5,upper:15}],[{start:840,end:540,central:10,lower:5,upper:15}],[{start:540,end:840,central:10,lower:15,upper:5}]]) {
   assert.throws(()=>normalizeForecast({...d,snapshots:[{...d.snapshots[0],intervalForecasts:intervals}]}));
 }
 assert.deepEqual(normalizeForecast(d).snapshots[0].intervalForecasts,d.snapshots[0].intervalForecasts);
});


const makeModel=()=>({
 config:COUNT_CONFIG,key:'test-key',
 fits:{
  bins:[{date:'2026-10-01',weekday:3,hour:9,start:540,exposure:.5,count:1,confirmed:true}],
  hourly:[{date:'2026-10-01',weekday:3,hour:9,start:540,exposure:.5,count:1,confirmed:true}],
  arrivalBins:[],visibleBins:[],
  step:30,timeKind:'deliveredMin',
  poisson:{beta:Array(32).fill(0),alpha:.2,dispersion:.3,estimatedAlpha:.4},
  nb:{beta:Array(32).fill(0),alpha:.2,dispersion:.3,estimatedAlpha:.4}
 },
 choice:{selected:'poisson',results:[{date:'2026-10-01',fact:1,baseline:1,poisson:1,nb:1}]},
 validation:{n:1,results:[{date:'2026-10-01',fact:1,predicted:1,baseline:1,error:0,covered:true}],
  mae:0,wape:0,bias:0,smape:0,baselineMAE:0,coverage:1}
});
const corruptions=[
 ['config',a=>{a.config='other'}],
 ['key',a=>{a.key=1}],
 ['selected model',a=>{a.choice.selected='other'}],
 ['bins type',a=>{a.fits.bins={}}],
 ['bins cap',a=>{a.fits.bins=Array(5001).fill(null)}],
 ['hourly type',a=>{a.fits.hourly=null}],
 ['hourly cap',a=>{a.fits.hourly=Array(5001).fill(null)}],
 ['choice result cap',a=>{a.choice.results=Array(91).fill(null)}],
 ['step',a=>{a.fits.step=15}],
 ['time kind',a=>{a.fits.timeKind='visible'}],
 ['bin date',a=>{a.fits.bins[0].date='bad'}],
 ['bin weekday',a=>{a.fits.bins[0].weekday=7}],
 ['bin hour',a=>{a.fits.bins[0].hour=24}],
 ['bin start',a=>{a.fits.bins[0].start=1440}],
 ['bin exposure',a=>{a.fits.bins[0].exposure=0}],
 ['bin count',a=>{a.fits.bins[0].count=1.5}],
 ['bin confirmation',a=>{a.fits.bins[0].confirmed=false}],
 ['hourly count',a=>{a.fits.hourly[0].count=-1}],
 ['choice date',a=>{a.choice.results[0].date='bad'}],
 ['choice fact',a=>{a.choice.results[0].fact=-1}],
 ['choice baseline',a=>{a.choice.results[0].baseline=Infinity}],
 ['choice model value',a=>{a.choice.results[0].poisson=-1}],
 ['fit beta length',a=>{a.fits.poisson.beta=Array(31).fill(0)}],
 ['fit beta bound',a=>{a.fits.poisson.beta[0]=12.1}],
 ['fit alpha',a=>{a.fits.poisson.alpha=-1}],
 ['fit dispersion',a=>{a.fits.nb.dispersion=-1}],
 ['fit estimated alpha',a=>{a.fits.nb.estimatedAlpha=NaN}],
 ['validation sample',a=>{a.validation.n=91}],
 ['validation results type',a=>{a.validation.results={}}],
 ['validation row error',a=>{a.validation.results[0].error=NaN}],
 ['validation coverage flag',a=>{a.validation.results[0].covered=1}],
 ['validation metric',a=>{a.validation.coverage=NaN}]
];
test('stored count model validation accepts canonical data and rejects malformed nested records',()=>{
 assert.equal(validCountModel(makeModel()),true,'canonical model');
 for(const [name,mutate] of corruptions){
  const model=structuredClone(makeModel());mutate(model);
  assert.equal(validCountModel(model),false,name);
 }
});
test('baseline artifacts remain valid and installation skips corrupted persisted models',()=>{
 const baseline={config:COUNT_CONFIG,key:'baseline-key',
  fits:{bins:[],hourly:[],arrivalBins:[],visibleBins:[],step:60,timeKind:null},
  choice:{selected:'baseline',results:[]}};
 const corrupt=structuredClone(makeModel());corrupt.choice.selected='unknown';
 assert.equal(validCountModel(baseline),true);
 assert.equal(validCountModel(corrupt),false);
 resetCountModels();
 try {
  const complete=makeModel();installCountModels([complete,corrupt,baseline]);
  assert.deepEqual(exportCountModels(),[complete,baseline]);
 } finally { resetCountModels(); }
});
test('day normalization retains order/pause conflicts and derives work exposure',()=>{
 const intervals=[...parseWindows('09:00–13:00;14:00–17:00'),...parseWindows('13:00–14:00','UNAVAILABLE')];
 const day=saveDay(profile(),{date:'2026-10-01',orders:1,ordersConfirmed:true,precision:'intervals',intervals,workConfirmed:true,evidenceComplete:true,orderEvidence:[{id:'order-1',acceptedMin:770,deliveredMin:810,confirmed:true}] }).days['2026-10-01'];
 assert.equal(day.workingMin,420);
 assert.equal(day.unavailableMin,60);
 assert.equal(day.onOrderMin,40);
 assert.equal(day.availableNoOrderMin,null);
 assert.deepEqual(day.conflicts,['Личная пауза пересекается с выполняемой доставкой. Уточните время.']);
 const outside=saveDay(profile(),{date:'2026-10-02',orders:1,ordersConfirmed:true,precision:'intervals',intervals:parseWindows('09:00–13:00;14:00–17:00'),workConfirmed:true,evidenceComplete:true,orderEvidence:[{id:'order-2',acceptedMin:770,deliveredMin:860,confirmed:true}]}).days['2026-10-02'];
 assert.equal(outside.onOrderMin,90);
 assert.deepEqual(outside.conflicts,['Доставка выходит за подтверждённые рабочие окна. Уточните рабочее время.']);
});


test('inferred plan uses only eligible past history, prioritizes weekdays, and preserves unknowns',()=>{
 const date='2026-10-16';
 const row=(offset,workingMin,patch={})=>({date:addDays(date,offset),completed:true,conflicts:[],workConfirmed:true,estimatedExposureJustified:false,workingMin,intervals:[],estimatedIntervals:[],zone:'Z',timezone:'Europe/Moscow',...patch});
 const data=(rows,typicalPlan)=>({days:Object.fromEntries(rows.map(r=>[r.date,r])),typicalPlan});
 const empty=inferredPlan(data([]),date);
 assert.equal(empty.workingMin,null);assert.equal(empty.accountedMin,null);assert.equal(empty.slotMin,null);assert.equal(empty.assumption,null);
 const history=data([row(-7,60),row(-14,180),row(-21,240),row(-1,900),row(0,1000),row(1,1000)]);
 const before=JSON.stringify(history),same=inferredPlan(history,date);
 assert.equal(same.workingMin,180);assert.equal(same.accountedMin,null);assert.equal(JSON.stringify(history),before);
 const eligible=data([row(-1,120),row(-2,240),row(-3,360),row(-4,480),row(-5,900,{completed:false}),row(-6,999,{conflicts:['conflict']}),row(-8,1000,{workConfirmed:false})]);
 assert.equal(inferredPlan(eligible,date).workingMin,360);
 const capped=data(Array.from({length:70},(_,k)=>row(-k-1,k<28?240:900)));
 assert.equal(inferredPlan(capped,date).workingMin,240);
});

test('inferred plan respects repeated work intervals, justified estimates and saved templates',()=>{
 const date='2026-10-16',work=parseWindows('09:00–14:00'),other=parseWindows('10:00–16:00');
 const row=(offset,workingMin,patch={})=>({date:addDays(date,offset),completed:true,conflicts:[],workConfirmed:true,estimatedExposureJustified:false,workingMin,intervals:[],estimatedIntervals:[],zone:'Z',timezone:'Europe/Moscow',...patch});
 const data=(rows,typicalPlan)=>({days:Object.fromEntries(rows.map(r=>[r.date,r])),typicalPlan});
 const rows=[row(-1,300,{intervals:work}),row(-2,300,{intervals:work}),row(-3,300,{workConfirmed:false,estimatedExposureJustified:true,estimatedIntervals:work}),row(-4,360,{intervals:other})];
 const inferred=inferredPlan(data(rows),date);
 assert.equal(inferred.workingMin,300);assert.deepEqual(inferred.intervals,work);assert.equal(inferred.accountedMin,null);
 const saved=inferredPlan(data(rows,{intervals:other,zone:'T',timezone:'UTC',source:'saved'}),date);
 assert.equal(saved.workingMin,360);assert.deepEqual(saved.intervals,other);assert.equal(saved.zone,'T');assert.equal(saved.timezone,'UTC');assert.equal(saved.source,'saved');
});


test('forecast settings restore plan shape, location and reconstructed template without changing inputs',()=>{
 const date='2026-10-16',work=parseWindows('09:00–15:30');
 const input={...emptyForecast(),plans:{[date]:{workingMin:390},'2026-10-17':{workingMin:0,slotMin:0,intervals:[],precision:'total',mode:'simple'}},
 weekConfig:{workingMin:390,slotMin:840},weather:{source:'fixture'},location:{weatherCity:'QA',timezone:'UTC',source:'manual'},
 typicalPlan:{intervals:work,timezone:'UTC',zone:'QA',source:'history'}};
 const before=JSON.stringify(input),out=normalizeForecast(input);
 assert.deepEqual(out.plans[date],{workingMin:390});
 assert.deepEqual(out.plans['2026-10-17'],{workingMin:0,slotMin:0,intervals:[],precision:'total',mode:'simple'});
 assert.equal(out.weekConfig.workingMin,390);assert.equal(out.weekConfig.slotMin,840);
 assert.deepEqual(out.location,{weatherCity:'QA',timezone:'UTC',source:'manual'});
 assert.equal(out.typicalPlan.status,'RECONSTRUCTED');assert.deepEqual(out.typicalPlan.intervals,[{start:540,end:930,state:'WORK',paymentCounted:'UNKNOWN',reason:'OTHER'}]);
 assert.deepEqual(out.weather,{source:'fixture'});assert.equal(JSON.stringify(input),before);
 assert.deepEqual(normalizeForecast(out),out);
 assert.throws(()=>normalizeForecast({...input,plans:{[date]:{workingMin:840,slotMin:390}},location:{timezone:'invalid'}}),/не может превышать/);
});

test('order evidence retains explicit provenance and rejects duplicate or reversed time facts',()=>{
 const date='2026-10-16',base={date,orders:1,ordersConfirmed:true,precision:'total',workingMin:390,workConfirmed:true};
 const evidence={id:'o1',acceptedMin:600,deliveredMin:620,visibleMin:620,multiOrderId:'batch-1',source:'receipt',confirmed:true,fieldSources:{acceptedMin:{status:'CONFIRMED',source:'manual'}}};
 const day=saveDay(emptyForecast(),{...base,orderEvidence:[evidence],evidenceComplete:true}).days[date];
 assert.equal(day.orderEvidence[0].multiOrderId,'batch-1');
 assert.equal(day.orderEvidence[0].fieldSources.acceptedMin.source,'manual');
 assert.equal(day.orderEvidence[0].fieldSources.deliveredMin.status,'CONFIRMED');
 assert.equal(day.orderEvidence[0].completeness,'FULL');
 assert.throws(()=>saveDay(emptyForecast(),{...base,orderEvidence:[evidence,evidence]}),/Повторяется идентификатор заказа/);
 assert.throws(()=>saveDay(emptyForecast(),{...base,orderEvidence:[{...evidence,deliveredMin:590}]}),/Завершение заказа раньше принятия/);
 assert.throws(()=>saveDay(emptyForecast(),{...base,orderEvidence:[{...evidence,fieldSources:{acceptedMin:{status:'invalid'}}}]}),/Проверьте источник времени заказа/);
});
