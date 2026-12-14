import {tr} from './i18n.mjs';
import {summarizeWeeklyQuota} from './weekly-quota.mjs';
import {count, amount, sum, optionalDate, formatters, escape} from './format.mjs';
import {timeRange, timeBuckets} from './event-view.mjs';

const byId = id => document.getElementById(id);
let chartData = [];
let tempoData = null;

function quotaDuration(milliseconds) {
  const minutes = Math.ceil(milliseconds / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  const remainder = minutes % 60;
  const parts = [
    days && tr(`${count(days)} 天`, `${count(days)}d`),
    hours && tr(`${count(hours)} 小时`, `${count(hours)}h`),
    !days && remainder && tr(`${count(remainder)} 分钟`, `${count(remainder)}m`),
  ];
  return parts.filter(Boolean).join(' ');
}

function quotaForecast(quota) {
  switch (quota.forecast) {
    case 'depleted': return tr('本周额度已用完', 'Weekly quota used up');
    case 'until-reset': return tr('预计够用到重置', 'On track until reset');
    case 'outdated': return tr('等额度更新后再估算', 'Waiting for newer quota data');
    case 'estimate': {
      const left = quotaDuration(quota.estimatedMs);
      return tr(`约 ${left}后用完`, `About ${left} left at this pace`);
    }
    default: return '—';
  }
}

export function renderQuota(local, native) {
  const card = byId('weekly-quota');
  card.hidden = !native;
  if (!native) return;
  const checkedAt = Date.parse(local.checkedAt);
  const quota = local.status === 'connected' ?
    summarizeWeeklyQuota(local.weeklyQuota, Number.isFinite(checkedAt) ? checkedAt : Date.now()) : null;
  const timing = byId('weekly-quota-time');
  byId('weekly-quota-body').hidden = timing.hidden = !quota;
  byId('weekly-quota-empty').hidden = !!quota;
  if (!quota) return;

  const meter = byId('weekly-quota-meter');
  meter.setAttribute('aria-valuenow', String(quota.remainingPercent));
  meter.style.setProperty('--quota-fill', `${quota.remainingPercent * 2.7}deg`);
  meter.dataset.low = String(quota.remainingPercent < 15);
  const remaining = formatters.percent.format(quota.remainingPercent);
  byId('weekly-quota-value').textContent = remaining;
  const countdown = byId('weekly-quota-countdown');
  countdown.hidden = quota.untilResetMs === null;
  const balance = tr(`剩余 ${remaining}%`, `${remaining}% remaining`);
  if (!countdown.hidden) {
    const left = quotaDuration(quota.untilResetMs);
    countdown.textContent = tr(`${left}后重置`, `Reset in ${left}`);
  }
  meter.setAttribute('aria-valuetext', countdown.hidden ? balance : `${balance}${tr('，', ', ')}${countdown.textContent}`);

  const marker = byId('weekly-quota-marker');
  marker.hidden = quota.expectedRemainingPercent === null;
  if (!marker.hidden) {
    marker.style.setProperty('--quota-marker-angle', `${225 + quota.expectedRemainingPercent * 2.7}deg`);
    const expected = formatters.percent.format(quota.expectedRemainingPercent);
    marker.title = tr(`按均匀预算，此时应剩 ${expected}%`, `Even budget at the last update: ${expected}% remaining`);
  }
  const pace = quota.pacePercent;
  const badge = byId('weekly-quota-pace-badge');
  badge.hidden = pace === null;
  badge.dataset.tone = pace > 100 ? 'warning' : '';
  badge.textContent = pace > 100 ? tr('偏快', 'Fast') : pace === 100 ? tr('持平', 'On pace') : tr('偏慢', 'Slow');
  byId('weekly-quota-pace').textContent = pace === null ? '—' : pace > 999 ? '>999%' : `${count(pace)}%`;

  const reset = byId('weekly-quota-reset');
  reset.textContent = quota.resetAt === null ? '—' : formatters.weekdayTime.format(quota.resetAt);
  reset.title = quota.resetAt === null ? '' : formatters.fullTime.format(quota.resetAt);
  reset.dataset.tone = quota.resetAt === null ? 'muted' : '';
  const forecast = byId('weekly-quota-forecast');
  forecast.textContent = quotaForecast(quota);
  forecast.dataset.tone = ['estimate', 'depleted'].includes(quota.forecast) ? 'warning' : 'muted';
  const updated = formatters.dayTime.format(quota.updatedAt);
  timing.textContent = tr(`更新于 ${updated}`, `Updated ${updated}`);
}

export function renderUsage(items, local) {
  const priced = items.filter((row) => row.origin === 'import' && row.actualUsd != null);
  const actual = sum(priced, (row) => row.actualUsd);
  chartData = priced.sort((a, b) => a.at.localeCompare(b.at));
  byId('usage-title').textContent = priced.length ? tr('导入用量', "Imported usage") : tr('事件趋势', "Event trends");
  byId('cost-caption').textContent = priced.length ? tr('仅统计文件里有记录的金额', "Totals include charges recorded in imported files") : tr('按事件时间统计', "Events by time");
  byId('cost-unit').hidden = !priced.length;
  byId('usage-summary').hidden = !priced.length;
  byId('usage-summary').innerHTML = priced.length ? `<strong>${amount(actual)}</strong>` : '';
  byId('chart-wrap').hidden = !priced.length;
  byId('chart-legend').hidden = !priced.some(row => row.baselineUsd != null);
  renderTempo(priced.length ? [] : items);
  byId('sync-details').hidden = false;
  const fields = [
    [tr('已连接 Bot', "Connected bots"), count(local.bots?.length ?? 0)],
    [tr('本机事件更新', "Local events updated"), optionalDate(local.sourceUpdatedAt)],
    [tr('最近检查', "Last checked"), optionalDate(local.checkedAt, formatters.checkedTime)],
  ];
  byId('sync-details').innerHTML = fields.map(([name, value]) => `<dt>${name}</dt><dd>${escape(value)}</dd>`).join('');
  if (priced.length) {
    byId('chart').setAttribute('aria-label', tr(`导入记录用量 ${amount(actual)}`, `Imported usage ${amount(actual)}`));
    drawChart();
  }
}


function chartContext(canvas) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return null;
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);
  ctx.font = '11px system-ui';
  const styles = getComputedStyle(document.documentElement);
  const color = (name) => styles.getPropertyValue(name).trim();
  const colors = {
    muted: color('--muted'), grid: color('--grid'), surface: color('--surface'),
    primary: color('--chart-primary'), secondary: color('--chart-secondary'),
    tempoBase: color('--tempo-base'),
  };
  return {ctx, width, height, colors};
}

