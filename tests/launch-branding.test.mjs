import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';

const text=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
const bytes=path=>readFile(new URL('../'+path,import.meta.url));
const files=[
  'android/res/mipmap-anydpi-v26/ic_launcher.xml',
  'android/res/mipmap-anydpi-v26/ic_launcher_round.xml',
  'android/res/drawable/steady_income_icon_foreground.xml',
  'android/res/drawable/steady_income_monochrome.xml',
  'android/res/drawable-nodpi/steady_income_icon_background.webp',
  'android/res/drawable-nodpi/steady_income_mark.webp',
  'web/steady_income_splash_mark.webp',
  'design/branding/steady-income-icon-master.png',
  'design/branding/source/steady-income-icon-background-source.png',
  'design/branding/source/steady-income-launch-background-source.png',
  'design/branding/source/steady-income-mark-source.png'
];

const manifest=await text('android/AndroidManifest.xml');
const native=await text('android/src/ru/courier/finance/MainActivity.java');
const v31=await text('android/res/values-v31/styles.xml');
const html=await text('web/index.html');
const css=await text('web/style.css');

test('Android launcher identity is Steady Income and uses adaptive round/square layers',async()=>{
  assert.match(manifest,/android:label="@string\/app_name"/);
  assert.match(manifest,/android:icon="@mipmap\/ic_launcher"/);
  assert.match(manifest,/android:roundIcon="@mipmap\/ic_launcher_round"/);
  assert.match(await text('android/res/values/strings.xml'),/<string name="app_name">Steady Income<\/string>/);
  for(const path of files) assert.ok((await stat(new URL('../'+path,import.meta.url))).size>0,path);
  for(const density of ['mdpi','hdpi','xhdpi','xxhdpi','xxxhdpi']){
    const icon=await bytes(`android/res/mipmap-${density}/ic_launcher.png`);
    assert.equal(icon.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    const expected={mdpi:48,hdpi:72,xhdpi:96,xxhdpi:144,xxxhdpi:192}[density];
    assert.deepEqual([icon.readUInt32BE(16),icon.readUInt32BE(20)],[expected,expected]);
    assert.ok((await stat(new URL(`../android/res/mipmap-${density}/ic_launcher_round.png`,import.meta.url))).size>0);
  }
  const adaptive=await text('android/res/mipmap-anydpi-v26/ic_launcher.xml');
  assert.match(adaptive,/@drawable\/steady_income_icon_background/);
  assert.match(adaptive,/@drawable\/steady_income_icon_foreground/);
  assert.match(adaptive,/@drawable\/steady_income_monochrome/);
  assert.match(await text('android/res/drawable/steady_income_icon_foreground.xml'),/android:width="88dp"[\s\S]*android:height="88dp"/);
  assert.match(await text('android/res/mipmap-anydpi-v26/ic_launcher_round.xml'),/<adaptive-icon/);
});

test('Android 12 splash and WebView use the same local mark without a second native overlay',async()=>{
  assert.match(v31,/android:windowSplashScreenAnimatedIcon">@drawable\/steady_income_mark/);
  assert.match(v31,/android:windowSplashScreenBackground">#10151a/);
  assert.doesNotMatch(native,/\bcreateLaunch\s*\(/);
  assert.doesNotMatch(native,/root\.addView\(launch\b/);
  assert.match(native,/path\.endsWith\("\.webp"\) \? "image\/webp"/);
  const mark=await bytes('android/res/drawable-nodpi/steady_income_mark.webp');
  assert.equal(mark.subarray(0,4).toString(),'RIFF');
  assert.equal(mark.subarray(8,12).toString(),'WEBP');
});

test('Web startup has a two-line brand lockup and no loading step',async()=>{
  assert.match(html,/<title>Steady Income<\/title>/);
  assert.match(html,/src="steady_income_splash\.webp"/);
  assert.match(html,/src="steady_income_splash_mark\.webp"/);
  assert.match(html,/<h1 class="splash-title" translate="no"><span>Steady<\/span><span>Income<\/span><\/h1>/);
  assert.doesNotMatch(html,/Courier Income|Доход курьера|Loading|Загрузка|progressbar/i);
  assert.doesNotMatch(html,/setTimeout|setInterval|<progress/i);
  assert.match(css,/\.splash\{[^}]*position:fixed;inset:0/);
  assert.match(css,/\.splash-mark\{display:block;width:min\(56vw,280px\)/);
  assert.match(css,/\.splash-title span:last-child\{[^}]*background:linear-gradient/);
  assert.match(await text('web/app.mjs'),/title: 'Steady Income'/);
  assert.match(await text('web/core.mjs'),/export const APP_VERSION = '2\.0\.0-alpha\.1';/);
});

test('branding keeps the installed package and data store identifiers',()=>{
  assert.match(manifest,/package="ru\.courier\.finance"/);
  assert.match(manifest,/android:versionCode="72" android:versionName="2\.0\.0-alpha\.1"/);
  assert.match(native,/getSharedPreferences\("courier_finance", MODE_PRIVATE\)/);
  assert.match(native,/setTheme\(darkTheme \? R\.style\.AppThemeDark : R\.style\.AppThemeLight\)/);
});
