import test from 'node:test';
import assert from 'node:assert/strict';
import {weatherCache,weatherParts,weatherSymbol,resolvedWeatherLocation} from '../web/weather.mjs';
test('geocoded weather timezone is used only for the matching request',()=>{
 const profile={weatherCity:'Kudrovo',timezone:'Etc/Unknown',source:'manual'};
 const raw={requestedCity:'Kudrovo',requestedTimezone:'Etc/Unknown',timezone:'Europe/Moscow'};
 assert.equal(resolvedWeatherLocation(raw,profile).timezone,'Europe/Moscow');
 assert.throws(()=>resolvedWeatherLocation({...raw,requestedCity:'Other'},profile));
 assert.throws(()=>resolvedWeatherLocation({...raw,requestedTimezone:'UTC'},profile));
 assert.throws(()=>resolvedWeatherLocation({...raw,timezone:'Invalid/Timezone'},profile));
});
test('weather is optional cached data with timezone/city validation and a stale fallback',()=>{
 const p={weatherCity:'Test',timezone:'Europe/Moscow'},now=new Date('2026-10-01T05:00:00Z'),raw={provider:'Open-Meteo',requestedCity:'Test',city:'Test City',timezone:p.timezone,hourly:{time:['2026-10-01T09:00','2026-10-01T14:00','2026-10-01T20:00'],temperature_2m:[5,8,4],weather_code:[0,3,61]}};
 const c=weatherCache(raw,p,now);assert.equal(weatherParts(c,p,now).stale,false);assert.deepEqual(weatherParts(c,p,now).parts.map(p=>p.temp),[5,8,4]);assert.equal(weatherParts(c,p,new Date('2026-10-02T05:00:00Z')).stale,true);assert.equal(weatherParts(c,{...p,weatherCity:'Other'},now).parts[0].temp,null);assert.throws(()=>weatherCache({...raw,timezone:'UTC'},p,now));assert.equal(weatherSymbol(null),'—');
});

test('weather cache keeps the last past day, rejects partial-only forecasts and never uses a future day as fallback',()=>{
 const p={weatherCity:'QA',timezone:'UTC'},now=new Date('2026-10-02T06:00:00Z');
 const raw={provider:'Open-Meteo',requestedCity:'QA',city:'QA',timezone:'UTC',hourly:{time:['2026-10-01T09:00','2026-10-01T14:00','2026-10-01T20:00','2026-10-03T09:00','2026-10-03T14:00','2026-10-03T20:00'],temperature_2m:[0,5,-2,10,11,12],weather_code:[0,3,61,0,3,61]}};
 const c=weatherCache(raw,p,now),parts=weatherParts(c,p,now);
 assert.equal(parts.sourceDate,'2026-10-01');assert.equal(parts.stale,true);assert.deepEqual(parts.parts.map(x=>x.temp),[0,5,-2]);
 const futureOnly={...c,days:{'2026-10-03':c.days['2026-10-03']}};
 assert.equal(weatherParts(futureOnly,p,now).available,false);
 assert.throws(()=>weatherCache({...raw,hourly:{time:raw.hourly.time,temperature_2m:[0,null,100,10,null,12],weather_code:raw.hourly.weather_code}},p,now),/неполный прогноз/);
});
