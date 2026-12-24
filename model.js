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

// Only these task fields cross devices. The original row (including notes and
// any plugin fields) stays on the desktop and is used as the POST base.
const agendaFields = {
  title:['title'], project:['project'], tag:['tag'], lane:['lane'], priority:['priority'],
  date:['date','unscheduled'], time:['allDay','startTime','endTime','goalMinutes'],
  manualDone:['manualDone'], createdAt:['createdAt']
};
const agendaSame = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const agendaText = (value, max) => typeof value==='string' && value.trim() && value.length<=max;
const agendaId = value => agendaText(value,160) && !['constructor','prototype','__proto__'].includes(value);
const agendaWriter = id => typeof id==='string' && /^[a-f0-9]{32}$/.test(id);
function agendaCheck(ok) {
  if (!ok) throw new Error('计划数据格式无效，已停止同步并保留原件。');
}
function agendaTask(input) {
  agendaCheck(agendaId(input?.id) && agendaText(input.title,10000));
  const {id,title,project='日常计划',priority='medium',createdAt=0,manualDone=false,
    tag=({数学:'考研高数',英语:'考研英语',信号与系统:'考研信号'})[input.subject] || '其他',
    lane=['AI','项目'].includes(tag) ? 'windows' : 'mac',
    unscheduled=!input.date,allDay=false,date='',startTime='08:00'} = input;
  agendaCheck(agendaText(project,200) && agendaText(tag,40) && !tag.startsWith('plan-tag:') &&
    ['mac','windows'].includes(lane) && ['high','medium','low'].includes(priority) &&
    Number.isSafeInteger(createdAt) && createdAt>=0 &&
    [manualDone,unscheduled,allDay].every(x=>typeof x==='boolean'));
  agendaCheck(typeof date==='string' && ((unscheduled && date==='') ||
    (/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().slice(0,10)===date)));
  const minutes = value => {
    agendaCheck(typeof value==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value));
    return Number(value.slice(0,2))*60 + Number(value.slice(3));
  };
  const start = minutes(startTime);
  const fallback = Math.min(1439,start+(input.goalMinutes ?? 60));
  const endTime = input.endTime ?? String(Math.floor(fallback/60)).padStart(2,'0') + ':' + String(fallback%60).padStart(2,'0');
  const span = minutes(endTime)-start, goalMinutes=input.goalMinutes ?? span;
  agendaCheck(span>0 && Number.isInteger(goalMinutes) && goalMinutes>0 && goalMinutes<=1440);
  return {id,title,project,tag,lane,priority,date:unscheduled ? '' : date,unscheduled,allDay,
    startTime,endTime,goalMinutes,manualDone,createdAt};
}

