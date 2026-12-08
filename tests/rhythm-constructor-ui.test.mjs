import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import AxeBuilder from '@axe-core/playwright';
import { chromium, executablePath } from './browser-runtime.mjs';

const root=fileURLToPath(new URL('../web/',import.meta.url)).replace(/\/$/,'');
const output=fileURLToPath(new URL('../verification/rhythm-constructor/',import.meta.url));
const types={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.ttf':'font/ttf'};

test('Home constructor stays virtual, recalculates live, and leaves Fact and navigation intact',async()=>{
  const server=createServer(async(req,res)=>{
    try{
      const pathname=new URL(req.url,'http://local').pathname;
      const path=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
      if(!path.startsWith(root+sep))throw new Error('Outside web root');
      res.setHeader('content-type',types[extname(path)]||'application/octet-stream');
      res.end(await readFile(path));
    }catch{res.writeHead(404);res.end('Not found');}
  }).listen(0,'127.0.0.1');
  await once(server,'listening');
  let browser;
  try{
    await mkdir(output,{recursive:true});
    browser=await chromium.launch({executablePath,args:['--no-sandbox','--disable-dev-shm-usage']});
    const context=await browser.newContext({viewport:{width:390,height:844},timezoneId:'Europe/Moscow',locale:'ru-RU',hasTouch:true});
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('https://**',route=>route.abort());
    await page.clock.setFixedTime(new Date('2026-12-07T12:00:00Z'));
    const fixture={schemaVersion:6,settings:{theme:'dark',paymentRules:[{effectivePeriodStart:'2026-11-27',hourlyRate:440,basePace:2.1,premiumPace:3,paceBonusPercent:5,cycleBonusPercent:5}]},closures:{},entries:[
      {id:'base-slot',date:'2026-12-07',dailyHours:10,dailyOrders:22,reward:0,tips:0,separateBonus:0,tax:0,parkCommission:0}
    ]};
    await page.addInitScript(value=>localStorage.setItem('courier-finance-v1',JSON.stringify(value)),fixture);
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.locator('#homeFocus').waitFor();
    await page.evaluate(()=>document.fonts.ready);
    assert.equal(await page.locator('#bottomNav button').count(),5);
    assert.equal(await page.locator('#rhythmFact').getAttribute('aria-pressed'),'true');
    const calendarColor=await page.locator('.period-calendar-icon svg').evaluate(el=>getComputedStyle(el).color);
    const selectedModeColor=await page.locator('#rhythmFact').evaluate(el=>getComputedStyle(el).backgroundColor);
    assert.equal(calendarColor,selectedModeColor,'period calendar SVG should use the Shift Control orange accent');
    const rhythmSurface=await page.locator('#homeDeck .home-focus').evaluate(el=>getComputedStyle(el).backgroundColor);
    const factSlotTargets=await page.locator('#paceSlotLess,#paceSlotHours,#paceSlotMore').evaluateAll(elements=>elements.map(el=>{
      const rect=el.getBoundingClientRect();
      return {id:el.id,width:rect.width,height:rect.height};
    }));
    assert.ok(factSlotTargets.every(target=>target.width>=48&&target.height>=48),`Fact slot controls must meet 48 CSS px: ${JSON.stringify(factSlotTargets)}`);
    await page.locator('#navForecast').click();
    await page.locator('#app.forecast-page .forecast-simple-plan').waitFor();
    const forecastPlanSurface=await page.locator('#app.forecast-page .forecast-simple-plan').evaluate(el=>getComputedStyle(el).backgroundColor);
    const forecastResultSurface=await page.locator('#app.forecast-page .forecast-simple-hero').evaluate(el=>getComputedStyle(el).backgroundColor);
    assert.equal(forecastPlanSurface,rhythmSurface,'Forecast plan should use the same card surface as Home rhythm');
    assert.equal(forecastResultSurface,rhythmSurface,'Forecast result should use the same card surface as Home rhythm');
    const forecastTargets=await page.evaluate(()=>({back:document.querySelector('#app.forecast-page .page-heading .back').getBoundingClientRect().height,theme:document.querySelector('#app.forecast-page .page-heading .theme-toggle').getBoundingClientRect().height,slider:document.querySelector('#todaySlotHoursSlider').getBoundingClientRect().height}));
    assert.ok(forecastTargets.back>=48&&forecastTargets.theme>=48&&forecastTargets.slider>=48,`Forecast touch targets must be at least 48 CSS px: ${JSON.stringify(forecastTargets)}`);
    await page.screenshot({path:resolve(output,'390-forecast-cards.png'),fullPage:true});
    await page.locator('#navSummary').click();
    await page.locator('#homeFocus').waitFor();
    await page.screenshot({path:resolve(output,'390-fact.png'),fullPage:true});

    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('courier-finance-v1')));
    const savedFacts=JSON.stringify(saved.entries), savedSettings=JSON.stringify(saved.settings), savedClosures=JSON.stringify(saved.closures), savedForecast=JSON.stringify(saved.forecast);
    await page.getByRole('button',{name:'Конструктор'}).click();
    assert.equal(await page.locator('#rhythmConstructor').getAttribute('aria-pressed'),'true');
    assert.match(await page.locator('.simulation-banner').innerText(),/СИМУЛЯЦИЯ.*не изменяет фактические данные/);
    for (const width of [320,360,393,412,480]) {
      await page.setViewportSize({width,height:844});
      const targets=await page.locator('#simHoursLess,#simHours,#simHoursMore,#simOrdersLess,#simOrders,#simOrdersMore,#paceSlotLess,#paceSlotHours,#paceSlotMore').evaluateAll(elements=>elements.map(el=>{
        const rect=el.getBoundingClientRect();
        return {id:el.id,width:rect.width,height:rect.height,left:rect.left,right:rect.right};
      }));
      assert.ok(targets.every(target=>target.width>=48&&target.height>=48),`Constructor controls must meet 48 CSS px at ${width}px: ${JSON.stringify(targets)}`);
      assert.ok(targets.every(target=>target.left>=0&&target.right<=width),`Constructor controls must stay inside the viewport at ${width}px: ${JSON.stringify(targets)}`);
    }
    await page.setViewportSize({width:390,height:844});
    const constructorA11y=await new AxeBuilder({page}).analyze();
    assert.deepEqual(constructorA11y.violations.filter(issue=>['critical','serious'].includes(issue.impact)).map(issue=>issue.id),[],'Constructor must not introduce serious accessibility violations');
    assert.equal(await page.locator('#constructorPace strong').innerText(),'2,20');
    assert.equal(await page.locator('#constructorHours').innerText(),'10 ч');
    assert.equal(await page.locator('#constructorOrders').innerText(),'22');
    assert.equal(await page.locator('.constructor-metrics .norm-row svg').evaluate(el=>getComputedStyle(el).color),selectedModeColor,'above-target icon should keep the Home orange accent');
    assert.equal(await page.locator('#simHours').getAttribute('inputmode'),'text','HH:MM entry should expose a keyboard with the colon key');
    assert.equal(await page.locator('#simHours').getAttribute('placeholder'),'ЧЧ:ММ');
    assert.equal(await page.locator('#simHours').inputValue(),'0:00','hours control should start with zero added hours');
    assert.equal(await page.locator('#simOrders').inputValue(),'0','orders control should start with zero added orders');
    assert.equal(await page.locator('#paceSlotResult').innerText(),'8 заказов',JSON.stringify(await page.locator('#paceSlotHours').evaluate(el=>({value:el.value,duration:document.querySelector('#paceSlotDuration')?.textContent}))));
    assert.equal(await page.locator('#paceSlotFactResult').innerText(),'9 заказов');
    assert.equal(await page.locator('#paceSlotIdle').innerText(),'28 мин');
    await page.getByRole('button',{name:'Увеличить на 30 минут'}).click();
    assert.equal(await page.locator('#paceSlotHours').inputValue(),'4.5');
    assert.equal(await page.locator('#paceSlotResult').innerText(),'9 заказов');
    assert.equal(await page.locator('#paceSlotFactResult').innerText(),'10 заказов');
    await page.getByRole('button',{name:'Уменьшить на 30 минут'}).click();
    assert.equal(await page.locator('#paceSlotHours').inputValue(),'4');
    await page.locator('#simHours').scrollIntoViewIfNeeded();
    await page.screenshot({path:resolve(output,'390-constructor.png')});
    await page.locator('#simHours').fill('12:00');
    await page.locator('#simOrders').fill('3');
    assert.equal(await page.locator('#constructorHours').innerText(),'22 ч','12 added hours must be added to the 10 factual hours');
    assert.equal(await page.locator('#constructorOrders').innerText(),'25','three added orders must be added to the 22 factual orders');
    assert.match(await page.locator('#simHoursHelp').innerText(),/Факт 10 ч.*добавка.*12 ч.*22 ч/);
    assert.match(await page.locator('#simOrdersHelp').innerText(),/Факт 22.*добавка 3 = 25/);
    await page.getByRole('button',{name:'Сбросить добавки'}).click();
    assert.equal(await page.locator('#simHours').inputValue(),'0:00');
    assert.equal(await page.locator('#simOrders').inputValue(),'0');
    await page.locator('#simHours').fill('0:06');
    await page.locator('#simOrders').fill('1');
    assert.equal(await page.locator('.constructor-metrics .norm-row').getAttribute('data-state'),'above');
    assert.equal((await page.locator('.constructor-metrics .norm-row').innerText()).split('\n')[0],'Сверх нормы');
    await page.getByRole('button',{name:'Сбросить добавки'}).click();
    await page.locator('#simHours').scrollIntoViewIfNeeded();
    const headingGeometry=await page.locator('.constructor-input-row').first().evaluate(row=>{
      const label=row.querySelector('label').getBoundingClientRect(), step=row.querySelector('.constructor-input-heading span').getBoundingClientRect();
      return {labelBottom:label.bottom,stepTop:step.top};
    });
    assert.ok(headingGeometry.labelBottom<=headingGeometry.stepTop,'hour label and step hint should not overlap');
    await page.screenshot({path:resolve(output,'390-constructor-controls.png')});

    await page.getByRole('button',{name:'Увеличить добавочные часы на 30 минут'}).click();
    assert.equal(await page.locator('#simHours').inputValue(),'0:30');
    assert.equal(await page.locator('#constructorHours').innerText(),'10 ч 30 мин');
    assert.equal(await page.locator('#constructorAdditionalOrders').innerText(),'Для цели периода нужно ещё 1 заказ');
    await page.locator('#simHours').fill('0:20');
    assert.equal(await page.locator('#constructorHours').innerText(),'10 ч 20 мин');
    await page.locator('#simOrders').fill('1');
    assert.equal(await page.locator('#constructorOrders').innerText(),'23');
    assert.match(await page.locator('#simHoursHelp').innerText(),/добавка.*20 мин/);
    await page.getByRole('button',{name:'Сбросить добавки'}).click();
    assert.equal(await page.locator('#simHours').inputValue(),'0:00');
    assert.equal(await page.locator('#simOrders').inputValue(),'0');

    await page.locator('#simHours').fill('0');
    await page.locator('#simOrders').fill('0');
    await page.getByRole('button',{name:'Уменьшить добавочные часы на 30 минут'}).click();
    await page.getByRole('button',{name:'Уменьшить добавочные заказы на 1'}).click();
    assert.equal(await page.locator('#simHours').inputValue(),'0:00');
    assert.equal(await page.locator('#simOrders').inputValue(),'0');
    assert.equal(await page.locator('#constructorPace strong').innerText(),'2,20');
    assert.equal(await page.locator('#constructorHours').innerText(),'10 ч');
    assert.equal(await page.locator('#constructorOrders').innerText(),'22');
    await page.getByRole('button',{name:'Сбросить добавки'}).click();

    await page.getByRole('button',{name:'Увеличить добавочные часы на 30 минут'}).click();
    await page.getByRole('button',{name:'Увеличить добавочные заказы на 1'}).click();
    await page.locator('#rhythmFact').click();
    assert.equal(await page.locator('#summaryHours').innerText(),'10 ч');
    assert.equal(await page.locator('#summaryOrders').innerText(),'22');
    await page.locator('#rhythmConstructor').click();
    assert.equal(await page.locator('#simHours').inputValue(),'0:30');
    assert.equal(await page.locator('#simOrders').inputValue(),'1');
    const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('courier-finance-v1')));
    assert.equal(JSON.stringify(after.entries),savedFacts,'constructor must not modify actual slots');
    assert.equal(JSON.stringify(after.settings),savedSettings,'constructor must not modify settings');
    assert.equal(JSON.stringify(after.closures),savedClosures,'constructor must not modify period closures');
    assert.equal(JSON.stringify(after.forecast),savedForecast,'constructor must not alter forecast history or calibration');

    await page.locator('#navAddSlot').click();
    await page.locator('#dailyHours').fill('1');
    await page.locator('#dailyOrders').fill('2');
    await page.locator('#reward').fill('0');
    await page.locator('#saveDay').click();
    await page.locator('#navSummary').click();
    assert.equal(await page.locator('#rhythmConstructor').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#constructorHours').innerText(),'11 ч 30 мин','new actual hours must refresh the base while preserving +30 virtual minutes');
    assert.equal(await page.locator('#constructorOrders').innerText(),'25','new actual orders must refresh the base while preserving +1 virtual order');
    await page.locator('#navSettings').click();
    assert.equal(await page.locator('label[for="hourlyRate"]').innerText(),'Ставка за час','Settings rate label should match the approved screen');
    const settingsThemeTarget=await page.locator('#app.settings-page>.page-heading .theme-toggle').evaluate(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height}));
    assert.ok(settingsThemeTarget.width>=48&&settingsThemeTarget.height>=48,`Settings theme target must be at least 48 CSS px: ${JSON.stringify(settingsThemeTarget)}`);
    await page.locator('#toast').waitFor({state:'hidden',timeout:5000});
    await page.screenshot({path:resolve(output,'390-settings.png'),fullPage:true});
    await page.locator('#basePace').fill('2.3');
    await page.locator('#savePaymentTerms').click();
    await page.locator('#navSummary').click();
    assert.equal(await page.locator('#constructorAdditionalOrders').innerText(),'Для цели периода нужно ещё 2 заказа','constructor must follow the configured target after it changes');
    assert.deepEqual(errors,[]);
    await context.close();
  }finally{
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
  }
});
