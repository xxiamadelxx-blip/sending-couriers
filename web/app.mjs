import {
  today, periodFor, shiftPeriod, formatDate, periodLabel, emptyState, normalizeState,
  calculate, calculateDays, calculatePeriodPayout, newEntryId, hoursText, money, paceText, reserveText, plural, accruedIncome, calculateScenario, parseInteger,
  upsertEntry, mergeImport, parseCycleIncomeReport, parseMoney, parseHours, markdownReport, deductionChecks,
  TAX_PERCENT_MIN, TAX_PERCENT_MAX, PARK_COMMISSION_PERCENT,
  calculatePremiumCycle, updateSettings, setPaymentTerms, paymentTermsFor, paymentSettingsDraft, applyPaymentTermsFromDate,
  goalText, percentText, APP_VERSION, slotOrdersAtPace, parseRhythmDurationSeconds, formatRhythmDuration,
  calculateRhythmMetrics, calculateRhythmSlotPlan, calculateRhythmFinances
} from './core.mjs';
import { icon } from './icons.mjs';
import {periodDayMarkup} from './period-day-view.mjs';
import { feedback as emitFeedback } from './feedback.mjs';
import { mountForecast } from './forecast-ui.mjs';
import {prepareForecast,forecastKey} from './forecast-runtime.mjs';
import { syncSlots, ensureForecast, evaluateForecasts, currentProfile, assertForecastCapacity, importDays, videoImportReceipt, restoreVideoOrderEvidence } from './forecast.mjs';
import { weatherCache, weatherParts, weatherSymbol, weatherDescription, weatherLocation, resolvedWeatherLocation } from './weather.mjs';
import { intervalField, bindIntervals, intervalValue } from './interval-control.mjs';
import { withSlotWorkingTime } from './slot-work.mjs';
import { trackSlotTextSelection } from './slot-resume.mjs';
import {importLiveCapture, prepareLiveCaptureCorrection} from './live-capture.mjs';
import {createRhythmSimulationState} from './rhythm-simulation.mjs';

const $ = selector => document.querySelector(selector);
const app = $('#app');
const Native = window.CourierNative;
document.documentElement.classList.toggle('native-app', Boolean(Native));
let nativeFontScale=1;
try{const scale=Number(Native?.fontScale?.());if(Number.isFinite(scale)&&scale>0)nativeFontScale=scale;}catch{}
document.documentElement.dataset.textScale=nativeFontScale>=1.6?'large':nativeFontScale>=1.2?'medium':'standard';
if(typeof ResizeObserver==='function')new ResizeObserver(()=>{
  document.documentElement.style.setProperty('--navigation-space',`${Math.max(104,Math.ceil($('#bottomNav').getBoundingClientRect().height)+24)}px`);
}).observe($('#bottomNav'));
const feedback = kind => emitFeedback(kind, state?.settings, Native);
document.addEventListener('click', event => {
  const button = event.target.closest('button, summary');
  if (button && !button.disabled && button.type !== 'submit' && !button.matches('#themeToggle,#feedbackTest,#confirmImport,#deleteDay,#reopenPeriod')) feedback('tap');
}, true);
const SLOT_PACE = 2.1;
const PACE_SLOT_HOURS_KEY = 'shift-control:slot-target-hours';
const rhythmSimulation = createRhythmSimulationState();
let rhythmMode = 'fact';
let paceSlotHours = 4;
try {
  const savedHours = Number(localStorage.getItem(PACE_SLOT_HOURS_KEY));
  if (savedHours >= 0.5 && savedHours <= 24 && Number.isInteger(savedHours * 2)) paceSlotHours = savedHours;
} catch {}
let state, selectedPeriod = periodFor(today()).id, view = 'summary', editingId = null, pendingImport = null;
let toastTimer, forecastScreen, weatherAttempt = 0, requestedModel = null;
const icons = { back: icon['arrow-left'], plus: icon.plus, share: icon['file-export'], chevron: icon['chevron-right'], down: icon['chevron-down'] };
const navIcons = { ...icon, 'chart-line-up':'<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19h16M5 15l5-5 4 3 6-7"/><path d="M15 6h5v5"/></svg>' };
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const amount = (value, major = false) => `<span class="${major ? 'major-amount' : 'amount'}${value == null ? ' empty' : ''}">${esc(money(value))}</span>`;
const oldNightPlan=error=>/^Ночная работа пересекает следующий день с заданной суммой/.test(error?.message??'');
function snapshotIfPossible(f,now=new Date(),kind='MORNING') {
  try{return ensureForecast(f,now,kind);}catch(error){if(!oldNightPlan(error))throw error;return f;}
}
function notify(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 3000);
}
window.nativeError = notify;
function persist(next, quiet = false) {
  next = { ...next, forecast:evaluateForecasts(snapshotIfPossible(snapshotIfPossible(syncSlots(next.forecast,next.entries)),new Date(),'NOWCAST')) };
  assertForecastCapacity(next.forecast);
  const serialized = JSON.stringify(next);
  if (new TextEncoder().encode(serialized).length > 8_000_000) throw new Error('Локальная база больше 8 МБ. Сохраните резервную копию перед дальнейшим импортом. Данные не изменены.');
  if (Native) {
    if (!Native.writeState(serialized)) throw new Error('Не удалось сохранить данные на телефоне. Повторите попытку.');
  } else {
    localStorage.setItem('courier-finance-v1', serialized);
  }
  state = next;
  applyAppearance();
  if (!quiet) feedback('success');
  warmForecast();
  if (view === 'summary' && rhythmMode === 'constructor') refreshConstructorCard();
}
function warmForecast() {
  if(!state)return;let key;try{key=forecastKey(state.forecast);}catch(error){if(oldNightPlan(error))return;throw error;}if(key===requestedModel)return;requestedModel=key;
  prepareForecast(state.forecast).then(artifact=>{
    if(forecastKey(state.forecast)!==key){warmForecast();return;}
    if(!artifact)return;
    try{persist({...state,forecast:{...state.forecast,trainedModel:artifact}},true);if(view==='forecast')forecastScreen?.modelReady?.();}catch(error){notify(error.message);}
  }).catch(error=>{if(requestedModel===key)requestedModel=null;forecastScreen?.modelFailed?.();notify(error.message);});
}
function openForecast(initial = 'today') {
  if(!leaveForecast())return;
  const synced=syncSlots(state.forecast,state.entries);
  const updated=evaluateForecasts(snapshotIfPossible(synced));
  if (JSON.stringify(updated) !== JSON.stringify(state.forecast)) {
    try { persist({...state,forecast:updated},true); } catch(error) { notify(error.message); }
  }
  view='forecast';editingId=null;
  forecastScreen=mountForecast({root:app,getState:()=>state,commit:persist,heading,nav:()=>bottomNav('forecast'),leave:summary,notify,Native,initial});
  warmForecast();
}
window.receiveForecastImport = text => { if(view!=='forecast')openForecast(); forecastScreen.receiveImport(text); };
window.receiveVideoImport = raw => {
  try {
    const result = JSON.parse(typeof raw === 'string' ? raw : JSON.stringify(raw));
    const acknowledge=()=>{if(result.sourceSha256)Native?.acknowledgeVideoImport?.(result.sourceSha256);};
    if (!result.ok) { notify(result.error || 'Не удалось обработать видео.'); acknowledge(); }
    else if (result.duplicate) {
      acknowledge();
      recoverStoredVideoEvidence();
      const repaired=Number(result.timeRecovery?.newRows??0);
      notify(result.timeRecoveryError
        ?`Повторная сверка времени завершилась с ошибкой: ${result.timeRecoveryError}.`
        :`Повторный импорт: время дополнено у ${repaired} ${orderWord(repaired)}. Итог проверки показан в прогнозе.`);
    }
    else if (result.forecastFactsAccepted && (Array.isArray(result.forecastDays) ? result.forecastDays.length : result.forecastDay)) {
      const source=result.forecastSource||'video_import';
      const importedDays=Array.isArray(result.forecastDays)?result.forecastDays:[result.forecastDay];
      const forecast=importDays(state.forecast,importedDays,source,new Date().toISOString());
      persist({...state,forecast},true);
      // Verify the stored state, not just the in-memory forecast or the OCR report.
      const saved=Native?normalizeState(JSON.parse(Native.readState())).forecast:state.forecast;
      for(const imported of importedDays) {
        const receipt=videoImportReceipt(saved,imported.sourceHash,imported.slotId);
        if(!receipt||receipt.date!==imported.date||receipt.orders!==imported.orders
            ||receipt.rows<(imported.orderEvidence?.length??0))
          throw new Error('Запись видео в истории прогноза не подтверждена. Результат сохранён для повторной проверки.');
      }
      acknowledge();
      if (view === 'forecast') forecastScreen?.refresh?.();
      else openForecast('today');
      notify(`Видео сохранено в прогнозе: ${result.importedOrderCount} ${orderWord(result.importedOrderCount)}. Подтверждено чтением из хранилища.`);
    }
    else { notify(result.forecastFactMessage||`Разобрано кадров: ${result.frames}; извлечённые факты не прошли сверку и не записаны в прогноз.`); acknowledge(); }
  } catch(error) { notify(error?.message||'Импорт видео завершился без читаемого результата.'); }
};
function pendingLiveCapture() {
  const snapshot = JSON.parse(Native?.pendingLiveCapture?.() ?? 'null');
  if (snapshot?.error) throw new Error(snapshot.error);
  return snapshot;
}

function liveCaptureEditor(card, index, date) {
  const confirmNeeded = card?.status !== 'COMPLETED' || card.conflict;
  const knownEnd = card?.completedAt?.slice(0,10);
  return `<form class="live-capture-editor" data-card-index="${index}">
    <h3>${index === -1 ? 'Добавить завершённый заказ' : 'Дополнить карточку'}</h3>
    <label>Номер заказа<input name="orderNumber" required maxlength="81" autocomplete="off" value="${esc(card?.orderNumber ?? '')}"></label>
    <div class="live-capture-times">
      <label>Принятие<input name="startTime" type="time" required value="${esc(card?.startedAt?.slice(11,16) ?? '')}"></label>
      <label>Завершение<input name="endTime" type="time" required value="${esc(card?.completedAt?.slice(11,16) ?? '')}"></label>
    </div>
    <label class="live-capture-check"><input name="endsNextDay" type="checkbox"${knownEnd && knownEnd !== date ? ' checked' : ''}>Завершён на следующий день</label>
    ${confirmNeeded ? '<label class="live-capture-check"><input name="confirmedCompleted" type="checkbox" required>Подтверждаю, что заказ завершён</label>' : ''}
    <div class="actions"><button type="submit" class="button primary">Сохранить карточку</button>
    <button type="button" class="button outline" data-capture-cancel>Отмена</button></div>
  </form>`;
}

window.reviewLiveCapture = () => {
  try {
    let snapshot = pendingLiveCapture();
    if (!snapshot) { notify('Нет сохранённых карточек захвата.'); return; }
    if (snapshot.active) { notify('Остановите захват в плавающем виджете.'); return; }
    if ($('#liveCaptureReview')) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'liveCaptureReview';
    dialog.className = 'live-capture-review';
    dialog.setAttribute('aria-labelledby','liveCaptureTitle');
    const editable = typeof Native?.correctLiveCapture === 'function';
    function render(message = '') {
      let result, failure;
      try { result = importLiveCapture(state,snapshot); }
      catch (error) { failure = error.message; }
      const incomplete = new Set(result?.review ?? []);
      const cards = (snapshot.cards ?? []).map((card,index) => {
        const values = [['totalKopecks','Итого'],['tipsKopecks','Чаевые'],['bonusKopecks','Доплата']];
        const amount = values.filter(([key])=>card[key]!=null).map(([key,label])=>' · '+label+' '+money(card[key]/100)).join('');
        const review = incomplete.has(card);
        const canCorrect = editable && review && card.status !== 'CANCELLED'
          && (!card.startedAt || card.startedAt.slice(0,10) === snapshot.date);
        return '<li>'+esc(card.orderNumber || (card.uncertainNumber ? 'Номер не читается' : 'Номер не виден'))+' · '+esc(card.startedAt?.replace('T',' ') ?? (card.uncertainTimes ? 'Время не читается' : 'Начало не видно'))
          +' — '+esc(card.completedAt?.replace('T',' ') ?? 'Завершение не видно')+esc(amount)
          +(card.manual ? ' · Внесено вручную' : '')+(review ? ' <strong>Требует проверки</strong>' : '')
          +(canCorrect ? ` <button type="button" class="button outline live-capture-edit" data-capture-edit="${index}">Дополнить</button>` : '')+'</li>';
      }).join('');
      dialog.innerHTML = `<h2 id="liveCaptureTitle">Заказы из захвата</h2><p>Слот за ${esc(formatDate(snapshot.date))}</p>
        <p>${esc(snapshot.finished ? snapshot.status : 'Сеанс прерван. Показаны сохранённые карточки.')}</p>
        <p>${failure ? esc(failure) : `К импорту: ${result.imported} · Уточнено: ${result.enriched} · Повторы: ${result.duplicates} · Требуют проверки: ${result.review.length}`}</p>
        <ol>${cards}</ol><div data-capture-editor></div>
        <p id="liveCaptureError" role="alert">${esc(message)}</p>
        <div class="actions">${editable && !failure ? '<button type="button" class="button outline" data-capture-edit="-1">Добавить заказ вручную</button>' : ''}
        <button type="button" class="button outline" id="liveCaptureClose">Закрыть</button>
        <button type="button" class="button outline" id="liveCaptureDiscard">Удалить сеанс</button>
        <button type="button" class="button primary" id="liveCaptureApply"${result?.imported || result?.enriched ? '' : ' disabled'}>Импортировать</button></div>`;
    }
    const showError = error => { dialog.querySelector('#liveCaptureError').textContent = error.message; };
    dialog.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      const index = Number(button.dataset.captureEdit);
      if (editable && Number.isInteger(index)) {
        const editor = dialog.querySelector('[data-capture-editor]');
        editor.innerHTML = liveCaptureEditor(snapshot.cards[index],index,snapshot.date);
        (editor.querySelector('input:invalid') ?? editor.querySelector('input')).focus();
        return;
      }
      if (button.hasAttribute('data-capture-cancel')) dialog.querySelector('[data-capture-editor]').replaceChildren();
      if (button.id === 'liveCaptureClose') dialog.close();
      if (button.id === 'liveCaptureDiscard' && window.confirm('Удалить сохранённые карточки этого сеанса?')) {
        if (Native.clearLiveCapture(snapshot.id)) dialog.close();
        else showError(new Error('Не удалось удалить сеанс.'));
      }
      if (button.id === 'liveCaptureApply') try {
        const current = importLiveCapture(state,snapshot);
        if (!current.imported && !current.enriched) return;
        persist(current.next);
        const kept = current.review.length > 0;
        const cleared = !kept && Native.clearLiveCapture(snapshot.id);
        dialog.close();
        if (view === 'form' && editingId === snapshot.slotId) {
          $('#dailyOrders').value = String(state.entries.find(entry=>entry.id===snapshot.slotId)?.dailyOrders ?? '');
          $('#dailyOrders').dispatchEvent(new Event('input',{bubbles:true}));
        } else if (view === 'summary') summary();
        else if (view === 'period') periodDetails();
        else if (view === 'history') history();
        else if (view === 'forecast') forecastScreen?.refresh?.();
        notify(kept ? `Новых: ${current.imported}. Остальные карточки оставлены на проверку.`
          : cleared ? `Новых: ${current.imported}. Уточнено: ${current.enriched}.`
          : 'Заказы сохранены. Сеанс остался в списке, повторный импорт безопасен.');
      } catch (error) { showError(error); }
    });
    dialog.addEventListener('submit', event => {
      const form = event.target;
      if (!form.matches('[data-card-index]')) return;
      event.preventDefault();
      try {
        const fields = new FormData(form), index = Number(form.dataset.cardIndex);
        const correction = prepareLiveCaptureCorrection(snapshot,index,{
          orderNumber:fields.get('orderNumber'),startTime:fields.get('startTime'),endTime:fields.get('endTime'),
          endsNextDay:fields.has('endsNextDay'),confirmedCompleted:fields.has('confirmedCompleted')
        });
        if (!Native.correctLiveCapture(snapshot.id,index,correction.orderNumber,correction.startedAt,correction.completedAt))
          throw new Error('Не удалось сохранить карточку. Остальные данные не изменились.');
        const updated = pendingLiveCapture();
        if (updated?.id !== snapshot.id || updated.active) throw new Error('Не удалось перечитать сохранённый сеанс.');
        snapshot = updated;
        render('Карточка сохранена. Проверьте список перед импортом.');
        dialog.querySelector('#liveCaptureApply:not(:disabled)')?.focus();
      } catch (error) { showError(error); }
    });
    render();
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove(), {once:true});
    dialog.showModal();
  } catch (error) { notify(error.message); }
};

