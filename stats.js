import { duration, localDay, period, shift, summarize } from './model.js';

export function dashboard($) {
  let logs = [], today = localDay(), day = today, mode = 'day', [start,end] = period(mode,day);
  const chart = $('#pomoChart');
  let groups = [];
  const legend = $('#pomoLegend');
  let width = 0;
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(([entry]) => {
    const w = Math.round(entry.contentRect.width);
    if (w && w !== width) { width = w; draw(); }
  }).observe(chart);
  function draw() {
    legend.replaceChildren();
    legend.hidden = !groups.length;
    chart.replaceChildren();
    if (!groups.length) {
      const empty = document.createElement('div');
      empty.className = 'pomo-empty';
      empty.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3v18h18M8 16v-4m5 4V6m5 10V9"/></svg><strong>本周期暂无专注记录</strong><span>完成一轮专注后，这里会显示时长分布。</span><button type="button">前往计时器</button>';
      empty.querySelector('button').onclick = () => {
        $('.pomo-clock').scrollIntoView({block:'center',behavior:'smooth'});
        $('#pomoStart').focus({preventScroll:true});
      };
      chart.append(empty);
      return;
    }
    const total = groups.reduce((n,g)=>n+g.value,0);
    const w = width || chart.clientWidth || 560, tight = w < 395;
    const h = tight ? 214 : 254, x = w/2, y = h/2, r = tight ? 91 : Math.min(106,w*.19);
    const ns = 'http://www.w3.org/2000/svg';
    function node(parent,type,attrs,text) {
      const el = document.createElementNS(ns,type);
      for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
      if (text != null) el.textContent = text;
      parent.append(el);
      return el;
    }
    const svg = node(chart,'svg',{viewBox:'0 0 '+w+' '+h, height:h, width:'100%', role:'group','aria-label':'专注时间占比'});
    const tip = document.createElement('div');
    tip.className = 'pomo-tooltip';
    tip.hidden = true;
    chart.append(tip);
    const colors = ['#398d87','#7694c6','#d99c70','#9284b9','#c87d86','#83ad98','#c2a359','#609eaf'];
    const used = new Set(), labels = [[],[]];
    const point = (angle,radius)=>[x+Math.cos(angle)*radius,y+Math.sin(angle)*radius];
    const tau = Math.PI*2;
    let angle = -Math.PI/2;
    groups.forEach((g,i)=>{
      const part = g.value/total, arc = part*tau, mid = groups.length === 1 ? -.65 : angle+arc/2;
      const pct = part < .0005 ? '<0.1%' : (part*100).toFixed(1)+'%';
      const seconds = Math.max(1,Math.round(g.value*60));
      const exact = [Math.floor(seconds/3600), Math.floor(seconds/60)%60, seconds%60].map(v=>String(v).padStart(2,'0')).join(':');
      const detail = g.name+' · '+exact+' · '+pct;
      const color = used.has(g.color) ? colors.find(c=>!used.has(c)) || colors[i%colors.length] : g.color;
      used.add(color);
      const fill = 'color-mix(in srgb,'+color+' 80%,#8799aa)';
      const d = 'M '+x+' '+y+' L '+point(angle,r).join(' ')+' A '+r+' '+r+' 0 '+Number(arc>Math.PI)+' 1 '+point(angle+arc,r).join(' ')+' Z';
      const slice = node(svg,groups.length===1?'circle':'path',{
        ...(groups.length===1?{cx:x,cy:y,r}:{d,stroke:'white','stroke-width':Math.min(1.5,arc*r*.38),'stroke-linejoin':'round'}),
        class:'pomo-slice',fill,tabindex:0,role:'img','aria-label':detail
      });
      angle += arc;
      const row = document.createElement('button');
      row.type='button'; row.className='pomo-key'; row.title=detail;
      row.innerHTML='<i></i><span><b></b><small></small></span><strong></strong>';
      row.firstChild.style.background=fill;
      row.querySelector('b').textContent=g.name;
      row.querySelector('small').textContent=duration(g.value);
      row.lastChild.textContent=pct;
      legend.append(row);
      function highlight(on) {
        slice.classList.toggle('lit',on);
        row.classList.toggle('lit',on);
        tip.hidden=!on;
        if (!on) return;
        tip.textContent=detail;
        const [a,b]=point(mid,r*.68);
        tip.style.left=Math.max(0,Math.min(w-tip.offsetWidth,a-tip.offsetWidth/2))+'px';
        tip.style.top=Math.max(0,b-tip.offsetHeight+2)+'px';
      }
      for (const el of [slice,row]) {
        el.onpointerenter=el.onfocus=()=>highlight(true);
        el.onpointerleave=el.onblur=()=>highlight(false);
        el.onclick=()=>highlight(true);
      }
      if (!tight && part>=.04) labels[Number(Math.cos(mid)>0)].push({mid,g,color});
    });
    // Lay out each side independently. Preserve angular order and reserve two lines per label.
    labels.forEach((side,index)=>{
      const dir=index?1:-1, tx=x+dir*(r+32);
      const maxChars=Math.max(3,Math.floor((x-r-36)/12));
      const rows=side.slice(0,5).sort((a,b)=>Math.sin(a.mid)-Math.sin(b.mid));
      let last=-20;
      rows.forEach(({mid,g,color},i)=>{
        const [a,b]=point(mid,r+3);
        const ty=Math.min(h-22-(rows.length-1-i)*43,Math.max(last+43,point(mid,r+15)[1]));
        last=ty;
        const elbow=x+dir*(r+15), end=tx-dir*5;
        node(svg,'polyline',{points:[a+','+b,elbow+','+ty,end+','+ty].join(' '),fill:'none',stroke:color,'stroke-width':1,opacity:.8});
        node(svg,'circle',{cx:end,cy:ty,r:2,fill:color});
        const chars=Array.from(g.name);
        const label=chars.length>maxChars?chars.slice(0,maxChars-1).join('')+'…':g.name;
        const attrs={x:tx,'text-anchor':index?'start':'end','font-size':12};
        node(svg,'text',{...attrs,y:ty-3,fill:'var(--pomo-text)','font-weight':600},label);
        node(svg,'text',{...attrs,y:ty+14,fill:'var(--pomo-sub)','font-size':11},duration(g.value));
      });
    });
  }
  function metric(name, text) {
    const field = $('#pomo' + name);
    field.replaceChildren();
    for (const part of text.split(/(\d+)/).filter(Boolean)) {
      const span = document.createElement(/^\d/.test(part) ? 'b' : 'small');
      span.textContent = part;
      field.append(span);
    }
  }
  function renderDay() {
    $('#pomoDay').textContent = day;
    const daily = summarize(logs, day, day);
    metric('DayCount',daily.count+'次');
    metric('DayTotal',duration(daily.total));
    const list=$('#pomoHistoryRows');
    $('#pomoHistory').hidden=!daily.count;
    $('#pomoHistoryDay').textContent=day;
    list.replaceChildren();
    const pad=n=>String(n).padStart(2,'0');
    for (const entry of logs.filter(row=>row.dateStr===day).sort((a,b)=>b.startTime-a.startTime)) {
      const row=document.createElement('div'), info=document.createElement('div');
      const title=document.createElement('b'),meta=document.createElement('small'),time=document.createElement('strong');
      const stamp=new Date(entry.startTime),seconds=Math.max(1,Math.round(entry.durationMinutes*60));
      const subject=!entry.planId && entry.title && entry.tagName!==entry.title ? entry.tagName : '';
      title.textContent=entry.planId ? entry.tagName : entry.title || entry.tagName;
      meta.textContent=[pad(stamp.getHours())+':'+pad(stamp.getMinutes()),subject,
        entry.planId?'计划':'',entry.mode==='open'?'正计时':''].filter(Boolean).join(' · ');
      time.textContent=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(pad).join(':');
      row.style.setProperty('--subject',entry.color);
      info.append(title,meta);
      if (entry.note) {
        const note=document.createElement('small');
        note.textContent=entry.note;
        info.append(note);
      }
      row.append(info,time);
      list.append(row);
    }
  }
  function renderRange() {
    $('#pomoDates').hidden = mode === 'custom';
    $('#pomoCustom').hidden = mode !== 'custom';
    $('#pomoDates').textContent = start===end ? start : start + ' 至 ' + end;
    $('#pomoFrom').value = start;
    $('#pomoTo').value = end;
    for (const button of $('#pomoPeriods').children) button.setAttribute('aria-pressed',button.dataset.mode === mode);
    const result = summarize(logs,start,end);
    groups = result.groups;
    $('#pomoSummary').textContent = '总计 ' + duration(result.total) + '　·　日均 ' + duration(result.average);
    draw();
  }
  for (const [dir,n] of [['Prev',-1],['Next',1]]) {
    $('#pomoDay'+dir).onclick = () => {
      day = shift(day,n);
      renderDay();
      if (mode === 'day') { start = end = day; renderRange(); }
    };
    $('#pomoPeriod'+dir).onclick = () => {
      [start,end] = period(mode,start,n,end);
      if (mode === 'day') { day=start; renderDay(); }
      renderRange();
    };
  }
  $('#pomoPeriods').onclick = e => {
    if (!e.target.dataset.mode) return;
    mode = e.target.dataset.mode;
    if (mode !== 'custom') [start,end] = period(mode,day);
    renderRange();
  };
  $('#pomoFrom').onchange = $('#pomoTo').onchange = e => {
    start = $('#pomoFrom').value || start;
    end = $('#pomoTo').value || end;
    if (start > end) start = end = e.target.value;
    renderRange();
  };
  function update(data) {
    const now = localDay();
    if (today !== now && day === today) {
      if (mode !== 'custom' && period(mode,today)[0] === start) [start,end] = period(mode,now);
      day = now;
    }
    today = now;
    logs = data;
    const all = summarize(logs);
    metric('Count',all.count+'次');
    metric('Total',duration(all.total));
    metric('Average',duration(all.average));
    renderDay();
    renderRange();
  }
  return { update, reset(data) { day = localDay(); mode = 'day'; start = end = day; update(data); } };
}
