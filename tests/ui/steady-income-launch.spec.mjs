import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const viewports=[{width:320,height:568},{width:320,height:720},{width:360,height:800},
  {width:393,height:852},{width:412,height:915},{width:480,height:960}];

test('Steady Income launch fallback matches the approved lockup across mobile widths',async({page})=>{
  await page.route('**/app.mjs',route=>route.abort());
  for(const {width,height} of viewports){
    await page.setViewportSize({width,height});
    await page.goto('/');
    await expect(page).toHaveTitle('Steady Income');
    await expect(page.getByRole('heading',{name:'Steady Income'})).toBeVisible();
    await page.locator('.splash-art').evaluate(image=>image.decode());
    await page.locator('.splash-mark').evaluate(image=>image.decode());

    const geometry=await page.evaluate(()=>{
      const splash=document.querySelector('.splash').getBoundingClientRect();
      const mark=document.querySelector('.splash-mark').getBoundingClientRect();
      const title=document.querySelector('.splash-title').getBoundingClientRect();
      return {
        viewport:{width:innerWidth,height:innerHeight},
        splash:{x:splash.x,y:splash.y,width:splash.width,height:splash.height},
        mark:{x:mark.x,y:mark.y,width:mark.width,height:mark.height},
        title:{x:title.x,y:title.y,width:title.width,height:title.height},
        overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth
      };
    });
    expect(geometry.splash).toMatchObject({x:0,y:0,width,height});
    expect(geometry.title.x).toBeGreaterThanOrEqual(0);
    expect(geometry.title.x+geometry.title.width).toBeLessThanOrEqual(width);
    expect(geometry.mark.width/width).toBeGreaterThanOrEqual(.55);
    expect(geometry.mark.width/width).toBeLessThanOrEqual(.57);
    expect(geometry.overflow).toBe(false);
    await expect(page.getByRole('progressbar')).toHaveCount(0);
    await expect(page.getByText(/Loading|Загрузка/i)).toHaveCount(0);

    if(width===393){
      await page.screenshot({path:'docs/ui-audit/evidence/after/steady-income-launch-393-after.png',fullPage:true});
    }
    const axe=await new AxeBuilder({page}).analyze();
    expect(axe.violations.filter(issue=>['critical','serious'].includes(issue.impact))).toEqual([]);
  }
});

test('application replaces the static launch fallback directly with Home',async({page})=>{
  await page.goto('/');
  await expect(page.locator('.splash')).toHaveCount(0);
  await expect(page.locator('#bottomNav')).toBeVisible();
  await expect(page.locator('#app')).not.toBeEmpty();
});
