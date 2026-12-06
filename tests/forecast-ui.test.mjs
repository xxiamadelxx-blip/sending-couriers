import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,extname} from 'node:path';
import { chromium, executablePath, waitForBrowserValue } from './browser-runtime.mjs';
import {emptyState,upsertEntry,calculate} from '../web/core.mjs';
import {emptyForecast,saveProfile,saveDay,parseWindows,addDays} from '../web/forecast.mjs';
const root=fileURLToPath(new URL('../web/',import.meta.url)),out=fileURLToPath(new URL('../verification/1.7.1/',import.meta.url));await mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{try{const p=resolve(root,'.'+new URL(req.url,'http://local').pathname.replace(/^\/$/,'/index.html'));if(!p.startsWith(root))throw Error();res.writeHead(200,{'Content-Type':{'.mjs':'application/javascript','.css':'text/css','.html':'text/html'}[extname(p)]??'application/octet-stream'});res.end(await readFile(p));}catch{res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const nowDate='2026-10-24';
function fixture(theme='dark') {
 let state=emptyState();state.settings.theme=theme;state.settings.soundEnabled=false;state.settings.hapticsEnabled=false;
 state=upsertEntry(state,{date:nowDate,dailyHours:14,dailyOrders:27,reward:2400,tips:80});
 let f=saveProfile(emptyForecast(),{effectiveFrom:addDays(nowDate,-60),timezone:'Europe/Moscow',zone:'Тестовый район',outsidePayment:'UNKNOWN',week:Array.from({length:7},()=>({intervals:parseWindows('09:00–14:00;17:00–21:00'),accountedMin:840}))});
 for(let i=1;i<=35;i++) f=saveDay(f,{date:addDays(nowDate,-i),orders:27+i%4,ordersConfirmed:true,workingMin:540,workConfirmed:true,precision:'total'});
 state.forecast=f;return state;
}
const results=[];
async function layout(page,name,width,theme) {
 const bad=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth>innerWidth,boxes:[...document.querySelectorAll('main input,main button,main select,main h1')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.height&&(r.left< -1||r.right>innerWidth+1);}).map(e=>e.id||e.tagName)}));
 assert.deepEqual(bad,{scroll:false,boxes:[]},name);await page.screenshot({path:`${out}/forecast-${name}-${width}-${theme}.png`,fullPage:true});
}
try {
 for(const width of [360,390])for(const theme of ['dark','light']) {
  const ctx=await browser.newContext({viewport:{width,height:820},locale:'ru-RU',timezoneId:'Europe/Moscow',hasTouch:true,isMobile:true});const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));const initial=fixture(theme),financeBefore=calculate(initial,initial.entries[0].periodId);
  page.setDefaultTimeout(7500); await page.clock.setFixedTime(new Date('2026-10-24T11:00:00Z'));
  await page.addInitScript(s=>localStorage.getItem('courier-finance-v1')||localStorage.setItem('courier-finance-v1',JSON.stringify(s)),initial);
  await page.goto(url);await page.locator('#navForecast').click();await layout(page,'today',width,theme);
  await waitForBrowserValue(page,()=>/\d/.test(document.querySelector('#simpleCount')?.textContent??'')&&!document.querySelector('#simpleCount').hidden);
  assert.equal(await page.locator('#simpleRange').getAttribute('role'),'status');
  const details=page.locator('.forecast-range-help');
  await details.locator('summary').click();
  assert.equal(await details.getAttribute('open'),'');
  const inside=await details.locator('p').evaluate(p=>{
   const card=p.closest('.forecast-simple-hero').getBoundingClientRect();
   const box=p.getBoundingClientRect();
   return box.width>0&&box.height>0&&box.left>=card.left&&box.right<=card.right&&box.bottom<card.bottom;
  });
  assert.equal(inside,true,'opened forecast help must take up space inside its card');
  await details.locator('summary').click();
  assert.equal(await details.getAttribute('open'),null);

  assert.match(await page.locator('main').innerText(),/План смены/);
  const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('courier-finance-v1')));
  const before=await read(),morning=before.forecast.snapshots.filter(x=>x.kind==='MORNING');
  await page.locator('#todayWorkHours').fill('9');
  await page.locator('#todaySlotHours').fill('14');
  await page.locator('#themeToggle').click();
  assert.equal(await page.locator('#todayWorkHours').inputValue(),'9');
  assert.equal(await page.locator('html').getAttribute('data-theme'),theme==='dark'?'light':'dark');
  await page.locator('#navSummary').click();await page.locator('#navForecast').click();
  let saved=await read();assert.equal(saved.forecast.plans[nowDate].workingMin,540);assert.equal(saved.forecast.plans[nowDate].slotMin,840);
  assert.deepEqual(calculate(saved,initial.entries[0].periodId),financeBefore);
  assert.deepEqual(saved.entries,before.entries);assert.deepEqual(saved.forecast.snapshots.filter(x=>x.kind==='MORNING'),morning);
  const model=await page.evaluate(async date=>{
   const f=await import('./forecast.mjs'),state=JSON.parse(localStorage.getItem('courier-finance-v1'));
   const next=f.addDays(date,1),forecast=state.forecast;
   const scenario=f.saveScenario(forecast,'QA',next,{[next]:{workingMin:300,slotMin:840,precision:'total',intervals:[]}});
   const profile=f.saveProfile(forecast,{...forecast.profiles.at(-1),effectiveFrom:next,zone:'Другой район'});
   return {scenario:scenario.scenarios.at(-1),scenarioDays:scenario.days,profile:profile.profiles.at(-1),profileDays:profile.days,accuracy:f.backtest(forecast,date)};
  },nowDate);
  assert.equal(model.scenario.name,'QA');assert.deepEqual(model.scenarioDays,saved.forecast.days);
  assert.equal(model.profile.zone,'Другой район');assert.deepEqual(model.profileDays,saved.forecast.days);
  assert.ok(model.accuracy.n>0);
  assert.equal(await page.locator('.forecast-tabs,[data-tab="data"],#editProfile').count(),0);
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.locator('#importForecast').click()]);
  await chooser.setFiles({ name:'history.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'forecast-history-1',days:[{date:'2026-01-15',orders:10,ordersConfirmed:true,workingMin:null,precision:'unknown'}]}))});
  await waitForBrowserValue(page,()=>JSON.parse(localStorage.getItem('courier-finance-v1')).forecast.days['2026-01-15']?.orders===10);
  saved=await read();assert.equal(saved.forecast.days['2026-01-15'].workingMin,null);assert.deepEqual(saved.entries,before.entries);
  await page.reload();await page.locator('#navForecast').click();saved=await read();
  assert.equal(await page.locator('#todayWorkHours').inputValue(),'9');assert.equal(await page.locator('#todaySlotHours').inputValue(),'14');
  assert.deepEqual(saved.forecast.snapshots.filter(x=>x.kind==='MORNING'),morning);
  assert.deepEqual(saved.forecast.profiles,before.forecast.profiles);assert.deepEqual(errors,[]);
  results.push({width,theme,result:'PASS',flows:['14h-slot-9h-work','public-forecast','week-scenario-model','backtest-model','JSON-file-import','profile-model','theme-draft','reload']});await ctx.close();

 }
 // Empty install has no personal history and remains usable offline without a profile.
 const ctx=await browser.newContext({viewport:{width:360,height:800}}),page=await ctx.newPage();
 let coldWorkerRequests=0;
 await page.route('**/forecast-worker-bundle.js',route=>{coldWorkerRequests++;return route.abort();});
 await page.goto(url);await ctx.setOffline(true);await page.locator('#navForecast').click();
 assert.equal(await page.locator('#forecastPlanTitle').isVisible(),true);assert.equal(await page.locator('#setupProfile').count(),0);
 assert.equal(await page.locator('#simpleCount').isVisible(),false);assert.match(await page.locator('#simpleRange').innerText(),/мало данных/);assert.equal(coldWorkerRequests,0);await ctx.close();

 await writeFile(`${out}/forecast-ui-results.json`,JSON.stringify({result:'PASS',androidRuntimeTested:false,results},null,2));console.log(`PASS: ${results.length} forecast UI runs at 360/390 in both themes; offline startup, immutable morning, plans, import, theme, reload`);
}finally{await browser.close();server.close();}