function startLiveCapture(slot) {
  try {
    if (pendingLiveCapture()) { window.reviewLiveCapture(); return; }
    if ($('#date').value !== slot.date) { notify('Сначала сохраните новую дату слота.'); return; }
    Native.startLiveCapture(slot.id,slot.date);
  } catch (error) { notify(error.message); }
}

window.receivePendingVideoResults = raw => {
  try {
    const reports=JSON.parse(typeof raw==='string'?raw:JSON.stringify(raw));
    if(!Array.isArray(reports))return;
    for(const report of reports) {
      const result=JSON.parse(report.response);
      result.sourceSha256=result.sourceSha256||report.sourceSha256;
      window.receiveVideoImport(result);
    }
  } catch(error) { notify(`Не удалось восстановить результат импорта видео: ${error.message}`); }
};
function mergeNativeForecastJournal(forecast,incoming) {
  function addMissing(existing,payload) {
    if(!Array.isArray(payload))return existing;
    const ids=new Set(existing.map(row=>row.id)), added=[];
    for(const row of payload)if(row&&typeof row.id==='string'&&!ids.has(row.id)) { ids.add(row.id); added.push(row); }
    return added.length?[...existing,...added]:existing;
  }
  const snapshots=addMissing(forecast.snapshots,incoming?.snapshots);
  const models=addMissing(forecast.models,incoming?.models);
  const evaluations=addMissing(forecast.evaluations,incoming?.evaluations);
  return snapshots===forecast.snapshots&&models===forecast.models&&evaluations===forecast.evaluations
    ?forecast:{...forecast,snapshots,models,evaluations};
}
window.receiveNativeForecasts = raw => {
  try {
    if(!state)return;
    const forecast=mergeNativeForecastJournal(state.forecast,JSON.parse(typeof raw==='string'?raw:JSON.stringify(raw)));
    if(forecast===state.forecast)return;
    persist({...state,forecast},true);
    if(view==='forecast')forecastScreen?.refresh?.();
    else if(view==='summary')summary();
  } catch(error) { notify(`Не удалось загрузить локальный прогноз: ${error.message}`); }
};
function refreshNativeForecasts() {
  try {
    const imports=Native?.pendingVideoResults?.();if(imports)window.receivePendingVideoResults(imports);
    const pending=Native?.pendingNativeForecasts?.();if(pending)window.receiveNativeForecasts(pending);
  }
  catch(error) {
    console.warn('Native forecast handoff failed:',error?.message??error);
    window.videoRecoveryStatus={status:'ERROR',error:error?.message??String(error)};
    if(view==='forecast')forecastScreen?.refresh?.();
  }
}
function recoverStoredVideoEvidence() {
  if(!Native?.readVideoOrderEvidence||!state?.forecast?.days)return;
  const missing=Object.values(state.forecast.days).flatMap(day=>(day.videoSlots??[])
    .filter(slot=>{const receipt=videoImportReceipt(state.forecast,slot.sourceHash,slot.slotId);
      return receipt&& (receipt.rows<slot.orderCount||receipt.paired<slot.orderCount);})
    .map(slot=>({date:day.date,hash:slot.sourceHash})));
  const hashes=[...new Set(missing.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,10).map(row=>row.hash))];
  let forecast=state.forecast;
  for(const hash of hashes) {
    const stored=JSON.parse(Native.readVideoOrderEvidence(hash));
    if(stored.ok!==true||!Array.isArray(stored.orders))throw new Error(`Не удалось прочитать заказы видео (${stored.error??'ошибка чтения'}).`);
    window.videoRecoveryStatus={...stored.recovery,hash};
    forecast=restoreVideoOrderEvidence(forecast,hash,stored.orders);
  }
  if(JSON.stringify(forecast.days)!==JSON.stringify(state.forecast.days)) {
    persist({...state,forecast},true);
    if(view==='forecast')forecastScreen?.refresh?.();
  } else if(hashes.length&&view==='forecast')forecastScreen?.refresh?.();
}
window.refreshNativeForecasts=refreshNativeForecasts;
window.receiveWeather = text => {
  try {
    const current=weatherLocation(state.forecast);if(!current.weatherCity)return;
    const raw=JSON.parse(text),p=resolvedWeatherLocation(raw,current);
    const cache=weatherCache(raw,p);
    persist({...state,forecast:{...state.forecast,weather:cache,location:p}},true);
    if(view==='summary'){const y=scrollY;summary();window.scrollTo(0,y);}
  } catch(error) { notify(error.message); }
};
window.weatherFailed = () => { if(view==='summary' && $('#weatherStatus')) $('#weatherStatus').textContent=weatherParts(state.forecast.weather,weatherLocation(state.forecast)).available?'Нет связи · кэш устарел':'Погода недоступна'; };
function weatherWidget() {
  const p=weatherLocation(state.forecast),w=weatherParts(state.forecast.weather,p);
  const status=w.available?w.stale?'Кэш погоды устарел':'Open-Meteo':'Погода недоступна';
  if(!w.available)return `<button class="header-weather" id="refreshWeather" type="button" aria-label="${p.weatherCity?'Погода недоступна. Проверить город':'Указать город для погоды'}" title="${esc(status)}"><span id="weatherStatus" class="weather-unavailable">${p.weatherCity?'Погода —':'Указать город'}</span></button>`;
  const spokenWeather=w.parts.map(v=>`${v.label}: ${weatherDescription(v.code)}, ${v.temp==null?'нет данных':Math.round(v.temp)+'°'}`).join('. ');
  return `<button class="header-weather" id="refreshWeather" type="button" aria-label="${esc(spokenWeather)}. ${esc(status)}. Обновить погоду" title="${esc(status)}"><span class="weather-caption">Погода</span><span class="weather-icons">${w.parts.map(v=>`<span class="weather-mini" data-weather-code="${v.code??''}" aria-label="${v.label}: ${weatherDescription(v.code)}, ${v.temp==null?'нет данных':Math.round(v.temp)+'°'}" title="${v.label} · ${weatherDescription(v.code)}"><span aria-hidden="true">${weatherSymbol(v.code)}</span><strong>${v.temp==null?'—':Math.round(v.temp)+'°'}</strong></span>`).join('')}</span><span id="weatherStatus" class="${w.available&&w.stale?'weather-cache':'sr-only'}">${w.available&&w.stale?'Кэш':esc(status)}</span></button>`;
}
function refreshWeather(force=false) {
  const p=weatherLocation(state.forecast);
  if(!Native?.fetchWeather||!p.weatherCity)return;
  const stale=weatherParts(state.forecast.weather,p).stale;
  if(force||stale&&Date.now()-weatherAttempt>1800000) {weatherAttempt=Date.now();Native.fetchWeather(p.weatherCity,p.timezone);}
}
function applyAppearance() {
  const preference = state?.settings?.theme ?? 'dark';
  const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
  const theme = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;
  document.documentElement.dataset.theme = theme;
  $('meta[name="theme-color"]').content = theme === 'dark' ? '#10151a' : '#eae7de';
  Native?.applyTheme?.(theme);
  const button = $('#themeToggle');
  if (button) {
    button.innerHTML = theme === 'dark' ? icon.sun : icon.moon;
    button.setAttribute('aria-label', theme === 'dark' ? 'Включить дневную тему' : 'Включить ночную тему');
    button.title = button.getAttribute('aria-label');
  }
  if ($('#themeSelect')) $('#themeSelect').value = preference;
  if ($('#paceGauge')) { const s = calculate(state,selectedPeriod); drawPaceGauge(s.pace,s.terms.basePace,s.paymentConditions.paceMet); }
}
const systemThemeQuery = window.matchMedia?.('(prefers-color-scheme: dark)');
systemThemeQuery?.addEventListener?.('change', () => { if (state?.settings?.theme === 'system') applyAppearance(); });
document.addEventListener('click', event => {
  if (!event.target.closest('#themeToggle')) return;
  try { const current = document.documentElement.dataset.theme; persist(updateSettings(state,{theme:current === 'dark' ? 'light' : 'dark'})); }
  catch (error) { notify(error.message); feedback('error'); }
});
document.addEventListener('click', event => { if (event.target.closest('#paymentSettingsAction')) settings(); });
function themeButton() {
  const preference = state.settings.theme;
  const dark = preference === 'system' ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true) : preference === 'dark';
  const label = dark ? 'Включить дневную тему' : 'Включить ночную тему';
  return `<button class="export-icon theme-toggle" id="themeToggle" type="button" aria-label="${label}" title="${label}">${dark ? icon.sun : icon.moon}</button>`;
}
function resetScroll() { window.scrollTo(0, 0); }
function leaveForecast() { return view!=='forecast'||forecastScreen?.flush()!==false; }
function heading(title) {
  return `<div class="page-heading"><button class="back" type="button" aria-label="Назад" title="Назад" id="goBack">${icons.back}</button><h1>${title}</h1>${themeButton()}</div>`;
}
function editorHeading(title) {
  return `<div class="page-heading slot-editor-heading"><button class="back" type="button" aria-label="Отмена" title="Отмена" id="goBack">${icons.back}<span>Отмена</span></button><h1>${title}</h1>${themeButton()}</div>`;
}
function bottomNav(active) {
  const host=$('#bottomNav');host.hidden=false;
  host.dataset.active=active;
  const links=[['summary','Главная','home','navSummary'],['period','Период','calendar','navPeriod'],['add','Добавить слот','plus','navAddSlot'],['forecast','Прогноз','chart-line-up','navForecast'],['settings','Настройки','settings','navSettings']];
  host.innerHTML=links.map(([key,label,image,id])=>key==='add'?`<button id="${id}" class="nav-add" type="button" aria-label="${label}" title="${label}">${icon.plus}</button>`:`<button id="${id}" class="nav-item ${active===key||(active==='history'&&key==='period')?'active':''}" type="button" aria-label="${label}" ${active===key||active==='history'&&key==='period'?'aria-current="page"':''}>${navIcons[image]}<span aria-hidden="true" data-short="${key==='settings'?'Настр.':label}">${label}</span></button>`).join('');
  $('#navSummary').onclick=summary;$('#navPeriod').onclick=periodDetails;$('#navAddSlot').onclick=()=>form();$('#navForecast').onclick=()=>openForecast();$('#navSettings').onclick=settings;
}
function cycleDate() {
  const p = periodFor(selectedPeriod);
  return today() >= p.start && today() <= p.end ? today() : p.end;
}
function drawPaceGauge(pace, target, met) {
  const canvas = $('#paceGauge');
  if (!canvas) return;
  const size = 146, scale = Math.min(devicePixelRatio || 1, 3);
  canvas.width = size * scale; canvas.height = size * scale;
  const ctx = canvas.getContext('2d'); ctx.scale(scale, scale);
  const palette = getComputedStyle(document.documentElement);
  ctx.lineWidth = 11; ctx.lineCap = 'round'; ctx.strokeStyle = palette.getPropertyValue('--gauge-track').trim();
  ctx.beginPath(); ctx.arc(73,73,65,0,Math.PI*2); ctx.stroke();
  if (pace > 0) {
    ctx.strokeStyle = palette.getPropertyValue(met ? '--gauge-good' : '--gauge-pending').trim();
    ctx.beginPath(); ctx.arc(73,73,65,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.min(pace/target,1)); ctx.stroke();
  }
}
function periods() {
  return [...new Set([selectedPeriod, periodFor(today()).id, ...state.entries.map(e => e.periodId), ...Object.keys(state.closures), ...state.settings.paymentRules.map(r => periodFor(r.effectivePeriodStart).id)])].sort().reverse();
}
function openExportDialog() {
  $('#exportPeriodLabel').textContent = `ОТЧЁТ · ${periodLabel(selectedPeriod)}`;
  $('#exportDialog').showModal();
}
function compactPeriodLabel(id) {
  const { start, end } = periodFor(id);
  const dayMonth = date => `${date.slice(8, 10)}.${date.slice(5, 7)}`;
  return `${dayMonth(start)}${start.slice(0, 4) !== end.slice(0, 4) ? '.' + start.slice(0, 4) : ''}–${dayMonth(end)}.${end.slice(0, 4)}`;
}
function navigation() {
  return `<div class="period-navigation"><button class="period-arrow" id="previousPeriod" aria-label="Предыдущий период" title="Предыдущий период" type="button">${icon['chevron-left']}</button><select id="periodPicker" class="period-select" aria-label="Расчётный период">${periods().map(id => `<option value="${id}" ${id === selectedPeriod ? 'selected' : ''}>${esc(compactPeriodLabel(id))}</option>`).join('')}</select><button class="period-arrow" id="nextPeriod" aria-label="Следующий период" title="Следующий период" type="button">${icons.chevron}</button></div>`;
}
function bindNavigation(rerender) {
  $('#periodPicker').addEventListener('change', e => { selectedPeriod = e.target.value; rerender(); });
  $('#previousPeriod').addEventListener('click', () => { selectedPeriod = shiftPeriod(selectedPeriod, -1).id; rerender(); });
  $('#nextPeriod').addEventListener('click', () => { selectedPeriod = shiftPeriod(selectedPeriod, 1).id; rerender(); });
}
function financeHint(s, payout, cycleEnabled) {
  if (s.hours == null) return s.latest ? 'Выплаты сохранены. Введите часы за день — появится расчёт дохода.' : 'Добавьте первый день — появятся ваши показатели.';
  const rates = s.rateBreakdown.map(part => hoursText(part.hours) + ' ч × ' + money(part.hourlyRate) + '/ч = ' + money(part.base)).join('; ');
  const remaining = payout?.amount ?? s.estimatedYandexOwed;
  const cyclePart=cycleEnabled===false?'премия за 12 недель отключена':`за 12 недель ${money(payout?.cyclePremium)}`;
  const premiums = payout?.premiumTotal > 0 ? ` Расчётные премии в сумме: ${money(payout.premiumTotal)} (за темп ${money(payout.pacePremium)}, ${cyclePart}).` : '';
  return 'Начислено: ' + rates + ' + чаевые ' + money(s.tips) + ' − удержания ' + money(s.deductions) + ' = ' + money(s.accruedIncome) + '. Выплачено ' + money(s.paidReward) + '; осталось выплатить ' + money(remaining) + '.' + premiums + ' Условия выплаты зависят от темпа от ' + goalText(s.terms.basePace) + ' заказа/ч.';
}
function cycleBonusLabel(cycle, terms) {
  if(cycle.enabled===false)return 'За 12 недель · отключена';
  const rates = [...new Set([...cycle.breakdown.map(row => row.cycleBonusPercent), ...(cycle.openingPercent == null ? [] : [cycle.openingPercent])])];
  return rates.length > 1 ? 'За 12 недель' : `За 12 недель · ${percentText(rates[0] ?? terms.cycleBonusPercent)}%`;
}
function orderWord(value) { return plural(value,['заказ','заказа','заказов']); }
function meterSize(value) {
  const length = String(value ?? '').replace(/\s/g, '').length;
  return length > 8 ? ' wide' : length > 4 ? ' compact' : '';
}
function paymentStatus(s) {
  const c = s.paymentConditions;
  let title, detail;
  if (c.status === 'met') { title = 'Условия выплаты выполнены'; detail = 'Минимум ' + c.minimumHours + ' ч и темп от ' + goalText(s.terms.basePace) + ' заказа/ч достигнуты.'; }
  else if (!s.entries.length) { title = 'Условия выплаты'; detail = 'От ' + c.minimumHours + ' ч и темп от ' + goalText(s.terms.basePace) + ' заказа/ч.'; }
  else {
    title = c.status === 'risk' ? 'Выплата под риском' : 'Условия требуют проверки';
    detail = c.hoursMet === false ? 'До ' + c.minimumHours + ' ч ещё ' + hoursText(c.missingHours) + ' ч.' : c.hoursMet ? 'Минимум ' + c.minimumHours + ' ч набран.' : 'Часы пока неизвестны.';
    detail += c.paceMet === false ? ' Темп ниже ' + goalText(s.terms.basePace) + ' заказа/ч.' : c.paceMet == null ? ' Темп пока неизвестен.' : c.complete ? ' Темп достигнут.' : ' Часть часов или заказов не внесена.';
  }
  return '<section class="payment-status ' + c.status + '" id="paymentStatus" role="status">' + icon['info-circle'] + '<div><strong>' + esc(title) + '</strong><p>' + esc(detail) + '</p>' + (c.status === 'risk' ? '<button class="payment-status-action" id="paymentSettingsAction" type="button">Настроить условия выплаты</button>' : '') + '</div></section>';
}
function summary() {
  if(!leaveForecast())return;
  app.className = 'overview'; view = 'summary'; editingId = null;
  const s = calculate(state, selectedPeriod), payout = calculatePeriodPayout(state, selectedPeriod), cycle = calculatePremiumCycle(state, cycleDate());
  rhythmSimulation.valuesFor(selectedPeriod,rhythmFacts(s));
  const gap = s.pace == null ? null : s.requiredOrders - s.orders;
  app.innerHTML=summaryMarkup(s,payout,cycle,gap,selectedPeriod);
  bottomNav('summary'); drawPaceGauge(s.pace, s.terms.basePace,s.paymentConditions.paceMet);
  bindHomeRhythm(s,gap);
  $('#homeEmptyAdd')?.addEventListener('click',()=>form());
  $('#choosePeriod').addEventListener('click', history);
  $('#export').addEventListener('click', openExportDialog); resetScroll();
  $('#refreshWeather')?.addEventListener('click',()=>{
    const place=weatherLocation(state.forecast);
    if(weatherParts(state.forecast.weather,place).available){refreshWeather(true);return;}
    const dialog=document.createElement('dialog');
    dialog.innerHTML=`<form id="weatherLocationForm"><h2>Погода</h2><div class="field"><label for="weatherCity">Город</label><input id="weatherCity" name="city" type="text" maxlength="120" autocomplete="address-level2" value="${esc(place.weatherCity)}" required></div><p>Укажите город, чтобы получать прогноз погоды.</p><button class="button primary" type="submit">Сохранить</button><button class="button quiet" type="button" id="cancelWeatherCity">Отмена</button></form>`;
    document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.querySelector('#cancelWeatherCity').addEventListener('click',()=>dialog.close());
    dialog.querySelector('form').addEventListener('submit',event=>{
      event.preventDefault();
      const city=dialog.querySelector('#weatherCity').value.trim();
      if(!city)return;
      const timezone=place.source==='unknown'?(Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Moscow'):place.timezone;
      try {persist({...state,forecast:{...state.forecast,location:{weatherCity:city,timezone,source:'manual'}}},true);weatherAttempt=0;dialog.close();summary();}
      catch(error){notify(error.message);}
    });
    dialog.showModal();
  });refreshWeather();
}

function bindHomeRhythm(s,gap) {
  $('#rhythmFact')?.addEventListener('click',()=>{if(rhythmMode!=='fact'){rhythmMode='fact';refreshConstructorCard();}});
  $('#rhythmConstructor')?.addEventListener('click',()=>{if(rhythmMode!=='constructor'){rhythmMode='constructor';refreshConstructorCard();}});
  bindPaceSlot();
  if (rhythmMode==='constructor') bindRhythmConstructor(s);
}
function refreshConstructorCard() {
  if (view!=='summary'||!state) return;
  const s=calculate(state,selectedPeriod), gap=s.pace==null?null:s.requiredOrders-s.orders;
  const host=$('#homeFocus');
  if (!host) return;
  host.outerHTML=homeRhythmMarkup(s,gap);
  if (rhythmMode==='fact') drawPaceGauge(s.pace,s.terms.basePace,s.paymentConditions.paceMet);
  bindHomeRhythm(s,gap);
}
function constructorScenario(s) {
  const scenario=rhythmScenario(s);
  if (!scenario.values.known) return scenario;
  scenario.slotPlan=calculateRhythmSlotPlan({
    hoursSeconds:scenario.values.hoursSeconds,orders:scenario.values.orders,slotHours:paceSlotHours,
    targetPace:s.terms.basePace,factualHoursSeconds:scenario.facts.hoursSeconds,factualOrders:scenario.facts.orders,
    hiddenMinutes:s.hiddenMinutes
  });
  return scenario;
}
function updateConstructorCard(s) {
  const scenario=constructorScenario(s), metricsHost=$('#constructorMetrics');
  if (metricsHost) metricsHost.outerHTML=constructorMetricsMarkup(s,scenario);
  const hoursInput=$('#simHours'), ordersInput=$('#simOrders');
  if (scenario.values.known) {
    const {deltas}=scenario;
    if (hoursInput && document.activeElement!==hoursInput) hoursInput.value=rhythmInputTime(deltas.hoursSeconds);
    if (ordersInput && document.activeElement!==ordersInput) ordersInput.value=String(deltas.orders);
    const hoursHelp=$('#simHoursHelp'), ordersHelp=$('#simOrdersHelp');
    if (hoursHelp) hoursHelp.textContent=`Факт ${formatRhythmDuration(scenario.facts.hoursSeconds)} + добавка ${formatRhythmDuration(deltas.hoursSeconds)} = ${formatRhythmDuration(scenario.values.hoursSeconds)}`;
    if (ordersHelp) ordersHelp.textContent=`Факт ${scenario.facts.orders} + добавка ${deltas.orders} = ${scenario.values.orders} ${orderWord(scenario.values.orders)}`;
    drawPaceGauge(scenario.metrics.pace,s.terms.basePace,scenario.metrics.targetState!=='below');
  }
  updateConstructorSlotPlan(s,scenario);
}
function updateConstructorSlotPlan(s,scenario=constructorScenario(s)) {
  const slider=$('#paceSlotHours');
  if (!slider) return;
  const hours=slider.valueAsNumber;
  const duration=formatRhythmDuration(Math.round(hours*3600));
  $('#paceSlotDuration').textContent=duration;
  slider.setAttribute('aria-valuetext',duration);
  const target=$('#paceSlotResult'), factual=$('#paceSlotFactResult'), idle=$('#paceSlotIdle');
  if (!scenario.values.known) {
    if (target) target.value='—';
    if (factual) factual.textContent='—';
    if (idle) idle.textContent='—';
    return;
  }
  const plan=calculateRhythmSlotPlan({
    hoursSeconds:scenario.values.hoursSeconds,orders:scenario.values.orders,slotHours:hours,
    targetPace:s.terms.basePace,factualHoursSeconds:scenario.facts.hoursSeconds,factualOrders:scenario.facts.orders,
    hiddenMinutes:s.hiddenMinutes
  });
  if (target) target.value=`${plan.targetOrdersNeeded} ${orderWord(plan.targetOrdersNeeded)}`;
  if (factual) factual.textContent=plan.factualPaceOrdersNeeded==null?'—':`${plan.factualPaceOrdersNeeded} ${orderWord(plan.factualPaceOrdersNeeded)}`;
  if (idle) idle.textContent=formatRhythmDuration(plan.noOrderMinutes*60);
  const finance=calculateRhythmFinances(state,selectedPeriod,{...scenario.deltas,slotHours:hours});
  $('#constructorFinances').innerHTML=constructorFinanceMarkup(finance);
  $('#constructorSlotFinances').innerHTML=constructorFinanceMarkup(finance,true);
}

function constructorFinanceMarkup(finance,withSlot=false) {
  const values=withSlot?finance.slot:finance.simulation;
  const prefix=withSlot?'simSlot':'sim';
  const row=(id,label,value,style='')=>`<div class="${style}"><dt>${label}</dt><dd id="${prefix}${id}">${value}</dd></div>`;
  const amountRow=(id,label,value,style='')=>row(id,label,esc(money(value)),style);
  const delta=(values.delta>0?'+':'')+esc(money(values.delta));
  const title=withSlot?'С учётом будущего слота':'Доход за период';
  const status=values.closed?'Период закрыт. Доплата зафиксирована.':
    values.incomplete?'Не все данные заполнены. Остаток неизвестен.':
    values.conditions==='met'?'Условия выплаты выполнены по сценарию.':
    values.conditions==='risk'?'Есть риск невыполнения условий выплаты.':'Условия выплаты пока не определены.';
  const caption=withSlot?`Добавки и слот на ${finance.slotOrders} ${orderWord(finance.slotOrders)}`:
    `Тариф на ${esc(formatDate(finance.date))}. Будущие чаевые, бонусы и удержания неизвестны.`;
  return `<h3>${title}</h3><p>${caption}</p><dl>
    ${withSlot?row('Pace','Темп периода',paceText(values.pace)+' заказа/ч'):amountRow('FactIncome','Факт',finance.fact.income)}
    ${amountRow('Income','По сценарию',values.income,'sim-total')}
    ${row(withSlot?'Delta':'IncomeDelta','Разница с фактом',delta,'sim-delta')}
    ${amountRow('Bonus','В том числе бонусы',values.separateBonus)}
    ${amountRow('PacePremium','Премия за темп',values.pacePremium)}
    ${amountRow('CyclePremium','Премия за 12 недель',values.cyclePremium)}
    ${values.closed
      ?amountRow('FinalAdjustment','Зафиксированная доплата',values.finalAdjustment,'sim-payout')
      :amountRow('Payout','К выплате ≈',values.payout,'sim-payout')}
    </dl><p>${status}</p>`;

}
function bindRhythmConstructor(s) {
  const hoursInput=$('#simHours'), ordersInput=$('#simOrders');
  if (!hoursInput || !ordersInput) return;
  const current=()=>rhythmSimulation.deltasFor(selectedPeriod,rhythmFacts(s));
  const commit=(hoursSeconds,orders)=>{
    const facts=rhythmFacts(s);
    if (!facts.known) return;
    rhythmSimulation.setDeltas(selectedPeriod,facts,{hoursSeconds:Math.min(35_999_999,Math.max(0,hoursSeconds)),orders:Math.min(1_000_000,Math.max(0,orders))});
    updateConstructorCard(s);
  };
  const clearError=(input,error)=>{input.removeAttribute('aria-invalid');if(error){error.hidden=true;error.textContent='';}};
  const setError=(input,error,message)=>{input.setAttribute('aria-invalid','true');if(error){error.hidden=false;error.textContent=message;}};
  const hoursError=$('#simHoursError'), ordersError=$('#simOrdersError');
  hoursInput.addEventListener('input',()=>{
    try {const seconds=parseRhythmDurationSeconds(hoursInput.value);const deltas=current();commit(seconds,deltas.orders);clearError(hoursInput,hoursError);}
    catch(error){setError(hoursInput,hoursError,error.message);}
  });
  hoursInput.addEventListener('change',()=>{
    if (hoursInput.getAttribute('aria-invalid')==='true') {const deltas=current();hoursInput.value=deltas.known?rhythmInputTime(deltas.hoursSeconds):'';clearError(hoursInput,hoursError);}
  });
  ordersInput.addEventListener('input',()=>{
    const raw=ordersInput.value.trim();
    if (!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)>1_000_000) {setError(ordersInput,ordersError,'Введите целое число заказов от 0 до 1 000 000.');return;}
    const deltas=current();commit(deltas.hoursSeconds,Number(raw));clearError(ordersInput,ordersError);
  });
  ordersInput.addEventListener('change',()=>{
    if (ordersInput.getAttribute('aria-invalid')==='true') {const deltas=current();ordersInput.value=deltas.known?String(deltas.orders):'';clearError(ordersInput,ordersError);}
  });
  $('#simHoursLess')?.addEventListener('click',()=>{const v=current();if(v.known)commit(Math.max(0,v.hoursSeconds-1800),v.orders);});
  $('#simHoursMore')?.addEventListener('click',()=>{const v=current();if(v.known)commit(Math.min(35_999_999,v.hoursSeconds+1800),v.orders);});
  $('#simOrdersLess')?.addEventListener('click',()=>{const v=current();if(v.known)commit(v.hoursSeconds,Math.max(0,v.orders-1));});
  $('#simOrdersMore')?.addEventListener('click',()=>{const v=current();if(v.known)commit(v.hoursSeconds,Math.min(1_000_000,v.orders+1));});
  $('#constructorReset')?.addEventListener('click',()=>{rhythmSimulation.reset(selectedPeriod);updateConstructorCard(s);});
  updateConstructorCard(s);
}
function bindPaceSlot() {
  const slider = $('#paceSlotHours');
  if (!slider) return;

  const less = $('#paceSlotLess'), more = $('#paceSlotMore');
  const durationLabel = $('#paceSlotDuration'), result = $('#paceSlotResult');
  const minimum = Number(slider.min), maximum = Number(slider.max), step = Number(slider.step);
  const update = () => {
    const hours = slider.valueAsNumber;
    if (hours !== paceSlotHours) {
      paceSlotHours = hours;
      try { localStorage.setItem(PACE_SLOT_HOURS_KEY, String(hours)); } catch {}
    }
    const duration = hoursText(paceSlotHours) + ' ч';
    const orders = slotOrdersAtPace(paceSlotHours, SLOT_PACE);
    durationLabel.textContent = duration;
    slider.setAttribute('aria-valuetext', duration);
    if (rhythmMode==='constructor') updateConstructorSlotPlan(calculate(state,selectedPeriod));
    else result.value = `${orders} ${orderWord(orders)}`;
    less.disabled = paceSlotHours === minimum;
    more.disabled = paceSlotHours === maximum;
  };
  slider.addEventListener('input', update);
  less.addEventListener('click', () => { slider.stepDown(); update(); });
  more.addEventListener('click', () => { slider.stepUp(); update(); });

  // A touch starts at the current value, even when the finger lands off the thumb.
  // Twelve CSS pixels of horizontal movement changes the value by one step.
  const track = slider.parentElement;
  let touchDrag = null;
  track.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    event.preventDefault();
    touchDrag = { id: event.pointerId, x: event.clientX, hours: paceSlotHours };
    track.setPointerCapture(event.pointerId);
  });
  track.addEventListener('pointermove', event => {
    if (event.pointerId !== touchDrag?.id) return;
    const steps = Math.trunc((event.clientX - touchDrag.x) / 12);
    const hours = Math.max(minimum, Math.min(maximum, touchDrag.hours + steps * step));
    if (hours === slider.valueAsNumber) return;
    slider.valueAsNumber = hours;
    update();
  });
  track.addEventListener('lostpointercapture', event => {
    if (event.pointerId === touchDrag?.id) touchDrag = null;
  });
  update();
}