function drawChartGrid(ctx, colors, plot, labels) {
  const {left, right, top, bottom} = plot;
  ctx.fillStyle = colors.muted;
  ctx.strokeStyle = colors.grid;
  for (const [fraction, label] of labels) {
    const y = bottom - fraction * (bottom - top);
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
    ctx.fillText(label, 2, y + 4);
  }
}

function drawChartTimeAxis(ctx, colors, {left, right, bottom}, start, end) {
  const crossesDate = end - start >= 86_400_000 || new Date(start).getDate() !== new Date(end).getDate();
  const formatter = crossesDate ? formatters.dayTime : formatters.time;
  const min = formatter.format(start);
  const max = formatter.format(end);
  ctx.fillStyle = colors.muted;
  if (min === max) {
    ctx.fillText(min, (left + right - ctx.measureText(min).width) / 2, bottom + 16);
    return;
  }
  ctx.fillText(min, left, bottom + 16);
  ctx.fillText(max, right - ctx.measureText(max).width, bottom + 16);
  if (right - left >= 310) {
    const mid = formatter.format(start + (end - start) / 2);
    if (mid !== min && mid !== max) {
      ctx.fillText(mid, (left + right - ctx.measureText(mid).width) / 2, bottom + 16);
    }
  }
}

function renderTempo(items) {
  const panel = byId('tempo');
  if (!panel) return;
  const range = timeRange(items);
  panel.hidden = !range;
  if (panel.hidden) {
    tempoData = null;
    return;
  }
  const {start, end} = range;
  const span = end - start;
  const buckets = timeBuckets(items, range, span === 0 ? 1 : 20);
  const total = buckets.reduce((a, b) => a + b, 0);
  const peak = Math.max(...buckets);
  tempoData = {start, end, buckets, peak};
  byId('tempo-range').textContent = span === 0 ? tr(`${count(peak)} 个回合`, `${count(peak)} ${peak === 1 ? 'turn' : 'turns'}`) : tr(`峰值 ${count(peak)}`, `Peak ${count(peak)}`);
  byId('tempo-chart').setAttribute('aria-label', span === 0
    ? tr(`${formatters.fullTime.format(start)}，${count(peak)} 个回合`, `${formatters.fullTime.format(start)}, ${count(peak)} ${peak === 1 ? 'turn' : 'turns'}`)
    : tr(`从 ${formatters.fullTime.format(start)} 到 ${formatters.fullTime.format(end)} 分为 ${buckets.length} 段，共 ${count(total)} 个回合，单段最多 ${count(peak)} 个`, `From ${formatters.fullTime.format(start)} to ${formatters.fullTime.format(end)}. ${count(total)} turns across ${buckets.length} intervals, with a peak of ${count(peak)}.`));
  drawTempo();
}

