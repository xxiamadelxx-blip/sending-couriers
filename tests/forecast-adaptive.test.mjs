import test from 'node:test';
import assert from 'node:assert/strict';
import { cfBaselineDowHour, forecastErrorMetrics, calibrationBias } from '../web/forecast-adaptive.mjs';
import { countModelKey, prepareCountModel, resetCountModels, orderProcessDiagnostics, exposureBins, validCountModel } from '../web/forecast-count.mjs';
import { emptyForecast, saveDay, addDays, parseWindows, predict, saveProfile, ensureForecast, evaluateForecasts } from '../web/forecast.mjs';

const comparableBins = [
  { date: '2026-10-02', weekday: 4, hour: 10, start: 600, exposure: 1, count: 2, windowIndex: 0, confirmed: true },
  { date: '2026-10-09', weekday: 4, hour: 10, start: 600, exposure: 1, count: 4, windowIndex: 0, confirmed: true },
  { date: '2026-10-16', weekday: 4, hour: 10, start: 600, exposure: 1, count: 8, windowIndex: 0, confirmed: true },
];

test('CF_BASELINE_DOW_HOUR gives the three latest comparable dates 20/30/50 weights', () => {
  const result = cfBaselineDowHour(comparableBins, '2026-10-23', [{ start: 600, end: 660 }]);

  assert.equal(result.central, 5.6);
  assert.equal(result.selectedModel, 'CF_BASELINE_DOW_HOUR');
  assert.equal(result.intervals[0].method, 'weekday-hour');
});

test('CF baseline refuses to invent hourly demand when there are no confirmed event bins', () => {
  const result = cfBaselineDowHour([], '2026-10-23', [{ start: 600, end: 660 }], { fallbackRate: null });

  assert.equal(result.central, null);
  assert.equal(result.intervals[0].method, 'insufficient');
});

test('CF baseline smooths thin matching-hour history toward broader confirmed productivity', () => {
  const result = cfBaselineDowHour(comparableBins.slice(0, 2), '2026-10-23', [{ start: 600, end: 660 }], { fallbackRate: 10 });

  assert.ok(result.central > 3 && result.central < 10);
  assert.match(result.intervals[0].method, /smoothed-overall-productivity/);
});

test('forecast diagnostics use factual minus forecast and report the requested error measures', () => {
  const result = forecastErrorMetrics([
    { fact: 12, forecast: 10, date: '2026-10-01', kind: 'MORNING' },
    { fact: 8, forecast: 10, date: '2026-10-02', kind: 'MORNING' },
  ]);

  assert.deepEqual(result, { n: 2, mae: 2, bias: 0, rmse: 2, wape: 0.2, within2: 1, within3: 1, within5: 1 });
});

test('calibration bias requires enough same-scope prospective evaluations and stays bounded', () => {
  const tooFew = calibrationBias([
    { fact: 14, forecast: 10, weekday: 4, kind: 'MORNING', prospective: true },
  ], { weekday: 4, kind: 'MORNING' });
  assert.deepEqual(tooFew, { bias: 0, n: 0, applied: false });

  const records = Array.from({ length: 8 }, (_, i) => ({
    fact: 20,
    forecast: 10,
    weekday: 4,
    kind: 'MORNING',
    prospective: true,
  }));
  assert.deepEqual(calibrationBias(records, { weekday: 4, kind: 'MORNING' }), {
    bias: 2,
    n: 8,
    applied: true,
  });
});

test('the production prediction reports the CF candidate beside its validated selection', () => {
  const target = '2026-10-23';
  let forecast = emptyForecast();
  for (let offset = 1; offset <= 35; offset++) {
    const date = addDays(target, -offset);
    const acceptedMin = offset % 2 ? 600 : 1080;
    forecast = saveDay(forecast, {
      date,
      orders: 4,
      ordersConfirmed: true,
      precision: 'intervals',
      intervals: parseWindows('09:00–12:00;18:00–21:00'),
      workConfirmed: true,
      orderEvidence: Array.from({ length: 4 }, (_, index) => ({
        id: `${date}-${index}`,
        acceptedMin: acceptedMin + index * 2,
        deliveredMin: acceptedMin + index * 2 + 1,
        confirmed: true,
      })),
    });
  }

  const result = predict(forecast, target, {
    workingMin: 60,
    intervals: parseWindows('10:00–11:00'),
  });

  assert.ok(result.selection.stats.CF_BASELINE_DOW_HOUR);
  assert.equal(result.selection.method.includes('walk-forward'), true);
  assert.equal(result.processDiagnostics.arrival.days, 35);
  assert.equal(result.processDiagnostics.completion.days, 35);
  assert.ok(result.selection.intervalStats.CF_BASELINE_DOW_HOUR);
  resetCountModels();
  const artifact = prepareCountModel(forecast.days, target);
  assert.equal(validCountModel(artifact), true);
  assert.ok(artifact.choice.results.some(row => row.baseline === row.hourly),
    'full-day candidates are compared independently, without replacing the daily baseline with the hourly rate');
  const labels={baseline:'weighted-count-baseline',simple:'simple-comparable-mean',exponential:'exponentially-weighted-mean',hourly:'hourly-exposure',CF_BASELINE_DOW_HOUR:'CF_BASELINE_DOW_HOUR',poisson:'poisson-offset',nb:'negative-binomial'};
  assert.equal(result.selectedModel,labels[result.selection.selected]??result.selection.selected);
});

