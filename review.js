// Only the standalone app mounts this view. The caller owns sync and scheduling.
export function setupReview({ root, storage, message, changed }) {
  const view = root.querySelector('#reviewView');
  const model = storage.cards;
  const $ = selector => view.querySelector(selector);
  const element = (name, cls, text) => {
    const node = document.createElement(name);
    node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const button = (cls, text, action) => {
    const node = element('button', cls, text);
    node.type = 'button';
    node.onclick = action;
    return node;
  };
  const openSync = () => root.querySelector('#pomoSync').click();
  const dueTime = card => +new Date(card.schedule.dueAt);
  const interval = at => {
    const minutes = Math.max(1, Math.round((+new Date(at) - Date.now()) / 60000));
    if (minutes < 60) return minutes + ' 分钟后';
    if (minutes < 1440) return Math.round(minutes / 60) + ' 小时后';
    return Math.round(minutes / 1440) + ' 天后';
  };
  const grades = ['', '忘记', '模糊', '认识'];
  let practice = false, current, done = 0, reminder;
  const seen = new Set();
  view.innerHTML = `
    <section id="cardsView">
      <nav id="mcTabs" aria-label="复习方式">
        <button id="reviewDue" aria-pressed="true">到期复习</button>
        <button id="reviewPractice" aria-pressed="false">自由练习</button>
        <button id="reviewFind" aria-expanded="false" aria-label="搜索卡片">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.8"/><path d="m15 15 6 6"/></svg>
        </button>
      </nav>
      <input hidden type="search" id="reviewSearch" aria-label="搜索卡片" placeholder="搜索牌组或卡片" autocomplete="off">
      <div id="mcStudy">
        <div class="mc-study-top">
          <div id="mcDecks"></div>
          <button id="mcFocus" aria-pressed="false" aria-label="切换专注模式">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5"/></svg><span>专注</span>
          </button>
        </div>
        <div id="reviewCard">
          <div class="mc-study-sheet">
            <div class="mc-progress" id="reviewProgress">
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7V5h6l2 2h10v13H3zM3 10h18"/></svg>
              <select id="reviewDeck" aria-label="选择牌组"></select>
              <div class="mc-meter"><span id="reviewCount" role="status"></span><progress aria-label="本轮进度"></progress></div>
            </div>
            <article class="mc-paper"></article>
            <footer class="mc-bottom"></footer>
          </div>
        </div>
        <button id="reviewConnect">设置卡片同步</button>
      </div>
    </section>`;
  const deck = $('#reviewDeck'), search = $('#reviewSearch'), paper = $('.mc-paper'), footer=$('.mc-bottom');
  $('#reviewFind').onclick=()=>{
    search.hidden=!search.hidden;
    $('#reviewFind').setAttribute('aria-expanded',!search.hidden);
    if (!search.hidden) search.focus();
    else {search.value='';restart(practice);}
  };
  $('#mcFocus').onclick=()=>{
    const focused=$('#cardsView').classList.toggle('mc-focused');
    $('#mcFocus').setAttribute('aria-pressed',focused);
    $('#mcFocus span').textContent=focused?'退出专注':'专注';
    root.scrollTop=0;
  };
  $('#reviewConnect').onclick = openSync;
  function restart(free) {
    practice = free;
    current = null;
    done = 0;
    seen.clear();
    refresh();
  }
  $('#reviewDue').onclick = () => restart(false);
  $('#reviewPractice').onclick = () => restart(true);
  deck.onchange = search.oninput = () => restart(practice);

  function empty(cards, filtered, connected) {
    paper.className='mc-paper mc-empty';
    footer.hidden=true;
    paper.onclick=null;
    const heading = element('h2', ''), hint = element('p', '');
    paper.replaceChildren(heading, hint);
    if (!cards.length) {
      heading.textContent = '暂无可复习的卡片';
      hint.textContent = connected ? '在电脑端开启卡片同步，确认牌组里有正在学习的卡片。' :
        '两端开启卡片同步后，手机就能离线复习。';
    } else if (!filtered.length) {
      heading.textContent = '没有匹配的卡片';
      hint.textContent = '试试其他关键词，或切换牌组。';
      paper.append(button('', '清空搜索', () => { search.value = ''; restart(practice); }));
    } else if (practice) {
      heading.textContent = '练习完成';
      hint.textContent = '本轮练习了 ' + done + ' 张，原复习时间保持不变。';
      paper.append(button('', '再练一轮', () => restart(true)));
    } else {
      heading.textContent = done ? '已复习 ' + done + ' 张' : '当前没有到期卡片';
      hint.textContent = '下次复习  ' + new Date(dueTime(filtered[0])).toLocaleString('zh-CN', {
        month:'short', day:'numeric', hour:'2-digit', minute:'2-digit'
      });
      paper.append(button('', '自由练习', () => restart(true)));
    }
  }

  function refresh() {
    clearTimeout(reminder);
    let cards;
    try { cards = model.list().filter(card => !card.suspended); }
    catch (error) {
      current = null;
      paper.replaceChildren(element('p', '', error.message));
      $('#reviewConnect').hidden = false;
      return;
    }
    const connected = !!storage.getConfig()?.syncCards;
    $('#reviewConnect').hidden = connected && cards.length > 0;
    $('#reviewConnect').textContent = connected ? '检查同步设置' : '设置卡片同步';
    const names = [...new Set(cards.map(c => c.deck))];
    const selected = deck.value;
    deck.replaceChildren(new Option('全部牌组', ''), ...names.map(name => new Option(name, name)));
    if (names.includes(selected)) deck.value = selected;
    const query = search.value.trim().toLowerCase();
    const filtered = cards.filter(c => (!deck.value || c.deck === deck.value) && (!query ||
      [c.front, c.back, c.chapter, c.deck, ...(c.choices || [])].join(' ').toLowerCase().includes(query)))
      .sort((a,b) => dueTime(a) - dueTime(b));
    const now = Date.now(), due = filtered.filter(c => dueTime(c) <= now);
    const next = filtered[due.length];
    if (next) reminder = window.setTimeout(() => {
      if (!view.hidden) refresh();
    }, Math.min(2147483647, dueTime(next) - now + 50));
    $('#reviewDue').textContent = '到期复习 · ' + due.length;
    $('#reviewPractice').textContent = '自由练习 · ' + filtered.length;
    $('#reviewDue').setAttribute('aria-pressed', !practice);
    $('#reviewPractice').setAttribute('aria-pressed', practice);
    const queue = practice ? filtered.filter(c => !seen.has(c.id)) : due;
    $('#reviewProgress').hidden = !cards.length;
    for (const b of [$('#reviewDue'),$('#reviewPractice')]) {
      if (b.getAttribute('aria-pressed')==='true') b.setAttribute('aria-current','page');
      else b.removeAttribute('aria-current');
    }
    const counts=new Map();
    const pool=practice?cards:cards.filter(c=>dueTime(c)<=now);
    for(const row of pool) counts.set(row.deck,(counts.get(row.deck)||0)+1);
    const tabs=$('#mcDecks');
    const left=tabs.scrollLeft;
    tabs.replaceChildren(...['',...names].map(name=>{
      const b=button(name===deck.value?'on':'',name||'全部',()=>{
        deck.value=name;
        restart(practice);
        tabs.querySelector('.on')?.scrollIntoView({inline:'nearest',block:'nearest'});
      });
      b.append(element('small','',name?counts.get(name)||0:pool.length));
      return b;
    }));
    tabs.scrollLeft=left;
    if (!queue.length) {
      $('#reviewCount').textContent=done?'已完成 '+done+' 张':'0 张到期';
      $('progress').value=done?1:0;
      $('progress').max=1;
      current = null;
      empty(cards, filtered, connected);
      return;
    }
    const total = done + queue.length;
    $('#reviewCount').textContent = (done + 1) + ' / ' + total;
    $('progress').max = total;
    $('progress').value = done;
    // A background sync shouldn't close the answer or clear unfinished choices.
    const card = queue.find(c => c.id === current?.id) || queue[0];
    deck.options[0].textContent=deck.value?'全部牌组':card.deck;
    if (card.id === current?.id && card.version === current.version) return;
    current = card;
    draw(card);
  }

  function draw(card) {
    const {kind, vocabulary:word} = card;
    const multiple = kind === 'choice' && card.correct.length > 1;
    const type = kind === 'choice' ? multiple ? '多选' : '单选' :
      kind === 'cloze' ? '填空' : kind === 'vocabulary' ? '单词' : '问答';
    const meta = element('div', 'mc-context');
    const source=practice?'自由练习':card.schedule.reps?'复习 · 已学 '+card.schedule.reps+' 次':'新卡';
    meta.append(element('b', '', type+(kind==='vocabulary'?'卡':'题')), element('span', '', [source,card.chapter].filter(Boolean).join(' · ')));
    const question = element('div', 'review-question mc-question');
    const answer = element('div', 'review-answer');
    answer.id = 'reviewAnswer';
    answer.hidden = true;
    const actions = element('div', 'review-actions');
    const show = button('mc-show', '查看答案', reveal);
    show.id = 'reviewReveal';
    actions.append(show);
    paper.className='mc-paper';
    paper.classList.toggle('short',kind!=='choice'&&card.front.length<70&&!/[\n#>|]/.test(card.front));
    paper.replaceChildren(meta, question, answer);
    paper.scrollTop=0;
    paper.onclick=null;
    footer.hidden=false;
    footer.replaceChildren(element('small','',practice?'自由练习不改变复习进度':kind==='cloze'?'点横线揭晓该空，点空白处依次揭晓':kind==='choice'?multiple?'可选多项，选好后查看答案':'点击选项直接作答':'点击卡片空白处查看答案'),actions);
    let revealed = false;
    const picks = new Set();
    if (kind === 'cloze') {
      let offset = 0, count = 0;
      for (const match of card.front.matchAll(/\{\{([^{}\n]+)\}\}/g)) {
        question.append(card.front.slice(offset, match.index));
        const gap = button('review-gap mc-gap', '', () => {
          gap.textContent = match[1];
          gap.disabled = true;
          gap.classList.add('open');
          gap.removeAttribute('aria-label');
          if (!question.querySelector('.review-gap:enabled')) reveal();
        });
        gap.setAttribute('aria-label', '揭晓第 ' + (++count) + ' 空');
        question.append(gap);
        offset = match.index + match[0].length;
      }
      question.append(card.front.slice(offset));
    } else if (kind === 'vocabulary') {
      const spelling = word.direction === 'spelling';
      question.append(element('small', '', spelling ? '根据释义回忆拼写' : '回忆词义与用法'),
        element('strong', 'mc-word', spelling ? word.meaning : word.word));
    } else question.textContent = card.front;
    if (card.hasQuestionImage) question.append(element('small', 'review-image', '题目截图请在电脑端查看'));
    if (kind === 'choice') {
      card.choices.forEach((text, i) => {
        const option = button('review-choice mc-answer', '', () => {
          if (picks.has(i)) picks.delete(i);
          else picks.add(i);
          option.setAttribute('aria-pressed', picks.has(i));
          option.classList.toggle('on',picks.has(i));
          if (!multiple) reveal();
        });
        option.setAttribute('aria-pressed', 'false');
        option.append(element('b', '', String.fromCharCode(65 + i)), element('span', '', text));
        question.append(option);
      });
      if (multiple) show.textContent = '确认选项并查看答案';
    } else {
      paper.onclick = event => {
        if (revealed || event.target.closest('button') || window.getSelection()?.toString()) return;
        const gap = question.querySelector('.review-gap:enabled');
        if (gap) gap.click(); else reveal();
      };
    }
    function reveal() {
      if (revealed) return;
      revealed = true;
      paper.classList.add('revealed');
      for (const gap of question.querySelectorAll('.review-gap:enabled')) gap.click();
      if (kind === 'choice') {
        const right = picks.size === card.correct.length && card.correct.every(i => picks.has(i));
        question.querySelectorAll('.review-choice').forEach((option, i) => {
          option.disabled = true;
          if (card.correct.includes(i)) option.classList.add('right');
          else if (picks.has(i)) option.classList.add('wrong');
        });
        const letters = card.correct.map(i => String.fromCharCode(65 + i)).join('、');
        answer.append(element('b', picks.size && !right ? 'review-miss' : '',
          (right ? '答对了' : picks.size ? '正确答案' : '参考答案') + ' · ' + letters));
      }
      if (card.back) {
        answer.append(element('b', 'mc-solution', kind === 'cloze'||kind==='choice' ? '解析' : '答案'));
        answer.append(element('div', 'bubble', card.back));
      }
      if (card.hasThumbnail) answer.append(element('small', 'review-image', '手写步骤请在电脑端查看'));
      answer.hidden = !answer.childElementCount;
      actions.replaceChildren();
      footer.replaceChildren(actions);
      if (practice) {
        const next = button('mc-show', '下一张', () => advance());
        next.id = 'reviewNext';
        actions.append(next);
      } else {
        let intervals = [];
        try { intervals = model.preview(card); }
        catch (error) { message(error.message); }
        actions.classList.add('mc-feedback');
        for (const grade of [3,2,1]) {
          const rate = button('review-grade', grades[grade], () => advance(grade));
          rate.dataset.grade = grade;
          const entry = intervals.find(i => i.grade === grade);
          if (entry) rate.append(element('small', '', interval(entry.dueAt)));
          actions.append(rate);
        }
      }
      if (!answer.hidden && answer.offsetTop>paper.scrollTop+paper.clientHeight-80) paper.scrollTop=answer.offsetTop-36;
    }
    function advance(grade) {
      if (current !== card) return;
      if (practice) seen.add(card.id);
      else {
        try { model.rate(card, grade); }
        catch (error) { message(error.message); refresh(); return; }
      }
      current = null;
      done++;
      refresh();
      root.scrollTop = 0;
      if (grade) changed();
    }
  }
  return refresh;
}
