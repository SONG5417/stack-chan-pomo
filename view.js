import { localDay, shift } from './model.js';

const paths = {
  clock:'M9 2h6m-3 0v3m7 0 2 2m-9 2v5l3 1M21 14a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  cloud:'M7 18H6a5 5 0 0 1-1-10 7 7 0 0 1 13.5 1A4.5 4.5 0 0 1 18 18h-1M9 15l3-3 3 3m-3-3v9',
  stats:'M4 20h16M6 16v-5m6 5V4m6 12V8',
  calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M8 3v4m8-4v4M3 10h18',
  pie:'M10 3a9 9 0 1 0 11 11H10ZM14 3v7h7a9 9 0 0 0-7-7',
  more:'M5 12h.1M12 12h.1M19 12h.1',
  left:'M14 6l-6 6 6 6', right:'M10 6l6 6-6 6',
  close:'M6 6l12 12M18 6 6 18'
};
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[name]}" stroke-width="${name==='more'?4:1.8}"/></svg>`;
const arrows = (id, label) => `<div class="pomo-arrows"><button id="${id}Prev" aria-label="上一${label}">${icon('left')}</button><button id="${id}Next" aria-label="下一${label}">${icon('right')}</button></div>`;
const metric = (id, label) => `<div><span>${label}</span><strong id="pomo${id}"></strong></div>`;
const close = `<button type="button" aria-label="关闭" data-close>${icon('close')}</button>`;

