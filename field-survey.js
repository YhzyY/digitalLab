'use strict';

// The planning sheet and rover locator share the station's original print.
// Crop it to the approved extent, keeping a single metre-to-paper transform.
function mountFieldSurvey({root,mount,body,plan,goal,bounds,points,done,locked,savePoints,finish}) {
  const {surveyKinds,surveyLimit,surveyPointsInBounds,surveyRows,controlsCanLocate} = cityExperiment;
  const {extent,surveySurface}=citySurveyMap;
  const width=bounds.maxX-bounds.minX, depth=bounds.maxZ-bounds.minZ;
  const sx=plan.width/(extent.maxX-extent.minX), sy=plan.height/(extent.maxZ-extent.minZ);
  const total=surveyLimit*2;
  const count=kind=>points.filter(p=>p.kind===kind).length;
  const measured=()=>points.filter(p=>p.rtk).length;
  const complete=()=>points.length===total && measured()===total;
  let mode='', cursor, field;
  mount.innerHTML=`<div class="pin-sheet">
    <canvas tabindex="0" aria-label="测区布点图。选择点位类型后，点击图纸，或用方向键移动并按回车插针。"></canvas>
    <div class="pin-layer"></div><i class="survey-keyboard-cursor" hidden></i>
  </div>`;
  const sheet=mount.querySelector('.pin-sheet'), canvas=sheet.querySelector('canvas');
  canvas.width=Math.round(width*sx);
  canvas.height=Math.round(depth*sy);
  canvas.getContext('2d').drawImage(plan,(bounds.minX-extent.minX)*sx,(bounds.minZ-extent.minZ)*sy,
    width*sx,depth*sy,0,0,canvas.width,canvas.height);
  sheet.style.setProperty('--sheet-ratio',canvas.width/canvas.height);
  const layer=sheet.querySelector('.pin-layer');
  const cross=sheet.querySelector('i');
  body.innerHTML=`<div class="field-survey-actions">
      ${Object.entries(surveyKinds).map(([kind,label])=>`<button type="button" class="button secondary" data-place="${kind}" aria-pressed="false">布设${label} <span data-point-count="${kind}"></span></button>`).join('')}
      <button type="button" class="button secondary" data-undo-pin>撤回上一针</button>
      <button type="button" class="button" data-field-measure>派出外业人员</button>
    </div>
    <p class="field-survey-status" role="status"></p>
    <div class="field-measure-result"></div>`;
  const controls=body.querySelector('.field-survey-actions');
  const dispatch=body.querySelector('[data-field-measure]');
  const undo=body.querySelector('[data-undo-pin]');
  const status=body.querySelector('.field-survey-status');
  const output=body.querySelector('.field-measure-result');
  const screen=p=>[(p.x-bounds.minX)/width,(p.z-bounds.minZ)/depth];
  function position(node,point) {
    const [u,v]=screen(point);
    node.style.left=(u*100)+'%';
    node.style.top=(v*100)+'%';
  }
  function warn(message) {
    status.classList.add('pin-warning');
    status.textContent=message;
  }
  function refresh(message,newPin=false) {
    status.classList.remove('pin-warning');
    const all=points.length===total, reviewed=done||complete();
    const rows=surveyRows(points);
    // Points are appended or explicitly undone. Keep each existing pin in place.
    rows.forEach(({name,kind},i)=>{
      let pin=layer.children[i];
      if(!pin){
        pin=document.createElement('span');
        pin.className=newPin?'survey-pin dropping':'survey-pin';
        pin.dataset.kind=kind;
        position(pin,points[i]);
        layer.append(pin);
      }
      if(pin.textContent!==name.at(-1))pin.textContent=name.at(-1);
      pin.setAttribute('aria-label',name+(points[i].rtk?'，已测':''));
    });
    sheet.dataset.mode=mode;
    controls.hidden=reviewed||locked;
    for (const kind of Object.keys(surveyKinds)) {
      const button=controls.querySelector('[data-place="'+kind+'"]');
      button.disabled=count(kind)>=surveyLimit;
      button.setAttribute('aria-pressed',String(mode===kind));
      button.querySelector('span').textContent=count(kind)+' / '+surveyLimit;
    }
    undo.disabled=!points.some(p=>!p.rtk);
    dispatch.disabled=!all;
    dispatch.textContent=measured()?'接收外业组记录':'派出外业人员';
    status.textContent=message || (all
      ? measured()?'保留已测点位，剩余点位由外业组模拟测量。':'六个点位已布设。请实操测量第一针，其余五点由外业组模拟测量。'
      :'先选点位类型，再在图上插针。控制点用于平差，检查点用于独立检验。');
    if (!reviewed) return;
    status.textContent=all?'红针为控制点，蓝针为检查点。坐标采用测区局部坐标系，单位为米。':'本次记录沿用早期测量成果。';
    if (!all) return;
    output.innerHTML=`<table class="field-record">
      <caption>外业测量记录表${complete()?' · GNSS RTK 固定解':''}</caption>
      <thead><tr><th>点位</th><th>X 东向</th><th>Y 北向</th><th>高程 H</th><th>地物</th><th>来源</th></tr></thead>
      <tbody>${rows.map(row=>`<tr${row.measuredBy==='student'?' data-self':''}><th scope="row">${row.name}</th><td>${row.X.toFixed(2)}</td>
        <td>${row.Y.toFixed(2)}</td><td>${row.H.toFixed(2)}</td><td>${row.surface}</td>
        <td>${row.measuredBy==='student'?'本人实操':row.measuredBy==='team'?'外业组模拟':'已有记录'}</td></tr>`).join('')}</tbody></table>`;
    if(!done&&!locked) {
      const submit=document.createElement('button');
      submit.type='button';
      submit.className='button';
      submit.dataset.saveSurvey='';
      submit.textContent='保存测量记录';
      submit.onclick=()=>{if(complete() && body.isConnected)finish();};
      output.append(submit);
    }
  }
  function place(x,z) {
    if(locked||done||field||complete())return;
    if(!mode)return warn('请先选择要布设的点位类型。');
    const {surface}=surveySurface(x,z);
    if(['湖床','河床','屋顶'].includes(surface)){
      return warn('此处为'+surface+'，请在开阔、可立杆的地面选点。');
    }
    const next=surveyPointsInBounds([...points,{kind:mode,x,z,rtk:false}],bounds);
    if(next.length===points.length){return warn('请在测区内与已有点位相距至少 1 米的地方落针。');}
    const controls=next.filter(p=>p.kind==='control');
    if (mode==='control' && controls.length===surveyLimit && !controlsCanLocate(controls,bounds)) {
      return warn('三个控制点太接近同一直线，请将第三针移向另一侧。');
    }
    points=next;
    savePoints(points);
    const label=surveyKinds[mode]+count(mode);
    if(count(mode)===surveyLimit)mode='';
    refresh(points.length===total?'':label+'已标记。'+(mode?'继续布设'+surveyKinds[mode]+'。':'请选择另一类点位。'),true);
  }
  for(const button of controls.querySelectorAll('[data-place]')){
    button.onclick=()=>{
      mode=button.dataset.place;
      refresh('在图纸上选择'+surveyKinds[mode]+(count(mode)+1)+'的位置，尽量分散布点。');
      canvas.focus({preventScroll:true});
    };
  }
  canvas.onclick=e=>{
    const box=canvas.getBoundingClientRect();
    cross.hidden=true;
    place(bounds.minX+(e.clientX-box.left)*width/box.width,bounds.minZ+(e.clientY-box.top)*depth/box.height);
  };
  canvas.onkeydown=e=>{
    if(!mode)return;
    const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    cursor??={x:bounds.minX+width/2,z:bounds.minZ+depth/2};
    if(Object.hasOwn(arrows,e.key)){
      const [dx,dz]=arrows[e.key], step=e.shiftKey?1:5;
      cursor.x=Math.max(bounds.minX,Math.min(bounds.maxX,cursor.x+dx*step));
      cursor.z=Math.max(bounds.minZ,Math.min(bounds.maxZ,cursor.z+dz*step));
      position(cross,cursor);
      cross.hidden=false;
    }else if(e.key==='Enter'||e.key===' ')place(cursor.x,cursor.z);
    else return;
    e.preventDefault();
  };
  undo.onclick=()=>{
    const index=points.findLastIndex(p=>!p.rtk);
    if(index<0 || done || locked)return;
    mode=points[index].kind;
    layer.children[index].remove();
    points=points.filter((_,i)=>i!==index);
    savePoints(points);
    refresh('已撤针，可重新布设'+surveyKinds[mode]+'。');
  };
  function returnToDesk() {
    if(!field)return;
    field.remove();
    field=null;
    delete root.dataset.field;
    root.querySelector('.workspace').inert=false;
    goal();
    refresh();
    (output.querySelector('button')||dispatch).focus({preventScroll:true});
  }
  dispatch.onclick=()=>{
    if(field||done||locked||points.length!==total||complete())return;
    // Earlier partial surveys already include a student observation.
    if(measured()){
      points=cityExperiment.completeSurvey(points);
      savePoints(points);
      refresh();
      return;
    }
    field=document.createElement('section');
    field.className='rtk-scene';
    field.setAttribute('aria-label','GNSS RTK 外业测量');
    root.querySelector('.workspace').inert=true;
    root.dataset.field='outdoor';
    root.append(field);
    runRover(field,{points,canvas,screen,goal,returnToDesk,
      record(index,fix) {
        points=cityExperiment.completeSurvey(points,index,fix);
        savePoints(points);
        return points;
      }});
  };
  refresh();
  return {returnToDesk,act(){
    if(field)field.querySelector('[data-rover-action]:not(:disabled)')?.click();
    else if(!done&&!locked)(output.querySelector('button')||dispatch).click();
  }};
}
// The pole, bubble and reference station are the controls. The inset locates
// the active point on the same sheet, independently of the instrument view.
function runRover(field,{points,canvas,screen,goal,returnToDesk,record}) {
  const {rtkBase:base,poleHeight,simulateBaseline,surveyRows}=cityExperiment;
  const index=0;
  const name=surveyRows(points)[index].name;
  let stage, bubble, fix;
  field.innerHTML=`<div class="rtk-world" aria-hidden="true"></div>
    <div class="rtk-log">
      <strong>GNSS RTK 模拟<span data-solution>未接差分</span></strong>
      <canvas width="370" height="240" aria-label="测区点位与当前测站"></canvas>
      <p data-position></p>
      <output aria-live="polite"></output>
    </div>
    <div class="rtk-rod" hidden>天线参考点<br>杆高 ${poleHeight.toFixed(3)} m</div>
    <form class="rtk-height" hidden>
      <label for="pole-height">杆尖至天线参考点的垂高（m）</label>
      <div><input id="pole-height" type="number" step="0.001" min="0" required inputmode="decimal" placeholder="读取杆高">
      <button type="submit">确认杆高</button></div><p role="alert"></p>
    </form>
    <button type="button" class="rtk-level" aria-label="整平圆水准器，拖动气泡至中心，或用方向键调整" hidden><i></i></button>
    <button type="button" class="game-key rtk-action" data-rover-action></button>`;
  const find=s=>field.querySelector(s);
  const heightForm=find('.rtk-height'), height=find('input');
  const action=find('.rtk-action'), level=find('.rtk-level'), result=find('output');
  const instrument=find('[data-solution]'), mini=find('canvas'), ctx=mini.getContext('2d');
  function locator(){
    const scale=Math.min(mini.width/canvas.width,mini.height/canvas.height);
    const w=canvas.width*scale,h=canvas.height*scale,x=(mini.width-w)/2,y=(mini.height-h)/2;
    ctx.clearRect(0,0,mini.width,mini.height);
    ctx.drawImage(canvas,x,y,w,h);
    const [bx,by]=screen({x:base.X,z:-base.Y});
    const [rx,ry]=screen(points[index]);
    if(stage!=='base'){
      ctx.save();
      ctx.strokeStyle='#175563';ctx.lineWidth=4;ctx.setLineDash([7,4]);
      ctx.beginPath();ctx.moveTo(x+bx*w,y+by*h);ctx.lineTo(x+rx*w,y+ry*h);ctx.stroke();
      ctx.fillStyle='#133e45';ctx.fillRect(x+bx*w-13,y+by*h-13,26,26);
      ctx.fillStyle='#ffe4a0';ctx.font='bold 20px sans-serif';ctx.textAlign='center';
      ctx.fillText('B',x+bx*w,y+by*h+7);ctx.restore();
    }
    points.forEach((point,i)=>{
      const [u,v]=screen(point);
      ctx.beginPath();
      ctx.arc(x+u*w,y+v*h,i===index?13:8,0,2*Math.PI);
      ctx.fillStyle=point.rtk?'#10653c':point.kind==='control'?'#cc3324':'#2466ab';
      ctx.fill();ctx.strokeStyle=i===index?'#ffce34':'#fff';ctx.lineWidth=i===index?6:2;ctx.stroke();
    });
    find('[data-position]').textContent=name+' · 本人实操';
  }
  function showReduction(row) {
    // Both the field display and the desk ledger use the recorded pole-tip coordinates.
    const signed=d=>(d<0?'− ':'+ ')+Math.abs(d).toFixed(2);
    const antenna=(base.H+fix.dH).toFixed(2);
    result.innerHTML=`<span>基站 B 天线坐标 ＋ 基线增量 ＝ 流动站天线坐标（m）</span>
      <span class="rtk-equations">
      ${['X','Y','H'].map((k,i)=>`<b>${['X 东','Y 北','H 高'][i]}</b><span>${base[k].toFixed(2)}</span>
        <span>${signed(fix['d'+k])}</span><span>＝ ${(base[k]+fix['d'+k]).toFixed(2)}</span>`).join('')}
      </span>
      <span>杆尖对中且杆身竖直，X、Y 不变。地面高程要扣除杆高。</span>
      <b class="rtk-subtract">H ＝ ${antenna} − ${fix.poleHeight.toFixed(3)} ＝ ${row.H.toFixed(2)} m</b>
      <span class="rtk-ground"><b>${row.name} · 地面点（m）</b>
        ${['X','Y','H'].map(k=>`<span>${k} <b data-ground="${k}">${row[k].toFixed(2)}</b></span>`).join('')}
      </span>`;
  }
  function prompt(state,hint,label) {
    stage=field.dataset.phase=state;
    goal('滨河外业点 · '+name,hint);
    action.hidden=!label;
    action.disabled=!label;
    if(label){
      action.innerHTML='<kbd>E</kbd>'+label;
      action.focus({preventScroll:true});
    }
  }
  async function acquire() {
    level.hidden=true;
    prompt('fix','保持对中和整平，等待固定解');
    instrument.textContent='浮点解';
    const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:720;
    await new Promise(resolve=>setTimeout(resolve,duration));
    if (!field.isConnected) return;
    fix=simulateBaseline(points[index],height.valueAsNumber);
    instrument.textContent='固定解';
    result.textContent='已解算两站天线间的基线，已换算到测区平面坐标和统一高程基准。';
    prompt('fixed','固定解稳定，记录后核对 X、Y、H','观测并记录');
  }
  function adjust(x,y) {
    if(stage!=='level')return;
    const limit=Math.max(1,Math.hypot(x,y)/.38);
    bubble=[x/limit,y/limit];
    const dot=level.querySelector('i');
    dot.style.left=(50+bubble[0]*100)+'%';
    dot.style.top=(50+bubble[1]*100)+'%';
    if(Math.hypot(...bubble)<.079)void acquire();
  }
  function aim(e){
    const box=level.getBoundingClientRect();
    adjust((e.clientX-box.left)/box.width-.5,(e.clientY-box.top)/box.height-.5);
  }
  level.onpointerdown=e=>{level.setPointerCapture(e.pointerId);aim(e);};
  level.onpointermove=e=>{if(level.hasPointerCapture(e.pointerId))aim(e);};
  level.onkeydown=e=>{
    const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(d){e.preventDefault();adjust(bubble[0]+d[0]*.06,bubble[1]+d[1]*.06);}
  };
  const center=()=>{
    instrument.textContent='差分已接入';
    prompt('center','核对点号，将杆尖对准地面标志中心','杆尖对中');
    locator();
  };
  heightForm.onsubmit=e=>{
    e.preventDefault();
    if(height.valueAsNumber!==poleHeight) {
      heightForm.querySelector('p').textContent='请读杆上的垂高标记，单位为米。';
      height.select();return;
    }
    heightForm.hidden=true;
    center();
  };
  action.onclick=async()=>{
    if(stage==='base'){
      prompt('height','读取杆高，设置流动站天线高度');
      instrument.textContent='差分已接入';
      locator();
      result.textContent=`基站 B 天线（m）　X ${base.X.toFixed(2)}　Y ${base.Y.toFixed(2)}　H ${base.H.toFixed(2)}`;
      find('.rtk-rod').hidden=false;
      heightForm.hidden=false;
      height.focus({preventScroll:true});
    }else if(stage==='center'){
      prompt('level','拖动气泡至内圈，整平对中杆');
      level.hidden=false;
      const a=.8+index*2.4;
      adjust(.29*Math.cos(a),.29*Math.sin(a));
      level.focus({preventScroll:true});
    }else if(stage==='fixed'){
      prompt('sampling','保持杆身竖直，正在采集固定解');
      instrument.textContent='观测中';
      const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:840;
      await new Promise(resolve=>setTimeout(resolve,duration));
      if(!field.isConnected)return;
      points=record(index,fix);
      showReduction(surveyRows(points)[index]);
      locator();
      instrument.textContent='已记录';
      prompt('return','已记录本点，另五点由外业组模拟测量。回站核对高亮行。','归站核对记录');
    }else if(stage==='return')returnToDesk();
  };
  prompt('base','连接已知点上的 GNSS 基准站','接入基准站差分');
  locator();
}
