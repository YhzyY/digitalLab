'use strict';

function mountReferenceWork({root, body, toolbar, mount, completed, done, locked, record, verify, answers, saveChoice}) {
  const { materials, referenceInputs, alignLakeReference, referenceQuiz } = cityExperiment;
  const { lake, shoreShape, extent } = citySurveyMap;
  const prerequisites = referenceInputs.map(([id]) => id);
  const comparison = alignLakeReference();
  const figures = new Map();
  const nextSheet = () => materials.find(([id]) => !completed.has(id))?.[0];
  const confirmed = () => done || referenceQuiz.questions.every(q=>answers[q.id]);
  let active, drag, keyboardPoint, turn, busy=false;
  const canPick = () => confirmed() && !locked && !done && !busy && !completed.has('converted') &&
    active!=='fit' && !completed.has(active);

  toolbar.innerHTML = materials.map(([id,label],i) =>
    `<button type="button" data-reference-view="${id}"><b>${i+1}</b>${label}</button>`).join('')+
    '<button type="button" data-reference-view="fit" hidden>三图叠合</button>';
  const tabs=Array.from(toolbar.querySelectorAll('button'));
  body.innerHTML=`<div class="reference-stamp">
      <span></span><button type="button" data-review-quiz></button>
    </div>
    <div class="reference-actions">
      <button type="button" class="button source-import" data-convert hidden>
        <span class="source-fill"></span><span data-convert-label>转换坐标并叠图</span>
      </button>
      <button type="button" class="button" data-verify hidden>保存配准结果</button>
    </div>`;
  mount.innerHTML=`<p class="reference-map-status" id="reference-map-status" role="status"></p>
    <div class="reference-viewport">
      <div class="reference-map" role="group" aria-label="公共点选区">
        <div class="reference-selection" aria-hidden="true" hidden></div>
      </div>
      <div class="reference-fit" hidden></div>
    </div>`;
  const surface=mount.querySelector('.reference-map');
  const overlay=mount.querySelector('.reference-selection');
  const caption=mount.querySelector('.reference-map-status');
  const fit=mount.querySelector('.reference-fit');
  const stamp=body.querySelector('.reference-stamp span');
  const review=body.querySelector('[data-review-quiz]');
  const convert=body.querySelector('[data-convert]');
  const check=body.querySelector('[data-verify]');
  const ready=()=>prerequisites.every(id=>completed.has(id));
  function guide(text,attention=false) {
    caption.classList.toggle('needs-lake',attention);
    caption.textContent=text;
  }
  function update() {
    const comparing=active==='fit', converted=completed.has('converted');
    const grade=referenceQuiz.grade(answers,done);
    stamp.textContent=confirmed()?'CGCS2000 · 1985 国家高程基准':'待确认参考框架';
    review.hidden=(done || locked) && !grade.complete;
    review.textContent=!grade.complete?'继续答题':(done?'本步 '+grade.score+' / 4 分':'答题 '+grade.theory+' / 2 分')+' · 查看解析';
    surface.toggleAttribute('data-selectable', canPick());
    tabs.forEach((button,i)=>{
      const id=button.dataset.referenceView;
      button.setAttribute('aria-pressed',String(id===active));
      button.disabled=busy;
      if(id==='fit') {
        button.hidden=!ready() && !converted;
        return;
      }
      const found=completed.has(id);
      button.dataset.found=String(found);
      button.querySelector('b').textContent=found?'✓':i+1;
      button.setAttribute('aria-label',materials[i][1]+(found?'，已标记湖心':'，待标记湖心'));
    });
    convert.hidden=!comparing || converted || done || locked;
    convert.disabled=busy || !ready();
    convert.querySelector('[data-convert-label]').textContent=busy?'正在叠合图纸…':'转换坐标并叠图';
    check.hidden=!comparing || !converted || done || locked;
    if (comparing) {
      if (busy) guide('正在按各图的已知转换参数统一坐标，观察湖心的移动。');
      else if(converted) guide('三张图的湖心已重合。对照转换前后的偏差，确认后保存。');
      else guide('同一座湖的坐标有偏差。用图纸附带的转换参数对齐三张图。');
      if (converted && (done || locked)) guide('三张图的湖心已重合，配准结果已保存。');
    } else if(!confirmed()) guide('请先确认平面坐标框架和高程基准。');
    else if (canPick()) {
      const i=materials.findIndex(([id])=>id===active);
      guide(`第 ${i+1} 张 · 请点击${i===0?'公园里的景观湖':'同一座景观湖'}。三张图各点一次，标记后自动翻页。`,true);
    } else if(completed.has(active)){
      const next=materials.find(([id])=>id===nextSheet());
      guide('湖心已标记。'+(next?'接下来打开'+next[1]+'。':'点击“三图叠合”查看湖心位置。'));
    } else guide('查看已保存的图纸。');
  }

  function renderBox(a, b, mode) {
    const {canvas, projection} = figures.get(active);
    const [x1,y1] = projection.toMap(...a), [x2,y2] = projection.toMap(...b);
    overlay.style.left = Math.min(x1,x2) / canvas.width * 100 + '%';
    overlay.style.top = Math.min(y1,y2) / canvas.height * 100 + '%';
    overlay.style.width = Math.abs(x2-x1) / canvas.width * 100 + '%';
    overlay.style.height = Math.abs(y2-y1) / canvas.height * 100 + '%';
    overlay.dataset.mode = mode;
    overlay.hidden = false;
  }
  function renderSelection() {
    overlay.hidden = !completed.has(active);
    if (!overlay.hidden) {
      renderBox([lake.x-lake.rx*1.1,lake.z-lake.rz*1.1],[lake.x+lake.rx*1.1,lake.z+lake.rz*1.1],'selected');
    }
  }
  function sheet(id) {
    if (!figures.has(id)) {
      const canvas = document.createElement('canvas');
      canvas.tabIndex = 0;
      canvas.setAttribute('aria-label',materials.find(([key]) => key === id)[1] + '，湖泊公共点选区');
      canvas.setAttribute('aria-describedby',caption.id);
      canvas.setAttribute('aria-description','可点击湖面或拖框圈定湖泊。用键盘操作时，按方向键移动光标，按 Enter 确认。');
      const projection = drawEngineeringMap(canvas,id);
      figures.set(id,{canvas,projection});
    }
    return figures.get(id).canvas;
  }
  function show(id,focus=false) {
    clearTimeout(turn);
    active=id;
    drag=keyboardPoint=null;
    surface.hidden=id==='fit';
    fit.hidden=!surface.hidden;
    if (id==='fit') {
      drawComparison(completed.has('converted'));
    } else {
      surface.querySelector('canvas')?.remove();
      const canvas=sheet(id);
      surface.style.setProperty('--sheet-ratio',canvas.width/canvas.height);
      surface.prepend(canvas);
      renderSelection();
      if(focus) canvas.focus({preventScroll:true});
    }
    update();
    if (focus && id==='fit') (convert.hidden?check:convert).focus({preventScroll:true});
  }
  function worldPosition(event) {
    const {canvas,projection} = figures.get(active);
    const rect = canvas.getBoundingClientRect();
    return projection.toWorld((event.clientX-rect.left)/rect.width*canvas.width,
      (event.clientY-rect.top)/rect.height*canvas.height);
  }
  function accept(a, b = a) {
    const dx = (a[0]-lake.x)/lake.rx, dz = (a[1]-lake.z)/lake.rz;
    const isPoint = Math.hypot(a[0]-b[0],a[1]-b[1]) < 3;
    const covers = (p,q,center,radius) => {
      const lo = Math.min(p,q), hi = Math.max(p,q);
      return lo <= center-radius*.5 && hi >= center+radius*.5 &&
        lo >= center-radius*2.2 && hi <= center+radius*2.2;
    };
    const hit = isPoint ? Math.hypot(dx,dz) <= shoreShape(Math.atan2(dz,dx))
      : covers(a[0],b[0],lake.x,lake.rx) && covers(a[1],b[1],lake.z,lake.rz);
    if (hit) {
      record(active);
      renderSelection();
      update();
      const next=nextSheet() || 'fit';
      guide('已标记湖心 · '+(next==='fit'?'正在叠放三张图纸':'正在翻到'+materials.find(([id])=>id===next)[1]));
      turn=setTimeout(()=>{
        if (!mount.isConnected) return;
        show(next,surface.contains(document.activeElement));
      },650);
    } else {
      guide('请找河道西侧的街区公园，点公园内的景观湖湖面。',true);
      renderBox([lake.x-24,lake.z-21],[lake.x+24,lake.z+21],'hint');
    }
  }

  toolbar.addEventListener('click',event => {
    const button=event.target.closest('[data-reference-view]');
    if (button && !busy) show(button.dataset.referenceView);
  });
  surface.addEventListener('pointerdown',event => {
    if (event.button !== 0 || !canPick()) return;
    drag = {id:event.pointerId, start:worldPosition(event)};
    surface.setPointerCapture(event.pointerId);
    renderBox(drag.start,drag.start,'drag');
  });
  surface.addEventListener('pointermove',event => {
    if (drag?.id === event.pointerId) renderBox(drag.start,worldPosition(event),'drag');
  });
  surface.addEventListener('pointerup',event => {
    if (drag?.id !== event.pointerId) return;
    const {start} = drag;
    drag = null;
    if (canPick()) accept(start,worldPosition(event));
    else renderSelection();
  });
  surface.addEventListener('pointercancel',() => { drag = null; renderSelection(); });
  surface.addEventListener('keydown',event => {
    if (!canPick()) return;
    if (!keyboardPoint) keyboardPoint = [(extent.minX+extent.maxX)/2,(extent.minZ+extent.maxZ)/2];
    const arrows = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]};
    if (event.key === 'Enter' || event.key === ' ') accept(keyboardPoint);
    else if (Object.hasOwn(arrows,event.key)) {
      const [dx,dz] = arrows[event.key], step = event.shiftKey ? 1 : 5;
      const [x,z] = keyboardPoint;
      keyboardPoint = [Math.min(extent.maxX,Math.max(extent.minX,x+step*dx)),
        Math.min(extent.maxZ,Math.max(extent.minZ,z+step*dz))];
      renderBox(keyboardPoint,keyboardPoint,'cursor');
    } else return;
    event.preventDefault();
  });
  const pending=()=>!locked && !confirmed();
  const open=after=>openStationQuiz({
    root, questions:referenceQuiz.questions, answers, after,
    save(id) {
      saveChoice(id,answers);
      update();
    }
  });
  review.onclick=()=>open();

  // Plot the registered shoreline in metres on a common five-metre grid.
  // Local north increases upwards on the plan (opposite to canvas Y).
  function drawComparison(converted) {
    const {target,sources,aligned}=comparison;
    const outline=Array.from({length:97},(_,i)=>{
      const a=i*Math.PI/48, r=shoreShape(a);
      return [(lake.rx*r*Math.cos(a)).toFixed(2),(lake.rz*r*Math.sin(a)).toFixed(2)].join(',');
    }).join(' ');
    const figure=(title,coords)=>{
      const deltas=coords.map(row=>row.map((v,i)=>v-target[i]));
      const xy=Math.max(...deltas.map(([x,y])=>Math.hypot(x,y)));
      const h=Math.max(...deltas.map(row=>Math.abs(row[2])));
      return `<figure><strong>${title}</strong><div class="lake-detail">
        <svg viewBox="-30 -20 60 40" aria-label="公园景观湖的三图岸线与湖心">
        ${deltas.map(([x,y],i)=>`<g data-trace="${materials[i][0]}" style="transform:translate(${x}px,${-y}px)">
          <polygon points="${outline}" fill="none"/>
          <circle r="${1.7-i*.6}"/></g>`).join('')}
        </svg></div>
        <figcaption><span>平面偏差 <b>${xy.toFixed(2)} m</b></span><span>高程偏差 <b>${h.toFixed(2)} m</b></span></figcaption></figure>`;
    };
    fit.innerHTML=`<div class="lake-legend">${materials.map(([id,name])=>`<span data-trace="${id}">${name}</span>`).join('')}</div>
      <div class="lake-compare">${figure('转换前',sources)}${converted?figure('转换后',aligned):''}</div>`;
  }
  convert.onclick=async()=>{
    if(convert.disabled || convert.hidden) return;
    busy=true;
    update();
    convert.setAttribute('aria-busy','true');
    for(const layer of fit.querySelectorAll('g')) layer.style.transform='translate(0,0)';
    await fillSourceProgress(convert,1100);
    if(!body.isConnected) return;
    record('converted');
    busy=false;
    convert.removeAttribute('aria-busy');
    show('fit',true);
  };
  check.onclick=()=>{
    if(check.hidden || !completed.has('converted'))return;
    const {target,aligned}=comparison;
    if(aligned.every(row=>row.every((v,i)=>Math.abs(v-target[i])<.005)))verify();
    else guide('公共点未重合，请重新检查图纸。',true);
  };
  show(ready() || completed.has('converted')?'fit':nextSheet()||materials[0][0]);
  return {open,pending,sheet};
}
