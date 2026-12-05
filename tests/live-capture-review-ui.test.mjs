import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {chromium, executablePath} from './browser-runtime.mjs';
import {emptyState,upsertEntry} from '../web/core.mjs';

const root=fileURLToPath(new URL('../web',import.meta.url));
const types={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript'};
const date='2026-10-24', slotId='review-slot';
const sample=upsertEntry(emptyState(),{id:slotId,date,dailyHours:4,dailyOrders:0,reward:720});

test('saved-slot review retries an atomic write and excludes incomplete cards',async()=>{
  const server=createServer(async(req,res)=>{
    try {
      const file=resolve(root,'.'+new URL(req.url,'http://fixture').pathname.replace(/^\/$/,'/index.html'));
      if (!file.startsWith(root+sep)) throw new Error('Outside fixture root');
      res.setHeader('content-type',types[extname(file)] || 'application/octet-stream');
      res.end(await readFile(file));
    } catch { res.writeHead(404); res.end(); }
  }).listen(0,'127.0.0.1');
  await once(server,'listening');
  let browser;
  try {
    browser=await chromium.launch({executablePath,args:['--no-sandbox']});
    const page=await browser.newPage({viewport:{width:360,height:800}});
    await page.clock.setFixedTime(new Date('2026-10-24T11:00:00Z'));
    await page.addInitScript(({sample,slotId,date})=>{
      const fixture=window.captureFixture={state:sample,pending:null,reject:false,acknowledged:0};
      window.CourierNative={
        readState:()=>JSON.stringify(fixture.state),
        writeState:json=>{
          if (fixture.reject) return false;
          fixture.state=JSON.parse(json);
          return true;
        },
        fontScale:()=>1, applyTheme:()=>{}, feedback:()=>{}, ready:()=>{},
        readSlotDraft:()=>JSON.stringify({version:1,id:slotId,fields:{}}),
        startLiveCapture:(id,day)=>{fixture.started=[id,day];},
        pendingLiveCapture:()=>JSON.stringify(fixture.pending),
        clearLiveCapture:id=>{
          if (id!==fixture.pending?.id) return false;
          fixture.pending=null;
          fixture.acknowledged++;
          return true;
        }
      };
    },{sample,slotId,date});
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const launch=page.getByRole('button',{name:'Захват заказов'});
    await launch.click();
    assert.deepEqual(await page.evaluate(()=>window.captureFixture.started),[slotId,date]);
    await page.evaluate(({date,slotId})=>{
      window.captureFixture.pending={id:'review-session',date,slotId,finished:true,cards:[
        {orderNumber:'123456-10001',status:'COMPLETED',startedAt:date+'T12:05',completedAt:date+'T12:25'},
        {orderNumber:'123456-10002',status:'COMPLETED',startedAt:date+'T12:05'}
      ]};
      window.captureFixture.reject=true;
    },{date,slotId});
    await launch.click();
    const dialog=page.getByRole('dialog',{name:'Заказы из захвата'});
    assert.match(await dialog.innerText(),/К импорту: 1.*Требуют проверки: 1/);
    const apply=dialog.getByRole('button',{name:'Импортировать'});
    await apply.click();
    assert.match(await dialog.getByRole('alert').innerText(),/Не удалось сохранить/);
    assert.equal(await page.evaluate(()=>window.captureFixture.acknowledged),0);
    await page.evaluate(()=>{window.captureFixture.reject=false;});
    await apply.click();
    await dialog.waitFor({state:'detached'});
    assert.equal(await page.locator('#dailyOrders').inputValue(),'1');
    const saved=await page.evaluate(()=>window.captureFixture);
    assert.equal(saved.acknowledged,1);
    assert.equal(saved.state.forecast.days[date].orderEvidence[0].deliveredMin,745);
    assert.equal(saved.state.forecast.days[date].orderEvidence.length,1);
    assert.equal(saved.state.entries[0].reward,720);
  } finally {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
  }
});