export const template = `
<div class="pomo-wrap">
  <header class="pomo-head">
    <h1>番茄专注</h1>
    <div class="pomo-tools">
      <span id="pomoLocal" role="status" hidden>本机待同步</span>
      <span id="pomoStatus" role="status">仅本机</span>
      <button id="pomoSync" title="云同步设置" aria-label="云同步设置">${icon('cloud')}<span>云同步设置</span></button>
      <details id="pomoMenu">
        <summary aria-label="数据管理" title="数据管理">${icon('more')}</summary>
        <div class="pomo-menu">
          <button id="pomoInstall" hidden>添加到主屏幕</button>
          <button id="pomoJson">导出 JSON</button>
          <button id="pomoCsv">导出 CSV</button>
          <button id="pomoImport">导入 JSON</button>
          <button id="pomoDemo">生成测试数据</button>
        </div>
      </details>
      <input type="file" id="pomoFile" hidden accept=".json,application/json">
    </div>
  </header>
  <div id="pomoPreview" hidden>近 30 天模拟数据，仅供预览<button id="pomoExit">退出预览</button></div>
  <div class="pomo-layout">
    <article class="pomo-card pomo-clock">
      <div class="pomo-row"><h2>${icon('clock')}专注计时</h2><button id="pomoTags">管理标签</button></div>
      <div id="pomoMode" class="pomo-segment" role="group" aria-label="计时方式">
        <button data-mode="countdown" aria-pressed="true">倒计时</button>
        <button data-mode="open" aria-pressed="false" title="从零开始，直到手动结束">正计时</button>
      </div>
      <div class="pomo-plan-link">
        <strong id="pomoTitle" hidden></strong>
        <button id="pomoDetach" hidden title="清除带入的参数，恢复个人默认设置">取消带入</button>
        <button id="pomoBackPlan" hidden>返回计划</button>
      </div>
      <label class="pomo-select"><i></i><select id="pomoTag" aria-label="专注标签或未完成任务"></select></label>
      <div class="pomo-dial">
        <svg viewBox="0 0 240 240" aria-hidden="true">
          <circle r="110" cx="120" cy="120" stroke="var(--pomo-track)" stroke-width="9"/>
          <circle id="pomoRing" r="110" cx="120" cy="120" stroke="var(--pomo-color)" stroke-width="9" pathLength="100" stroke-dasharray="100" transform="rotate(-90 120 120)"/>
          <g stroke="var(--pomo-sub)" stroke-opacity=".45" stroke-width="1.2">
            ${Array.from({length:60},(_,n)=>'<path transform="rotate('+n*6+' 120 120)" d="M120 22v'+(n%5 ? 4 : 9)+'"/>').join('')}
          </g>
        </svg>
        <div id="pomoPhase"></div><strong id="pomoTime" role="timer"></strong><small id="pomoHint"></small>
      </div>
      <div id="pomoPresets" class="pomo-segment">${[25,45,60].map(n=>`<button data-min="${n}">${n} 分钟</button>`).join('')}</div>
      <div class="pomo-durations">
        <label>专注（分）<input id="pomoLength" type="number" inputmode="numeric" min="1" max="720" required></label>
        <label>休息（分）<input id="pomoRest" type="number" inputmode="numeric" min="0" max="120" required></label>
      </div>
      <button id="pomoStart" class="pomo-primary">开始专注</button>
      <div class="pomo-actions" hidden><button id="pomoFinish">提前结束并保存记录</button><button id="pomoDrop">放弃</button></div>
      <div class="pomo-extras"><button id="pomoQuiet" aria-pressed="false">白噪音</button><button id="pomoFull" aria-pressed="false">沉浸全屏</button></div>
      <div class="pomo-alerts"><label><input type="checkbox" role="switch" id="pomoSound">提示音</label><label><input type="checkbox" role="switch" id="pomoNotify">桌面通知</label></div>
    </article>
    <div class="pomo-stats">
      <div class="pomo-overview">
        <article class="pomo-card">
          <h2>${icon('stats')}累计专注</h2>
          <div class="pomo-metrics" title="日均按有专注记录的天数计算">${metric('Count','累计次数')}${metric('Total','累计总时长')}${metric('Average','日均时长')}</div>
        </article>
        <article class="pomo-card">
          <div class="pomo-row"><h2>${icon('calendar')}当日专注 <small id="pomoDay"></small></h2>${arrows('pomoDay','天')}</div>
          <div class="pomo-metrics">${metric('DayCount','专注次数')}${metric('DayTotal','专注时长')}</div>
        </article>
      </div>
      <article class="pomo-card pomo-distribution">
        <div class="pomo-row"><h2>${icon('pie')}专注时长分布</h2>
          <div id="pomoPeriods" class="pomo-segment"><button data-mode="day">日</button><button data-mode="week">周</button><button data-mode="month">月</button><button data-mode="custom">自定义</button></div>
        </div>
        <div class="pomo-row pomo-range">
          <span id="pomoDates"></span>
          <div id="pomoCustom" hidden><input type="date" id="pomoFrom" aria-label="开始日期"> 至 <input type="date" id="pomoTo" aria-label="结束日期"></div>
          ${arrows('pomoPeriod','周期')}
        </div>
        <div id="pomoChart" aria-label="标签和任务专注时长分布"></div>
        <div id="pomoSummary" title="日均按所选周期的全部自然日计算"></div>
        <div id="pomoLegend" aria-label="专注图例"></div>
      </article>
      <article class="pomo-card" id="pomoHistory" hidden>
        <div class="pomo-row"><h2>${icon('clock')}专注明细 <small id="pomoHistoryDay"></small></h2><small>已扣除暂停</small></div>
        <div id="pomoHistoryRows"></div>
      </article>
    </div>
  </div>
</div>
<div id="pomoMessage" role="status" hidden></div>
<dialog id="pomoTagDialog" aria-label="管理标签">
  <div class="pomo-row"><h2>管理标签</h2>${close}</div>
  <p id="pomoTagHelp">可以用课程、专业或项目名作为专注标签，统计会按标签汇总。</p>
  <div id="pomoTagList"></div>
  <form id="pomoTagForm">
    <label>标签名称<input id="pomoName" required maxlength="32" placeholder="例如 自动控制原理" autocomplete="off"></label>
    <label>颜色<input type="color" id="pomoColor"></label>
    <button class="pomo-primary">新增</button>
  </form>
  <p role="status"></p>
</dialog>
<dialog id="pomoCloud" aria-label="云同步设置">
  <div class="pomo-row"><h2>${icon('cloud')}云同步设置</h2>${close}</div>
  <p>默认同步番茄日志与标签，含任务标题、绑定编号和复盘。两端使用同一个 Secret Gist，知道链接的人也能读取内容。</p>
  <form id="pomoCloudForm">
    <div class="pomo-plan-consent">
      <label><input type="checkbox" id="pomoSyncPlans" aria-describedby="pomoPlansHelp">同时同步计划</label>
      <small id="pomoPlansHelp">保存即合并学习计划的标题、分类、标签、时间和完成状态。删除也同步。自动任务、备注和日记留在电脑。</small>
      <label><input type="checkbox" id="pomoSyncCards" aria-describedby="pomoCardsHelp">同步记忆卡片</label>
      <small id="pomoCardsHelp">电脑发送未暂停的文字卡片、牌组和排程，手机回传评分与复习时间。图片和完整历史留在电脑。两端分别开启。</small>
    </div>
    <small id="pomoUsage"></small>
    <input type="file" id="pomoConfigFile" hidden accept=".txt,.md,text/plain,text/markdown">
    <button type="button" id="pomoLoadConfig" title="从本地 .md 或 .txt 笔记填入两项，原文件不会上传">从本地笔记填入</button>
    <label>GitHub Token<input type="password" id="pomoToken" autocomplete="off" placeholder="需要 Gists 读写权限" required></label>
    <label>Gist 网址或 ID<input id="pomoGist" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="pomoGistGuide" placeholder="https://gist.github.com/用户名/编号" required></label>
    <small id="pomoGistGuide">从 <a href="https://gist.github.com/" target="_blank" rel="noopener noreferrer">我的 Gist</a> 打开对应文件，复制浏览器地址栏里的完整网址。测试只读取，不改动数据。</small>
    <p role="status" aria-live="polite"></p>
    <small>保存或手动同步时，凭据会以明文保存在本机浏览器，不参与导出。仅在可信设备使用。</small>
    <div class="pomo-actions"><button type="button" id="pomoTest">测试连接</button><button type="button" id="pomoManual">立即手动同步</button></div>
    <div class="pomo-actions"><button type="button" id="pomoClear">清除配置</button><button class="pomo-primary">保存设置</button></div>
  </form>
</dialog>`;

