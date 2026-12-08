import test from 'node:test';
import assert from 'node:assert/strict';
import {replayLegacyWindowBaselines} from '../web/forecast-legacy-baseline.mjs';

const old={date:'2020-03-05',orders:6,weight:.25};
const recent={date:'2020-03-12',orders:11,weight:1};
const window={start:540,end:900,analogs:[old,recent]};
const evening={start:1080,end:1320,analogs:[{...old,orders:0},{...recent,orders:7}]};
const run={targetDate:'2020-03-19',windows:[window,evening]};
test('archived windows carry independent explicit weights and preserve the unrounded sum',()=>{
 const replay=replayLegacyWindowBaselines(run);
 assert.equal(replay.intervals[0].baseline,10);
 assert.equal(replay.intervals[1].baseline,5.6);
 assert.equal(replay.baseline,15.6);
});
test('archived analog validation rejects missing weights, duplicates, wrong weekday and future facts',()=>{
 for(const a of [[{...recent,weight:undefined}],[old,old],[{...old,date:'2020-03-06'}],[{...old,date:'2020-03-19'}],[]]){
  assert.throws(()=>replayLegacyWindowBaselines({...run,windows:[{...window,analogs:a}]}));
 }
 assert.throws(()=>replayLegacyWindowBaselines({...run,windows:[window,window]}));
});
