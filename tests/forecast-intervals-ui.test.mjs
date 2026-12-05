import assert from 'node:assert/strict';import {createServer} from 'node:http';import {readFile,writeFile,mkdir} from 'node:fs/promises';import {fileURLToPath} from 'node:url';import {resolve,extname} from 'node:path';import { chromium, executablePath, waitForBrowserValue } from './browser-runtime.mjs';
import {emptyState,upsertEntry,calculate,periodFor} from '../web/core.mjs';import {saveDay,saveProfile,parseWindows,addDays} from '../web/forecast.mjs';
const root=fileURLToPath(new URL('../web/',import.meta.url)),out=fileURLToPath(new URL('../verification/1.7.4/',import.meta.url));await mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{try{const path=resolve(root,'.'+new URL(req.url,'http://local').pathname.replace(/^\/$/,'/index.html'));if(!path.startsWith(root))throw Error();res.writeHead(200,{'Content-Type':{'.mjs':'application/javascript','.css':'text/css','.html':'text/html'}[extname(path)]??'application/octet-stream'});res.end(await readFile(path));}catch{res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});const date='2026-10-24';
function fixture(theme){let s=emptyState();s.settings.theme=theme;s.settings.soundEnabled=false;s.settings.hapticsEnabled=false;s=upsertEntry(s,{date:addDays(date,-1),dailyHours:14,dailyOrders:27,reward:2400,tips:80,separateBonus:250});s.forecast=saveProfile(s.forecast,{effectiveFrom:addDays(date,-60),timezone:'Europe/Moscow',zone:'QA',outsidePayment:'UNKNOWN',week:Array.from({length:7},()=>({intervals:parseWindows('09:00–14:00;17:00–21:00'),accountedMin:null}))});for(let i=1;i<=48;i++){const day=addDays(date,-i);s.forecast=saveDay(s.forecast,{date:day,zone:'QA',orders:27,ordersConfirmed:true,precision:'intervals',intervals:parseWindows('09:00–14:00;17:00–21:00'),workConfirmed:true,orderEvidence:Array.from({length:27},(_,j)=>({id:day+'-'+j,acceptedMin:j<15?541+j*19:1021+(j-15)*19,deliveredMin:j<15?542+j*19:1022+(j-15)*19,confirmed:true}))});}s.forecast.profiles=[];s.forecast.location={source:'manual',timezone:'Europe/Moscow',weatherCity:'Тестовый город'};s.forecast.plans[date]={workingMin:1440,slotMin:1440,precision:'intervals',intervals:parseWindows('00:00–24:00')};return s;}
const read=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('qa-174'))),control=(page,id)=>page.locator(`[data-interval="${id}"]`);
async function windows(page,id,values){const c=control(page,id);let rows=c.locator('.interval-row');while(await rows.count()>values.length)await rows.last().locator('[data-remove]').click();while(await rows.count()<values.length)await c.locator('[data-add]').click();for(let i=0;i<values.length;i++){await rows.nth(i).locator('[data-start]').fill(values[i][0]);await rows.nth(i).locator('[data-end]').fill(values[i][1]);}}
const results=[];
try{for(const width of [360,390])for(const theme of ['light','dark']){
 const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,locale:'ru-RU',timezoneId:'Europe/Moscow'}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));const input=fixture(theme);
 await page.addInitScript(({s,date})=>{window.qaLong=[];new PerformanceObserver(list=>window.qaLong.push(...list.getEntries().map(e=>e.duration))).observe({type:'longtask',buffered:true});if(!localStorage.getItem('qa-174'))localStorage.setItem('qa-174',JSON.stringify(s));window.qaFail=false;window.CourierNative={readState:()=>localStorage.getItem('qa-174'),writeState:raw=>{if(window.qaFail){window.qaFail=false;return false;}localStorage.setItem('qa-174',raw);return true;},ready:()=>{},feedback:()=>{},applyTheme:()=>{},fetchWeather:(city,tz)=>setTimeout(()=>window.receiveWeather(JSON.stringify({provider:'Open-Meteo',requestedCity:city,city,timezone:tz,hourly:{time:[date+'T09:00',date+'T14:00',date+'T20:00'],temperature_2m:[5,6,7],weather_code:[1,2,61]}})),0)};},{s:input,date});
 page.setDefaultTimeout(7500); await page.clock.setFixedTime(new Date('2026-10-24T11:00:00Z'));
 await page.goto(`http://127.0.0.1:${server.address().port}`);await waitForBrowserValue(page,()=>JSON.parse(localStorage.getItem('qa-174')).forecast.trainedModel?.validation,undefined,{timeout:60000});await waitForBrowserValue(page,()=>document.querySelectorAll('.weather-mini[data-weather-code]').length===3&&document.querySelector('.header-weather').textContent.includes('5°'));
 const weather=await page.locator('.weather-mini').allTextContents();assert.equal(new Set(weather.map(v=>v.slice(0,-2))).size,3);assert.match(await page.locator('.weather-mini').nth(1).getAttribute('aria-label'),/Переменная облачность/);
 const prepared=await page.evaluate(async date=>{const f=await import('./forecast.mjs'),r=await import('./forecast-runtime.mjs'),s=JSON.parse(localStorage.getItem('qa-174'));return {value:f.predict(s.forecast,date).central,key:r.forecastKey(s.forecast),artifact:s.forecast.trainedModel.key,validation:f.backtest(s.forecast,date).n};},date);assert.ok(prepared.value!=null,'profileless imported history must produce a forecast');assert.equal(prepared.key,prepared.artifact);assert.ok(prepared.validation>0);const original=await read(page),money=calculate(original,periodFor(date).id),morning=original.forecast.snapshots.filter(s=>s.kind==='MORNING');assert.equal(morning.length,1);
 await page.locator('#navForecast').click();
 assert.equal(await page.locator('#todayWorkHours').inputValue(),'24');
 assert.equal(original.forecast.plans[date].intervals[0].end,1440);
 await page.locator('#todayWorkHours').fill('9');await page.locator('#todaySlotHours').fill('14');
 await page.locator('#navSummary').click();await page.locator('#navForecast').click();
 let saved=await read(page);assert.equal(saved.forecast.plans[date].workingMin,540);assert.equal(saved.forecast.plans[date].slotMin,840);
 assert.deepEqual(saved.forecast.days,original.forecast.days);assert.deepEqual(saved.forecast.snapshots.filter(x=>x.kind==='MORNING'),morning);assert.deepEqual(calculate(saved,periodFor(date).id),money);
 await page.reload();await page.locator('#navForecast').click();
 assert.equal(await page.locator('#todayWorkHours').inputValue(),'9');
 assert.equal(await page.locator('#todaySlotHours').inputValue(),'14');
 await context.setOffline(true);
 await page.locator('#todayWorkHours').fill('8');await page.locator('#navSummary').click();
 assert.equal((await read(page)).forecast.plans[date].workingMin,480);
 await context.setOffline(false);
 // Real working windows are edited with the slot, not the simple forecast.
 await page.locator('#navAddSlot').click();
 await page.locator('#dailyHours').fill('14');await page.locator('#dailyOrders').fill('0');await page.locator('#reward').fill('0');
 await page.locator('.slot-working summary').click();await page.locator('#slotWorkModeButton').click();
 await page.getByRole('radio',{name:'Интервалы С—До'}).click();
 const intervals=control(page,'slotWorkHours');
 await windows(page,'slotWorkHours',[['10:00','15:00'],['17:00','21:00']]);
 assert.match(await intervals.locator('output').innerText(),/9 ч/);
 await intervals.locator('[data-add]').click();
 const beforeInvalid=(await read(page)).entries;
 await page.locator('#saveDay').click();
 await page.locator('#formError').waitFor();
 assert.deepEqual((await read(page)).entries,beforeInvalid);
 await intervals.locator('.interval-row').last().locator('[data-remove]').click();
 await page.evaluate(()=>{window.qaFail=true;});
 await page.locator('#saveDay').click();
 assert.match(await page.locator('#formError').innerText(),/Не удалось сохранить/);
 assert.deepEqual((await read(page)).entries,beforeInvalid);
 await page.locator('#saveDay').click();
 await page.locator('#homeDeck').waitFor();saved=await read(page);
 assert.equal(saved.forecast.days[date].workingMin,540);
 assert.deepEqual(saved.forecast.days[date].intervals.filter(i=>i.state==='WORK').map(i=>[i.start,i.end]),[[600,900],[1020,1260]]);
 assert.deepEqual(saved.forecast.days[addDays(date,-1)],original.forecast.days[addDays(date,-1)]);
 assert.deepEqual(saved.forecast.snapshots.filter(x=>x.kind==='MORNING'),morning);
 await page.reload();await page.locator('#navAddSlot').click();await page.locator('.slot-working summary').click();
 assert.equal(await control(page,'slotWorkHours').locator('[data-start]').first().inputValue(),'10:00');
 const diag=await page.evaluate(async()=>{const m=await import('./forecast-count.mjs');return m.countDiagnostics();});assert.equal(diag.fitRuns,0,'UI thread must never fit coefficients');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);await page.screenshot({path:`${out}/Work-windows-${width}-${theme}.png`,fullPage:false});const long=await page.evaluate(()=>Math.max(0,...window.qaLong));assert.ok(long<300,`long main task ${long}ms`);results.push({width,theme,mainThreadFitRuns:diag.fitRuns,maxMainTaskMs:long,result:'PASS'});await context.close();
}
await writeFile(`${out}/ui-results.json`,JSON.stringify({result:'PASS',androidRuntimeTested:false,history:{days:48,events:1296},contexts:results},null,2));console.log(`PASS ${results.length}/4: real model worker, intervals, weather, persistence and persistent work windows`);
}finally{await browser.close();server.close();}
