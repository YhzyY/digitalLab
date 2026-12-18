'use strict';

function makeQualityReportImage(table) {
  const canvas=document.createElement('canvas');
  canvas.width=1920;
  canvas.height=2*(98+table.tBodies[0].rows.length*106);
  const ctx=canvas.getContext('2d');
  ctx.scale(2,2);
  ctx.fillStyle='#fffefa';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.textBaseline='middle';
  const columns=[24,192,450,707];
  const family='"PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.font='700 25px '+family;
  ctx.fillStyle='#234b3d';
  ctx.fillText('质检报告　/　'+table.caption.textContent,24,27);
  [...table.rows].forEach((row,index)=>{
    const y=index?98+(index-1)*106:55;
    ctx.fillStyle=index%2?'#f9faf5':'#eaf2e9';
    ctx.fillRect(0,y,canvas.width,index?105:42);
    ctx.fillStyle='#24473b';
    [...row.cells].forEach((cell,column)=>{
      ctx.font=(cell.tagName==='TH'?'700 ':'')+'23px '+family;
      const lines=cell.children.length?[...cell.children].map(node=>node.textContent):[cell.textContent];
      lines.forEach((line,i)=>ctx.fillText(line,columns[column],y+(index?25:22)+i*27));
    });
  });
  return canvas.toDataURL('image/png');
}

