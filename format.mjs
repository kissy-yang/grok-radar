import {tr} from './i18n.mjs';

const money = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 10});
export const amount = (value) => value == null ? '—' : money.format(value);
export let formatters;
export function setFormatters() {
  const locale = tr('zh-CN', 'en-US');
  const hoursAndMinutes = {hour: '2-digit', minute: '2-digit', hourCycle: 'h23'};
  formatters = {
    number: new Intl.NumberFormat(locale),
    percent: new Intl.NumberFormat(locale, {maximumFractionDigits: 1}),
    time: new Intl.DateTimeFormat(locale, hoursAndMinutes),
    checkedTime: new Intl.DateTimeFormat(locale, {...hoursAndMinutes, second: '2-digit'}),
    dayTime: new Intl.DateTimeFormat(locale, {month: '2-digit', day: '2-digit', ...hoursAndMinutes}),
    weekdayTime: new Intl.DateTimeFormat(locale, {weekday: 'short', ...hoursAndMinutes}),
    fullTime: new Intl.DateTimeFormat(locale, {dateStyle: 'long', timeStyle: 'medium'}),
  };
}
export const count = (value) => value == null ? '—' : formatters.number.format(value);
const tokenFields = ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens'];
export const sum = (items, getValue) => {
  let total = null;
  for (const item of items) {
    const value = getValue(item);
    if (value != null) total = (total ?? 0) + value;
  }
  return total;
};
export const tokens = (row) => sum(tokenFields, (field) => row[field]);
export const optionalDate = (value, formatter = formatters.dayTime) => Number.isFinite(Date.parse(value)) ? formatter.format(new Date(value)) : '—';
export const escape = (value) => String(value ?? '—').replace(/[&<>"']/g, (char) => (
  {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]
));