// A sparse version vector per edited field avoids relying on phone/PC clock
// agreement. All untouched fields share the initial revision of the row.
function agendaJoin(...versions) {
  const counts = new Map();
  for (const rev of versions) {
    agendaCheck(rev && typeof rev==='object' && !Array.isArray(rev) && Object.keys(rev).length);
    for (const [writer,n] of Object.entries(rev)) {
      agendaCheck(agendaWriter(writer) && Number.isSafeInteger(n) && n>0);
      counts.set(writer,Math.max(n,counts.get(writer) || 0));
    }
  }
  return Object.fromEntries([...counts].sort());
}
const agendaRevision = row => agendaJoin(row.rev,...Object.values(row.edits || {}));
const agendaChanged = (a,b,keys) => keys.some(key=>a[key]!==b[key]);
function agendaChange(rows,id,task,writer) {
  const prev=rows.get(id);
  if (agendaSame(prev?.task,task)) return;
  const counts=prev ? agendaRevision(prev) : {};
  counts[writer]=(counts[writer] || 0)+1;
  const rev=agendaJoin(counts);
  if (!task) return rows.set(id,{id,rev,deleted:true});
  if (!prev?.task) return rows.set(id,{id,rev,task});
  const edits={...prev.edits};
  for (const [name,keys] of Object.entries(agendaFields)) {
    if (agendaChanged(prev.task,task,keys)) edits[name]=rev;
  }
  rows.set(id,{id,rev:prev.rev,task,edits});
}
function agendaConflict(task) {
  throw new Error('计划「'+task.title.slice(0,32)+'」在两端有冲突。已保留两端，请将冲突内容改为一致后重试。');
}
function agendaMerge(a,b) {
  if (!a || agendaSame(a,b)) return b;
  const {id}=a;
  if (a.deleted || b.deleted) {
    const left=agendaRevision(a), right=agendaRevision(b), rev=agendaJoin(left,right);
    if (a.deleted && b.deleted) return {id,rev,deleted:true};
    if (agendaSame(left,right)) agendaConflict(a.task || b.task);
    if (agendaSame(rev,left)) return a;
    if (agendaSame(rev,right)) return b;
    agendaConflict(a.task || b.task);
  }
  const rev=agendaJoin(a.rev,b.rev), edits={}, task={id};
  for (const [name,keys] of Object.entries(agendaFields)) {
    const left=a.edits?.[name] || a.rev, right=b.edits?.[name] || b.rev;
    const merged=agendaJoin(left,right);
    const takeLeft=agendaSame(merged,left), takeRight=agendaSame(merged,right);
    if (takeLeft===takeRight && agendaChanged(a.task,b.task,keys)) agendaConflict(a.task);
    for (const key of keys) task[key]=(takeLeft ? a : b).task[key];
    if (!agendaSame(merged,rev)) edits[name]=merged;
  }
  return {id,rev,task,...(Object.keys(edits).length ? {edits} : {})};
}
function agendaRows(data) {
  agendaCheck(data?.version===1 && Array.isArray(data.rows) && data.rows.length<=100000);
  const rows=new Map();
  for (const row of data.rows) {
    agendaCheck(agendaId(row?.id) && !rows.has(row.id));
    const {id}=row, rev=agendaJoin(row.rev);
    if (row.deleted===true) {
      agendaCheck(!Object.hasOwn(row,'task') && !Object.hasOwn(row,'edits'));
      rows.set(id,{id,rev,deleted:true});
      continue;
    }
    const task=agendaTask(row.task), edits={};
    agendaCheck(!Object.hasOwn(row,'deleted') && task.id===id &&
      Object.keys(task).every(key=>row.task[key]===task[key]));
    if (row.edits!==undefined) {
      agendaCheck(row.edits && typeof row.edits==='object' && !Array.isArray(row.edits));
      for (const key of Object.keys(row.edits)) {
        agendaCheck(Object.hasOwn(agendaFields,key));
      }
      for (const key of Object.keys(agendaFields)) if (Object.hasOwn(row.edits,key)) edits[key]=agendaJoin(row.edits[key]);
    }
    rows.set(id,{id,rev,task,...(Object.keys(edits).length ? {edits} : {})});
  }
  return rows;
}
const agendaAutomatic=t=>t.lane==='windows' || (!t.lane && ['AI','项目'].includes(t.tag));
function agendaDesktop(rows,plan,writer) {
  agendaCheck(Array.isArray(plan?.studyPlanTasks) && plan.studyPlanTasks.length<=50000);
  const current=new Map();
  for (const raw of plan.studyPlanTasks) {
    if (agendaAutomatic(raw)) continue;
    const task=agendaTask(raw);
    agendaCheck(!current.has(task.id));
    current.set(task.id,task);
    agendaChange(rows,task.id,task,writer);
  }
  // Missing means deleted only for IDs in this file's own previous snapshot.
  for (const id of rows.keys()) if (!current.has(id)) agendaChange(rows,id,undefined,writer);
  return current;
}
function agendaPatch(base,current,rows) {
  const tasks=[];
  const existing=new Set(base.studyPlanTasks.map(t=>t.id));
  for (const raw of base.studyPlanTasks) {
    if (agendaAutomatic(raw)) {tasks.push(raw);continue;}
    const after=rows.get(raw.id).task, before=current.get(raw.id);
    if (!after) continue;
    const patch={...raw};
    for (const key of Object.keys(after)) {
      if (before[key]!==after[key]) patch[key]=after[key];
    }
    tasks.push(patch);
  }
  for (const {id,task} of rows.values()) if (task && !existing.has(id)) tasks.push(task);
  return {...base,studyPlanTasks:tasks};
}
async function agendaRequest(data) {
  const response=await fetch('/api/plans',{method:data ? 'POST' : 'GET', cache:'no-store',
    redirect:'error',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json'},
    body:data && JSON.stringify(data)});
  if (!response.ok) throw new Error('本机计划读取或保存失败（'+response.status+'），请检查计划后重试。');
  return response.json();
}