function mountQualityWork({body,mount,showGoal,city,bounds,controls,checks,cameraView,retainedResult,refined,completed,done,locked,record,finish}) {
  const layer=document.createElement('div');
  layer.className='alignment-targets quality-markers';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const initialReport=done||completed.has('residuals');
  const {plane:planeLimit,height:heightLimit}=cityExperiment.checkpointLimits;
  const passed=checks.length===3&&checks.every(({plane,height})=>plane<=planeLimit&&height<=heightLimit);
  body.innerHTML=`<p class="quality-status" role="status"></p>
    <table class="field-record quality-table"><caption>检查点量测记录（坐标单位 m）</caption>
      <thead><tr><th scope="col">检查点</th><th scope="col">外业实测坐标</th><th scope="col">模型量测坐标</th><th scope="col">误差</th></tr></thead>
      <tbody></tbody>
    </table>
    <div class="quality-report-actions">
      <button class="button" type="button" data-quality-generate disabled>生成质检报告</button>
      <button class="button" type="button" data-quality-next hidden>下一步</button>
    </div>`;
  const table=body.querySelector('table');
  const status=body.querySelector('.quality-status');
  const generate=body.querySelector('[data-quality-generate]');
  const next=body.querySelector('[data-quality-next]');
  const rows=checks.map(({field,model,plane,height},index)=>{
    const line=table.tBodies[0].insertRow();
    const label=document.createElement('th');
    label.scope='row';
    label.textContent=field.name;
    line.append(label);
    writeCoordinates(line.insertCell(),field,2);
    const modelCell=line.insertCell(), errorCell=line.insertCell();
    const marker=document.createElement('button');
    marker.className='quality-marker';
    marker.type='button';
    marker.hidden=true;
    marker.dataset.qualityPoint=String(index+1);
    marker.textContent=field.name;
    marker.title='量测'+field.name;
    layer.append(marker);
    return {id:'check'+(index+1),field,model,plane,height,modelCell,errorCell,marker};
  });

  function writeLines(cell,lines) {
    for (const text of lines) {
      const line=document.createElement('span');
      line.textContent=text;
      cell.append(line);
    }
  }
  function writeCoordinates(cell,coordinates,places) {
    writeLines(cell,['X','Y','H'].map(axis=>axis+' '+coordinates[axis].toFixed(places)));
  }
  function reveal(row) {
    row.marker.dataset.measured='';
    row.errorCell.removeAttribute('aria-busy');
    row.errorCell.replaceChildren();
    const cm=value=>(value*100).toFixed(1)+' cm';
    writeLines(row.errorCell,['平面 '+cm(row.plane),'高程 '+cm(row.height)]);
  }
  let sceneReady=false;
  function refresh() {
    const measured=rows.filter(row=>row.marker.hasAttribute('data-measured')).length;
    for (const {marker} of rows) marker.disabled=!sceneReady||locked||marker.hasAttribute('data-measured')||marker.hasAttribute('aria-busy');
    generate.disabled=locked||initialReport||rows.length!==3||measured!==3;
    status.textContent=rows.length!==3?'请返回第 4 步核对三个外业检查点。':
      measured===3?'':`点选模型中的检查点标签，记录模型量测坐标（已量测 ${measured} / 3）`;
  }
  for (const row of rows) {
    if (initialReport||completed.has(row.id)) {
      writeCoordinates(row.modelCell,row.model,3);
      reveal(row);
    }
    row.marker.onclick=async()=>{
      if (row.marker.disabled) return;
      row.marker.setAttribute('aria-busy','true');
      refresh();
      if (!reduced) await flyCoordinates(row);
      if (!body.isConnected) return;
      writeCoordinates(row.modelCell,row.model,3);
      row.errorCell.setAttribute('aria-busy','true');
      row.errorCell.innerHTML='<span class="quality-calculating" role="status" aria-label="正在计算误差"><i></i><i></i><i></i></span>';
      await new Promise(resolve=>setTimeout(resolve,900));
      if (!body.isConnected) return;
      row.marker.removeAttribute('aria-busy');
      reveal(row);
      if (!reduced) row.errorCell.animate([{opacity:0},{opacity:1}],{duration:250});
      record(row.id);
      refresh();
      if (!generate.disabled) generate.focus({preventScroll:true});
    };
  }

  async function flyCoordinates({field,marker,model,modelCell}) {
    const start=marker.getBoundingClientRect();
    const card=document.createElement('div');
    card.className='quality-reading';
    card.setAttribute('aria-hidden','true');
    card.textContent=field.name+' · 模型量测坐标';
    writeCoordinates(card,model,3);
    document.body.append(card);
    const left=Math.min(innerWidth-card.offsetWidth-8,Math.max(8,start.left+start.width/2-card.offsetWidth/2));
    const top=Math.max(8,start.top-card.offsetHeight-8);
    Object.assign(card.style,{left:left+'px',top:top+'px'});
    const end=modelCell.getBoundingClientRect();
    try {
      await card.animate([
        {opacity:0,transform:'translateY(7px) scale(.92)'},
        {opacity:1,transform:'none',offset:.17},
        {opacity:1,transform:'none',offset:.57},
        {opacity:.15,transform:`translate(${end.left+end.width/2-left-card.offsetWidth/2}px,${end.top+end.height/2-top-card.offsetHeight/2}px) scale(.25)`},
      ],{duration:1150,easing:'ease-in-out',fill:'forwards'}).finished;
    } finally { card.remove(); }
  }

  function showReport() {
    next.hidden=false;
    generate.hidden=status.hidden=true;
    const report=document.createElement('figure');
    report.className='quality-report';
    const image=document.createElement('img');
    image.alt='质检报告';
    image.src=makeQualityReportImage(table);
    const outcome=document.createElement('figcaption');
    outcome.setAttribute('role','status');
    outcome.className='quality-result';
    outcome.dataset.passed=String(passed);
    outcome.textContent=(passed?'三处检查点均通过':'存在超限检查点，请复核')+
      '　·　实验限差　平面 '+(planeLimit*100)+' cm　高程 '+(heightLimit*100)+' cm';
    report.append(image,table,outcome);
    mount.append(report);
    if (body.closest('[data-view="tool"]')) showGoal();
  }
  next.onclick=finish;
  generate.onclick=()=>{
    if (generate.disabled) return;
    generate.disabled=true;
    record('residuals');
    showReport();
    next.focus({preventScroll:true});
  };
  if (initialReport&&rows.length===3) showReport();
  refresh();

  const scene=city.mountAlignment({bounds,controls,cameraView,retainedResult,refined,reuseProduct:true,overlays:[layer],
    updateSequence(_,project) {
      if (!next.hidden) return false;
      const placed=[];
      for (const {field,marker} of rows) {
        const [x,y,visible]=project({x:field.x,y:field.elevation+.14,z:field.z});
        let shift=0;
        while (placed.some(([px,py])=>Math.abs(px-x)<71&&Math.abs(py-y+shift)<28)) shift+=29;
        marker.hidden=!sceneReady||!visible;
        if (marker.hidden) continue;
        placed.push([x,y-shift]);
        marker.style.left=x+'px';
        marker.style.top=y-shift+'px';
        marker.style.setProperty('--marker-stem',8+shift+'px');
      }
      return false;
    },
  });
  city.root.append(layer);
  function activate(ready) {
    if (!body.isConnected) return;
    sceneReady=ready;
    refresh();
    if (!ready && !initialReport) status.textContent='暂时无法打开三维模型。请刷新页面后重试。';
  }
  if (retainedResult) activate(true);
  else if (scene) {
    scene.restore(true);
    scene.restoreTextured(refined).catch(()=>false).then(activate);
  } else activate(false);
}
