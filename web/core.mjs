import { emptyForecast, normalizeForecast, mergeForecast, forecastReport, weekPlan,forecastDay, addDays } from './forecast.mjs';
export const RATE = 360;
export const THRESHOLD = 1.8;
export const SCHEMA_VERSION = 6;
export const APP_VERSION = '2.0.0-alpha.2';
export const MIN_PAYMENT_HOURS = 80;
export const PREMIUM_PACE = 2.8;
export const PREMIUM_PERCENT = 5;
export const TAX_PERCENT_MIN = 4;
export const TAX_PERCENT_MAX = 6;
export const PARK_COMMISSION_PERCENT = 5;
const DAY = 86400000;
const ANCHOR = Date.UTC(2026, 8, 18);
const moneyFields = ['reward', 'tax', 'parkCommission', 'tips', 'separateBonus'];

export function today() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  return ['year', 'month', 'day'].map(k => parts.find(p => p.type === k).value).join('-');
}
export function dateMillis(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Выберите дату.');
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1900 || year > 2200) throw new Error('Дата должна быть между 1900 и 2200 годом.');
  const stamp = Date.UTC(year, month - 1, day);
  if (new Date(stamp).toISOString().slice(0, 10) !== value) throw new Error('Проверьте дату.');
  return stamp;
}
export function isoDate(stamp) { return new Date(stamp).toISOString().slice(0, 10); }
export function periodFor(date) {
  const stamp = dateMillis(date);
  const start = ANCHOR + Math.floor((stamp - ANCHOR) / (14 * DAY)) * 14 * DAY;
  return { id: isoDate(start), start: isoDate(start), end: isoDate(start + 13 * DAY) };
}
export function shiftPeriod(id, step) { return periodFor(isoDate(dateMillis(id) + step * 14 * DAY)); }
export function formatDate(date, long = false) {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'UTC', day: 'numeric', month: long ? 'long' : 'short', year: 'numeric'
  }).format(new Date(dateMillis(date))).replace(/ г\.$/, '');
}
export function periodLabel(period) {
  const p = typeof period === 'string' ? periodFor(period) : period;
  const formatter = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'short' });
  return `${formatter.format(new Date(dateMillis(p.start)))} — ${formatter.format(new Date(dateMillis(p.end)))} ${p.end.slice(0, 4)}`;
}
export function parseInteger(raw, label) {
  const s = String(raw ?? '').trim();
  if (!/^\d+$/.test(s) || !Number.isSafeInteger(Number(s)) || Number(s) > 1000000) {
    throw new Error(`${label}: введите целое число от 0 до 1 000 000.`);
  }
  return Number(s);
}
export function parseHours(raw) {
  const s = String(raw ?? '').trim().replace(',', '.');
  if (s.includes(':')) {
    const match = /^(\d+):([0-5]\d)$/.exec(s);
    if (!match) throw new Error('Часы за день: введите время в формате ЧЧ:ММ.');
    const hours = Number(match[1]) + Number(match[2]) / 60;
    if (hours > 1000000) throw new Error('Часы за день: число слишком велико.');
    return Math.round(hours * 100) / 100;
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(s)) throw new Error('Часы за день: введите 0 или положительное число, до двух знаков после запятой.');
  if (Number(s) > 1000000) throw new Error('Часы за день: число слишком велико.');
  return Math.round(Number(s) * 100) / 100;
}
export function parseRhythmDurationSeconds(raw) {
  const value = String(raw ?? '').trim().replace(',', '.');
  if (!value) throw new Error('Введите время в формате ЧЧ:ММ.');
  const clock = /^(\d{1,5}):([0-5]\d)(?::([0-5]\d))?$/.exec(value);
  let seconds;
  if (clock) seconds = Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3] ?? 0);
  else if (/^\d+(?:\.\d{1,6})?$/.test(value)) {
    const decimalSeconds = Number(value) * 3600;
    if (!Number.isSafeInteger(Math.round(decimalSeconds)) || Math.abs(decimalSeconds - Math.round(decimalSeconds)) > 1e-7)
      throw new Error('Укажите точные часы и минуты в формате ЧЧ:ММ.');
    seconds = Math.round(decimalSeconds);
  } else throw new Error('Введите часы и минуты в формате ЧЧ:ММ.');
  if (!Number.isSafeInteger(seconds) || seconds < 0 || seconds > 35_999_999) throw new Error('Продолжительность должна быть от 0 до 9 999 ч 59 мин 59 сек.');
  return seconds;
}
export function formatRhythmDuration(seconds) {
  if (!Number.isSafeInteger(seconds) || seconds < 0) return '—';
  const parts = [];
  const hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds % 3600 / 60), remainingSeconds = seconds % 60;
  if (hours) parts.push(`${hours} ч`);
  if (minutes) parts.push(`${minutes} мин`);
  if (remainingSeconds) parts.push(`${remainingSeconds} сек`);
  return parts.join(' ') || '0 ч';
}
export function ruNumber(value, options = {}) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2, ...options }).format(Number(value)).replace(/\u202f/g, '\u00a0');
}
export function plural(value, forms) {
  const count = Math.abs(Math.trunc(Number(value)));
  const category = new Intl.PluralRules('ru-RU').select(count);
  return forms[{one:0,few:1,many:2,other:2}[category] ?? 2];
}
export function hoursText(value) { return value == null ? '—' : ruNumber(value); }
export function parseMoney(raw, label = 'Сумма', signed = false) {
  const s = String(raw ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (!s) return 0;
  const pattern = signed ? /^-?\d+(?:\.\d{0,2})?$/ : /^\d+(?:\.\d{0,2})?$/;
  if (!pattern.test(s)) throw new Error(`${label}: введите сумму в рублях, до двух знаков после запятой.`);
  const amount = Number(s);
  if (!Number.isFinite(amount) || Math.abs(amount) > 1000000000) throw new Error(`${label}: сумма слишком велика.`);
  return Math.round(amount * 100) / 100;
}
export function money(amount) {
  if (amount == null) return '— ₽';
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency', currency: 'RUB', minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  }).format(amount).replace(/\u202f/g, '\u00a0');
}
export function accruedIncome(hourlyBase, tips = 0, tax = 0, parkCommission = 0) {
  if (hourlyBase == null) return null;
  const cents = [hourlyBase, tips, -tax, -parkCommission].reduce((sum, value) => sum + Math.round(Number(value ?? 0) * 100), 0);
  if (!Number.isSafeInteger(cents)) throw new Error('Сумма начисления слишком велика.');
  return cents / 100;
}
export function deductionChecks(input) {
  const reward = parseMoney(input.reward, 'Вознаграждение');
  const rewardCents = Math.round(reward * 100);
  const percentCents = percent => Math.floor((rewardCents * percent + 50) / 100);
  const taxMin = percentCents(TAX_PERCENT_MIN), taxMax = percentCents(TAX_PERCENT_MAX);
  const commission = percentCents(PARK_COMMISSION_PERCENT);
  const expectedTax = { min: taxMin / 100, max: taxMax / 100 };
  const expectedCommission = commission / 100;
  const errors = [];
  const warnings = [];
  for (const [field, label] of [['tax', 'Налог'], ['parkCommission', 'Комиссия парка']]) {
    if (input[field] == null || String(input[field]).trim() === '') continue;
    try {
      const entered = parseMoney(input[field], label);
      const enteredCents = Math.round(entered * 100);
      const outside = field === 'tax' ? enteredCents < taxMin || enteredCents > taxMax : enteredCents !== commission;
      if (outside) {
        warnings.push({ field, message: 'Сумма вне ориентира. Сумму можно сохранить.' });
      }
    } catch (error) { errors.push({ field, message: error.message }); }
  }
  return { reward, expectedTax, expectedCommission, warnings, errors };
}
export function paceText(pace) { return pace == null ? '—' : ruNumber(pace,{minimumFractionDigits:2,maximumFractionDigits:2}); }
export function paceTimeMarginMinutes(hours, orders, hiddenMinutes = 0, threshold = THRESHOLD) {
  // Keep the period reserve rule shared with the simulation, including its whole-minute floor.
  return Math.floor((orders / threshold - hours - hiddenMinutes / 60) * 60 + 1e-8);
}
export function reserveMinutes(hours, orders, hiddenMinutes = 0, threshold = THRESHOLD) {
  // Only migrated cumulative readings retain their old unknown minute remainder.
  return Math.max(0, paceTimeMarginMinutes(hours, orders, hiddenMinutes, threshold));
}
export function reserveText(minutes) {
  if (minutes == null) return '—';
  if (minutes === 0) return '0 ч';
  return `${Math.floor(minutes / 60)} ч ${minutes % 60} мин`;
}
export const DEFAULT_PAYMENT_TERMS = Object.freeze({ hourlyRate: RATE, basePace: THRESHOLD, premiumPace: PREMIUM_PACE, paceBonusPercent: PREMIUM_PERCENT, cycleBonusPercent: PREMIUM_PERCENT });
const paymentLabels = {hourlyRate:'Ставка за час',basePace:'Темп для оплаты',premiumPace:'Темп для премии',paceBonusPercent:'Премия за темп',cycleBonusPercent:'Премия за 12 недель',minimumHours:'Минимум часов',criticalPace:'Критический темп'};
function paymentNumber(value, key) {
  const raw = String(value ?? '').trim().replace(',', '.');
  const precision = key.endsWith('Pace') ? 3 : 2;
  if (!new RegExp('^\\d+(?:\\.\\d{1,' + precision + '})?$').test(raw)) throw new Error(`${paymentLabels[key]}: проверьте число.`);
  const number = Number(raw), maximum = key === 'hourlyRate' ? 1000000 : key === 'minimumHours' ? 336 : key.endsWith('Pace') ? 1000 : 100;
  if (!Number.isFinite(number) || number > maximum || (key.endsWith('Percent') ? number < 0 : number <= 0)) throw new Error(`${paymentLabels[key]}: ${key.endsWith('Percent') ? 'от 0 до 100%' : `больше 0 и не больше ${maximum}`}.`);
  return number;
}
function normalizePaymentRule(input) {
  if (!input || typeof input !== 'object') throw new Error('Проверьте условия оплаты.');
  const effectivePeriodStart = String(input.effectivePeriodStart ?? '');
  dateMillis(effectivePeriodStart);
  const result = {effectivePeriodStart};
  for (const key of Object.keys(DEFAULT_PAYMENT_TERMS)) result[key] = paymentNumber(input[key], key);
  for (const key of ['minimumHours','criticalPace']) if (input[key] != null && input[key] !== '') result[key] = paymentNumber(input[key],key);
  return result;
}
function normalizePaymentRules(input = []) {
  if (!Array.isArray(input) || input.length > 500) throw new Error('Проверьте историю условий оплаты.');
  const rules = input.map(normalizePaymentRule).sort((a,b)=>a.effectivePeriodStart.localeCompare(b.effectivePeriodStart));
  if (new Set(rules.map(r=>r.effectivePeriodStart)).size !== rules.length) throw new Error('Условия оплаты за одну дату повторяются.');
  return rules;
}
export function paymentTermsFor(state, period) {
  dateMillis(period);
  return (state.settings?.paymentRules ?? []).filter(r=>r.effectivePeriodStart <= period).at(-1) ?? DEFAULT_PAYMENT_TERMS;
}
export function paymentSettingsDraft(state, periodId) {
  const period = periodFor(periodId);
  // Start with the latest saved terms for this period, but make applying them
  // to its earlier recorded hours an explicit Save action.
  const latest = (state.settings?.paymentRules ?? [])
    .filter(rule => rule.effectivePeriodStart >= period.start && rule.effectivePeriodStart <= period.end).at(-1);
  return { ... (latest ?? paymentTermsFor(state, period.start)), effectivePeriodStart: period.start };
}
export function setPaymentTerms(state, input) {
  const rule = normalizePaymentRule(input);
  return updateSettings(state, {paymentRules:[...(state.settings?.paymentRules ?? []).filter(r=>r.effectivePeriodStart !== rule.effectivePeriodStart),rule]});
}
export function applyPaymentTermsFromDate(state, input) {
  const rule = normalizePaymentRule(input);
  // A tariff correction replaces later rules. Older history remains intact;
  // a later tariff can still be entered explicitly after this one.
  return updateSettings(state, {paymentRules:[...(state.settings?.paymentRules ?? []).filter(r=>r.effectivePeriodStart < rule.effectivePeriodStart),rule]});
}
export function goalText(number) { return ruNumber(number,{minimumFractionDigits:2,maximumFractionDigits:2}); }
export function percentText(number) { return ruNumber(number,{maximumFractionDigits:2}); }
function baseForHours(hundredths, rate) {
  return baseForSeconds(hundredths * 36, rate);
}
// Stored hours have 0.01 h precision. Constructor inputs may specify an exact second.
function baseForSeconds(seconds, rate) {
  const cents = (BigInt(seconds) * BigInt(Math.round(rate * 100)) + 1800n) / 3600n;
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Почасовая сумма слишком велика. Проверьте часы и ставку.');
  return Number(cents) / 100;
}
function ratedHours(state, entries) {
  const groups = new Map();
  for (const entry of entries) {
    if (entry.dailyHours == null) continue;
    const terms = paymentTermsFor(state, entry.date);
    const key = `${terms.hourlyRate}|${terms.cycleBonusPercent}`;
    const group = groups.get(key) ?? {hourlyRate:terms.hourlyRate,cycleBonusPercent:terms.cycleBonusPercent,seconds:0};
    group.seconds += Math.round(entry.dailyHours * 3600);
    groups.set(key,group);
  }
  return [...groups.values()].map(group=>({...group,base:baseForSeconds(group.seconds,group.hourlyRate)}));
}
function ratedBase(state, entries) {
  return ratedHours(state,entries).reduce((sum,part)=>sum+Math.round(part.base*100),0)/100;
}
function percentage(amount, percent) {
  if (amount == null) return null;
  const cents = (BigInt(Math.round(amount * 100)) * BigInt(Math.round(percent * 100)) + 5000n) / 10000n;
  return Number(cents) / 100;
}
export function requiredOrderCountForSeconds(seconds, pace) {
  if (!Number.isSafeInteger(seconds) || seconds < 0 || !Number.isFinite(pace) || pace <= 0)
    throw new Error('Проверьте часы и целевой темп.');
  const numerator = BigInt(seconds) * BigInt(Math.round(pace * 1000));
  return Number((numerator + 3_599_999n) / 3_600_000n);
}
function requiredOrdersAtRate(seconds, orderNumerator, timeDenominator) {
  const numerator = BigInt(seconds) * BigInt(orderNumerator);
  const denominator = BigInt(timeDenominator);
  return Number((numerator + denominator - 1n) / denominator);
}
function requiredOrderCount(hundredths, pace) { return requiredOrderCountForSeconds(hundredths * 36, pace); }
export function calculateRhythmMetrics({hoursSeconds,orders,targetPace,factualHoursSeconds=null,factualOrders=null,hiddenMinutes=0}) {
  if (!Number.isSafeInteger(hoursSeconds) || hoursSeconds < 0 || !Number.isSafeInteger(orders) || orders < 0 ||
      !Number.isFinite(targetPace) || targetPace <= 0 || !Number.isSafeInteger(hiddenMinutes) || hiddenMinutes < 0 ||
      (factualHoursSeconds != null && (!Number.isSafeInteger(factualHoursSeconds) || factualHoursSeconds < 0)) ||
      (factualOrders != null && (!Number.isSafeInteger(factualOrders) || factualOrders < 0)))
    throw new Error('Проверьте часы, заказы и целевой темп.');
  const pace = hoursSeconds > 0 ? orders / (hoursSeconds / 3600) : null;
  const factualPace = factualHoursSeconds > 0 && factualOrders != null ? factualOrders / (factualHoursSeconds / 3600) : null;
  const requiredOrders = requiredOrderCountForSeconds(hoursSeconds,targetPace);
  const paceMilli = BigInt(Math.round(targetPace * 1000));
  const targetComparison = BigInt(orders) * 3_600_000n - BigInt(hoursSeconds) * paceMilli;
  return {
    pace,
    factualPace,
    paceDelta:pace == null || factualPace == null ? null : pace - factualPace,
    requiredOrders,
    ordersDifference:orders - requiredOrders,
    additionalOrdersNeeded:Math.max(0,requiredOrders - orders),
    targetPercent:pace == null ? null : pace / targetPace * 100,
    targetState:hoursSeconds===0&&orders===0?'unknown':targetComparison > 0n ? 'above' : targetComparison < 0n ? 'below' : 'exact',
    timeMarginMinutes:paceTimeMarginMinutes(hoursSeconds / 3600,orders,hiddenMinutes,targetPace)
  };
}
export function calculateRhythmSlotPlan({hoursSeconds,orders,slotHours,targetPace,factualHoursSeconds=null,factualOrders=null,hiddenMinutes=0}) {
  if (!Number.isSafeInteger(hoursSeconds) || hoursSeconds < 0 || !Number.isSafeInteger(orders) || orders < 0 ||
      !Number.isFinite(slotHours) || slotHours < 0 || !Number.isFinite(targetPace) || targetPace <= 0 || !Number.isSafeInteger(hiddenMinutes) || hiddenMinutes < 0 ||
      (factualHoursSeconds != null && (!Number.isSafeInteger(factualHoursSeconds) || factualHoursSeconds < 0)) ||
      (factualOrders != null && (!Number.isSafeInteger(factualOrders) || factualOrders < 0)))
    throw new Error('Проверьте параметры будущего слота.');
  const slotSeconds = Math.round(slotHours * 3600);
  const periodAfterSlotSeconds = hoursSeconds + slotSeconds;
  const targetOrdersNeeded = Math.max(0,requiredOrderCountForSeconds(periodAfterSlotSeconds,targetPace) - orders);
  const factualPaceOrdersNeeded = factualHoursSeconds > 0 && factualOrders != null
    ? Math.max(0,requiredOrdersAtRate(periodAfterSlotSeconds,factualOrders,factualHoursSeconds) - orders)
    : null;
  const accumulatedReserve = Math.max(0,paceTimeMarginMinutes(hoursSeconds / 3600,orders,hiddenMinutes,targetPace));
  return {
    targetOrdersNeeded,
    factualPaceOrdersNeeded,
    noOrderMinutes:Math.min(Math.floor(slotSeconds / 60),accumulatedReserve)
  };
}
export function slotOrdersAtPace(hours, pace) {
  return requiredOrderCount(Math.round(hours * 100), pace);
}
function reachesPace(hundredths, orders, pace) { return BigInt(orders)*100000n >= BigInt(hundredths)*BigInt(Math.round(pace*1000)); }
export function emptyState() { return { schemaVersion: SCHEMA_VERSION, entries: [], closures: {}, settings: normalizeSettings(), forecast:emptyForecast() }; }
function normalizeCycleOpening(raw, anchor) {
  if (raw == null) return null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Проверьте накопленную сумму за 12 недель.');
  if (!anchor) throw new Error('Сначала укажите начало 12-недельного цикла.');
  const cycleStart = String(raw.cycleStart ?? '');
  const through = String(raw.through ?? '');
  if (cycleStart !== anchor) throw new Error('Накопленная сумма относится к другому 12-недельному циклу.');
  const end = isoDate(dateMillis(cycleStart) + 83 * DAY);
  dateMillis(through);
  if (through < cycleStart || through > end) throw new Error('Дата накопленного дохода должна быть внутри выбранного цикла.');
  if (raw.grossIncome == null || String(raw.grossIncome).trim() === '') throw new Error('Введите сумму накопленного общего дохода.');
  const grossIncome = parseMoney(raw.grossIncome, 'Накопленный общий доход');
  const source = raw.source ?? 'manual';
  if (!['manual','chatgpt'].includes(source)) throw new Error('Неизвестный источник накопленного дохода.');
  return {cycleStart,through,grossIncome,source};
}
export function parseCycleIncomeReport(report) {
  if (!report || typeof report !== 'object' || Array.isArray(report) || report.type !== 'courier-12week-income-v1')
    throw new Error('Неверный формат отчёта: нужен JSON courier-12week-income-v1.');
  return normalizeCycleOpening({cycleStart:report.cycleStart,through:report.through,
    grossIncome:report.grossIncome,source:'chatgpt'},report.cycleStart);
}
function normalizeSettings(input) {
  const start = input?.premiumCycleStart;
  if (start != null && start !== '') dateMillis(start);
  if (start && dateMillis(start) + 83 * DAY > dateMillis('2200-12-31')) throw new Error('Для полного цикла выберите начало не позднее 9 октября 2200 года.');
  if (input?.cycleBonusEnabled != null && typeof input.cycleBonusEnabled !== 'boolean') throw new Error('Проверьте настройку премии за 12 недель.');
  for (const key of ['soundEnabled', 'hapticsEnabled']) {
    if (input?.[key] != null && typeof input[key] !== 'boolean') throw new Error('Проверьте настройки отклика.');
  }
  const theme = input?.theme ?? 'dark';
  if (!['dark','light','system'].includes(theme)) throw new Error('Выберите дневную, ночную или системную тему.');
  return { premiumCycleStart: start == null || start === '' ? null : start,
    cycleBonusEnabled: input?.cycleBonusEnabled ?? true,
    ...(input?.cycleOpening == null ? {} : {cycleOpening:normalizeCycleOpening(input.cycleOpening,start)}),
    soundEnabled: input?.soundEnabled ?? true, hapticsEnabled: input?.hapticsEnabled ?? true, theme, paymentRules:normalizePaymentRules(input?.paymentRules) };
}
export function updateSettings(state, input) {
  // The existing fortnight calendar and all original records remain untouched.
  const previousStart=state.settings?.premiumCycleStart ?? null;
  const hasNewStart=Object.prototype.hasOwnProperty.call(input,'premiumCycleStart');
  const nextStart=hasNewStart ? (input.premiumCycleStart || null) : previousStart;
  const startChanged=hasNewStart && nextStart!==previousStart;
  const settings={...state.settings,...input};
  // A manually entered opening balance is tied to one exact 84-day cycle.
  // Starting a new counter drops only that cycle-specific setting, never facts.
  if(startChanged && !Object.prototype.hasOwnProperty.call(input,'cycleOpening')) settings.cycleOpening=null;
  return { ...state, schemaVersion:SCHEMA_VERSION, settings: normalizeSettings(settings) };
}
export function calculateScenario({ hours: rawHours, orders: rawOrders }, terms = DEFAULT_PAYMENT_TERMS) {
  const hours = String(rawHours ?? '').trim() === '' ? null : parseHours(rawHours);
  const orders = String(rawOrders ?? '').trim() === '' ? null : parseInteger(rawOrders, 'Заказы');
  const hundredths = hours == null ? null : Math.round(hours * 100);
  const hourlyBase = hundredths == null ? null : baseForHours(hundredths,terms.hourlyRate);
  const pace = hours > 0 && orders != null ? orders / hours : null;
  const normOrders = hundredths == null ? null : requiredOrderCount(hundredths,terms.basePace);
  const premiumOrders = hundredths == null ? null : requiredOrderCount(hundredths,terms.premiumPace);
  return { hours, orders, hourlyBase, pace, normOrders, premiumOrders,
    missingNorm: orders == null || normOrders == null ? null : Math.max(0, normOrders - orders),
    missingPremium: orders == null || premiumOrders == null ? null : Math.max(0, premiumOrders - orders),
    pacePremium: pace == null ? null : reachesPace(hundredths,orders,terms.premiumPace) ? percentage(hourlyBase,terms.paceBonusPercent) : 0,
    reserve: pace == null ? null : reserveMinutes(hours, orders,0,terms.basePace) };
}
function cyclePremiumBreakdown(state, entries) {
  const grouped = new Map();
  for (const entry of entries) {
    const periodId = periodFor(entry.date).id;
    const rows = grouped.get(periodId) ?? [];
    rows.push(entry);
    grouped.set(periodId, rows);
  }
  return [...grouped].sort(([a], [b]) => a.localeCompare(b)).flatMap(([periodId, rows]) =>
    ratedHours(state, rows).map(part => ({
      periodId,
      hours: part.seconds / 3600,
      hourlyRate: part.hourlyRate,
      cycleBonusPercent: part.cycleBonusPercent,
      hourlyBase: part.base,
      totalIncome: part.base,
      premium: percentage(part.base, part.cycleBonusPercent)
    }))
  );
}
function cycleBoundaryEntries(state, opening, start, end) {
  return state.entries.filter(e => !opening || e.date > opening.through).filter(e => {
    const legacy = e.legacyReading;
    if (legacy?.interpretation !== 'cumulative' || legacy.hoursEdited || !(e.dailyHours > 0)) return false;
    const from = legacy.fromDate ? isoDate(dateMillis(legacy.fromDate) + DAY) : periodFor(legacy.date).start;
    const overlaps = from <= end && legacy.date >= start;
    return (overlaps && (from < start || legacy.date > end)) || (legacy.date !== e.date && (overlaps || (e.date >= start && e.date <= end)));
  });
}
// Resolve one day's confirmed counts and accounted time before range aggregation.
function forecastRemainingToday(state, date, fact, planned) {
  const asOf = fact.asOfMinute;
  const remaining = asOf == null ? null : planned.intervals
    .filter(interval => interval.state === 'WORK' && interval.end > asOf)
    .reduce((sum, interval) => sum + interval.end - Math.max(interval.start, asOf), 0);
  const remainingWindows = asOf == null ? [] : planned.intervals
    .filter(interval => interval.state === 'WORK' && interval.end > asOf)
    .map(interval => ({ ...interval, start: Math.max(interval.start, asOf) }));
  const estimate = remaining == null ? null : weekPlan(state.forecast, date, {
    [date]: {
      workingMin: remaining,
      accountedMin: planned.accountedMin,
      precision: 'intervals',
      intervals: remainingWindows
    }
  }).days[0].forecast;
  return {
    orders: estimate?.central == null ? null : fact.orders + estimate.central,
    accountedMin: planned.accountedMin,
    source: 'fact+remaining',
    hasPrediction: true,
    lower: estimate?.lower == null ? null : fact.orders + estimate.lower,
    upper: estimate?.upper == null ? null : fact.orders + estimate.upper
  };
}

function pastFinancialDay(fact, slots) {
  const orders = fact?.completed && fact.ordersConfirmed && !fact.conflicts.length
    ? fact.orders
    : slots.length && slots.every(e => e.dailyOrders != null)
      ? slots.reduce((sum, e) => sum + e.dailyOrders, 0)
      : null;
  const accountedMin = fact?.accountedConfirmed
    ? fact.appAccountedMin
    : slots.length && slots.every(e => e.dailyHours != null)
      ? slots.reduce((sum, e) => sum + e.dailyHours * 60, 0)
      : null;
  return { orders, accountedMin, source: 'fact', lower: orders, upper: orders, hasPrediction: false };
}

function currentOrPlannedFinancialDay(state, date, clockDate, fact, planned) {
  if (date === clockDate && fact?.ordersConfirmed && !fact.conflicts.length) {
    if (fact.completed) {
      const orders = fact.orders;
      const accountedMin = fact.accountedConfirmed ? fact.appAccountedMin : null;
      return { orders, accountedMin, source: 'fact', lower: orders, upper: orders, hasPrediction: false };
    }
    return forecastRemainingToday(state, date, fact, planned);
  }
  if (planned) {
    return {
      orders: planned.forecast.central, accountedMin: planned.accountedMin, source: 'scenario',
      hasPrediction: true, lower: planned.forecast.lower, upper: planned.forecast.upper
    };
  }
  return { orders: null, accountedMin: null, source: 'unknown', lower: null, upper: null, hasPrediction: false };
}

function resolveFinancialDay(state, date, clockDate, plannedDay) {
  const fact = state.forecast.days[date];
  const planned = date < clockDate ? null : plannedDay(date);
  const slots = state.entries.filter(e => e.date === date && !e.legacyReading?.fromDate);
  const { orders, accountedMin, source, lower, upper, hasPrediction } = date < clockDate
    ? pastFinancialDay(fact, slots)
    : currentOrPlannedFinancialDay(state, date, clockDate, fact, planned);
  const workingMin = date < clockDate || date === clockDate && fact?.completed
    ? fact?.workConfirmed ? fact.workingMin : null
    : planned.workingMin;

  return {
    row: { date, orders, accountedMin: accountedMin > 1440 ? null : accountedMin, workingMin, source, lower, upper },
    hasPrediction
  };
}

function collectFinancialRangeRows(state,from,count,clockDate,plannedDay) {
  let orders = 0, hours = 0, complete = true, hasPrediction = false;
  const rows = [];
  for (let i = 0; i < count; i++) {
    const date = addDays(from, i);
    const resolved = resolveFinancialDay(state, date, clockDate, plannedDay);
    if (resolved.row.orders == null || resolved.row.accountedMin == null) complete = false;
    if (resolved.hasPrediction) hasPrediction = true;
    orders += resolved.row.orders ?? 0;
    hours += (resolved.row.accountedMin ?? 0) / 60;
    rows.push(resolved.row);
  }
  return {orders,hours,complete,hasPrediction,rows};
}

function financialRangeHourlyBase(state,rows,complete) {
  const byRate = new Map();
  for (const row of rows) {
    if (row.accountedMin == null) continue;
    const rate = paymentTermsFor(state, row.date).hourlyRate;
    byRate.set(rate, (byRate.get(rate) ?? 0) + row.accountedMin);
  }
  return complete
    ? [...byRate].reduce((sum, [rate, minutes]) =>
      sum + Math.round(baseForHours(Math.round(minutes / 60 * 100), rate) * 100), 0) / 100
    : null;
}

function financialRangeResult(scenario,base,terms) {
  return {
    ...scenario,
    hourlyBase: base,
    pacePremium: scenario.pacePremium == null
      ? null
      : scenario.pacePremium === 0 ? 0 : percentage(base, terms.paceBonusPercent)
  };
}

function financialRangeOrderBounds(rows) {
  const lowerOrders = rows.every(row => row.lower != null)
    ? rows.reduce((sum, row) => sum + row.lower, 0)
    : null;
  const upperOrders = rows.every(row => row.upper != null)
    ? rows.reduce((sum, row) => sum + row.upper, 0)
    : null;
  return {lowerOrders,upperOrders};
}

function financialRangeRisk(complete,hours,minimumHours,result,hasPrediction,lowerOrders) {
  if (!complete) return 'unknown';
  if (hours < minimumHours || result.missingNorm > 0) return 'high';
  if (hasPrediction && lowerOrders < result.normOrders) return 'medium';
  return hasPrediction ? 'conditional' : 'met';
}

function calculateFinancialRange(state, from, count, clockDate, plannedDay) {
  const {orders,hours,complete,hasPrediction,rows} =
    collectFinancialRangeRows(state,from,count,clockDate,plannedDay);
  const to = addDays(from, count - 1);
  const asOf = to < clockDate ? to : clockDate < from ? from : clockDate;
  const terms = paymentTermsFor(state, asOf);
  const minimumHours = terms.minimumHours ?? MIN_PAYMENT_HOURS;
  const scenario = calculateScenario({
    hours: complete ? hours.toFixed(2) : '',
    orders: complete ? orders : ''
  }, terms);
  const base = financialRangeHourlyBase(state,rows,complete);
  const result = financialRangeResult(scenario,base,terms);
  const critical = calculateScenario({
    hours: complete ? hours.toFixed(2) : '',
    orders: complete ? orders : ''
  }, { ...terms, basePace: terms.criticalPace ?? terms.basePace });
  const {lowerOrders,upperOrders} = financialRangeOrderBounds(rows);
  return {
    ...result,
    from,
    to,
    rows,
    complete,
    hasPrediction,
    terms,
    minimumHours,
    lowerOrders,
    upperOrders,
    belowCritical: complete ? critical.missingNorm > 0 : null,
    missingHours: complete ? Math.max(0, minimumHours - hours) : null,
    risk: financialRangeRisk(complete,hours,minimumHours,result,hasPrediction,lowerOrders),
    conditionalIncome: complete ? result.hourlyBase : null
  };
}
export function forecastFinances(state, start, overrides = {}, clockDate = today()) {
  const week = weekPlan(state.forecast, start, overrides);
  // A day is predicted once per evaluation, shared by the week and fortnight.
  const projected = new Map(week.days.map(day => [day.date, day]));
  const plannedDay = date => {
    if (!projected.has(date)) projected.set(date, forecastDay(state.forecast, date, overrides));
    return projected.get(date);
  };

  const weekFinancial = calculateFinancialRange(state, start, 7, clockDate, plannedDay);
  const fortnight = calculateFinancialRange(state, periodFor(start).start, 14, clockDate, plannedDay);
  const projectedDays = week.days.map((day, index) => {
    const row = weekFinancial.rows[index];
    return {
      ...day,
      workingMin: row.workingMin,
      accountedMin: row.accountedMin,
      status: row.source,
      forecast: { ...day.forecast, central: row.orders, lower: row.lower, upper: row.upper }
    };
  });
  const sum = key => weekFinancial.rows.every(row => row[key] != null)
    ? weekFinancial.rows.reduce((total, row) => total + row[key], 0)
    : null;

  return {
    week: {
      ...week,
      days: projectedDays,
      central: sum('orders'),
      lower: sum('lower'),
      upper: sum('upper'),
      workingMin: sum('workingMin'),
      accountedMin: sum('accountedMin')
    },
    weekFinancial,
    fortnight
  };
}

function cyclePremiumAmounts(state,entries,start,beforeStart) {
  // The opening balance already includes every date through its cutoff.
  // Keep original entries untouched, exclude them from the premium only.
  const opening = state.settings?.cycleOpening?.cycleStart === start && !beforeStart ? state.settings.cycleOpening : null;
  const openingPercent = opening ? paymentTermsFor(state,opening.through).cycleBonusPercent : null;
  const eligible = opening ? entries.filter(e=>e.date > opening.through) : entries;
  const excludedCount = entries.length - eligible.length;
  const known = eligible.filter(e => e.dailyHours != null);
  const hours = known.length ? known.reduce((acc, e) => acc + Math.round(e.dailyHours * 3600), 0) / 3600 : null;
  // Only eligible hourly pay contributes; tips and separate bonuses stay outside this premium.
  const breakdown = cyclePremiumBreakdown(state, known);
  const hourlyBase = hours == null ? null : breakdown.reduce((sum,b)=>sum+Math.round(b.hourlyBase*100),0)/100;
  const totalIncome = !opening && hours == null ? null : (
    (opening ? Math.round(opening.grossIncome*100) : 0) + breakdown.reduce((sum,b)=>sum+Math.round(b.totalIncome*100),0)
  )/100;
  const premium = !opening && hours == null ? null : (
    (opening ? Math.round(percentage(opening.grossIncome,openingPercent)*100) : 0) +
    breakdown.reduce((sum,b)=>sum+Math.round(b.premium*100),0)
  )/100;
  return {opening,openingPercent,eligible,excludedCount,known,hours,breakdown,hourlyBase,totalIncome,premium};
}

export function calculatePremiumCycle(state, date = today()) {
  const anchor = state.settings?.premiumCycleStart;
  const enabled=state.settings?.cycleBonusEnabled !== false;
  if (!anchor) return { status: enabled ? 'unconfigured' : 'disabled', enabled, start: null, end: null, premium: null, totalIncome: null, hourlyBase: null, hours: null, entries: [], missingHours: 0, elapsedDays: 0, cycleNumber: null, boundaryEntries: [], boundaryNote: '', breakdown:[], opening:null, openingPercent:null, excludedCount:0 };
  const stamp = dateMillis(date), first = dateMillis(anchor);
  const cycleNumber = Math.max(0, Math.floor((stamp - first) / (84 * DAY)));
  const startStamp = first + cycleNumber * 84 * DAY;
  const start = isoDate(startStamp), end = isoDate(startStamp + 83 * DAY);
  if (!enabled) return { status:'disabled', enabled, start, end, premium:null, totalIncome:null, hourlyBase:null, hours:null, entries:[], missingHours:0, elapsedDays:0, cycleNumber:cycleNumber+1, boundaryEntries:[], boundaryNote:'', breakdown:[], opening:null, openingPercent:null, excludedCount:0 };
  const beforeStart = stamp < first;
  const entries = state.entries.filter(e => e.date >= start && e.date <= end).slice().sort(entryOrder);
  const {opening,openingPercent,eligible,excludedCount,known,hours,breakdown,hourlyBase,totalIncome,premium}=cyclePremiumAmounts(state,entries,start,beforeStart);
  const boundaryEntries = cycleBoundaryEntries(state, opening, start, end);
  const boundaryNote = boundaryEntries.length ? 'Старые накопительные интервалы пересекают границу цикла или перенесены на другую дату. Часы отнесены по датам записей; точно разделить их по границе невозможно. Премия за 12 недель — оценка.' : '';
  return {
    status: beforeStart ? 'not-started' : 'estimate', enabled, start, end, entries, hours, hourlyBase, opening, openingPercent, excludedCount, totalIncome:beforeStart?null:totalIncome,
    premium: beforeStart ? null : premium, breakdown, missingHours: eligible.length - known.length,
    elapsedDays: Math.min(84, Math.max(0, Math.floor((stamp - startStamp) / DAY) + 1)), cycleNumber: cycleNumber + 1,
    boundaryEntries, boundaryNote
  };
}
export function newEntryId() {
  return globalThis.crypto?.randomUUID?.() ?? `slot-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}
function checkEntryId(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/.test(id)) throw new Error('Проверьте идентификатор записи.');
  return id;
}
function entryOrder(a, b) { return a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt); }
export function entriesFor(state, id) {
  return state.entries.filter(e => e.periodId === id).slice().sort(entryOrder);
}
export function pendingLegacy(state, id) {
  return entriesFor(state, id).filter(e => e.legacyReading?.interpretation === 'pending');
}
function calculatePaymentConditions({entries,hoursRecorded,ordersRecorded,pendingCount,hiddenMinutes,hoursSeconds,hours,orders,pace,terms}) {
  const minimumHours = terms.minimumHours ?? MIN_PAYMENT_HOURS;
  const hoursMet = hours == null ? null : hoursSeconds >= Math.round(minimumHours * 3600);
  const paceMet = pace == null ? null : orders >= requiredOrderCountForSeconds(hoursSeconds,terms.basePace);
  const complete = entries.length > 0 && hoursRecorded === entries.length && ordersRecorded === entries.length && !pendingCount && !hiddenMinutes;
  const paymentConditions = {
    status: hoursMet === false || paceMet === false ? 'risk' : hoursMet && paceMet && complete ? 'met' : 'unknown',
    minimumHours, hoursMet, paceMet,
    missingHours: hours == null ? null : Math.max(0,Math.round(minimumHours * 3600)-hoursSeconds)/3600,
    missingOrders: hours == null || orders == null ? null : Math.max(0,requiredOrderCountForSeconds(hoursSeconds,terms.basePace)-orders), complete
  };
  return paymentConditions;
}

function periodCounterTotals(state,id,entries) {
  const hoursRecorded = entries.filter(e => e.dailyHours != null).length;
  const ordersRecorded = entries.filter(e => e.dailyOrders != null).length;
  const pendingCount = pendingLegacy(state, id).length;
  const hoursSeconds = entries.reduce((acc, e) => acc + Math.round((e.dailyHours ?? 0) * 3600), 0);
  const hours = pendingCount || !hoursRecorded ? null : hoursSeconds / 3600;
  const orders = pendingCount || !ordersRecorded ? null : entries.reduce((acc, e) => acc + (e.dailyOrders ?? 0), 0);
  return {hoursRecorded,ordersRecorded,pendingCount,hoursSeconds,hours,orders};
}

function periodMoneyTotal(entries,key) {
  return entries.reduce((acc,row)=>acc+Math.round(row[key]*100),0)/100;
}

function periodRateAndRewardTotals(state,entries,latest,hours) {
  const rateBreakdown = hours == null ? [] : ratedHours(state, entries)
    .map(part => ({ hourlyRate: part.hourlyRate, hours: part.seconds / 3600, base: part.base }));
  const base = hours == null ? null : Math.round(rateBreakdown.reduce((sum, part) => sum + Math.round(part.base * 100), 0)) / 100;
  const paidReward = latest ? periodMoneyTotal(entries,'reward') : null;
  const tips = latest ? periodMoneyTotal(entries,'tips') : null;
  const separateBonus = latest ? periodMoneyTotal(entries,'separateBonus') : null;
  return {rateBreakdown,base,paidReward,tips,separateBonus};
}

function periodProgress(entries,counters,earnings,terms) {
  const matchedCounters = entries.every(e => (e.dailyHours == null) === (e.dailyOrders == null));
  // Independent optional counters contribute to period totals; missing cells remain unknown.
  const pace = counters.hours > 0 && counters.orders != null ? counters.orders / counters.hours : null;
  // Compare integer counters rather than the displayed, rounded pace.
  const pacePremium = pace == null ? null : counters.orders >= requiredOrderCountForSeconds(counters.hoursSeconds,terms.premiumPace)
    ? percentage(earnings.base,terms.paceBonusPercent) : 0;
  const hiddenMinutes = entries.some(e => e.legacyReading?.interpretation === 'cumulative' && !e.legacyReading.hoursEdited) ? 59 : 0;
  const paymentConditions = calculatePaymentConditions({
    entries, hoursRecorded:counters.hoursRecorded, ordersRecorded:counters.ordersRecorded,
    pendingCount:counters.pendingCount, hiddenMinutes, hoursSeconds:counters.hoursSeconds,
    hours:counters.hours, orders:counters.orders, pace, terms
  });
  return {matchedCounters,pace,pacePremium,hiddenMinutes,paymentConditions};
}

function periodSettlement(entries,latest,earnings) {
  const tax = latest ? periodMoneyTotal(entries,'tax') : null;
  const parkCommission = latest ? periodMoneyTotal(entries,'parkCommission') : null;
  const deductions = tax == null && parkCommission == null ? null : Math.round(((tax ?? 0) + (parkCommission ?? 0)) * 100) / 100;
  const accrued = earnings.base == null ? null : accruedIncome(earnings.base, earnings.tips ?? 0, tax ?? 0, parkCommission ?? 0);
  const remaining = accrued == null ? null : accruedIncome(accrued, -(earnings.paidReward ?? 0));
  const grossUserIncome = accrued == null ? null : accruedIncome(accrued, earnings.separateBonus ?? 0);
  return {tax,parkCommission,deductions,accruedIncome:accrued,remaining,grossUserIncome};
}

export function calculate(state, id, asOf = null) {
  const entries = entriesFor(state, id);
  const period = periodFor(id);
  const terms = paymentTermsFor(state,asOf ?? (period.end < today() ? period.end : today() < period.start ? period.start : today()));
  const latest = entries.at(-1);
  const counters = periodCounterTotals(state,id,entries);
  const earnings = periodRateAndRewardTotals(state,entries,latest,counters.hours);
  const progress = periodProgress(entries,counters,earnings,terms);
  const settlement = periodSettlement(entries,latest,earnings);
  return {
    paymentConditions: progress.paymentConditions,
    entries, latest, hours: counters.hours, orders: counters.orders, pace: progress.pace, terms,
    requiredOrders: counters.hours == null ? null : requiredOrderCountForSeconds(counters.hoursSeconds,terms.basePace),
    hoursRecorded: counters.hoursRecorded, ordersRecorded: counters.ordersRecorded,
    pendingCount: counters.pendingCount, matchedCounters: progress.matchedCounters,
    hiddenMinutes: progress.hiddenMinutes,
    dayCount: new Set(entries.map(e => e.date)).size,
    reserve: progress.pace != null ? reserveMinutes(counters.hours,counters.orders,progress.hiddenMinutes,terms.basePace) : null,
    hourlyBase: earnings.base, rateBreakdown: earnings.rateBreakdown,
    paidReward: earnings.paidReward, tips: earnings.tips, separateBonus: earnings.separateBonus,
    pacePremium: progress.pacePremium,
    tax: settlement.tax, parkCommission: settlement.parkCommission, deductions: settlement.deductions,
    accruedIncome: settlement.accruedIncome, grossUserIncome: settlement.grossUserIncome,
    estimatedYandexOwed: settlement.remaining,
    closure: state.closures[id] ?? null
  };
}
export function calculatePeriodPayout(state, id, asOf = today()) {
  const window = periodFor(id);
  const result = calculate(state, id);
  return settlePeriod(state,window,result,dateMillis(asOf) > dateMillis(window.end));
}
function settlePeriod(state,window,result,periodHasEnded) {
  let pacePremium = 0, cyclePremium = 0;

  // Keep the bonus estimates out of an unfinished fortnight. A closed period
  // already has a user-entered final adjustment, which may include those bonuses.
  if (periodHasEnded && !result.closure) {
    if (result.paymentConditions.complete && result.pacePremium != null && result.pacePremium > 0) {
      pacePremium = result.pacePremium;
    }
    const cycle = calculatePremiumCycle(state, window.end);
    const cyclePaysInWindow = cycle.start && cycle.end >= window.start && cycle.end <= window.end;
    if (cyclePaysInWindow && cycle.premium != null && cycle.missingHours === 0 && cycle.boundaryEntries.length === 0) {
      cyclePremium = cycle.premium;
    }
  }

  const premiumCents = Math.round(pacePremium * 100) + Math.round(cyclePremium * 100);
  const premiumTotal = premiumCents / 100;
  const amount = result.estimatedYandexOwed == null
    ? null
    : (Math.round(result.estimatedYandexOwed * 100) + premiumCents) / 100;
  return {
    amount,
    baseOwed: result.estimatedYandexOwed,
    pacePremium,
    cyclePremium,
    premiumTotal,
    periodEnd: window.end
  };
}
// Compare all three scenarios at settlement, using the same effective date as Home.
// A future slot assumes exactly the orders required for the period target.
export function calculateRhythmFinances(state,id,{hoursSeconds,orders,slotHours},clockDate=today()) {
  const period=periodFor(id);
  const date=clockDate<period.start?period.start:clockDate>period.end?period.end:clockDate;
  const actual=calculate(state,id,date);
  if (!Number.isSafeInteger(hoursSeconds) || hoursSeconds<0 || !Number.isSafeInteger(orders) || orders<0)
    throw new Error('Проверьте добавочные часы и заказы.');
  const {targetOrdersNeeded:slotOrders}=calculateRhythmSlotPlan({
    hoursSeconds:Math.round((actual.hours??0)*3600)+hoursSeconds,
    orders:(actual.orders??0)+orders,slotHours,targetPace:actual.terms.basePace
  });
  const factIncome=actual.entries.length?actual.grossUserIncome:0;
  function preview(seconds,additionalOrders) {
    // Only the local calculation reads this transient row. No persistence or forecast sync.
    const extra={periodId:id,date,createdAt:date,dailyHours:seconds/3600,dailyOrders:additionalOrders,
      reward:0,tax:0,parkCommission:0,tips:0,separateBonus:0};
    const source=seconds||additionalOrders?{...state,entries:[...state.entries,extra]}:state;
    const result=source===state?actual:calculate(source,id,date);
    const payment=settlePeriod(source,period,result,true);
    const incomplete=result.entries.length>0&&!result.paymentConditions.complete;
    const income=result.entries.length?result.grossUserIncome:0;
    return {
      income,delta:income==null||factIncome==null?null:accruedIncome(income,-factIncome),
      payout:incomplete||result.closure?null:payment.amount??0,
      finalAdjustment:result.closure?.finalAdjustment??null,
      pacePremium:payment.pacePremium,cyclePremium:payment.cyclePremium,
      separateBonus:result.separateBonus??0,pace:result.pace,
      conditions:result.paymentConditions.status,closed:!!result.closure,incomplete
    };
  }
  const fact=preview(0,0);
  return {date,slotOrders,fact,simulation:hoursSeconds||orders?preview(hoursSeconds,orders):{...fact},
    slot:preview(hoursSeconds+Math.round(slotHours*3600),orders+slotOrders)};
}
function calculateDayEntries(state, date, entries) {
  return calculate({ ...state, entries }, periodFor(date).id, date);
}
export function calculateDay(state, date) {
  return calculateDayEntries(state, date, state.entries.filter(e => e.date === date));
}
export function calculateDays(state, dates) {
  // History may contain years of records. Scan it once and preserve the requested date order.
  const byDate = new Map(Array.from(dates, date => [date, []]));
  if (!byDate.size) return byDate;
  for (const entry of state.entries) byDate.get(entry.date)?.push(entry);
  return new Map(Array.from(byDate, ([date, rows]) => [date, calculateDayEntries(state, date, rows)]));
}
function normalizeEntryMoney(row, input) {
  const labels = { reward: 'Вознаграждение', tax: 'Налог', parkCommission: 'Комиссия парка', tips: 'Чаевые', separateBonus: 'Отдельные бонусы' };
  for (const field of moneyFields) row[field] = parseMoney(input[field], labels[field]);
  if (input.displayedNet != null && String(input.displayedNet).trim() !== '') row.displayedNet = parseMoney(input.displayedNet, 'Итоговая сумма');
  if (input.finalAdjustment != null && String(input.finalAdjustment).trim() !== '') row.finalAdjustment = parseMoney(input.finalAdjustment, 'Финальная доплата', true);
}

function normalizeEntryLegacyReading(row, input, date) {
  if (input.legacyReading != null) {
    const legacy = input.legacyReading;
    if (!legacy || typeof legacy !== 'object' || !['pending', 'daily', 'cumulative'].includes(legacy.interpretation)) throw new Error('Проверьте формат прежних показаний.');
    const sourceDate = String(legacy.date ?? date);
    dateMillis(sourceDate);
    row.legacyReading = {
      date: sourceDate, hours: parseInteger(legacy.hours, 'Прежние часы'), orders: parseInteger(legacy.orders, 'Прежние заказы'),
      interpretation: legacy.interpretation, edited: legacy.edited === true, hoursEdited: legacy.hoursEdited === true,
      fromDate: legacy.fromDate == null ? null : String(legacy.fromDate)
    };
    if (row.legacyReading.fromDate != null) dateMillis(row.legacyReading.fromDate);
    if (legacy.interpretation === 'pending' && (row.dailyHours != null || row.dailyOrders != null || row.legacyReading.edited || row.legacyReading.hoursEdited || sourceDate !== date)) throw new Error('Прежние показания ещё не перенесены.');
  }
}

export function normalizeEntry(input, now = new Date().toISOString()) {
  if (!input || typeof input !== 'object') throw new Error('Проверьте запись дня.');
  const date = String(input.date ?? '');
  const periodId = periodFor(date).id;
  const hoursMissing = input.dailyHours == null || String(input.dailyHours).trim() === '';
  const ordersMissing = input.dailyOrders == null || String(input.dailyOrders).trim() === '';
  const row = {
    id: checkEntryId(input.id ?? newEntryId()), date, periodId,
    dailyHours: hoursMissing ? null : parseHours(input.dailyHours),
    dailyOrders: ordersMissing ? null : parseInteger(input.dailyOrders, 'Заказы за день'),
    createdAt: typeof input.createdAt === 'string' ? input.createdAt : now, updatedAt: now,
    note: String(input.note ?? '').trim().slice(0, 4000)
  };
  normalizeEntryMoney(row, input);
  normalizeEntryLegacyReading(row, input, date);
  return row;
}
function normalizeLegacyEntry(input, now) {
  const hoursMissing = input.displayedHours == null || String(input.displayedHours).trim() === '';
  const ordersMissing = input.displayedOrders == null || String(input.displayedOrders).trim() === '';
  if (hoursMissing !== ordersMissing) throw new Error('В прежней записи часы и заказы должны быть указаны вместе.');
  return normalizeEntry({
    ...input, dailyHours: null, dailyOrders: null,
    legacyReading: hoursMissing ? undefined : {
      date: input.date, hours: input.displayedHours, orders: input.displayedOrders, interpretation: 'pending'
    }
  }, now);
}
function resolveLegacyPeriod(state, sources, mode) {
  const replacements = new Map();
  let previous = null;
  for (const row of sources) {
    const legacy = row.legacyReading;
    const eligible = !legacy.edited && (legacy.interpretation === 'pending' || (mode === 'cumulative' && legacy.interpretation === 'cumulative'));
    if (eligible) {
      const hours = mode === 'daily' ? legacy.hours : legacy.hours - (previous?.hours ?? 0);
      const orders = mode === 'daily' ? legacy.orders : legacy.orders - (previous?.orders ?? 0);
      if (hours < 0 || orders < 0) throw new Error('Проверьте прежние показания часов и заказов.');
      replacements.set(row.id, {
        ...row, dailyHours: hours, dailyOrders: orders,
        legacyReading: { ...legacy, interpretation: mode, fromDate: mode === 'cumulative' ? previous?.date ?? null : null }
      });
    }
    previous = legacy;
  }
  return { ...state, entries: state.entries.map(e => replacements.get(e.id) ?? e) };
}
function resolveOldReadings(state) {
  for (const id of new Set(state.entries.filter(e => e.legacyReading?.interpretation === 'pending').map(e => e.periodId))) {
    const sources = entriesFor(state, id).filter(e => e.legacyReading && periodFor(e.legacyReading.date).id === id)
      .sort((a, b) => a.legacyReading.date.localeCompare(b.legacyReading.date));
    const resolved = sources.filter(e => e.legacyReading.interpretation !== 'pending');
    const monotonic = sources.every((e, i) => i === 0 || (e.legacyReading.hours >= sources[i - 1].legacyReading.hours && e.legacyReading.orders >= sources[i - 1].legacyReading.orders));
    // Daily input is the default. Recognize old accumulated totals only when
    // they exceed a day and never decrease, or the stored period already used them.
    // Resolved daily values and manually edited contributions are never reinterpreted.
    const hasDaily = resolved.some(e => e.legacyReading.interpretation === 'daily');
    const accumulated = monotonic && !hasDaily && (resolved.length > 0 || sources.some(e => e.legacyReading.hours > 24));
    state = resolveLegacyPeriod(state, sources, accumulated ? 'cumulative' : 'daily');
  }
  return state;
}
function resolveEditedEntry(state,originalRef) {
  let existing = originalRef == null ? null : state.entries.find(e => e.id === originalRef);
  // Older internal callers used a date. Permit that only while it names one row.
  if (originalRef != null && !existing) {
    const matches = state.entries.filter(e => e.date === originalRef);
    if (matches.length > 1) throw new Error('Выберите конкретный слот в истории.');
    existing = matches[0];
    if (!existing) throw new Error('Запись не найдена. Откройте историю.');
  }
  return existing;
}

export function upsertEntry(state, input, originalRef = null) {
  const existing = resolveEditedEntry(state, originalRef);
  if ('displayedHours' in input || 'displayedOrders' in input) throw new Error('Введите часы и заказы за день. Прежние показания можно перенести из JSON-копии.');
  const row = normalizeEntry({ ...input, id: existing?.id ?? input.id ?? newEntryId(), finalAdjustment: input.finalAdjustment === undefined ? existing?.finalAdjustment : input.finalAdjustment, legacyReading: existing?.legacyReading, createdAt: existing?.createdAt ?? input.createdAt });
  if (row.legacyReading && (row.date !== existing.date || row.dailyHours !== existing.dailyHours || row.dailyOrders !== existing.dailyOrders)) {
    row.legacyReading = { ...row.legacyReading, edited: true, hoursEdited: row.legacyReading.hoursEdited || row.dailyHours !== existing.dailyHours };
  }
  // Percentage differences are advice only. normalizeEntry validates the actual
  // money format and stores the user's amounts unchanged.
  const entries = state.entries.filter(e => e.id !== existing?.id).concat(row).sort(entryOrder);
  validateSequence(entries);
  return { ...state, entries };
}
export function validateSequence(entries) {
  if (entries.length > 10000) throw new Error('Слишком много записей.');
  const ids = new Set();
  for (const row of entries) {
    checkEntryId(row.id);
    if (ids.has(row.id)) throw new Error('Идентификатор записи повторяется.');
    ids.add(row.id);
  }
}
function readStateEntries(data) {
  const entries = data.entries.map(e => {
    if (!e || typeof e !== 'object') throw new Error('Проверьте запись дня.');
    const isLegacy = data.schemaVersion === 1 || (data.schemaVersion == null && ('displayedHours' in e || 'displayedOrders' in e));
    if ([2, 3, 4, 5, SCHEMA_VERSION].includes(data.schemaVersion) && ('displayedHours' in e || 'displayedOrders' in e)) throw new Error('Эта версия использует dailyHours и dailyOrders.');
    const current = [3, 4, 5, SCHEMA_VERSION].includes(data.schemaVersion) || (data.schemaVersion == null && e.id != null);
    if (current) checkEntryId(e.id);
    const identified = { ...e, id: current ? e.id : `day-${e.date}` };
    return (isLegacy ? normalizeLegacyEntry : normalizeEntry)(identified, e.updatedAt ?? new Date().toISOString());
  }).sort(entryOrder);
  validateSequence(entries);
  return entries;
}

function readStateClosures(data) {
  const closures = {};
  for (const [id, value] of Object.entries(data.closures ?? {})) {
    if (periodFor(id).id !== id) throw new Error('Проверьте дату начала закрытого периода.');
    closures[id] = { finalAdjustment: parseMoney(value.finalAdjustment, 'Финальная доплата', true), note: String(value.note ?? '').slice(0, 4000), closedAt: String(value.closedAt ?? new Date().toISOString()) };
  }
  return closures;
}

function readState(raw) {
  const data = Array.isArray(raw) ? { entries: raw } : raw;
  if (!data || typeof data !== 'object' || !Array.isArray(data.entries)) throw new Error('В файле должен быть список entries или массив дней.');
  if (data.schemaVersion != null && ![1, 2, 3, 4, 5, SCHEMA_VERSION].includes(data.schemaVersion)) throw new Error('Эта версия файла пока не поддерживается.');
  if (data.entries.length > 10000) throw new Error('В файле слишком много записей.');
  const entries = readStateEntries(data);
  const closures = readStateClosures(data);
  return { schemaVersion: SCHEMA_VERSION, entries, closures, settings: normalizeSettings(data.settings), forecast:normalizeForecast(data.forecast) };
}
export function normalizeState(raw) {
  return resolveOldReadings(readState(raw));
}
function mergeImportPaymentRules(state, incoming, parsed) {
  const rules = new Map((state.settings?.paymentRules ?? []).map(r=>[r.effectivePeriodStart,r]));
  if (incoming.settings?.paymentRules != null) {
    for (const rule of parsed.settings.paymentRules) {
      const existing = rules.get(rule.effectivePeriodStart);
      const effective=r=>({...r,minimumHours:r.minimumHours??MIN_PAYMENT_HOURS,criticalPace:r.criticalPace??r.basePace});
      if (existing && JSON.stringify(effective(existing)) !== JSON.stringify(effective(rule))) throw new Error(`В копии другие условия оплаты с ${formatDate(rule.effectivePeriodStart)}. Сначала выберите нужные условия в настройках. Данные не изменены.`);
      rules.set(rule.effectivePeriodStart,existing??rule);
    }
  }
  return [...rules.values()];
}

function mergeImportCycleOpening(state, incoming, parsed) {
  const currentOpening = state.settings?.cycleOpening ?? null;
  const incomingOpening = incoming.settings?.cycleOpening != null ? parsed.settings.cycleOpening : null;
  if (currentOpening && incomingOpening && (
    currentOpening.cycleStart !== incomingOpening.cycleStart ||
    currentOpening.through !== incomingOpening.through ||
    Math.round(currentOpening.grossIncome*100) !== Math.round(incomingOpening.grossIncome*100)
  )) throw new Error('В копии другая накопленная сумма за 12 недель. Исправьте её вручную перед импортом. Записи не изменены.');
  return currentOpening ?? incomingOpening;
}

function mergeImportSettings(state, incoming, parsed) {
  const currentStart = state.settings?.premiumCycleStart ?? null;
  const incomingStart = parsed.settings.premiumCycleStart;
  if (currentStart && incomingStart && currentStart !== incomingStart) throw new Error('В копии другая дата начала 12-недельного цикла. Сначала укажите нужную дату во вкладке «Период» и повторите импорт. Записи не изменены.');
  const paymentRules = mergeImportPaymentRules(state, incoming, parsed);
  const cycleOpening = mergeImportCycleOpening(state, incoming, parsed);
  const settings = normalizeSettings({ ...state.settings, ...(incoming.settings ?? {}),
    paymentRules, premiumCycleStart: currentStart ?? incomingStart,
    cycleBonusEnabled: incoming.settings?.cycleBonusEnabled == null ? (state.settings?.cycleBonusEnabled ?? true) : parsed.settings.cycleBonusEnabled,
    cycleOpening });
  return settings;
}

function mergeImportEntries(state, incoming, parsed) {
  const byId = new Map(state.entries.map(e => [e.id, e]));
  const oldInput = incoming.schemaVersion !== SCHEMA_VERSION && !(Array.isArray(incoming) ? incoming : incoming.entries).some(e => e?.id != null);
  // The legacy fallback only considers slots already present before the import.
  // Build its index lazily: current backups and exact ID matches don't need it.
  let slotsByDate;
  for (const row of parsed.entries) {
    let id = row.id;
    if (oldInput && !byId.has(id)) {
      if (!slotsByDate) {
        slotsByDate = new Map();
        for (const entry of state.entries) {
          const slots = slotsByDate.get(entry.date);
          if (slots) slots.push(entry);
          else slotsByDate.set(entry.date, [entry]);
        }
      }
      const matches = slotsByDate.get(row.date) ?? [];
      if (matches.length > 1) throw new Error(`В старой копии один итог за ${formatDate(row.date)}, а в приложении несколько слотов. Используйте копию новой версии или исправьте нужную запись в истории.`);
      if (matches.length === 1) id = matches[0].id;
    }
    byId.set(id, { ...row, id });
  }
  const entries = [...byId.values()].sort(entryOrder);
  validateSequence(entries);
  return entries;
}

export function mergeImport(state, incoming) {
  // Resolve after merging so a partial accumulated import updates adjacent
  // unchanged intervals using all original readings, rather than duplicating time.
  const parsed = readState(incoming);
  const settings = mergeImportSettings(state, incoming, parsed);
  const entries = mergeImportEntries(state, incoming, parsed);
  return resolveOldReadings({ schemaVersion: SCHEMA_VERSION, entries, closures: { ...state.closures, ...parsed.closures }, settings, forecast:mergeForecast(state.forecast,incoming.forecast) });
}
function mdSafe(value) {
  return String(value ?? '').replace(/\r?\n/g, ' · ').replace(/\|/g, '\\|').replace(/[<>]/g, s => s === '<' ? '&lt;' : '&gt;');
}
function markdownReportRows(state,entries) {
    const slotCounts = new Map();
  const rows = entries.map(e => {
    const number = (slotCounts.get(e.date) ?? 0) + 1;
    slotCounts.set(e.date, number);
    const legacy = e.legacyReading;
    const origin = legacy ? `${legacy.edited ? 'Исправлено вручную' : legacy.interpretation === 'daily' ? 'Ввод за день' : `Накопительные показания${legacy.fromDate ? ` после ${legacy.fromDate}` : ' с начала периода'}`}; исходные показания на ${legacy.date}: ${legacy.hours} ч, ${legacy.orders} заказов` : 'Ввод за слот / день';
    return `| ${e.date} | ${hoursText(e.dailyHours)} | ${e.dailyOrders ?? '—'} | ${money(e.reward)} | ${money(e.tips)} | ${money(e.tax)} | ${money(e.parkCommission)} | ${money(e.separateBonus)} | ${money(e.displayedNet)} | ${mdSafe(origin)} | ${mdSafe(e.note)} | ${number} |`;
  });
  const byDate = calculateDays(state, entries.map(e => e.date));
  const days = Array.from(byDate, ([date, d]) => {
    return `| ${date} | ${hoursText(d.hours)} | ${d.orders ?? '—'} | ${money(d.paidReward)} | ${money(d.tips)} | ${money(d.tax)} | ${money(d.parkCommission)} | ${money(d.separateBonus)} | ${money(d.accruedIncome)} |`;
  });
  return {rows,days};
}
function markdownReportOverview(s,p,exportDate) {
  return [
    '# Steady Income Report', '', `Версия приложения: ${APP_VERSION}; формат данных: ${SCHEMA_VERSION}.`,
    'Проверь этот отчёт на ошибки: пересчитай суммы слотов и дней, темп, остаток и обе премии по указанным формулам. Найди пропуски и расхождения. Не придумывай отсутствующие выплаты, заказы или чаевые. Расчётные премии не являются фактическими выплатами. Итоги дней и строки слотов — одни и те же деньги, не складывай их повторно.', '',
    '## Период', `${p.start} — ${p.end}`, `Дата экспорта: ${exportDate}`, '',
    '## Итоги по введённым записям', `- Последняя запись: ${s.latest?.date ?? 'не записана'}`, `- Часы за период: ${hoursText(s.hours)}`, `- Заказы за период: ${s.orders ?? '—'}`,
    `- Дней с записями: ${s.dayCount}; всего записей: ${s.entries.length}.`,
    `- Часы внесены для ${s.hoursRecorded} из ${s.entries.length} записей; заказы — для ${s.ordersRecorded}.`,
    `- Текущий темп: ${paceText(s.pace)} заказа/ч`, `- Можно без заказов до ${goalText(s.terms.basePace)}: ${reserveText(s.reserve)}`,
    ...(s.pace != null && !s.matchedCounters ? ['- Темп и запас рассчитаны по введённым итогам; часть дневных часов или заказов не заполнена.'] : []),
    ...(s.hiddenMinutes ? ['- Для перенесённого спидометра учтён неизвестный остаток до 59 минут.'] : ['- Запас рассчитан по введённым дневным часам.']), '',
    '## Условия выплаты',
    `- Минимум для выплаты: ${s.terms.minimumHours ?? MIN_PAYMENT_HOURS} ч за двухнедельный период; темп от ${goalText(s.terms.basePace)} заказа/ч.`,
    `- Условия выплаты: ${{risk:'не выполнены',met:'выполнены по введённым данным',unknown:'недостаточно полных данных'}[s.paymentConditions.status]}.`,
    `- Не хватает часов: ${hoursText(s.paymentConditions.missingHours)}; заказов при введённых часах: ${s.paymentConditions.missingOrders ?? '—'}.`,
    ...(s.paymentConditions.status !== 'met' ? ['- Почасовая доплата не гарантирована: условия ещё не подтверждены. Финансовые суммы ниже остаются оценкой; фактические выплаты не меняются.'] : []), '',
    '## Финансы периода', `- Почасовая база: ${money(s.hourlyBase)}`, `- Чаевые: ${money(s.tips)}`, `- Удержания (налог и комиссия парка): ${money(s.deductions)}`,
    `- Начислено по формуле база + чаевые − удержания: ${money(s.accruedIncome)}`, `- Выплачено: ${money(s.paidReward)}`,
    `- Осталось выплатить: ${money(s.estimatedYandexOwed)}`, `- Отдельные бонусы: ${money(s.separateBonus)}`, `- Общий доход с отдельными бонусами: ${money(s.grossUserIncome)}`, '',
  ];
}
function markdownReportPremiums(state,s,cycle) {
  return [
    '## Расчётные премии',
    `- Премия за темп от ${goalText(s.terms.premiumPace)} заказа/ч: ${money(s.pacePremium)}. Формула: ${percentText(s.terms.paceBonusPercent)}% × почасовая база по ставкам дат записей, только при точном темпе ≥ ${goalText(s.terms.premiumPace)}.`,
    `- Подсчёт премии за 12 недель: ${cycle.enabled ? 'включён' : 'отключён'}; выключатель не удаляет фактические записи.`,
    `- Начало 12-недельного отсчёта: ${state.settings?.premiumCycleStart ?? 'не настроено'}.`,
    `- Цикл 12 недель: ${cycle.start ? `${cycle.start} — ${cycle.end}` : 'не настроен'}.`,
    cycle.enabled ? `- Почасовая база введённых слотов за 12 недель: ${money(cycle.hourlyBase)}. Общий доход цикла (включая стартовую накопленную сумму): ${money(cycle.totalIncome)}. Расчётная премия по ставкам периодов: ${money(cycle.premium)}. Выплата премии не подтверждена.` : '- Накопление и расчёт премии за 12 недель сейчас выключены.',
    `- Накопленный доход из ${cycle.opening?.source === 'chatgpt' ? 'отчёта ChatGPT' : 'ручного ввода'}: ${cycle.opening ? money(cycle.opening.grossIncome) : 'не задан'}. Включительно по: ${cycle.opening?.through ?? '—'}. Старых слотов, исключённых во избежание двойного счёта: ${cycle.excludedCount}.`,
    '- Премия за темп считается от почасовой базы. За 12 недель для введённых слотов берётся почасовая база без чаевых и отдельных бонусов по условиям дат записей. Отдельно учитывается ранее накопленная сумма, если она задана. Обе премии не прибавляются повторно к общему доходу и не подтверждают фактическую выплату.',
    `- Записей цикла без часов: ${cycle.missingHours}; сумма известна только по введённым часам.`, '',
    ...(cycle.boundaryNote ? [`- Внимание: ${cycle.boundaryNote}`, `- Проверьте интервалы записей: ${cycle.boundaryEntries.map(e => `${e.id} (дата записи ${e.date}, прежний интервал ${e.legacyReading.fromDate ?? 'с начала двухнедельного периода'} — ${e.legacyReading.date})`).map(mdSafe).join('; ')}.`, ''] : []),
    '### Вклад периодов в премию за 12 недель',
    '| Период и тарифная часть | Часы в цикле | Ставка | Общий доход | Процент | Премия |', '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...cycle.breakdown.map(b=>`| ${b.periodId} | ${hoursText(b.hours)} | ${money(b.hourlyRate)} | ${money(b.totalIncome)} | ${percentText(b.cycleBonusPercent)}% | ${money(b.premium)} |`),
    '- Почасовая база и премия округляются до копеек по тарифным группам, общий доход складывается в копейках. Ставка относится к датам записей; старые накопительные интервалы не распределяются по неизвестным дням.', '',
    '### Записи 12-недельного цикла',
    '| Дата | ID записи | Часы |', '| --- | --- | ---: |',
    ...cycle.entries.map(e => `| ${e.date} | ${mdSafe(e.id)} | ${hoursText(e.dailyHours)} |`), '',
  ];
}
function markdownReportEntries(s,rows,days) {
  return [
    '## Итоги по дням', 'Суммы записей за дату. Они уже включены в итог периода и не прибавляются повторно.',
    '| Дата | Часы | Заказы | Выплачено | Чаевые | Налог | Комиссия парка | Бонусы отдельно | Начислено |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |', ...days, '',
    '## Слоты и записи', 'Каждая строка — отдельный слот или прежняя дневная запись.',
    '| Дата | Часы за слот / перенесённый вклад | Заказы за слот / перенесённый вклад | Выплачено | Чаевые | Налог | Комиссия парка | Бонусы отдельно | Итог на экране | Источник часов | Примечание | Слот / запись |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | ---: |', ...rows,
    ...(s.entries.length ? [] : ['Записей за период пока нет.']), '',
    '## Идентификаторы для поиска ошибок',
    '| ID | Дата | Создано | Изменено |', '| --- | --- | --- | --- |',
    ...s.entries.map(e => `| ${mdSafe(e.id)} | ${e.date} | ${mdSafe(e.createdAt)} | ${mdSafe(e.updatedAt)} |`), '',
    ...(s.closure ? ['## Закрытие периода', `- Фактическая финальная доплата: ${money(s.closure.finalAdjustment)}`, `- Примечание: ${mdSafe(s.closure.note) || '—'}`, '- Финальная доплата сохранена отдельно и не прибавляется повторно к почасовой базе.', ''] : []),
  ];
}
function markdownReportRules(state,s) {
  return [
    '## Условия оплаты',
    `- Выбранный период: ${money(s.terms.hourlyRate)}/ч; темп оплаты ${goalText(s.terms.basePace)}; темп премии ${goalText(s.terms.premiumPace)}; премия за темп ${percentText(s.terms.paceBonusPercent)}%; за 12 недель ${percentText(s.terms.cycleBonusPercent)}%.`,
    '| Начиная с даты | Ставка | Темп оплаты | Темп премии | За темп | За 12 недель |', '| --- | ---: | ---: | ---: | ---: | ---: |',
    `| До первой настройки | ${money(RATE)} | ${goalText(THRESHOLD)} | ${goalText(PREMIUM_PACE)} | ${PREMIUM_PERCENT}% | ${PREMIUM_PERCENT}% |`,
    ...(state.settings?.paymentRules ?? []).map(r=>`| ${r.effectivePeriodStart} | ${money(r.hourlyRate)} | ${goalText(r.basePace)} | ${goalText(r.premiumPace)} | ${percentText(r.paceBonusPercent)}% | ${percentText(r.cycleBonusPercent)}% |`), '',
    '## Правила расчёта', '- Период — 14 дней с пятницы; календарный якорь — 18.09.2026.',
    `- Ставка: ${money(s.terms.hourlyRate)}/ч. Почасовая выплата зависит от минимума ${s.terms.minimumHours ?? MIN_PAYMENT_HOURS} часов и итогового темпа не ниже ${goalText(s.terms.basePace)} заказа/ч.`,
    '- Часы за период = сумма dailyHours всех записей периода; заказы = сумма dailyOrders.',
    '- Несколько слотов за одну дату складываются за день и период. Исправление заменяет только выбранную запись; удаление убирает только её вклад.',
    '- Почасовая база = сумма по ставкам, действовавшим в даты записей; при незавершённом периоде это оценка.',
    '- Начислено = почасовая база + чаевые − налог − комиссия парка; все денежные слагаемые округлены до копеек.',
    '- Осталось выплатить = начислено − сумма reward, где reward хранит фактически выплаченное. Отдельные бонусы учитываются отдельно в общем доходе.',
    '- Остаток после выплаты может быть отрицательным, если уже выплачено больше начисленного.',
    `- Запас = max(0, заказы / ${goalText(s.terms.basePace)} − часы). Минуты округляются вниз. Только для перенесённых накопительных показаний дополнительно вычитаются 59 минут.`,
    '- При нулевых часах или отсутствии всех введённых часов либо всех введённых заказов темп и запас не определяются.',
    '- Часы и заказы необязательны независимо друг от друга; пропуски обозначены прочерком и не превращаются в нули.',
    '- Итоги включают только введённые значения. Темп и запас считаются по суммам часов и заказов периода, даже если поля заполнены за разные дни. При пропусках это оценка по внесённым данным.',
    '- Прежние дневные записи учитываются автоматически. Ранее сохранённые вклады дней не преобразуются повторно. Старые возрастающие показания более 24 часов распознаются как накопительные и преобразуются в разницы; разница через пропущенные даты относится ко всему интервалу.',
    '- Финансовые суммы включают все записи периода, включая выходные и дни, добавленные задним числом.',
    '- Если часы ещё не записаны, почасовая база, общий доход и остаток не определяются.', ''
  ];
}
export function markdownReport(state, id, exportDate = today()) {
  const s = calculate(state, id);
  const cycle = calculatePremiumCycle(state, exportDate >= id && exportDate <= periodFor(id).end ? exportDate : periodFor(id).end);
  const {rows,days}=markdownReportRows(state,s.entries);
  const p = periodFor(id);
  return [
    ...markdownReportOverview(s,p,exportDate),
    ...markdownReportPremiums(state,s,cycle),
    ...markdownReportEntries(s,rows,days),
    ...markdownReportRules(state,s)
  ].join('\n') + forecastReport(state.forecast ?? emptyForecast());
}