function summaryMarkup(s,payout,cycle,gap,selectedPeriod) {
  const emptyDashboard=!s.entries.length&&!s.closure;
  return `<header class="overview-top"><div class="overview-toolbar">${weatherWidget()}<div class="header-tools"><button class="export-icon" id="export" type="button" aria-label="Экспорт для ChatGPT" title="Экспорт для ChatGPT">${icons.share}</button>${themeButton()}</div></div><h1>Рабочий ритм</h1><button class="period-button" id="choosePeriod" type="button" aria-label="Выбрать расчётный период: ${esc(periodLabel(selectedPeriod))}"><span class="period-calendar-icon" aria-hidden="true">${icon.calendar}</span>${esc(periodLabel(selectedPeriod))}${icons.down}</button>${s.closure?'<p class="summary-close-status">Период закрыт</p>':''}</header>
    <div id="homeDeck" class="home-stack">${emptyDashboard ? homeEmptyMarkup() : homeFilledMarkup(s,payout,cycle,gap)}</div>`;
}

function homeEmptyMarkup() {
  return `<section class="home-empty" aria-labelledby="homeEmptyTitle">
    <span class="home-empty-symbol" aria-hidden="true">${icon.package}</span>
    <p class="home-eyebrow">Новый период</p>
    <h2 id="homeEmptyTitle">Смена ещё не записана</h2>
    <p class="home-empty-copy">Добавьте слот, чтобы увидеть темп, доход и выплаты.</p>
    <button class="button primary" id="homeEmptyAdd" type="button">${icon.plus}Добавить первый слот</button>
  </section>`;
}

