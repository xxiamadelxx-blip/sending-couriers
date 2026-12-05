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
  if (card?.conflict || card?.uncertainNumber || card?.status !== 'COMPLETED' || !start || !end || start.date !== date) return null;
  const deliveredMin = end.minute + (end.day - start.day) / 60000;
  if (deliveredMin < start.minute || deliveredMin - start.minute > 720 || (!number && total == null)) return null;
  const id = number ? 'live-order:' + number : `live-fact:${date}:${start.minute}:${deliveredMin}:${total}`;
  return {id, orderNumber:number, acceptedMin:start.minute, deliveredMin, visibleMin:null,
    source:'live_capture', confidence:'ORDER_DETAIL_OBSERVED', confirmed:true,
    capture:{slotId, startedAt:card.startedAt, completedAt:card.completedAt, totalKopecks:total,
      tipsKopecks:observedMoney(card.tipsKopecks), bonusKopecks:observedMoney(card.bonusKopecks)}};
}

const pair = order => `${order.acceptedMin}:${order.deliveredMin}`;

function compatibleTimes(earlier, observed) {
  return ['acceptedMin','deliveredMin'].every(field => earlier[field] == null || earlier[field] === observed[field]);
}

function indexOrder(order, date, ids, numbers, times, slotDate) {
  if (!ids.has(order.id)) ids.set(order.id,{order,date});
  if (order.orderNumber && !numbers.has(String(order.orderNumber))) numbers.set(String(order.orderNumber),{order,date});
  if (date === slotDate) {
    const key=pair(order);
    const group=times.get(key) ?? [];
    group.push(order);
    times.set(key,group);
  }
}

function enrichOrder(earlier, observed) {
  const sources={...earlier.fieldSources};
  for (const field of ['acceptedMin','deliveredMin']) {
    sources[field]={status:'CONFIRMED',source:'live_capture'};
  }
  return {...earlier,acceptedMin:observed.acceptedMin,deliveredMin:observed.deliveredMin,confirmed:true,fieldSources:sources};
}

export function importLiveCapture(state, session) {
  const slot = state.entries.find(entry => entry.id === session?.slotId && entry.date === session.date);
  if (!slot) throw new Error('Исходный слот удалён или его дата изменена.');
  if (!Array.isArray(session.cards) || session.cards.length > MAX_CARDS) throw new Error('Не удалось прочитать карточки захвата.');
  const dayRows = state.forecast.days[slot.date]?.orderEvidence ?? [];
  const ids=new Map(), numbers=new Map(), times=new Map(), updates=new Map();
  for (const [date,day] of Object.entries(state.forecast.days)) {
    for (const order of day.orderEvidence ?? []) indexOrder(order,date,ids,numbers,times,slot.date);
  }
  const rows = [], review = [];
  let duplicates = 0;
  // Process identified cards first so an anonymous reading cannot mask a distinct purchase.
  const cards = session.cards.slice().sort((a,b) => Number(Boolean(b?.orderNumber)) - Number(Boolean(a?.orderNumber)));
  for (const card of cards) {
    const order = observedOrder(card, slot.date, slot.id);
    if (!order) { review.push(card); continue; }
    const match = order.orderNumber ? numbers.get(order.orderNumber) ?? ids.get(order.id) : ids.get(order.id);
    if (match) {
      const earlier=updates.get(match.order.id) ?? match.order;
      if (match.date!==slot.date || !compatibleTimes(earlier,order)) review.push(card);
      else if (!earlier.confirmed || earlier.acceptedMin==null || earlier.deliveredMin==null) {
        const updated=enrichOrder(earlier,order);
        updates.set(earlier.id,updated);
        indexOrder(updated,slot.date,ids,numbers,times,slot.date);
      } else duplicates++;
      continue;
    }
    const ambiguous = (times.get(pair(order)) ?? []).some(row =>
      (!order.orderNumber || !row.orderNumber) &&
      (row.capture?.totalKopecks == null || order.capture.totalKopecks == null ||
       row.capture.totalKopecks === order.capture.totalKopecks));
    if (ambiguous) { review.push(card); continue; }
    rows.push(order);
    indexOrder(order,slot.date,ids,numbers,times,slot.date);
  }
  if (!rows.length && !updates.size) return {next:state, imported:0, enriched:0, duplicates, review};

  const count = dayRows.filter(row => row.capture?.slotId === slot.id).length + rows.length;
  const next = rows.length ? upsertEntry(state,{...slot,dailyOrders:Math.max(slot.dailyOrders ?? 0,count)},slot.id) : state;
  const forecast = syncSlots(next.forecast,next.entries);
  const day = forecast.days[slot.date];
  // Captured orders don't establish the total of an independently reported day
  // or the worker's exposure outside the timestamps shown on each card.
  const imported = importDays(forecast,[{...day,date:slot.date,slotId:undefined,
    source:day?.source || 'live_capture',ordersConfirmed:false,orderEvidence:[...rows,...updates.values()],
    evidenceComplete:false}], 'live_capture');
  return {next:{...next,forecast:imported},imported:rows.length,enriched:updates.size,duplicates,review};
}
