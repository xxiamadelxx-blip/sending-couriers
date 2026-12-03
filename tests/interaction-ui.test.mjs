import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,extname} from 'node:path';
import { chromium, executablePath } from './browser-runtime.mjs';

const root=fileURLToPath(new URL('../web/',import.meta.url)),output=fileURLToPath(new URL('../verification/1.7.1/',import.meta.url));await mkdir(output,{recursive:true});
const server=createServer(async(req,res)=>{try {const p=resolve(root,'.'+new URL(req.url,'http://local').pathname.replace(/^\/$/,'/index.html'));if(!p.startsWith(root))throw Error();res.setHeader('Content-Type',{'.html':'text/html','.css':'text/css','.mjs':'text/javascript'}[extname(p)]||'application/octet-stream');res.end(await readFile(p));}catch{res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath,args:['--no-sandbox','--disable-dev-shm-usage']});
const fixture={schemaVersion:4,settings:{premiumCycleStart:'2026-10-02',soundEnabled:true,hapticsEnabled:true,topInsetExtraDp:48},closures:{},entries:[{id:'earned',date:'2026-10-16',dailyHours:10,dailyOrders:28,reward:1200,tips:10,separateBonus:50},{id:'rest',date:'2026-10-17',dailyHours:0,dailyOrders:0,reward:0,tips:0,separateBonus:0}]};
const results=[],compact=s=>s.replace(/\s/g,'');
try{
 for(const width of [360,390]){
  const context=await browser.newContext({viewport:{width,height:844},locale:'ru-RU',acceptDownloads:true});
  await context.addInitScript(data=>{window.__stored=JSON.stringify(data);window.__feedback=[];window.__insets=[];window.__writeOk=true;window.__exports=[];window.CourierNative={readState:()=>window.__stored,writeState:v=>{if(!window.__writeOk)return false;window.__stored=v;return true;},ready:()=>{},feedback:(...args)=>window.__feedback.push(args),configureInsets:x=>window.__insets.push(x),exportFile:(...args)=>window.__exports.push(args)};},fixture);
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(7500); await page.clock.setFixedTime(new Date('2026-10-24T11:00:00Z')); await page.goto(`http://127.0.0.1:${server.address().port}`);await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.locator('#bottomNav button').count(),5);assert.deepEqual(await page.evaluate(()=>window.__insets),[],'no manual inset sent to native');assert.deepEqual(await page.evaluate(()=>window.__feedback),[],'no startup sound');
  assert.equal(compact(await page.locator('#summaryGross').innerText()),'3660₽');assert.equal(compact(await page.locator('#summaryOwed').innerText()),'2410₽');
  assert.equal(compact(await page.locator('#summaryPacePremium').innerText()),'180₽');assert.equal(compact(await page.locator('#summaryCyclePremium').innerText()),'180₽');
  const layout=await page.evaluate(()=>{const gross=document.querySelector('#summaryGross'),pace=document.querySelector('#summaryPace'),exp=document.querySelector('#export').getBoundingClientRect();return {grossTop:gross.getBoundingClientRect().top,paceTop:pace.getBoundingClientRect().top,grossFont:parseFloat(getComputedStyle(gross.firstElementChild).fontSize),exportWidth:exp.width,exportHeight:exp.height,scroll:document.documentElement.scrollWidth,width:innerWidth};});
  assert.ok(layout.paceTop<layout.grossTop && layout.grossFont>=32,JSON.stringify(layout));assert.equal(layout.exportWidth,48);assert.equal(layout.exportHeight,48);assert.ok(layout.scroll<=layout.width);
  await page.screenshot({path:`${output}/overview-${width}.png`,fullPage:true});
  await page.locator('#export').click();await page.locator('#saveReport').click();await page.locator('#backupReport').click();await page.locator('#closeExport').click();assert.equal((await page.evaluate(()=>window.__exports)).length,2);
  await page.locator('#navSettings').click();assert.equal(await page.locator('#premiumCycleStart,#topInsetExtraDp').count(),0);assert.doesNotMatch(await page.locator('main').innerText(),/капсул|Начало первого цикла/);
  await page.locator('#soundEnabled').uncheck();await page.locator('#hapticsEnabled').uncheck();await page.locator('#feedbackTest').click();assert.deepEqual((await page.evaluate(()=>window.__feedback)).at(-1),['success',false,false]);
  await page.evaluate(()=>window.__writeOk=false);await page.locator('#soundEnabled').click();assert.equal(await page.locator('#soundEnabled').isChecked(),false);assert.ok(await page.locator('#preferencesError').isVisible());await page.evaluate(()=>window.__writeOk=true);
  await page.locator('#navPeriod').click();await page.locator('#configureCycle').click();await page.locator('#premiumCycleStart').fill('2026-08-21');await page.locator('#saveSettings').click();assert.match(await page.locator('.cycle-bonus-dates').innerText(),/12 нояб/);assert.equal(compact(await page.locator('#cyclePremium').innerText()),'180₽');assert.equal(await page.evaluate(()=>JSON.parse(window.__stored).entries.length),2);
  await page.screenshot({path:`${output}/period-${width}.png`,fullPage:true});
  // The retired standalone calculator is absent in both released and current builds.
  // Its current functional counterpart is the slot's live accrual, which must not write before Save.
  assert.equal(await page.locator('#navCalculator').count(),0);
  const savedBefore=await page.evaluate(()=>window.__stored);
  await page.locator('#navAddSlot').focus();await page.keyboard.press('Enter');
  await page.locator('#dailyHours').fill('2');
  await page.locator('#tips').fill('20');
  await page.locator('#tax').fill('10');
  assert.equal(compact(await page.locator('#slotAccrued').innerText()),'730₽');
  assert.equal(await page.evaluate(()=>window.__stored),savedBefore);
  await page.locator('#goBack').focus();await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'История' }).waitFor();
  assert.equal(await page.evaluate(()=>window.__stored),savedBefore);
  await page.locator('#navSummary').click();await page.locator('#navAddSlot').click();await page.locator('#date').fill('2026-10-18');await page.locator('#dailyHours').fill('0');await page.locator('#dailyOrders').fill('0');await page.locator('#reward').fill('0');await page.locator('#saveDay').click();const data=await page.evaluate(()=>JSON.parse(window.__stored));assert.equal(data.entries.length,3);const rest=data.entries.find(x=>x.date==='2026-10-18');for(const k of ['reward','tips','separateBonus'])assert.equal(rest[k],0);assert.equal('topInsetExtraDp' in data.settings,false);
  await page.locator('#navAddSlot').click();await page.setViewportSize({width,height:460});await page.locator('#reward').focus();await page.keyboard.type('1');assert.equal(await page.locator('#reward').inputValue(),'1');const rects=await page.evaluate(()=>({fields:document.querySelector('.form-scroll').getBoundingClientRect().bottom,save:document.querySelector('.save-area').getBoundingClientRect().top,bottom:document.querySelector('#saveDay').getBoundingClientRect().bottom,height:innerHeight}));assert.ok(rects.fields<=rects.save && rects.bottom<=rects.height,JSON.stringify(rects));
  assert.deepEqual(errors,[]);results.push({width,result:'PASS',layout,scenarios:['pace-first-and-readable-income','premiums-rubles-separate','48px-export-still-works','cycle-date-in-period-pay-settings-separate','live-slot-accrual','cancel-no-financial-writes','keyboard-navigation-enter-not-hijacked','manual-offset-ignored','feedback-failure-rollback','rest-day-no-invented-money','keyboard-save-visibility']});await context.close();
 }
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();page.setDefaultTimeout(7500); await page.clock.setFixedTime(new Date('2026-10-24T11:00:00Z')); await page.goto(`http://127.0.0.1:${server.address().port}`);assert.equal(await page.locator('#summaryCyclePremium').count(),0);assert.equal(await page.locator('#homeEmptyAdd').count(),1);await page.locator('#navSettings').click();assert.equal(await page.locator('#premiumCycleStart,#topInsetExtraDp').count(),0);await page.evaluate(()=>{document.documentElement.style.setProperty('--safe-top','64px');document.documentElement.style.setProperty('--safe-left','24px');document.documentElement.style.setProperty('--safe-right','18px');document.documentElement.style.setProperty('--safe-bottom','28px');});await page.locator('#navSummary').click();await page.locator('#navAddSlot').click();const area=await page.evaluate(()=>({top:document.querySelector('h1').getBoundingClientRect().top,left:document.querySelector('h1').getBoundingClientRect().left,scroll:document.documentElement.scrollWidth,width:innerWidth}));assert.ok(area.top>=64 && area.left>=24 && area.scroll<=area.width,JSON.stringify(area));await context.close();results.push({result:'PASS',scenario:'unknown-premium-and-browser-auto-safe-area'});
 await writeFile(`${output}/interaction-ui-results.json`,JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));
}finally{await browser.close();await new Promise(r=>server.close(r));}