// A plan ID identifies the work item. The subject is a separate snapshot
// so several cards can contribute to the same subject in the chart.
export function planTotals(logs) {
  const totals=Object.create(null);
  for (const log of logs) {
    if (log.planId) totals[log.planId]=(totals[log.planId] || 0)+Math.round(log.durationMinutes*60000);
  }
  return totals;
}

export function showSettlement(doc, log, actions) {
  doc.getElementById('focusResult')?.close();
  const dialog = doc.createElement('dialog');
  dialog.id = 'focusResult';
  dialog.setAttribute('aria-labelledby','focusSubject');
  dialog.innerHTML = `
    <div class="result-heading"><span>专注结算</span><button id="resultClose" aria-label="关闭结算">×</button></div>
    <div class="result-summary"><div><h2 id="focusSubject"></h2><small id="resultSubject">已记录本次专注</small></div>
      <strong id="resultTime"></strong></div>
    <label for="resultNote">记一句复盘（选填）</label>
    <input id="resultNote" maxlength="500" placeholder="这次完成了什么？下一步做什么？" autocomplete="off">
    <button id="resultPlan" hidden>＋ 同步记入今日时间轴</button>
    <div id="resultStatus" role="status"></div>
    <div class="result-buttons">
      <button id="resultDone" hidden>✓ 标记任务已完成</button>
      <button id="resultAgain">再来一轮</button>
      <button id="resultBackPlan" hidden>返回计划</button>
      <button id="resultRest">先休息一下</button>
    </div>`;
  const get = id => dialog.querySelector('#'+id);
  const done = get('resultDone'), again = get('resultAgain'), plan = get('resultPlan');
  const note = get('resultNote'), status = get('resultStatus');
  if (log.endTime-log.startTime < 600000) plan.textContent += ' · 最短 10 分钟';
  get('focusSubject').textContent = log.planId ? log.tagName : log.title || log.tagName;
  if (log.planId) get('resultSubject').textContent='已计入原计划';
  if (log.mode==='open') get('resultRest').textContent='关闭';
  const seconds = Math.max(1,Math.round(log.durationMinutes*60));
  get('resultTime').textContent = (seconds >= 60 ? Math.floor(seconds/60)+' 分 ' : '') +
    (seconds%60 ? seconds%60+' 秒' : '');
  note.value = log.note || '';
  (doc.fullscreenElement || doc.body).append(dialog);
  if (dialog.showModal) dialog.showModal();
  else {
    dialog.setAttribute('open','');
    dialog.close = () => dialog.onclose();
  }
  let task, busy = false;
  const review = () => {
    const text = note.value.trim();
    if (text === (log.note || '')) return;
    return actions.save({note:text,noteUpdatedAt:Date.now()});
  };
  dialog.onclose = () => {
    Promise.resolve(review()).catch(actions.error);
    dialog.remove();
  };
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  get('resultClose').onclick = get('resultRest').onclick = () => dialog.close();
  function handle(button, work) {
    button.onclick = async () => {
      if (busy) return;
      busy = true;
      for (const btn of dialog.querySelectorAll('button')) btn.disabled = true;
      try { await work(); }
      catch (err) { status.textContent = err.message; }
      finally {
        busy = false;
        for (const btn of dialog.querySelectorAll('button')) btn.disabled = false;
      }
    };
  }
  const lookup = log.taskId && actions.api ?
    actions.api('/api/tasks/'+encodeURIComponent(log.taskId)).then(item=>{
      if (item.status !== 'done') {
        task = item;
        done.hidden = false;
        again.textContent = '保持进行中 · 再来一轮';
      }
    }).catch(()=>{ status.textContent = '暂时无法读取关联任务，专注记录已保留。'; }) : Promise.resolve();
  const update = async state => {
    await actions.api('/api/tasks/'+encodeURIComponent(task.id),'PATCH',{status:state});
    actions.updated();
  };
  if (log.planId && actions.plans?.complete && actions.plans.pending(log.planId)) {
    done.hidden = false;
    done.textContent = '标记计划已完成';
    handle(done, async () => { await actions.plans.complete(log.planId); dialog.close(); actions.plans.back(); });
  } else handle(done, async () => { await update('done'); dialog.close(); });
  handle(again,async()=>{
    await lookup;
    if (task?.status === 'todo') await update('doing');
    await actions.repeat();
    dialog.close();
  });
  function showReturn() {
    if (!actions.plans?.back) return;
    const back=get('resultBackPlan');
    back.hidden=false;
    back.onclick=()=>{dialog.close();actions.plans.back();};
  }
  if (log.planId) showReturn();
  else if (actions.plans) {
    actions.plans.findSession(log).then(async id=>{
      if (!id) plan.hidden = false;
      else {
        await actions.save({planId:id});
        get('resultSubject').textContent='已计入原计划';
        showReturn();
      }
    }).catch(()=>{ plan.hidden = !!log.planId; });
    handle(plan,async()=>{
      await lookup;
      const id = await actions.plans.appendToday(log.title || log.tagName,log.durationMinutes,task,log);
      if (!id) return;
      await actions.save({planId:id});
      plan.hidden = true;
      showReturn();
      status.textContent = '已记入今日时间轴';
    });
  }
  return dialog;
}

