import { FocusStorage, BackendFocusStorage, credentials, isGitHubToken, credentialsFromNote } from './storage.js';
import { localDay, csv, demoLogs, MobileAgenda } from './model.js';
import { dashboard } from './stats.js';
import { setupTimer } from './timer.js';
import { template, showSettlement, planTotals, setupAgenda } from './view.js';

const root = document.querySelector('#pomoView');
root.innerHTML = template;
const $ = selector => root.querySelector(selector);
const standalonePage = root.tagName === 'MAIN';
if (standalonePage) {
  const install = $('#pomoInstall');
  let pending;
  install.hidden = window.matchMedia?.('(display-mode: standalone)').matches || !!navigator.standalone;
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    pending = event;
    install.textContent = '安装随身学习';
    install.hidden = false;
  });
  window.addEventListener('appinstalled',()=>{ install.hidden=true; pending=null; });
  install.onclick = async () => {
    const prompt = pending;
    pending = null;
    if (prompt) {
      try { await prompt.prompt(); return; }
      catch { /* Browser menu remains available on supported platforms. */ }
    }
    message('在浏览器菜单中选择「添加到主屏幕」或「安装应用」。');
  };
}
let hideMessage;
function message(text) {
  const target = $('#pomoMessage');
  target.textContent = text;
  target.hidden = false;
  clearTimeout(hideMessage);
  hideMessage = setTimeout(()=>target.hidden = true,5000);
}
function explain(error) {
  if (error instanceof TypeError || error.name === 'TimeoutError' || error.name === 'AbortError') return '网络不可用或请求超时，请稍后重试。';
  if (error.name === 'QuotaExceededError') return '浏览器空间不足，请先备份数据。';
  if (error instanceof SyntaxError) return 'JSON 数据无法解析，未覆盖现有记录。';
  return error.message;
}
function setupFocus(timer, refresh, storage, services) {
  const quiet = $('#pomoQuiet'), full = $('#pomoFull');
  let context, noise, volume;
  // Generate a looping block locally, with a low-pass filter and a short fade.
  function silence() {
    if (noise) {
      volume.gain.setTargetAtTime(0,context.currentTime,.025);
      noise.stop(context.currentTime + .15);
      noise = null;
    }
    quiet.setAttribute('aria-pressed','false');
    quiet.textContent = '白噪音';
  }
  quiet.onclick = async () => {
    if (noise) {
      silence();
      storage.saveSettings({ ...storage.getSettings(), whiteNoise:false });
      return;
    }
    quiet.disabled = true;
    try {
      context ??= new (window.AudioContext || window.webkitAudioContext)();
      await context.resume();
      const buffer = context.createBuffer(1,context.sampleRate * 4,context.sampleRate);
      const channel = buffer.getChannelData(0);
      for (let i=0;i<channel.length;i++) channel[i] = Math.random()*2-1;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2400;
      volume = context.createGain();
      volume.gain.value = 0;
      noise = context.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      noise.connect(filter).connect(volume).connect(context.destination);
      noise.start();
      volume.gain.setTargetAtTime(.07,context.currentTime,.1);
      quiet.setAttribute('aria-pressed','true');
      quiet.textContent = '关闭白噪音';
      storage.saveSettings({ ...storage.getSettings(), whiteNoise:true });
    } catch { silence(); message('当前浏览器无法启用白噪音。'); }
    finally { quiet.disabled = false; }
  };
  // 同步偏好，不让其他窗口在后台同时发声。
  const resumeNoise = () => {
    if (!noise && !quiet.disabled && storage.getSettings().whiteNoise) quiet.click();
  };
  $('#pomoStart').addEventListener('click',()=>{ if (!storage.getTimer()?.paused) resumeNoise(); });
  window.addEventListener('pagehide',silence);
  const immersive = open => {
    root.classList.toggle('pomo-immersive',open);
    full.setAttribute('aria-pressed',open);
    full.textContent = open ? '退出沉浸' : '沉浸全屏';
  };
  async function exit() {
    if (document.fullscreenElement === root) await document.exitFullscreen().catch(()=>{});
    immersive(false);
  }
  full.onclick = async () => {
    if (root.classList.contains('pomo-immersive')) return exit();
    immersive(true);
    root.scrollTop = 0;
    $('#pomoStart').focus({ preventScroll: true });
    try { await root.requestFullscreen(); }
    catch { message('已启用窗口内沉浸模式，按 Esc 退出。'); }
  };
  document.addEventListener('fullscreenchange', () => immersive(document.fullscreenElement === root));
  document.addEventListener('viewchange', e => {
    if (e.detail !== 'pomo' && root.classList.contains('pomo-immersive')) exit();
  });
  document.addEventListener('keydown', e => {
    if (!root.getClientRects().length || e.isComposing || e.repeat || e.ctrlKey || e.metaKey || e.altKey ||
        document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape' && root.classList.contains('pomo-immersive')) return exit();
    if (e.code !== 'Space' || $('.pomo-layout').hidden || e.target.closest?.('input,textarea,select,summary,a,[contenteditable],button:not(#pomoStart):not([data-view=pomo])')) return;
    e.preventDefault();
    $('#pomoStart').click();
  });
  document.addEventListener('pomo:launch', e => {
    const detail=e.detail,active=storage.getTimer();
    if (detail.planId && active?.planId===detail.planId && !active.rest) {
      detail.existing=true;
      detail.error='';
      return;
    }
    detail.error = timer.launch(detail);
    if (!detail.error && !detail.prepare && !detail.planId) resumeNoise();
  });
  $('#pomoBackPlan').onclick=()=>document.dispatchEvent(new window.CustomEvent('pomo:back-plan'));
  document.addEventListener('pomo:tick',({detail})=>{
    $('#pomoBackPlan').hidden=!(detail.planId || detail.prepared) || (standalonePage && !$('#agendaView'));
  });
  document.addEventListener('pomo:tasks', e => {
    timer.setTasks(e.detail);
    refresh();
  });
  document.dispatchEvent(new window.CustomEvent('pomo:ready',{detail:services}));
  return () => { if (noise && !storage.getSettings().whiteNoise) silence(); };
}


function init(storage) {
  const backend = storage instanceof BackendFocusStorage;
  storage.agenda = new MobileAgenda({store:storage.store,desktop:backend});
  const stats = dashboard($);
  let preview, syncing, queued = false, retry, lastDay = localDay(), refreshReview;
  const timer = setupTimer($,storage,message, (log,previous) => {
    if (preview) togglePreview();
    refresh();
    sync();
    const actions = {
      repeat:()=>timer.repeat(previous),
      save:async fields=>{
        await storage.addLog({...log,...fields});
        refresh();
        sync();
      },
      error:err=>message(explain(err))
    };
    document.dispatchEvent(new window.CustomEvent('pomo:settled',{detail:actions}));
    showSettlement(document,log,actions);
  });
  function refresh(selected) {
    const { tags, pomodoro_logs } = storage.snapshot();
    timer.updateTags(tags,selected);
    stats.update(preview || pomodoro_logs);
    // Only share the actual totals. Demo data and private review notes stay out of the planner.
    document.dispatchEvent(new window.CustomEvent('pomo:plan-totals',{detail:planTotals(pomodoro_logs)}));
    if (refreshReview && !$('#reviewView').hidden) refreshReview();
    lastDay = localDay();
  }
  function status(text, state = '', error = '') {
    const node = $('#pomoStatus');
    node.textContent = text;
    node.dataset.state = state;
    node.title = error;
  }
  const cloud = $('#pomoCloud'), report = cloud.querySelector('[role=status]');
  const gistField = $('#pomoGist'), tokenField = $('#pomoToken');
  const syncPlans = $('#pomoSyncPlans');
  const syncCards = $('#pomoSyncCards');
  const usage = () => {
    const bytes=storage.syncedBytes;
    $('#pomoUsage').textContent = bytes==null?'':'上次同步文件共 '+(bytes<1048576 ? (bytes/1024).toFixed(1)+' KB' : (bytes/1048576).toFixed(2)+' MB')+'（不含历史版本）';
  };
  let attempt = 0, pendingPlans;
  function planChanged(cards=false) {
    if (!storage.getConfig()?.[cards?'syncCards':'syncPlans']) return;
    clearTimeout(pendingPlans);
    status('待同步','pending');
    pendingPlans = setTimeout(()=>sync(),750);
  }
  function feedback(text, kind = '') {
    report.dataset.kind = kind;
    report.textContent = text;
  }
  function rejectMisplaced(value) {
    if (!isGitHubToken(value) && !(value && value.trim() === tokenField.value.trim())) return false;
    gistField.value = '';
    gistField.setAttribute('aria-invalid','true');
    feedback('这里填的是令牌，已拦截。请将令牌填在上方，在这里粘贴 Gist 网址。','error');
    return true;
  }
  gistField.addEventListener('paste',event=>{
    if (rejectMisplaced(event.clipboardData?.getData('text'))) { attempt++; event.preventDefault(); }
  });
  $('#pomoCloudForm').addEventListener('input',()=>{
    attempt++;
    gistField.removeAttribute('aria-invalid');
    if (!rejectMisplaced(gistField.value)) feedback('');
  });
  function sync(manual = false) {
    clearTimeout(retry);
    if (!storage.getConfig()) { status('仅本机'); return; }
    if (!navigator.onLine) {
      status('离线待同步','pending');
      if (manual) feedback('离线待同步，联网后将自动重试。');
      return;
    }
    if (syncing) {
      queued = manual ? 'manual' : queued || true;
      if (manual) feedback('同步中…');
      return syncing;
    }
    status('同步中','busy');
    if (manual) feedback('同步中…');
    syncing = storage.sync().then(() => {
      status('已同步','ok');
      usage();
      if (cloud.open && manual) feedback('同步完成，本地与云端已合并。','ok');
    }).catch(error => {
      status(navigator.onLine ? '待同步' : '离线待同步','pending',explain(error));
      if (cloud.open && manual) feedback(explain(error),'error');
      if (storage.getConfig()) retry = setTimeout(()=>sync(),120000);
    }).finally(() => {
      syncing = null;
      refresh();
      if (queued) { const manual=queued==='manual'; queued = false; sync(manual); }
      if (!storage.getConfig()) status('仅本机');
    });
    return syncing;
  }
  function inputs() { return {...credentials(tokenField.value, gistField.value), syncPlans:syncPlans.checked, syncCards:syncCards.checked}; }
  // Do not carry permission to upload plan titles over to another Gist.
  gistField.addEventListener('input',()=>{
    const saved=storage.getConfig();
    if (saved && gistField.value.trim()!==saved.gistId) syncPlans.checked=syncCards.checked=false;
  });
  const configFile = $('#pomoConfigFile');
  $('#pomoLoadConfig').onclick = () => configFile.click();
  configFile.onchange = async () => {
    const file = configFile.files[0], check = ++attempt;
    configFile.value = '';
    if (!file) return;
    try {
      if (file.size>65536) throw new Error('请选用 64 KB 以内的配置笔记。');
      const config=credentialsFromNote(await file.text());
      if (!cloud.open || check!==attempt) return;
      tokenField.value=config.token;
      gistField.value=config.gistId;
      if (config.gistId!==storage.getConfig()?.gistId) syncPlans.checked=syncCards.checked=false;
      gistField.removeAttribute('aria-invalid');
      feedback('已在本机填入两项，尚未保存。可先测试连接。','ok');
    } catch (error) { if (cloud.open && check===attempt) feedback('读取失败。'+explain(error),'error'); }
  };
  $('#pomoSync').onclick = () => {
    const config = storage.getConfig();
    syncPlans.checked = config?.syncPlans === true;
    syncCards.checked = config?.syncCards === true;
    usage();
    tokenField.value = config?.token || '';
    gistField.value = config?.gistId || '';
    gistField.removeAttribute('aria-invalid');
    if (!rejectMisplaced(gistField.value)) feedback($('#pomoStatus').title);
    cloud.showModal();
  };
  cloud.onclose = () => { attempt++; tokenField.value = gistField.value = ''; };
  $('#pomoTest').onclick = async e => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const check = ++attempt;
    btn.textContent = '测试中…';
    feedback('正在读取 Gist…');
    try {
      const result = await storage.test(inputs());
      if (check === attempt) feedback(result,result.includes('公开可见') ? 'error' : 'ok');
    } catch (err) { if (check === attempt) feedback(explain(err),'error'); }
    finally { btn.disabled = false; btn.textContent = '测试连接'; }
  };
  function configure(manual) {
    attempt++;
    try {
      const config = inputs();
      if (storage.getConfig()?.gistId!==config.gistId) storage.syncedBytes=null;
      storage.saveConfig(config);
      gistField.value = config.gistId;
      if (!manual) cloud.close();
      sync(manual);
    } catch (error) { feedback(explain(error),'error'); }
  }
  $('#pomoCloudForm').onsubmit = e => { e.preventDefault(); configure(false); };
  $('#pomoManual').onclick = () => configure(true);
  $('#pomoClear').onclick = () => {
    storage.saveConfig(null);
    storage.syncedBytes=null;
    refresh();
    clearTimeout(retry);
    status('仅本机');
    cloud.close();
    message('本设备已停止同步，本地记录保留。');
  };
  for (const btn of root.querySelectorAll('[data-close]')) btn.onclick = () => btn.closest('dialog').close();

  const tagDialog = $('#pomoTagDialog'), form = $('#pomoTagForm'), tagNote = tagDialog.querySelector('[role=status]');
  const services = {};
  let editing, planTags, loadingLabels;
  const tagRows = () => planTags ?? storage.snapshot().tags.filter(t => !t.deleted);
  // The desktop host supplies the plan catalog. The standalone PWA keeps its own labels.
  async function loadLabels() {
    if (!services.labels) return;
    if (loadingLabels) return loadingLabels;
    loadingLabels = services.labels.list().then(rows=>{
      planTags = rows;
      timer.setLabels(rows);
    }).finally(()=>{ loadingLabels=null; });
    return loadingLabels;
  }
  function refreshLabels() {
    if (!tagDialog.open) loadLabels().catch(err=>message('计划标签读取失败。'+explain(err)));
  }
  function renderTags() {
    const list = $('#pomoTagList');
    list.replaceChildren();
    editing = null;
    tagNote.textContent = '';
    $('#pomoName').value = '';
    $('#pomoColor').value = '#' + Math.floor(0x444444 + Math.random()*0x999999).toString(16);
    form.querySelector('button').textContent = '新增';
    const tags = tagRows();
    for (const tag of tags) {
      const row = document.createElement('div'), dot = document.createElement('i');
      dot.style.backgroundColor = tag.color;
      const edit = document.createElement('button'), del = document.createElement('button');
      edit.textContent = '编辑';
      edit.onclick = () => {
        editing = tag;
        $('#pomoName').value = tag.name;
        $('#pomoColor').value = tag.color;
        form.querySelector('button').textContent = '保存';
        $('#pomoName').focus();
      };
      del.textContent = '移除';
      del.disabled = tags.length <= 1 || tag.removable === false;
      if (del.disabled) del.title = '计划事项正在使用此标签';
      del.onclick = async () => {
        try {
          if (services.labels) {
            await services.labels.remove(tag.id);
            await loadLabels();
            renderTags();
            sync();
            return;
          }
          await storage.saveTags([{ ...tag, updatedAt:Date.now(), deleted:true }]);
          renderTags();
          refresh();
          sync();
        } catch (error) { tagNote.textContent = explain(error); }
      };
      const name = document.createElement('span');
      name.textContent = tag.name;
      row.append(dot,name);
      if (!services.labels && tag.id.startsWith('plan-tag:')) {
        const source = document.createElement('small');
        source.textContent = '来自计划';
        row.append(source);
      } else if (tag.editable !== false) row.append(edit,del);
      list.append(row);
    }
  }
  $('#pomoTags').onclick = async () => {
    try {
      await loadLabels();
      if ($('#pomoTags').disabled) return;
      renderTags();
      tagDialog.showModal();
    } catch (error) { message(explain(error)); }
  };
  form.onsubmit = async e => {
    e.preventDefault();
    const name = $('#pomoName').value.trim(), color = $('#pomoColor').value;
    if (!name || tagRows().some(t => t.name===name && t.id!==editing?.id)) {
      tagNote.textContent = '请输入不重复的标签名称。';
      return;
    }
    try {
      if (services.labels) {
        const saved = await services.labels.save({id:editing?.id,name,color});
        await loadLabels();
        timer.selectSubject(saved.id);
        tagDialog.close();
        sync();
        return;
      }
      const id = editing?.id || crypto.randomUUID();
      await storage.saveTags([{id,name,color,updatedAt:Date.now()}]);
      timer.selectSubject(id);
      refresh(id);
      tagDialog.close();
      sync();
    } catch (error) { tagNote.textContent = explain(error); }
  };

  function download(type) {
    const data = storage.snapshot();
    const json = type==='json';
    const blob = new Blob([json ? JSON.stringify(data,null,2) : csv(data.pomodoro_logs)],
      {type:json ? 'application/json' : 'text/csv;charset=utf-8'});
    const link = document.createElement('a');
    link.download = 'pomodoro-' + localDay() + '.' + type;
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  $('#pomoJson').onclick = () => download('json');
  $('#pomoCsv').onclick = () => download('csv');
  $('#pomoImport').onclick = () => $('#pomoFile').click();
  $('#pomoFile').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    try {
      const before = (await storage.getLogs()).length;
      const data = await storage.merge(JSON.parse(await file.text()));
      if (preview) togglePreview();
      refresh();
      message('导入完成，新增 ' + (data.pomodoro_logs.length-before) + ' 条记录。');
      sync();
    } catch (err) { message(explain(err)); }
  };
  function togglePreview() {
    preview = preview ? null : demoLogs();
    $('#pomoPreview').hidden = !preview;
    $('#pomoDemo').textContent = preview ? '退出预览' : '生成测试数据';
    stats.reset(preview || storage.snapshot().pomodoro_logs);
  }
  $('#pomoDemo').onclick = $('#pomoExit').onclick = togglePreview;
  const menu = $('#pomoMenu');
  document.addEventListener('click', e => {
    if (!menu.contains(e.target) || e.target.closest('button')) menu.open = false;
  });
  root.addEventListener('keydown',e=>{ if (e.key === 'Escape') menu.open = false; });

  function follow(revision) {
    if (backend) return storage.flush(true,revision);
  }
  window.addEventListener('online',async()=>{ await follow(); sync(); });
  window.addEventListener('offline',()=>{ if (storage.getConfig()) status('离线待同步','pending'); });
  window.addEventListener('storage',e=>{
    if (!backend && e.key==='pomo_timer') timer.restore();
    if (!backend && ['pomodoro_logs','pomodoro_tags'].includes(e.key)) refresh();
    if (e.key==='pomo_gist') sync();
  });
  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden) {
      follow(); timer.restore(); refresh(); sync();
      if (root.classList.contains('active')) refreshLabels();
    }
  });
  window.addEventListener('pageshow', e => { if (e.persisted) { timer.restore(); refresh(); sync(); } });
  setInterval(()=>{ if (lastDay!==localDay()) refresh(); },30000);
  const updateNoise = setupFocus(timer,refresh,storage,services);
  if (standalonePage && !backend) {
    setupAgenda({root,storage,message,planChanged,onReview:()=>refreshReview?.()});
    if (storage.reviewUI) refreshReview=storage.reviewUI({root,storage,message,changed:()=>planChanged(true)});
    else $('#reviewView').textContent='无法打开本机牌库。请允许站点存储并重新加载。';
  }
  if (backend) document.addEventListener('cards:changed',()=>planChanged(true));
  if (backend) window.addEventListener('message',e=>{
    if (e.origin===location.origin && e.source===document.querySelector('#plansFrame')?.contentWindow &&
        e.data?.type==='plans-saved') planChanged();
  });
  setInterval(()=>{
    const config=storage.getConfig();
    if (!document.hidden && navigator.onLine && (config?.syncPlans || config?.syncCards)) sync();
  },120000);
  if (services.labels) {
    storage.planLabels = () => services.labels.list({background:true});
    $('#pomoName').maxLength = 16;
    $('#pomoTagHelp').textContent = '与计划共用标签。此处的修改会同步到计划。内置标签只读，使用中的标签可改名、调色。';
    document.addEventListener('viewchange',e=>{ if (e.detail==='pomo') refreshLabels(); });
    if (root.classList.contains('active')) refreshLabels();
  }
  if (backend) {
    storage.onchange = contentChanged => {
      timer.restore();
      updateNoise();
      refresh();
      if (contentChanged && storage.getConfig()) sync();
    };
    storage.onconflict = message;
    storage.onstatus = online => {
      $('#pomoLocal').hidden = online && !storage.cacheProblem;
      $('#pomoLocal').textContent = online ? '部分旧缓存异常，原件已保留' : '本机待同步';
      document.dispatchEvent(new window.CustomEvent('pomo:storage',{detail:online && !storage.cacheProblem}));
    };
    storage.onstatus(storage.online);
    document.addEventListener('pomo:remote',e=>follow(e.detail));
    document.addEventListener('pomo:flush',e=>{
      e.detail.promise = follow().then(()=>storage.online && !storage.pending.length);
    });
    if (root.tagName==='MAIN' && window.EventSource) {
      const events = new EventSource('/api/events');
      events.onopen = ()=>follow();
      events.onmessage = event=>{
        const msg = JSON.parse(event.data);
        if (msg.type==='pomo-changed') follow(msg.revision);
      };
    }
    setInterval(()=>{ if (!storage.online) follow(); },30000);
  }
  refresh();
  sync();
}
async function boot() {
  root.inert = true;
  try {
    const local = root.tagName !== 'MAIN' || location.hostname === '127.0.0.1' && location.pathname === '/pomo.html';
    if (!local) {
      const mobile=new FocusStorage();
      try {
        const [{openDeck},{setupReview}]=await Promise.all([import('./decks.js'),import('./review.js')]);
        mobile.cards=await openDeck(mobile);
        mobile.reviewUI=setupReview;
      } catch (error) {message('本机牌库暂不可用。'+explain(error));}
      return init(mobile);
    }
    let storage;
    try { storage = new BackendFocusStorage(); }
    catch {
      // 缓存损坏或浏览器禁用存储时，保留原键供恢复，不妨碍读取后端记录。
      const memory = new Map();
      storage = new BackendFocusStorage({
        length:0, getItem:key=>memory.get(key) ?? null,
        setItem:(key,value)=>memory.set(key,value), removeItem:key=>memory.delete(key)
      });
      storage.cacheProblem = true;
      message('无法读取旧缓存，已保留原内容。本窗口仅使用后端，请检查浏览器存储。');
    }
    await storage.flush(true);
    init(storage);
  } catch (error) { message('专注模块无法启动。' + explain(error)); }
  finally { root.inert = false; }
}
boot();

// 旧版桌面服务只支持首页内嵌的兼容版本，没有提供 PWA 资源。
if ('serviceWorker' in navigator && new URL(import.meta.url).pathname.endsWith('/index.js')) {
  navigator.serviceWorker.register(new URL('./pomo-sw.js',import.meta.url)).catch(()=>message('无法启用离线启动。'));
}