function rhythmFacts(s) {
  if (!s.entries.length && s.hours == null && s.orders == null) return {known:true,hoursSeconds:0,orders:0,empty:true};
  const known = s.hours != null && s.orders != null;
  return {known,hoursSeconds:known ? Math.round(s.hours * 3600) : null,orders:known ? s.orders : null,empty:false};
}
function rhythmScenario(s) {
  const facts = rhythmFacts(s);
  const values = rhythmSimulation.valuesFor(selectedPeriod,facts);
  const deltas = rhythmSimulation.deltasFor(selectedPeriod,facts);
  const metrics = values.known ? calculateRhythmMetrics({
    hoursSeconds:values.hoursSeconds,orders:values.orders,targetPace:s.terms.basePace,
    factualHoursSeconds:facts.hoursSeconds,factualOrders:facts.orders,hiddenMinutes:s.hiddenMinutes
  }) : null;
  return {facts,values,deltas,metrics};
}
function rhythmInputTime(seconds) {
  const hours=Math.floor(seconds/3600), minutes=Math.floor(seconds%3600/60), remainder=seconds%60;
  return `${hours}:${String(minutes).padStart(2,'0')}${remainder?':'+String(remainder).padStart(2,'0'):''}`;
}
function signedRhythmDuration(seconds) {
  if (seconds === 0) return 'без изменений';
  return `${seconds > 0 ? '+' : '−'}${formatRhythmDuration(Math.abs(seconds))}`;
}
function rhythmPercent(metrics) { return metrics?.targetPercent == null ? '—' : `${Math.round(metrics.targetPercent)}%`; }
function constructorMetricsMarkup(s,scenario=rhythmScenario(s)) {
  if (!scenario.values.known) return '<div class="constructor-metrics" id="constructorMetrics"><p class="constructor-incomplete" role="status">Фактические часы или заказы периода не заполнены. Симуляция начнётся, когда оба показателя будут известны.</p></div>';
  const {values,metrics}=scenario, difference=metrics.ordersDifference;
  const status=metrics.targetState==='above'?(difference>0?'Сверх нормы':'Цель выполнена'):metrics.targetState==='below'?'До нормы':metrics.targetState==='exact'?'Цель соблюдена':'Темп не оценён';
  const timeStatus=metrics.targetState==='unknown'?'Запас времени нельзя оценить без отработанных часов':metrics.targetState==='exact'?'Темп точно на целевом уровне':metrics.timeMarginMinutes>0?'Запас времени без заказов: '+reserveText(metrics.timeMarginMinutes):metrics.timeMarginMinutes<0?'Превышено допустимое время: '+reserveText(-metrics.timeMarginMinutes):metrics.targetState==='below'?'Превышение допустимого времени: менее 1 мин':'Запас времени без заказов: менее 1 мин';
  const paceDelta=metrics.paceDelta==null?'Нет фактического темпа для сравнения':`Изменение темпа к факту: ${metrics.paceDelta>0?'+':metrics.paceDelta<0?'−':''}${paceText(Math.abs(metrics.paceDelta))} заказа/ч`;
  return `<div class="constructor-metrics" id="constructorMetrics" aria-live="polite"><div class="pace-hero"><div><h2 id="paceTitle">Расчётный темп</h2><p id="constructorPace" class="hero-pace"><strong>${paceText(metrics.pace)}</strong> заказа/ч</p></div><div class="gauge"><canvas id="paceGauge" role="img" aria-label="${metrics.pace==null?'Пока нет данных о темпе':`Выполнение нормы: ${Math.round(metrics.targetPercent)}%`}"></canvas><div class="gauge-label" data-state="${metrics.targetState==='below'?'below':'other'}"><strong>${rhythmPercent(metrics)}</strong><span>Цель ${goalText(s.terms.basePace)}<br>заказа/ч</span></div></div></div><div class="meters" aria-label="Моделируемые часы и заказы"><div class="meter">${icon.clock}<div><p class="meter-value" id="constructorHours">${formatRhythmDuration(values.hoursSeconds)}</p><p class="meter-label">отработано · симуляция</p></div></div><div class="meter">${icon.package}<div><p class="meter-value"><span id="constructorOrders">${values.orders}</span><span class="orders-unit"> ${orderWord(values.orders)}</span></p><p class="meter-label">выполнено · симуляция</p></div></div></div><div class="pace-block"><div class="norm-row" data-state="${metrics.targetState}">${icon.target}<span>${status}</span><div><strong>${difference>0?'+':''}${Math.abs(difference)} ${orderWord(Math.abs(difference))}</strong></div></div><p class="reserve-line" id="constructorTimeMargin">${timeStatus}</p><p class="constructor-pace-change" id="constructorPaceChange">${paceDelta}</p><p class="constructor-additional-orders" id="constructorAdditionalOrders">${metrics.additionalOrdersNeeded?`Для цели периода нужно ещё ${metrics.additionalOrdersNeeded} ${orderWord(metrics.additionalOrdersNeeded)}`:'Дополнительные заказы для цели периода не нужны'}</p></div></div>`;
}
function homeRhythmMarkup(s,gap) {
  const fact=rhythmMode==='fact';
  return `<section class="home-focus" aria-label="Темп периода" id="homeFocus"><div class="rhythm-mode-switch" role="group" aria-label="Режим показателей"><button id="rhythmFact" type="button" aria-pressed="${fact}">Факт</button><button id="rhythmConstructor" type="button" aria-pressed="${!fact}">Конструктор</button></div>${fact?homeFactRhythmMarkup(s,gap):homeConstructorRhythmMarkup(s)}</section>`;
}
function homeFactRhythmMarkup(s,gap) {
  const difference=gap==null?null:Math.abs(gap);
  // Keep the factual card's existing metrics, visual hierarchy, and slider intact.
  return `<section class="rhythm" aria-labelledby="paceTitle"><div class="pace-hero"><div><h2 id="paceTitle" tabindex="-1">Темп периода</h2><p id="summaryPace" class="hero-pace" tabindex="-1"><strong class="${paceText(s.pace).length>7?'wide':paceText(s.pace).length>5?'compact':''}">${paceText(s.pace)}</strong> заказа/ч</p></div><div class="gauge"><canvas id="paceGauge" role="img" aria-label="${s.pace==null?'Пока нет данных о темпе':`Выполнение нормы: ${Math.round(s.pace/s.terms.basePace*100)}%`}"></canvas><div class="gauge-label" data-state="${s.paymentConditions.paceMet===false?'below':'other'}"><strong>${s.pace==null?'—':Math.round(s.pace/s.terms.basePace*100)+'%'}</strong><span>Цель ${goalText(s.terms.basePace)}<br>заказа/ч</span></div></div></div><div class="meters" aria-label="Сумма часов и заказов за период"><div class="meter">${icon.clock}<div><p class="meter-value${meterSize(hoursText(s.hours))}" id="summaryHours" tabindex="-1">${hoursText(s.hours)}<span class="unit"> ч</span></p><p class="meter-label">отработано</p></div></div><div class="meter">${icon.package}<div><p class="meter-value${meterSize(s.orders)}" tabindex="-1"><span id="summaryOrders">${s.orders??'—'}</span><span class="orders-unit"> ${s.orders==null?'заказов':orderWord(s.orders)}</span></p><p class="meter-label">выполнено</p></div></div></div><div class="pace-block"><div class="norm-row">${icon.target}<span>${gap<0?'Сверх нормы':'До нормы'}</span><div><strong>${gap<0?'+':''}${difference??'—'}${difference==null?'':' '+orderWord(difference)}</strong></div></div>${s.reserve!=null&&s.reserve>0?'<p class="reserve-line" id="summaryReserve">Запас времени без заказов: '+reserveText(s.reserve)+'</p>':''}${s.pace!=null&&!s.matchedCounters?'<p class="hint" id="paceNote">Неполные данные · темп по введённым итогам</p>':''}<div class="pace-slot"><div class="pace-slot-row"><label for="paceSlotHours">Длительность слота</label><div class="pace-slot-adjust"><button id="paceSlotLess" type="button" aria-label="Уменьшить на 30 минут">−</button><strong id="paceSlotDuration"></strong><button id="paceSlotMore" type="button" aria-label="Увеличить на 30 минут">+</button></div></div><div class="pace-slot-track"><input id="paceSlotHours" type="range" min="0.5" max="24" step="0.5" value="${paceSlotHours}" aria-describedby="paceSlotTarget"></div><div class="pace-slot-row"><span id="paceSlotTarget">Для темпа ${goalText(SLOT_PACE)}</span><output id="paceSlotResult" for="paceSlotHours"></output></div></div></div></section>`;
}
function homeConstructorRhythmMarkup(s) {
  const scenario=rhythmScenario(s), {facts,values,deltas}=scenario, disabled=!values.known;
  const hoursValue=values.known?rhythmInputTime(deltas.hoursSeconds):'';
  const ordersValue=values.known?String(deltas.orders):'';
  const actualFacts=facts.empty?'Записей в периоде нет · расчёт начинается с 0':`Факт периода: ${facts.known?formatRhythmDuration(facts.hoursSeconds)+' · '+facts.orders+' '+orderWord(facts.orders):'данные неполные'}`;
  const hoursFormula=facts.known?`Факт ${formatRhythmDuration(facts.hoursSeconds)} + добавка ${formatRhythmDuration(deltas.hoursSeconds)} = ${formatRhythmDuration(values.hoursSeconds)}`:'Недостаточно исходных фактов.';
  const ordersFormula=facts.known?`Факт ${facts.orders} + добавка ${deltas.orders} = ${values.orders} ${orderWord(values.orders)}`:'Недостаточно исходных фактов.';
  return `<section class="rhythm constructor-rhythm" aria-label="Конструктор рабочего ритма"><p class="simulation-banner" role="note">СИМУЛЯЦИЯ · не изменяет фактические данные</p>${constructorMetricsMarkup(s,scenario)}<div class="constructor-inputs"><div class="constructor-input-row"><div class="constructor-input-heading"><label for="simHours">Дополнительные часы</label><span>Шаг 30 минут</span></div><div class="constructor-input-control"><button id="simHoursLess" type="button" aria-label="Уменьшить добавочные часы на 30 минут" ${disabled?'disabled':''}>−</button><input id="simHours" type="text" inputmode="text" autocomplete="off" placeholder="ЧЧ:ММ" value="${esc(hoursValue)}" aria-describedby="simHoursHelp" ${disabled?'disabled':''}><button id="simHoursMore" type="button" aria-label="Увеличить добавочные часы на 30 минут" ${disabled?'disabled':''}>+</button></div><small id="simHoursHelp">${disabled?'Недостаточно исходных фактов.':hoursFormula}</small><small class="constructor-input-error" id="simHoursError" role="alert" hidden></small></div><div class="constructor-input-row"><div class="constructor-input-heading"><label for="simOrders">Дополнительные заказы</label><span>Шаг 1 заказ</span></div><div class="constructor-input-control"><button id="simOrdersLess" type="button" aria-label="Уменьшить добавочные заказы на 1" ${disabled?'disabled':''}>−</button><input id="simOrders" type="number" min="0" max="1000000" step="1" inputmode="numeric" value="${esc(ordersValue)}" aria-describedby="simOrdersHelp" ${disabled?'disabled':''}><button id="simOrdersMore" type="button" aria-label="Увеличить добавочные заказы на 1" ${disabled?'disabled':''}>+</button></div><small id="simOrdersHelp">${disabled?'Недостаточно исходных фактов.':ordersFormula}</small><small class="constructor-input-error" id="simOrdersError" role="alert" hidden></small></div></div><div class="constructor-reset-row"><span>${esc(actualFacts)}</span><button id="constructorReset" type="button" ${disabled?'disabled':''}>Сбросить добавки</button></div><div id="constructorFinances" class="sim-finance" aria-live="polite"></div><div class="pace-slot constructor-slot"><div class="pace-slot-row"><label for="paceSlotHours">Длительность будущего слота</label><div class="pace-slot-adjust"><button id="paceSlotLess" type="button" aria-label="Уменьшить на 30 минут">−</button><strong id="paceSlotDuration"></strong><button id="paceSlotMore" type="button" aria-label="Увеличить на 30 минут">+</button></div></div><div class="pace-slot-track"><input id="paceSlotHours" type="range" min="0.5" max="24" step="0.5" value="${paceSlotHours}" aria-describedby="paceSlotTarget"></div><div class="pace-slot-row"><span id="paceSlotTarget">После слота · цель ${goalText(s.terms.basePace)}</span><output id="paceSlotResult" for="paceSlotHours"></output></div><div class="constructor-slot-details"><div><span>Для сохранения фактического темпа</span><strong id="paceSlotFactResult">—</strong></div><div><span>Можно без заказов в слоте</span><strong id="paceSlotIdle">—</strong></div></div></div><div id="constructorSlotFinances" class="sim-finance" aria-live="polite"></div></section>`;
}
function homeFilledMarkup(s,payout,cycle,gap) {
  return `${homeRhythmMarkup(s,gap)}${paymentStatus(s)}
    <section class="income-hero" aria-labelledby="incomeTitle"><h2 id="incomeTitle">Общий доход</h2><div id="summaryGross">${amount(s.grossUserIncome,true)}</div><div class="income-parts"><div><span>За часы</span><strong>${esc(money(s.hourlyBase))}</strong></div><div><span>Чаевые</span><strong>${esc(money(s.tips))}</strong></div><div><span>Бонусы отдельно</span><strong>${esc(money(s.separateBonus))}</strong></div><div><span>Удержания</span><strong>${esc(money(s.deductions))}</strong></div></div><section class="payouts" aria-label="Выплаты"><div id="summaryPaid"><h2>Выплачено</h2>${amount(s.paidReward)}</div><div class="payout-owed"><div class="payout-owed-heading"><h2>Осталось выплатить</h2><div id="summaryOwed">${amount(payout.amount)}</div></div>${payout.premiumTotal>0&&payout.amount!=null?`<div class="payout-premium-breakdown" id="summaryOwedPremium"><div><span>В том числе расчётные премии</span><strong>${esc(money(payout.premiumTotal))}</strong></div><small>За темп: ${esc(money(payout.pacePremium))}</small><small>За 12 недель: ${esc(money(payout.cyclePremium))}</small></div>`:''}</div></section></section>
    <section class="home-premiums detail-card"><div class="premiums-card"><span class="card-heading" role="heading" aria-level="2" tabindex="-1">Расчётные премии</span><span class="premium-teasers"><span>${icon['chart-bar']}<span>За темп · ${percentText(s.terms.paceBonusPercent)}%<strong id="summaryPacePremium" tabindex="-1">${esc(money(s.pacePremium))}</strong>${s.pace!=null&&s.pace<s.terms.premiumPace?'<small class="premium-reason">Темп ниже цели '+goalText(s.terms.premiumPace)+' заказа/ч</small>':''}</span></span><span>${icon.gift}<span>${esc(cycleBonusLabel(cycle,s.terms))}<strong id="summaryCyclePremium" tabindex="-1">${cycle.enabled===false?'Отключена':esc(money(cycle.premium))}</strong></span></span></span></div>${cycle.boundaryNote?`<details class="calculation boundary-note"><summary>Есть старые интервалы</summary><p>${esc(cycle.boundaryNote)}</p></details>`:''}</section>
    <details class="calculation"><summary>Расчёт дохода</summary><p class="hint" id="financeHint">${esc(financeHint(s,payout,state.settings?.cycleBonusEnabled))}</p></details>`;
}

