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
    ['console','数据工作站','查清数据重复和缺失的原因','核对数据','清洗采样记录并统一时间'],
    ['console','路口监控室','从画面中提取车辆信息','查看视频','选择车辆，复核画面和识别结果'],
    ['console','城市联调台','把三类数据汇入同一街区','汇入数据','按地点和时间核对数据来源'],
    ['console','消防值守','东岸楼内传来异常信号','核实火警','核查温感和烟雾记录，模拟处置'],
    ['console','交通值守','公园东南路口车流停滞','查看路口','回看事故和三个时段的车速'],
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
        <p>20 道知识题共 30 分，实验操作 60 分，报告完整性 10 分。每题点“提交答案”后计分，可查看解析。报告交班前可核对各步成绩。</p>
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
    let motion, collect, survey, quiz, pendingCheck=0, boardTimer;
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
    const toolHint=()=>number===5 && find('.flight-preview')?'核对测区航片，关闭平板继续':workHint;
    async function move(enter,finish=false){
      if(blocked || root.dataset.travel || (root.dataset.view==='tool')===enter) return;
      const desk=find('.workspace');
      desk.inert=true;
      const prior=motion?.before?.();
      if (enter) root.dataset.view='tool';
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
          else collect();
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
    const act=()=>{if(!pendingCheck || number!==2)engage();};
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
    function mount({finished,city,surveyBounds,collectMaterials,fieldSurvey,stepQuiz,story,leaveTablet}){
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
        desk.insertAdjacentHTML('beforeend',tool('close','关闭平板，完成本步后进入下一步','close-tablet'));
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
      if (!blocked) organiseTools(number,desk);
      const promptQuiz=()=>{if(quiz?.pending())engage();};
      const replay=use('replay');
      replay.hidden=blocked;
      replay.onclick=()=>{
        book.close();
        stationStory.show(root,number,{...story,key:null,intro:number===1},()=>use('guide').focus({preventScroll:true}));
      };
      if(number===steps.length && finished===number){
        stationStory.show(root,number,{closing:true},()=>board(finished));
      } else if(!blocked && !same && !finished) {
        stationStory.show(root,number,story,promptQuiz);
      } else promptQuiz();
      if(city?.root.isConnected)city.requestFrame();
      if(number===5 && progress>=5){
        // The newly captured orthophoto should stay visible until the student leaves.
        pendingCheck=finished===5?5:0;
      } else if(finished && finished===number && progress>=finished && !root.hasAttribute('data-talking')){
        if (number===2 || number===8) showBoardAfterPause();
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

  function organiseTools(n,desk){
    const find=s=>desk.querySelector(s);
    // Fold bulky records away from the model, keeping the original inputs and listeners.
    function fold(nodes,name,opened=false){
      if(!nodes[0])return;
      const details=document.createElement('details');
      const summary=document.createElement('summary');summary.textContent=name;
      details.className='field-book';details.open=opened;details.append(summary);
      nodes[0].before(details);details.append(...nodes.filter(Boolean));
      return details;
    }
    if(n===11) fold([find('.inspection-heading'),find('.obs-table')],'设备台账');
    if([13,16].includes(n)) {
      fold([find('.obs-work')],n===13?'数据接收器':'融合记录本',true);
    }
    if(n>=17 && n<=19) {
      const sent=()=>Boolean(find('.fire-dispatch-status:not([hidden])'));
      const details=fold([find('.obs-work')],['火警记录','交通记录','水位记录'][n-17],!sent());
      const state=find('.fire-dispatch-status');
      if(state) {
        const observe=new MutationObserver(()=>{
          if(sent()&&details.open)details.open=false;
        });
        observe.observe(state,{attributes:true,attributeFilter:['hidden']});
        life.signal.addEventListener('abort',()=>observe.disconnect(),{once:true});
      }
    }
  }
  return {begin,lobby,basePlan,prepare};
})();
/* Fixed conversations at the measuring station. Only the current task and
   previously recorded work select lines. Dialogue never awards credit. */
globalThis.stationStory = (() => {
  const arrival = [
    '欢迎来到滨河区大数据中心！从今天起你就是咱们站数字孪生城市项目的一名工程师了。我是你的组长，有任何问题都可以问我。',
    '组长好！请问我们具体的工作任务是什么？',
    '上周暴雨，市政接到一通来电，说河道涨水，有人被困在了西岸，请求支援。可等支援人员赶到时，水已经涨了很高了，有不少人被困在了那里，部分车辆也被淹了。',
    '消息的滞后性导致市民安全遇到了威胁，也导致了经济损失',
    '是的，所以市政联系了我们，想让我们做个数字孪生系统，从而实时监测城市的情况，既能避免信息延迟带来的危害，也能更好服务市民的生活',
    '数字孪生……就是在电脑里把这片街区建一遍吗？那组长您说怎么做，我已经准备好了！'
  ];
  const scenes = [
    null,
    [
      '要建立数字孪生城市，得先把要观测的区域确定下来，展开桌上的规划图，中心区域是事故高发区，也是必须覆盖的核心监测区。',
      '可以让我来试试框选观测区域吗？',
      '可以。选一个预设测区，或用“手动圈选”把红框完整包进去。接着判断这套系统能做什么，提交答案，再应用范围。'
    ],
    [
      '边界定了。先别急着拎箱子出门，左边柜子里有盒“滨海街区测绘资料”。翻开看看，能省不少脚程。',
      '好的，我们有哪些资料需要查阅呢？',
      '找楼在哪儿、占多大，看 CAD 总平面图。找路口之间怎么走，看交通网络图。想知道雨水容易往哪儿汇，就看数字高程模型上的地势。'
    ],
    [
      '你看，把刚才三张图摞到一块儿，公园里居然冒出了三座湖。窗外有几座？',
      '明明就一座！是有人把湖画错了吗？',
      '先别急着改图。各张图量位置的起点和方向、量高度的零点可能不同。先分别选定平面坐标框架和高程基准，两题都要点“提交答案”。',
      '选好以后，怎么知道图真对上了？',
      '在三张图上依次点选同一座景观湖，用湖心比较偏移，再点“坐标统一”和“核对”。这次只演示平移，工程上还要靠多个稳定的实地点检验。'
    ],
    [
      '湖对齐了。接下来，得在地面上找几个从空中也认得出的标志。打开布点图，选分散、开阔、能立杆的地方，插三枚红针和三枚蓝针。',
      '都是要量的点，为什么还分两种颜色呀？',
      '红针是控制点，帮模型定位置。蓝针是检查点，先留着，最后独立验收。把答案提前用来调模型，就检验不出它到底准不准了。',
      '那到了现场，这根带圆盘的杆子怎么用？',
      '点“派出外业人员”。用 GNSS RTK 流动站接入基准站差分，输入杆高、对中、整平。等固定解稳定，观测第一针，核对地面坐标。另五点交给外业组，回站一起保存。'
    ],
    [
      '外业组的记录齐了，咱们去西岸起飞点。看那座桥，站在这儿能看见桥洞，走到桥上还能看见吗？',
      '脚底下就看不见了。那无人机飞得够高，一张能拍全吗？',
      '要算出立体形状，同一处得从不同位置拍到。选航线、调航高和前后、相邻航带的重叠率。看航带盖住测区，再点“开始飞行采集”。看完航片，点右上角的叉继续。'
    ],
    [
      '飞机回来了。还记得窗前那棵树吗？咱们在屋里被它挡了一回，从天上看也有可能漏掉树下的岸脚。',
      '照片上全是树叶，那树底下这段路怎么办？',
      '打开“核查航片”，对照两张照片，看看是被挡住了、拍糊了，还是水面反光。按原因换个角度补拍，逐处放大验收。看不清的地方，别凭印象补上。'
    ],
    [
      '补拍的航片也到了。回工作站点“开始照片拼接”，盯着桥角看一会儿，看看它在几张照片里是怎么连起来的。',
      '我只拍了照片，屏幕上怎么会冒出这么多小点？',
      '软件在不同照片里找到同一个桥角，从拍摄位置反推它的三维坐标。很多这样的点合起来，叫点云。',
      '可桥怎么还飘在半空？是我刚才飞歪了吗？',
      '还差地面坐标。把三个外业控制点分别连到点云中的同一处，再点“启动平差”。用实测坐标一起校正位置和姿态，看看桥面能不能接上路。'
    ],
    [
      '桥落回去了。试着从河边望向那排楼，透过墙还能看见后面的树吧？',
      '还真能！这些点之间的空隙，怎么才能补起来？',
      '先生成三角网，把相邻的点连成面。再点“纹理映射”，把照片上的颜色贴回对应的面。转到楼角和岸线看看，最后运行修模，核对细节。'
    ],
    [
      '现在这座桥看着挺像了。可要是岸边的路比实地高了二十厘米，水已经上路，屏幕上可能还是干的。',
      '看不出这点差别呀。咱们怎么知道差了多少？',
      '还记得那三枚蓝针吗？逐一点选检查点，拿模型坐标和实测坐标比较。平面看偏了多远，高程看差了多高。生成质检报告，对照限差，偏得大的也得如实记下。'
    ],
    [
      '值班室刚发来一句话，“桥边那栋楼”。你瞧，光东岸就有好几栋。真有急事，这么说至少得多问两遍。',
      '怎么才能让大家一眼就知道指的是哪一栋？',
      '先做单体化，把连成一片的模型分成能单独点选的对象。选一栋楼、一座桥，核对各自的编号，填好属性并保存。以后报编号，就能直接查到档案。'
    ],
    [
      '模型有了，值班室又问，“现在桥头车多不多？”光看昨天拍的照片可答不上来。带上巡检平板，咱们找设备去。',
      '墙上、杆子上那么多小盒子，哪个才是咱们要找的？',
      '点开两个楼里的点位、两个路口和西岸。到现场照片里找楼内探测器、路口摄像头和岸边水位计。贴着设备轮廓框选，核对位置和编号，把五台都登记好。'
    ],
    [
      '把巡检平板给我看一眼。嗯，这台摄像头装在人行道边，镜头却朝着马路中间。',
      '它离旁边那栋楼更近，系统会不会把车流记到楼里去？',
      '所以要告诉系统每台设备在看谁。先选设备，再点它实际监测的楼栋、路口或河岸。把五组都连上，尤其看清公园两个路口的方向。'
    ],
    [
      '位置都连对了。现在，咱们请窗外的街区给沙盘报个到。点“开始接入数据”，看哪一处先亮起来。',
      '这个数字刚才还在变，怎么又停住了？是现场没变化，还是没收到新消息？',
      '先看采样时间。数值相同、时间在走，说明还有新观测。逐台核对时间、地点和单位，再点开路口画面，看看传回来的景物对不对。'
    ],
    [
      '等等，这台设备在同一秒送来了两条一模一样的记录。旁边那一格温度，倒是空的。',
      '空着能填个零吗？还有这两条，是不是删掉一条就行？',
      '零度也是一个读数。先核对设备和记录编号，确认重复再去掉。温度缺了，只用同一设备的有效读数估算，留下补算标记，交班时得分清哪些是实测。',
      '可有的记录连小数点后面那几位时间都不一样，怎么放在一起比？',
      '先勾选“去重与补缺”，查看异常数据表。再勾选“时间戳对齐”，把记录归到对应的秒里。原始时间得留着，查问题时还用得上。'
    ],
    [
      '水位和温度都能进表。可公园东南路口送来的是一段视频，值班员想知道车开得有多快。',
      '这么多辆车一块儿过，我连哪辆是哪辆都看花了。电脑能分清吗？',
      '打开路口摄像头。系统会框出车辆，跟踪它在连续画面里的位置，把识别结果和车速写进表。挑一辆对照时间和画面复核。练习用模拟车牌，实际工作要保护出行隐私。'
    ],
    [
      '这下有模型、有设备读数，还有车速了。假设有人问，八点那会儿公园东南路口到底怎么样，咱们总不能递过去三张表吧？',
      '两个路口都叫“公园旁边”，怎么才不会把西北角的车算到东南角？',
      '先按对象编号找对地点，再按采样时间配对。逐项汇入三类数据，点“按地点和时间融合”。打开一条结果，顺着操作日记查回来源。能查清，就可以去值班了。'
    ],
    [
      '值守演练开始。东岸居民楼有异常信号。先点“核实火警”，看看警报落在哪栋楼、哪个房间。',
      '我头一回值班，看到这个红点有点慌。该先看哪条记录？',
      '调出最近五分钟，核对同一处的温度和烟雾变化，看看联合报警条件怎么触发。按演练流程点“联系消防并发送详情”，看清地点、时间和处置回执。'
    ],
    [
      '消防处置有回执了。再看公园东南路口，队尾都快到桥头了。还记得留言里的家长从哪儿出发吗？',
      '就在这个路口！不过红灯亮时也会排长队，怎么知道堵了多久？',
      '调取近五分钟的画面，找到车流开始受阻的地方。再看最近三个完整时段的均速，核对事故抓拍和拥堵判断。将详情发给模拟交警，观察队伍有没有散开。'
    ],
    [
      '路口的车动起来了，可雨还在下。西岸水位计又传来一笔读数。现在轮到咱们答那条留言了。',
      '水尺上的数这么大，难道路上的水已经有这么深了？',
      '水尺从它自己的零点起算。要把水面和岸面换到同一高程基准，才能比较。水面高过岸顶，水才可能从那里漫出来。',
      '那条沿河的路，究竟是哪一段先被淹到的？',
      '点“回放水位”，沿着五次读数看水从哪里漫上岸。再点“通知道路部门应急响应”，对着沙盘核实警戒线和提醒覆盖了哪一段。'
    ],
    [
      '来，咱们接一遍那通电话。“孩子放学了，我现在能沿西岸走回家吗？”',
      '车已经能走了，可河边还拉着警戒线。组长，我该怎么回，才不会让她误会？',
      '说清楚时间和位置。“刚核实过，公园东南路口的拥堵缓解了，西岸步道还有积水。请跟着现场指引绕行。”路口和步道，要分开讲。',
      '要是下一班接到她的电话，怎么知道咱们当时看到了什么？',
      '打开实验报告，选一次处置，写清时间、地点、观测值、判断和结果，配上能说明问题的截图。写到一半可以保存草稿。最后点“核对成绩”，确认交班。'
    ]
  ];
  const handover = [
    '接班的同事照着你的报告，一下就找到了那段步道，还调出了当时的水位曲线。刚才这班岗，交清楚了。',
    '组长，下回要是雨停了，那位家长又问能不能走，咱们还得再看一遍吧？',
    '当然。水在变，路也在变。再查最新观测，跟现场核实后再回她。工牌收好，明天咱俩还搭档。'
  ];
  function lines(number,{intro=false,closing=false,scope,reposition=false}={}) {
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
    const welcome=intro && number===1 && !closing ? arrival : [];
    return [...welcome,...dialogue].map((text,i)=>({
      speaker:i%2?'工程师':'组长',text,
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
    const script=lines(number,options);
    const key=options.key && bookmark(options.key);
    const scene='v2-'+number+(options.reposition?'-control':options.intro?'-intro':'');
    let index=0;
    if(key) {
      try {
        const cursor=JSON.parse(sessionStorage.getItem(key));
        if(cursor?.scene===scene && Number.isInteger(cursor.index))index=cursor.index;
      } catch { /* A fresh reading is safe. */ }
      if(index<0 && options.resume) { after(); return; }
      if(index<0 || index>=script.length)index=0;
    }
    const remember=position=>{
      if(key)try {sessionStorage.setItem(key,JSON.stringify({scene,index:position}));} catch { /* Read without a bookmark. */ }
    };
    const stage=document.createElement('section');
    stage.className='station-talk';
    stage.setAttribute('aria-label','测绘站对话');
    stage.innerHTML=`<button type="button" class="talk-plane" data-advance aria-label="继续对话" aria-describedby="talk-narrator talk-text"></button>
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
    function paint(){
      const {speaker,text,heading}=script[index];
      const last=index===script.length-1;
      stage.dataset.speaker=speaker==='组长'?'lead':'engineer';
      find('#talk-narrator').textContent=speaker==='组长'?'组长':'工程师 · 你';
      find('[data-topic]').textContent=heading;
      find('[data-page]').textContent=(index+1)+' / '+script.length;
      body.textContent=text;
      back.disabled=index===0;
      find('[data-cue]').textContent=last?(options.closing?'完成交班':key?'开始任务':'返回现场'):'点击继续';
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
        body.animate([{opacity:.35,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:150});
      remember(index);
    }
    function finish(){
      if(!stage.isConnected)return;
      remember(-1);
      delete root.dataset.talking;
      stage.remove();
      surface.inert=wasInert;
      if(root.dataset.view==='room')root.querySelector('.scene-e').focus({preventScroll:true});
      after();
    }
    function next(){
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
  }
  return {lines,show,clear};
})();
