export const initialTags = [
  ['math', '考研数学', '#ed7969'], ['english', '英语', '#548dd2'],
  ['major', '专业课', '#34aa88'], ['lab', '实验', '#9877d4'], ['politics', '政治', '#edb449']
].map(([id, name, color]) => ({ id: 'tag_' + id, name, color, updatedAt: 0 }));

const pad = value => String(value).padStart(2, '0');
export function localDay(time = Date.now()) {
  const date = new Date(time);
  return [String(date.getFullYear()).padStart(4, '0'), pad(date.getMonth()+1), pad(date.getDate())].join('-');
}

export function shift(day, days) {
  const date = new Date(day + 'T12:00:00');
  date.setDate(date.getDate() + days);
  return localDay(date);
}

export function daysBetween(start, end) {
  return (Date.parse(end) - Date.parse(start)) / 86400000 + 1;
}

export function period(mode, anchor, offset = 0, end = anchor) {
  if (mode === 'custom') {
    const delta = offset * daysBetween(anchor, end);
    return [shift(anchor, delta), shift(end, delta)];
  }
  const date = new Date(anchor + 'T12:00:00');
  if (mode === 'month') {
    date.setMonth(date.getMonth() + offset, 1);
    const start = localDay(date);
    date.setMonth(date.getMonth()+1, 0);
    return [start, localDay(date)];
  }
  if (mode === 'week') {
    const start = shift(anchor, 7 * offset - (date.getDay()+6)%7);
    return [start, shift(start, 6)];
  }
  return [shift(anchor, offset), shift(anchor, offset)];
}

export function summarize(logs, start, end) {
  let total = 0, count = 0;
  const days = new Set(), groups = new Map();
  for (const log of logs) {
    if (start && (log.dateStr < start || log.dateStr > end)) continue;
    count++;
    days.add(log.dateStr);
    total += log.durationMinutes;
    const group = groups.get(log.tagId) || { value: 0, latest: -1 };
    if (group.latest <= log.endTime) {
      Object.assign(group, { name: log.tagName, color: log.color, latest: log.endTime });
    }
    group.value += log.durationMinutes;
    groups.set(log.tagId, group);
  }
  const divisor = start ? daysBetween(start, end) : days.size;
  return { count, total, average: total / (divisor || 1), groups: [...groups.values()].sort((a,b) => b.value - a.value) };
}

export function duration(minutes) {
  if (minutes > 0 && minutes < 1) return Math.max(1, Math.round(minutes*60)) + '秒';
  const rounded = Math.round(minutes);
  return Math.floor(rounded/60) + '小时' + rounded%60 + '分钟';
}

export function remaining(timer, now = Date.now()) {
  if (timer.mode === 'open') return null;
  return timer.paused ? timer.left : Math.max(0, Math.min(timer.length, timer.targetEndTime - now));
}

// A stopwatch needs no deadline. Record only the first start and completed
// pauses, freezing the current interval at its pause time when applicable.
export function elapsed(timer, now = Date.now()) {
  if (timer.mode !== 'open') return timer.length - remaining(timer, now);
  return Math.max(0, (timer.paused ? timer.pausedAt : now) - timer.startTime - (timer.pausedMs || 0));
}

export function focusLog(timer, now = Date.now()) {
  const { id, startTime, tag, targetEndTime } = timer;
  const open = timer.mode === 'open';
  const endTime = timer.paused ? timer.pausedAt : open ? now : Math.min(now, targetEndTime);
  return {
    id, tagId: tag.id, tagName: tag.name, color: tag.color, startTime, endTime,
    durationMinutes: elapsed(timer, now) / 60000, dateStr: localDay(startTime),
    ...(open ? {mode:'open'} : {}),
    title: timer.planId ? tag.name : timer.title || tag.name,
    ...(timer.taskId || tag.id.startsWith('task:') ? { taskId: timer.taskId || tag.id.slice(5) } : {}),
    ...(timer.planId ? { planId: timer.planId } : {})
  };
}

export function csv(logs) {
  const quote = value => '"' + String(value).replace(/"/g, '""') + '"';
  const safe = text => /^[\s]*[=+@-]/.test(text) ? "'" + text : text || '';
  const stamp = time => localDay(time) + ' ' + new Date(time).toTimeString().slice(0,8);
  return '\uFEFF' + [['日期','开始时间','结束时间','标签','时长（分钟）','标题','任务ID','计划ID','复盘'], ...logs.map(log => [
    log.dateStr, stamp(log.startTime), stamp(log.endTime),
    safe(log.tagName), Number(log.durationMinutes.toFixed(3)),
    safe(log.title), safe(log.taskId), safe(log.planId), safe(log.note)
  ])].map(row => row.map(quote).join(',')).join('\r\n');
}

// 仅供预览，永远不传给存储层。
export function demoLogs() {
  const logs = [];
  for (let i = 0; i < 30; i++) {
    const day = shift(localDay(), -i);
    let startTime = +new Date(day + 'T08:00:00');
    const count = 5 + Math.floor(Math.random()*3);
    for (let j = 0; j < count; j++) {
      const tag = initialTags[(i+j)%5];
      const length = [25,45,60][Math.floor(Math.random()*3)]*60000;
      const targetEndTime = startTime + length;
      logs.push(focusLog({id: crypto.randomUUID(), tag, startTime, length, targetEndTime}, targetEndTime));
      startTime = targetEndTime + 600000;
    }
  }
  return logs;
}