// The hosted app has no access to the desktop iframe or its files.
const agendaDefaults = [
  ['考研高数','#4a8fd4'],['考研英语','#e6b800'],['考研信号','#8b7bd8'],['上课','#c7ccd6'],
  ['作业','#b1bfcc'],['SCI','#bf9aff'],['项目','#ffd60a'],['AI','#0a84ff','智能'],['其他','#8e8e93']
];
const agendaClock = n => [Math.floor(n/60),n%60].map(x=>('0'+x).slice(-2)).join(':');
const agendaMinutes = t => Number(t.slice(0,2))*60 + Number(t.slice(3));
function agendaSpent(ms) {
  const s=Math.round(ms/1000), h=Math.floor(s/3600), m=Math.floor(s/60)%60;
  return [h && h+' 小时',m && m+' 分',s%60 && s%60+' 秒'].filter(Boolean).join(' ') || '0 分';
}

export function setupAgenda({root,storage,message,planChanged,onReview}) {
  const $ = s=>root.querySelector(s), model=storage.agenda;
  const node = (type,cls,text)=>{
    const el=document.createElement(type);
    el.className=cls;
    if (text!=null) el.textContent=text;
    return el;
  };
  const glyph = path=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'" stroke-width="1.8"/></svg>';
  const calendar=glyph('M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M8 3v4m8-4v4M3 10h18M8 15h2');
  const tomato=glyph('M9 2h6m-3 0v3m7 0 2 2m-9 2v5l3 1M21 14a9 9 0 1 1-18 0 9 9 0 0 1 18 0');
  const editor=node('dialog','agenda-editor');
  editor.id='agendaEdit';
  editor.setAttribute('aria-labelledby','agendaEditorHeading');
  editor.innerHTML=`<form>
    <div class="pomo-row"><h2 id="agendaEditorHeading">新建计划</h2>
      <button type="button" aria-label="关闭" id="agendaCancel">${glyph('M6 6l12 12M18 6 6 18')}</button></div>
    <label>事项名称<input id="agendaTitle" required maxlength="10000" autocomplete="off" placeholder="这段时间想做什么？"></label>
    <div class="agenda-pair">
      <label>标签<select id="agendaTag"></select></label>
      <label>分类<input id="agendaProject" list="agendaProjects" maxlength="32" placeholder="日常计划"></label>
      <datalist id="agendaProjects"></datalist>
    </div>
    <div class="agenda-pair">
      <label>安排<select id="agendaKind"><option value="timed">指定时段</option><option value="day">全天</option><option value="later">待安排</option></select></label>
      <label>日期<input id="agendaDate" type="date" min="0001-01-01" max="9999-12-31" required></label>
    </div>
    <div class="agenda-pair" id="agendaTimes">
      <label>开始<input id="agendaStart" type="time" required></label>
      <label>结束<input id="agendaEnd" type="time" required></label>
    </div>
    <label>优先级<select id="agendaPriority"><option value="high">高</option><option value="medium">中</option><option value="low">低</option></select></label>
    <p role="alert"></p>
    <div class="agenda-buttons"><button type="button" id="agendaDelete">删除</button><button class="pomo-primary" id="agendaSave">保存计划</button></div>
  </form>`;
  root.append(editor);
  $('.pomo-head').insertAdjacentHTML('afterend',`
    <nav class="agenda-tabs" aria-label="切换功能">
      <button id="agendaTab" aria-controls="agendaView" aria-pressed="false">${calendar}计划</button>
      <button id="timerTab" aria-pressed="true">${tomato}番茄<span id="agendaLive" hidden></span></button>
      <button id="reviewTab" aria-controls="reviewView" aria-pressed="false">${glyph('M7 8h13v12H7zM4 16V4h13M11 12h5m-5 4h3')}卡片</button>
    </nav>
    <section id="reviewView" hidden aria-label="记忆卡片"></section>
    <section id="agendaView" hidden aria-label="我的计划">
      <div class="agenda-calendar">
        <div class="pomo-row">
          <button id="agendaMonth" aria-expanded="false"></button>
          <div class="pomo-arrows">
            <button id="agendaPrev" aria-label="上一周">${glyph('M14 6l-6 6 6 6')}</button>
            <button id="agendaToday">今天</button>
            <button id="agendaNext" aria-label="下一周">${glyph('M10 6l6 6-6 6')}</button>
          </div>
        </div>
        <div id="agendaDays"></div>
        <div class="agenda-progress">
          <div class="pomo-row"><h2 id="agendaHeading"></h2><span id="agendaSummary"></span></div>
          <progress aria-label="计划完成进度"></progress>
        </div>
      </div>
      <div class="agenda-day">
        <div class="pomo-row">
          <div id="agendaFilters" role="group" aria-label="筛选计划">
            <button data-list="day" aria-pressed="true">当天</button>
            <button data-list="open" aria-pressed="false">未完成</button>
            <button data-list="later" aria-pressed="false">待安排</button>
          </div>
          <button id="agendaNew">${glyph('M12 5v14M5 12h14')}新建</button>
        </div>
        <div id="agendaCards"></div>
        <button id="agendaConnect" hidden>连接电脑计划 · 设置同步</button>
      </div>
    </section>`);
  const region=$('#agendaView'), title=$('#agendaTitle'), dateInput=$('#agendaDate');
  const startInput=$('#agendaStart'), endInput=$('#agendaEnd'), kind=$('#agendaKind');
  const warn=editor.querySelector('[role=alert]');
  let today=localDay(), day=today, list='day', expanded=false, editing=null, totals={}, active='';
  const dayAt=d=>new Date(d+'T12:00:00');
  const dateName=d=>+d.slice(5,7)+'月'+ +d.slice(8)+'日';
  function tags(tasks) {
    const labels=new Map(agendaDefaults.map(([id,color,name=id])=>[id,{id,name,color}]));
    for (const t of storage.snapshot().tags) {
      if (t.deleted || !t.id.startsWith('plan-tag:')) continue;
      const id=t.id.slice(9);
      labels.set(id,{id,name:t.name,color:t.color});
    }
    for (const {tag} of tasks) {
      if (tag && !labels.has(tag)) labels.set(tag,{id:tag,name:tag,color:'#668b89'});
    }
    return labels;
  }
  function toggle(show,review=false) {
    $('#pomoMessage').hidden=true;
    $('#agendaTab').setAttribute('aria-pressed',show);
    $('#timerTab').setAttribute('aria-pressed',!show&&!review);
    $('#reviewTab').setAttribute('aria-pressed',review);
    $('#reviewView').hidden=!review;
    $('.pomo-layout').hidden=show||review;
    region.hidden=!show;
    $('h1').textContent=show?'我的计划':review?'记忆卡片':'番茄专注';
    root.classList.toggle('agenda-open',show||review);
    root.scrollTop=0;
    if (show) render();
    if (review) onReview();
  }
  function choose(date,filter='day') {
    day=date; list=filter; render();
  }
  $('#timerTab').onclick=()=>toggle(false);
  $('#reviewTab').onclick=()=>toggle(false,true);
  $('#agendaTab').onclick=()=>toggle(true);
  $('#agendaConnect').onclick=()=>$('#pomoSync').click();
  $('#agendaToday').onclick=()=>{ expanded=false; choose(localDay()); };
  $('#agendaMonth').onclick=()=>{ expanded=!expanded; render(); };
  for (const delta of [-1,1]) {
    $(delta===1?'#agendaNext':'#agendaPrev').onclick=()=>{
      if (!expanded) return choose(shift(day,delta*7));
      const d=dayAt(day);
      d.setMonth(d.getMonth()+delta,1);
      choose(localDay(d));
    };
  }
  $('#agendaFilters').onclick=e=>{
    if (e.target.dataset.list) choose(day,e.target.dataset.list);
  };
  function drawCalendar(tasks) {
    const month=day.slice(0,7), counts=new Map();
    for(const t of tasks) if (!t.unscheduled) counts.set(t.date,(counts.get(t.date)||0)+1);
    const heading=$('#agendaMonth');
    heading.textContent=month.slice(0,4)+'年 '+Number(month.slice(5))+'月';
    heading.setAttribute('aria-expanded',expanded);
    heading.setAttribute('aria-label',heading.textContent+(expanded?'，收起月历':'，展开月历'));
    $('#agendaPrev').setAttribute('aria-label',expanded?'上个月':'上一周');
    $('#agendaNext').setAttribute('aria-label',expanded?'下个月':'下一周');
    const first=expanded?month+'-01':day;
    const monday=shift(first,-((dayAt(first).getDay()+6)%7));
    const grid=$('#agendaDays');
    grid.replaceChildren(...Array.from('一二三四五六日',n=>node('span','',n)));
    for (let i=0; i<(expanded?42:7); i++) {
      const d=shift(monday,i);
      if (expanded && i>=28 && i%7===0 && !d.startsWith(month)) break;
      const b=node('button',d.startsWith(month)?'':'outside',Number(d.slice(-2)));
      b.setAttribute('aria-label',dateName(d)+'，'+(counts.get(d)||0)+' 项');
      b.setAttribute('aria-pressed',day===d && list!=='later');
      if (d===today) b.setAttribute('aria-current','date');
      if (counts.has(d)) b.classList.add('has-items');
      b.onclick=()=>{ expanded=false; choose(d); };
      grid.append(b);
    }
  }
  function focus(t,tag) {
    const prefs=storage.getSettings();
    const detail={prepare:true,planId:t.id,id:'plan:'+t.id,name:tag.name,
      minutes:prefs.mode==='open'?'open':prefs.length||25,tag:{...tag,id:'plan-tag:'+tag.id}};
    document.dispatchEvent(new CustomEvent('pomo:launch',{detail}));
    if (detail.error) return message(detail.error);
    toggle(false);
  }
  function change(fn) {
    const result=fn();
    render();
    planChanged();
    return result;
  }
  function card(t,tag) {
    const item=node('article','agenda-item');
    item.classList.toggle('is-done',!!t.manualDone);
    item.style.setProperty('--agenda-color',tag.color);
    const check=node('button','agenda-check');
    check.setAttribute('aria-pressed',!!t.manualDone);
    check.setAttribute('aria-label',(t.manualDone?'取消完成 ':'标记完成 ')+t.title);
    check.innerHTML=glyph('M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0'+(t.manualDone?'M8 12l3 3 5-6':''));
    check.onclick=()=>{
      try {change(()=>model.put({...t,manualDone:!t.manualDone},t));}
      catch (err) {message(err.message);render();}
    };
    const edit=node('button','agenda-edit');
    edit.setAttribute('aria-label','编辑 '+t.title);
    edit.onclick=()=>editItem(t);
    const info=node('div','agenda-info',t.unscheduled?'待安排':t.allDay?'全天':t.startTime||'未定时');
    if (!t.unscheduled && !t.allDay && t.endTime) info.append(node('small','',t.endTime));
    const meta=node('span','agenda-meta');
    meta.append(node('span','agenda-label',tag.name));
    if (t.priority==='high') meta.append(node('b','','重要'));
    if (totals[t.id]) meta.append(node('span','agenda-actual','已专注 '+agendaSpent(totals[t.id])));
    else if(t.project) meta.append(node('span','',t.project));
    edit.append(node('strong','',t.title),meta);
    const go=node('button','agenda-focus',t.id===active?'返回':'专注');
    go.insertAdjacentHTML('afterbegin',glyph('M6 4.5v15l13-7.5z'));
    go.onclick=()=>focus(t,tag);
    const content=node('div','agenda-entry');
    content.append(check,edit,go);
    item.append(info,content);
    return item;
  }
  function render() {
    if(region.hidden) return;
    const cards=$('#agendaCards');
    try {
      const tasks=model.tasks(), labels=tags(tasks);
      drawCalendar(tasks);
      const rows=tasks.filter(t=>list==='later'?t.unscheduled:!t.unscheduled && t.date===day);
      const done=rows.filter(t=>t.manualDone).length;
      const sum=rows.reduce((total,t)=>total+(totals[t.id]||0),0);
      $('#agendaHeading').textContent='已完成 '+done+' / '+rows.length;
      $('#agendaSummary').textContent='累计专注 '+agendaSpent(sum);
      const progress=$('.agenda-progress progress');
      progress.max=rows.length||1;
      progress.value=done;
      const pending=tasks.filter(t=>t.unscheduled).length;
      for(const b of $('#agendaFilters').children) {
        b.setAttribute('aria-pressed',b.dataset.list===list);
        if(b.dataset.list==='later') b.textContent='待安排'+(pending?' '+pending:'');
      }
      const visible=rows.filter(t=>list!=='open'||!t.manualDone).sort((a,b)=>
        Number(!!b.allDay)-Number(!!a.allDay)||(a.startTime||'').localeCompare(b.startTime||''));
      cards.replaceChildren(...visible.map(t=>card(t,labels.get(t.tag)||labels.get('其他'))));
      if(!visible.length) {
        const empty=node('div','agenda-empty');
        empty.innerHTML=glyph('M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M8 3v4m8-4v4M3 10h18M9 15l2 2 4-4');
        empty.append(node('strong','',list==='later'?'没有待安排的事项':list==='open'&&rows.length?'当天计划已完成':'这一天还没有安排'));
        const add=node('button','','＋ 新建计划');
        add.onclick=()=>editItem();
        empty.append(add);
        cards.append(empty);
      }
      $('#agendaConnect').hidden=!!storage.getConfig()?.syncPlans;
    } catch (err) {cards.replaceChildren(node('p','',err.message));}
  }

  function adjustFields() {
    dateInput.disabled=kind.value==='later';
    $('#agendaTimes').hidden=startInput.disabled=endInput.disabled=kind.value!=='timed';
  }
  kind.onchange=adjustFields;
  function editItem(t=null) {
    editing=t;
    const tasks=model.tasks();
    const now=new Date();
    const minutes=day===today?Math.max(360,Math.min(1320,Math.ceil((now.getHours()*60+now.getMinutes())/10)*10)):480;
    title.value=t?.title||'';
    dateInput.value=t?.date||day;
    startInput.value=t?.startTime||agendaClock(minutes);
    endInput.value=t?.endTime||agendaClock(minutes+60);
    kind.value=t?.unscheduled||list==='later'?'later':t?.allDay?'day':'timed';
    $('#agendaProject').value=t?.project||'';
    const projects=new Set(['考研学习','工作台开发','论文写作','日常计划',...tasks.map(t=>t.project)]);
    $('#agendaProjects').replaceChildren(...[...projects].map(p=>new Option(p,p)));
    $('#agendaPriority').value=t?.priority||'medium';
    $('#agendaTag').replaceChildren(...[...tags(tasks).values()].map(tag=>new Option(tag.name,tag.id)));
    $('#agendaTag').value=t?.tag||'考研高数';
    $('#agendaEditorHeading').textContent=t?'编辑计划':'新建计划';
    $('#agendaDelete').hidden=!t;
    warn.textContent='';
    adjustFields();
    editor.showModal();
    title.focus();
  }
  $('#agendaNew').onclick=()=>editItem();
  $('#agendaCancel').onclick=()=>editor.close();
  $('#agendaDelete').onclick=()=>{
    if (!editing || !window.confirm('删除「'+editing.title+'」？专注记录会保留。'+
      (storage.getConfig()?.syncPlans?'删除会同步到其他设备。':''))) return;
    try {change(()=>model.remove(editing));editor.close();}
    catch(err){warn.textContent=err.message;}
  };
  editor.querySelector('form').onsubmit=e=>{
    e.preventDefault();
    const timed=kind.value==='timed', later=kind.value==='later';
    const minutes=timed?agendaMinutes(endInput.value)-agendaMinutes(startInput.value):0;
    if(!title.value.trim()) {warn.textContent='请填写事项名称。';return;}
    if(timed && minutes<10) {warn.textContent='结束时间应比开始时间晚至少 10 分钟，跨天请分两次安排。';return;}
    const task={...editing,title:title.value.trim(),date:later?'':dateInput.value,
      project:$('#agendaProject').value.trim()||'日常计划',tag:$('#agendaTag').value,
      lane:'mac',priority:$('#agendaPriority').value,
      allDay:kind.value==='day',unscheduled:later,
      ...(timed?{startTime:startInput.value,endTime:endInput.value,goalMinutes:minutes}:{})};
    try {
      model.put(task,editing);
      editor.close();
      choose(task.date||day,later?'later':'day');
      planChanged();
    } catch(err) {warn.textContent=err.message;}
  };

  function back(id) {
    const t=model.tasks().find(t=>t.id===id);
    if (t) {day=t.date||day; list=t.unscheduled?'later':'day';}
    toggle(true);
  }
  document.addEventListener('pomo:back-plan',()=>back(active));
  document.addEventListener('pomo:plan-totals',e=>{totals=e.detail;render();});
  document.addEventListener('pomo:tick',({detail})=>{
    const live=$('#agendaLive');
    live.hidden=!detail.active;
    live.textContent=detail.active?(detail.paused?'暂停 ':'')+detail.time:'';
    if (active!==detail.planId) {active=detail.planId;render();}
  });
  window.addEventListener('storage',e=>{if(e.key==='pomo_agenda')render();});
  setInterval(()=>{
    if (today===localDay()) return;
    if (day===today && !editor.open) day=localDay();
    today=localDay();
    render();
  },30000);
  // Standalone sessions can be filed once, even across a reload or a retry.
  document.addEventListener('pomo:settled',({detail:actions})=>{
    let target=active;
    const lookup=id=>model.tasks().find(t=>t.id===id);
    actions.plans={
      pending:id=>{target=id; const t=lookup(id);return t&&!t.manualDone;},
      complete:id=>{
        const t=lookup(id);
        if (t && !t.manualDone) change(()=>model.put({...t,manualDone:true},t));
      },
      back:()=>back(target),
      findSession:async log=>{target='focus-'+log.id;return lookup(target)?.id;},
      appendToday:async (title,minutes,task,log)=>{
        target='focus-'+log.id;
        if (lookup(target)) return target;
        const when=new Date(log.startTime), date=localDay(when);
        const from=Math.min(1429,when.getHours()*60+when.getMinutes());
        const to=Math.min(1439,from+Math.max(10,Math.round(minutes)));
        const tag=log.tagId.startsWith('plan-tag:')?log.tagId.slice(9):'其他';
        change(()=>model.put({id:target,title,date,tag,startTime:agendaClock(from),endTime:agendaClock(to),manualDone:true}));
        return target;
      }
    };
  });
}