test('accepted-time bins are retained as arrivals and never train completed-order forecasts', () => {
  resetCountModels();
  let forecast = emptyForecast();
  const target = '2026-10-23';
  for (let offset = 1; offset <= 35; offset++) {
    const date = addDays(target, -offset);
    forecast = saveDay(forecast, {
      date, orders: 4, ordersConfirmed: true, precision: 'intervals',
      intervals: parseWindows('09:00–12:00;18:00–21:00'), workConfirmed: true,
      orderEvidence: Array.from({ length: 4 }, (_, index) => ({
        id: `${date}-${index}`, acceptedMin: 600 + index * 3, confirmed: true,
      })),
    });
  }

  const artifact = prepareCountModel(forecast.days, target);
  assert.equal(artifact.fits.timeKind, null);
  assert.equal(artifact.fits.bins.length, 0);
  assert.ok(artifact.fits.arrivalBins.length > 0);
  const result = predict(forecast, target, {
    workingMin: 60, intervals: parseWindows('18:00–19:00'),
  });
  assert.equal(result.timeKind, null);
  assert.equal(result.selection.intervalSelected, 'baseline');
});

test('model cache keys include the requested target date for recency-weighted fits', () => {
  const forecast = historyFixture();
  assert.notEqual(countModelKey(forecast.days, '2026-10-23'), countModelKey(forecast.days, '2026-10-24'));
});

test('production prediction calibrates only from prior prospective forecasts of the same kind', () => {
  const base = emptyForecast();
  const snapshots = [], evaluations = [];
  for (let i = 0; i < 8; i++) {
    const date = addDays('2026-10-23', -7 * (i + 1)), id = `saved-${i}`;
    snapshots.push({ id, date, kind: 'MORNING', modelVersion: 'cf-adaptive-1', central: 10, createdAt: `${date}T06:00:00.000Z` });
    evaluations.push({ id: `eval-${i}`, forecastId: id, factDate: date, factRevision: 1, fact: 14, prospective: true });
  }
  const data = { ...base, ...historyFixture(), snapshots, evaluations };
  const plan = { workingMin: 540, intervals: parseWindows('09:00–14:00;17:00–21:00') };
  const calibrated = predict(data, '2026-10-23', plan);
  const intraday = predict(data, '2026-10-23', plan, { kind: 'NOWCAST' });
  assert.equal(calibrated.calibration.applied, true);
  assert.equal(calibrated.calibration.bias, 2);
  assert.equal(intraday.calibration.applied, false);
});

test('new model calibration excludes forecasts issued by a legacy algorithm', () => {
  const target = '2026-10-23', base = historyFixture(), snapshots = [], evaluations = [];
  for (let index = 0; index < 8; index++) {
    const date = addDays(target, -7 * (index + 1)), id = `legacy-${index}`;
    snapshots.push({ id, date, kind: 'MORNING', modelVersion: 'local-exposure-1', central: 10, createdAt: `${date}T06:00:00.000Z` });
    evaluations.push({ id: `legacy-eval-${index}`, forecastId: id, factDate: date, factRevision: 1, fact: 30, prospective: true });
  }
  const result = predict({ ...base, snapshots, evaluations }, target, {
    workingMin: 540, intervals: parseWindows('09:00–14:00;17:00–21:00'),
  });
  assert.equal(result.calibration.applied, false);
});

function historyFixture() {
  let forecast = emptyForecast();
  for (let offset = 1; offset <= 35; offset++) {
    const date = addDays('2026-10-23', -offset);
    const acceptedMin = offset % 2 ? 600 : 1080;
    forecast = saveDay(forecast, {
      date, orders: 4, ordersConfirmed: true, precision: 'intervals',
      intervals: parseWindows('09:00–12:00;18:00–21:00'), workConfirmed: true,
      orderEvidence: Array.from({ length: 4 }, (_, index) => ({
        id: `${date}-${index}`, acceptedMin: acceptedMin + index * 2,
        deliveredMin: acceptedMin + index * 2 + 1, confirmed: true,
      })),
    });
  }
  return forecast;
}

