import { remaining, elapsed, focusLog, duration } from './model.js';
import { sameTimerState } from './storage.js';

function newRound(info, minutes, rest, now = Date.now()) {
  const base = { ...info, id:crypto.randomUUID(), startTime:now, rest:false, paused:false };
  if (minutes === 'open') return { ...base, mode:'open', pausedMs:0 };
  const length = minutes*60000;
  return { ...base, mode:'countdown', length, targetEndTime:now+length, restLength:rest*60000 };
}

function pauseRound(current, now) {
  if (current.mode === 'open') return { ...current, paused:true, pausedAt:Math.max(current.startTime+(current.pausedMs || 0),now) };
  return { ...current, paused:true, pausedAt:Math.min(current.targetEndTime,now), left:remaining(current,now) };
}

function resumeRound(current, now) {
  const {pausedAt,left,...run} = current;
  if (run.mode === 'open') return { ...run, paused:false, pausedMs:(run.pausedMs || 0) + Math.max(0,now-pausedAt) };
  return { ...run, paused:false, targetEndTime:now+left };
}

export function setupTimer($, storage, message, recorded) {
  const prefs = { mode:'countdown', length:25, rest:5, sound:true, notify:false, ...storage.getSettings() };
  let timer = storage.getTimer(), busy = false, audio, timeout;
  const tag = $('#pomoTag'), length = $('#pomoLength'), rest = $('#pomoRest');
  const start = $('#pomoStart'), finish = $('#pomoFinish');
  const modes = $('#pomoMode'), title = $('#pomoTitle');
  // A planner handoff is a local draft. It has no round ID or start time until Start.
  let prepared = null, sharedTags = null;
  const options = () => prepared || prefs;
  const currentMode = () => timer ? timer.mode || 'countdown' : options().mode;
  const planRound = () => !!timer?.planId && !timer.rest;
  const linked = () => (timer || prepared)?.planId;
  length.value = prefs.length;
  rest.value = prefs.rest;
  $('#pomoSound').checked = prefs.sound;
  $('#pomoNotify').checked = prefs.notify && window.Notification?.permission === 'granted';

  function persistPrefs() {
    try {
      const { mode, length, rest, tagId, sound, notify } = prefs;
      storage.saveSettings({...storage.getSettings(), mode,length,rest,sound,notify,...(tagId ? {tagId} : {})});
    }
    catch { message('偏好设置未能保存，请检查本机存储空间。'); }
  }

  function enableAudio() {
    if (!prefs.sound) return;
    try {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      audio.resume().catch(() => {});
    } catch { /* 浏览器可禁用声音 */ }
  }
  function alertDone(text) {
    message(text);
    if (prefs.sound && audio) {
      const oscillator = audio.createOscillator(), gain = audio.createGain();
      const t = audio.currentTime;
      oscillator.frequency.value = 660;
      gain.gain.setValueAtTime(.0001,t);
      gain.gain.exponentialRampToValueAtTime(.12,t+.025);
      gain.gain.exponentialRampToValueAtTime(.0001,t+1.15);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(t);
      oscillator.stop(t+1.2);
    }
    if (prefs.notify && window.Notification?.permission === 'granted') {
      try { new Notification('番茄专注',{body:text}); }
      catch { navigator.serviceWorker?.getRegistration().then(sw=>sw?.showNotification('番茄专注',{body:text})).catch(()=>{}); }
    }
  }
  $('#pomoSound').onchange = e => {
    prefs.sound = e.target.checked;
    enableAudio();
    persistPrefs();
  };
  $('#pomoNotify').onchange = async e => {
    const box = e.target;
    if (box.checked) {
      try { box.checked = await window.Notification.requestPermission() === 'granted'; }
      catch { box.checked = false; }
      if (!box.checked) message('通知未获授权或此浏览器不支持。');
    }
    prefs.notify = box.checked;
    persistPrefs();
  };

  let tasks = [];
  function updateTags(tags, selected = tag.value || prefs.tagId) {
    const available = (sharedTags || tags).filter(t => !t.deleted);
    for (const t of linked() || prepared ? [] : tasks) {
      available.push({ id:'task:' + t.id, name:t.text.trim().slice(0,160), color:'#0f766e' });
    }
    const fixed = timer?.tag || prepared?.tag;
    if (fixed) {
      const index = available.findIndex(t => t.id === fixed.id);
      if (index < 0) available.push(fixed);
      else available[index] = fixed;
    }
    tag.replaceChildren();
    const doc = tag.ownerDocument;
    const labels = doc.createElement('optgroup'), pending = doc.createElement('optgroup');
    labels.label = sharedTags ? '计划标签' : '专注标签';
    pending.label = '未完成任务';
    for (const t of available) {
      const opt = new Option(t.name, t.id);
      opt.dataset.color = t.color;
      (t.id.startsWith('task:') ? pending : labels).append(opt);
    }
    tag.append(labels);
    if (pending.childElementCount) tag.append(pending);
    tag.value = fixed?.id || selected;
    if (tag.selectedIndex < 0) tag.selectedIndex = 0;
    render();
  }
  function savePrefs() {
    if (timer) return;
    const config = options();
    if (config.mode !== 'open') {
      if (!length.checkValidity() || !rest.checkValidity()) return;
      Object.assign(config, { length:+length.value, rest:+rest.value });
    }
    config.tagId = tag.value;
    if (!prepared) persistPrefs();
    render();
  }
  function selectSubject(id) {
    if (busy || timer || linked()) return false;
    const tags = sharedTags || storage.snapshot().tags;
    const t = tags.find(item=>item.id===id && !item.deleted && !item.id.startsWith('task:'));
    if (!t) return false;
    options().tagId = id;
    if (!prepared) persistPrefs();
    updateTags(tags,id);
    return true;
  }
  tag.onchange = () => {
    if (timer || linked()) return updateTags(storage.snapshot().tags);
    savePrefs();
  };
  $('#pomoDetach').onclick = () => {
    if (busy || timer || !prepared) return;
    prepared = null;
    updateTags(storage.snapshot().tags,prefs.tagId || '');
  };
  length.onchange = rest.onchange = savePrefs;
  if (modes) modes.onclick = e => {
    const mode = e.target.closest('[data-mode]')?.dataset.mode;
    if (timer || !['open','countdown'].includes(mode)) return;
    options().mode = mode;
    if (!prepared) persistPrefs();
    render();
  };
  $('#pomoPresets').onclick = e => {
    if (!timer && currentMode() !== 'open' && e.target.dataset.min) { length.value = e.target.dataset.min; savePrefs(); }
  };

  function hasChanged() {
    const stored = storage.getTimer();
    if (sameTimerState(timer,stored)) return false;
    timer = stored;
    if (timer) prepared = null;
    updateTags(storage.snapshot().tags,prefs.tagId);
    message('计时已在其他窗口更改，已采用最新状态。');
    return true;
  }
  function commit(value) {
    if (hasChanged()) return false;
    try { storage.saveTimer(value); }
    catch { message('无法保存计时状态，请检查本机存储空间。'); return false; }
    timer = value;
    prepared = null;
    if (timer) render();
    else updateTags(storage.snapshot().tags,prefs.tagId || '');
    return true;
  }
  function render() {
    const onBreak = timer?.rest;
    const config = options();
    const open = currentMode() === 'open';
    const selected = tag.selectedOptions[0];
    $('.pomo-clock').classList.toggle('is-open',open);
    const color = timer?.tag.color || selected?.dataset.color || '#34aa88';
    $('.pomo-clock').style.setProperty('--pomo-color',color);
    // Preserve the actual swatch. Very light plan labels need more contrast on the dial.
    const [r,g,b] = color.slice(1).match(/../g).map(x=>parseInt(x,16));
    $('.pomo-clock').classList.toggle('pale-label',r*.299 + g*.587 + b*.114 > 185);
    if (title) {
      title.textContent = linked() ? (timer || prepared).tag.name : timer?.title || prepared?.title || '';
      title.hidden = !title.textContent;
    }
    $('#pomoDetach').hidden = !prepared;
    $('.pomo-select').hidden = $('#pomoTags').hidden = !!linked();
    $('.pomo-clock').classList.toggle('is-prepared',!!prepared);
    if (modes) for (const b of modes.querySelectorAll('[data-mode]')) {
      b.setAttribute('aria-pressed',b.dataset.mode === currentMode());
      b.disabled = !!timer;
    }
    tag.disabled = $('#pomoTags').disabled = !!timer || !!linked();
    for (const control of [length,rest,...$('#pomoPresets').children]) control.disabled = !!timer || open;
    length.value = timer && !timer.rest && !open ? timer.length/60000 : config.length;
    rest.value = timer && !open ? timer.restLength/60000 : config.rest;
    for (const b of $('#pomoPresets').children) b.setAttribute('aria-pressed',+b.dataset.min === +length.value);
    start.textContent = !timer ? '开始专注' : timer.paused ? '继续' : '暂停';
    start.disabled = busy || !selected;
    $('.pomo-clock .pomo-actions').hidden = !timer;
    finish.hidden = !!onBreak;
    finish.textContent = open ? '结束并保存' : '提前结束并保存记录';
    $('#pomoDrop').textContent = onBreak ? '跳过休息' : '放弃';
    $('#pomoPhase').textContent = prepared ? '待开始' : !timer ? '准备专注' : timer.paused ? '已暂停' : onBreak ? '休息中' : '专注中';
    $('#pomoHint').textContent = prepared ? '点击开始后计时' : open ? (timer?.paused ? '暂停期间不计时' : '正计时 · 手动结束') :
      !timer ? (prefs.rest ? '休息 ' + prefs.rest + ' 分钟' : '不休息') :
      timer.paused ? timer.tag.name : new Date(timer.targetEndTime).toTimeString().slice(0,5) + ' 结束';
    tick();
  }
  function tick() {
    clearTimeout(timeout);
    const mode = currentMode(), open = mode === 'open';
    const total = timer?.length ?? options().length * 60000;
    const ms = open ? (timer ? elapsed(timer) : 0) : timer ? remaining(timer) : total;
    const seconds = open ? Math.floor(ms/1000) : Math.ceil(ms/1000);
    const clock = $('#pomoTime');
    const hasHours = open && seconds >= 3600;
    clock.classList.toggle('has-hours',hasHours);
    const parts = hasHours ? [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60] : [Math.floor(seconds/60),seconds%60];
    clock.textContent = parts.map(s=>String(s).padStart(2,'0')).join(':');
    clock.dispatchEvent(new clock.ownerDocument.defaultView.CustomEvent('pomo:tick', {
      bubbles: true, detail: { active: !!timer, prepared: !!prepared, paused: !!timer?.paused, phase: $('#pomoPhase').textContent,
        time: clock.textContent, mode, defaultMode:prefs.mode, minutes:prefs.length, planId:planRound() ? timer.planId : '' }
    }));
    $('#pomoRing').style.strokeDashoffset = String(open ? 100 - 100 * (ms%60000)/60000 : 100 - 100 * ms / total);
    if (!timer || timer.paused || busy) return;
    if (!open && ms <= 0) { complete(); return; }
    timeout = setTimeout(tick,open ? 1000-ms%1000 : (ms-1)%1000 + 1);
  }

  async function complete(early = false) {
    if (busy || !timer || hasChanged()) return;
    busy = true;
    clearTimeout(timeout);
    const current = timer;
    let text, natural, log;
    try {
      const now = Date.now();
      natural = current.mode !== 'open' && (!early || remaining(current,now) === 0);
      log = current.rest ? null : focusLog(current,now);
      if (log && log.durationMinutes <= 0) { message('尚无可记录时长。'); return; }
      const breakTime = current.mode === 'open' ? 0 : current.restLength;
      const begin = natural ? current.targetEndTime : now;
      const next = !current.rest && breakTime && begin + breakTime > now ?
        { ...current, id:crypto.randomUUID(), parentId:current.id, rest:true, paused:false, length:breakTime,
          startTime:begin, targetEndTime:begin+breakTime } : null;
      // 结束记录与休息快照一次提交，避免重启或多标签页重复结算。
      const saved = await storage.finish(current,log,next);
      timer = storage.getTimer();
      if (!saved) return;
      text = current.rest ? '休息结束' : '已记录 ' + current.tag.name + ' ' + duration(log.durationMinutes);
    } catch {
      message('本机保存失败，请检查浏览器存储空间后重试。');
      if (timer && !timer.paused && timer.mode !== 'open') timer = pauseRound(timer,Date.now());
      return;
    } finally { busy = false; updateTags(storage.snapshot().tags,prefs.tagId || ''); }
    if (!current.rest) recorded(log,current);
    if (natural) alertDone(text);
    else message(text);
  }
  start.onclick = () => {
    if (busy || hasChanged()) return;
    enableAudio();
    const now = Date.now();
    if (!timer) {
      const config = options();
      if (config.mode !== 'open' && (!length.reportValidity() || !rest.reportValidity())) return;
      savePrefs();
      const opt = tag.selectedOptions[0];
      if (!opt) return;
      commit(newRound({tag:{id:opt.value,name:opt.textContent,color:opt.dataset.color},
        ...(prepared ? {title:prepared.title} : {}),
        ...(prepared?.planId ? {planId:prepared.planId} : {}),
        ...(prepared?.taskId ? {taskId:prepared.taskId} : opt.value.startsWith('task:') ? {taskId:opt.value.slice(5)} : {})},
        config.mode === 'open' ? 'open' : config.length,config.rest,now));
    } else if (timer.paused) commit(resumeRound(timer,now));
    else if (remaining(timer,now) === 0) complete();
    else commit(pauseRound(timer,now));
  };
  finish.onclick = () => complete(true);
  $('#pomoDrop').onclick = () => {
    if (busy || !timer || hasChanged()) return;
    if (remaining(timer) === 0) return complete();
    if (timer.rest || confirm('放弃本次专注？已用时间将不计入统计。')) commit(null);
  };
  return {
    updateTags,selectSubject,
    setLabels(labels) {
      const selected = sharedTags ? tag.value : options().tagId;
      sharedTags = labels;
      updateTags(labels,selected);
    },
    repeat(previous) {
      const active = storage.getTimer();
      if (busy || (active && (!active.rest || active.parentId !== previous.id))) {
        throw new Error('已有其他计时，请先结束当前一轮。');
      }
      const { tag,planId,taskId,title } = previous;
      const minutes = previous.mode === 'open' ? 'open' : previous.length/60000;
      if (!commit(newRound({tag,planId,taskId,title:planId ? tag.name : title},minutes,previous.restLength/60000 || 0))) throw new Error('无法开始新一轮计时。');
      updateTags(storage.snapshot().tags);
    },
    launch({id,name,minutes,planId,taskId,tag:subject,prepare}) {
      if (busy || timer || storage.getTimer()) return '已有计时或休息，请先结束当前一轮。';
      if (!name?.trim()) return '请输入要专注的内容。';
      if (minutes !== 'open' && (!Number.isInteger(minutes) || minutes < 1 || minutes > 720)) return '请设置 1–720 分钟或选择正计时。';
      const title = (planId ? subject?.name || '其他' : name.trim()).slice(0,160);
      if (prepare || planId || id?.startsWith('plan:')) {
        prepared = {title,planId,taskId,tag:planId ? subject || {id:'plan-tag:其他',name:title,color:'#0f766e'} : null,
          mode:minutes === 'open' ? 'open' : 'countdown',length:minutes === 'open' ? prefs.length : minutes,
          rest:prefs.rest,tagId:prefs.tagId};
        updateTags(storage.snapshot().tags,prefs.tagId || '');
        return '';
      }
      enableAudio();
      const tag = subject ? {id:subject.id,name:subject.name,color:subject.color} : {id,name:title,color:'#288a83'};
      const target = newRound({tag,title,
        ...(id?.startsWith('task:') || taskId ? {taskId:taskId || id.slice(5)} : {})},
        minutes,prefs.rest);
      if (!commit(target)) return '无法保存计时状态。';
      updateTags(storage.snapshot().tags);
      return '';
    },
    setTasks(rows) { tasks = rows; },
    restore() {
      if (busy) return;
      timer = storage.getTimer();
      if (timer) prepared = null;
      Object.assign(prefs,storage.getSettings());
      length.value = prefs.length;
      rest.value = prefs.rest;
      $('#pomoSound').checked = prefs.sound;
      $('#pomoNotify').checked = prefs.notify && window.Notification?.permission === 'granted';
      updateTags(storage.snapshot().tags,options().tagId);
    }
  };
}
