import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateRhythmMetrics,
  calculateRhythmSlotPlan,
  formatRhythmDuration,
  parseRhythmDurationSeconds,
  requiredOrderCountForSeconds,
  paceTimeMarginMinutes,
} from '../web/core.mjs';
import {createRhythmSimulationState} from '../web/rhythm-simulation.mjs';

test('duration input accepts exact hours and minutes without rounding',()=>{
  assert.equal(parseRhythmDurationSeconds('2:30'),9000);
  assert.equal(parseRhythmDurationSeconds('2:30:24'),9024);
  assert.equal(parseRhythmDurationSeconds('2,5'),9000);
  assert.equal(parseRhythmDurationSeconds('0'),0);
  assert.throws(()=>parseRhythmDurationSeconds('-1:00'));
  assert.throws(()=>parseRhythmDurationSeconds('2:75'));
  assert.throws(()=>parseRhythmDurationSeconds('2,5001'),/ЧЧ:ММ/);
});

test('duration formatting keeps sub-minute facts visible',()=>{
  assert.equal(formatRhythmDuration(5*3600+30*60),'5 ч 30 мин');
  assert.equal(formatRhythmDuration(3600+24),'1 ч 24 сек');
  assert.equal(formatRhythmDuration(0),'0 ч');
});

test('constructor uses the existing target-rate ceiling at exact hour boundaries',()=>{
  assert.equal(requiredOrderCountForSeconds(3600,2.1),3);
  assert.equal(requiredOrderCountForSeconds(3600*10,2.1),21);
  assert.equal(requiredOrderCountForSeconds(3600*15,2.1),32);
  assert.equal(requiredOrderCountForSeconds(0,2.1),0);
});

test('constructor distinguishes excess, deficit, and exact target without changing the configured pace',()=>{
  const surplus=calculateRhythmMetrics({hoursSeconds:10*3600,orders:23,targetPace:2.1,factualHoursSeconds:10*3600,factualOrders:22});
  assert.equal(surplus.pace,2.3);
  assert.equal(surplus.requiredOrders,21);
  assert.equal(surplus.ordersDifference,2);
  assert.equal(surplus.additionalOrdersNeeded,0);
  assert.equal(surplus.targetPercent,2.3/2.1*100);
  assert.ok(Math.abs(surplus.paceDelta-0.1)<1e-12);
  assert.equal(surplus.timeMarginMinutes,57);
  assert.equal(surplus.targetState,'above');

  const deficit=calculateRhythmMetrics({hoursSeconds:10*3600,orders:20,targetPace:2.1,factualHoursSeconds:10*3600,factualOrders:22});
  assert.equal(deficit.ordersDifference,-1);
  assert.equal(deficit.additionalOrdersNeeded,1);
  assert.equal(deficit.timeMarginMinutes,-29);
  assert.equal(deficit.targetState,'below');

  const exact=calculateRhythmMetrics({hoursSeconds:10*3600,orders:21,targetPace:2.1,factualHoursSeconds:10*3600,factualOrders:21});
  assert.equal(exact.targetState,'exact');
  assert.equal(exact.ordersDifference,0);
  assert.equal(exact.timeMarginMinutes,0);
  assert.equal(exact.paceDelta,0);
});

test('only an exact pace is neutral when fractional time has zero whole-order surplus',()=>{
  const result=calculateRhythmMetrics({hoursSeconds:6*60,orders:1,targetPace:2.1});
  assert.equal(result.requiredOrders,1);
  assert.equal(result.ordersDifference,0);
  assert.equal(result.targetState,'above');
});

test('zero hours are valid and do not invent a factual pace',()=>{
  const result=calculateRhythmMetrics({hoursSeconds:0,orders:0,targetPace:2.1,factualHoursSeconds:0,factualOrders:0});
  assert.equal(result.pace,null);
  assert.equal(result.paceDelta,null);
  assert.equal(result.targetPercent,null);
  assert.equal(result.requiredOrders,0);
  assert.equal(result.timeMarginMinutes,0);
  assert.equal(result.targetState,'unknown');
});

