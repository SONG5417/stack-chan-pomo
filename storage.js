import { initialTags, localDay } from './model.js';

const fileName = 'pomodoro-data.json';
const validText = x => typeof x === 'string' && x.trim() && x.length <= 160;
const validColor = x => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
const timestamp = x => Number.isSafeInteger(x) && x >= 0 && x <= 8640000000000000;
function binding(value) {
  const result = {};
  for (const key of ['taskId','planId','title']) {
    if (value[key] == null) continue;
    check(validText(value[key]));
    result[key] = value[key];
  }
  return result;
}
function check(ok) {
  if (!ok) throw new Error('专注数据格式无效，已停止合并。');
}

// 白名单还保证不会把设置、口令或导入文件的其他字段带进备份。
export function parseData(data) {
  if (Array.isArray(data)) data = { pomodoro_logs: data };
  check(data && Array.isArray(data.pomodoro_logs) && Array.isArray(data.tags ?? []));
  const tags = (data.tags ?? []).map(t => {
    check(t && validText(t.id) && validText(t.name) && validColor(t.color) && timestamp(t.updatedAt ?? 0));
    return { id:t.id, name:t.name, color:t.color, updatedAt:t.updatedAt ?? 0, ...(t.deleted ? { deleted:true } : {}) };
  });
  const pomodoro_logs = data.pomodoro_logs.map(log => {
    check(log && validText(log.id) && validText(log.tagId) && validText(log.tagName) && validColor(log.color));
    const { id, tagId, tagName, color, startTime, endTime, durationMinutes, dateStr } = log;
    check(timestamp(startTime) && timestamp(endTime) && endTime >= startTime &&
      Number.isFinite(durationMinutes) && durationMinutes > 0 &&
      (log.mode === 'open' ? durationMinutes <= (endTime-startTime)/60000 : durationMinutes <= 1440) &&
      /^\d{4}-\d{2}-\d{2}$/.test(dateStr) && localDay(dateStr + 'T12:00:00') === dateStr);
    const extra = binding(log);
    if (log.mode === 'open') extra.mode = 'open';
    if (!extra.taskId && tagId.startsWith('task:') && tagId.length>5) extra.taskId = tagId.slice(5);
    if (log.note != null) {
      check(typeof log.note === 'string' && log.note.length <= 500 && timestamp(log.noteUpdatedAt ?? 0));
      extra.note = log.note;
      extra.noteUpdatedAt = log.noteUpdatedAt ?? 0;
    }
    return { id, tagId, tagName, color, startTime, endTime, durationMinutes, dateStr, ...extra };
  });
  return { pomodoro_logs, tags };
}

export function mergeData(local, incoming) {
  const logs = new Map(), tags = new Map();
  for (const data of [local, incoming]) {
    for (const log of data.pomodoro_logs) {
      const prev = logs.get(log.id);
      if (!prev) { logs.set(log.id, { ...log }); continue; }
      // 计时事实不可覆盖。复盘和归档可以分两次写入，也可以来自旧版 Gist。
      for (const key of ['taskId','planId','title']) if (!prev[key] && log[key]) prev[key] = log[key];
      if (log.note != null && (prev.note == null || log.noteUpdatedAt > prev.noteUpdatedAt ||
          (log.noteUpdatedAt === prev.noteUpdatedAt && log.note > prev.note))) {
        prev.note = log.note;
        prev.noteUpdatedAt = log.noteUpdatedAt;
      }
    }
    for (const tag of data.tags) {
      const prev = tags.get(tag.id);
      if (!prev || tag.updatedAt > prev.updatedAt ||
          (tag.updatedAt === prev.updatedAt && JSON.stringify(tag) > JSON.stringify(prev))) tags.set(tag.id, tag);
    }
  }
  return { pomodoro_logs:[...logs.values()], tags:[...tags.values()] };
}

export function parsePrefs(value) {
  check(value && typeof value === 'object' && !Array.isArray(value));
  const prefs = {};
  for (const key of ['length','rest','mode','tagId','sound','notify','whiteNoise']) {
    if (!(key in value)) continue;
    const x = value[key];
    if (key === 'length') check(Number.isInteger(x) && x >= 1 && x <= 720);
    else if (key === 'mode') check(x === 'open' || x === 'countdown');
    else if (key === 'rest') check(Number.isInteger(x) && x >= 0 && x <= 120);
    else if (key === 'tagId') check(validText(x));
    else check(typeof x === 'boolean');
    prefs[key] = x;
  }
  return prefs;
}

