// Intentionally limited offline grammar; unsupported requests are never silently scheduled.
import type { RecurrenceUnit } from './recurrence.ts';
export type QuickReminder = { text: string; due: number; unit: RecurrenceUnit | 'none'; interval: number };
const weekdays = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
const clock = '(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?';
function time(h: string, m?: string, period?: string): [number,number] | null {
  let hour = Number(h); const minute = Number(m ?? 0);
  if (minute > 59 || (period ? hour < 1 || hour > 12 : hour > 23)) return null;
  if (period) hour = hour % 12 + (period.toLowerCase() === 'pm' ? 12 : 0);
  return [hour,minute];
}
export function parseQuickReminder(raw: string, now: number): QuickReminder | null {
  if (!Number.isFinite(new Date(now).getTime()) || raw.length > 1200) return null;
  const s = raw.trim().replace(/^remind me to\s+/i,'');
  const result = (text: string, due: number, unit: QuickReminder['unit']='none', interval=1): QuickReminder | null =>
    text.trim() && text.trim().length <= 1000 && Number.isFinite(new Date(due).getTime()) && due > now ? {text:text.trim(),due,unit,interval} : null;
  const relative = /^(.+?)\s+in\s+(\d+)\s+(minutes?|mins?|hours?|hrs?|days?|weeks?)$/i.exec(s);
  if (relative) {
    const n = Number(relative[2]); if (n<1 || n>3650) return null;
    const unit=relative[3].toLowerCase();
    if (unit.startsWith('d') || unit.startsWith('w')) {const d=new Date(now); d.setDate(d.getDate()+n*(unit.startsWith('w')?7:1)); d.setSeconds(0,0); return result(relative[1],d.getTime());}
    return result(relative[1],Math.ceil((now+n*(unit.startsWith('h')?3600000:60000))/60000)*60000);
  }
  const minuteRepeat = /^(.+?)\s+every\s+(?:(\d+)\s+)?(?:minutes?|mins?)$/i.exec(s);
  if (minuteRepeat) {
    const interval = Number(minuteRepeat[2] ?? 1);
    if (!Number.isInteger(interval) || interval < 1 || interval > 365) return null;
    return result(minuteRepeat[1], Math.ceil(now / 60000) * 60000 + interval * 60000, 'minutely', interval);
  }
  const recurring = new RegExp('^(.+?)\\s+every\\s+(?:(\\d+)\\s+)?(days?|weeks?|months?|years?)\\s+at\\s+'+clock+'$','i').exec(s);
  if (recurring) {
    const interval=Number(recurring[2]??1); if(interval<1||interval>365)return null;
    const t=time(recurring[4],recurring[5],recurring[6]); if(!t)return null;
    const d=new Date(now); d.setHours(...t,0,0); if(d.getTime()<=now)d.setDate(d.getDate()+1);
    const unit=({d:'daily',w:'weekly',m:'monthly',y:'yearly'} as const)[recurring[3].toLowerCase()[0] as 'd'|'w'|'m'|'y'];
    return result(recurring[1],d.getTime(),unit,interval);
  }
  const dated=new RegExp('^(.+?)\\s+(?:(today|tomorrow|'+weekdays.join('|')+'|\\d{4}-\\d{2}-\\d{2})\\s+)?at\\s+'+clock+'$','i').exec(s);
  if (!dated) return null;
  const t=time(dated[3],dated[4],dated[5]); if(!t)return null;
  const d=new Date(now); d.setHours(...t,0,0); const day=dated[2]?.toLowerCase();
  if(day==='tomorrow')d.setDate(d.getDate()+1);
  else if(day && weekdays.includes(day)){let delta=(weekdays.indexOf(day)-d.getDay()+7)%7;if(!delta&&d.getTime()<=now)delta=7;d.setDate(d.getDate()+delta);}
  else if(day && day!=='today') {const [y,m,dd]=day.split('-').map(Number);d.setFullYear(y,m-1,dd);if(d.getFullYear()!==y||d.getMonth()!==m-1||d.getDate()!==dd)return null;}
  else if(!day && d.getTime()<=now)d.setDate(d.getDate()+1);
  return result(dated[1],d.getTime());
}
