import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {periodNormStatus} from '../web/forecast-ui.mjs';

const forecast=await readFile(new URL('../web/forecast-ui.mjs',import.meta.url),'utf8');
const css=await readFile(new URL('../web/style.css',import.meta.url),'utf8');
const duration=await readFile(new URL('../web/duration-control.mjs',import.meta.url),'utf8');
const app=await readFile(new URL('../web/app.mjs',import.meta.url),'utf8');

test('approved Forecast visual: two existing persisted time controls and real unknown state',()=>{
  const simple=forecast.slice(forecast.indexOf('function simpleView(ctx)'),forecast.indexOf('function todayView(ctx)'));
  const preview=forecast.slice(forecast.indexOf('function refreshSimpleForecastPreview(ctx,date,read)'),forecast.indexOf('function simpleView(ctx)'));
  assert.match(simple,/durationField\('todayWorkHours','Активные часы',work,'',30\)/);
  assert.match(simple,/durationField\('todaySlotHours','Полный слот',slot,'',30\)/);
  assert.match(simple,/refreshSimpleForecastPreview\(ctx,date,read\)/);
  assert.match(simple,/saveForecastHours\(data\(\),date,pair\.slotMin,pair\.workingMin\)/);
  assert.match(simple,/class="forecast-band forecast-insufficient"/);
  assert.match(simple,/id="simpleCount"/);
  assert.match(simple,/id="simpleRange"/);
  assert.match(simple,/Активное время — работа\. Полный слот включает простой\./);
  assert.match(simple,/Прогноз заказов/);
  assert.match(simple,/По активным часам/);
  assert.match(simple,/Темп активного времени/);
  assert.match(simple,/class="forecast-facts-grid"/);
  assert.match(simple,/class="forecast-fact-card"/);
  assert.ok(simple.indexOf('class="detail-card forecast-simple-plan"')<simple.indexOf('class="detail-card forecast-simple-hero"'),'Time controls precede the forecast result');
  assert.match(preview,/result\.central==null/);
  assert.match(preview,/result\.preparing/);
  assert.match(preview,/result\.lower/);
  assert.match(preview,/result\.upper/);
});