function periodDetails() {
  if(!leaveForecast())return;
  app.className = 'period-page'; view = 'period'; editingId = null;
  const s = calculate(state, selectedPeriod), cycle = calculatePremiumCycle(state, cycleDate());
  const opening = state.settings.cycleOpening;
  // The Period tab is for correcting day/slot facts, not duplicating Home KPIs.
  // The batch uses the same calculation as the single-day model.
  const byDate=calculateDays(state,s.entries.map(e=>e.date));
  const daily=periodDayMarkup(s.entries,date=>byDate.get(date),
    date=>formatDate(date,true),hoursText,money,esc);
  app.innerHTML = periodDetailsMarkup(s,cycle,opening,daily,state);
  bottomNav('period'); $('#goBack').addEventListener('click', summary); bindNavigation(periodDetails);
  const cycleHelp=$('#cycleHelpDialog');
  $('#cycleHelpButton').addEventListener('click',()=>cycleHelp.showModal());
  $('#closeCycleHelp').addEventListener('click',()=>cycleHelp.close());
  function previewCycle() {
    try {
      const start=$('#premiumCycleStart').value;
      const next = updateSettings(state, { premiumCycleStart: start, cycleBonusEnabled:$('#cycleBonusEnabled').checked });
      const nextCycle = calculatePremiumCycle(next, start || today());
      const range=nextCycle.start ? `${formatDate(nextCycle.start)} — ${formatDate(nextCycle.end)}` : 'Не настроено';
      const rebaseNote=opening && start!==opening.cycleStart ? ' Старый накопленный доход сброшен для нового цикла.' : '';
      $('#cyclePreview').textContent = nextCycle.enabled ? `${range}${rebaseNote}` : `Подсчёт отключён.${rebaseNote}`;
    } catch (error) { $('#cyclePreview').textContent = error.message; }
  }
  function clearPreviousCycleOpening(){
    const gross=$('#cycleOpeningGross'), through=$('#cycleOpeningThrough');
    if(gross.dataset.cycleDraft!=='true' || $('#premiumCycleStart').value===gross.dataset.cycleStart)return;
    gross.value='';through.value='';gross.dataset.source='';
    gross.dataset.cycleStart='';gross.dataset.cycleDraft='false';
  }
  $('#premiumCycleStart').addEventListener('input',()=>{clearPreviousCycleOpening();previewCycle();});
  $('#cycleBonusEnabled').addEventListener('change',previewCycle);
  previewCycle();
  function cycleOpeningInput(){
    const gross=$('#cycleOpeningGross').value.trim(),through=$('#cycleOpeningThrough').value;
    if (!gross && !through) return null;
    if (!gross || !through) throw new Error('Укажите и накопленную сумму, и дату её окончания.');
    return {cycleStart:$('#premiumCycleStart').value,through,grossIncome:gross,
      source:$('#cycleOpeningGross').dataset.source || (opening && $('#premiumCycleStart').value===opening.cycleStart && gross.replace(/\s/g,'').replace(',','.')===String(opening.grossIncome) && through===opening.through ? opening.source : 'manual')};
  }
  $('#cycleOpeningGross').addEventListener('input',e=>{ e.target.dataset.source='manual';if(e.target.dataset.cycleDraft!=='true'){e.target.dataset.cycleStart=$('#premiumCycleStart').value;e.target.dataset.cycleDraft='true';} });
  $('#cycleOpeningThrough').addEventListener('change',()=>{const field=$('#cycleOpeningGross');field.dataset.source='manual';if(field.dataset.cycleDraft!=='true'){field.dataset.cycleStart=$('#premiumCycleStart').value;field.dataset.cycleDraft='true';}});
  $('#importCycleReport').addEventListener('click',()=>{
    if(Native) Native.importData(); else $('#cycleReportFile').click();
  });
  $('#cycleReportFile').addEventListener('change',async e=>{
    const selected=e.target.files?.[0]; e.target.value='';
    if(selected) window.receiveImport(await selected.text());
  });
  $('#settingsForm').addEventListener('submit', event => {
    event.preventDefault();
    try {
      const saved=updateSettings(state,{premiumCycleStart:$('#premiumCycleStart').value,cycleBonusEnabled:$('#cycleBonusEnabled').checked,cycleOpening:cycleOpeningInput()});
      persist(saved);periodDetails();notify(saved.settings.cycleBonusEnabled?'Настройки премии за 12 недель сохранены':'Подсчёт премии за 12 недель выключен');
    }
    catch (error) { $('#settingsError').textContent = error.message; $('#settingsError').hidden = false; feedback('error'); }
  });
  $('#periodExport').addEventListener('click', openExportDialog);
  $('#periodHistory').addEventListener('click', history);
  app.querySelectorAll('.period-slot-edit').forEach(button=>button.addEventListener('click',()=>form(button.dataset.entry,'period')));
  resetScroll();
}
function periodDetailsMarkup(s,cycle,opening,daily,state) {
  return `${heading('Период')}${navigation()}
    <section class="period-days" aria-labelledby="periodDaysHeading">
      <div class="period-days-heading"><h2 id="periodDaysHeading">Ведомость дней</h2><span>14 дней</span></div>
      <div class="period-days-list">${daily}</div>
    </section>
    ${s.entries.length ? `<div class="period-notice">${paymentStatus(s)}</div>` : ''}
    <section class="detail-card cycle-settings period-cycle-compact" aria-label="Цикл премии">
      <div class="cycle-header"><div class="cycle-title"><h2>12 недель</h2><button type="button" class="inline-help" id="cycleHelpButton" aria-label="Как выплачивается премия за 12 недель" aria-haspopup="dialog" aria-controls="cycleHelpDialog">${icon['info-circle']}</button></div>${cycle.enabled===false ? '<span class="cycle-state-disabled">Подсчёт выключен</span>' : cycle.start ? `<span>День ${cycle.elapsedDays} из 84</span>` : ''}</div>
      ${cycle.start ? `<p class="cycle-bonus-dates">${esc(formatDate(cycle.start))} — ${esc(formatDate(cycle.end))}</p>` : ''}
      <div class="cycle-bonus-metrics" aria-label="Накопление премии">
        <div><span>Общий доход цикла</span><strong id="cycleTotalIncome" class="${cycle.enabled===false?'cycle-disabled-value':''}">${cycle.enabled===false?'—':esc(money(cycle.totalIncome))}</strong></div>
        <div><span class="cycle-premium-label">${esc(cycleBonusLabel(cycle,s.terms))}</span><strong id="cyclePremium" class="${cycle.enabled===false?'cycle-disabled-value':''}">${cycle.enabled===false?'—':esc(money(cycle.premium))}</strong></div>
      </div>
      <p class="cycle-bonus-note">${cycle.enabled===false ? 'Подсчёт и начисление этой премии выключены. Фактические записи сохранены; при включении данные пересчитаются от выбранной даты.' : !cycle.start ? 'Укажите дату начала цикла.' : cycle.status === 'not-started' ? 'Цикл ещё не начался.' : cycle.totalIncome == null ? 'Пока нет дохода по известным часам.' : 'Расчётная премия, выплата не подтверждена.'}${cycle.missingHours ? ` Записей без часов: ${cycle.missingHours}.` : ''}${cycle.boundaryNote ? ' Есть старые интервалы: расчёт приблизительный.' : ''}</p>
      ${cycle.start && cycle.enabled!==false ? `<progress max="84" value="${cycle.elapsedDays}" aria-label="Прошло дней в 12-недельном цикле"></progress>` : ''}
      <details id="cycleConfig" class="cycle-config"><summary id="configureCycle">Настроить премию и дату начала${icons.down}</summary>
        <form id="settingsForm" novalidate>
          <label class="switch-row cycle-bonus-switch" for="cycleBonusEnabled"><span>Подсчитывать премию за 12 недель</span><input type="checkbox" role="switch" id="cycleBonusEnabled" ${state.settings.cycleBonusEnabled!==false?'checked':''}></label>
          <p class="hint cycle-switch-hint">Выключите подсчёт, если условия премии пока не выполняются. Фактические записи и другие выплаты не меняются.</p>
          <div class="field cycle-start"><label for="premiumCycleStart">Дата начала нового отсчёта</label><input type="date" id="premiumCycleStart" name="premiumCycleStart" min="1900-01-01" max="2200-10-09" value="${esc(state.settings.premiumCycleStart ?? '')}"></div>
          <p class="hint cycle-start-hint">С этой даты начнётся новый цикл на 84 дня. Данные до неё останутся в истории, но не попадут в новый цикл.</p>
          <p class="hint settings-preview" id="cyclePreview" aria-live="polite"></p>
          <div class="cycle-opening-fields">
            <label for="cycleOpeningGross">Общий доход, накопленный до даты (₽)</label>
            <input type="text" id="cycleOpeningGross" inputmode="decimal" placeholder="Например, 100000,50" data-cycle-start="${esc(opening?.cycleStart ?? '')}" data-cycle-draft="${opening?'true':'false'}" value="${esc(opening?.grossIncome ?? '')}">
            <label for="cycleOpeningThrough">По какую дату включительно</label>
            <input type="date" id="cycleOpeningThrough" value="${esc(opening?.through ?? '')}">
            <p class="hint">Сумма за период с начала 12 недель по указанную дату. Старые записи до этой даты не прибавятся повторно. Для новых дней подсчёт продолжится автоматически.</p>
            <button class="button quiet cycle-import-button" id="importCycleReport" type="button">Загрузить отчёт ChatGPT (JSON)</button>
            <input id="cycleReportFile" type="file" accept=".json,application/json" hidden>
            <p class="hint">Отчёт ChatGPT: JSON с type «courier-12week-income-v1», cycleStart, through и grossIncome.</p>
          </div>
          <div class="error" id="settingsError" role="alert" hidden></div>
          <button class="button primary" id="saveSettings" type="submit">Сохранить настройки премии</button>
        </form>
      </details>
    </section>
    <dialog id="cycleHelpDialog" aria-labelledby="cycleHelpTitle" aria-describedby="cycleHelpDescription">
      <h2 id="cycleHelpTitle">Как выплачивается премия за 12 недель</h2>
      <p id="cycleHelpDescription">Премия добавляется к расчётной сумме выплаты в том двухнедельном периоде, в который попадает конец 84-дневного цикла. В сумме «Осталось выплатить» она появится после окончания этого периода.</p>
      <p>Премия за темп добавляется после окончания двухнедельного периода, если введены часы и заказы по всем его записям и достигнут настроенный порог премии. В общей сумме ниже показано, сколько приходится на каждую премию.</p>
      <p>Подсчёт премии за 12 недель можно выключить, если условия сейчас не выполняются. Фактические записи сохраняются. Новая дата начинает отдельный 84-дневный отсчёт; старый стартовый баланс к нему не переносится.</p>
      <p>Это расчёт ожидаемой выплаты, не отметка о получении денег. В уже закрытом периоде премии повторно не добавляются: там учитывается зафиксированная финальная доплата.</p>
      <button class="button primary" id="closeCycleHelp" type="button">Понятно</button>
    </dialog>
    <div class="actions period-actions">
      <button class="button quiet" id="periodHistory" type="button">Записи периода${icons.chevron}</button>
      <button class="button quiet export-action" id="periodExport" type="button">${icons.share}Экспорт для ChatGPT</button>
    </div>`;
}