export function parseTimer(value) {
  if (value === null) return null;
  check(value && validText(value.id) && validText(value.tag?.id) &&
    validText(value.tag.name) && validColor(value.tag.color));
  const {id,tag,startTime,targetEndTime,length,restLength = 0,pausedAt,left} = value;
  check(timestamp(startTime) && [undefined,'countdown','open'].includes(value.mode));
  const common = { id, tag:{id:tag.id,name:tag.name,color:tag.color}, ...binding(value), startTime, paused:!!value.paused };
  if (value.mode === 'open') {
    const {pausedMs = 0} = value;
    check(!value.rest && !value.parentId && timestamp(pausedMs) && timestamp(startTime+pausedMs));
    if (value.paused) check(timestamp(pausedAt) && pausedAt >= startTime+pausedMs);
    return { ...common, mode:'open', rest:false, pausedMs, ...(value.paused ? {pausedAt} : {}) };
  }
  check(timestamp(targetEndTime) && targetEndTime >= startTime &&
    Number.isSafeInteger(length) && length > 0 && length <= 720*60000 &&
    Number.isSafeInteger(restLength) && restLength >= 0 && restLength <= 120*60000);
  if (value.paused) check(timestamp(pausedAt) && pausedAt >= startTime && pausedAt <= targetEndTime &&
    Number.isSafeInteger(left) && left >= 0 && left <= length);
  if (value.parentId) check(validText(value.parentId));
  return { ...common, ...(value.mode ? {mode:'countdown'} : {}),
    targetEndTime, length, restLength, rest:!!value.rest,
    ...(value.parentId ? {parentId:value.parentId} : {}), ...(value.paused ? {pausedAt,left} : {}) };
}

// 只接受专注领域字段。浏览器缓存、Gist 导入与服务端请求使用同一组校验。
export function parsePatch(input) {
  check(input && typeof input === 'object' && !Array.isArray(input));
  const data = parseData({pomodoro_logs:input.pomodoro_logs ?? [],tags:input.tags ?? []});
  if ('settings' in input) data.settings = parsePrefs(input.settings);
  if ('timer' in input) data.timer = parseTimer(input.timer);
  return data;
}

function locked(name, action) {
  return globalThis.navigator?.locks ? navigator.locks.request('pomo-' + name, action) : action();
}

export function isGitHubToken(value) {
  return typeof value === 'string' && /(?:^|[^a-z\d])(?:gh[pousr]_|github_pat_)/i.test(value);
}

// Parse only the two configuration values. Never display or transmit the source note.
export function credentialsFromNote(text) {
  const tokens = text.match(/\b(?:ghp_|github_pat_)[A-Za-z\d_]{20,}\b/g) || [];
  const ids = text.match(/\b[a-f\d]{20,40}\b/gi) || [];
  if (tokens.length!==1 || ids.length!==1) throw new Error('请选用只包含一个 Gist 编号和一个 GitHub 令牌的配置笔记。');
  return credentials(tokens[0],ids[0]);
}