test('future-slot requirements include the whole-period order surplus',()=>{
  const result=calculateRhythmSlotPlan({hoursSeconds:10*3600,orders:22,slotHours:5,targetPace:2.1,factualHoursSeconds:10*3600,factualOrders:22});
  assert.equal(result.targetOrdersNeeded,10);
  assert.equal(result.factualPaceOrdersNeeded,11);
  assert.equal(result.noOrderMinutes,28);
});

test('zero-order time is capped by the selected slot and unavailable factual pace stays unknown',()=>{
  const result=calculateRhythmSlotPlan({hoursSeconds:8*3600,orders:24,slotHours:0.5,targetPace:2.1,factualHoursSeconds:null,factualOrders:null});
  assert.equal(result.targetOrdersNeeded,0);
  assert.equal(result.factualPaceOrdersNeeded,null);
  assert.equal(result.noOrderMinutes,30);
});

test('signed time margin shares the same rule used by period reserve',()=>{
  assert.equal(paceTimeMarginMinutes(10,21,0,2.1),0);
  assert.equal(paceTimeMarginMinutes(10,23,0,2.1),57);
  assert.equal(paceTimeMarginMinutes(10,20,0,2.1),-29);
});

test('constructor starts with zero additions and adds virtual hours/orders to period facts',()=>{
  const simulation=createRhythmSimulationState();
  const first={known:true,hoursSeconds:10*3600,orders:22};
  assert.deepEqual(simulation.deltasFor('2026-11-27',first),{known:true,hoursSeconds:0,orders:0});
  assert.deepEqual(simulation.valuesFor('2026-11-27',first),first);
  assert.equal(simulation.setDeltas('2026-11-27',first,{hoursSeconds:12*3600,orders:3}),true);
  assert.deepEqual(simulation.deltasFor('2026-11-27',first),{known:true,hoursSeconds:12*3600,orders:3});
  assert.deepEqual(simulation.valuesFor('2026-11-27',first),{known:true,hoursSeconds:22*3600,orders:25});
  assert.deepEqual(simulation.valuesFor('2026-11-27',{known:true,hoursSeconds:11*3600,orders:24}),{known:true,hoursSeconds:23*3600,orders:27});
  assert.deepEqual(simulation.valuesFor('2026-12-11',{known:true,hoursSeconds:3*3600,orders:5}),{known:true,hoursSeconds:3*3600,orders:5});
  assert.deepEqual(simulation.deltasFor('2026-12-11',{known:true,hoursSeconds:3*3600,orders:5}),{known:true,hoursSeconds:0,orders:0});
});

test('constructor additions stay nonnegative and never mutate factual values',()=>{
  const simulation=createRhythmSimulationState();
  const facts={known:true,hoursSeconds:1800,orders:2};
  assert.equal(simulation.setDeltas('2026-11-27',facts,{hoursSeconds:-1800,orders:-2}),false);
  assert.equal(simulation.setDeltas('2026-11-27',facts,{hoursSeconds:30*60,orders:1}),true);
  assert.deepEqual(simulation.valuesFor('2026-11-27',facts),{known:true,hoursSeconds:3600,orders:3});
  assert.deepEqual(simulation.deltasFor('2026-11-27',facts),{known:true,hoursSeconds:1800,orders:1});
  assert.deepEqual(facts,{known:true,hoursSeconds:1800,orders:2});
  assert.deepEqual(simulation.valuesFor('2026-11-27',{known:true,hoursSeconds:3600,orders:4}),{known:true,hoursSeconds:5400,orders:5});
  simulation.reset('2026-11-27');
  assert.deepEqual(simulation.deltasFor('2026-11-27',facts),{known:true,hoursSeconds:0,orders:0});
  assert.deepEqual(simulation.valuesFor('2026-11-27',facts),facts);
});
