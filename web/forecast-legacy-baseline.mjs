/**
 * Verified ordered-window baseline from archived Courier Forecast Lab runs.
 * Requires each run's selected historical analogs and weights. Does not
 * infer their selection policy or claim to reproduce its published center.
 */
function stamp(date) {
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error('Invalid forecast date');
  const ms=Date.parse(date+'T00:00:00Z');
  if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==date)throw new Error('Invalid forecast date');
  return ms;
}
function windowBaseline(analogs,target) {
  if(!Array.isArray(analogs)||!analogs.length)throw new Error('Missing archived analogs or weights');
  let sum=0,totalWeight=0,previous=-Infinity;
  for(const a of analogs) {
    const day=stamp(a.date);
    if(day<=previous||day>=target||(target-day)%604800000!==0)throw new Error('Analogs must be distinct earlier matching weekdays in order');
    if(!Number.isSafeInteger(a.orders)||a.orders<0||!Number.isFinite(a.weight)||a.weight<=0)throw new Error('Invalid archived count or weight');
    sum+=a.orders*a.weight;
    totalWeight+=a.weight;
    previous=day;
  }
  if(!Number.isFinite(sum)||!Number.isFinite(totalWeight))throw new Error('Invalid weighted aggregate');
  return {baseline:sum/totalWeight,observations:analogs.length};
}

export function replayLegacyWindowBaselines({targetDate,windows}) {
  const target=stamp(targetDate);
  if(!Array.isArray(windows)||!windows.length)throw new Error('Missing archived target windows');
  let previousEnd=0;
  const intervals=windows.map(({start,end,analogs})=>{
    if(!Number.isInteger(start)||!Number.isInteger(end)||start<previousEnd||end<=start||end>1440)throw new Error('Invalid archived target window');
    previousEnd=end;
    return {start,end,...windowBaseline(analogs,target)};
  });
  return {targetDate,intervals,baseline:intervals.reduce((sum,w)=>sum+w.baseline,0)};
}
