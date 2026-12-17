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
      notes: steps.map(({number:n,title})=>({
        n, title, done:n<=progress, available:n<=target, next:n===target, colour:noteColours[owner(n)]
      }))
    };
  }

  function open({root, progress, current, go, finished, completion}) {
    if (root.querySelector('dialog[open]')) return;
    const {target, follow, last, marked, notes} = plan(progress, current, finished);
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
  }
  return {open,plan,progressOf};
})();
