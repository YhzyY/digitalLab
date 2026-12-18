'use strict';

globalThis.stationGame = (() => {
  const {steps} = cityExperiment;
  // A location describes the tool the player approaches, never the map geometry.
  const tasks = [
    ['studio','滨河测绘站','到图台查看规划图','展开图纸','在规划图上圈定测区，覆盖核心区'],
    ['studio','测绘资料柜','到左侧资料柜取出测绘资料','翻阅资料夹','悬停查看图纸用途，点击放大'],
    ['studio','透光图台','在三张图纸中找到同一座湖','铺开图纸','统一基准，点选各图上的湖心'],
    ['studio','测绘站图台','在图台上规划外业测点','铺开布点图','布设 3 个控制点和 3 个检查点'],
    ['aerial','西岸起飞点','在遥控器上规划航线','设置航线','调整航高与重叠率，起飞采集'],
    ['aerial','西岸航测点','找到需要补拍的地物','核查航片','对比两张航片，换机位补拍'],
    ['console','摄影测量工作站','用航片还原街区点云','启动重建','拼接航片，匹配控制点并平差'],
    ['console','三维建模工作站','给点云生成表面和纹理','打开点云','生成网格、贴图并精修模型'],
    ['console','模型质检工位','用检查点检验模型精度','核验坐标','实测与模型坐标相差多少？'],
    ['console','城市档案工作站','让街区里的楼和桥有自己的档案','打开模型','点选建筑和桥梁，填写档案'],
    ['field','沿岸巡检','沿街区寻找五台感知设备','查看巡检平板','点选地点，在现场框出设备'],
    ['field','空间配准','为每台设备找到观测对象','核对设备','选设备，再点对应的空间对象'],
    ['console','数据接收台','接通五台设备的观测信号','接收观测','查看读数与路口实况'],
    ['console','数据工作站','查清数据重复和缺失的原因','核对数据','选择处理方式，逐项确认清洗结果'],
    ['console','路口监控室','从画面中提取车辆信息','查看视频','选择车辆，复核画面和识别结果'],
    ['console','城市联调台','把三类数据汇入同一街区','汇入数据','按地点和时间核对数据来源'],
    ['console','消防值守','东岸楼内传来异常信号','核实火警','核查温感和烟雾记录，模拟处置'],
    ['console','交通值守','公园东南路口车流停滞','查看路口','对照车速和监控画面，核实拥堵'],
    ['console','汛期值守','核实西岸积水范围','回放水位','读取水位过程线，核查岸面高差'],
    ['console','测绘站交班','把今天的工作记入实验报告','打开实验报告','整理测绘、融合与研判依据']
  ];
  const paths = {
    board:[5.5,12.5,19.5].map(y=>`M3 ${y}a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0ZM11 ${y}h10.5`).join(' '),
    reset:'M3 4v6h6M3.4 9.5A9 9 0 1 1 4 16',
    close:'M5 5l14 14M5 19L19 5', back:'M19 12H5m7-7-7 7 7 7',
    home:'M3 10l9-8 9 8v11h-7v-7h-4v7H3z',
    previous:'M15.5 5l-7 7 7 7', next:'M8.5 5l7 7-7 7',
    guide:'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
    info:'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0ZM12 11v6m0-10v.4',
    field:'M4 7h16v14H4zM9 4h6v5H9zM8 14l3 3 5-5',
    arrow:'M4 12h16m-7-7 7 7-7 7'
  };
  const icon = name=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
  const tool = (name, label, id=name)=>`<button type="button" class="game-icon" data-use="${id}" title="${label}" aria-label="${label}">${icon(name)}</button>`;
  let life;
  function reset(root, name, number, view, place){
    life?.abort();
    life = new AbortController();
    root.className = name;
    delete root.dataset.travel;
    delete root.dataset.talking;
    delete root.dataset.surface;
    delete root.dataset.field;
    Object.assign(root.dataset,{step:number, view, place});
    root.replaceChildren();
    return life.signal;
  }
  function lobby(root, {modules,progress,remote,countComplete,visitTask}){
    const signal=reset(root,'station lobby',0,'lobby','studio');
    const target = Math.min(steps.length,progress+1);
    root.innerHTML=`<main class="station-lobby">
      <div class="station-set" aria-hidden="true"></div>
      <header class="lobby-heading"><h1>数字孪生城市实验室</h1><p>多源数据融合与智能态势感知</p></header>
      <div class="scene-tools">${tool('info','实验简介') }${tool('board','任务白板')}${tool('reset','重置当前步骤')}</div>
      <figure class="hero-preview"><img alt="搭建完成后的街区俯视图"><figcaption class="visually-hidden">搭建完成后的样例街区</figcaption></figure>
      <nav id="modules" aria-label="实验模块">${modules.map((m,i)=>{
        const n=countComplete(m), active=target>=m.start && target<=m.end;
        return `<a href="#${m.id}" class="module-entry${active?' active':''}" aria-label="进入${m.name}">
          <span>0${i+1}</span><div><strong>${m.name.replace('环节','')}</strong>
          <small>${progress<m.start-1?'等待前序任务':n===m.end-m.start+1?'已完成 · 回顾':n?'继续实验':'开始实验'}　${n} / ${m.end-m.start+1}</small></div>${icon('arrow')}</a>`;
      }).join('')}</nav>
      <dialog class="station-journal" aria-label="实验简介"><form method="dialog">${tool('close','关闭')}</form>
        <h2>数字孪生城市虚拟仿真实验</h2>
        <p>你是滨河测绘站的值班工程师。亲手测绘窗外的街区，让观测数据进入沙盘，再用它处理火警、拥堵和积水。</p>
        ${modules.map(m=>`<h3>${m.name}</h3><p>${m.description}</p>`).join('')}
        <p>知识判断 29 分，实验操作 61 分，报告完整性 10 分。航片核查按首次确认计分。楼栋和桥梁挂接齐全得 3 分，现场每框对一台设备得 1 分。交班前可核对各步成绩。</p>
        <p>${remote?'已接入实验空间，按学生账号保存进度。':'本校实验，进度自动保存在当前浏览器。'}</p>
        ${progress?'<button type="button" class="ink-link" id="restart">从空场景重做</button>':''}
      </dialog></main>`;
    const info=root.querySelector('dialog');
    root.querySelector('[data-use=info]').onclick=()=>info.showModal();
    root.querySelector('[data-use=close]').onclick=()=>info.close();
    const board=()=>stationBoard.open({root,progress,current:0,go:visitTask});
    root.querySelector('[data-use=board]').onclick=board;
    document.addEventListener('keydown',e=>{
      if(!root.inert&&!e.repeat&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&e.key.toLowerCase()==='b')board();
    },{signal});
    // Finishing a step leaves that step available for review until the student
    // moves on. "Continue" in the lobby should still lead to the open note.
    if(progress && progress<steps.length)root.querySelector('.module-entry.active').onclick=e=>{
      if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
      e.preventDefault();
      visitTask(target);
    };
  }

  function begin(root,{number,blocked,progress,step,remote,studentName,locked,saveWarning,visitTask,completion}){
    const [place, location, hint, action, workHint] = tasks[number-1];
    const same = +root.dataset.step===number && root.classList.contains('playing');
    const view = blocked ? 'blocked' : same && root.dataset.view==='tool' ? 'tool' : 'room';
    const signal=reset(root,'station playing',number,view,place);
    let motion, collect, survey, quiz, archiveReview=false, pendingCheck=0, boardTimer;
    signal.addEventListener('abort',()=>clearTimeout(boardTimer),{once:true});
    function showBoardAfterPause(){
      pendingCheck=number;
      if(number===2){
        root.classList.add('archive-returned');
        tip.textContent='三张图纸已归档';
      }
      boardTimer=setTimeout(()=>board(),number===2?1000:2000);
    }
    function board(finished=pendingCheck){
      if (root.dataset.travel) return;
      const openDialog=root.querySelector('dialog[open]');
      if(openDialog && pendingCheck){
        // Do not cover the student's journal or map during the short pause.
        openDialog.addEventListener('close',()=>board(),{once:true,signal});
        return;
      }
      clearTimeout(boardTimer);
      if(number===2 && pendingCheck){
        root.classList.remove('archive-returned');
        tip.textContent=hint;
      }
      stationBoard.open({root,current:number,progress,go:visitTask,finished,completion});
      pendingCheck=0;
    }
    const paper=number<=4;
    root.innerHTML=`<div class="station-set" aria-hidden="true">
      ${paper?'<div class="desk-prop"></div>':''}
      ${place==='aerial'?'<div class="rc-feed"><canvas width="760" height="400"></canvas><i></i></div>':''}
    </div>
    <header class="scene-hud">
      <button class="objective" data-use="guide" aria-label="第 ${number} 步，${step.title}，查看操作说明">
        <b>${location}</b><span></span></button>
      <div class="scene-tools">
        ${studentName?'<span class="student-greeting"></span>':''}
        ${tool('back','收起工具 (Esc)','back')}${tool('home','首页')}${tool('board','任务白板 (B)')}${tool('previous','上一步')}${tool('next','下一步')}${tool('reset','重置当前步骤')}
      </div>
      <div class="sync-notice"><span class="save" role="status" data-ilab-save hidden></span>
        ${remote?'<button type="button" id="retry-save" hidden>重试保存</button>':''}</div>
    </header>
    <button type="button" class="scene-target" data-use="interact" aria-label="${action}"><i></i></button>
    <button type="button" class="game-key scene-e" data-use="interact"><kbd>E</kbd>${action}</button>
    <dialog class="station-journal" aria-label="操作记录本">
      ${tool('close','关闭')}
      <small>滨河测绘站　/　第 ${number} 步</small><h2>${step.title}</h2>
      <p>${step.description||workHint}</p>
      <p>点击金色标记或按 E 操作。按 M 查地图，按 B 看白板，按 Esc 返回。</p>
      <button type="button" class="story-replay" data-use="replay">回看任务对话</button>
      <div class="journal-actions"><a href="#home">${icon('home')}返回首页</a>
      <button type="button" class="reset-step" id="reset-step"${locked||blocked?' disabled':''}>重置当前步骤</button></div>
    </dialog>
    <dialog class="pocket-map" aria-label="随身地图">${tool('close','合上地图','fold')}
    <h2>滨河街区　<span>↑ 北</span></h2><div class="map-print"><canvas></canvas></div></dialog>`;
    const find=s=>root.querySelector(s);
    const use=name=>find(`[data-use="${name}"]`);
    const book=find('.station-journal'), map=find('.pocket-map');
    if(studentName)find('.student-greeting').textContent='你好，'+studentName;
    if(saveWarning){find('.save').hidden=false;find('.save').textContent=saveWarning;}
    const tip = find('.objective span');
    const prompt=find('.scene-e');
    function reviewArchive() {
      archiveReview=true;
      tip.textContent='三张图纸已归档，完成资料复盘';
      prompt.lastChild.textContent='资料复盘';
      use('interact').setAttribute('aria-label','资料复盘');
      collect();
    }
    const toolHint=()=>number===9 && find('.quality-report')?'查看三处检查点的误差和质检结论':number===5 && find('.flight-preview')?'核对测区航片，关闭平板继续':workHint;
    async function move(enter,finish=false){
      if(blocked || root.dataset.travel || (root.dataset.view==='tool')===enter) return;
      const desk=find('.workspace');
      desk.inert=true;
      const prior=motion?.before?.();
      if (enter) root.dataset.view='tool';
      else if(number===18)desk.querySelector('.traffic-footage video')?.pause();
      if (motion) {
        root.dataset.travel=enter?'enter':'leave';
        const controls=root.querySelectorAll('.scene-hud button:not([data-use=home])');
        controls.forEach(button=>button.inert=true);
        try { await motion.play(enter,prior); }
        finally {
          if (!signal.aborted) {
            delete root.dataset.travel;
            controls.forEach(button=>button.inert=false);
          }
        }
        if(signal.aborted)return;
      }
      if(!enter){
        root.dataset.view='room';
        tip.textContent=hint;
        prompt.focus({preventScroll:true});
        // The folder has reached the cabinet. Re-reading it never re-scores the step.
        if(finish){
          if(progress>=number)showBoardAfterPause();
          else reviewArchive();
        }
        return;
      }
      desk.inert=false;
      tip.textContent=toolHint();
      if (!blocked && number>=17 && number<=19 && progress<number) {
        const inspect=find('.obs-work > .fire-action');
        if(inspect && !inspect.disabled)inspect.click();
      }
      desk.tabIndex=-1;
      desk.focus({preventScroll:true});
    }
    const putAway=()=>root.dataset.field ? survey.returnToDesk() : move(false);
    const engage=()=>quiz?.pending()?quiz.open(()=>move(true)):move(true);
    const act=()=>{
      if (archiveReview) return collect();
      if (!pendingCheck || number!==2) engage();
    };
    function shortcut(e,surveyBounds){
      if(root.inert||e.defaultPrevented||e.repeat||e.altKey||e.metaKey||e.ctrlKey||root.dataset.travel||document.querySelector('dialog[open]'))return;
      const key=e.key.toLowerCase(), mode=root.dataset.view;
      if(root.hasAttribute('data-talking')){
        if(key==='b'){e.preventDefault();board();}
        return;
      }
      if (e.target.closest('input,textarea,select,[contenteditable]') && key!=='escape')return;
      if(key==='escape') mode==='tool'?putAway():book.showModal();
      else if(key==='m'){
        drawPocketMap(map,progress,number===1 && !progress ? null : surveyBounds);
        map.showModal();
      }
      else if(key==='b')board();
      else if(key==='e' && mode==='room')act();
      else if(key==='e' && mode==='tool' && number===2)move(false,true);
      else if(key==='e' && mode==='tool' && survey)survey.act();
      else if(key==='e' && mode==='tool'){
        find('#apply:not(:disabled)')?.click();
      } else return;
      e.preventDefault();
    }
    function mount({finished,city,surveyBounds,surveyPoints,showModel,resumeReview,collectMaterials,fieldSurvey,stepQuiz,story,leaveTablet}){
      survey=fieldSurvey;
      quiz=stepQuiz;
      const desk = find('.workspace');
      desk.inert=view==='room';
      if(paper && !blocked) {
        const sheet=find('.desk-prop');
        layPaper(sheet,number,surveyBounds);
        if(number===2)fitSurface(sheet,[[552,484],[1192,512],[1289,811],[190,718]],signal);
      }
      if(number===2 && !blocked) {
        collect=collectMaterials;
        motion=mountSourceMaterials(root,()=>move(false,true),signal);
      } else if(!blocked && place==='studio'){
        motion=stationMotion.table(root,desk,paper?null:city,signal);
      }
      // Only the framed workspace is a tablet. Desk paper, scale models and the
      // archive have their own camera and exit controls.
      if(!blocked && !root.dataset.surface) {
        desk.insertAdjacentHTML('beforeend',tool('close',number===20?'关闭实验报告':'关闭平板，完成本步后进入下一步','close-tablet'));
        use('close-tablet').onclick=()=>leaveTablet(putAway);
      }
      if(place==='aerial' && !blocked) {
        remoteDisplay(find('.rc-feed canvas'),surveyBounds,number);
        fitSurface(find('.rc-feed'),[[579,549],[1091,549],[1145,822],[536,822]],signal);
      }
      if(blocked){
        tip.textContent='请先完成前面的任务';
        find('.instrument a').onclick=e=>{e.preventDefault();visitTask(progress+1);};
      } else tip.textContent=view==='tool'?toolHint():hint;
      use('board').onclick=()=>board();
      use('home').onclick=()=>{window.location.hash='home';};
      for (const [name,target] of [['previous',number-1],['next',number+1]]) {
        const button=use(name);
        button.disabled=target<1 || target>steps.length || target>progress+1;
        if (name==='next' && button.disabled && number<steps.length)button.title='完成前序实验后可进入下一步';
        if(!button.disabled)button.onclick=()=>visitTask(target);
      }
      use('guide').onclick=()=>book.showModal();
      use('back').onclick=putAway;
      use('close').onclick=()=>book.close();
      use('fold').onclick=()=>map.close();
      use('interact').onclick=act;
      prompt.onclick=act;
      document.addEventListener('keydown',event=>shortcut(event,surveyBounds),{signal});
      const promptQuiz=()=>{
        if (resumeReview && number===2) reviewArchive();
        else if (resumeReview) resumeReview();
        else if (quiz?.pending()) engage();
        else if (number===20 && !blocked && !finished) move(true);
      };
      function brief(options,after) {
        if (root.hasAttribute('data-talking')) return;
        const visit=new AbortController();
        signal.addEventListener('abort',()=>visit.abort(),{once:true,signal:visit.signal});
        const table=stationStory.show(root,number,{...options,quiz:quiz?.phase==='dialogue'?quiz:null},()=>{
          visit.abort();
          after();
        });
        if (!table) return; // This conversation was already finished before reload.
        const previous=Math.min(progress,number-1);
        table.dataset.previous=previous;
        if (previous>=7) {
          const model=document.createElement('div');
          model.className='talk-model';
          table.append(model);
          if (showModel(model,previous,visit.signal)) return;
          model.remove();
        }
        layBriefing(table,previous,surveyBounds,surveyPoints,stepQuiz?.sheet,visit.signal);
      }
      const replay=use('replay');
      replay.hidden=blocked;
      replay.onclick=()=>{
        book.close();
        brief({...story,key:null,intro:number===1},()=>number===20 ? move(true) : use('guide').focus({preventScroll:true}));
      };
      if(number===steps.length && finished===number){
        brief({closing:true},()=>board(finished));
      } else if(!blocked && !same && !finished) {
        brief(story,promptQuiz);
      } else promptQuiz();
      if(city?.root.isConnected)city.requestFrame();
      if(number===5 && progress>=5){
        // The newly captured orthophoto should stay visible until the student leaves.
        pendingCheck=finished===5?5:0;
      } else if(finished && finished===number && progress>=finished && !root.hasAttribute('data-talking')){
        if (number===8) showBoardAfterPause();
        else board(finished);
      }
    }
    function fieldGoal(label,task) {
      find('.objective b').textContent=label || location;
      tip.textContent=task || workHint;
    }
    return {mount,board,fieldGoal};
  }

  // Keep only the current station and its next visit warm. Decode photos
  // through the browser cache without starting any exercise or its timers.
  const warmImages=new Map();
  function prepare(number,logged=[]) {
    const places=new Set(['studio','board','mark']);
    const extras={1:'worktop',2:'cabinet',3:'worktop',4:'rtk'};
    for(const n of [number,number+1]) {
      if(!tasks[n-1])continue;
      places.add(tasks[n-1][0]);
      if(extras[n]) places.add(extras[n]);
    }
    if (number===4) places.add('worktop');
    const background=name=>'assets/station/'+name+'.webp';
    const images=new Set(Array.from(places,background));
    if (number===5||number===6) images.add('assets/survey-1.jpg');
    if (number===10||number===11) {
      const upcoming=cityInspection.stations.filter(site=>!logged.includes('logged-'+site.id));
      for (const site of upcoming.slice(0,2)) images.add('assets/inspection/'+site.id+'.jpg');
    }
    if (number===17||number===18) {
      for (const car of cityScenarios.collisionVehicles) images.add('assets/monitoring/'+car.photo);
    }
    for (const src of warmImages.keys()) if(!images.has(src)) warmImages.delete(src);
    const needed=[];
    for(const src of images) {
      const critical=src===background('studio')||src===background(tasks[number-1]?.[0]);
      if(!warmImages.has(src)) {
        const img=new Image();
        img.decoding='async';
        img.fetchPriority=critical?'high':'low';
        img.src=src;
        const ready=img.decode().catch(()=>{if(warmImages.get(src)?.img===img) warmImages.delete(src);});
        warmImages.set(src,{img,ready});
      }
      if(critical) needed.push(warmImages.get(src).ready);
    }
    return Promise.all(needed);
  }
  let planSheet;
  // Project the live print or instrument onto four measured corners of the set.
  // Work mode uses flat, full-size controls so picking remains in map coordinates.
  function fitSurface(el,corners,signal){
    const plate=el.parentElement;
    function fit(){
      const [[x,y],[u,v],[a,b],[r,s]]=corners.map(([cx,cy])=>
        [cx*plate.clientWidth/1672,cy*plate.clientHeight/941]);
      const k=x-u+a-r,l=y-v+b-s;
      const det=(u-a)*(s-b)-(r-a)*(v-b);
      if(!det)return;
      const g=(k*(s-b)-l*(r-a))/det,h=((u-a)*l-(v-b)*k)/det;
      const w=el.offsetWidth,d=el.offsetHeight;
      el.style.transform='matrix3d('+[
        (u-x+u*g)/w,(v-y+v*g)/w,0,g/w,
        (r-x+r*h)/d,(s-y+s*h)/d,0,h/d,0,0,1,0,x,y,0,1
      ].join(',')+')';
    }
    const resize=new ResizeObserver(fit);
    resize.observe(plate);
    signal.addEventListener('abort',()=>resize.disconnect(),{once:true});
    fit();
  }
  function basePlan(){
    if(!planSheet){
      planSheet=document.createElement('canvas');
      drawSurveyPlan(planSheet);
    }
    return planSheet;
  }
  function drawPocketMap(map,progress,bounds){
    const canvas=map.querySelector('canvas');
    paintPlan(canvas,bounds);
    const {extent}=citySurveyMap;
    const sheet=map.querySelector('.map-print');
    sheet.querySelectorAll('.pocket-pin').forEach(p=>p.remove());
    if(progress<10) return;
    for(const site of cityInspection.stations){
      const [x,,z]=site.anchor;
      const pin=document.createElement('span');
      pin.className='pocket-pin';
      pin.style.left=(x-extent.minX)/(extent.maxX-extent.minX)*100+'%';
      pin.style.top=(z-extent.minZ)/(extent.maxZ-extent.minZ)*100+'%';
      pin.textContent=site.place;sheet.append(pin);
    }
  }
  function paintPlan(canvas,bounds){
    const {extent,required}=citySurveyMap;
    const plan=basePlan();
    canvas.width=plan.width;canvas.height=plan.height;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(plan,0,0);
    const size=canvas.width/(extent.maxX-extent.minX);
    ctx.scale(size,size);
    ctx.translate(-extent.minX,-extent.minZ);
    function outline(b,color){ctx.strokeStyle=color;ctx.lineWidth=1.45;ctx.strokeRect(b.minX,b.minZ,b.maxX-b.minX,b.maxZ-b.minZ);}
    outline(required,'#dc604f');
    if(bounds)outline(bounds,'#187369');
  }
  function layPaper(prop,n,bounds){
    prop.innerHTML=`<canvas></canvas><div class="paper-roll"></div><div class="draft-pencil"></div><div class="draft-rule"></div>`;
    paintPlan(prop.firstChild,n===1?null:bounds);
  }
  // All desk prints use the same survey coordinates as the operating tools.
  function layBriefing(table,previous,bounds,points,sheet,signal){
    const paper=document.createElement('div');
    paper.className='desk-prop';
    table.append(paper);
    fitSurface(paper,[[604,465],[1164,484],[1206,659],[319,602]],signal);
    if (previous===2 && sheet) {
      paper.classList.add('talk-plans');
      for(const [id] of cityExperiment.materials) {
        const page=document.createElement('canvas');
        page.width=720;
        page.height=464;
        page.getContext('2d').drawImage(sheet(id),0,0,page.width,page.height);
        paper.append(page);
      }
      return;
    }
    layPaper(paper,previous+1,bounds);
    const canvas=paper.querySelector('canvas');
    const ctx=canvas.getContext('2d');
    const {lake,orthophoto,imageCrop}=citySurveyMap;
    if(previous===3){
      ctx.strokeStyle='#00795f';
      ctx.lineWidth=2;
      ctx.beginPath();
      ctx.arc(lake.x,lake.z,18,0,Math.PI*2);
      ctx.moveTo(lake.x-24,lake.z);ctx.lineTo(lake.x+24,lake.z);
      ctx.moveTo(lake.x,lake.z-24);ctx.lineTo(lake.x,lake.z+24);
      ctx.stroke();
    } else if(previous===4){
      for(const {x,z,kind} of points) {
        ctx.beginPath();
        ctx.arc(x,z,5,0,Math.PI*2);
        ctx.fillStyle=kind==='control'?'#da3025':'#126bd0';
        ctx.lineWidth=1.5;
        ctx.strokeStyle='#fff';
        ctx.fill();ctx.stroke();
      }
    } else if(previous>=5){
      const photo=new Image();
      photo.onload=()=>{
        if(signal.aborted)return;
        const {x,y,width,height}=imageCrop(bounds,photo.naturalWidth,photo.naturalHeight);
        const scale=Math.min(canvas.width/width,canvas.height/height);
        ctx.setTransform(scale,0,0,scale,(canvas.width-width*scale)/2,(canvas.height-height*scale)/2);
        ctx.fillStyle='#fff';
        ctx.fillRect(-canvas.width,-canvas.height,3*canvas.width,3*canvas.height);
        ctx.drawImage(photo,x,y,width,height,0,0,width,height);
        if(previous===6) for(const id of cityExperiment.coverageCasesForBounds(bounds)){
          const [u,v]=cityExperiment.coverageSites[id];
          ctx.beginPath();
          ctx.arc(u*photo.naturalWidth-x,v*photo.naturalHeight-y,24/scale,0,Math.PI*2);
          ctx.strokeStyle='#ffdb56';
          ctx.lineWidth=9/scale;
          ctx.stroke();
        }
        paper.classList.add('talk-photo');
      };
      photo.src=orthophoto;
    }
  }
  function remoteDisplay(canvas,bounds,n){
    const img=new Image();
    img.onload=()=>{
      if(!canvas.isConnected)return;
      const ctx=canvas.getContext('2d');
      const crop=citySurveyMap.imageCrop(bounds,img.width,img.height);
      const [x,y]=cityExperiment.coverageSites.glare;
      const width=Math.min(crop.width,n===5?crop.width:img.width*.27);
      const height=Math.min(crop.height,width*canvas.height/canvas.width);
      const offset=(p,v,low,len)=>Math.min(low+len-v,Math.max(low,p-v/2));
      const cx=n===5?crop.x+crop.width/2:x*img.width,cy=n===5?crop.y+crop.height/2:y*img.height;
      ctx.drawImage(img,offset(cx,width,crop.x,crop.width),offset(cy,height,crop.y,crop.height),width,height,0,0,canvas.width,canvas.height);
    };
    img.src=citySurveyMap.orthophoto;
  }

  return {begin,lobby,basePlan,prepare};
})();
/* Fixed conversations at the measuring station. Only the current task and
   previously recorded work select lines. Dialogue never awards credit. */
