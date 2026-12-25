import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const app=await readFile(new URL('../web/app.mjs',import.meta.url),'utf8');
const css=await readFile(new URL('../web/style.css',import.meta.url),'utf8');
const qa=await readFile(new URL('../qa/ui_audit_matrix.py',import.meta.url),'utf8');
const forecast=await readFile(new URL('../web/forecast-ui.mjs',import.meta.url),'utf8');
const core=await readFile(new URL('../web/core.mjs',import.meta.url),'utf8');
test('History screen keeps card rendering and action binding in separate steps',()=>{
 const start=app.indexOf('function history() {');
 const end=app.indexOf('\nfunction ',start+10);
 const view=app.slice(start,end>start?end:undefined);
 assert.ok(view.includes('historyCardMarkup(d.entries[0], formatDate(date, true))'));
 assert.ok(view.includes('historyCardMarkup(e, `Слот ${i + 1}`)'));
 assert.ok(view.includes('bindHistoryActions();'));
 assert.ok(view.indexOf('app.innerHTML')<view.indexOf('bindHistoryActions();'),'actions bind after history markup is mounted');
 assert.doesNotMatch(view,/\.addEventListener\(/);
 const cardStart=app.indexOf('function historyCardMarkup(e, title) {');
 const cardEnd=app.indexOf('\nfunction ',cardStart+10);
 const card=app.slice(cardStart,cardEnd>cardStart?cardEnd:undefined);
 for(const token of ['class="day-card"','class="day-meters"','data-entry="${esc(e.id)}"','Выплачено','Чаевые','Отдельные бонусы'])
  assert.ok(card.includes(token),token);
 const actionStart=app.indexOf('function bindHistoryActions() {');
 const actionEnd=app.indexOf('\nfunction ',actionStart+10);
 const actions=app.slice(actionStart,actionEnd>actionStart?actionEnd:undefined);
 for(const token of ["$('#goBack')",".edit-day","#historyExport","#closePeriod","#importData","#importVideo","#importInput"])
  assert.ok(actions.includes(token),token);
 assert.ok(actions.includes('file.size > 2000000'),'JSON import size limit remains');
 assert.ok(actions.includes('Native.importData()'),'native JSON import path remains');
 assert.ok(actions.includes('Native?.importVideo'),'native video import path remains');
});

test('UI M1: slot edit form groups hours and money without discarding any existing field',()=>{
 const section=app.slice(app.indexOf('function form('),app.indexOf('function dayCaption(')>app.indexOf('function form(')?app.indexOf('function dayCaption('):undefined);
 for(const name of ['Дата и слот','Часы и заказы','Деньги слота'])assert.ok(section.includes(name));
 for(const key of ['dailyHours','dailyOrders','reward','tax','parkCommission','tips','separateBonus'])assert.match(section,new RegExp("field\\('"+key+"'"));
 assert.match(css,/#app\.form-page \.slot-form-section \{ padding:16px/);
 assert.match(css,/#app\.form-page \.save-area \.button \{ min-height:56px/);
});
test('Add Slot form delegates its existing editor markup to a focused renderer',()=>{
 const start=app.indexOf('function form('),end=app.indexOf('function dayCaption(',start);
 const section=app.slice(start,end>start?end:undefined);
 assert.ok(section.includes('app.innerHTML = slotFormMarkup(original,e,inputHint,orderValue,carried,val);'));
 const rendererStart=section.indexOf('function slotFormMarkup(original,e,inputHint,orderValue,carried,val) {');
 const rendererEnd=section.indexOf('function renderSlotWorkingEditor(',rendererStart);
 const renderer=section.slice(rendererStart,rendererEnd);
 assert.ok(renderer.includes('return `${editorHeading('));
 for(const id of ['dayForm','dateVisible','formPeriod','slotHint','slotDeductionTotal','slotAccrued','slotAccrualFormula','slotWorkingEditor','formError','saveDay'])
  assert.ok(renderer.includes('id="'+id+'"'),id);
});
test('Home dashboard markup is isolated from summary state and event wiring',()=>{
 const start=app.indexOf('function summary('),end=app.indexOf('function periodDetails(',start);
 const section=app.slice(start,end>start?end:undefined);
 assert.ok(section.includes('app.innerHTML=summaryMarkup(s,payout,cycle,gap,selectedPeriod);'));
 const rendererStart=section.indexOf('function summaryMarkup(s,payout,cycle,gap,selectedPeriod) {');
 const renderer=section.slice(rendererStart);
 assert.ok(renderer.includes('return `<header class="overview-top">'));
 for(const id of ['choosePeriod','summaryPace','summaryHours','summaryOrders','summaryGross','summaryPaid','summaryOwed','summaryOwedPremium','summaryPacePremium','summaryCyclePremium','export'])
  assert.ok(renderer.includes('id="'+id+'"'),id);
 assert.ok(section.includes('id="homeEmptyAdd"'),'the empty dashboard action remains in the summary flow');
});
test('Period screen delegates its existing template to a focused markup renderer',()=>{
 const start=app.indexOf('function periodDetails('),end=app.indexOf('function settings(',start);
 const section=app.slice(start,end>start?end:undefined);
 assert.ok(section.includes('app.innerHTML = periodDetailsMarkup(s,cycle,opening,daily,state);'));
 const rendererStart=section.indexOf('function periodDetailsMarkup(s,cycle,opening,daily,state) {');
 const renderer=section.slice(rendererStart);
 assert.ok(renderer.includes('return `${heading('));
 for(const id of ['periodDaysHeading','cycleHelpButton','cycleHelpDialog','cycleHelpTitle','cycleHelpDescription','cycleTotalIncome','cyclePremium','cycleConfig','configureCycle','cycleBonusEnabled','premiumCycleStart','cyclePreview','cycleOpeningGross','cycleOpeningThrough','importCycleReport','cycleReportFile','settingsError','saveSettings','closeCycleHelp','periodHistory','periodExport'])
  assert.ok(renderer.includes('id="'+id+'"'),id);
});
test('Forecast context delegates unchanged shell markup and navigation binding to a renderer',()=>{
 const start=forecast.indexOf('function createForecastContext(options) {');
 const end=forecast.indexOf('\nfunction ',start+10);
 const factory=forecast.slice(start,end>start?end:undefined);
 assert.ok(factory.includes('ctx.shell=(title,body,active=ctx.screen)=>renderForecastShell(ctx,title,body,active,heading,nav,leave);'));
 const rendererStart=forecast.indexOf('function renderForecastShell(ctx,title,body,active,heading,nav,leave) {');
 const rendererEnd=forecast.indexOf('\nfunction ',rendererStart+10);
 const renderer=forecast.slice(rendererStart,rendererEnd>rendererStart?rendererEnd:undefined);
 for(const token of ["root.className='forecast-page'","root.innerHTML=", "ctx.$('#goBack').onclick=","root.querySelectorAll('[data-tab]')",'bindDurations(root);bindIntervals(root);nav();window.scrollTo(0,0);'])
   assert.ok(renderer.includes(token),'missing shell behavior: '+token);
});
test('Day fact form keeps its markup in a focused renderer and leaves state handling in dayView',()=>{
 const start=forecast.indexOf('function dayFactMarkup(ctx,d) {');
 const end=forecast.indexOf('\nfunction weekMarkup(',start);
 const section=forecast.slice(start,end>start?end:undefined);
 const view=section.slice(section.indexOf('function dayView(ctx) {'));
 assert.ok(view.includes("shell('Факт дня',dayFactMarkup(ctx,d),'day');"));
 assert.ok(view.includes("$('#workPrecision').value="));
 assert.ok(view.includes('bindDayFactForm(ctx,f,d,plan);'));
 const markup=section.slice(0,section.indexOf('function dayView(ctx) {'));
 assert.ok(markup.includes('const {current}=ctx;'));
 for(const token of ['workDayForm','factDate','factOrders','factAccounted','factWorkHours','factPause','factTotal','workingPreview','dayCompleted','factAsOf','saveWorkDay','resolveSources','d?.conflicts.length'])
   assert.ok(markup.includes(token),'missing day form content: '+token);
});
test('Period is a day-entry ledger, with secondary payment/cycle information instead of duplicate Home totals',()=>{
 const section=app.slice(app.indexOf('function periodDetails('),app.indexOf('function settings('));
 assert.ok(section.includes('periodDayMarkup(s.entries,date=>byDate.get(date)'));
 const days=section.indexOf('class="period-days"');
 const conditions=section.indexOf('class="period-notice"');
 const cycle=section.indexOf('class="detail-card cycle-settings period-cycle-compact"');
 assert.ok(days>=0 && conditions>days && cycle>conditions, 'Day records precede payout conditions and the secondary cycle card');
 assert.ok(section.includes('data-entry') || section.includes("querySelectorAll('.period-slot-edit')"));
 assert.doesNotMatch(section,/class="detail-card period-overview"/);
});
test('Period cycle disclosure uses one chevron, not the inline icon and pseudo arrow together',()=>{
 const section=app.slice(app.indexOf('function periodDetails('),app.indexOf('function settings('));
 assert.match(section,/id="configureCycle">Настроить премию и дату начала\$\{icons\.down\}/);
 assert.match(section,/class="cycle-title"><h2>12 недель<\/h2><button[^>]*id="cycleHelpButton"/);
 assert.match(css,/#configureCycle::after\s*\{\s*content:\s*none/);
});
test('12-week premium can be paused and restarted from a new date without reusing the old opening balance',()=>{
 const section=app.slice(app.indexOf('function periodDetails('),app.indexOf('function settings('));
 assert.match(core,/cycleBonusEnabled: input\?\.cycleBonusEnabled \?\? true/);
 assert.match(core,/status:'disabled', enabled, start, end, premium:null/);
 assert.match(core,/if\(startChanged && !Object\.prototype\.hasOwnProperty\.call\(input,'cycleOpening'\)\) settings\.cycleOpening=null/);
 assert.match(section,/type="checkbox" role="switch" id="cycleBonusEnabled"/);
 assert.match(section,/Дата начала нового отсчёта/);
 assert.match(section,/Данные до неё останутся в истории, но не попадут в новый цикл/);
 assert.match(section,/cycleBonusEnabled:\$\('#cycleBonusEnabled'\)\.checked/);
 assert.match(section,/Подсчёт выключен/);
 assert.match(section,/gross\.dataset\.cycleDraft!=='true'/);
 assert.match(css,/\.period-page \.cycle-bonus-switch input:checked::after\{transform:translateX\(18px\)\}/);
});
test('Period cycle card stays compact beneath the editable ledger and payout conditions',()=>{
 assert.match(css,/#app\.period-page \.period-cycle-compact \{ margin-top:8px; padding:12px/);
 assert.match(css,/#app\.period-page \.period-cycle-compact \.cycle-bonus-metrics \{ margin:8px 0 4px; padding:8px 0/);
 assert.match(css,/#app\.period-page \.period-cycle-compact progress \{ height:4px/);
});
test('Payout info opens an explanation and the completed payout exposes both premium components',()=>{
 const section=app.slice(app.indexOf('function periodDetails('),app.indexOf('function settings('));
 assert.match(section,/id="cycleHelpButton"[^>]*aria-haspopup="dialog"[^>]*aria-controls="cycleHelpDialog"/);
 assert.match(section,/id="cycleHelpDialog"[\s\S]*?id="closeCycleHelp"/);
 assert.match(section,/cycleHelp\.showModal\(\)/);
 assert.match(app,/calculatePeriodPayout\(state, selectedPeriod\)/);
 assert.match(app,/id="summaryOwedPremium"[\s\S]*?За темп:[\s\S]*?За 12 недель:/);
 assert.match(core,/export function calculatePeriodPayout\(state, id, asOf = today\(\)\)/);
 assert.match(css,/#homeDeck \.payouts>\.payout-owed \{ display:block;/);
 assert.match(css,/#app \.inline-help \{ width:48px; height:48px; min-width:48px; min-height:48px;/);
});
test('Settings hourly-rate field keeps all three digits inside the compact input',()=>{
 assert.match(app,/rateInput\.style\.width = `calc\(/);
 assert.match(css,/#app\.settings-page \.settings-control-value input#hourlyRate\s*\{[^}]*color:var\(--gold\)/);
});
test('Period payout action has the same transparent accent style and 48dp target as Home',()=>{
 assert.match(css,/#app \.payment-status-action\s*\{[^}]*min-height:\s*48px[^}]*background:\s*transparent[^}]*color:\s*var\(--accent\)/);
});
test('UI M1: slot history keeps editable ID and complete monetary rows',()=>{
 const start=app.indexOf('function historyCardMarkup(e, title) {');
 const end=app.indexOf('\nfunction ',start+10);
 const section=app.slice(start,end>start?end:undefined);
 assert.ok(section.includes('class="day-money"'));
 assert.ok(!section.includes('class="day-money" role="group"'), 'Android must expose each monetary row after transfer upgrade');
 for(const v of ['Выплачено','Чаевые','Отдельные бонусы','Итог на экране'])assert.ok(section.includes(v));
 assert.ok(section.includes('data-entry="${esc(e.id)}"'));
});
test('UI M2: empty-state navigation must wait for rendered home and history, not nav buttons alone',()=>{
 const start=qa.indexOf("if args.phase == 'after' and args.focus == 'full':");
 const finish=qa.indexOf("if args.focus == 'content':",start);
 const section=qa.slice(start,finish);
 assert.match(section,/device\.tap_node\('Главная'\)\s+device\.wait_node\('Смена ещё не записана', 20\)/);
 assert.match(section,/device\.tap_visible_node\('Записи периода'\)\s+device\.wait_node\('Пока нет записей', 20\)/);
 assert.match(section,/device\.wait_home\(30\)\s+device\.wait_node\('Смена ещё не записана', 20\)/);
});

test('UI M2: Android form cancel exercises the real visible Cancel and checks history/summary',()=>{
 assert.match(qa,/device\.tap_node\('Отмена'\)/);
 assert.match(qa,/Canceling the form must restore history with bottom navigation/);
 assert.match(qa,/device\.tap_node\('Главная'\)/);
 assert.doesNotMatch(qa,/device\.adb\('shell', 'input', 'keyevent', '4'\)\s*device\.adb\('shell', 'input', 'keyevent', '4'\)/);
});
test('UI M2: long Settings form scrolls to and activates its Save control',()=>{
 assert.match(qa,/for field_index, label in enumerate\(fields\):[\s\S]*?device\.tap_visible_node\('Сохранить условия'\)/);
});

test('UI M2: real money uses Cyrillic/ruble-capable system font, not Android monospace tofu',()=>{
  assert.match(css,/#homeDeck \.income-hero \.major-amount,\s*#homeDeck \.home-premiums \.premium-teasers strong,\s*\.day-money \.day-row span:last-child\{[\s\S]*?font-family:system-ui/);
  assert.match(css,/font-variant-numeric:tabular-nums/);
});

test('UI M2: native full audit opens and cancels export, scroll-checks all tariff controls',()=>{
 assert.match(qa,/capture\('export-dialog-360-dark'\)/);
 assert.match(qa,/device\.tap_node\('Закрыть'\)/);
 assert.match(qa,/Export modal remained open/);
 for(const term of ['Цель темпа для выплаты','Темп для премии','Минимум часов за период','Критический темп','Премия за темп','Премия за 12 недель']) assert.ok(qa.includes(term));
 assert.match(qa,/Payment setting not reachable by scroll/);
 assert.match(qa,/capture\(f'settings-field-visible-/);
});

test('UI M2: period choice has at least 48dp hitbox in native 360/390 theme matrix',()=>{
 assert.match(css,/GAUNTLET P2 \/ UI-007/);
 assert.match(css,/\.overview-top \.period-button\{min-height:48px\}/);
 assert.match(css,/#app \.period-button \{ min-height:48px;/, 'The final app theme must preserve the period button hitbox');
 assert.match(qa,/Home period button must be at least 48dp tall/);
 assert.match(qa,/pb\[3\]-pb\[1\] >= 144/);
});

test('Home period calendar and target icons use the Shift Control orange accent',()=>{
 assert.match(css,/\.overview-top \.period-button svg:first-child\{color:var\(--accent\)\}/);
 assert.match(css,/#homeDeck \.norm-row svg\{[^}]*color:var\(--accent\)/,
  'The target icon should use the same orange accent as the period calendar');
 assert.match(app,/\['forecast','Прогноз','chart-line-up','navForecast'\]/);
 assert.match(app,/const navIcons = \{ \.\.\.icon, 'chart-line-up':'<svg[\s\S]*?stroke-width="1\.5"/);
 assert.match(app,/\['settings','Настройки','settings','navSettings'\]/);
 assert.match(css,/#bottomNav\[data-active=forecast\] \.nav-item\.active,[\s\S]*?#bottomNav\[data-active=settings\] \.nav-item\.active \{ color:var\(--accent\); \}/,
  'Forecast and settings use the same orange selected state');
});

test('UI M2: native history return waits for the rendered heading text',()=>{
 assert.ok(app.includes("heading('История')"));
 assert.match(qa,/device\.wait_node\('История', 20\)/);
 assert.doesNotMatch(qa,/device\.wait_node\('ИСТОРИЯ', 20\)/);
});

test('UI M2: settings accessibility audit uses the payment target label shown by the app',()=>{
 assert.ok(app.includes("settingsValueControl('basePace','Цель темпа для выплаты'"));
 assert.match(app,/function settingsValueControl\(id,label,value,unit\)[\s\S]*?aria-label="\$\{esc\(label\)\}"/);
 assert.ok(qa.includes("device.find_node(root, 'Цель темпа для выплаты')"));
 assert.ok(qa.includes("fields = ('Цель темпа для выплаты', 'Темп для премии'"));
});

test('UI M2: native Android file picker opens and cancel preserves both forecast durations',async()=>{
 const native=await readFile(new URL('../android/src/ru/courier/finance/MainActivity.java',import.meta.url),'utf8');
 assert.match(native,/Intent\.ACTION_OPEN_DOCUMENT/);
 assert.match(native,/if \(resultCode != RESULT_OK \|\| data == null \|\| data\.getData\(\) == null\) return/);
 assert.match(qa,/Native ACTION_OPEN_DOCUMENT picker did not appear/);
 assert.match(qa,/capture\('forecast-import-native-picker-1\.3'\)/);
 assert.match(qa,/capture\('forecast-import-cancelled-1\.3'\)/);
 assert.match(qa,/Canceling native import changed 14h slot or working hours/);
 assert.match(qa,/Canceling import did not restore forecast navigation/);
});

test('UI M2 native 200% font: both time bases are reachable, independently operable and persisted',()=>{
  assert.match(qa,/FORECAST_STEP_MINUTES = 30/);
  for(const action of ['Полный слот: плюс','Полный слот: минус',
                       'Активные часы: плюс','Активные часы: минус']){
    assert.ok(qa.includes(`f'${action} {FORECAST_STEP_MINUTES} минут'`),
      'missing Android 200% interaction: '+action);
  }
  for(const capture of ['font-2.0-slot-plus','font-2.0-active-plus','font-2.0-both-restored']){
    assert.ok(qa.includes(capture),'missing real-device screenshot: '+capture);
  }
  assert.match(forecast,/durationField\('todaySlotHours','Полный слот',slot,'',30\)/);
  assert.match(forecast,/durationField\('todayWorkHours','Активные часы',work,'',30\)/);
  assert.match(qa,/assert durations\(current\) == expected/);
  assert.match(qa,/200% action scroll changed planned hours/);
  assert.match(qa,/Thumb drag must use four 30-minute detents/);
  assert.match(qa,/200% round-trip values changed after process death/);
  assert.match(qa,/def scroll_forecast_to_top\(/);
  assert.match(qa,/def scroll_forecast_action_into_view\(label, attempts=8\):/);
  assert.match(qa,/scroll_forecast_action_into_view\(label\)/);
});

test('UI M2: redesigned forms remain compact and stack import actions only for narrow or large text',()=>{
 const approved=css.slice(css.lastIndexOf('/* Approved secondary screens:'));
 assert.match(approved,/#app\.settings-page \.payment-settings form\s*\{\s*display:grid;\s*gap:8px;/);
 assert.match(approved,/#app\.settings-page \.payment-more>summary::after\s*\{\s*border-color:var\(--accent\);/);
 assert.match(approved,/#app\.forecast-page \.forecast-import-actions\s*\{\s*display:grid;\s*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(approved,/@media\(max-width:380px\)[\s\S]*?#app\.forecast-page \.forecast-import-actions\s*\{\s*grid-template-columns:1fr;/);
 assert.match(approved,/:root\[data-text-scale="large"\] #app\.forecast-page \.forecast-import-actions\s*\{\s*grid-template-columns:1fr;/);
});

test('UI M2: forecast step buttons retain 48dp targets after page styles apply',()=>{
 assert.match(css,/#app\.forecast-page \.duration-track\s*\{[^}]*grid-template-columns:48px minmax\(0,1fr\) 48px;/);
 assert.match(css,/#app\.forecast-page \.duration-track button\s*\{[^}]*width:48px; height:48px; min-height:48px;/);
});
test('UI M2: sliders and header controls retain 48dp targets after page styles apply',()=>{
 assert.match(css,/#app \.back,#app \.export-icon,#app \.theme-toggle,#app \.period-arrow \{ width:48px; height:48px; min-width:48px; min-height:48px;/);
 assert.match(css,/#app\.form-page \.slot-editor-heading \{ grid-template-columns:minmax\(76px,1fr\) minmax\(0,auto\) 48px;/);
 assert.match(css,/#app\.form-page \.slot-editor-heading \.theme-toggle \{ width:48px; min-width:48px; height:48px; min-height:48px;/);
 assert.match(css,/#app\.forecast-page \.duration-slider \{ width:100%; height:48px; min-height:48px;/);
 const finalHeader=css.slice(css.lastIndexOf('#app.forecast-page>.page-heading {'));
 assert.match(finalHeader,/#app\.forecast-page>\.page-heading \{[^}]*grid-template-columns:48px minmax\(0,1fr\) 48px;[^}]*min-height:48px/);
 assert.match(finalHeader,/#app\.forecast-page>\.page-heading \.back \{[^}]*width:48px!important; min-width:48px!important; height:48px!important; min-height:48px!important/);
 assert.match(finalHeader,/#app\.forecast-page>\.page-heading \.theme-toggle \{[^}]*width:48px!important; min-width:48px!important; height:48px!important; min-height:48px!important/);
 assert.match(finalHeader,/#app\.forecast-page \.forecast-simple-plan \.duration-slider \{\s*height:48px; min-height:48px;/);
});
test('Android large-text top-scroll gate targets the current Forecast header',()=>{
 assert.match(forecast,/function simpleView[\s\S]*?shell\('Прогноз',/);
 assert.match(qa,/heading = device\.find_node\(root, 'Прогноз'\)/);
 assert.doesNotMatch(qa,/Прогноз на сегодня/);
});
test('UI M2: large-text form keeps the focused label visible without relying on IME resize detection',()=>{
 const start=app.indexOf('function installLargeTextFormLabelFocusGuard()');
 const end=app.indexOf('function form(',start);
 const guard=app.slice(start,end);
 assert.match(guard,/const offset = Math\.min\(missing, room\)/);
 assert.match(guard,/if \(!label\) \{\s*scroll\.style\.paddingTop = ''/);
 assert.match(guard,/if \(offset > 0\) \{\s*scroll\.style\.paddingTop = `\$\{offset\}px`/);
 assert.match(guard,/scroll\.addEventListener\('focusout', reset\)/);
 assert.match(guard,/settleTimer = setTimeout\(align, 420\)/);
 assert.match(guard,/if \(offset > 0\) \{[\s\S]*?scroll\.scrollTop = Math\.max\(0, scroll\.scrollTop - offset\)/);
});

test('Android file result routing keeps video, save and import handlers separate',async()=>{
 const activity=await readFile(new URL('../android/src/ru/courier/finance/MainActivity.java',import.meta.url),'utf8');
 const routeStart=activity.indexOf('@Override protected void onActivityResult(');
 const videoStart=activity.indexOf('private void handleVideoImportResult(',routeStart);
 const saveStart=activity.indexOf('private void savePendingFile(',videoStart);
 const importStart=activity.indexOf('private void importSelectedFile(',saveStart);
 const route=activity.slice(routeStart,videoStart);
 const video=activity.slice(videoStart,saveStart);
 const save=activity.slice(saveStart,importStart);
 const importer=activity.slice(importStart);
 assert.ok(route.includes('super.onActivityResult(requestCode, resultCode, data);'));
 assert.ok(route.includes('handleVideoImportResult(resultCode, data);'));
 assert.ok(route.includes('resultCode != RESULT_OK || data == null || data.getData() == null'));
 assert.ok(route.indexOf('handleVideoImportResult(resultCode, data)')<route.indexOf('resultCode != RESULT_OK'));
 assert.ok(route.includes('if (requestCode == SAVE_FILE && pendingSave != null)'));
 assert.ok(route.includes('savePendingFile(uri)'));
 assert.ok(route.includes('importSelectedFile(requestCode, uri)'));
 for(const token of ['m4.video.result','window.receiveVideoImport','JSONObject.quote(payload)'])assert.ok(video.includes(token),token);
 for(const token of ['getContentResolver().openOutputStream(uri, "w")','Файл сохранён','Не удалось сохранить файл'])assert.ok(save.includes(token),token);
 for(const token of ['openInputStream(uri)','out.size() > MAX_BYTES','WorkbookReader.read','factMirrorDatabase.mirrorWorkbook(text,sha)','m2_sqlite_primary','window.receiveForecastImport','window.receiveImport'])assert.ok(importer.includes(token),token);
});
test('Android smoke returns from XLSX picker and verifies saved facts and current payout label',async()=>{
 const xlsx=await readFile(new URL('../qa/xlsx_import_smoke.py',import.meta.url),'utf8');
 const form=await readFile(new URL('../qa/form_large_text_smoke.py',import.meta.url),'utf8');
 const a11y=await readFile(new URL('../qa/a11y_xml_smoke.py',import.meta.url),'utf8');
 const uiAudit=await readFile(new URL('../qa/ui_audit_matrix.py',import.meta.url),'utf8');
 assert.match(xlsx,/wait_node\("Прогноз", 20\)/);
 assert.match(xlsx,/assert_imported\(exported_forecast\(\)\)/);
 assert.doesNotMatch(xlsx,/История загружена: 1 день/);
 assert.ok(form.includes("LABELS = ('Часы за слот', 'Заказы за слот', 'Выплачено'"), 'Large-text smoke must use the current payout field label');
 assert.match(form,/wait_node\('История', 25\)/);
 assert.doesNotMatch(form,/wait_node\('ИСТОРИЯ'/);
 assert.match(a11y,/form_labels = \('Часы за слот', 'Заказы за слот', 'Выплачено'\)/);
 assert.match(a11y,/talkBackTested':False/);
 assert.doesNotMatch(a11y,/Вознаграждение/);
 assert.match(uiAudit,/action_above_navigation\(root, action\)/);
 assert.match(uiAudit,/device\.tap_node\(action\)/);
 assert.match(uiAudit,/period_choice = device\.find_action_node\(root, 'Выбрать расчётный период'\)/,
  'The selected period text may be appended to the visible action label');
 assert.equal((uiAudit.match(/device\.find_action_node\(opened, action\)/g)||[]).length,2,
  'Both Android export-dialog checks must accept visible flattened button labels');
 assert.doesNotMatch(uiAudit,/device\.find_node\(opened, action\)/,
  'Export-dialog assertions must not fall back to exact-only matching');
 assert.doesNotMatch(form,/Вознаграждение/);
});

test('Android 35 WebView audit exercises the Home rhythm constructor without changing facts',()=>{
 assert.match(qa,/rhythm-constructor-fact/);
 assert.match(qa,/СИМУЛЯЦИЯ[\s\S]*не изменяет фактические данные/);
 assert.match(qa,/tap_visible_node\('Увеличить добавочные часы на 30 минут'\)/);
 assert.match(qa,/tap_visible_node\('Увеличить добавочные заказы на 1'\)/);
 assert.match(qa,/ensure_labelled_target\(hour_controls, label\)/,'Visible hour steppers must meet 48dp targets after scrolling');
 assert.match(qa,/ensure_labelled_target\(changed, label\)/,'Visible order steppers must meet 48dp targets after scrolling');
 assert.match(qa,/Visible constructor hour input must be at least 48dp tall/,'The visible hour input must meet the 48dp height target');
 assert.match(qa,/Visible constructor order input must be at least 48dp tall/,'The visible order input must meet the 48dp height target');
 assert.match(qa,/ensure_labelled_target\(slot_controls, label\)/,'Future-slot stepper buttons must meet 48dp after reset and scroll');
 assert.match(qa,/ensure_labelled_target\(slot_controls, 'Длительность будущего слота', role_name='SeekBar'\)/,'Future-slot slider must meet 48dp');
 assert.match(qa,/rhythm-constructor-fact-unchanged/);
 assert.match(qa,/scenario survives mode switch/);
 assert.match(qa,/tap_visible_node\('Сбросить добавки'\)/);
});

test('M4 capture/OCR workflow does not auto-run on the offline forecast UI branch',async()=>{
 const workflow=await readFile(new URL('../.github/workflows/m4-offline-video-ocr.yml',import.meta.url),'utf8');
 const push=workflow.split('  push:')[1].split('    paths:')[0];
 assert.doesNotMatch(push,/feature\/offline-adaptive-forecast-1\.7\.48/);
 assert.match(workflow,/^  workflow_dispatch:/m,'M4 remains available through explicit dispatch');
});


test('UI M2: large text forecast reserves scroll room above the fixed navigation',()=>{
 assert.match(css,/:root\[data-text-scale="large"\] #app\.forecast-page \{ padding-bottom:72px;/);
 assert.match(qa,/action_bounds\[3\] <= nav_bounds\[1\]/);
});

test('MVP Android M2 positive XLSX: full workflow imports same report twice and verifies saved facts',async()=>{
 const ci=await readFile(new URL('../.github/workflows/ui-audit.yml',import.meta.url),'utf8');
 const xlsx=await readFile(new URL('../qa/xlsx_import_smoke.py',import.meta.url),'utf8');
 const runner=await readFile(new URL('../qa/run_ui_gates.py',import.meta.url),'utf8');
 assert.match(ci,/python3 qa\/run_ui_gates\.py --apk/);
 assert.match(runner,/\['python3', 'qa\/xlsx_import_smoke\.py'\]/);
 assert.match(runner,/\['adb', 'shell', 'settings', 'put', 'system', 'font_scale', '1\.0'\]/);
 assert.match(xlsx,/def scroll_to_import\(\):/);
 assert.match(xlsx,/Native XLSX import action not reachable by vertical scroll/);
 assert.match(xlsx,/assert first == second/);
 assert.match(xlsx,/assert_imported\(exported_forecast\(\)\)/);
});
test('Android forecast audit follows the current accuracy-to-history navigation and has a focused mode',async()=>{
 const ci=await readFile(new URL('../.github/workflows/ui-audit.yml',import.meta.url),'utf8');
 const runner=await readFile(new URL('../qa/run_ui_gates.py',import.meta.url),'utf8');
 const scenario=qa.split('def verify_offline_forecast_calculation():')[1].split('def main():')[0];
 assert.ok(scenario.indexOf("tap_visible_node('Точность прогноза')") < scenario.indexOf("tap_visible_node('История и импорт')"));
 assert.match(qa,/args\.phase == 'after' and args\.focus == 'forecast':[\s\S]*?verify_offline_forecast_calculation\(\)/);
 assert.match(runner,/choices=\('full', 'delta', 'content', 'forecast'\)/);
 assert.match(ci,/options: \[full, delta, content, forecast, capture-build\]/);
});
test('QA update smoke preserves the selected forecast duration through reinstall',async()=>{
 const transfer=await readFile(new URL('../qa/transfer_upgrade_smoke.py',import.meta.url),'utf8');
 const controls=await readFile(new URL('../qa/emulator_smoke.py',import.meta.url),'utf8');
 const update=transfer.indexOf("device.adb('install', '-r'");
 const before=transfer.slice(transfer.indexOf('# Store a non-default Forecast duration'),update);
 const after=transfer.slice(update);
 assert.match(before,/initial_active_hours\s*=\s*float\(initial_plan_values\[0\][\s\S]*?device\.set_forecast_active_hours\(initial_active_hours, 6\.5\)[\s\S]*?\[6\.5, 14\]/);
 assert.match(controls,/def set_forecast_active_hours[\s\S]*?read_active_hours[\s\S]*?tap_node\(label\)[\s\S]*?actual == expected/);
 assert.match(before,/weekConfig[\s\S]*?workingMin[\s\S]*?390/);
 assert.match(after,/device\.tap_node\('Прогноз'\)[\s\S]*?forecast-duration-after-update[\s\S]*?\[6\.5, 14\]/);
 assert.match(after,/weekConfig[\s\S]*?workingMin[\s\S]*?390/);
});
test('200% slider hitbox parsing uses digit regex that matches Android node coordinates',()=>{
 const block=qa.split("if scale == '2.0' and args.phase == 'after'")[1].split("if scale == '1.3' and args.phase == 'after'")[0];
 const expected=String.raw`re.findall(r'\d+',`;
 const wrong=String.raw`re.findall(r'\\d+',`;
 assert.equal(block.split(expected).length-1,4);
 assert.equal(block.split(wrong).length-1,0);
});

test('CI Android runner preserves XLSX and transfer gates with independent exit status',async()=>{
  const ci=await readFile(new URL('../.github/workflows/ui-audit.yml',import.meta.url),'utf8');
  const runner=await readFile(new URL('../qa/run_ui_gates.py',import.meta.url),'utf8');
  assert.match(ci,/python3 qa\/run_ui_gates\.py --apk/);
  assert.match(runner,/'xlsx_import': \[/);
  assert.match(runner,/\['python3', 'qa\/xlsx_import_smoke\.py'\]/);
  assert.match(runner,/for name in names\[1:-1\]:\s*run\(name, skip=focus != 'full', blocked=not baseline_ok\)/);
  assert.match(runner,/run\('transfer_upgrade'\)/);
  assert.match(runner,/'status': 'PASS' if exit_code == 0 else 'FAIL'/);
  assert.match(runner,/return 0 if json\.loads\(output\.read_text\(\)\)\['result'\] == 'PASS' else 1/);
});

test('Android process-restart check sets active duration from the visible current value',()=>{
  assert.match(qa,/def set_active_hours_with_controls\(target, label_prefix\):/);
  assert.match(qa,/values = durations\(device\.dump\(f'\{label_prefix\}-\{attempt\}'\)\)/);
  assert.match(qa,/set_active_hours_with_controls\(6\.5, 'plan-set-before-process-restart'\)/);
  assert.doesNotMatch(qa,/for _ in range\(3\):\s+device\.tap_node\(f'Активные часы: минус/);
});

test('release: transfer 2.0.0-alpha.2/code73 upgrades the current 1.7.57 package without renaming its application ID',async()=>{
 const manifest=await readFile(new URL('../android/AndroidManifest.xml',import.meta.url),'utf8');
 const core=await readFile(new URL('../web/core.mjs',import.meta.url),'utf8');
 const gradle=await readFile(new URL('../app/build.gradle',import.meta.url),'utf8');
 const build=await readFile(new URL('../build.py',import.meta.url),'utf8');
 const workflow=await readFile(new URL('../.github/workflows/ui-audit.yml',import.meta.url),'utf8');
 const m4Workflow=await readFile(new URL('../.github/workflows/m4-offline-video-ocr.yml',import.meta.url),'utf8');
 assert.match(manifest,/android:versionCode="73" android:versionName="2\.0\.0-alpha\.2"/);
 assert.match(core,/export const APP_VERSION = '2\.0\.0-alpha\.2';/);
 assert.match(gradle,/versionCode 73\s+versionName '2\.0\.0-alpha\.2'/);
 assert.match(build,/Steady-Income-2\.0\.0-alpha\.2\.apk/);
 assert.ok(workflow.includes("name='ru.courier.finance.transfer' versionCode='73' versionName='2.0.0-alpha.2'"));
 assert.ok(workflow.includes("name='ru.courier.finance.transfer' versionCode='71' versionName='1.7.57'"));
 assert.ok(workflow.includes('git archive "$prior_sha"'));
 assert.match(workflow,/name: Install pinned JavaScript test dependencies\s+run: npm ci/);
 assert.match(workflow,/CHROME_PATH=%s/);
 assert.match(m4Workflow,/name: Install pinned JavaScript test dependencies\s+run: npm ci/);
 assert.ok(m4Workflow.includes("name='ru.courier.finance.transfer' versionCode='73' versionName='2.0.0-alpha.2'"));
 assert.match(workflow,/adb shell cmd connectivity airplane-mode enable[\s\S]*adb shell svc wifi disable[\s\S]*adb shell svc data disable/);
 assert.ok(workflow.includes('cp m4-models/tessdata/rus.traineddata'));
 assert.ok(workflow.includes('cp m4-models/tessdata/eng.traineddata'));
});

test('UI-013 full 200% label remains visible after opening IME, not just input and Save',async()=>{
 const f=await readFile(new URL('../qa/form_large_text_smoke.py',import.meta.url),'utf8');
 assert.match(css,/:root\[data-text-scale="large"\] \.form-page \.form-grid \.field input\{\s*scroll-margin-block-start:42px;/);
 assert.match(f,/root = wait_for_keyboard_layout\(label, mode\)/);
 assert.match(f,/now - keyboard_open_at >= \.65[\s\S]*?now - stable_since >= \.5/);
 assert.match(f,/assert focused_field_completely_visible\(root, label\)/);
 assert.match(f,/IME-label-fully-visible/);
});

test('UI-013: 200% native form focus repositions whole label after viewport changes',()=>{
 assert.match(app,/function installLargeTextFormLabelFocusGuard\(\)/);
 assert.match(app,/const offset = Math\.min\(missing, room\);/);
 assert.match(app,/scroll\.addEventListener\('focusout', reset\)/);
 assert.match(app,/settleTimer = setTimeout\(align, 420\)/);
 assert.match(app,/scroll\.scrollTop = Math\.max\(0, scroll\.scrollTop - offset\)/);
 assert.match(app,/window\.visualViewport\?\.addEventListener\('resize', schedule\)/);
 assert.match(app,/scroll\.addEventListener\('focusin', schedule\)/);
 assert.match(app,/installLargeTextFormLabelFocusGuard\(\);/);
});

test('UI-014: all input templates provide escaped explicit Android-accessible field names', async()=>{
 const duration=await readFile(new URL('../web/duration-control.mjs',import.meta.url),'utf8');
 const forecast=await readFile(new URL('../web/forecast-ui.mjs',import.meta.url),'utf8');
 assert.ok(app.includes('type="text" aria-label="${esc(label)}" inputmode='), 'slot and tariff text inputs missing label');
 assert.ok(duration.includes('type="text" aria-label="${esc(label)}" inputmode='), 'forecast duration input missing label');
 assert.ok(forecast.includes('type="${type}" aria-label="${esc(label)}" value='), 'forecast history input missing label');
});

test('Period day totals use independent calculateDay facts, not forecast or Home gross earnings',()=>{
 const section=app.slice(app.indexOf('function periodDetails('),app.indexOf('function settings('));
 assert.match(section,/const byDate=calculateDays\(state,s\.entries\.map\(e=>e\.date\)\);\s*const daily=periodDayMarkup\(s\.entries,date=>byDate\.get\(date\)/);
 assert.doesNotMatch(section,/money\(s\.grossUserIncome\)/);
 assert.doesNotMatch(section,/id="periodReward"/);
 // Period edit listeners are delegated in the module's final render setup,
 // outside periodDetails() and the section slice above.
 assert.match(app,/querySelectorAll\('\.period-slot-edit'\)/);
 assert.match(app,/form\(button\.dataset\.entry,'period'\)/);
});
test('approved History: day reward plus full per-slot fields and separate edit by stable id',()=>{
 const start=app.indexOf('function history() {');
 const end=app.indexOf('\nfunction ',start+10);
 const section=app.slice(start,end>start?end:undefined);
 const cardStart=app.indexOf('function historyCardMarkup(e, title) {');
 const cardEnd=app.indexOf('\nfunction ',cardStart+10);
 const card=app.slice(cardStart,cardEnd>cardStart?cardEnd:undefined);
 assert.match(section,/class="day-summary"/);
 assert.match(section,/class="day-summary-reward"/);
 assert.match(section,/money\(d\.paidReward\)/);
 for(const label of ['Выплачено','Чаевые','Отдельные бонусы','Итог на экране','Отработано','Заказов']) {
   assert.ok(card.includes(label), 'missing existing entry field or label: '+label);
 }
 assert.ok(card.includes('data-entry="${esc(e.id)}"'));
 assert.ok(section.includes("d.entries.map((e, i) => historyCardMarkup(e, `Слот ${i + 1}`)"));
});

test('Period secondary 12-week tracker shows gross-income and 5% premium separately from paid amounts',()=>{
 const section=app.slice(app.indexOf('function periodDetails('),app.indexOf('function settings('));
 assert.ok(section.indexOf('class="period-days"') < section.indexOf('class="cycle-bonus-metrics"'));
 for(const name of ['Общий доход цикла','cycleTotalIncome','cyclePremium','Расчётная премия, выплата не подтверждена']) assert.ok(section.includes(name),name);
 assert.match(css,/\.period-page \.period-cycle-compact #cyclePremium\{color:var\(--teal\)\}/);
});

test('Period cycle settings offer saved gross opening amount and ChatGPT JSON import with date cutoff',()=>{
 const p=app.slice(app.indexOf('function periodDetails()'),app.indexOf('function settings()'));
 for(const token of ['cycleOpeningGross','cycleOpeningThrough','importCycleReport','Сохранить настройки премии','cycleOpeningInput()'])assert.ok(p.includes(token),token);
 assert.ok(p.indexOf('class="period-days"') < p.indexOf('cycle-opening-fields'));
});

test('Add Slot form uses accessible in-app work-mode choice rather than Android system select',()=>{
 const page=app.slice(app.indexOf('function form('),app.indexOf('function dayCaption(')>app.indexOf('function form(')?app.indexOf('function dayCaption('):undefined);
 const renderStart=app.indexOf('function renderSlotWorkingEditor(');
 const markupStart=app.indexOf('function slotWorkingMarkup(',renderStart);
 const bindStart=app.indexOf('function bindSlotWorkingEditor(',markupStart);
 const bindEnd=app.indexOf('function ',bindStart+10);
 const render=app.slice(renderStart,markupStart);
 const markup=app.slice(markupStart,bindStart);
 const actions=app.slice(bindStart,bindEnd);
 assert.doesNotMatch(page,/<select id="slotWorkMode"/,'native Android selector must not open a system popup');
 assert.ok(render.includes('host.innerHTML=slotWorkingMarkup('));
 assert.ok(render.includes('bindSlotWorkingEditor(host,ctx,choices)'));
 for(const s of ["['unknown','Не указывать']","['intervals','Интервалы С—До']","['total','Итого за день']","['rest','Выходной']"])
   assert.ok(render.includes(s),s);
 for(const s of ['id="slotWorkModeButton"','id="slotModeOptions"','role="radiogroup"','data-slot-mode="${key}"'])
   assert.ok(markup.includes(s),s);
 assert.ok(markup.includes('id="slotWorkMode" type="hidden" value="${mode}"'),'the mode is tracked as a real form control for save');
 assert.ok(actions.includes('workingDirty=true'),'mode changes must be tracked as user edits');
});
test('New slots persist editable zero order count without changing unknown entries',()=>{
 const page=app.slice(app.indexOf('function form('),app.indexOf('function dayCaption(')>app.indexOf('function form(')?app.indexOf('function dayCaption('):undefined);
 assert.ok(page.includes("const orderValue = original ? val('dailyOrders') : '0';"));
 assert.ok(page.includes("field('dailyOrders', carried ? 'Заказы за интервал' : 'Заказы за слот', orderValue"));
 assert.ok(page.includes("if (ordersInput.value === '0') ordersInput.select();"));
 assert.ok(page.includes("note: carried ? 'Количество между записями' : 'По умолчанию 0. Введите фактическое число; очистите поле, если количество неизвестно.'"));
 assert.ok(page.includes("input.id === 'dailyOrders' ? ''"));
 assert.ok(core.includes("dailyOrders: ordersMissing ? null : parseInteger(input.dailyOrders, 'Заказы за день')"));
 assert.match(css,/\.form-page \.field-box\{[^}]*min-height:54px/);
 assert.match(css,/\.form-page \.form-grid\{[^}]*align-items:start/);
 assert.match(css,/\.form-page \.slot-mode-options \[role="radio"\]/);
});


test('startup uses the approved system mark without a second native splash overlay',async()=>{
 const activity=await readFile(new URL('../android/src/ru/courier/finance/MainActivity.java',import.meta.url),'utf8');
 const splash=await readFile(new URL('../android/res/values-v31/styles.xml',import.meta.url),'utf8');
 assert.ok(!activity.includes('createLaunch('));
 assert.ok(!activity.includes('addView(launch'));
 assert.ok(splash.includes('@drawable/steady_income_mark'));
 assert.ok(!splash.includes('@drawable/launch_mark'));
});