export function credentials(token, gistId) {
  token = typeof token === 'string' ? token.trim() : '';
  const input = typeof gistId === 'string' ? gistId.trim() : '';
  if (isGitHubToken(input) || (input && input === token)) {
    throw new Error('Gist ID 栏里填了令牌。请把令牌填到 GitHub Token 栏，这里粘贴 Gist 页面链接或编号。');
  }
  if (!token) throw new Error('请填写 GitHub Token。');
  if (/[^\x21-\x7e]|:\/\//.test(token)) throw new Error('请检查 GitHub Token，去掉链接、空格或换行。');
  if (!input) throw new Error('请粘贴 Gist 页面链接或编号。');
  // Extract only the ID. Neither a pasted host nor a query string becomes part of a request.
  const page = /^https:\/\/gist\.github\.com\/(?:[a-z\d-]+\/)?([a-f\d]+)\/?(?:[?#]\S*)?$/i.exec(input);
  gistId = page?.[1] || input;
  if (!/^[a-f\d]+$/i.test(gistId)) throw new Error('请从 gist.github.com 复制具体的 Gist 页面链接，或只填末尾的十六进制编号。');
  if (gistId === token) throw new Error('GitHub Token 和 Gist ID 不能相同，请分别填写。');
  return { token, gistId };
}

function gistRequestError(response) {
  const status = response.status;
  const limited = status === 429 || (status === 403 && response.headers?.get('x-ratelimit-remaining') === '0');
  const hint = limited ? '请求过于频繁，请稍后重试。' :
    status === 401 ? '令牌无效或已过期，请更换 GitHub Token。' :
    status === 403 ? '访问被拒绝，请检查令牌的 Gist 权限。' :
    status === 404 ? '找不到该 Gist，请核对链接和令牌所属账号的访问权限。' :
    '请求失败，请稍后重试。';
  return new Error('GitHub（' + status + '）' + hint);
}

async function request(config, method = 'GET', data, revision = '') {
  const { token, gistId } = credentials(config.token, config.gistId);
  const headers = { Accept:'application/vnd.github+json', Authorization:'Bearer ' + token };
  if (data) headers['Content-Type'] = 'application/json';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch('https://api.github.com/gists/' + gistId + revision, {
      method, headers, signal:controller.signal, cache:'no-store', redirect:'error', credentials:'omit',
      body: data ? JSON.stringify({ files:{ [fileName]:{ content:JSON.stringify(data) } } }) : undefined
    });
    if (!response.ok) throw gistRequestError(response);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function readRemote(gist) {
  if (!gist?.files || gist.truncated) throw new Error('Gist 文件列表不完整，已停止同步。');
  const file = gist.files[fileName];
  if (!file) return { pomodoro_logs:[], tags:[] };
  let content = file.content;
  if (file.truncated) {
    // 大文件只读 GitHub 的版本化 raw 地址，不向其他域转发 Token。
    const url = new URL(file.raw_url);
    if (url.origin !== 'https://gist.githubusercontent.com') throw new Error('无法安全读取完整 Gist。');
    const response = await fetch(url, { cache:'no-store', credentials:'omit', redirect:'error', signal:AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error('云端文件过大且无法完整读取，已停止同步。');
    content = await response.text();
  }
  if (typeof content !== 'string') throw new Error('云端内容不完整，已停止同步。');
  let data;
  try { data = JSON.parse(content); } catch { throw new Error('云端 JSON 损坏，未覆盖。'); }
  return parseData(data && Object.keys(data).length === 0 && typeof data === 'object' ? [] : data);
}

const version = gist => gist.history?.[0]?.version;

// Only the desktop supplies this catalog. A failed read must never imply
// deletion of every plan label. No task text, editor flags or paths leave it.
async function planCatalog(read) {
  const invalid = new Error('无法读取完整计划标签，已暂停同步，请检查本机计划后重试。');
  let rows;
  try { rows = await read(); } catch { throw invalid; }
  if (!Array.isArray(rows) || !rows.length) throw invalid;
  const tags = new Map();
  for (const row of rows) {
    if (!validText(row?.id) || !row.id.startsWith('plan-tag:') || tags.has(row.id) ||
        !validText(row.name) || !validColor(row.color) || row.deleted) throw invalid;
    tags.set(row.id,{id:row.id,name:row.name,color:row.color});
  }
  return tags;
}

function planTagPatch(catalog, local, remote) {
  const existing = mergeData({pomodoro_logs:[],tags:local}, {pomodoro_logs:[],tags:remote}).tags;
  const previous = new Map(existing.filter(tag=>tag.id.startsWith('plan-tag:')).map(tag=>[tag.id,tag]));
  const changes = [];
  for (const id of new Set([...catalog.keys(), ...previous.keys()])) {
    const old = previous.get(id), current = catalog.get(id);
    if (current ? !old?.deleted && old?.name === current.name && old.color === current.color : old.deleted) continue;
    // Keep removals as tombstones, even when an offline device has a faster clock.
    const updatedAt = Math.max(Date.now(), (old?.updatedAt ?? 0) + 1);
    changes.push(current ? {...current,updatedAt} : {...old,updatedAt,deleted:true});
  }
  return changes;
}

function cloudData(data) {
  // Older plan sessions stored the full item title. Preserve it only on the device.
  return {tags:data.tags,pomodoro_logs:data.pomodoro_logs.map(log=>
    log.planId && log.title ? {...log,title:log.tagName} : log)};
}

export class FocusStorage {
  constructor(store = window.localStorage) { this.store = store; }
  read(key, fallback) {
    const value = this.store.getItem(key);
    return value === null ? fallback : JSON.parse(value);
  }
  write(key, value) {
    if (value == null) this.store.removeItem(key);
    else this.store.setItem(key, JSON.stringify(value));
  }
  getSettings() { return this.read('pomo_settings', {}); }
  saveSettings(value) { this.write('pomo_settings', value); }
  getTimer() { return this.read('pomo_timer', null); }
  saveTimer(value) { this.write('pomo_timer', value); }
  getConfig() { return this.read('pomo_gist', null); }
  saveConfig(value) { this.write('pomo_gist', value && credentials(value.token, value.gistId)); }
  snapshot() {
    return parseData({ pomodoro_logs:this.read('pomodoro_logs', []), tags:this.read('pomodoro_tags', initialTags) });
  }
  async getLogs() { return this.snapshot().pomodoro_logs; }
  async getTags() { return this.snapshot().tags; }
  async addLog(log) { return this.merge([log]); }
  async saveTags(tags) { return this.merge({ pomodoro_logs:[], tags }); }
  async merge(input) {
    const data = parseData(input);
    return locked('data', () => {
      const local = this.snapshot();
      const merged = mergeData(local, data);
      if (JSON.stringify(merged.pomodoro_logs) !== JSON.stringify(local.pomodoro_logs)) this.write('pomodoro_logs', merged.pomodoro_logs);
      if (JSON.stringify(local.tags) !== JSON.stringify(merged.tags)) this.write('pomodoro_tags', merged.tags);
      return merged;
    });
  }
  async finish(current, log, next) {
    return locked('data', () => {
      if (!sameTimerState(this.getTimer(),current)) return false;
      if (log) {
        const merged = mergeData(this.snapshot(),parseData([log]));
        this.write('pomodoro_logs',merged.pomodoro_logs);
      }
      this.saveTimer(next);
      return true;
    });
  }
  async test(config) {
    const gist = await request(config);
    const data = await readRemote(gist);
    const summary = gist.files[fileName] ? '云端有 ' + data.pomodoro_logs.length + ' 条专注记录。' :
      '尚无专注数据文件，首次同步时将创建。';
    return '读取成功。' + summary + (gist.public ? '该 Gist 公开可见，请勿同步私人内容。' : '写入权限将在同步时验证。');
  }
  async sync() {
    return locked('sync', async () => {
      const config = this.getConfig();
      if (!config) return;
      const ensureCurrent = () => {
        if (JSON.stringify(config) !== JSON.stringify(this.getConfig())) throw new Error('同步配置已更改。');
      };
      for (let attempt = 0; attempt < 3; attempt++) {
        const catalog = this.planLabels ? await planCatalog(this.planLabels) : null;
        ensureCurrent();
        const base = await request(config);
        if (base.public === true) throw new Error('此 Gist 公开可见，未上传记录。请改用专用的 Secret Gist。');
        const remote = await readRemote(base);
        ensureCurrent();
        // 网络等待期间本机可能完成新的专注，始终在锁内重新读本地。
        const changes = catalog ? planTagPatch(catalog,this.snapshot().tags,remote.tags) : [];
        const data = await this.merge(changes.length ? {...remote,tags:remote.tags.concat(changes)} : remote);
        if (base.files[fileName] && JSON.stringify(mergeData(remote, data)) === JSON.stringify(remote)) return;
        ensureCurrent();
        const result = await request(config, 'PATCH', cloudData(data));
        ensureCurrent();
        // Gist 没有跨设备事务。若读写之间插入其他提交，从历史版本补回再合并。
        const verified = await request(config);
        const latest = await readRemote(verified);
        ensureCurrent();
        const current = await this.merge(latest);
        const history = result.history?.[1] ? result.history : verified.history;
        if (version(base) && history?.[1] && history[1].version !== version(base) && history[0].version !== version(base)) {
          const index = history.findIndex(h => h.version === version(base));
          for (const entry of history.slice(1, index < 0 ? undefined : index)) {
            if (!/^[a-f\d]+$/i.test(entry.version)) throw new Error('云端版本无效。');
            const prior = await readRemote(await request(config,'GET',null,'/' + entry.version));
            ensureCurrent();
            await this.merge(prior);
          }
          continue;
        }
        if (JSON.stringify(mergeData(latest,current)) === JSON.stringify(latest)) return;
      }
      throw new Error('云端仍在变化，已保留本地合并结果，请稍后重试。');
    });
  }
}

const outboxKey = 'pomo_pending:';
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
function timerKey(value) {
  if (!value) return null;
  const key = [value.id,value.targetEndTime ?? null,!!value.paused,value.paused ? value.pausedAt : 0];
  if (value.mode === 'open') key.push('open',value.startTime,value.pausedMs || 0);
  if (value.planId && value.mode) key.push(value.planId,value.tag.id,value.tag.name,value.tag.color);
  return key;
}
export function sameTimerState(a,b) { return same(timerKey(a),timerKey(b)); }

function applyPatch(base, patch) {
  return { ...base, ...mergeData(base,patch), settings:{...base.settings,...patch.settings},
    timer:'timer' in patch ? patch.timer : base.timer };
}

// 工作台使用本机服务。静态托管的独立 PWA 仍可使用上面的 FocusStorage。
// 每次操作先单独记入待发队列。多个标签页不能用旧的整份缓存覆盖服务器。
export class BackendFocusStorage extends FocusStorage {
  constructor(store = window.localStorage, send = (...args)=>fetch(...args)) {
    super(store);
    this.send = send;
    this.queue = Promise.resolve();
    this.pending = [];
    this.online = false;
    this.onchange = () => {};
    this.onstatus = () => {};
    this.onconflict = () => {};
    // 单个损坏的缓存项不能阻止其他历史数据入库，也不能让新缓存覆盖原件。
    this.cacheProblem = false;
    const recover = (read,fallback) => {
      try { return read(); }
      catch { this.cacheProblem = true; return fallback; }
    };
    const records = (key,fallback,parse) => recover(()=>
      this.read(key,fallback).map(row=>recover(()=>parse(row),null)).filter(Boolean),fallback);
    const logs = records('pomodoro_logs',[],row=>{
      const id = row.id ?? ('legacy:'+row.startTime+':'+row.durationMinutes+':'+row.tagId).slice(0,160);
      return parseData([{...row,id}]).pomodoro_logs[0];
    });
    const tags = records('pomodoro_tags',initialTags,row=>parseData({pomodoro_logs:[],tags:[row]}).tags[0]);
    this.state = { pomodoro_logs:logs, tags,
      settings:recover(()=>parsePrefs(super.getSettings()),{}), timer:recover(()=>parseTimer(super.getTimer()),null) };
    this.migrate = !recover(()=>this.read('pomo_migrated',false),false);
    this.legacy = { ...this.state };
    for (let i=0;i<store.length;i++) {
      const key = store.key(i);
      if (key?.startsWith(outboxKey)) {
        const item = recover(()=>{
          const saved = this.read(key);
          return {...saved, patch:parsePatch(saved.patch), key};
        },null);
        if (item) this.pending.push(item);
      }
    }
    this.pending.sort((a,b)=>a.at-b.at);
    this.lastChange = this.pending.at(-1)?.at || 0;
    for (const item of this.pending) this.state = applyPatch(this.state,item.patch);
  }
  snapshot() { return {pomodoro_logs:this.state.pomodoro_logs,tags:this.state.tags}; }
  getTimer() { return this.state.timer; }
  getSettings() { return {...this.state.settings}; }
  saveSettings(value) {
    const settings = Object.fromEntries(Object.entries(parsePrefs(value)).filter(([k,v])=>this.state.settings[k] !== v));
    if (Object.keys(settings).length) this.enqueue({settings});
  }
  saveTimer(value) { this.enqueue({timer:value}); }
  async finish(current, log, next) {
    if (!sameTimerState(this.getTimer(),current)) return false;
    const item = this.enqueue({pomodoro_logs:log ? [log] : [],timer:next});
    await this.queue;
    return !item.conflict;
  }
  async merge(input) {
    const patch = parseData(input);
    if (!same(this.snapshot(),mergeData(this.state,patch))) {
      this.enqueue(patch);
      await this.queue;
    }
    return this.snapshot();
  }
  enqueue(input) {
    const patch = parsePatch(input);
    this.lastChange = Math.max(Date.now(),this.lastChange+1);
    const item = {key:outboxKey+crypto.randomUUID(), at:this.lastChange, patch,
      previous:timerKey(this.state.timer), baseSettings:this.state.settings};
    // 连续的本地操作依次以前一条快照为基线，首条操作还校验计时版本。
    if ('timer' in patch && !this.pending.some(op=>'timer' in op.patch)) {
      item.timerRevision = this.remote?.timerRevision;
    }
    try { this.write(item.key,item); }
    catch { this.onconflict('缓存空间不足，请保持窗口打开，等待本机保存完成。'); }
    this.pending.push(item);
    this.state = applyPatch(this.state,patch);
    this.flush();
    return item;
  }
  async request(input) {
    const response = await this.send('/api/pomo', { method:input ? 'PUT' : 'GET',
      headers:{'Content-Type':'application/json'}, cache:'no-store', signal:AbortSignal.timeout(8000),
      body:input ? JSON.stringify(input) : undefined });
    if (!response.ok) throw Object.assign(new Error('本机专注存储不可用'),{status:response.status});
    const data = await response.json();
    check(Number.isSafeInteger(data.revision) && 'timer' in data && data.settings);
    return {revision:data.revision,timerRevision:data.timerRevision,...parsePatch(data)};
  }
  async publish(build) {
    for (let i=0;i<4;i++) {
      const patch = build(this.remote);
      if (same(this.remote,applyPatch(this.remote,patch))) return;
      try {
        this.remote = await this.request({revision:this.remote.revision,...patch});
        return;
      } catch (e) {
        if (e.status !== 409) throw e;
        this.remote = await this.request();
      }
    }
    throw new Error('本机数据仍在变化，稍后重试');
  }
  async reconcile() {
    // 旧浏览器独立去重导入。只有尚无计时历史时，才允许初次恢复旧计时。
    if (this.legacy) {
      const old = this.legacy;
      await this.publish(remote=>{
        const patch = {pomodoro_logs:old.pomodoro_logs,tags:old.tags};
        if (this.migrate) {
          patch.settings = {...old.settings,...remote.settings};
          if (old.timer && !remote.timerRevision && !remote.timer &&
              !remote.pomodoro_logs.some(log=>log.id===old.timer.id)) patch.timer = old.timer;
        }
        return patch;
      });
      this.legacy = null;
    }
    while (this.pending.length) {
      const item = this.pending[0];
      await this.publish(remote=>{
        const patch = {...item.patch};
        item.conflict = false;
        if ('timer' in patch && (!same(item.previous,timerKey(remote.timer)) ||
            item.timerRevision != null && item.timerRevision !== remote.timerRevision)) {
          // 另一窗口仍在操作同一轮时，旧的到期回调不能提前把它记为已完成。
          // 其他会话的离线日志继续按 ID 合并，不重放过期的计时指令。
          item.conflict = !sameTimerState(patch.timer,remote.timer);
          const previousId = item.previous?.[0];
          // A known, previously synced round may have been discarded in a
          // different window. Do not revive it or reopen its settlement.
          // Independent offline starts still merge their completed logs.
          if (previousId && (remote.timer?.id === previousId || item.timerRevision != null)) {
            patch.pomodoro_logs = patch.pomodoro_logs.filter(log=>log.id!==previousId);
            if (patch.pomodoro_logs.length !== item.patch.pomodoro_logs.length) item.conflict = true;
          }
          delete patch.timer;
        }
        if (patch.settings) patch.settings = Object.fromEntries(Object.entries(patch.settings)
          .filter(([k])=>remote.settings[k] === item.baseSettings[k] || !(k in remote.settings)));
        return patch;
      });
      this.pending.shift();
      this.write(item.key,null);
      if (item.conflict) this.onconflict('计时已在其他窗口更改，已采用最新状态。');
    }
    const contentChanged = !same(this.snapshot(),{pomodoro_logs:this.remote.pomodoro_logs,tags:this.remote.tags});
    const changed = contentChanged || !same(this.getTimer(),this.remote.timer) || !same(this.state.settings,this.remote.settings);
    this.state = this.remote;
    this.cache();
    if (changed) this.onchange(contentChanged);
  }
  cache() {
    if (this.cacheProblem) return;
    try {
      this.write('pomodoro_logs',this.state.pomodoro_logs);
      this.write('pomodoro_tags',this.state.tags);
      this.write('pomo_settings',this.state.settings);
      this.write('pomo_timer',this.state.timer);
      if (!this.legacy) this.write('pomo_migrated',true);
    } catch { this.onconflict('浏览器缓存空间不足，请确认本机服务状态。'); }
  }
  flush(pull = false, revision) {
    this.queue = this.queue.then(()=>locked('backend',async()=>{
      if (!this.pending.length && !this.legacy && this.online && (!pull || (Number.isInteger(revision) && revision <= this.remote.revision))) return;
      try {
        if (pull || !this.online) this.remote = await this.request();
        await this.reconcile();
        this.online = true;
      } catch {
        this.online = false;
        if (this.pending.length) this.cache();
      }
      this.onstatus(this.online);
    }));
    return this.queue;
  }
}
