import {dateMillis, upsertEntry} from './core.mjs';
import {importDays, syncSlots} from './forecast.mjs';

const MAX_CARDS = 500;
function clockValue(stamp) {
  const match = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/.exec(stamp ?? '');
  if (!match) return null;
  try { return {date: match[1], day: dateMillis(match[1]), minute: Number(match[2]) * 60 + Number(match[3])}; }
  catch { return null; }
}

const observedMoney = value => Number.isSafeInteger(value) && value >= 0 ? value : null;

function observedOrder(card, date, slotId) {
  const start = clockValue(card?.startedAt), end = clockValue(card?.completedAt);
  const number = /^\d{1,40}(?:-\d{4,40})?$/.test(card?.orderNumber ?? '') ? card.orderNumber : null;
  const total = observedMoney(card?.totalKopecks);
  if (card?.conflict || card?.status !== 'COMPLETED' || !start || !end || start.date !== date) return null;
  const deliveredMin = end.minute + (end.day - start.day) / 60000;
  if (deliveredMin < start.minute || deliveredMin - start.minute > 720 || (!number && total == null)) return null;
  const id = number ? 'live-order:' + number : `live-fact:${date}:${start.minute}:${deliveredMin}:${total}`;
  return {id, orderNumber:number, acceptedMin:start.minute, deliveredMin, visibleMin:null,
    source:'live_capture', confidence:'ORDER_DETAIL_OBSERVED', confirmed:true,
    capture:{slotId, startedAt:card.startedAt, completedAt:card.completedAt, totalKopecks:total,
      tipsKopecks:observedMoney(card.tipsKopecks), bonusKopecks:observedMoney(card.bonusKopecks)}};
}

function sameMinutes(row, order) {
  return row.acceptedMin === order.acceptedMin && row.deliveredMin === order.deliveredMin;
}

export function importLiveCapture(state, session) {
  const slot = state.entries.find(entry => entry.id === session?.slotId && entry.date === session.date);
  if (!slot) throw new Error('Исходный слот удалён или его дата изменена.');
  if (!Array.isArray(session.cards) || session.cards.length > MAX_CARDS) throw new Error('Не удалось прочитать карточки захвата.');
  const existing = Object.values(state.forecast.days).flatMap(day => day.orderEvidence ?? []);
  const dayRows = state.forecast.days[slot.date]?.orderEvidence ?? [];
  const rows = [], review = [];
  let duplicates = 0;
  // Process identified cards first so an anonymous reading cannot mask a distinct purchase.
  const cards = session.cards.slice().sort((a,b) => Number(Boolean(b?.orderNumber)) - Number(Boolean(a?.orderNumber)));
  for (const card of cards) {
    const order = observedOrder(card, slot.date, slot.id);
    if (!order) { review.push(card); continue; }
    const sameIdentity = [...existing,...rows].find(row => row.id === order.id ||
      order.orderNumber && String(row.orderNumber) === order.orderNumber);
    if (sameIdentity) {
      if (sameIdentity.acceptedMin != null && sameIdentity.deliveredMin != null && !sameMinutes(sameIdentity,order)) review.push(card);
      else duplicates++;
      continue;
    }
    const ambiguous = [...dayRows,...rows].some(row => sameMinutes(row,order) &&
      (!order.orderNumber || !row.orderNumber) &&
      (row.capture?.totalKopecks == null || order.capture.totalKopecks == null ||
       row.capture.totalKopecks === order.capture.totalKopecks));
    if (ambiguous) { review.push(card); continue; }
    rows.push(order);
  }
  if (!rows.length) return {next:state, imported:0, duplicates, review};

  const count = dayRows.filter(row => row.capture?.slotId === slot.id).length + rows.length;
  const next = upsertEntry(state,{...slot,dailyOrders:Math.max(slot.dailyOrders ?? 0,count)},slot.id);
  const forecast = syncSlots(next.forecast,next.entries);
  const day = forecast.days[slot.date];
  // Captured orders don't establish the total of an independently reported day
  // or the worker's exposure outside the timestamps shown on each card.
  const imported = importDays(forecast,[{...day,date:slot.date,slotId:undefined,
    source:day?.source || 'live_capture',ordersConfirmed:false,orderEvidence:rows,
    evidenceComplete:false}], 'live_capture');
  return {next:{...next,forecast:imported},imported:rows.length,duplicates,review};
}