test('Forecast sliders move by 30 minutes while exact numeric entry remains available',()=>{
  const simple=forecast.slice(forecast.indexOf('function simpleView(ctx)'),forecast.indexOf('function todayView(ctx)'));
  assert.match(duration,/step="\$\{stepMinutes\}"/);
  assert.match(simple,/durationField\('todaySlotHours','Полный слот',slot,'',30\)/);
  assert.match(simple,/durationField\('todayWorkHours','Активные часы',work,'',30\)/);
  assert.match(duration,/const sync=\(\)=>syncDuration\(root,id\)/);
  assert.match(duration,/--duration-fill/);
  assert.match(css,/\.forecast-page \.forecast-simple-plan \.duration-slider::-webkit-slider-runnable-track/);
  assert.match(css,/var\(--duration-fill/);
});

test('approved Forecast excludes navigation redesign; preserves actual five actions and the plus',()=>{
  for(const key of ["['summary','Главная'","['period','Период'","['forecast','Прогноз'","['settings','Настройки'"])assert.ok(app.includes(key),key);
  assert.ok(app.includes("['add','Добавить слот','plus','navAddSlot']"));
  assert.match(css,/\.bottom-nav \.nav-add\{[\s\S]*?background:var\(--accent\)/);
  assert.match(css,/\.bottom-nav \.nav-add\{[^}]*border-radius:50%/);
});

test('approved Settings direction uses compact control rows and keeps tariff behavior wired',()=>{
  const section=app.slice(app.indexOf('function settings()'),app.indexOf('\nfunction field('));
  for(const token of ['settings-control-row settings-date-row',
    'id="paymentPeriod"','settingsValueControl(\'hourlyRate\'','settingsValueControl(\'basePace\'',
    'class="payment-more"','Сохранить условия','История условий','class="settings-theme-row"',
    'settings-feedback','id="soundEnabled"','id="hapticsEnabled"','id="feedbackTest"'])
    assert.ok(section.includes(token),`Settings design must retain ${token}`);
  assert.match(app,/class="settings-control-row settings-value-row"/,'Editable tariff rows use the compact field treatment');
  assert.match(section,/bottomNav\('settings'\)/,'Settings must keep the existing bottom navigation');
  assert.match(section,/applyPaymentTermsFromDate\(state,rule\)/,'The save action still persists tariff rules');
  assert.match(section,/updateSettings\(state, \{ \[key\]: event\.target\.checked \}\)/,'Sound and haptic controls stay functional');
  assert.match(css,/#app\.settings-page \.settings-control-row\s*\{[^}]*min-height:\s*56px/);
  assert.match(css,/#app\.settings-page \.settings-control-value input#hourlyRate\s*\{[^}]*color:var\(--gold\)/,'Rate emphasis stays on the value, not an orange frame');
});

test('approved Forecast direction has modest two-slider controls and the agreed section order',()=>{
  const simple=forecast.slice(forecast.indexOf('function simpleMarkup('),forecast.indexOf('\nexport function simpleForecastPlan'));
  for(const token of ['План смены','todayWorkHours','todaySlotHours','forecast-result-row','simpleCount',
    'simpleRange','simpleVideoReceiptMarkup(f,receipt)','forecast-facts-grid','period-norm-card','importForecast','importForecastVideo'])
    assert.ok(simple.includes(token),`Forecast design must retain ${token}`);
  assert.ok(simple.indexOf('class="detail-card forecast-simple-plan"')<simple.indexOf('class="detail-card forecast-simple-hero"'));
  assert.ok(simple.indexOf('class="forecast-simple-hero"')<simple.indexOf('simpleVideoReceiptMarkup'));
  assert.ok(simple.indexOf('simpleVideoReceiptMarkup')<simple.indexOf('class="forecast-facts"'));
  assert.ok(simple.indexOf('class="forecast-facts"')<simple.indexOf('class="detail-card period-norm-card"'));
  assert.match(css,/#app\.forecast-page \.forecast-simple-plan \.duration-track button\s*\{[^}]*min-height:\s*48px/);
  assert.match(css,/#app\.forecast-page \.forecast-simple-plan \.duration-slider::-webkit-slider-runnable-track\s*\{[^}]*height:\s*4px/);
  assert.match(css,/#app\.forecast-page \.forecast-simple-plan \.duration-value input\s*\{[^}]*font-size:\s*16px/);
  assert.match(css,/#app\.forecast-page \.forecast-result-row \.forecast-number\s*\{[^}]*font-size:\s*clamp\(/);
  assert.match(app,/bottomNav\('forecast'\)/,'Forecast must keep the existing bottom navigation');
});

test('Forecast import actions retain a 48dp touch target',()=>{
  assert.match(css,/#app\.forecast-page \.forecast-import-button\s*\{[^}]*min-height:\s*48px/);
});

test('period goal reports actual surplus orders instead of showing zero orders to norm',()=>{
  assert.deepEqual(periodNormStatus({paymentConditions:{missingOrders:0},orders:212,requiredOrders:210}),
    {label:'Сверх нормы',orders:2,excess:true});
  assert.deepEqual(periodNormStatus({paymentConditions:{missingOrders:0},orders:210,requiredOrders:210}),
    {label:'Норма достигнута',orders:0,excess:false});
  assert.deepEqual(periodNormStatus({paymentConditions:{missingOrders:4},orders:206,requiredOrders:210}),
    {label:'До нормы',orders:4,excess:false});
  assert.deepEqual(periodNormStatus({paymentConditions:{missingOrders:null},orders:null,requiredOrders:null}),
    {label:null,orders:null,excess:false});
});
