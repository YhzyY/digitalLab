'use strict';

function alignmentCoordinates({X,Y,H}) {
  const coordinates=document.createElement('span');
  coordinates.className='alignment-pin-coordinates';
  for (const [axis,value] of [['X',X],['Y',Y],['H',H]]) {
    const item=document.createElement('span');
    item.dataset.axis=axis;
    const axisName=document.createElement('span'), axisValue=document.createElement('b');
    axisName.textContent=axis;
    axisValue.textContent=value.toFixed(2);
    item.append(axisName,axisValue);
    coordinates.append(item);
  }
  return coordinates;
}

function alignmentControlLabel(control,index,matched) {
  const button=document.createElement('button');
  button.type='button';
  button.className='alignment-fixed';
  button.classList.toggle('is-linked',matched);
  button.dataset.alignmentFixed=String(index);
  const label=document.createElement('span');
  label.className='alignment-fixed-title';
  label.textContent=control.name;
  const readout=alignmentCoordinates(control);
  readout.classList.add('alignment-fixed-readout');
  readout.querySelector('[data-axis="H"] b').append(' m');
  readout.hidden=!matched;
  button.append(label,readout);
  return button;
}

function positionAlignmentLabel(node,[x,y,visible]) {
  node.style.left=x+'px';
  node.style.top=y+'px';
  node.hidden=!visible;
}

function mountReconstructionWork({body,city,bounds,controls,cameraView,retainedResult,done,locked,textured,refined,saveTexture,finish}) {
  const animation=retainedResult||city.mountAlignment({bounds,controls,cameraView,overlays:[],refined,reuseProduct:done||textured});
  const build=document.createElement('button'), texture=document.createElement('button');
  const refine=document.createElement('button');
  const status=document.createElement('p');
  status.className='alignment-status';
  status.setAttribute('role','status');
  for (const [button,label] of [[build,'构建三角网'],[texture,'纹理映射'],[refine,'AI修模']]) {
    button.type='button';
    button.className='button alignment-start';
    button.textContent=label;
  }
  build.dataset.productMesh='';
  texture.dataset.productTexture='';
  refine.dataset.productRefine='';
  build.disabled=done||textured||locked||!animation;
  texture.disabled=true;
  refine.disabled=true;
  const modelNote=document.createElement('div');
  modelNote.className='reconstruction-note';
  modelNote.hidden=true;
  modelNote.innerHTML='<p><strong>三维模型已生成！</strong>但放大看看树冠和窗户，会发现现在的模型略现粗糙。这是因为航片自动拼接时，枝叶遮挡、玻璃反光都可能造成纹理错位。点击「AI修模」改善下外观试试。</p>';
  refine.hidden=true;
  const meshActions=document.createElement('div');
  meshActions.className='reconstruction-actions';
  meshActions.append(build,texture);
  body.append(status,meshActions,modelNote,refine);
  if (!animation) {
    status.textContent='无法开启三维成果场景。';
    return;
  }
  if (!retainedResult) animation.restore(true);
  function showResult(isRefined) {
    texture.textContent='纹理映射';
    texture.removeAttribute('aria-busy');
    meshActions.hidden=true;
    modelNote.hidden=refine.hidden=isRefined;
    refine.disabled=locked||isRefined;
    status.textContent=isRefined?'AI 修模完成。':'';
  }
  refine.onclick=()=>{
    if (refine.disabled) return;
    refine.disabled=true;
    refine.textContent='正在修模…';
    refine.setAttribute('aria-busy','true');
    modelNote.hidden=true;
    status.textContent='正在扫描并细化三维模型…';
    city.root.scrollIntoView({block:'nearest'});
    animation.refineProduct(()=>{
      if (body.isConnected) finish();
    });
  };
  texture.onclick=async()=>{
    if (texture.disabled) return;
    texture.disabled=true;
    texture.textContent='正在映射纹理…';
    texture.setAttribute('aria-busy','true');
    status.textContent='正在把航拍影像映射到三角网…';
    city.root.scrollIntoView({block:'nearest'});
    const started=await animation.mapTexture(()=>{
      if (!body.isConnected) return;
      saveTexture();
      showResult(false);
      refine.disabled=true;
      city.showTextureResult(()=>{
        if (!body.isConnected) return;
        refine.disabled=locked;
        refine.focus({preventScroll:true});
      });
    }).catch(()=>false);
    if (!started && body.isConnected) {
      texture.textContent='纹理映射';
      texture.removeAttribute('aria-busy');
      texture.disabled=false;
      status.textContent='暂时无法载入航拍纹理，请刷新页面后重试。';
    }
  };
  if (done||textured) {
    if (retainedResult) showResult(true);
    else animation.restoreTextured(refined).catch(()=>false).then(ready=>{
      if (!body.isConnected) return;
      if (ready) showResult(refined);
      else status.textContent='暂时无法载入纹理，请刷新页面后重试。';
    });
    return;
  }
  build.onclick=()=>{
    build.disabled=true;
    build.setAttribute('aria-busy','true');
    status.textContent='正在将稀疏点云连成白色三角网…';
    city.root.scrollIntoView({block:'nearest'});
    animation.buildMesh(()=>{
      if (!body.isConnected) return;
      build.removeAttribute('aria-busy');
      status.textContent='三角网已构建。点击「纹理映射」，将航拍颜色贴到模型上。';
      texture.disabled=false;
      texture.focus({preventScroll:true});
    });
  };
}