function settings() {
  if(!leaveForecast())return;
  app.className = 'settings-page'; view = 'settings'; editingId = null;
  const initial = paymentSettingsDraft(state, selectedPeriod);
  const chosenDate = initial.effectivePeriodStart;
  const ruleHistory = () => `<details class="payment-history"><summary>История условий</summary>${state.settings.paymentRules.length ? [...state.settings.paymentRules].reverse().map(rule => `<div class="payment-rule"><strong>С ${esc(formatDate(rule.effectivePeriodStart))}</strong><span>${esc(money(rule.hourlyRate))}/ч · темп ${goalText(rule.basePace)}</span><span>Темп ${goalText(rule.premiumPace)}: ${percentText(rule.paceBonusPercent)}% · 12 недель: ${percentText(rule.cycleBonusPercent)}%</span></div>`).join('') : '<p class="settings-history-empty">Пока нет сохранённых условий.</p>'}</details>`;
  app.innerHTML = `${heading('Настройки')}
    <section class="detail-card payment-settings" aria-labelledby="settingsTariffTitle">
      <h2 id="settingsTariffTitle">Тариф</h2>
      <form id="paymentForm" novalidate>
        <div class="settings-control-row settings-date-row">
          <div class="settings-control-stack"><label for="paymentPeriod">Действует с даты</label><span id="paymentDateVisible">${esc(formatDate(chosenDate, true))}</span></div>
          <span class="settings-row-chevron" aria-hidden="true">${settingsDoubleChevron()}</span>
          <input id="paymentPeriod" type="date" lang="ru" value="${esc(chosenDate)}" required aria-label="Действует с даты" aria-describedby="settingsTariffHint">
        </div>
        <p class="hint settings-tariff-hint sr-only" id="settingsTariffHint">Выберите день, с которого действует тариф. Уже введённые часы пересчитаются с этой даты; каждый период покажет свой итог. Более поздние тарифы будут заменены.</p>
        ${settingsValueControl('hourlyRate','Ставка за час',initial.hourlyRate,'₽/час')}
        ${settingsValueControl('basePace','Цель темпа для выплаты',initial.basePace,'заказа/ч')}
        <details class="payment-more"><summary>Остальные условия</summary><div class="form-grid">
          ${field('premiumPace','Темп для премии',initial.premiumPace,{unit:'заказа/ч',full:true})}
          ${field('minimumHours','Минимум часов за период',initial.minimumHours ?? 80,{unit:'ч',full:true})}
          ${field('criticalPace','Критический темп',initial.criticalPace ?? initial.basePace,{unit:'заказа/ч',full:true})}
          ${field('paceBonusPercent','Премия за темп',initial.paceBonusPercent,{unit:'%'})}
          ${field('cycleBonusPercent','Премия за 12 недель',initial.cycleBonusPercent,{unit:'%'})}
        </div></details>
        <p class="payment-effective-date sr-only" id="paymentEffectiveDate" aria-live="polite">Выбрана дата: ${esc(formatDate(chosenDate))}</p>
        <div class="error" id="paymentError" role="alert" hidden></div>
        <button class="button primary" id="savePaymentTerms" type="submit">Сохранить условия</button>
      </form>
      <div id="paymentHistory">${ruleHistory()}</div>
    </section>
    <section class="detail-card appearance-card" aria-labelledby="settingsThemeTitle">
      <h2 id="settingsThemeTitle">Тема интерфейса</h2>
      <div class="settings-theme-row"><label for="themeSelect" class="sr-only">Оформление</label><select id="themeSelect" class="period-select"><option value="light" ${state.settings.theme === 'light' ? 'selected' : ''}>Дневная</option><option value="dark" ${state.settings.theme === 'dark' ? 'selected' : ''}>Ночная</option><option value="system" ${state.settings.theme === 'system' ? 'selected' : ''}>Системная</option></select>${settingsDoubleChevron()}</div>
    </section>
    <section class="detail-card settings-feedback" aria-labelledby="settingsFeedbackTitle">
      <h2 id="settingsFeedbackTitle">Отклик</h2>
      <label class="switch-row" for="soundEnabled"><span class="switch-left"><span class="settings-switch-icon" aria-hidden="true">${settingsSoundIcon()}</span><span>Звуки</span></span><input type="checkbox" role="switch" id="soundEnabled" ${state.settings.soundEnabled ? 'checked' : ''}></label>
      <label class="switch-row" for="hapticsEnabled"><span class="switch-left"><span class="settings-switch-icon" aria-hidden="true">${settingsVibrationIcon()}</span><span>Виброотклик</span></span><input type="checkbox" role="switch" id="hapticsEnabled" ${state.settings.hapticsEnabled ? 'checked' : ''}></label>
      <button class="button quiet" id="feedbackTest" type="button">Проверить отклик</button>
    </section>
    <div class="error" id="preferencesError" role="alert" hidden></div>
    <button type="button" class="version-label" id="showChangelog" aria-label="Версия ${APP_VERSION}. Открыть историю изменений" title="Открыть историю изменений">Версия ${APP_VERSION}</button>
    <dialog id="changelogDialog" class="changelog-dialog"><h2>Версия ${APP_VERSION}</h2><p>Прогноз рассчитывается по истории смен, а полный слот отделён от активного рабочего времени.</p><p>Импорт отчёта и видео сохраняет подтверждённые факты. Расчётные премии показаны отдельно от фактических выплат.</p><form method="dialog"><button class="button quiet" type="submit">Закрыть</button></form></dialog>`;
  const paymentFields=['hourlyRate','basePace','premiumPace','minimumHours','criticalPace','paceBonusPercent','cycleBonusPercent'];
  bottomNav('settings'); $('#goBack').addEventListener('click', summary);
  // Keep the editable hourly amount and its ₽ suffix visually together,
  // including after loading another date's historical tariff.
  const rateInput = $('#hourlyRate');
  const sizeRateInput = () => {
    rateInput.style.width = `calc(${Math.max(3, Math.min(8, rateInput.value.length + 1))}ch + 24px)`;
  };
  rateInput.addEventListener('input', sizeRateInput);
  sizeRateInput();
  $('#themeSelect').addEventListener('change', event => {
    try { persist(updateSettings(state, { theme:event.target.value })); $('#preferencesError').hidden = true; }
    catch (error) { event.target.value = state.settings.theme; $('#preferencesError').textContent = error.message; $('#preferencesError').hidden = false; feedback('error'); }
  });
  $('#paymentPeriod').addEventListener('change', event => {
    // Changing the effective date must not erase a tariff the user just typed.
    $('#paymentEffectiveDate').textContent = `Выбрана дата: ${formatDate(event.target.value)}`;
    $('#paymentDateVisible').textContent = formatDate(event.target.value, true);
    $('#paymentError').hidden = true;
  });
  $('#paymentForm').addEventListener('submit', event => {
    event.preventDefault();
    try {
      const rule = { effectivePeriodStart:$('#paymentPeriod').value };
      for (const key of ['hourlyRate','basePace','premiumPace','paceBonusPercent','cycleBonusPercent','minimumHours','criticalPace']) rule[key] = $('#' + key).value;
      const base=paymentTermsFor(state,rule.effectivePeriodStart);
      paymentFields.forEach(key=>{
        try { setPaymentTerms(state,{...base,effectivePeriodStart:rule.effectivePeriodStart,[key]:rule[key]}); }
        catch(error) { if(key!=='hourlyRate')$('.payment-more').open=true;$('#'+key).focus();throw error; }
      });
      persist(applyPaymentTermsFromDate(state,rule));
      $('#paymentError').hidden = true; $('#paymentHistory').innerHTML = ruleHistory();
      notify(`Условия сохранены с ${formatDate(rule.effectivePeriodStart)}`);
    } catch (error) { $('#paymentError').textContent = error.message; $('#paymentError').hidden = false; feedback('error'); }
  });
  for (const key of ['soundEnabled', 'hapticsEnabled']) {
    $('#' + key).addEventListener('change', event => {
      try { persist(updateSettings(state, { [key]: event.target.checked })); $('#preferencesError').hidden = true; }
      catch (error) { event.target.checked = state.settings[key]; $('#preferencesError').textContent = error.message; $('#preferencesError').hidden = false; feedback('error'); }
    });
  }
  $('#feedbackTest').addEventListener('click', () => feedback('success'));
  $('#showChangelog').addEventListener('click', () => $('#changelogDialog').showModal()); resetScroll();
}
function field(key, label, value = '', { unit = '₽', full = false, integer = false, labelClass = '', note = '', signed = false, validation = false } = {}) {
  return `<div class="field${full ? ' full' : ''}"><label for="${key}" class="${labelClass}">${label}</label><div class="field-box"><input id="${key}" name="${key}" type="text" aria-label="${esc(label)}" inputmode="${key === 'dailyHours' ? 'text' : integer ? 'numeric' : 'decimal'}" autocomplete="off" maxlength="${integer ? 7 : 14}" class="with-unit${key === 'dailyOrders' ? ' orders-input' : ''}" value="${esc(value)}" aria-describedby="${key}-note${validation ? ` ${key}-error` : ''}" ${validation ? 'aria-invalid="false"' : ''} ${signed ? '' : ''}><span class="field-unit${key === 'dailyOrders' ? ' orders' : ''}" aria-hidden="true">${unit}</span></div>${note ? `<span class="field-note" id="${key}-note">${note}</span>` : `<span id="${key}-note" hidden></span>`}${validation ? `<span class="field-error" id="${key}-error" role="status" hidden></span>` : ''}</div>`;
}
function settingsValueControl(id,label,value,unit) {
  return `<div class="settings-control-row settings-value-row"><div class="settings-control-stack"><label for="${id}">${esc(label)}</label><div class="settings-control-value"><input id="${id}" name="${id}" type="text" aria-label="${esc(label)}" inputmode="decimal" autocomplete="off" maxlength="14" value="${esc(value)}"><span>${unit}</span></div></div><span class="settings-row-chevron" aria-hidden="true">${settingsDoubleChevron()}</span></div>`;
}
function settingsDoubleChevron() {
  return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m7 14 5 5 5-5M7 10l5-5 5 5"/></svg>';
}
function settingsVibrationIcon() {
  return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="4" width="10" height="16" rx="2"/><path d="M3 8v8m18-8v8M10 7h4"/></svg>';
}
function settingsSoundIcon() {
  return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15 9a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12"/></svg>';
}
// UI-013: WebView native IME auto-scrolls the focused input into view
// but may hide its human label behind the fixed page heading at 200% text.
// Reserve the EXISTING slack below the input: never cover the input or Save.
let formLabelFocusCleanup = null;
let slotTextSelection = null;
window.restoreSlotTextSelection = () => view === 'form' && slotTextSelection?.restore() === true;

function installLargeTextFormLabelFocusGuard() {
  if (nativeFontScale < 1.6) return;
  formLabelFocusCleanup?.();
  const scroll = app.querySelector('.form-scroll');
  const save = app.querySelector('.save-area');
  if (!scroll || !save) return;
  let settleTimer = null;
  const align = () => {
    if (!app.classList.contains('form-page')) return;
    const input = scroll.querySelector('.form-grid .field input:focus');
    const label = input?.closest('.field')?.querySelector('label');
    if (!label) {
      scroll.style.paddingTop = '';
      return;
    }
    const viewport = scroll.getBoundingClientRect();
    const inputRect = input.getBoundingClientRect();
    const labelRect = label.getBoundingClientRect();
    if (inputRect.width <= 0 || labelRect.width <= 0) return;
    const visibleBottom = Math.min(viewport.bottom, save.getBoundingClientRect().top) - 2;
    const missing = Math.max(0, viewport.top + 2 - labelRect.top);
    const room = Math.max(0, visibleBottom - inputRect.bottom);
    // Android WebView may anchor the focused input after the IME resize,
    // undoing ordinary scrollTop changes. Keep the whole label box visible
    // without depending on whether this WebView reports the IME resize.
    // Only use space already available above Save; Save itself stays fixed.
    const offset = Math.min(missing, room);
    // Keep the spacer while this input stays focused. Clearing it on a later
    // resize can pull the label back under the fixed heading.
    if (offset > 0) {
      scroll.style.paddingTop = `${offset}px`;
      scroll.scrollTop = Math.max(0, scroll.scrollTop - offset);
    }
  };
  const schedule = () => {
    requestAnimationFrame(() => requestAnimationFrame(align));
    clearTimeout(settleTimer);
    settleTimer = setTimeout(align, 420);
  };
  const reset = () => { scroll.style.paddingTop = ''; };
  scroll.addEventListener('focusin', schedule);
  scroll.addEventListener('focusout', reset);
  window.visualViewport?.addEventListener('resize', schedule);
  window.addEventListener('resize', schedule);
  formLabelFocusCleanup = () => {
    clearTimeout(settleTimer);
    scroll.removeEventListener('focusin', schedule);
    scroll.removeEventListener('focusout', reset);
    window.visualViewport?.removeEventListener('resize', schedule);
    window.removeEventListener('resize', schedule);
  };
}
function form(id = null, returnTo = 'history') {
  if(!leaveForecast())return;
  const original = state.entries.find(e => e.id === id);
  if (id != null && !original) { notify('Запись не найдена. Откройте историю.'); return; }
  const entryId = original?.id ?? newEntryId();
  const ctx = {original,entryId,returnTo,editingId:original?.id??null,saving:false,workingDirty:false};
  app.className = 'form-page';
  view = 'form'; editingId = original?.id ?? null;
  $('#bottomNav').hidden = true;
  const p = periodFor(selectedPeriod);
  const dateDefault = today() >= p.start && today() <= p.end ? today() : p.end;
  const e = original ?? { date: dateDefault };
  const carried = e.legacyReading?.interpretation === 'cumulative' && !e.legacyReading.hoursEdited;
  const inputHint = carried ? dayCaption(e) : ''; 
  // Earlier versions stored omitted deductions as 0; keep those fields optional on edit.
  const val = key => e[key] == null || (['tax', 'parkCommission'].includes(key) && e[key] === 0) ? '' : String(e[key]).replace('.', ',');
  const orderValue = original ? val('dailyOrders') : '0';
  app.innerHTML = slotFormMarkup(original,e,inputHint,orderValue,carried,val);
  // Unset optional values remain unknown; new order counters start at an editable zero.
  app.querySelectorAll('.form-grid input[type="text"]').forEach(input => { input.placeholder = input.id === 'dailyHours' ? '00:00' : input.id === 'dailyOrders' ? '' : 'Не указано'; });
  if (Native) {
    slotTextSelection?.dispose();
    slotTextSelection = trackSlotTextSelection($('#dayForm'));
  }
  installLargeTextFormLabelFocusGuard();
  $('#goBack').addEventListener('click', () => { Native?.clearSlotDraft?.(); returnTo === 'period' ? periodDetails() : history(); });
  renderSlotWorkingEditor(e.date,ctx);
  bindSlotFormEvents(ctx);
  $('#liveCaptureStart')?.addEventListener('click', () => startLiveCapture(original));
  resetScroll();
}

