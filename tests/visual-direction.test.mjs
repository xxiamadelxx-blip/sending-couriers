import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const css=await readFile(new URL('../web/style.css',import.meta.url),'utf8');
const js=await readFile(new URL('../web/app.mjs',import.meta.url),'utf8');
const forecast=await readFile(new URL('../web/forecast-ui.mjs',import.meta.url),'utf8');
const finish=css.slice(css.lastIndexOf('/* SHIFT CONTROL · Unslop finish'));
test('Unslop refinement keeps the SHIFT CONTROL palette and restores deliberate card geometry',()=>{
  const palette=css.slice(css.lastIndexOf('/* SHIFT CONTROL · Unslop pass'),css.lastIndexOf('/* SHIFT CONTROL · Unslop finish'));
  assert.match(palette,/--bg:#10151a/);assert.match(palette,/--surface:#171e23/);assert.match(palette,/--accent:#ff7952/);
  assert.match(palette,/--income-surface:#ffbd57/);
  assert.match(finish,/--card-radius:16px/);assert.match(finish,/--control-radius:12px/);
  assert.match(finish,/#homeDeck \.home-focus/);assert.match(finish,/background:var\(--income-surface\)/);
  assert.doesNotMatch(finish,/clip-path:polygon|radial-gradient|machined edges|border-radius:3px/);assert.match(finish,/clip-path:none!important/);
});
test('both themes and five bottom actions retain legible states',()=>{
  assert.match(css,/:root\[data-theme=light\] \{/);
  assert.match(css,/\.bottom-nav\{[^}]*background:var\(--nav-surface\)/);
  assert.match(finish,/\.nav-item\.active/);
  assert.match(js,/\['summary','Главная'/);
  assert.match(js,/\['forecast','Прогноз'/);
});
test('secondary actions remain orange; gold is reserved for selected metrics and Home stays intact',async()=>{
  const html=await readFile(new URL('../web/index.html',import.meta.url),'utf8');
  const candidate=css.slice(css.lastIndexOf('/* Secondary-screen redesign'));
  const palette=css.slice(css.lastIndexOf('/* SHIFT CONTROL · Unslop pass'),css.lastIndexOf('/* SHIFT CONTROL · Unslop finish'));
  assert.match(candidate,/#app\.period-page,[\s\S]*?#app\.form-page,[\s\S]*?#app\.forecast-page,[\s\S]*?#app\.settings-page\s*\{/);
  assert.doesNotMatch(candidate,/--accent:var\(--gold\)/);
  assert.match(candidate,/\.save-area \.button \{[^}]*background:var\(--accent\)/);
  assert.match(candidate,/\.forecast-number \{[^}]*color:var\(--gold\)/);
  assert.match(candidate,/--primary-ink:#fffaf3/);
  assert.doesNotMatch(candidate,/#homeDeck|\.overview/,'Home-specific selectors stay outside the redesign');
  assert.match(palette,/--accent:#ff7952/);
  assert.match(palette,/--income-surface:#ffbd57/);
  assert.match(js,/host\.dataset\.active=active/);
  assert.match(candidate,/#bottomNav\[data-active=period\][\s\S]*?#bottomNav\[data-active=settings\]/);
  assert.match(finish,/#homeDeck \.hero-pace strong[^\n]*color:var\(--accent\)/);
  assert.match(css,/\.bottom-nav \.nav-add\{[^}]*background:var\(--accent\)/);
  assert.ok(html.indexOf('id="app"')<html.indexOf('id="bottomNav"'),'Navigation stays a sibling of the screen root');
  assert.match(css,/\.bottom-nav \.nav-add\{[^}]*width:56px[^}]*height:56px[^}]*transform:none/);
});
test('native 48dp control size and 200 percent font-safety retained',()=>{
  assert.match(css,/\.edit-day\{[^}]*min-height:48px/);
  assert.match(css,/:root\[data-text-scale="large"\] #homeDeck \.home-focus \.gauge canvas\{[\s\S]*?display:none/);
  assert.match(forecast,/durationField\('todaySlotHours','Полный слот',slot,'',30\)/);
  assert.match(forecast,/durationField\('todayWorkHours','Активные часы',work,'',30\)/);
  assert.match(forecast,/class="forecast-facts-grid"/);
});

test('Period and slot editor use the reference screen hierarchy while retaining editable facts',async()=>{
  const period=js.slice(js.indexOf('function periodDetails()'),js.indexOf('function settings()'));
  const day=await readFile(new URL('../web/period-day-view.mjs',import.meta.url),'utf8');
  assert.match(period,/class="period-days"/);
  assert.match(period,/Ведомость дней/);
  assert.match(day,/class="period-day-stamp"/);
  assert.match(day,/data-entry="\$\{esc\(entry\.id\)\}"/);
  assert.match(js,/function editorHeading\(title\)/);
  assert.match(js,/class="slot-form-section slot-hours-section"/);
  assert.match(js,/class="slot-form-section slot-money-section"/);
  assert.match(js,/id="saveDay" type="submit"/);
});

test('light-theme signal-colored labels meet WCAG AA contrast on the page background',()=>{
  const light=[...css.matchAll(/:root\[data-theme=light\]\s*\{([^}]+)\}/g)].map(m=>m[1]).find(block=>/--accent:/.test(block));
  assert.ok(light,'light-theme tokens are present');
  const token=(name)=>light.match(new RegExp('--'+name+':(#[0-9a-fA-F]{6})'))?.[1];
  const luminance=(hex)=>{
    const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
    const channels=rgb.map(v=>v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4));
    return channels[0]*0.2126+channels[1]*0.7152+channels[2]*0.0722;
  };
  const contrast=(a,b)=>{
    const x=luminance(a),y=luminance(b);
    return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);
  };
  assert.ok(contrast(token('accent'),token('bg'))>=4.5,'accent labels need >=4.5:1 on the light canvas');
});

test('all nine Unslop passes have concrete CSS and product copy signals',()=>{
  assert.match(finish,/--space-1:4px/);
  assert.match(finish,/--space-6:24px/);
  assert.match(finish,/#app svg \{ width:18px!important; height:18px!important; stroke-width:1\.5!important;/);
  assert.match(finish,/font-variant-numeric:tabular-nums/);
  assert.doesNotMatch(finish,/home-stack::before/);
  assert.match(finish,/background-image:none!important/);
  assert.doesNotMatch(css,/transition\s*:\s*all|animate-pulse/);
  assert.match(js,/function orderWord\(value\) \{ return plural\(value,/);
});

test('Forecast and Settings use the application palette in both themes',()=>{
  const palette=css.slice(css.indexOf('/* Reference fidelity pass'));
  assert.match(palette,/#app\.settings-page,\s*#app\.forecast-page\s*\{\s*--screen-panel:var\(--surface\);\s*--screen-control:var\(--field\);\s*--screen-rule:var\(--line\);\s*\}/);
  const localPaint=/:root:not\(\[data-theme="light"\]\)[^{]*#app\.(?:settings|forecast)-page[^{]*\{[^}]*(?:--bg|--screen-panel|--screen-control|--screen-rule)\s*:/;
  assert.doesNotMatch(palette,localPaint);
});