test('completed confirmed work windows are evaluated before the full day closes', () => {
  let forecast = saveProfile(emptyForecast(), {
    effectiveFrom: '2026-01-01', timezone: 'Europe/Moscow', zone: 'Test', outsidePayment: 'UNKNOWN',
    week: Array.from({ length: 7 }, () => ({ intervals: parseWindows('09:00–11:00;18:00–20:00') })),
  }, '2026-01-01T00:00:00Z');
  for (let offset = 1; offset <= 9; offset++) {
    const date = addDays('2026-10-10', -offset);
    forecast = saveDay(forecast, {
      date, orders: 4, ordersConfirmed: true, precision: 'intervals', workConfirmed: true,
      intervals: parseWindows('09:00–11:00;18:00–20:00'), evidenceComplete: true,
      orderEvidence: [15, 75, 555, 615].map((minute, index) => ({
        id: `${date}-w${index}`, acceptedMin: minute + 540, deliveredMin: minute + 545, confirmed: true,
      })),
    });
  }
  forecast = ensureForecast(forecast, new Date('2026-10-10T03:00:00Z'));
  forecast = saveDay(forecast, {
    date: '2026-10-10', orders: 2, ordersConfirmed: true, precision: 'intervals', workConfirmed: true,
    intervals: parseWindows('09:00–11:00;18:00–20:00'), evidenceComplete: true, asOfMinute: 660, completed: false,
    orderEvidence: [555, 615].map((minute, index) => ({
      id: `today-${index}`, acceptedMin: minute, deliveredMin: minute + 5, confirmed: true,
    })),
  });
  forecast = evaluateForecasts(forecast, new Date('2026-10-10T08:00:00Z'));

  assert.ok(forecast.evaluations.some(row => row.scope === 'INTERVAL' && row.windowIndex === 0));
  assert.ok(!forecast.evaluations.some(row => row.scope === 'INTERVAL' && row.windowIndex === 1));
  assert.ok(!forecast.evaluations.some(row => row.scope === 'DAY'));
});

test('process diagnostics keep arrivals, completions, overlap load and explicit batches separate', () => {
  const rows = [{
    date: '2026-10-22', orders: 2, ordersConfirmed: true, completed: true,
    workConfirmed: true, workingMin: 60, precision: 'intervals',
    intervals: [{ start: 600, end: 660, state: 'WORK' }], conflicts: [], sourceConflicts: [],
    orderEvidence: [
      { id: 'a', acceptedMin: 600, deliveredMin: 625, multiOrderId: 'batch-a', confirmed: true },
      { id: 'b', acceptedMin: 602, deliveredMin: 626, multiOrderId: 'batch-a', confirmed: true },
    ],
  }];

  const result = orderProcessDiagnostics(rows, '2026-10-23');

  assert.deepEqual(result.arrival, { orders: 2, workHours: 1, rate: 2, days: 1 });
  assert.deepEqual(result.completion, { orders: 2, workHours: 1, rate: 2, days: 1 });
  assert.deepEqual(result.duration, { n: 2, meanMin: 24.5, medianMin: 24.5 });
  assert.deepEqual(result.interarrival, { n: 1, medianMin: 2 });
  assert.deepEqual(result.wait, { n: 0, medianMin: null });
  assert.deepEqual(result.workload, { days: 1, workMin: 60, busyMin: 26, idleMin: 34, load: 26 / 60 });
  assert.deepEqual(result.multiOrder, { taggedOrders: 2, multiOrders: 2, groups: 1, coverage: 1, share: 1 });
});

test('equal timestamps remain separate arrivals and do not imply a multi-order group', () => {
  const result = orderProcessDiagnostics([{
    date: '2026-10-22', orders: 2, ordersConfirmed: true, completed: true,
    workConfirmed: true, workingMin: 60, intervals: [{ start: 600, end: 660, state: 'WORK' }],
    conflicts: [], sourceConflicts: [], orderEvidence: [
      { id: 'a', acceptedMin: 600, deliveredMin: 610, confirmed: true },
      { id: 'b', acceptedMin: 600, deliveredMin: 612, confirmed: true },
    ],
  }], '2026-10-23');

  assert.equal(result.arrival.orders, 2);
  assert.deepEqual(result.interarrival, { n: 1, medianMin: 0 });
  assert.deepEqual(result.wait, { n: 0, medianMin: null });
  assert.equal(result.multiOrder.share, null);
  assert.equal(result.multiOrder.coverage, 0);
});