function slotFormMarkup(original,e,inputHint,orderValue,carried,val) {
  return `${editorHeading(original ? 'Изменить запись' : 'Добавить слот')}<form id="dayForm" novalidate><div class="form-scroll">
    <section class="slot-form-section slot-date-section"><h2>Дата и слот</h2><div class="form-grid"><div class="field full form-date-field"><label for="date">Дата</label><div class="date-box"><span id="dateVisible">${esc(formatDate(e.date, true))}</span>${icon.calendar}<input name="date" id="date" type="date" lang="ru" value="${esc(e.date)}" required></div><p class="form-period" id="formPeriod">Период: ${esc(periodLabel(periodFor(e.date)))}</p></div></div></section>
    ${inputHint ? `<p class="hint optional-reading">${esc(inputHint)}</p>` : ''}
    <p class="hint slot-hint" id="slotHint" hidden></p>
    <section class="slot-form-section slot-hours-section"><h2>Часы и заказы</h2><div class="form-grid">
      ${field('dailyHours', carried ? 'Часы за интервал' : 'Часы за слот', val('dailyHours'), { unit: 'ч', labelClass: 'daily-label', note: carried ? 'Время между прежними записями' : '', validation: true })}
      ${field('dailyOrders', carried ? 'Заказы за интервал' : 'Заказы за слот', orderValue, { integer: true, unit: 'заказов', labelClass: 'daily-label', note: carried ? 'Количество между записями' : 'По умолчанию 0. Введите фактическое число; очистите поле, если количество неизвестно.', validation: true })}
    </div>${original && Native?.startLiveCapture ? '<button type="button" class="button outline live-capture-start" id="liveCaptureStart">Захват заказов</button>' : ''}</section>
    <section class="slot-form-section slot-money-section"><h2>Деньги слота</h2><div class="form-grid">
      ${field('reward', 'Выплачено', val('reward'), { full: true, note: 'Фактическая сумма выплаты за слот', validation: true })}
      ${field('tax', 'Налог', val('tax'), { unit: '₽', note: `Ориентир ${TAX_PERCENT_MIN}–${TAX_PERCENT_MAX}%`, validation: true })}
      ${field('parkCommission', 'Комиссия парка', val('parkCommission'), { unit: '₽', note: `Ориентир ${PARK_COMMISSION_PERCENT}%`, validation: true })}
      ${field('tips', 'Чаевые', val('tips'), { validation: true })}${field('separateBonus', 'Отдельные бонусы', val('separateBonus'), { validation: true })}
      <section class="slot-live-summary full" aria-live="polite"><div><span>Удержания</span><strong id="slotDeductionTotal">Не указано</strong></div><div><span>Начислено</span><strong id="slotAccrued">Введите часы</strong></div><p id="slotAccrualFormula">Часы × ставка + чаевые − удержания</p></section>
    </div></section>
    <details class="additional slot-working"><summary>Рабочее время дня</summary><div id="slotWorkingEditor"></div></details>
    <div id="formError" class="error" role="alert" hidden></div>${original ? '<button type="button" id="deleteDay" class="danger-button">Удалить эту запись</button>' : ''}</div><div class="save-area"><button class="button primary" id="saveDay" type="submit">${original ? 'Сохранить изменения' : 'Сохранить слот'}</button></div></form>`;
}

