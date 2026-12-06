export const CF_BASELINE_DOW_HOUR = 'CF_BASELINE_DOW_HOUR';

const adaptiveDateStamp = date => Date.parse(`${date}T00:00:00Z`);
const weekday = date => (new Date(adaptiveDateStamp(date)).getUTCDay() + 6) % 7;
const number = value => typeof value === 'number' && Number.isFinite(value) ? value : null;

function normalizedIntervals(input = []) {
  return input.filter(row => Number.isFinite(row?.start) && Number.isFinite(row?.end)
      && row.end > row.start && row.start >= 0 && row.end <= 1440)
    .slice().sort((a, b) => a.start - b.start);
}

function weightedRate(rows, date) {
  const grouped = new Map();
  for (const row of rows) {
    if (!row.confirmed || typeof row.date !== 'string' || row.date >= date) continue;
    const count = number(row.count), exposure = number(row.exposure);
    if (count == null || exposure == null || count < 0 || exposure <= 0) continue;
    const current = grouped.get(row.date) ?? { count: 0, exposure: 0 };
    current.count += count;
    current.exposure += exposure;
    grouped.set(row.date, current);
  }
  const dates = [...grouped].sort(([a], [b]) => a.localeCompare(b));
  if (!dates.length) return null;
  const comparable = dates.slice(-3);
  const weights = comparable.length === 3
    ? [0.2, 0.3, 0.5]
    : comparable.map(([day]) => Math.exp(-(adaptiveDateStamp(date) - adaptiveDateStamp(day)) / 86400000 / 35));
  let count = 0, exposure = 0;
  comparable.forEach(([, row], index) => {
    count += row.count * weights[index];
    exposure += row.exposure * weights[index];
  });
  return exposure ? { rate: count / exposure, count, exposure, n: comparable.length } : null;
}

function estimateForTarget(rows, date, start, intervalIndex, fallbackRate, hasComparableWindows) {
  const day = weekday(date), hour = Math.floor(start / 60);
  const usable = rows.filter(row => row.confirmed && typeof row.date === 'string' && row.date < date);
  // Hour-of-day is the primary key. A target consisting only of an evening
  // window has index 0 even though that same window is index 1 on a split shift.
  const exact = usable.filter(row => row.weekday === day && row.start === start);
  const levels=[
    {rows:exact,method:'weekday-hour'},
    ...(hasComparableWindows?[{rows:usable.filter(row=>row.weekday===day&&row.windowIndex===intervalIndex),method:'weekday-interval'}]:[]),
    {rows:usable.filter(row=>row.start===start||row.hour===hour),method:'overall-hour'},
  ];
  let sparse=null,broader=null;
  for(const level of levels) {
    const result=weightedRate(level.rows,date);if(!result)continue;
    if(result.n>=3) {
      if(sparse) {
        const prior=6,rate=(result.rate*result.exposure+sparse.rate*prior)/(result.exposure+prior);
        return {rate,method:`${sparse.method}+smoothed-${level.method}`,observations:sparse.observations};
      }
      return {rate:result.rate,method:level.method,observations:result.n};
    }
    if(!sparse)sparse={rate:result.rate,exposure:result.exposure,count:result.count,method:level.method,observations:result.n};
    else if(result.n>sparse.observations||Math.abs(result.count-sparse.count)>1e-9||Math.abs(result.exposure-sparse.exposure)>1e-9)broader=result;
  }
  if(sparse) {
    const priorRate=broader?.rate??fallbackRate;
    if(Number.isFinite(priorRate)&&priorRate>=0) {
      const prior=6;
      return {rate:(sparse.rate*sparse.exposure+priorRate*prior)/(sparse.exposure+prior),
        method:`${sparse.method}+smoothed-${broader?'broader-hour':'overall-productivity'}`,observations:sparse.observations};
    }
    return {rate:sparse.rate,method:sparse.method,observations:sparse.observations};
  }
  if (Number.isFinite(fallbackRate) && fallbackRate >= 0) return { rate: fallbackRate, method: 'overall-productivity', observations: 0 };
  return { rate: null, method: 'insufficient', observations: 0 };
}

/** Integrate the 20/30/50 comparable-day rate over planned WORK windows. */
export function cfBaselineDowHour(bins, date, inputIntervals, { fallbackRate = null, step = 60 } = {}) {
  const intervals = normalizedIntervals(inputIntervals);
  if (!intervals.length || ![30, 60].includes(step)) {
    return { central: null, selectedModel: CF_BASELINE_DOW_HOUR, intervals: [] };
  }
  const forecasts = intervals.map((span, windowIndex) => {
    let expected = 0;
    let method = 'weekday-hour';
    let observations = Infinity;
    for (let start = Math.floor(span.start / step) * step; start < span.end; start += step) {
      const exposure = Math.max(0, Math.min(span.end, start + step) - Math.max(span.start, start)) / 60;
      if (!exposure) continue;
      const estimate = estimateForTarget(bins, date, start, windowIndex, fallbackRate, intervals.length>1);
      if (estimate.rate == null) {
        return { start: span.start, end: span.end, central: null, method: 'insufficient', observations: 0 };
      }
      expected += estimate.rate * exposure;
      if (estimate.method !== 'weekday-hour') method = estimate.method;
      observations = Math.min(observations, estimate.observations);
    }
    return { start: span.start, end: span.end, central: expected, method, observations: Number.isFinite(observations) ? observations : 0 };
  });
  const central = forecasts.some(row => row.central == null)
    ? null
    : forecasts.reduce((sum, row) => sum + row.central, 0);
  return { central, selectedModel: CF_BASELINE_DOW_HOUR, intervals: forecasts };
}

export function forecastErrorMetrics(rows = []) {
  const usable = rows.filter(row => number(row.fact) != null && number(row.forecast) != null);
  const n = usable.length;
  const errors = usable.map(row => row.fact - row.forecast);
  const absolute = errors.reduce((sum, value) => sum + Math.abs(value), 0);
  const squared = errors.reduce((sum, value) => sum + value * value, 0);
  const total = usable.reduce((sum, row) => sum + row.fact, 0);
  return {
    n,
    mae: n ? absolute / n : null,
    bias: n ? errors.reduce((sum, value) => sum + value, 0) / n : null,
    rmse: n ? Math.sqrt(squared / n) : null,
    wape: total ? absolute / total : null,
    within2: n ? errors.filter(value => Math.abs(value) <= 2).length / n : null,
    within3: n ? errors.filter(value => Math.abs(value) <= 3).length / n : null,
    within5: n ? errors.filter(value => Math.abs(value) <= 5).length / n : null,
  };
}

export function calibrationBias(rows = [], scope = {}, { minimum = 6, maximum = 2 } = {}) {
  const usable = rows.filter(row => row.prospective === true
      && row.kind === scope.kind
      && (scope.scope == null || row.scope === scope.scope)
      && (scope.windowIndex == null || row.windowIndex === scope.windowIndex)
      && (scope.date == null || typeof row.date === 'string' && row.date < scope.date)
      && (scope.weekday == null || row.weekday === scope.weekday)
      && number(row.fact) != null && number(row.forecast) != null);
  if (usable.length < minimum) return { bias: 0, n: 0, applied: false };
  const mean = usable.reduce((sum, row) => sum + row.fact - row.forecast, 0) / usable.length;
  const shrink = usable.length / (usable.length + 5);
  return {
    bias: Math.max(-maximum, Math.min(maximum, mean * shrink)),
    n: usable.length,
    applied: true,
  };
}