function drawTempo() {
  if (!tempoData) return;
  const frame = chartContext(byId('tempo-chart'));
  if (!frame) return;
  const {ctx, width, height, colors} = frame;
  const {start, end, buckets, peak} = tempoData;
  const plot = {left: ctx.measureText(count(peak)).width + 12, right: width - 3, top: 9, bottom: height - 21};
  const {left, right, top, bottom} = plot;
  if (right - left < 30 || bottom <= top) return;
  const half = Math.floor(peak / 2);
  const labels = [[0, '0'], [1, count(peak)]];
  if (half) labels.splice(1, 0, [half / peak, count(half)]);
  drawChartGrid(ctx, colors, plot, labels);
  drawChartTimeAxis(ctx, colors, plot, start, end);
  const bucketWidth = (right - left) / buckets.length;
  const barWidth = Math.min(25, Math.max(1, bucketWidth * .58));
  const fill = ctx.createLinearGradient(0, top, 0, bottom);
  fill.addColorStop(0, colors.primary);
  fill.addColorStop(1, colors.tempoBase);
  ctx.fillStyle = fill;
  for (const [index, total] of buckets.entries()) {
    if (!total) continue;
    const barHeight = total / peak * (bottom - top);
    const x = left + (index + .5) * bucketWidth - barWidth / 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, bottom - barHeight, barWidth, barHeight, [3, 3, 0, 0]);
    else ctx.rect(x, bottom - barHeight, barWidth, barHeight);
    ctx.fill();
  }
}

function drawChart() {
  if (!chartData.length) return;
  const frame = chartContext(byId('chart'));
  if (!frame) return;
  const {ctx, width, height, colors} = frame;
  const fields = ['baselineUsd', 'actualUsd'].filter((field) => chartData.some((row) => row[field] != null));
  const highest = Math.max(...fields.map((field) => sum(chartData, (row) => row[field])));
  const roughStep = highest / 3 || highest;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const step = highest ? ([1, 2, 2.5, 5, 10].find((value) => value * magnitude >= roughStep) ?? 1) * magnitude || highest : 0;
  const tickCount = step ? Math.ceil(highest / step) : 0;
  const maximum = tickCount * step;
  const precision = step > 0 ? Math.min(10, Math.max(2, 1 - Math.floor(Math.log10(step)))) : 2;
  const dollars = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: precision, minimumFractionDigits: 0});
  const amountLabel = (value) => value > 0 && value < 1e-10 ? `$${value.toExponential(1)}` : dollars.format(value);
  const chartLabels = Array.from({length: tickCount + 1}, (_, index) => [tickCount ? index / tickCount : 0, amountLabel(index * step)]);
  const plot = {left: ctx.measureText(amountLabel(maximum)).width + 12, right: width - 6, top: 10, bottom: height - 22};
  const {left, right, top, bottom} = plot;
  if (right - left < 30 || bottom <= top) return;
  const start = Date.parse(chartData[0].at);
  const end = Date.parse(chartData.at(-1).at);
  drawChartGrid(ctx, colors, plot, chartLabels);
  drawChartTimeAxis(ctx, colors, plot, start, end);
  for (const field of fields) {
    const actual = field === 'actualUsd';
    const color = actual ? colors.primary : colors.secondary;
    let cumulative = 0;
    const points = [[left, bottom]];
    for (const row of chartData) {
      if (row[field] == null) continue;
      cumulative += row[field];
      const ratio = start === end ? 1 : (Date.parse(row.at) - start) / (end - start);
      const value = maximum ? cumulative / maximum : 0;
      points.push([left + ratio * (right - left), bottom - value * (bottom - top)]);
    }
    const [x, y] = points.at(-1);
    if (actual && cumulative > 0) {
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for (const point of points.slice(1)) ctx.lineTo(...point);
      ctx.lineTo(x, bottom);
      ctx.closePath();
      ctx.globalAlpha = .12;
      ctx.fillStyle = color;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    if (!actual) ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(x, y, 3.2, 0, 2 * Math.PI);
    ctx.fillStyle = colors.surface;
    ctx.fill();
    ctx.stroke();
  }
}

new ResizeObserver(drawChart).observe(byId('chart-wrap'));
new ResizeObserver(drawTempo).observe(byId('tempo'));
