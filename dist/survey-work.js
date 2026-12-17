'use strict';

globalThis.surveyWork = (() => {
  const requirements = {
    1: [['bounds', '落定测区边界']],
    2: cityExperiment.materials,
    3: cityExperiment.referenceTasks,
    4: [['control', '获取外业测量坐标']],
    5: [['capture', '完成航带采集']],
    6: [['bank', '核验滨河步道'], ['corner', '核验建筑转角'], ['glare', '核验桥台护岸']],
    7: [['stitched', '自动拼接照片'], ['gcp1', '关联控制点1'], ['gcp2', '关联控制点2'], ['gcp3', '关联控制点3']],
    8: [['products', '完成三角网与纹理映射'], ['refined', '完成 AI 修模']],
    9: [['check1', '量测检查点1'], ['check2', '量测检查点2'], ['check3', '量测检查点3'], ['residuals', '生成质检报告']],
    10: [['segmented', '完成模型单体化'], ['building', '挂接楼栋属性'], ['bridge', '挂接桥梁属性'], ['registry', '完成城市对象建档']],
  };

  function element(tag, parent, label, className) {
    const el = document.createElement(tag);
    if (label !== undefined) el.textContent = label;
    if (className) el.className = className;
    parent.append(el);
    return el;
  }

  function action(parent, label, fn) {
    const button = element('button', parent, label);
    button.type = 'button';
    button.addEventListener('click', fn);
    return button;
  }


  function plan(parent, label) {
    const node = element('div', parent, '', 'sw-plan');
    node.setAttribute('aria-label', label);
    node.setAttribute('role', 'group');
    const canvas = element('canvas', node);
    canvas.width = 640;
    canvas.height = 300;
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    return {node, ctx};
  }

  function terrain(ctx) {
    ctx.fillStyle = '#e0e8d8';
    ctx.fillRect(0, 0, 640, 300);
    ctx.fillStyle = '#a4cbd2';
    ctx.beginPath(); ctx.moveTo(485, 0); ctx.lineTo(553, 160); ctx.lineTo(534, 300); ctx.lineTo(640, 300); ctx.lineTo(640, 0); ctx.fill();
    ctx.fillStyle = '#b2bfb3';
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        ctx.fillRect(22 + i * 76, 10 + j * 106, 48, 58);
      }
    }
    ctx.fillStyle = '#f8f5ea';
    ctx.fillRect(0, 79, 512, 21);
    ctx.fillRect(241, 0, 18, 300);
    ctx.font = '15px sans-serif';
    ctx.fillStyle = '#486051';
    ctx.fillText('临江大道', 46, 95);
    ctx.fillText('河段', 564, 150);
  }

  function extent(ui) {
    ui.hint('在主画面的航拍底图上圈定范围，再应用测区。后续的道路、建筑、河道和设备均按所选边界显示。');
  }

  // Keep one cropped canvas for both the controller and its enlarged view.
  function showFlightImage(ui,bounds,summary) {
    const preview=element('figure',ui.map,undefined,'flight-preview');
    const city=ui.map.querySelector('.interactive-city');
    if(city)city.hidden=true;
    const feedback=element('p',preview,'正在加载测区航拍图…');
    feedback.setAttribute('role','status');
    const inspect=action(ui.status,'检查图像',()=>{
      const dialog=document.createElement('dialog');
      dialog.className='device-dialog source-dialog flight-image-dialog';
      dialog.setAttribute('aria-label','检查采集图像');
      action(dialog,'关闭 ×',()=>dialog.close()).className='dialog-close';
      document.body.append(dialog);
      dialog.append(preview);
      dialog.addEventListener('close',()=>{
        if(ui.map.isConnected)ui.map.append(preview);
        dialog.remove();
      },{once:true});
      dialog.showModal();
    });
    inspect.className='flight-inspect';
    inspect.setAttribute('aria-haspopup','dialog');
    inspect.disabled=true;
    const image=new Image();
    image.onload=()=>{
      if(!preview.isConnected)return;
      const {x,y,width,height}=citySurveyMap.imageCrop(bounds,image.naturalWidth,image.naturalHeight);
      const canvas=document.createElement('canvas');
      canvas.width=Math.round(width);
      canvas.height=Math.round(height);
      canvas.setAttribute('role','img');
      canvas.setAttribute('aria-label','第 1 步所选测区的连续航拍影像');
      canvas.getContext('2d').drawImage(image,x,y,width,height,0,0,canvas.width,canvas.height);
      preview.replaceChildren(canvas);
      const size=[bounds.maxX-bounds.minX,bounds.maxZ-bounds.minZ].map(value=>Number(value.toFixed(1)));
      element('figcaption',preview,'测区航拍影像 · '+size.join(' × ')+' m','flight-image-size');
      inspect.disabled=false;
    };
    image.onerror=()=>{
      if(!preview.isConnected)return;
      feedback.textContent='暂时无法加载航拍图。';
      action(feedback,'重新加载',()=>{feedback.textContent='正在加载测区航拍图…';image.src=ui.photoUrl(0);});
    };
    image.src=ui.photoUrl(0);
    return ()=>{
      preview.remove();
      if(city)city.hidden=false;
      summary.textContent='蓝框表示照片图幅，颜色越深，影像重叠越多。';
    };
  }

  function flight(ui) {
    const {flightParameters, normalizeFlightSettings} = cityExperiment;
    const form = element('div',ui.main,undefined,'flight-parameters');
    const inputs = flightParameters.map(({id,label,unit,min,max,best}) => {
      const row = element('div',form,undefined,'flight-parameter');
      const caption = element('label',row,label);
      caption.htmlFor = 'flight-' + id;
      const value = element('output',caption);
      const scale = element('div',row,undefined,'flight-range');
      const input = element('input',scale);
      Object.assign(input,{id:caption.htmlFor, type:'range', min, max, value:ui.flightSettings[id], disabled:ui.locked});
      value.setAttribute('for',input.id);
      const track = element('div',scale,undefined,'flight-best-track');
      const bestLabel = element('span',track,undefined,'flight-best');
      bestLabel.id = input.id + '-best';
      bestLabel.style.left = (best-min)/(max-min)*100 + '%';
      element('span',bestLabel,'最佳' + label + ' · ' + best + unit);
      input.setAttribute('aria-describedby',bestLabel.id);
      const refresh = () => {
        value.textContent = '（' + input.value + unit + '）';
        input.setAttribute('aria-valuetext',input.value + unit);
      };
      input.addEventListener('input',refresh);
      refresh();
      return [id,input];
    });
    const bounds = ui.visual.bounds || citySurveyMap.extent;
    const readSettings = () => normalizeFlightSettings(Object.fromEntries(inputs.map(([id,input])=>[id,input.valueAsNumber])));
    function draw() {
      const plan = cityExperiment.planSurveyFlight(bounds,ui.chosen,readSettings());
      ui.paintFlight(plan.footprints);
      return plan;
    }
    let leavePreview;
    for (const [,input] of inputs) {
      input.addEventListener('input',() => {
        leavePreview?.();
        leavePreview=null;
        ui.updateFlightSettings(readSettings());
        draw();
        if (ui.chosen) ui.say('参数已调整，请按新参数飞行采集。');
      });
      input.addEventListener('change',ui.saveFlightSettings);
    }
    const captured=ui.completed.has('capture');
    const summary=ui.hint(captured?'查看航拍成果，点平板右上角的 × 进入下一步。':'蓝框表示照片图幅，颜色越深，影像重叠越多。');
    const {passes,footprints}=draw();
    if(captured) {
      ui.say('已采集 '+passes.length+' 条航带、'+footprints.length+' 幅模拟影像。 ');
      leavePreview=showFlightImage(ui,bounds,summary);
    }
  }

  function registry(ui) {
    const water=ui.chosen==='water';
    const fixtures=water ? [
      ['RV-01','河岸断面 · 岸顶高程 3.10 m','river'],['L-01','低洼路面 · 积水深度以 cm 记录','low'],
    ] : [
      ['R-A','临江大道 · 通行方向与道路断面','road'],['B-01','沿街楼体 · 轮廓与屋顶高程','building'],
    ];
    ui.hint('依据原始测绘记录为两个待入库对象确定类别，检查编号和字段后写入对象索引。');
    const options=[['road','道路断面'],['building','建筑'],['river','河段'],['low','低洼路段']];
    const controls=fixtures.map(([id,name])=>{
      const row=element('div',ui.main,'','sw-file');
      element('strong',row,id);element('span',row,name);
      return appendChoice(row,'类别',options);
    });
    action(ui.main,'写入对象索引',()=>{
      const invalid=fixtures.findIndex((obj,i)=>controls[i].value!==obj[2]);
      if(invalid>=0) return ui.say('请复核 '+fixtures[invalid][0]+' 的业务字段和要素类。');
      ui.finish('已归档 '+fixtures.map(obj=>obj[0]).join('、')+'，后续设备关联可按编号定位。');
    });
  }

  const exercises=[extent,null,null,null,flight,null,null,null,null,registry];
  function open(number,kit) {
    const [id,label]=requirements[number][0];
    const main=element('section',kit.body,'','sw-work');
    const status=element('p',main,kit.completed.has(id)?'已记录 · '+label:'','sw-status');
    status.setAttribute('role','status');
    const ui={...kit,main,status,
      hint:msg=>element('p',main,msg,'sw-hint'),
      say:msg=>{status.textContent=msg;},
      finish:msg=>{kit.signal?.({kind:id,label,progress:1});kit.record(id);status.textContent=msg;status.dataset.done='true';},
    };
    exercises[number-1](ui);
    (kit.statusHost || main).append(status);
  }
  return {requirements,open};
})();
