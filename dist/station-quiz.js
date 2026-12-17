'use strict';

function mountPurposeQuiz({root,body,done,locked,answer,hasScope,saveChoice}) {
  const quiz=cityExperiment.purposeQuiz;
  const selected=quiz.read(answer);
  const answers=selected.length?{purpose:selected}:{};
  const pending=()=>hasScope() && !done && !locked && !answers.purpose;
  const review=document.createElement('button');
  review.type='button';
  review.dataset.reviewQuiz='';
  body.append(review);
  function update() {
    const grade=quiz.grade(answers.purpose,done);
    review.hidden=!hasScope() || (!pending() && !answers.purpose);
    review.textContent=pending()?'系统用途 · 继续答题'
      :(done?'本步 '+grade.score+' / 6 分':'系统用途 '+grade.theory+' / 2 分')+' · 查看解析';
  }
  const open=after=>openStationQuiz({
    root, questions:[quiz], answers, after,
    save() {
      saveChoice(answers.purpose);
      update();
    }
  });
  review.onclick=()=>open();
  update();
  return {pending,open,update};
}

// The team lead asks before a task, at take-off, or at the debrief.
function mountTaskQuiz({root,number,done,locked,knowledge,saveChoice}) {
  const q=cityAssessment.bank[number];
  if (!q) return;
  const answers={[q.id]:knowledge?.[number]};
  const pending=()=>!done && !locked && !answers[q.id];
  const book=root.querySelector('.station-journal');
  const review=document.createElement('button');
  review.type='button';
  review.className='story-replay';
  const update=()=>{
    const grade=cityAssessment.mark(number,answers[q.id]);
    review.hidden=!grade;
    if(grade)review.textContent='查看答题解析 · '+grade.theory+' / '+q.points+' 分';
  };
  const open=after=>openStationQuiz({
    root,questions:[q],answers,after,
    save(id) {
      saveChoice(answers[id]);
      update();
    }
  });
  review.onclick=()=>{book.close();open();};
  book.querySelector('[data-use=replay]').after(review);
  update();
  return {pending,open,phase:q.phase};
}

// Only a submitted answer is persisted. Explanations are read-only on review.
function openStationQuiz({root,questions,answers,after,save}) {
  if (!root.isConnected || root.querySelector('dialog[open]')) return;
  const first=questions.findIndex(q=>!answers[q.id]);
  const reviewing=first<0;
  const dialog=document.createElement('dialog');
  dialog.className='datum-quiz';
  dialog.setAttribute('aria-labelledby','datum-title');
  dialog.setAttribute('aria-describedby','datum-question');
  root.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  function showQuestion(index) {
    const q=questions[index];
    const last=index===questions.length-1;
    const selected=answers[q.id];
    const multi=q.multiple;
    const correct=multi?q.correct:[q.correct];
    const picked=multi?selected||[]:[selected];
    const max=multi?2:q.points||1;
    const score=multi?q.grade(picked,false).theory:selected===q.correct?max:0;
    const correctNames=q.options.filter(([id])=>correct.includes(id)).map(([,name])=>name);
    const feedback=score===max?'回答正确':score?'漏选了部分用途':'回答有误';
    const next=q.phase?(reviewing?'返回现场':q.phase==='launch'?'开始飞行采集':q.phase==='review'?'保存本步结果':'开始操作')
      :!last?questions[index+1].title:reviewing || multi?'返回图台':'铺开图纸';
    const label=q.phase?'组长　/　'+(q.phase==='review'?'任务复盘':'现场提问'):multi?'滨河测绘站　/　系统用途':'透光图台　/　参考框架';
    dialog.dataset.frame=q.id;
    dialog.innerHTML=`<header>
      <span>${label}</span>
      <small>${multi?'多选题':q.phase?'工程师作答 · 单选':'单选题　'+(index+1)+' / '+questions.length}</small>
      <button type="button" data-dismiss aria-label="关闭答题窗口">×</button>
    </header>
    <h2 id="datum-title" tabindex="-1">${q.title}</h2>
    <p id="datum-question">${q.prompt}</p>
    <div class="datum-options" role="group" aria-labelledby="datum-question">
      ${q.options.map(([key,label],i)=>{
        const caption=`<b>${'ABCD'[i]}</b><span>${label}</span>`;
        if(!selected) return `<label>${caption}<input type="${multi?'checkbox':'radio'}" name="${q.id}" data-answer="${key}" value="${key}"></label>`;
        const state=correct.includes(key)?'right':picked.includes(key)?'wrong':'other';
        return `<button type="button" data-answer="${key}" data-state="${state}" disabled>
          ${caption}${picked.includes(key)?'<small>你的选择</small>':''}
          ${state==='right'?'<i>✓</i>':state==='wrong'?'<i>×</i>':''}</button>`;
      }).join('')}
    </div>
    ${selected?`<section role="status" class="datum-explanation">
      <strong>${feedback} · 得 ${score} / ${max} 分</strong>
      <p>正确答案是${correctNames.join('、')}。</p><p>${q.explanation}</p>
      ${multi && !picked.some(id=>correct.includes(id))?'<p>本次建模将按以上三项正确用途继续。</p>':''}
    </section>
    <footer><button type="button" data-continue>${next} →</button></footer>`
    :`<footer><span>${multi?'至少选择一项，首次提交计分。<br>全对 2 分，漏选 1 分，错选 0 分。':'本题 '+max+' 分。提交前可改选，首次提交计分。'}</span>
      <button type="button" data-submit disabled>提交答案</button></footer>`}`;
    dialog.querySelector('[data-dismiss]').onclick=()=>dialog.close();
    const options=dialog.querySelector('.datum-options');
    if(selected) {
      dialog.querySelector('[data-continue]').onclick=()=>{
        if(!last)return showQuestion(index+1);
        dialog.close();
        after?.();
      };
    } else {
      const submit=dialog.querySelector('[data-submit]');
      options.onchange=()=>{submit.disabled=!options.querySelector('input:checked');};
      submit.onclick=()=>{
        const choices=Array.from(options.querySelectorAll('input:checked'),input=>input.value);
        if(!dialog.open || answers[q.id] || !choices.length)return;
        answers[q.id]=multi?choices:choices[0];
        save(q.id);
        showQuestion(index);
      };
    }
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
    dialog.querySelector(selected?'[data-continue]':'h2').focus({preventScroll:true});
  }
  showQuestion(reviewing?0:first);
}
