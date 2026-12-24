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
  <p>仅同步番茄日志与标签，含任务标题、绑定编号和复盘。两端使用同一个 Secret Gist，知道链接的人也能读取内容。</p>
  <form id="pomoCloudForm">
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
  handle(done, async () => { await update('done'); dialog.close(); });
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
