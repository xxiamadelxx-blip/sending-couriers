import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,executablePath} from './browser-runtime.mjs';
import {emptyState,upsertEntry} from '../web/core.mjs';

const root=fileURLToPath(new URL('../web/',import.meta.url));
const date='2026-10-24',slotId='manual-test-slot',id='manual-test-session';
const complete={orderNumber:'261024-1234567',status:'COMPLETED',startedAt:date+'T12:05',completedAt:date+'T12:25'};
const partial={orderNumber:'261024-1234568',status:'COMPLETED',startedAt:date+'T12:10'};
const cancelled={orderNumber:'261024-1234569',status:'CANCELLED',startedAt:date+'T10:00'};
const initial=upsertEntry(emptyState(),{id:slotId,date,dailyHours:5,dailyOrders:0,reward:720});

test('mobile review: save a missing time, keep unfinished cards, and add an unseen completed order',async()=>{
  const mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css'};
  const server=createServer(async(req,res)=>{
    try{
      const path=resolve(root,'.'+new URL(req.url,'http://local').pathname.replace(/^\/$/,'/index.html'));
      if(!path.startsWith(root.endsWith(sep)?root:root+sep)) throw new Error();
      const contents=await readFile(path);
      res.setHeader('content-type',mime[extname(path)] ?? 'application/octet-stream');res.end(contents);
    }catch{res.statusCode=404;res.end();}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  let browser;
  try {
    browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
    const page=await browser.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true,locale:'ru-RU',timezoneId:'Europe/Moscow'});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(({initial,session})=>{
      if(!localStorage.hasOwnProperty('qa-capture')) localStorage.setItem('qa-capture',JSON.stringify(session));
      if(!localStorage.hasOwnProperty('qa-state')) localStorage.setItem('qa-state',JSON.stringify(initial));
      window.CourierNative={
        readState:()=>localStorage.getItem('qa-state'),
        writeState:raw=>(localStorage.setItem('qa-state',raw),true),
        ready:()=>{},applyTheme:()=>{},feedback:()=>{},
        pendingLiveCapture:()=>localStorage.getItem('qa-capture') ?? 'null',
        clearLiveCapture:()=>{localStorage.setItem('qa-capture','null');return true;},
        correctLiveCapture:(id,index,number,start,end)=>{
          if(window.qaRejectCorrection) return false;
          const snapshot=JSON.parse(localStorage.getItem('qa-capture'));
          if(snapshot.id!==id) return false;
          const corrected={...snapshot.cards[index],orderNumber:number,startedAt:start,completedAt:end,status:'COMPLETED',manual:true};
          if(index===-1) snapshot.cards.push(corrected);
          else snapshot.cards[index]=corrected;
          localStorage.setItem('qa-capture',JSON.stringify(snapshot));
          return true;
        }
      };
    },{initial,session:{id,date,slotId,finished:true,status:'Захват остановлен.',cards:[complete,partial,cancelled]}});
    const url='http://127.0.0.1:'+server.address().port;
    await page.goto(url);
    const open=()=>page.evaluate(()=>window.reviewLiveCapture());
    const modal=page.locator('#liveCaptureReview');
    const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('qa-state')));
    const journal=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('qa-capture')));
    await open();
    assert.equal(await modal.getByRole('button',{name:'Дополнить',exact:true}).count(),1);
    await modal.getByRole('button',{name:'Дополнить',exact:true}).click();
    assert.equal(await modal.locator('input[name=orderNumber]').inputValue(),partial.orderNumber);
    assert.equal(await modal.locator('input[name=startTime]').inputValue(),'12:10');
    assert.equal(await modal.locator('input[name=endTime]').inputValue(),'');
    await modal.locator('input[name=endTime]').fill('11:58');
    await modal.getByRole('button',{name:'Сохранить карточку'}).click();
    assert.match(await modal.locator('[role=alert]').innerText(),/Проверьте время завершения/);
    await modal.locator('input[name=endTime]').fill('12:25');
    await page.evaluate(()=>window.qaRejectCorrection=true);
    await modal.getByRole('button',{name:'Сохранить карточку'}).click();
    assert.match(await modal.locator('[role=alert]').innerText(),/Не удалось сохранить/);
    assert.equal((await journal()).cards[1].completedAt,undefined);
    await page.evaluate(()=>window.qaRejectCorrection=false);
    await modal.getByRole('button',{name:'Сохранить карточку'}).click();
    assert.match(await modal.innerText(),/К импорту: 2/);
    assert.equal((await stored()).entries[0].dailyOrders,0,'saving review does not import yet');

    await page.reload();
    await open();
    assert.match(await modal.innerText(),/Внесено вручную/);
    await modal.getByRole('button',{name:'Импортировать'}).click();
    assert.equal((await stored()).entries[0].dailyOrders,2);
    assert.equal((await journal()).cards[2].status,'CANCELLED','partial review remains after importing valid cards');

    await open();
    await modal.getByRole('button',{name:'Добавить заказ вручную'}).click();
    await modal.locator('input[name=orderNumber]').fill('261024-1234570');
    await modal.locator('input[name=startTime]').fill('23:55');
    await modal.locator('input[name=endTime]').fill('00:08');
    await modal.locator('input[name=endsNextDay]').check();
    await modal.locator('input[name=confirmedCompleted]').check();
    assert.ok(await modal.evaluate(e=>e.scrollWidth<=e.clientWidth));
    await modal.getByRole('button',{name:'Сохранить карточку'}).click();
    await modal.getByRole('button',{name:'Импортировать'}).click();
    const after=await stored();
    assert.equal(after.entries[0].dailyOrders,3);
    const rows=after.forecast.days[date].orderEvidence;
    assert.equal(rows.find(r=>r.orderNumber==='261024-1234570').capture.completedAt,'2026-10-25T00:08');
    assert.equal(rows.find(r=>r.orderNumber===partial.orderNumber).source,'live_capture_manual');
    assert.deepEqual(errors,[]);
  } finally{
    await browser?.close();
    await new Promise(r=>server.close(r));
  }
});
