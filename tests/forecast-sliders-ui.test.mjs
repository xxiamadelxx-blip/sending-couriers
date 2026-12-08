import assert from 'node:assert/strict';
import {createServer} from 'node:http';import {readFile,writeFile,mkdir} from 'node:fs/promises';import {fileURLToPath} from 'node:url';import {resolve,extname} from 'node:path';import { chromium, executablePath, waitForBrowserValue } from './browser-runtime.mjs';
import {emptyState,upsertEntry,calculate,periodFor} from '../web/core.mjs';
import {saveDay,saveProfile,parseWindows,addDays, weekPlan} from '../web/forecast.mjs';
const root=fileURLToPath(new URL('../web/',import.meta.url)),out=fileURLToPath(new URL('../verification/1.7.3/',import.meta.url));await mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{try{const path=resolve(root,'.'+new URL(req.url,'http://local').pathname.replace(/^\/$/,'/index.html'));if(!path.startsWith(root))throw Error();const body=await readFile(path);res.writeHead(200,{'Content-Type':{'.mjs':'application/javascript','.css':'text/css','.html':'text/html'}[extname(path)]??'application/octet-stream'});res.end(body);}catch{if(!res.headersSent)res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const date='2026-10-24';
function fixture(theme){let s=emptyState();s.settings.theme=theme;s.settings.soundEnabled=false;s.settings.hapticsEnabled=false;s=upsertEntry(s,{date:addDays(date,-1),dailyHours:14,dailyOrders:27,reward:2400,tips:80,separateBonus:250});s.forecast=saveProfile(s.forecast,{effectiveFrom:addDays(date,-60),timezone:'Europe/Moscow',zone:'QA',outsidePayment:'UNKNOWN',week:Array.from({length:7},()=>({intervals:parseWindows('09:00–14:00;17:00–21:00'),accountedMin:null}))});for(let i=1;i<=28;i++)s.forecast=saveDay(s.forecast,{date:addDays(date,-i),orders:27,ordersConfirmed:true,workingMin:540,workConfirmed:true,precision:'total',completed:true});return s;}
const read=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('qa-sliders'))),minutes=async(page,id)=>{const raw=await page.locator('#'+id).inputValue();return raw===''?null:Number(raw.replace(',','.'))*60;};
async function set(page,id,value){await page.locator('#'+id).fill(String(value));}
async function layout(page){assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);const bad=await page.locator('[data-duration]').evaluateAll(nodes=>nodes.filter(n=>n.getBoundingClientRect().width>0).flatMap(n=>[...n.querySelectorAll('input,button')]).filter(n=>{const r=n.getBoundingClientRect();return r.width<36||r.left<0||r.right>innerWidth+1;}).map(n=>n.id));assert.deepEqual(bad,[]);}
const runs=[];
try{for(const width of [360,390])for(const theme of ['light','dark']){
 const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,locale:'ru-RU',timezoneId:'Europe/Moscow'}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(s=>{if(!localStorage.getItem('qa-sliders'))localStorage.setItem('qa-sliders',JSON.stringify(s));window.qaFailSave=false;window.CourierNative={readState:()=>localStorage.getItem('qa-sliders'),writeState:raw=>{if(window.qaFailSave){window.qaFailSave=false;return false;}localStorage.setItem('qa-sliders',raw);return true;},ready:()=>{},feedback:()=>{},applyTheme:()=>{}};},fixture(theme));
 page.setDefaultTimeout(7500); await page.clock.setFixedTime(new Date('2026-10-24T11:00:00Z'));
 await page.goto(`http://127.0.0.1:${server.address().port}`);await page.locator('#navForecast').click();
 const original=await read(page),morning=original.forecast.snapshots.filter(s=>s.kind==='MORNING'),moneyBefore=calculate(original,periodFor(date).id);
 assert.equal(await page.locator('#todaySlotHoursSlider').getAttribute('step'),'30');assert.equal(await page.locator('#todayWorkHoursSlider').getAttribute('step'),'30');
 await set(page,'todaySlotHours',14);await set(page,'todayWorkHours',9);
 await waitForBrowserValue(page,()=>document.querySelector('#simpleCount')?.textContent.includes('27'));
 const result=await page.locator('#simpleCount').innerText();
 await set(page,'todaySlotHours',9);assert.equal(await page.locator('#simpleCount').innerText(),result);
 await set(page,'todaySlotHours',14);
 const control=page.locator('[data-duration="todayWorkHours"]');await control.locator('[data-duration-step="1"]').click();assert.equal(await minutes(page,'todayWorkHours'),570);await control.locator('[data-duration-step="-1"]').click();assert.equal(await minutes(page,'todayWorkHours'),540);
 const slider=page.locator('#todayWorkHoursSlider');await slider.scrollIntoViewIfNeeded();let box=await slider.boundingBox(),y=box.y+box.height/2,x=box.x+17+(box.width-34)*540/1440;
 await page.mouse.click(box.x+box.width-3,y);assert.equal(await minutes(page,'todayWorkHours'),540);
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+9,y);assert.equal(await minutes(page,'todayWorkHours'),540);await page.mouse.move(x+20,y);assert.equal(await minutes(page,'todayWorkHours'),600);await page.mouse.up();
 // Cancellation restores the value at gesture start rather than leaving a stray step.
 box=await slider.boundingBox();x=box.x+17+(box.width-34)*600/1440;y=box.y+box.height/2;await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+10,y);await slider.dispatchEvent('pointercancel',{pointerId:1});await page.mouse.up();assert.equal(await minutes(page,'todayWorkHours'),600);
 // A vertical gesture over the thumb must not change duration.
 box=await slider.boundingBox();x=box.x+17+(box.width-34)*600/1440;y=box.y+box.height/2;const cdp=await context.newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+2,y:y-65}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});assert.equal(await minutes(page,'todayWorkHours'),600);await cdp.detach();
 await page.locator('#navSummary').click();await page.locator('#navForecast').click();
 const confirmed=await read(page);
 await set(page,'todayWorkHours','9,25');
 await page.evaluate(()=>{window.qaFailSave=true;});
 await page.locator('#navSummary').click();
 assert.equal(await page.locator('#forecastError').isVisible(),true);assert.equal(await minutes(page,'todayWorkHours'),555);
 assert.deepEqual((await read(page)).forecast.plans,confirmed.forecast.plans);
 await page.locator('#navSummary').click();await page.locator('#navForecast').click();
 let saved=await read(page);assert.equal(saved.forecast.plans[date].workingMin,555);assert.equal(saved.forecast.plans[date].slotMin,840);
 assert.deepEqual(saved.forecast.days,original.forecast.days);assert.deepEqual(saved.forecast.snapshots.filter(x=>x.kind==='MORNING'),morning);assert.deepEqual(calculate(saved,periodFor(date).id),moneyBefore);
 await page.reload();await page.locator('#navForecast').click();
 assert.equal(await minutes(page,'todayWorkHours'),555);assert.equal(await minutes(page,'todaySlotHours'),840);
 await set(page,'todaySlotHours','');await page.locator('#navSummary').click();
 assert.match(await page.locator('#forecastError').innerText(),/Укажите длительность/);
 assert.deepEqual((await read(page)).forecast.plans,saved.forecast.plans);
 await set(page,'todaySlotHours','14');await page.locator('#navSummary').click();await page.locator('#navForecast').click();
 await layout(page);assert.ok((await page.locator('#todaySlotHours').boundingBox()).width<=90);await page.screenshot({path:`${out}/Sliders-Today-${width}-${theme}.png`,fullPage:false});
 assert.equal(await page.locator('[data-tab="week"],#editToday').count(),0);
 // The advanced Week UI is not public; verify zero and unknown separately in its retained model.
 const overrides={[addDays(date,1)]:{workingMin:360,slotMin:600,precision:'total',intervals:[]},[addDays(date,2)]:{workingMin:0,slotMin:0,precision:'total',intervals:[],rest:true},[addDays(date,3)]:{workingMin:null,slotMin:840,precision:'unknown',intervals:[]}};
 const week=weekPlan(saved.forecast,date,overrides);
 assert.equal(week.days[1].workingMin,360);assert.equal(week.days[2].forecast.central,0);
 assert.equal(week.days[3].workingMin,null);assert.equal(week.days[3].forecast.central,null);
 await page.locator('.forecast-tools [data-tab="accuracy"]').click();
 await page.getByText('Текущая модель',{exact:true}).waitFor();
 assert.match(await page.locator('#app').innerText(),/local-hourly-7/);
 assert.equal(await page.locator('#exportForecastJournal').count(),1);
 assert.deepEqual(errors,[]);runs.push({width,theme,result:'PASS',checks:['independent-14/9','30-minute-buttons','30-minute-detents','track-does-not-jump','pointer-cancel-rollback','vertical-touch-no-change','save-failure-retry','morning-and-facts-immutable','blank-slot-rejected','reload','weekly-model-zero-and-unknown','production-model-diagnostic-and-json-export']});await context.close();
}
await writeFile(`${out}/slider-results.json`,JSON.stringify({result:'PASS',androidRuntimeTested:false,contexts:runs},null,2));console.log(`PASS ${runs.length}/4 slider workflows: 360/390, both themes`);
}finally{await browser.close();server.close();}
