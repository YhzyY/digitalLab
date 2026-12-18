'use strict';

// Progress is the course's committed answer prefix. Notes never grant credit.
globalThis.stationBoard = (() => {
  const {steps, modules} = cityExperiment;
  const phases = ['城市搭建', '数据融合', '态势感知'];
  const noteColours = ['yellow','mint','salmon'];
  const owner = n => modules.findIndex(m => n >= m.start && n <= m.end);
  const number = n => String(n).padStart(2,'0');
  function progressOf({answers, tasks, surveyPoints}) {
    // Re-positioning controls at step 7 retains the photos but re-opens step 4.
    // Its new observations must be saved before the later tasks unlock again.
    if (answers[3]==='field' && surveyPoints?.some(p=>typeof p.rtk==='boolean') &&
        (!tasks?.[4]?.includes('control') || surveyPoints.some(p=>!p.rtk))) return 3;
    return answers.length;
  }
  const tick = `<svg class="ink-tick" viewBox="0 0 48 40" aria-hidden="true">
    <path d="M4 21 Q9 23 16 34 Q28 16 44 5" fill="none" pathLength="1" stroke="currentColor"
      stroke-linecap="round" stroke-linejoin="round" stroke-width="5.5"/></svg>`;

  function plan(progress, current = 0, finished = 0) {
    const target = Math.min(progress + 1, steps.length);
    const marked = finished === progress && finished === current ? finished : 0;
    return {
      target, follow: current || target, last: progress === steps.length, marked,
      celebrate: marked === steps.length,
      notes: steps.map(({number:n,title})=>({
        n, title, done:n<=progress, available:n<=target, next:n===target, colour:noteColours[owner(n)]
      }))
    };
  }

  function open({root, progress, current, go, finished, completion}) {
    if (root.querySelector('dialog[open]')) return;
    const {target, follow, last, marked, notes, celebrate} = plan(progress, current, finished);
    const dialog = document.createElement('dialog');
    dialog.className = 'station-board';
    dialog.setAttribute('aria-labelledby','board-title');
    dialog.innerHTML = `<div class="board-set"><div class="board-face">
      <header><h2 id="board-title">测绘站工作计划</h2>
        <div class="note-key">${phases.map((title,i)=>`<span class="${noteColours[i]}">${title}</span>`).join('')}</div>
        <output aria-live="polite">已完成 ${progress} / ${steps.length}</output>
      </header>
      <div class="note-wall">${notes.map(({title,n,done,available,next,colour})=>{
        const label = done ? '已完成' : available ? '待办' : '尚未解锁';
        return `<button type="button" class="wall-note ${colour}${done?' ticked':''}${marked===n?' just-finished':''}"
          data-step="${n}" ${!available?'disabled':''} ${next?'aria-current="step" autofocus':''}
          aria-label="第 ${n} 步，${title}，${label}">
          <span class="note-no">${number(n)}</span>
          <span class="note-task">${title}</span>
          <span class="note-box">${done?tick:''}${n===marked?'<i class="board-pen" aria-hidden="true"></i>':''}</span>
          ${next&&!last?'<span class="note-now">'+(current===n?'当前':'下一项')+'</span>':''}
          </button>`;
      }).join('')}</div>
      <p class="board-result" role="status">${marked ? '✓　'+steps[marked-1].title+'　已完成' : '第 '+follow+' 步　'+steps[follow-1].title}</p>
      </div></div>
      <button type="button" class="game-key board-return" data-back><kbd>Esc</kbd>返回现场</button>`;
    if(last && current===steps.length && completion)dialog.querySelector('.board-result').textContent=completion;
    root.append(dialog);
    const choose = n => {
      if(!notes[n-1]?.available) return;
      dialog.close();
      if (n!==current) go(n);
    };
    dialog.querySelector('[data-back]').onclick = ()=>dialog.close();
    dialog.querySelector('.note-wall').onclick = event=>{
      const b=event.target.closest('button[data-step]');
      if (b && !b.disabled) choose(Number(b.dataset.step));
    };
    dialog.onkeydown = e=>{
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const key=e.key.toLowerCase();
      if(key!=='e' && key!=='b')return;
      e.preventDefault(); e.stopPropagation();
      if(key==='b')dialog.close();
      else choose(target);
    };
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.showModal();
    const visible = dialog.querySelector('.just-finished') || dialog.querySelector('[aria-current]');
    visible.scrollIntoView({block:'nearest',inline:'nearest'});
    if (celebrate) finishShift(dialog,visible,completion);
  }

  async function finishShift(dialog,note,completion) {
    // Let the last pen stroke finish, including the reduced-motion version.
    await Promise.allSettled(note.getAnimations({subtree:true}).map(animation=>animation.finished));
    await new Promise(resolve=>setTimeout(resolve,700));
    if(!dialog.isConnected || !dialog.open)return;
    dialog.onkeydown=null;
    dialog.innerHTML=`<section class="shift-complete">
      <svg class="shift-seal" aria-hidden="true" viewBox="0 0 168 120" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">
        <circle cx="84" cy="60" r="54" opacity=".45"/>
        <circle cx="84" cy="60" r="49"/>
        <path d="M4 60h18m-9-6 6 6-6 6-6-6zM146 60h18m-9-6 6 6-6 6-6-6z" stroke-width="1.5"/>
        <path d="m70 39 10 10 20-21" stroke-width="5"/>
        <path d="M46 65q38-15 76 0M46 76q10-22 21-2c5-18 29-18 34 0q11-20 21 2M52 63v-7m14 3v-7m36 7v-7m14 11v-7"/>
        <path d="M53 83q7 4 15 0t16 0 16 0 15 0M73 93h22" opacity=".8"/>
      </svg>
      <p class="shift-station">数字孪生城市　·　${steps.length} 项任务全部完成</p>
      <h2 id="board-title" tabindex="-1">恭喜完成实验！</h2>
      <blockquote>“干得漂亮，工程师！你成功搭建了城市数字孪生系统，并实现了城市数据融合，为城市的数字化管理和市民的生活便利做出了突出贡献。”<cite>滨河测绘站</cite></blockquote>
      <p class="shift-score"></p>
      <a href="#home">返回首页</a>
    </section>`;
    dialog.querySelector('.shift-score').textContent=completion||'';
    dialog.querySelector('h2').focus({preventScroll:true});
  }
  return {open,plan,progressOf};
})();
