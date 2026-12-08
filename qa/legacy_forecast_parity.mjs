/** Compare archived pre-fact runs privately; no fixture counts are written to output. */
import {readFileSync} from 'node:fs';
import {replayLegacyWindowBaselines} from '../web/forecast-legacy-baseline.mjs';

const path=process.argv[2];
if(!path)throw new Error('Usage: node qa/legacy_forecast_parity.mjs PRIVATE_ARCHIVED_RUNS.json');
const runs=JSON.parse(readFileSync(path,'utf8'));
if(!Array.isArray(runs)||!runs.length)throw new Error('Missing archived runs');
const matches={windowBaseline:0,dayBaseline:0,windows:0,days:0};
const rounding={windowCenter:0,dayCenter:0};
const matchesRounded=(calculated,published)=>Number.isFinite(published)&&Math.round(calculated*100)===Math.round(published*100);
for(const run of runs){
  const replay=replayLegacyWindowBaselines(run);
  for(const [i,w] of replay.intervals.entries()){
    if(matchesRounded(w.baseline,run.windows[i].publishedBaseline))matches.windowBaseline++;
    if(Math.round(w.baseline)===run.windows[i].publishedCenter)rounding.windowCenter++;
    matches.windows++;
  }
  if(matchesRounded(replay.baseline,run.publishedBaseline))matches.dayBaseline++;
  if(replay.intervals.reduce((sum,w)=>sum+Math.round(w.baseline),0)===run.publishedCenter)rounding.dayCenter++;
  matches.days++;
}
// Rounding is a diagnostic hypothesis only, not the historical policy.
console.log(JSON.stringify({matches,ordinaryRoundingMatches:rounding,fullParity:'unverified: historical selection, centers and ranges are not implemented'}));
if(matches.windows!==matches.windowBaseline||matches.days!==matches.dayBaseline) process.exitCode=2;
