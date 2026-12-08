import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,upsertEntry} from '../web/core.mjs';
import * as captureApi from '../web/live-capture.mjs';
const {importLiveCapture,prepareLiveCaptureCorrection}=captureApi;
import {importDays} from '../web/forecast.mjs';

const date = '2026-10-24';
const slotId = 'slot-test';
function session(cards) { return {id:'test-session',slotId,date,cards}; }
function card(orderNumber, overrides={}) {
  return {orderNumber,startedAt:date+'T12:05',completedAt:date+'T12:25',
    status:'COMPLETED',totalKopecks:18000,...overrides};
}
function state(orders=0) {
  return upsertEntry(emptyState(),{id:slotId,date,dailyHours:5,dailyOrders:orders,reward:720});
}
test('imports 55 distinct cards with identical times once into the selected slot',()=>{
  const capture=session(Array.from({length:55},(_,i)=>card(String(1234560000+i))));
  capture.cards.push(capture.cards[0]);
  const first=importLiveCapture(state(),capture);
  assert.equal(first.imported,55);
  assert.equal(first.next.entries[0].dailyOrders,55);
  assert.equal(first.next.entries[0].reward,720);
  const rows=first.next.forecast.days[date].orderEvidence;
  assert.equal(rows.length,55);
  assert.equal(rows[0].acceptedMin,725);
  assert.equal(rows[0].deliveredMin,745);
  assert.equal(rows[0].capture.totalKopecks,18000);
  assert.equal(rows[0].capture.slotId,slotId);
  assert.equal(importLiveCapture(first.next,capture).imported,0);
});
test('incomplete, conflicting, outside-date and ambiguous cards stay out of confirmed data',()=>{
  const result=importLiveCapture(state(28),session([
    card('1234560000'),card(null),card('1234561111',{completedAt:null}),
    card('1234562222',{startedAt:'2026-10-25T12:00',completedAt:'2026-10-25T12:05'}),
    card('1234563333',{conflict:true}),
  ]));
  assert.equal(result.imported,1);
  assert.equal(result.review.length,4);
  assert.equal(result.next.entries[0].dailyOrders,28);
  assert.throws(()=>importLiveCapture(state(),{...session([]),slotId:'missing'}),/слот/i);
});
test('enriches a previously imported order without increasing the selected slot count',()=>{
  let original=state(28);
  original={...original,forecast:importDays(original.forecast,[{
    date,orders:28,ordersConfirmed:true,orderEvidence:[{id:'xls-row',orderNumber:'1234560000',visibleMin:745}]
  }],'sheets_import')};
  const result=importLiveCapture(original,session([card('1234560000')]));
  assert.equal(result.imported,0);
  assert.equal(result.enriched,1);
  assert.equal(result.next.entries[0].dailyOrders,28);
  assert.equal(result.next.forecast.days[date].orderEvidence[0].id,'xls-row');
  assert.equal(result.next.forecast.days[date].orderEvidence[0].acceptedMin,725);
  assert.equal(importLiveCapture(result.next,session([card('1234560000')])).duplicates,1);
});
test('keeps the original start date and exact next-day completion',()=>{
  const result=importLiveCapture(state(),session([
    card('1234560000',{startedAt:date+'T23:50',completedAt:'2026-10-25T00:10',tipsKopecks:3000})
  ]));
  const order=result.next.forecast.days[date].orderEvidence[0];
  assert.equal(order.deliveredMin,1450);
  assert.equal(order.capture.completedAt,'2026-10-25T00:10');
  assert.equal(order.capture.tipsKopecks,3000);
});

test('multi-orders with no payouts stay separate by ID and share overlapping minutes',()=>{
  const capture=session([
    card('1234560000',{startedAt:date+'T10:00',completedAt:date+'T10:20',totalKopecks:null}),
    card('1234560001',{startedAt:date+'T10:01',completedAt:date+'T10:21',totalKopecks:null}),
    card('1234560000',{startedAt:date+'T10:00',completedAt:date+'T10:20',totalKopecks:18000}),
  ]);
  const result=importLiveCapture(state(),capture);
  assert.equal(result.imported,2);
  assert.equal(result.duplicates,1);
  assert.equal(result.next.entries[0].dailyOrders,2);
  const day=result.next.forecast.days[date];
  assert.equal(day.onOrderMin,21);
  assert.equal(day.availableNoOrderMin,null,'partial capture does not prove idle time');
  assert.equal(importLiveCapture(result.next,capture).imported,0);

  const withConfirmedWindows=importDays(result.next.forecast,[{
    date,orders:2,ordersConfirmed:true,evidenceComplete:true,workConfirmed:true,precision:'intervals',
    intervals:[{start:600,end:630,state:'WORK'},{start:630,end:650,state:'UNAVAILABLE'}],
    orderEvidence:day.orderEvidence
  }],'manual');
  assert.equal(withConfirmedWindows.days[date].onOrderMin,21);
  assert.equal(withConfirmedWindows.days[date].availableNoOrderMin,9);
  assert.equal(withConfirmedWindows.days[date].unavailableMin,20);
});

test('payout alone cannot identify an otherwise unnumbered capture',()=>{
  const result=importLiveCapture(state(),session([card(null,{totalKopecks:12900})]));
  assert.equal(result.imported,0);
  assert.equal(result.review.length,1);
});

test('manual completion imports a formerly incomplete order without counting it twice',()=>{
  const snapshot=session([card(null,{completedAt:null,uncertainNumber:true,status:null})]);
  const fields={orderNumber:' 261024-1234567 ',startTime:'12:05',endTime:'12:25',confirmedCompleted:true};
  const corrected=prepareLiveCaptureCorrection(snapshot,0,fields);
  assert.equal(corrected.orderNumber,'261024-1234567');
  assert.equal(corrected.startedAt,date+'T12:05');
  assert.equal(corrected.completedAt,date+'T12:25');
  const nativeSaved={...snapshot,cards:[{...corrected,status:'COMPLETED',manual:true}]};
  const result=importLiveCapture(state(),nativeSaved);
  assert.equal(result.imported,1);
  assert.equal(result.next.forecast.days[date].orderEvidence[0].source,'live_capture_manual');
  assert.equal(importLiveCapture(result.next,nativeSaved).duplicates,1);
  assert.equal(snapshot.cards[0].completedAt,null);
});

test('manual correction requires fields and completion; next-day end is explicit',()=>{
  const fields={orderNumber:'261024-1234567',startTime:'23:55',endTime:'00:08',confirmedCompleted:true};
  assert.throws(()=>prepareLiveCaptureCorrection(session([]),-1,fields),/завершен|дата|время/i);
  assert.throws(()=>prepareLiveCaptureCorrection(session([]),-1,{...fields,orderNumber:''}),/номер/i);
  assert.throws(()=>prepareLiveCaptureCorrection(session([]),-1,{...fields,confirmedCompleted:false}),/подтверд/i);
  assert.throws(()=>prepareLiveCaptureCorrection(session([card('261024-1234567',{status:'CANCELLED'})]),0,fields),/отмен/i);
  assert.equal(prepareLiveCaptureCorrection(session([]),-1,{...fields,endsNextDay:true}).completedAt,'2026-10-25T00:08');
});

test('manual correction cannot transfer an order from another slot date',()=>{
  const snapshot=session([card('261025-1234567',{startedAt:'2026-10-25T12:05',completedAt:null})]);
  assert.throws(()=>prepareLiveCaptureCorrection(snapshot,0,{
    orderNumber:'261025-1234567',startTime:'12:05',endTime:'12:25',confirmedCompleted:true
  }),/дата/i);
});
