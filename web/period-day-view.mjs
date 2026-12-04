// Presentation only: date-grouped editable slots in the selected period.
// All aggregates come from calculateDay; this module invents no clock times.
import {icon} from './icons.mjs';
import {plural} from './core.mjs';

export function orderedPeriodDates(entries) {
  return [...new Set(entries.map(e=>e.date))].sort((a,b)=>b.localeCompare(a));
}

export function periodDayMarkup(entries, dayTotals, dateLabel, hoursText, money, esc) {
  const dates=orderedPeriodDates(entries);
  if (!dates.length) return '<section class="period-no-days"><h2>Пока нет записей</h2><p>За выбранный период сохранённых слотов нет.</p></section>';
  const display=(value,formatter,missing='Не указано')=>value==null?missing:esc(formatter(value));
  const fact=(label,value,formatter)=>`<div><dt>${label}</dt><dd${value==null?' class="period-value-missing"':''}>${display(value,formatter)}</dd></div>`;
  return dates.map(date=>{
    const day=dayTotals(date);
    const stamp=new Date(`${date}T00:00:00Z`);
    const weekday=new Intl.DateTimeFormat('ru-RU',{weekday:'short',timeZone:'UTC'}).format(stamp).replace(/\.$/,'');
    const month=new Intl.DateTimeFormat('ru-RU',{month:'short',timeZone:'UTC'}).format(stamp).replace(/\.$/,'');
    const slots=entries.filter(e=>e.date===date).slice().sort((a,b)=>String(a.createdAt??'').localeCompare(String(b.createdAt??''))||String(a.id).localeCompare(String(b.id)));
    const count=slots.length;
    const slotHtml=slots.map((entry,index)=>{
      const slotNumber=index+1;
      return `<article class="period-day-slot">
          <header class="period-slot-header"><strong>Слот ${slotNumber}</strong><button class="period-slot-edit" type="button" data-entry="${esc(entry.id)}" aria-label="Редактировать слот ${slotNumber}, ${esc(dateLabel(date))}" title="Редактировать слот ${slotNumber}">Редактировать ${icon['chevron-right']}</button></header>
          <dl class="period-slot-facts">
            ${fact('Активно',entry.dailyHours,value=>hoursText(value)+' ч')}
            ${fact('Заказы',entry.dailyOrders,String)}
            ${fact('Выплачено',entry.reward,money)}
            ${fact('Чаевые',entry.tips,money)}
            ${fact('Удержания',entry.tax==null&&entry.parkCommission==null?null:(entry.tax??0)+(entry.parkCommission??0),money)}
            ${fact('Бонусы отдельно',entry.separateBonus,money)}
            ${entry.displayedNet==null?'':fact('Итог на экране',entry.displayedNet,money)}
          </dl>
          ${entry.note?`<p class="period-slot-note">${esc(entry.note)}</p>`:''}
        </article>`;
    }).join('');
    return `<details class="period-day" data-date="${esc(date)}">
      <summary><span class="period-day-title"><span class="period-day-stamp"><small>${esc(weekday)}</small><strong>${esc(date.slice(8,10))}</strong><small>${esc(month)}</small></span><span class="period-day-summary"><strong>${count} ${plural(count,['слот','слота','слотов'])}</strong><small>${display(day.hours,value=>hoursText(value)+' ч','Часы не указаны')} · ${day.orders==null?'Заказы не указаны':`${esc(day.orders)} ${plural(day.orders,['заказ','заказа','заказов'])}`}</small></span></span>
        <span class="period-day-figures"><strong${day.paidReward==null?' class="period-value-missing"':''}>${display(day.paidReward,money)}</strong><small>Выплачено</small></span>
        <span class="period-day-chevron" aria-hidden="true">${icon['chevron-down']}</span>
        </summary>
      <div class="period-day-slots">${slotHtml}</div>
    </details>`;
  }).join('');
}
