import {dateMillis, upsertEntry} from './core.mjs';
import {addDays, importDays, syncSlots} from './forecast.mjs';

const MAX_CARDS = 500;
const ORDER_NUMBER = /^\d{1,40}(?:-\d{4,40})?$/;
function clockValue(stamp) {
  const match = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/.exec(stamp ?? '');
  if (!match) return null;
  try { return {date: match[1], day: dateMillis(match[1]), minute: Number(match[2]) * 60 + Number(match[3])}; }
  catch { return null; }
}

export function prepareLiveCaptureCorrection(session, index, input) {
  const cards = session?.cards;
  if (!Array.isArray(cards) || !Number.isInteger(index) || index < -1 ||
      (index === -1 ? cards.length >= MAX_CARDS : index >= cards.length))
    throw new Error('Карточка недоступна для редактирования.');
  const card = index === -1 ? {} : cards[index] ?? {};
  if (card.status === 'CANCELLED') throw new Error('Отменённый заказ нельзя добавить как завершённый.');
  const knownStart = clockValue(card.startedAt);
  if (knownStart && knownStart.date !== session.date) throw new Error('Дата заказа не совпадает с датой слота.');
  const orderNumber = String(input.orderNumber ?? '').trim();
  if (!ORDER_NUMBER.test(orderNumber)) throw new Error('Укажите номер заказа.');
  if (input.confirmedCompleted !== true && (card.status !== 'COMPLETED' || card.conflict))
    throw new Error('Подтвердите, что заказ завершён.');
  const startedAt = session.date + 'T' + String(input.startTime ?? '');
  const completedAt = (input.endsNextDay === true ? addDays(session.date,1) : session.date)
    + 'T' + String(input.endTime ?? '');
  const start = clockValue(startedAt), end = clockValue(completedAt);
  if (!start || !end) throw new Error('Укажите время принятия и завершения.');
  const minutes = (end.day - start.day)/60000 + end.minute - start.minute;
  if (minutes < 0 || minutes > 720) throw new Error('Проверьте время завершения и отметку «на следующий день».');
  return {orderNumber,startedAt,completedAt};
}

const observedMoney = value => Number.isSafeInteger(value) && value >= 0 ? value : null;

function observedOrder(card, date, slotId) {
  const start = clockValue(card?.startedAt), end = clockValue(card?.completedAt);
  const number = ORDER_NUMBER.test(card?.orderNumber ?? '') ? card.orderNumber : null;
  const total = observedMoney(card?.totalKopecks);
  if (!number || card?.conflict || card?.uncertainNumber || card?.status !== 'COMPLETED' || !start || !end || start.date !== date) return null;
  const deliveredMin = end.minute + (end.day - start.day) / 60000;
  if (deliveredMin < start.minute || deliveredMin - start.minute > 720) return null;
  const id = 'live-order:' + number;
  return {id, orderNumber:number, acceptedMin:start.minute, deliveredMin, visibleMin:null,
    source:card.manual === true ? 'live_capture_manual' : 'live_capture',
    confidence:card.manual === true ? 'ORDER_DETAIL_MANUAL' : 'ORDER_DETAIL_OBSERVED', confirmed:true,
    capture:{slotId, startedAt:card.startedAt, completedAt:card.completedAt, totalKopecks:total,
      tipsKopecks:observedMoney(card.tipsKopecks), bonusKopecks:observedMoney(card.bonusKopecks)}};
}

const pair = order => `${order.acceptedMin}:${order.deliveredMin}`;

function compatibleTimes(earlier, observed) {
  return ['acceptedMin','deliveredMin'].every(field => earlier[field] == null || earlier[field] === observed[field]);
}

function indexOrder(order, date, ids, numbers) {
  if (!ids.has(order.id)) ids.set(order.id,{order,date});
  if (order.orderNumber && !numbers.has(String(order.orderNumber))) numbers.set(String(order.orderNumber),{order,date});
}

function enrichOrder(earlier, observed) {
  const sources={...earlier.fieldSources};
  for (const field of ['acceptedMin','deliveredMin']) {
    sources[field]={status:'CONFIRMED',source:observed.source};
  }
  return {...earlier,acceptedMin:observed.acceptedMin,deliveredMin:observed.deliveredMin,confirmed:true,fieldSources:sources};
}

export function importLiveCapture(state, session) {
  const slot = state.entries.find(entry => entry.id === session?.slotId && entry.date === session.date);
  if (!slot) throw new Error('Исходный слот удалён или его дата изменена.');
  if (!Array.isArray(session.cards) || session.cards.length > MAX_CARDS) throw new Error('Не удалось прочитать карточки захвата.');
  const dayRows = state.forecast.days[slot.date]?.orderEvidence ?? [];
  const ids=new Map(), numbers=new Map(), updates=new Map(), legacyAnonymousTimes=new Set();
  for (const [date,day] of Object.entries(state.forecast.days)) {
    for (const order of day.orderEvidence ?? []) {
      indexOrder(order,date,ids,numbers);
      if (date === slot.date && !order.orderNumber && order.acceptedMin != null && order.deliveredMin != null)
        legacyAnonymousTimes.add(pair(order));
    }
  }
  const rows = [], review = [];
  let duplicates = 0;
  for (const card of session.cards) {
    const order = observedOrder(card, slot.date, slot.id);
    if (!order) { review.push(card); continue; }
    const match = numbers.get(order.orderNumber) ?? ids.get(order.id);
    if (match) {
      const earlier=updates.get(match.order.id) ?? match.order;
      if (match.date!==slot.date || !compatibleTimes(earlier,order)) review.push(card);
      else if (!earlier.confirmed || earlier.acceptedMin==null || earlier.deliveredMin==null) {
        const updated=enrichOrder(earlier,order);
        updates.set(earlier.id,updated);
        indexOrder(updated,slot.date,ids,numbers);
      } else duplicates++;
      continue;
    }
    // A legacy anonymous row might already represent this exact interval.
    // Keep it for review; a payout never establishes identity.
    if (legacyAnonymousTimes.has(pair(order))) { review.push(card); continue; }
    rows.push(order);
    indexOrder(order,slot.date,ids,numbers);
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