globalThis.stationStory = (() => {
  const arrival = [
    '欢迎来到滨河区大数据中心！从今天起你就是咱们站数字孪生城市项目的一名工程师了。我是你的组长，有任何问题都可以问我。',
    '组长好！请问我们具体的工作任务是什么？',
    '上周暴雨，市政接到一通来电，说河道涨水，有人被困在了西岸，请求支援。等人员赶到时，水已经涨了很高了，有不少人被困在了那里，部分车辆也被淹了。',
    '消息的滞后性导致市民安全遇到了威胁，也导致了经济损失',
    '是的，所以市政联系了我们，想让我们做个数字孪生系统，从而能够实时监测城市的情况。这样既能避免信息延迟带来的危害，也能更好服务市民的生活。',
    '数字孪生……就是在电脑里把这片街区建一遍吗？那组长您说怎么做，我已经准备好了！'
  ];
  const scenes = [
    null,
    [
      '先想想，上回西岸涨水，值班室最想知道什么？水涨到哪儿了，哪条路还能走。咱们得先弄清系统能帮上哪些忙。',
      '组长，那是不是把整片街区都建出来，能帮上的忙就越多？',
      '得看手里有什么数据。比如，水位计能告诉我们河水涨了多少，想知道路口通不通，还得看那里的监控。',
      '那我怎么决定图上要圈多大一片？',
      '先判断这套系统能做哪些工作，再摊开图纸确定监测区域就好，城中心画红框的是事故高发区，也是必须覆盖的核心监测区，其他的观测对象根据你的需求框选即可。'
    ],
    [
      '边界定了。先别急着拎箱子出门，左边柜子里有盒“滨海街区测绘资料”。翻开看看，能省不少脚程。',
      '好的，我们有哪些资料需要查阅呢？',
      '找楼栋位置、看占地多大，用 CAD 总平面图。看城市道路规划，确认路口走向，用交通网络图。想知道城市高低起伏，雨水容易往哪儿汇，就看数字高程模型上的地势。'
    ],
    [
      '你看，把刚才三张图摞到一块儿，三张图中公园里湖的位置无法重合，湖的位置有明显偏差。',
      '不止湖！楼栋、街道的位置和大小都对不上。这是怎么回事？',
      '这是因为每张图量位置的起点和方向、量高度的零点都有可能不同。大家没有统一的坐标，画出来的图自然就有差异。',
      '那我们要怎么把不同图纸中的观测对象统一起来呢？',
      '先确定统一的平面坐标框架和高程基准，然后把所有图纸都转换到统一的坐标基准上来就好。我们以湖心为例，确认每张图纸中景观湖的位置，完成坐标统一和位置核对。'
    ],
    [
      '图纸对齐了。接下来咱们在图上布设控制点和检查点。找几处开阔、能立杆的地方，把两类点分散布在测区里。',
      '控制点和检查点的区别是什么？',
      '控制点和检查点都要在现场测出坐标，也都得在航片上认得出来。建模时，控制点的实测坐标参与平差，帮我们确定模型在实地的位置、朝向和比例。',
      '那检查点也量过了，为什么不一起用呢？',
      '咱们得留几个点独立检验精度。检查点不参与平差。模型建好后，在模型里量一次同一个点，跟现场的坐标一比，就知道平面位置偏了多远、高程差了多少。',
      '那定好点位之后，到了现场怎么测量数据呢？',
      '布好点就跟外业组出发。用 GNSS RTK 流动站接入基准站差分，输入杆高、对中、整平。等固定解稳定，你试试量第一个点，核对地面坐标。另五点交给同事，回站汇总记录。'
    ],
    [
      '外业组的记录齐了，咱们去西岸起飞点。看那座桥，站在这儿能看见桥洞，走到桥上还能看见吗？',
      '脚底下就看不见了。那无人机飞得够高，一张能拍全吗？',
      '要算出立体形状，同一处得从不同位置拍到。规划好航线，调好航高、航向和旁向重叠率。确认航带盖住测区再起飞，回来咱们一起看航片。'
    ],
    [
      '航拍图像收集完了，我们来确认下图像里是否包含了所有细节。看窗前那棵树，从我们观测站往外看，看不清树后面的步道。同理，从天上往下拍，树冠也会挡住岸脚。',
      '这个我懂！航拍的视角如果太单一，就会导致部分细节被其他对象遮挡，对吗？',
      '没错，你看现在的航拍照片里，这个区域只能看到俯视的树叶，树下的岸脚被完全遮挡了。你仔细检查下所有照片，看看照片里那些地方被挡住了、拍糊了，或出现了水面反光等问题。查清原因，安排补拍。'
    ],
    [
      '补拍的航片也到了，咱们回工作站拼接照片，看看每个观测对象在不同航拍照片里是怎么对应上的。',
      '照片拼接要怎么做呢？',
      '先从不同角度拍摄的照片中恢复每张图像的相机位置，再利用图像间的匹配特征计算空间深度，最终融合成三维点云',
      '生成点云了就好了吗？',
      '缺少地面坐标的点云会浮在空中。所以还需要把之前实地测量的控制点坐标跟点云里的位置一一对应上，用实测坐标校正点云的位置和姿态。'
    ],
    [
      '做得很棒！点云成功贴地了。',
      '可是现在的模型中，这些点之间还有很多空隙，怎么才能补起来？',
      '先生成三角网，把相邻的点连成面。再做纹理映射，把照片上的颜色贴回对应的面。转到楼角和岸线看看，修完模型再核对一遍细节。'
    ],
    [
      '现在模型基本成型了，需要再复核一下模型的精度。',
      '怎么复核呢？',
      '还记得我们之前布设的检查点吗，比较它们模型坐标和实测坐标。平面看偏了多远，高程看差了多高，对照限差，如实记下，生成质检报告。'
    ],
    [
      '质检报告出来了，桥的位置量得准了。值班室又问，临江桥上回修的是哪一侧护栏？你试着在模型上找找。',
      '桥我认得，可点一下连旁边的路也选上了。巡检记录该挂在哪儿呢？',
      {ask:'先做单体化，把连成一片的模型分成能单独选中的楼、桥等对象。'},
      '要是连模型都换了，旧档案怎么才能跟得上？',
      '给每个对象一个唯一、长期保留的编号。桥改名，只改档案里的名称。新模型沿用原编号，一查就能把当年的护栏维修单和今天的巡检单找齐。',
      '原来编号能把这座桥的来龙去脉串起来。那这张“数字身份证”还要写些什么？',
      '在工作站做一次单体化，再各选一栋楼和一座桥。核对固定编号，填好类别和名称，给楼登记用途、层数，给桥登记限速。两份档案都挂好，咱们就去现场找设备。'
    ],
    [
      '档案建好了。上回西岸涨水，值班员想看现场，翻了半天才找到朝着桥头的摄像头。今天咱们先把设备的位置摸清楚。',
      '街边那两台摄像头长得一样，回到站里怎么分得清？',
      '跟桥一样，每台设备也有自己的编号。还要记下装在哪儿、测什么。比如楼里那只探测器，光记楼名还不够，得让同事能找到具体楼层和房间。',
      '那巡检的时候，我从哪儿找起？',
      '带上巡检平板，先去东岸和公园南侧的居民楼找探测器，再看公园西北、东南两个路口的摄像头，最后去西岸找水位计。对照现场照片框出设备，逐台核对、登记。'
    ],
    [
      '看巡检照片，公园东南路口这台摄像头，杆子立在人行道上，镜头却冲着车道。',
      '那地图上标好杆子的位置，系统还不知道它拍的是哪段路吗？',
      '对，安装位置只能帮人找到设备。咱们还得把设备编号和它实际监测的对象关联起来。要是把这路视频接到了西北路口，值班员就会看错地方。',
      '一边是楼，一边是路口，我拿什么来判断该连哪一个？',
      '先选设备，对照巡检位置和镜头朝向，再点对应的楼栋、路口或河岸。五组都连好，咱们就能从地图上的对象追到它的观测来源。'
    ],
    [
      '设备都找到了自己的位置。咱们接通数据，看看西岸的水尺。咦，连续几次读数都一样。',
      '是不是设备卡住了？怎么知道这条消息是刚测的，还是昨天留下来的？',
      '看采样时间。读数没变，采样时间还在更新，就说明有新观测。再看单位，水尺记的是厘米。值班员要知道这个数从哪儿来、是什么时候的。',
      '摄像头传回的是画面，怎么确认接对了？',
      '把五台设备的信号都接进来，逐台核对位置、时间和读数。再打开路口画面，找找公园和桥的方位，跟刚才巡检的位置对一对。'
    ],
    [
      '先别急着把数据送上值班屏。你看，温度表里冒出一个 999 ℃，路口那一帧画面又来了两次。',
      '这温度也太离谱了！能把它改成零，再删掉一帧吗？',
      '这台设备用 999 表示缺测，零度却是个真读数。按咱们的规则，用同一设备上一次有效温度补缺，注明是估算。视频要核对来源、时间和帧号，确认重复才去掉。',
      '补过的数看着挺正常，接班的同事怎么知道哪条动过？',
      '先做去重和补缺，在异常数据表里对照原值与处理结果，再把采样时间对齐到秒。原始时间也留好。哪怕为了赶进度，也得让下一班能查清数据是怎么来的。'
    ],
    [
      '数据整理好了。现在看公园东南路口，值班员想知道桥头的车开得有多快。光靠看视频，你有把握吗？',
      '我只能看出前面那辆车慢了。系统怎么从一幅幅画面里算出车速？',
      '先在画面里找出车辆，再跟住同一辆车。把它在画面里的移动换算成路面上的实际距离，除以经过的时间，就能估算这段路上的平均速度。',
      '那路过的车，车牌也都要写进交班报告吗？',
      '判断拥堵用车速和时段就够了，别把无关的个人信息带进报告。打开东南路口的视频，看看识别框怎样跟着车走，挑一辆核对画面和提取出的记录。这里用的是模拟车牌。'
    ],
    [
      '现在咱们手里有街区模型、设备读数，还有视频里提取的车速。值班员在地图上点一下东南路口，怎么让他看到当时那里的情况？',
      '把同一秒的记录放在一起行吗？西北路口也刚好有车经过呢。',
      '你发现关键了。先按设备和对象的关联找对地点，再按采样时间配对。这样，东南路口的画面才能和这个路口当时的车速对上。',
      '要是有人觉得车速不对，我能找到它是从哪段画面算出来的吗？',
      '能。先把三组数据汇入联调台，按地点和时间融合。再选公园东南路口和一个采样时刻，看看右边的来源日记。顺着里面的帧号，就能查到当时的画面。'
    ],
    [
      '今天你跟我值第一班岗。演练刚开始，东岸居民楼的探测器就发来了异常信号。还记得巡检时为什么要记到房间吗？',
      '记得，去现场的同事得找得到那一间。可屏幕上温度和烟雾都在变，怎么看？',
      '先定位报警设备，调出最近五分钟的观测。看同一台探测器的温度和烟雾记录，沿着时间往回找，看看是哪一次观测触发了这次演练的联合报警。',
      '把地点和触发时间发出去，这件事就算办完了吗？',
      '还得跟到有回音。按演练流程通知消防，跟踪处置状态，再核对触发记录和回执。下一班接手时，得分得清哪条警情刚发出，哪条已经处理完。'
    ],
    [
      '消防处置回执到了。值班室又接到一位家长的电话，她要去公园接孩子，说东南路口的车排到了桥头，问那边还能不能走。',
      '红灯一亮也会排队。只看这一张图，怎么分得出是等灯还是堵车？',
      '先看路口有多少辆车停着，再回放近五分钟的监控，看看车队有没有往前走。把画面和最近三个完整时段的平均车速对照起来，按演练规则判断是否拥堵。',
      '要是在录像里看到了事故，车牌这些细节也得告诉家长吗？',
      '车牌不用告诉她。如果发现事故，把地点和核实过的情况发给模拟交警，跟进处置。家长关心的是路通不通，咱们得确认车流有没有恢复。她还要沿西岸步行回家，那段路得另查。'
    ],
    [
      '桥头的车动起来了，窗外的雨还没停。还记得上周西岸那通求助电话吗？这回，咱们手里有岸边水位计的连续读数了。',
      '组长，水尺读到一百多厘米，是说步道上的积水有一米多深吗？',
      '咱们在图台上对过高程基准，还记得起点要一致吗？这把水尺的零点在岸面下。把水位和岸面放到同一把尺上，水漫上相通的步道后，高出岸面的那一截才是当地水深。',
      '沿河这么长，只有西岸一个测点，能说整条路都淹了吗？',
      '一个点只能说明这一处。回放五次读数，对着沙盘看水从哪儿漫上来。按演练流程通知道路部门，核实警戒线的位置和市民提醒的范围，咱们再给那位家长回话。'
    ],
    [
      '那位家长又打来了。“我已经接到孩子了，现在能沿西岸走回家吗？”来，咱俩一起回这个电话。',
      '东南路口的车能走了，可西岸步道还拉着警戒线。我该怎么把这两件事说清楚？',
      '就照刚核实的情况说。“公园东南路口的拥堵已经缓解。西岸步道还有积水，请按现场指引绕行。”告诉她核实的时间和具体地点，没查到的路段别轻易下结论。',
      '上周大家赶到西岸时，水已经涨高了。要是下一班再接到电话，怎么让他们少花时间翻资料？',
      '把今天的工作写进报告。先讲清模型怎样对应现场，再按顺序写下测量、接入和处置过程，附上关键读数和画面。最后想一想，哪条信息帮到了这家人，哪一步还有改进的余地。'
    ]
  ];
  const handover = [
    '接班的同事照着你的报告，找到了那段步道，也调出了当时的水位曲线。你上班第一天接手的这片街区，今天真的帮上忙了。',
    '组长，明早要是那位家长再问能不能走，我还能照着今天的记录回她吗？',
    '先看最新观测，再跟现场核实。人家牵着孩子等一句准话，咱们每次都得查清楚。工牌收好，明天咱俩还搭档。'
  ];
  function lines(number,{intro=false,closing=false,scope,reposition=false,answer}={}) {
    let dialogue=closing ? handover.slice() : scenes[number].slice();
    if(number===2 && scope) {
      const name={block:'完整街区',river:'滨水测区',manual:'你手动圈出的测区'}[scope];
      if(name)dialogue[0]=dialogue[0].replace('边界定了。',name+'的边界定了。');
    }
    if(number===4 && reposition) {
      dialogue=[
        '刚才平差没通过。先看图，三枚红针几乎排成了一条线。航片和蓝针的实测记录我都给你留着了。',
        '三枚都在图上，怎么还定不准位置？这回要怎么摆？',
        '排成一条线，离这条线远的地方就缺少约束。把三枚红针分散到测区四周，围出一个大三角形。接收外业组的新记录，再回工作站匹配控制点。'
      ];
    }
    if(number===10 && !closing) {
      const q=cityAssessment.bank[number];
      const response=q.options.find(([key])=>answer===key);
      if (response) {
        dialogue[3]='我想用“'+response[1]+'”，这样行吗？';
        dialogue[4]=(answer===q.correct?'对！':'桥名、贴图和网格序号都可能换。')+dialogue[4];
      }
    }
    const welcome=intro && number===1 && !closing ? arrival : [];
    return [...welcome,...dialogue].map((text,i)=>({
      speaker:i%2?'工程师':'组长',
      ...(text.ask ? {question:true,text:text.ask+cityAssessment.bank[number].prompt} : {text}),
      heading:i<welcome.length?'入组报到':closing?'项目交班':cityExperiment.steps[number-1].title
    }));
  }
  // Keep reading progress in this browser tab, separate from the assessed
  // experiment. A render during an operation must not replay the briefing.
  const bookmark=key=>key+':station-dialogue';
  function clear(key) {
    try {sessionStorage.removeItem(bookmark(key));} catch { /* Storage is optional. */ }
  }
  function show(root,number,options,after) {
    const quiz=options.quiz;
    const read=()=>lines(number,{...options,answer:quiz?.answer()});
    let script=read();
    // The answer takes the engineer's turn between the question and the explanation.
    const question=quiz?script.findIndex(line=>line.question):-1;
    const awaitingReply=()=>question>=0 && quiz.pending();
    let promptTimer;
    const key=options.key && bookmark(options.key);
    const scene=(quiz?'v3-':'v2-')+number+(options.reposition?'-control':options.intro?'-intro':'');
    let index=0;
    if(key) {
      try {
        const cursor=JSON.parse(sessionStorage.getItem(key));
        if(cursor?.scene===scene && Number.isInteger(cursor.index))index=cursor.index;
      } catch { /* A fresh reading is safe. */ }
      if(awaitingReply() && (index>question || index<0))index=question;
      if(index<0 && options.resume) { after(); return; }
      if(index<0 || index>=script.length)index=0;
    }
    const remember=position=>{
      if(key)try {sessionStorage.setItem(key,JSON.stringify({scene,index:position}));} catch { /* Read without a bookmark. */ }
    };
    const stage=document.createElement('section');
    stage.className='station-talk';
    stage.setAttribute('aria-label','测绘站对话');
    stage.innerHTML=`<div class="talk-desk" inert aria-hidden="true"></div>
      <button type="button" class="talk-plane" data-advance aria-label="继续对话" aria-describedby="talk-narrator talk-text"></button>
      <div class="talk-panel">
        <div class="talk-heading">
          <strong id="talk-narrator"></strong><span data-topic></span><small data-page></small>
        </div>
        <p id="talk-text" aria-live="polite" aria-atomic="true"></p>
        <div class="talk-controls">
          <button type="button" data-rewind>‹　上一句</button>
          <button type="button" data-skip>跳过对话</button>
          <span data-cue></span>
        </div>
      </div>`;
    const find=s=>stage.querySelector(s);
    const advance=find('[data-advance]'), back=find('[data-rewind]'), body=find('#talk-text');
    const surface=root.querySelector('[data-field] .rtk-scene')||root.querySelector('.workspace');
    const wasInert=surface.inert;
    surface.inert=true;
    root.dataset.talking='';
    root.append(stage);
    function respond(){
      clearTimeout(promptTimer);
      if (!stage.isConnected || index!==question || !awaitingReply()) return;
      quiz.open(()=>{
        if(!stage.isConnected)return;
        script=read();
        index=question+2;
        paint();
        advance.focus({preventScroll:true});
      });
    }
    function paint(){
      clearTimeout(promptTimer);
      const {speaker,text,heading}=script[index];
      const last=index===script.length-1;
      stage.dataset.speaker=speaker==='组长'?'lead':'engineer';
      find('#talk-narrator').textContent=speaker==='组长'?'组长':'工程师 · 你';
      find('[data-topic]').textContent=heading;
      find('[data-page]').textContent=(index+1)+' / '+script.length;
      body.textContent=text;
      back.disabled=index===0;
      const asking=index===question && awaitingReply();
      if(asking)promptTimer=setTimeout(respond,3200);
      find('[data-cue]').textContent=asking?'回应组长':last?(options.closing?'完成交班':key?'开始任务':'返回现场'):'点击继续';
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
        body.animate([{opacity:.35,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:150});
      remember(index);
    }
    function finish(){
      if(!stage.isConnected)return;
      if(awaitingReply()){
        index=question;
        paint();
        return respond();
      }
      clearTimeout(promptTimer);
      remember(-1);
      delete root.dataset.talking;
      stage.remove();
      surface.inert=wasInert;
      if(root.dataset.view==='room')root.querySelector('.scene-e').focus({preventScroll:true});
      after();
    }
    function next(){
      if(index===question && awaitingReply())return respond();
      if(index===script.length-1)return finish();
      index++; paint();
    }
    function previous(){
      if(index>0){index--;paint();advance.focus({preventScroll:true});}
    }
    advance.onclick=next;
    back.onclick=previous;
    find('[data-skip]').onclick=finish;
    stage.onkeydown=e=>{
      if(e.metaKey||e.ctrlKey||e.altKey)return;
      const key=e.key.toLowerCase();
      if(!['escape','e','arrowleft','arrowright',' ','enter'].includes(key))return;
      if((key===' '||key==='enter') && e.target!==advance)return;
      e.preventDefault();
      e.stopPropagation();
      if(e.repeat)return;
      if(key==='escape')finish();
      else if(key==='arrowleft')previous();
      else next();
    };
    paint();
    advance.focus({preventScroll:true});
    return find('.talk-desk');
  }
  return {lines,show,clear};
})();
