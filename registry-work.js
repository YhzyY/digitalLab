'use strict';

function mountRegistryWork({body,city,bounds,controls,initialSelection,cameraView,retainedResult,refined,completed,done,locked,records,record,saveRecords,finish}) {
  const layer=document.createElement('div');
  layer.className='alignment-targets registry-labels';
  let assets=cityRegistry.normalize(records,bounds), ready=false, registry, selected;
  const labels=new Map();
  let segmented=completed.has('segmented')||assets.length>0;
  body.innerHTML=`<button class="button registry-segment" type="button" disabled>一键单体化</button>
    <p class="registry-status" role="status">正在打开三维模型…</p>
    <div class="registry-tasks">
      <p data-registry-task="building">① 点击模型中的一栋楼，填写数字身份证</p>
      <p data-registry-task="bridge">② 点击模型中的一座桥，填写数字身份证</p>
    </div>
    <div class="registry-finished" hidden>
      <span role="status">楼栋和桥梁的数字身份证已挂接。</span>
      <button type="button" class="button" data-registry-next>下一步</button>
    </div>`;
  const start=body.querySelector('.registry-segment'),status=body.querySelector('.registry-status');
  const tasks=body.querySelector('.registry-tasks'),finished=body.querySelector('.registry-finished');
  const identity=document.createElement('section');
  identity.className='registry-identity';
  identity.setAttribute('aria-labelledby','registry-title');
  identity.hidden=true;
  // Share the work surface with the live view so picking and labels follow its resized canvas.
  city.root.parentElement.after(identity);
  const objects=cityRegistry.objects(bounds), byId=new Map(objects.map(object=>[object.id,object]));
  const category=kind=>kind==='building'?'建筑物':'桥梁';
  const hasBoth=()=>cityRegistry.complete(assets);
  finished.querySelector('[data-registry-next]').onclick=()=>{
    if (!hasBoth()) return;
    if (!done) record('registry',{persist:false});
    finish(selected?.id);
  };

  function refresh() {
    start.disabled=!ready||segmented||locked;
    start.hidden=segmented;
    for (const kind of ['building','bridge']) {
      const complete=assets.some(asset=>asset.kind===kind);
      const text=kind==='building'?'楼栋':'桥梁';
      const task=tasks.querySelector(`[data-registry-task="${kind}"]`);
      task.toggleAttribute('data-complete',complete);
      task.textContent=complete?'✓ '+text+'数字身份证已挂接':(kind==='building'?'①':'②')+' 点击模型中的一'+(kind==='building'?'栋楼':'座桥')+'，填写数字身份证';
    }
    finished.hidden=!hasBoth();
    if (!finished.hidden) finished.querySelector('span').textContent=
      '楼栋和桥梁均已挂接，实操得 '+cityAssessment.registryPoints+' 分。';
    tasks.hidden=!segmented||hasBoth();
    status.hidden=ready && segmented && objects.some(object=>object.kind==='building');
  }
  function showToast() {
    const toast=document.createElement('div');
    toast.className='registry-toast';toast.setAttribute('role','status');
    toast.textContent='属性挂接成功！';
    document.body.append(toast);setTimeout(()=>toast.remove(),2200);
  }
  function addLabel(asset) {
    let button=labels.get(asset.id);
    if (!button) {
      button=document.createElement('button');button.type='button';
      button.className='registry-data-label';button.hidden=true;
      button.dataset.objectId=asset.id;
      button.onclick=()=>registry.select(byId.get(asset.id));
      labels.set(asset.id,button);layer.append(button);
    }
    button.textContent=asset.name;button.title='查看'+asset.name+'的数字身份证';
  }
  function select(object) {
    selected=object;
    const saved=assets.find(asset=>asset.id===object.id);
    identity.hidden=false;
    identity.innerHTML='<header><h3 id="registry-title">数字身份证</h3></header><div class="registry-fields"></div>';
    const fields=identity.querySelector('.registry-fields');
    if (saved) {
      const details=document.createElement('dl');
      for (const [key,value] of [['对象编号',saved.id],['对象类别',category(saved.kind)],['对象名称',saved.name],
        ...(saved.kind==='building'?[['用途',saved.usage],['层数',saved.floors+'层']]:[['限速',saved.speed+' km/h']])]) {
        const term=document.createElement('dt'),definition=document.createElement('dd');
        term.textContent=key;definition.textContent=value;details.append(term,definition);
      }
      fields.append(details);return;
    }
    if (locked) { fields.textContent='此对象尚未挂接属性。';return; }
    const form=document.createElement('form');
    function input(labelText,name,options,placeholder) {
      const label=document.createElement('label');label.textContent=labelText;
      const field=document.createElement(options?'select':'input');
      field.name=name;field.id='registry-'+name;field.required=true;label.htmlFor=field.id;
      if (options) {
        field.add(new Option('请选择',''));
        for (const [value,text] of options) field.add(new Option(text,value));
      } else { field.type='text';field.maxLength=40;field.placeholder=placeholder; }
      label.append(field);
      form.append(label);
      return field;
    }
    const code=input('对象编号','id',null,'');
    code.required=false;
    code.readOnly=true;
    code.value=object.id;
    input('对象类别','category',[['building','建筑物'],['bridge','桥梁']]);
    input('对象名称','name',null,object.kind==='building'?'例如：教学主楼':'例如：景观桥');
    if (object.kind==='building') {
      input('用途','usage',cityRegistry.usages.map(value=>[value,value]));
      input('层数','floors',Array.from({length:30},(_,i)=>[String(i+1),(i+1)+'层']));
    } else input('限速','speed',cityRegistry.speeds.map(value=>[String(value),value+' km/h']));
    const error=document.createElement('p');error.className='registry-error';error.setAttribute('role','alert');
    const confirm=document.createElement('button');confirm.className='button';confirm.type='submit';confirm.textContent='确认挂接';
    form.append(error,confirm);fields.append(form);
    form.onsubmit=event=>{
      event.preventDefault();
      if (selected!==object||locked) return;
      const data=new FormData(form);
      if (data.get('category')!==object.kind) { error.textContent='请核对所选对象：这是'+category(object.kind)+'。';return; }
      const candidate={id:object.id,kind:object.kind,name:data.get('name'),
        ...(object.kind==='building'?{usage:data.get('usage'),floors:Number(data.get('floors'))}:{speed:Number(data.get('speed'))})};
      const valid=cityRegistry.normalize([candidate],bounds)[0];
      if (!valid) { error.textContent='请填写完整的对象名称和属性。';return; }
      assets=assets.filter(asset=>asset.id!==object.id).concat(valid);
      record(object.kind,{persist:false});
      if (hasBoth()) record('registry',{persist:false});
      saveRecords(assets);addLabel(valid);showToast();refresh();select(object);
      city.requestFrame();
    };
  }
  start.onclick=()=>{
    if (start.disabled) return;
    start.disabled=true;start.setAttribute('aria-busy','true');start.textContent='正在识别并切割…';
    status.textContent='正在读取建筑、道路、水系和树木的轮廓…';
    registry.start(()=>{
      if (!body.isConnected) return;
      segmented=true;record('segmented');start.removeAttribute('aria-busy');
      status.textContent='切割完成！模型已被分割成独立的建筑、道路、水系和树木对象，接下来请为单体对象挂接属性。';
      refresh();
    });
  };
  const model=city.mountAlignment({bounds,controls,cameraView,retainedResult,refined,reuseProduct:true,overlays:[layer],
    updateSequence(_,project) {
      for (const [id,button] of labels) {
        const object=byId.get(id);
        const x=Math.max(bounds.minX+1,Math.min(bounds.maxX-1,object.x));
        const z=Math.max(bounds.minZ+1,Math.min(bounds.maxZ-1,object.z));
        const [left,top,visible]=project({x,y:object.y+object.h+2,z});
        button.hidden=!ready||!visible;
        if (!button.hidden) {button.style.left=left+'px';button.style.top=top+'px';}
      }
      return false;
    },
  });
  city.root.append(layer);
  registry=city.mountRegistry({bounds,layer,onPick:select});
  for (const asset of assets) addLabel(asset);
  function activate(success) {
    if (!body.isConnected) return;
    ready=!!success;
    if (ready&&segmented) {
      registry.enable();
      if (byId.has(initialSelection)) registry.select(byId.get(initialSelection));
    }
    status.textContent=!ready?'暂时无法打开三维模型，请刷新后重试。':
      hasBoth()?'点击蓝色名称标签，查看对象的数字身份证。':segmented?'请在模型中点击一栋楼和一座桥，为它们挂接属性。':'点击“一键单体化”，识别模型中的独立对象。';
    if (ready&&!objects.some(object=>object.kind==='building')) status.textContent='当前测区未包含楼栋。请在第 1 步扩大测区，再完成楼栋建档。';
    refresh();city.requestFrame();
  }
  if (retainedResult) activate(true);
  else if (model) {model.restore(true);model.restoreTextured(refined).catch(()=>false).then(activate);}
  else activate(false);
}
