export function activityFor(row, byRun) {
  if (row.origin === 'grok') return byRun.get(row.id);
  if (row.origin !== 'workbench') return undefined;
  const linked = byRun.get(row.observedId);
  return linked?.handoffId === row.id && linked?.agentKey === row.targetKey ? linked : undefined;
}

export function statusFor(row, byRun) {
  return activityFor(row, byRun)?.status ?? (row.origin === 'grok' ? 'observed' : row.status ?? 'unknown');
}

export const isAwaiting = row => row.status === 'dispatching' || row.status === 'handed-off';

export function matchesStatus(row, status, byRun) {
  if (!status) return true;
  return status === 'awaiting' ? isAwaiting(row) : statusFor(row, byRun) === status;
}

export function eventsInPeriod(rows, days, now = Date.now()) {
  if (!days) return rows;
  const start = now - days * 86_400_000;
  return rows.filter(row => {
    const at = Date.parse(row.at);
    return at >= start && at <= now;
  });
}

export function eventMetrics(rows, byRun) {
  const ignored = [], observed = [], pending = [];
  for (const row of rows) {
    const run = activityFor(row, byRun);
    if (row.status === 'ignored') ignored.push(row);
    if (row.origin === 'grok' || row.status === 'confirmed') observed.push(row);
    if (row.status === 'draft' || isAwaiting(row) || (run && run.status !== 'completion-unconfirmed')) pending.push(row);
  }
  return {ignored, observed, pending};
}

export function timeRange(rows) {
  let start = Infinity;
  let end = -Infinity;
  for (const row of rows) {
    const time = Date.parse(row.at);
    if (!Number.isFinite(time)) continue;
    start = Math.min(start, time);
    end = Math.max(end, time);
  }
  return start <= end ? {start, end} : null;
}

// Use the same time axis across the four summary charts, even for sparse series.
export function timeBuckets(rows, {start, end}, segments) {
  const counts = Array(segments).fill(0);
  for (const row of rows) {
    const at = Date.parse(row.at);
    if (!Number.isFinite(at) || at < start || at > end) continue;
    const index = start === end ? segments - 1 : Math.min(segments - 1, Math.floor((at - start) / (end - start) * segments));
    counts[index]++;
  }
  return counts;
}