function renderSlotWorkingEditor(date,ctx) {
    ctx.workingDirty=false;
    const actual=state.forecast.days[date];
    const mode=!actual?.workConfirmed?'unknown':actual.precision==='intervals'?'intervals':actual.workingMin===0?'rest':'total';
    const host=$('#slotWorkingEditor');
    const work=actual?.intervals.filter(i=>i.state==='WORK')??[];
    const pauses=actual?.intervals.filter(i=>i.state==='UNAVAILABLE')??[];
    const unknown=actual?.intervals.filter(i=>i.state==='UNKNOWN')??[];
    const clock=m=>`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
    const choices=[['unknown','Не указывать'],['intervals','Интервалы С—До'],['total','Итого за день'],['rest','Выходной']];
    host.innerHTML=slotWorkingMarkup({mode,choices,work,actual,pauses,unknown,clock});
    bindSlotWorkingEditor(host,ctx,choices);
}

function slotWorkingMarkup({mode,choices,work,actual,pauses,unknown,clock}) {
    return `<span class="slot-mode-label" id="slotWorkModeLabel">Фактически работал</span>
      <input id="slotWorkMode" type="hidden" value="${mode}">
      <button class="slot-mode-button" id="slotWorkModeButton" type="button"
        aria-labelledby="slotWorkModeLabel slotWorkModeValue" aria-controls="slotModeOptions" aria-expanded="false">
        <span id="slotWorkModeValue">${esc(choices.find(([key])=>key===mode)?.[1]??choices[0][1])}</span>${icons.down}
      </button>
      <div class="slot-mode-options" id="slotModeOptions" role="radiogroup" aria-labelledby="slotWorkModeLabel" hidden>
        ${choices.map(([key,label])=>`<button type="button" role="radio" data-slot-mode="${key}" aria-checked="${mode===key}" class="${mode===key?'selected':''}">
          <span>${esc(label)}</span><span class="slot-mode-indicator" aria-hidden="true"></span></button>`).join('')}
      </div>
      <div id="slotIntervals">${intervalField('slotWorkHours',mode==='intervals'?work:[],mode==='intervals'?actual.workingMin:null)}</div>
      <div id="slotTotal">${field('slotWorkTotal','Часы фактической работы',mode==='total'?String(actual.workingMin/60).replace('.',','):'',{unit:'ч',full:true})}</div>
      ${pauses.length?`<p class="hint">Сохранённая пауза: ${pauses.map(i=>clock(i.start)+'–'+clock(i.end)).join(', ')}</p>`:''}
      ${unknown.length?`<p class="hint">Неизвестное окно: ${unknown.map(i=>clock(i.start)+'–'+clock(i.end)).join(', ')}</p>`:''}`;
}

function bindSlotWorkingEditor(host,ctx,choices) {
    const modeInput=$('#slotWorkMode'), modeButton=$('#slotWorkModeButton'),options=$('#slotModeOptions');
    const closeOptions=()=>{ options.hidden=true;modeButton.setAttribute('aria-expanded','false'); };
    const show=()=>{$('#slotIntervals').hidden=modeInput.value!=='intervals';$('#slotTotal').hidden=modeInput.value!=='total';};
    bindIntervals(host);
    show();
    modeButton.addEventListener('click',()=>{
      options.hidden=!options.hidden;
      modeButton.setAttribute('aria-expanded',String(!options.hidden));
    });
    options.addEventListener('click',event=>{
      const option=event.target.closest('[data-slot-mode]');
      if(!option)return;
      if(modeInput.value!==option.dataset.slotMode){
        modeInput.value=option.dataset.slotMode;
        $('#slotWorkModeValue').textContent=choices.find(([key])=>key===modeInput.value)?.[1]??choices[0][1];
        options.querySelectorAll('[data-slot-mode]').forEach(button=>{
          const active=button.dataset.slotMode===modeInput.value;
          button.setAttribute('aria-checked',String(active));
          button.classList.toggle('selected',active);
        });
        modeInput.dispatchEvent(new Event('change',{bubbles:true}));
      }
      closeOptions();
      modeButton.focus();
    });
    host.addEventListener('keydown',event=>{if(event.key==='Escape'&&!options.hidden){event.preventDefault();closeOptions();modeButton.focus();}});
    modeInput.addEventListener('change',()=>{ctx.workingDirty=true;show();});
    $('#slotWorkHours').addEventListener('input',()=>{ctx.workingDirty=true;});
    $('#slotWorkTotal').addEventListener('input',()=>{ctx.workingDirty=true;});
}
function setSlotInlineError(key,message='') {
    const input=$('#'+key),status=$('#'+key+'-error');
    input.setAttribute('aria-invalid',String(Boolean(message)));
    if(status){status.textContent=message;status.hidden=!message;}
}

function refreshSlotInlineValidation() {
    const checks={
      dailyHours:()=>parseHours($('#dailyHours').value),
      dailyOrders:()=>parseInteger($('#dailyOrders').value,'Заказы за слот'),
      reward:()=>parseMoney($('#reward').value,'Выплачено'),
      tips:()=>parseMoney($('#tips').value,'Чаевые'),
      tax:()=>parseMoney($('#tax').value,'Налог'),
      parkCommission:()=>parseMoney($('#parkCommission').value,'Комиссия парка'),
      separateBonus:()=>parseMoney($('#separateBonus').value,'Отдельные бонусы')
    };
    for(const [key,parse] of Object.entries(checks)){
      const input=$('#'+key);
      if(!input.value.trim()){setSlotInlineError(key);continue;}
      try{parse();setSlotInlineError(key);}catch(error){setSlotInlineError(key,error.message);}
    }
}

function slotMoneyInput(key) { try { return parseMoney($('#'+key).value,key); } catch { return 0; } }

function refreshSlotPreview() {
    const tax=slotMoneyInput('tax'),commission=slotMoneyInput('parkCommission'),tips=slotMoneyInput('tips');
    const deductions=Math.round((tax+commission)*100)/100;
    $('#slotDeductionTotal').textContent=['tax','parkCommission'].some(key=>$('#'+key).value.trim()) ? money(deductions) : 'Не указано';
    let base=null,terms=null,hours=null;
    try{
      terms=paymentTermsFor(state,$('#date').value);
      const raw=$('#dailyHours').value.trim();
      if(raw){hours=parseHours(raw);base=calculateScenario({hours:raw,orders:'0'},terms).hourlyBase;}
    }catch{}
    const accrued=accruedIncome(base,tips,tax,commission);
    $('#slotAccrued').textContent=accrued==null?'Введите часы':money(accrued);
    $('#slotAccrualFormula').textContent=base==null?'Введите часы, чтобы увидеть начисление':hoursText(hours)+' ч × '+money(terms.hourlyRate)+'/ч + '+money(tips)+' − '+money(deductions)+' = '+money(accrued);
}

function refreshSlotDeductions() {
    let check = null;
    try {
      const raw=$('#dailyHours').value.trim();
      if(raw){const base=calculateScenario({hours:raw,orders:'0'},paymentTermsFor(state,$('#date').value)).hourlyBase;check=deductionChecks({reward:base,tax:$('#tax').value,parkCommission:$('#parkCommission').value});}
    } catch { /* Invalid values remain visible in their inline field errors. */ }
    for (const key of ['tax', 'parkCommission']) {
      const rate = key === 'tax' ? TAX_PERCENT_MIN+'–'+TAX_PERCENT_MAX+'%' : PARK_COMMISSION_PERCENT+'%';
      const guide = check ? (key === 'tax' ? money(check.expectedTax.min)+'–'+money(check.expectedTax.max) : money(check.expectedCommission)) : null;
      $('#'+key+'-note').textContent = 'Ориентир '+rate+(guide ? ': '+guide : '');
      const error = check?.errors.find(e => e.field === key);
      const warning = check?.warnings.find(e => e.field === key);
      const status = $('#'+key+'-error');
      status.textContent = error?.message ?? warning?.message ?? '';
      status.hidden = !error && !warning;
      status.classList.toggle('field-warning', Boolean(warning) && !error);
      $('#'+key).classList.toggle('has-warning', Boolean(warning) && !error);
      $('#'+key).setAttribute('aria-invalid', String(Boolean(error)));
    }
}

const slotDraftKeys=['date','dailyHours','dailyOrders','reward','tips','tax','parkCommission','separateBonus'];
function saveSlotFormDraft(ctx) {
    if (!Native?.saveSlotDraft) return;
    const fields=Object.fromEntries(slotDraftKeys.map(key=>[key,$('#'+key).value]));
    Native.saveSlotDraft(JSON.stringify({version:1,id:ctx.original?.id??null,returnTo:ctx.returnTo,fields}));
}

function refreshSlotHint(ctx) {
    const count = state.entries.filter(row => row.date === $('#date').value && row.id !== ctx.editingId).length;
    $('#slotHint').hidden = count === 0;
    $('#slotHint').textContent = `Уже добавлено слотов за эту дату: ${count}`;
}

function bindSlotFormEvents(ctx) {
  const ordersInput = $('#dailyOrders');
  ordersInput.addEventListener('focus', () => {
    if (ordersInput.value === '0') ordersInput.select();
  });
  for (const key of ['dailyHours','dailyOrders','reward','tips','tax','parkCommission','separateBonus']) {
    $('#'+key).addEventListener('input', () => { refreshSlotInlineValidation(); refreshSlotDeductions(); refreshSlotPreview(); $('#formError').hidden = true; saveSlotFormDraft(ctx); });
  }
  refreshSlotInlineValidation();
  refreshSlotDeductions();
  refreshSlotPreview();
  refreshSlotHint(ctx);
  $('#date').addEventListener('change', event => {
    try { $('#formPeriod').textContent = `Период: ${periodLabel(periodFor(event.target.value))}`; $('#dateVisible').textContent = formatDate(event.target.value, true); }
    catch { $('#formPeriod').textContent = ''; }
    refreshSlotHint(ctx);
    renderSlotWorkingEditor(event.target.value,ctx);
    refreshSlotInlineValidation(); refreshSlotDeductions(); refreshSlotPreview(); saveSlotFormDraft(ctx);
  });
  $('#dayForm').addEventListener('submit', event => submitSlotForm(event,ctx));
  $('#deleteDay')?.addEventListener('click', () => deleteSlotForm(ctx));

}

function submitSlotForm(event,ctx) {
event.preventDefault();
    if (ctx.saving) return;
    const fields = Object.fromEntries(new FormData(event.target));
    try {
      ctx.saving = true; $('#saveDay').disabled = true;
      refreshSlotInlineValidation(); refreshSlotDeductions(); refreshSlotPreview();
      const invalid=app.querySelector('.form-grid input[aria-invalid="true"]');
      if(invalid){invalid.focus();throw new Error('Исправьте значения в отмеченных полях.');}
      // The retired supplementary fields remain in legacy entries and exports.
      let next = upsertEntry(state, { ...fields, displayedNet:ctx.original?.displayedNet ?? null, note:ctx.original?.note ?? '', id: ctx.entryId }, ctx.editingId);
      if (ctx.workingDirty) {
        const mode=$('#slotWorkMode').value;
        const actual=mode==='intervals'?intervalValue(app,'slotWorkHours'):{workingMin:mode==='total'?$('#slotWorkTotal').value:null};
        next=withSlotWorkingTime(next,fields.date,{mode,...actual});
      }
      persist(next);
      Native?.clearSlotDraft?.();
      selectedPeriod = periodFor(fields.date).id;
      document.activeElement?.blur();
      (ctx.returnTo === 'period' ? periodDetails : summary)(); notify('Запись сохранена');
    } catch (error) {
      ctx.saving = false; $('#saveDay').disabled = false;
      feedback('error');
      const node = $('#formError'); node.textContent = error.message; node.hidden = false;
      node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
}

function deleteSlotForm(ctx) {
if (!confirm('Удалить только эту запись?')) return;
    try { persist({ ...state, entries: state.entries.filter(row => row.id !== ctx.editingId) }); Native?.clearSlotDraft?.(); (ctx.returnTo === 'period' ? periodDetails : history)(); notify('Запись удалена'); }
    catch (error) { notify(error.message); }
}

function dayCaption(e) {
  const legacy = e.legacyReading;
  if (!legacy) return '';
  if (legacy.interpretation === 'daily' || legacy.hoursEdited) return 'Прежняя дневная запись';
  return `Время ${legacy.fromDate ? `между ${formatDate(legacy.fromDate)} и ${formatDate(legacy.date)}` : `с начала периода по ${formatDate(legacy.date)}`}. Часы отдельных дней неизвестны.`;
}

function historyCardMarkup(e, title) {
    const readingHtml = `<div class="day-meters"><div class="day-meter"><strong>${hoursText(e.dailyHours)}<span> ч</span></strong><small>Отработано</small></div><div class="day-meter"><strong>${e.dailyOrders ?? '—'}</strong><small>Заказов</small></div></div><p class="day-delta" ${!dayCaption(e) && e.dailyHours != null && e.dailyOrders != null ? 'hidden' : ''}>${esc(dayCaption(e))}${e.dailyHours == null ? ' · часы не записаны' : ''}${e.dailyOrders == null ? ' · заказы не записаны' : ''}</p>`;
    return `<article class="day-card"><div class="day-head"><h2>${esc(title)}</h2><button class="edit-day" data-date="${e.date}" data-entry="${esc(e.id)}" type="button" aria-label="Редактировать ${esc(title)}" title="Редактировать ${esc(title)}">Изменить</button></div>${readingHtml}<div class="day-money"><div class="day-row"><span>Выплачено</span>${amount(e.reward)}</div><div class="day-row"><span>Чаевые</span>${amount(e.tips)}</div><div class="day-row"><span>Отдельные бонусы</span>${amount(e.separateBonus)}</div>${e.displayedNet != null ? `<div class="day-row"><span>Итог на экране</span>${amount(e.displayedNet)}</div>` : ''}</div>${e.note ? `<p class="day-note">${esc(e.note)}</p>` : ''}</article>`;
}

function bindHistoryActions() {
  $('#goBack').addEventListener('click', summary);
  bindNavigation(history);
  document.querySelectorAll('.edit-day').forEach(button => button.addEventListener('click', () => form(button.dataset.entry)));
  
  $('#historyExport').addEventListener('click', openExportDialog);
  $('#closePeriod').addEventListener('click', closure);
  $('#importData').addEventListener('click', () => {
    if (Native) Native.importData(); else $('#importInput').click();
  });
  $('#importVideo').addEventListener('click', () => {
    if (typeof Native?.importVideo === 'function') Native.importVideo();
    else notify('Импорт видео доступен после обновления Android-приложения.');
  });
  $('#importInput').addEventListener('change', async event => {
    const file = event.target.files[0]; if (!file) return;
    if (file.size > 2000000) { notify('Файл больше 2 МБ.'); return; }
    try { window.receiveImport(await file.text()); } catch (error) { notify(error.message); }
    event.target.value = '';
  });
}

function history() {
  view = 'history'; editingId = null;
  bottomNav('history');
  const s = calculate(state, selectedPeriod);
  const empty = s.entries.length === 0;
  app.className = empty ? 'history-empty' : '';
  const byDate = calculateDays(state, s.entries.map(e => e.date));
  const groups = [...byDate].reverse().map(([date, d]) => {
    if (d.entries.length === 1) return historyCardMarkup(d.entries[0], formatDate(date, true));
    return `<section class="day-group"><h2>${esc(formatDate(date, true))}</h2><div class="day-summary"><p class="day-summary-counters">${hoursText(d.hours)} ч · ${d.orders == null ? '—' : d.orders + ' ' + orderWord(d.orders)}</p><strong class="day-summary-reward">${esc(money(d.paidReward))}</strong></div><div class="slot-list">${d.entries.map((e, i) => historyCardMarkup(e, `Слот ${i + 1}`)).reverse().join('')}</div></section>`;
  });
  const emptyFooter = `<div class="history-footer history-empty-footer">
      <p class="history-section-label">Работа с данными</p>
      <button class="button history-action" id="historyExport" type="button"><span class="history-action-icon" aria-hidden="true">${icons.share}</span><span class="history-action-copy"><strong>Экспорт для ChatGPT</strong><small>Отчёт о выбранном периоде</small></span><span class="history-action-chevron" aria-hidden="true">${icons.chevron}</span></button>
      <button class="button history-action" id="importData" type="button"><span class="history-action-icon history-import-icon" aria-hidden="true">${icons.share}</span><span class="history-action-copy"><strong>Импорт JSON</strong><small>Восстановить записи из копии</small></span><span class="history-action-chevron" aria-hidden="true">${icons.chevron}</span></button>
      <button class="button history-action" id="importVideo" type="button"><span class="history-action-icon history-import-icon" aria-hidden="true">${icons.share}</span><span class="history-action-copy"><strong>Импорт видео Яндекс Про</strong><small>Распознать кадры локально</small></span><span class="history-action-chevron" aria-hidden="true">${icons.chevron}</span></button>
      <p class="history-section-label history-period-label">Действие с периодом</p>
      <button class="button history-action history-period-action" id="closePeriod" type="button" aria-label="${s.closure ? 'Изменить закрытие периода' : 'Закрытие периода'}"><span class="history-action-icon" aria-hidden="true">${icon.calendar}</span><span class="history-action-copy"><strong>${s.closure ? 'Изменить закрытие периода' : 'Закрытие периода'}</strong></span><span class="history-action-chevron" aria-hidden="true">${icons.chevron}</span></button>
    </div>`;
  const filledFooter = `<div class="history-footer"><button class="button quiet export-action" id="historyExport" type="button">${icons.share}Экспорт для ChatGPT</button><button class="button quiet" id="closePeriod" type="button">${s.closure ? 'Изменить закрытие периода' : 'Закрытие периода'}</button><button class="button quiet" id="importData" type="button">Импорт JSON</button><button class="button quiet" id="importVideo" type="button">Импорт видео</button></div>`;
  app.innerHTML = `${heading('История')}${navigation()}<div class="history-list">${groups.join('')}</div>${empty ? '<section class="empty-history"><h2>Пока нет записей</h2><p>Добавьте часы, заказы и выплаты за слот через «+» внизу экрана.</p></section>' : ''}
    ${s.closure ? `<p class="closure-fact">Период закрыт. Финальная доплата: ${esc(money(s.closure.finalAdjustment))}</p>` : ''}
    ${empty ? emptyFooter : filledFooter}<input type="file" id="importInput" accept=".json,application/json" hidden>`;
  bindHistoryActions();

  resetScroll();
}

function closure() {
  app.className = 'closure-page';
  view = 'closure';
  $('#bottomNav').hidden = true;
  const old = state.closures[selectedPeriod];
  app.innerHTML = `${heading('Закрытие периода')}<p class="closure-info">${esc(periodLabel(selectedPeriod))}</p><p class="closure-explainer">Зафиксируйте фактическую доплату. Записи за слоты останутся доступны для редактирования.</p><form id="closureForm" novalidate>${field('finalAdjustment', 'Финальная доплата', old?.finalAdjustment == null ? '' : String(old.finalAdjustment).replace('.', ','), { signed: true, note: 'Фактическая сумма «Бонусы и корректировки»' })}<div class="additional"><div class="field"><label for="closureNote">Примечание</label><textarea id="closureNote" name="note" placeholder="Необязательно" maxlength="4000">${esc(old?.note)}</textarea></div></div><div id="closureError" class="error" role="alert" hidden></div><div class="save-area"><button class="button primary" type="submit">Сохранить закрытие</button></div>${old ? '<button type="button" id="reopenPeriod" class="danger-button">Снять отметку о закрытии</button>' : ''}</form>`;
  $('#goBack').addEventListener('click', history);
  $('#closureForm').addEventListener('submit', event => {
    event.preventDefault();
    try {
      if (!$('#finalAdjustment').value.trim()) throw new Error('Введите финальную доплату. Можно указать 0.');
      const fact = { finalAdjustment: parseMoney($('#finalAdjustment').value, 'Финальная доплата', true), note: $('#closureNote').value.trim(), closedAt: old?.closedAt ?? new Date().toISOString() };
      persist({ ...state, closures: { ...state.closures, [selectedPeriod]: fact } });
      history(); notify('Закрытие сохранено');
    } catch (error) { feedback('error'); $('#closureError').textContent = error.message; $('#closureError').hidden = false; }
  });
  $('#reopenPeriod')?.addEventListener('click', () => {
    const next = { ...state, closures: { ...state.closures } }; delete next.closures[selectedPeriod];
    try { persist(next); history(); notify('Период открыт'); } catch (error) { notify(error.message); }
  });
  resetScroll();
}

async function exportFile(backup, share) {
  const stamp = today();
  const filename = backup ? `courier-backup-${stamp}.json` : `courier-report-${stamp}.md`;
  const mime = backup ? 'application/json' : 'text/markdown';
  const content = backup ? JSON.stringify(state) : markdownReport(state, selectedPeriod, stamp);
  if (Native) {
    Native.exportFile(filename, content, mime, share ? 'share' : 'save');
    return;
  }
  const file = new File([content], filename, { type: mime });
  if (share && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Steady Income' }); }
    catch (error) { if (error.name !== 'AbortError') notify('Не удалось поделиться. Используйте «Сохранить файл».'); }
    return;
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  if (share) notify('Файл скачан. Прикрепите его к чату ChatGPT.');
}
$('#shareReport').addEventListener('click', () => exportFile(false, true));
$('#saveReport').addEventListener('click', () => exportFile(false, false));
$('#backupReport').addEventListener('click', () => exportFile(true, false));
$('#closeExport').addEventListener('click', () => $('#exportDialog').close());
window.receiveImport = text => {
  try {
    const raw = JSON.parse(text);
    if(raw?.type === 'courier-12week-income-v1') {
      const opening = parseCycleIncomeReport(raw);
      periodDetails();
      $('#cycleConfig').open=true;
      $('#premiumCycleStart').value=opening.cycleStart;
      $('#premiumCycleStart').dispatchEvent(new Event('input',{bubbles:true}));
      $('#cycleOpeningThrough').value=opening.through;
      $('#cycleOpeningGross').value=String(opening.grossIncome);
      $('#cycleOpeningGross').dataset.source='chatgpt';
      $('#cycleOpeningGross').dataset.cycleStart=opening.cycleStart;
      $('#cycleOpeningGross').dataset.cycleDraft='true';
      // Import is staged, not silently saved. The owner must confirm in settings.
      notify('Отчёт загружен. Проверьте сумму и нажмите «Сохранить»');
      return;
    }
    const checked = normalizeState(raw);
    pendingImport = raw;
    const entriesCount = checked.entries.length;
    const daysCount = new Set(checked.entries.map(e => e.date)).size;
    const closuresCount = Object.keys(checked.closures).length;
    $('#importDescription').textContent = `Записей в файле: ${entriesCount}; дней: ${daysCount}; закрытых периодов: ${closuresCount}.`;
    $('#importEntriesCount').textContent = entriesCount;
    $('#importDaysCount').textContent = daysCount;
    $('#importClosuresCount').textContent = closuresCount;
    $('#importError').hidden = true;
    $('#importDialog').showModal();
  } catch (error) { notify(`Не удалось импортировать: ${error.message}`); }
};
$('#cancelImport').addEventListener('click', () => { pendingImport = null; $('#importDialog').close(); });
$('#confirmImport').addEventListener('click', () => {
  try {
    if (!pendingImport) return;
    persist(mergeImport(state ?? emptyState(), pendingImport));
    pendingImport = null;
    $('#importDialog').close(); history(); notify('Данные импортированы');
  } catch (error) { feedback('error'); $('#importError').textContent = error.message; $('#importError').hidden = false; }
});
window.appBack = () => {
  const openDialog = document.querySelector('dialog[open]');
  if (openDialog) { openDialog.close(); return true; }
  if (view === 'summary') return false;
  if (view === 'forecast' && forecastScreen?.back()) return true;
  if (view === 'form') Native?.clearSlotDraft?.();
  if (view === 'form' || view === 'closure') history(); else summary();
  return true;
};

try {
  const raw = Native ? Native.readState() : localStorage.getItem('courier-finance-v1');
  state = raw ? normalizeState(JSON.parse(raw)) : emptyState();
  // Restore issued IDs before ensureForecast can consider writing a new issue.
  try {
    const ledger=Native?.pendingNativeForecasts?.();
    if(ledger)state={...state,forecast:mergeNativeForecastJournal(state.forecast,JSON.parse(ledger))};
  } catch(error) { console.warn('Forecast journal startup recovery failed:',error?.message??String(error)); }
  applyAppearance();
  summary();
  if (Object.keys(state.forecast.days).length || state.forecast.profiles.length) {
    try { persist({...state,forecast:evaluateForecasts(snapshotIfPossible(syncSlots(state.forecast,state.entries)))},true); }
    catch(error) { notify(error.message); }
  }
  refreshNativeForecasts();
  try {
    const draft=JSON.parse(Native?.readSlotDraft?.() || 'null');
    if(draft?.version===1 && draft.fields && (!draft.id || state.entries.some(entry=>entry.id===draft.id))) {
      form(draft.id || null, draft.returnTo === 'period' ? 'period' : 'history');
      for(const key of ['date','dailyHours','dailyOrders','reward','tips','tax','parkCommission','separateBonus']) {
        const input=$('#'+key),value=draft.fields[key];
        if(input && typeof value==='string') { input.value=value; input.dispatchEvent(new Event(key==='date'?'change':'input',{bubbles:true})); }
      }
      notify('Незавершённый слот восстановлен');
    }
  } catch { /* An invalid draft never changes stored records. */ }
} catch (error) {
  app.innerHTML = `<div class="fatal"><h1>Не удалось открыть данные</h1><p>${esc(error.message)}</p><p>Сохранённые записи не изменены. Можно восстановить резервную копию JSON.</p><button id="recover" class="button primary" type="button">Открыть резервную копию</button><input id="recoverFile" type="file" accept=".json,application/json" hidden></div>`;
  $('#recover').addEventListener('click', () => { if (Native) Native.importData(); else $('#recoverFile').click(); });
  $('#recoverFile').addEventListener('change', async event => { const file = event.target.files[0]; if (file) window.receiveImport(await file.text()); });
}
Native?.ready();

// Refresh date boundaries on return from the background; never promise an exact background alarm.
document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible'){if(view==='forecast')forecastScreen?.flush();return;}try{refreshNativeForecasts();}catch(error){notify(error.message);}});