export class MobileAgenda {
  constructor({store,desktop=false}) {
    this.store=store;
    this.desktop=desktop;
  }
  load(key) {
    const raw=this.store.getItem(key);
    if (raw===null) return {writer:crypto.randomUUID().replaceAll('-',''),rows:new Map()};
    const data=JSON.parse(raw);
    agendaCheck(agendaWriter(data?.writer));
    if (this.desktop) agendaCheck(agendaText(data.source,32767));
    return {writer:data.writer,source:data.source,rows:agendaRows(data)};
  }
  save(key,{rows,writer,source}) {
    // Canonical ordering prevents another PATCH just because devices inserted
    // independent rows in a different order. Local binding never leaves here.
    const wire={version:1,rows:[...rows.values()].sort((a,b)=>a.id<b.id ? -1 : a.id>b.id ? 1 : 0)};
    const raw=JSON.stringify({...wire,writer,source});
    if (raw!==this.store.getItem(key)) this.store.setItem(key,raw);
    return wire;
  }
  tasks() {
    return [...this.load('pomo_agenda').rows.values()].filter(row=>row.task?.lane==='mac').map(row=>row.task);
  }
  edit(task,previous) {
    if (this.desktop) throw new Error('请在电脑计划页编辑。');
    const local=this.load('pomo_agenda'), id=task?.id ?? previous?.id;
    const row=local.rows.get(id);
    if (previous ? previous.id!==id || !agendaSame(row?.task,agendaTask(previous)) : row) {
      throw new Error('这条计划已经变动，请重新打开后再编辑。');
    }
    agendaChange(local.rows,id,task,local.writer);
    this.save('pomo_agenda',local);
    return task || previous;
  }
  put(task,previous=null) {
    return this.edit(agendaTask({...task,lane:'mac',id:task.id ?? previous?.id ?? crypto.randomUUID(),
      createdAt:task.createdAt ?? previous?.createdAt ?? Date.now()}),previous);
  }
  remove(task) { return this.edit(undefined,task); }
  async exchange(scope,remote,ensureCurrent=()=>{}) {
    agendaCheck(agendaText(scope,160));
    const incoming=remote===null ? new Map() : agendaRows(remote);
    const key=this.desktop ? 'pomo_agenda_desktop:'+scope.toLowerCase() : 'pomo_agenda';
    ensureCurrent();
    const snapshot=this.desktop ? await agendaRequest() : null;
    ensureCurrent();
    const local=this.load(key);
    let current;
    if (this.desktop) {
      const file=snapshot?.config?.dataFile;
      agendaCheck(agendaText(file,32767));
      if (local.source && local.source!==file) throw new Error('计划文件已切换，已暂停计划同步。请切回原文件或改用新 Gist。');
      local.source=file;
      current=agendaDesktop(local.rows,snapshot.plan,local.writer);
    }
    for (const [id,row] of incoming) local.rows.set(id,agendaMerge(local.rows.get(id),row));
    // A move to the desktop-only lane retires the phone copy without touching the actual row.
    const blocked=new Set(snapshot?.plan.studyPlanTasks.filter(agendaAutomatic).map(t=>t.id));
    for (const [id,row] of local.rows) if (row.task && (row.task.lane==='windows' || blocked.has(id))) {
      agendaChange(local.rows,id,undefined,local.writer);
    }
    if (this.desktop) {
      const base=snapshot.plan, plan=agendaPatch(base,current,local.rows);
      if (!agendaSame(plan,base)) {
        ensureCurrent();
        const result=await agendaRequest({base,plan,dataFile:local.source});
        ensureCurrent();
        // The server's three-way merge may include newer edits from the desktop.
        agendaDesktop(local.rows,result.plan,local.writer);
        globalThis.document?.querySelector('#plansFrame')?.contentWindow?.postMessage(
          {type:'plans-refresh'},location.origin);
      }
    }
    ensureCurrent();
    // A failed cloud PATCH can replay these same versions against the old Gist.
    return this.save(key,local);
  }
}