function mountAlignmentWork({body,city,bounds,controls,completed,done,locked,legacy,record,finish,reposition}) {
  const sceneRoot=city.root;
  const folder=document.createElement('div');
  folder.className='alignment-folder';
  folder.innerHTML='<span class="alignment-folder-icon" aria-hidden="true"></span><span><strong>测区航片文件夹</strong><small>3 组控制点 · 每组 3 张</small></span>';
  const status=document.createElement('p');
  status.className='alignment-status';
  status.setAttribute('role','status');
  const start=document.createElement('button');
  start.type='button';
  start.className='button alignment-start';
  start.textContent='开始照片拼接';
  const locate=document.createElement('button');
  locate.type='button';
  locate.className='button alignment-start';
  locate.textContent='启动平差';
  locate.dataset.locateCloud='';
  locate.hidden=true;
  locate.disabled=true;

  const board=document.createElement('section');
  board.className='alignment-match-board';
  board.hidden=true;
  board.setAttribute('aria-label','多视角航片的同名特征');
  sceneRoot.append(board);
  const particles=document.createElement('canvas');
  particles.className='alignment-particles';
  particles.setAttribute('aria-hidden','true');
  particles.hidden=true;
  const ctx=particles.getContext('2d');

  const rail=document.createElement('section');
  rail.className='alignment-rail';
  rail.setAttribute('aria-label','外业控制点');
  rail.hidden=true;
  const points=document.createElement('div');
  points.className='alignment-points';
  const progress=document.createElement('div');
  progress.className='alignment-progress';
  progress.innerHTML='<strong>外业控制点</strong><output></output>';
  rail.append(points,progress);
  const hitLayer=document.createElement('div');
  hitLayer.className='alignment-targets';
  hitLayer.hidden=true;
  body.append(folder,start,status,rail);
  sceneRoot.append(hitLayer);
  const buttons=[], targets=[], fixedTargets=[], readouts=[];
  const accepted=new Set(controls.map((_,index)=>index).filter(index=>completed.has('gcp'+(index+1))));
  const transfers=new Map();
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const pulseDuration=440, beamDuration=650, printDuration=440;
  const usable=cityExperiment.controlsCanLocate(controls,bounds);
  let active=null, committing=false;
  let animation, rounds, shownRound=-1, animationPhase=-1;
  const codes=['B','C','A'];

  function prepareParticles() {
    particles.hidden=false;
    const ratio=Math.min(2,devicePixelRatio||1);
    const width=innerWidth, height=innerHeight;
    if (particles.width!==Math.round(width*ratio) || particles.height!==Math.round(height*ratio)) {
      particles.width=Math.round(width*ratio);
      particles.height=Math.round(height*ratio);
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,width,height);
  }

  function showRound(index) {
    const {name,kind,views}=rounds[index];
    board.hidden=false;
    board.dataset.round=String(index+1);
    const heading=document.createElement('strong');
    heading.textContent=name+' · '+kind+'的多角度航片';
    const list=document.createElement('div');
    list.className='alignment-match-views';
    for (const {name,canvas} of views) {
      const figure=document.createElement('figure');
      const caption=document.createElement('figcaption');
      caption.textContent=name;
      figure.append(canvas,caption);
      list.append(figure);
    }
    board.replaceChildren(heading,list);
  }

  function showStitching(frame,project) {
    if (!frame || !rounds) {
      board.hidden=true;
      return;
    }
    const {index,progress,reduced}=frame;
    if (index!==shownRound) {
      shownRound=index;
      animationPhase=-1;
      showRound(index);
    }
    const {name,views}=rounds[index];
    const phase=progress<.21 ? 0 : progress<.49 ? 1 : 2;
    if (phase!==animationPhase) {
      animationPhase=phase;
      const instructions=['从文件夹取出同一区域的三个角度。','正在比对同一地物轮廓上的特征点。','轮廓特征汇聚，拉开高程差，形成立体点云。'];
      message('（'+(index+1)+'/3）'+name+' · '+instructions[phase],'forming');
      board.classList.toggle('is-departing',phase===0&&!reduced);
    }
    const fade=Math.max(0,Math.min(1,(progress-.58)/.28));
    const opacity=1-fade;
    board.style.opacity=reduced ? 1 : opacity;
    prepareParticles();
    const folderBox=folder.querySelector('.alignment-folder-icon').getBoundingClientRect();
    const viewport=sceneRoot.querySelector('.city-gl').getBoundingClientRect();
    let count=0;
    views.forEach(({canvas,matches,anchor},view)=>{
      const box=canvas.getBoundingClientRect();
      if (phase===0 && !reduced) {
        const t=Math.max(0,Math.min(1,(progress-view*.035)/.14));
        if (t<=0) return;
        const p=1-(1-t)**3;
        const w=box.width*(.22+.78*p), h=box.height*(.22+.78*p);
        const x=folderBox.left+folderBox.width/2+(box.left+box.width/2-folderBox.left-folderBox.width/2)*p;
        const y=folderBox.top+folderBox.height/2+(box.top+box.height/2-folderBox.top-folderBox.height/2)*p
          -44*Math.sin(Math.PI*p);
        ctx.save();
        ctx.translate(x,y);
        ctx.rotate((view-1)*.31*(1-p));
        ctx.shadowColor='#182f3f66';
        ctx.shadowBlur=10;
        ctx.fillStyle='#fff';
        ctx.fillRect(-w/2-3,-h/2-3,w+6,h+6);
        ctx.shadowBlur=0;
        ctx.drawImage(canvas,-w/2,-h/2,w,h);
        ctx.restore();
        return;
      }
      const anchorX=box.left+anchor.u*box.width, anchorY=box.top+anchor.v*box.height;
      if (anchor.u>0&&anchor.u<1&&anchor.v>0&&anchor.v<1) {
        ctx.globalAlpha=reduced?1:opacity;
        ctx.beginPath();
        ctx.arc(anchorX,anchorY,6,0,Math.PI*2);
        ctx.lineWidth=3;
        ctx.strokeStyle='#18313b';
        ctx.stroke();
        ctx.lineWidth=1.5;
        ctx.strokeStyle='#fff';
        ctx.stroke();
        ctx.globalAlpha=1;
      }
      for (const [i,match] of matches.entries()) {
        const t=reduced ? 0 : Math.max(0,Math.min(1,(progress-.48-(i%7)*.009-view*.013)/.32));
        const x=box.left+match.u*box.width, y=box.top+match.v*box.height;
        let xx=x, yy=y;
        if (t>0) {
          const [u,v,visible]=project(animation.featurePoint(match.position,index));
          if (!visible || t>=1) continue;
          const p=t*t*(3-2*t);
          xx=x+(viewport.left+u-x)*p;
          yy=y+(viewport.top+v-y)*p-35*Math.sin(Math.PI*p);
        }
        ctx.globalAlpha=t===0 ? .83*(reduced?1:opacity) : 1;
        ctx.fillStyle=match.color;
        ctx.beginPath();
        ctx.arc(xx,yy,t===0?1.65:2.35,0,Math.PI*2);
        ctx.fill();
        ctx.lineWidth=.7;
        ctx.strokeStyle='#223a46';
        ctx.stroke();
        count++;
      }
      ctx.globalAlpha=1;
    });
    particles.dataset.count=String(count);
  }

  function revealCoordinates(index,animate) {
    const readout=readouts[index];
    readout.hidden=false;
    if (animate) return readout.animate(
      [{clipPath:'inset(0 0 100% 0)'},{clipPath:'inset(0 0 0 0)'}],
      {duration:printDuration,easing:'steps(12, end)'});
  }

  function drawCoordinateBeam(index,progress) {
    const target=targets[index];
    if (target.hidden) return false;
    const source=buttons[index].querySelector('.alignment-pin-coordinates').getBoundingClientRect();
    const end=target.getBoundingClientRect();
    const x=source.left+source.width/2, y=source.top+source.height/2;
    const dx=end.left+end.width/2-x, dy=end.top+end.height/2-y;
    const distance=Math.hypot(dx,dy);
    if (distance<1) return false;
    const lead=progress*progress*(3-2*progress);
    const trail=Math.min(.45,76/distance);
    const tail=Math.max(0,lead-trail);
    const lift=Math.min(30,distance*.15);
    const curveY=t=>y+dy*t-4*lift*t*(1-t);
    const a=x+dx*tail, b=curveY(tail), c=x+dx*lead, d=curveY(lead);
    const ink=ctx.createLinearGradient(a,b,c,d);
    ink.addColorStop(0,'#eeb72b00');
    ink.addColorStop(.58,'#eeb72bd9');
    ink.addColorStop(1,'#bf890f');
    ctx.save();
    ctx.globalAlpha=Math.min(1,progress*12,(1-progress)*6);
    ctx.strokeStyle=ink;
    ctx.lineWidth=2.8;
    ctx.lineCap='round';
    ctx.beginPath();
    ctx.moveTo(a,b);
    ctx.quadraticCurveTo((a+c)/2,2*curveY((lead+tail)/2)-(b+d)/2,c,d);
    ctx.stroke();
    ctx.fillStyle='#c38e10';
    ctx.beginPath();
    ctx.arc(c,d,2.6,0,Math.PI*2);
    ctx.fill();
    ctx.restore();
    return true;
  }

  function showTransfers(time) {
    if (!transfers.size) return false;
    let beams=0, moving=false, prepared=false;
    for (const [index,startTime] of transfers) {
      const elapsed=time-startTime;
      if (elapsed<pulseDuration) {
        moving=true;
        continue;
      }
      buttons[index].classList.remove('is-sending');
      const beamTime=elapsed-pulseDuration;
      if (beamTime<beamDuration) {
        moving=true;
        if (!prepared) {
          prepareParticles();
          prepared=true;
        }
        if (drawCoordinateBeam(index,beamTime/beamDuration)) beams++;
        continue;
      }
      if (readouts[index].hidden) {
        revealCoordinates(index,true).finished.then(()=>{
          if (!body.isConnected) return;
          transfers.delete(index);
          refresh();
          if (!transfers.size && status.dataset.kind==='sending') showLinkProgress();
        },()=>{});
      }
    }
    particles.dataset.beams=String(beams);
    if (!beams) particles.hidden=true;
    return moving;
  }

  function refresh() {
    for (const [index,button] of buttons.entries()) {
      button.disabled=accepted.has(index)||committing;
      button.draggable=!button.disabled;
      button.setAttribute('aria-pressed',String(active?.kind==='fixed' && active.index===index));
      button.querySelector('.alignment-pin-state').textContent=accepted.has(index)?'✓':'↗';
      targets[index].textContent=accepted.has(index)?'✓':codes[index];
      targets[index].disabled=fixedTargets[index].disabled=accepted.has(index)||committing;
      targets[index].setAttribute('aria-pressed',String(active?.kind==='cloud' && active.index===index));
      fixedTargets[index].setAttribute('aria-pressed',String(active?.kind==='fixed' && active.index===index));
      fixedTargets[index].classList.toggle('is-linked',accepted.has(index));
    }
    progress.querySelector('output').textContent='已连接 '+accepted.size+' / 3';
    locate.disabled=committing||transfers.size>0||accepted.size!==3;
    animation?.setLinked(accepted);
  }
  function message(text,kind='') {
    status.textContent=text;
    status.dataset.kind=kind;
  }
  function showLinkProgress() {
    if (!locate.disabled) {
      message('控制点匹配成功。点击「启动平差」，使点云被拉到航拍底图上，实现贴地。','success');
      locate.focus({preventScroll:true});
    } else if (!transfers.size) {
      message('已连接 '+accepted.size+' / 3 个控制点，请继续连接其余点位。');
    }
  }
  function pick(kind,index) {
    if (committing || accepted.has(index)) return;
    if (!active || active.kind===kind) {
      active={kind,index};
      refresh();
      message(kind==='cloud' ? '已选择悬浮点云中的位置。请点击对应的青色外业控制点进行匹配。'
        : '已选 '+controls[index].name+'。请点击点云中的对应位置进行匹配。');
      return;
    }
    if (active.index!==index) {
      active=null;
      refresh();
      message('这两个端点不对应。请根据航拍底图上的道路、水岸或建筑重新连线。','warning');
      return;
    }
    accepted.add(index);
    active=null;
    if (motion.matches) revealCoordinates(index,false);
    else {
      const button=buttons[index];
      button.classList.add('is-sending');
      button.querySelector('.alignment-pin-coordinates').animate([
        {transform:'scale(1)'},{transform:'scale(1.12)',backgroundColor:'#fff0c8'},
        {transform:'scale(1)'},
      ],{duration:pulseDuration/2,iterations:2,easing:'ease-in-out'});
      transfers.set(index,performance.now());
    }
    record('gcp'+(index+1));
    refresh();
    if (transfers.size) message('正在传入'+controls[index].name+'的外业坐标…','sending');
    else showLinkProgress();
  }
  locate.onclick=()=>{
    if (locate.disabled) return;
    committing=true;
    refresh();
    locate.setAttribute('aria-busy','true');
    message('连线正在缩短，点云正在平移、旋转和缩放…');
    sceneRoot.scrollIntoView({block:'nearest'});
    animation.land(()=>{
      if (!body.isConnected) return;
      hitLayer.hidden=true;
      message('平差完成，正在环绕展示落位后的点云…','success');
      city.showAlignmentResult(()=>{
        if (body.isConnected) finish();
      });
    });
  };
  function showControlPanel() {
    rail.append(status,locate);
    rail.hidden=false;
    refresh();
  }
  function showPins() {
    start.hidden=true;
    folder.hidden=true;
    if (!usable) {
      message('控制点不足，或三个点过于接近同一直线。请返回第 4 步，重新布设分散的控制点。','warning');
      if (!locked && !done) {
        start.hidden=false;
        start.disabled=false;
        start.removeAttribute('aria-busy');
        start.textContent='返回第 4 步调整控制点';
        start.onclick=reposition;
      }
      return;
    }
    hitLayer.hidden=locate.hidden=false;
    showControlPanel();
    city.focusAlignmentControls();
    if (accepted.size) showLinkProgress();
    else message('点云还未定位。先选一个外业控制点，再点选点云中对应的位置，为模型标定真实坐标。','warning');
  }
  const {extent}=citySurveyMap;
  const spanX=extent.maxX-extent.minX, spanZ=extent.maxZ-extent.minZ;
  controls.forEach((control,index)=>{
    const {name,x,z,surface}=control;
    const button=document.createElement('button');
    button.type='button';
    button.className='alignment-pin';
    button.dataset.alignmentControl=String(index);
    button.innerHTML='<span class="alignment-pin-photo" aria-hidden="true"></span><span class="alignment-pin-text"><strong></strong><small></small></span><span class="alignment-pin-state" aria-hidden="true">↗</span>';
    button.querySelector('strong').textContent=name;
    button.querySelector('small').textContent=surface+' · 单位 m';
    button.append(alignmentCoordinates(control));
    const position=(value,min,span)=>Math.max(0,Math.min(100,((value-min)/span-.054)/.892*100));
    button.querySelector('.alignment-pin-photo').style.backgroundPosition=position(x,extent.minX,spanX)+'% '+position(z,extent.minZ,spanZ)+'%';
    button.onclick=()=>pick('fixed',index);
    button.addEventListener('dragstart',event=>{
      active={kind:'fixed',index};
      event.dataTransfer.setData('text/plain',String(index));
      event.dataTransfer.effectAllowed='move';
      refresh();
    });
    button.addEventListener('dragend',()=>{
      if (active?.kind==='fixed' && active.index===index) {
        active=null;
        refresh();
      }
    });
    points.append(button);
    buttons.push(button);

    const target=document.createElement('button');
    target.type='button';
    target.className='alignment-target';
    target.dataset.alignmentTarget=String(index);
    target.setAttribute('aria-label','点云候选位置 '+codes[index]);
    target.addEventListener('click',()=>pick('cloud',index));
    target.addEventListener('dragover',event=>{
      if (active?.kind==='fixed') { event.preventDefault(); event.dataTransfer.dropEffect='move'; }
    });
    target.addEventListener('drop',event=>{
      event.preventDefault();
      if (active?.kind==='fixed') pick('cloud',index);
    });
    hitLayer.append(target);
    targets.push(target);

    const fixed=alignmentControlLabel(control,index,accepted.has(index));
    fixed.addEventListener('click',()=>pick('fixed',index));
    hitLayer.append(fixed);
    fixedTargets.push(fixed);
    readouts.push(fixed.lastElementChild);

  });

  animation=city.mountAlignment({
    bounds,controls,overlays:[rail,hitLayer,board,particles],
    updateSequence(frame,project,time) {
      showStitching(frame,project);
      if (frame) return false;
      if (transfers.size) return showTransfers(time);
      particles.hidden=true;
      return false;
    },
    updateTargets(points) {
      points.forEach(({cloud,fixed},i)=>{
        positionAlignmentLabel(targets[i],cloud);
        positionAlignmentLabel(fixedTargets[i],fixed);
      });
    },
  });
  if (!animation) {
    start.disabled=true;
    message('无法启动三维拼接场景，请检查浏览器的图形加速设置。','warning');
    return;
  }
  document.body.append(particles);
  if (done) {
    folder.hidden=start.hidden=true;
    animation.restore(true);
    if (!legacy && usable) {
      committing=true;
      showControlPanel();
    }
    message(legacy?'已读取此前完成的定位记录。':'稀疏点云已定位到航拍底图，保留了建筑、桥梁和水岸的立体轮廓。第 8 步将生成表面并贴上纹理。','success');
    return;
  }
  if (completed.has('stitched')) {
    animation.restore(false);
    showPins();
    return;
  }
  if (!usable) {
    showPins();
    return;
  }
  start.disabled=locked;
  start.onclick=async ()=>{
    if (start.disabled) return;
    start.disabled=true;
    start.setAttribute('aria-busy','true');
    message('正在从文件夹读取测区航片…');
    try {
      rounds=await animation.captureControlViews();
      if (!body.isConnected) return;
      if (!rounds) throw new Error('航片未加载');
    } catch {
      if (!body.isConnected) return;
      start.disabled=false;
      start.removeAttribute('aria-busy');
      message('未能读取测区航片，请重试。','warning');
      return;
    }
    sceneRoot.scrollIntoView({block:'nearest'});
    animation.begin(()=>{
      if (!body.isConnected) return;
      record('stitched');
      showPins();
      if (usable) {
        message('航片已拼接成稀疏点云。请依次点击航拍图中的控制点标签和点云中与其对应的A、B、C点，完成对应点位的匹配连接，为模型标定真实坐标。','success');
        buttons.find(button=>!button.disabled)?.focus({preventScroll:true});
      }
    });
  };
}