test('unconfirmed event timestamps never train the completed-order hourly model', () => {
  const day = {
    date: '2026-10-22', orders: 1, ordersConfirmed: true, completed: true, workConfirmed: true,
    workingMin: 60, intervals: [{ start: 600, end: 660, state: 'WORK' }], conflicts: [], sourceConflicts: [],
    orderEvidence: [{ id: 'weak', acceptedMin: 600, deliveredMin: 610, confirmed: false,
      fieldSources: { deliveredMin: { status: 'RECONSTRUCTED' } } }],
  };

  assert.deepEqual(exposureBins(day), []);
  assert.equal(orderProcessDiagnostics([day], '2026-10-23').completion.days, 0);
});

test('a confirmed work window with zero orders remains a measured zero-demand day', () => {
  const result = orderProcessDiagnostics([{
    date: '2026-10-22', orders: 0, ordersConfirmed: true, completed: true, workConfirmed: true,
    workingMin: 60, intervals: [{ start: 600, end: 660, state: 'WORK' }], conflicts: [], sourceConflicts: [], orderEvidence: [],
  }], '2026-10-23');

  assert.deepEqual(result.arrival, { orders: 0, workHours: 1, rate: 0, days: 1 });
  assert.deepEqual(result.completion, { orders: 0, workHours: 1, rate: 0, days: 1 });
  assert.deepEqual(result.workload, { days: 1, workMin: 60, busyMin: 0, idleMin: 60, load: 0 });
});

test('process diagnostics exclude future and reconstructed work, and separate arrival from completion coverage', () => {
  const makeDay = (date, patch = {}) => ({
    date, orders: 1, ordersConfirmed: true, completed: true, workConfirmed: true, workingMin: 60,
    intervals: [{ start: 600, end: 660, state: 'WORK' }], conflicts: [], sourceConflicts: [],
    orderEvidence: [{ id: `${date}-a`, acceptedMin: 600, deliveredMin: 610, confirmed: true }],
    ...patch,
  });
  const rows = [
    makeDay('2026-10-20'),
    makeDay('2026-10-21', { workConfirmed: false }),
    makeDay('2026-10-22', { orderEvidence: [{ id: 'partial', acceptedMin: 600, confirmed: true }] }),
    makeDay('2026-10-24'),
  ];

  const result = orderProcessDiagnostics(rows, '2026-10-23');

  assert.equal(result.arrival.days, 2);
  assert.equal(result.completion.days, 1);
  assert.equal(result.workload.days, 1);
  assert.equal(result.duration.n, 1);
});

test('weekly trend compares confirmed exposure rates in prior calendar weeks only', () => {
  const rows = [];
  for (let offset = 14; offset > 7; offset--) {
    const date = addDays('2026-10-23', -offset);
    rows.push({ date, orders: 1, ordersConfirmed: true, completed: true, workConfirmed: true, workingMin: 60,
      intervals: [{ start: 600, end: 660, state: 'WORK' }], conflicts: [], sourceConflicts: [],
      orderEvidence: [{ id: `${date}-a`, acceptedMin: 600, deliveredMin: 610, confirmed: true }] });
  }
  for (let offset = 7; offset > 0; offset--) {
    const date = addDays('2026-10-23', -offset);
    rows.push({ date, orders: 2, ordersConfirmed: true, completed: true, workConfirmed: true, workingMin: 60,
      intervals: [{ start: 600, end: 660, state: 'WORK' }], conflicts: [], sourceConflicts: [],
      orderEvidence: [0, 1].map(i => ({ id: `${date}-${i}`, acceptedMin: 600 + i, deliveredMin: 610 + i, confirmed: true })) });
  }
  rows.push({ date: '2026-10-23', orders: 99, ordersConfirmed: true, completed: true, workConfirmed: true, workingMin: 60 });

  const result = orderProcessDiagnostics(rows, '2026-10-23');

  assert.deepEqual(result.weeklyTrend, { recentDays: 7, previousDays: 7, recentRate: 2, previousRate: 1, changePerHour: 1 });
});

test('interarrival time excludes an explicit offline break between work windows', () => {
  const result = orderProcessDiagnostics([{
    date: '2026-10-22', orders: 2, ordersConfirmed: true, completed: true, workConfirmed: true,
    workingMin: 540, intervals: [
      { start: 540, end: 900, state: 'WORK' }, { start: 1080, end: 1320, state: 'WORK' },
    ], conflicts: [], sourceConflicts: [], orderEvidence: [
      { id: 'a', acceptedMin: 890, deliveredMin: 895, confirmed: true },
      { id: 'b', acceptedMin: 1090, deliveredMin: 1095, confirmed: true },
    ],
  }], '2026-10-23');

  assert.deepEqual(result.interarrival, { n: 1, medianMin: 20 });
});
