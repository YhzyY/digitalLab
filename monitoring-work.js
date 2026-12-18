'use strict';

globalThis.monitoringWork=(()=>{
  const model=cityScenarios,sites=model.sites;
  const stations=cityInspection.stations,fireSite=sites.A.station,bank=sites.B.station,camera=sites.C.station;
  const requirements=Object.fromEntries(model.criteria.map((row,index)=>[index+11,row.map(key=>[key,key])]));
  function el(parent,tag,text,cls){
    const node=document.createElement(tag);
    if(text!==undefined)node.textContent=text;
    if(cls)node.className=cls;
    parent.append(node);return node;
  }
  function button(parent,label,fn){
    const b=el(parent,'button',label);b.type='button';b.onclick=fn;return b;
  }
  function table(parent,headers,rows){
    const t=el(parent,'table',undefined,'obs-table'),tr=el(el(t,'thead'),'tr');
    headers.forEach(h=>el(tr,'th',h));
    const body=el(t,'tbody');
    rows.forEach(row=>{const r=el(body,'tr');row.forEach(v=>el(r,'td',String(v)));});
    return t;
  }
  function modal(kit,title,full=false,closeLabel='关闭'){
    const dialog=el(kit.body,'dialog',undefined,'obs-dialog'+(full?' obs-full':''));
    dialog.setAttribute('aria-label',title);
    const header=el(dialog,'header');el(header,'h2',title);
    button(header,closeLabel,()=>dialog.close());
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.showModal();return dialog;
  }
  function inspectLocations(ui){
    const inventory=cityInspection;
    const heading=el(ui.main,'div',undefined,'inspection-heading');
    el(heading,'h3','设备台账');
    const count=el(heading,'output');
    const prompt=el(heading,'p','','inspection-prompt');
    prompt.setAttribute('role','status');
    const ledger=table(ui.main,['设备名称','安装位置','坐标 XYZ（m）'],[]);
    const body=ledger.tBodies[0];
    function refresh(selected,animate=false){
      const rows=inventory.rows(ui.completed);
      const pending=inventory.stations.find(s=>!ui.completed.has('found-'+s.id));
      count.textContent=rows.length+' / '+inventory.stations.length+' 台';
      prompt.hidden=!pending;
      if(pending)prompt.textContent=(rows.length?'接着':'先')+'点模型上的“'+pending.place+'”，在照片中拖框圈出'+pending.device.split(' ')[0]+'。';
      body.replaceChildren();
      if(!rows.length){
        const empty=el(el(body,'tr'),'td','框选正确后自动记录设备和坐标。每台 1 分，共 5 分。');
        empty.colSpan=3;empty.className='inspection-empty';
      }
      for(const station of rows){
        const tr=el(body,'tr');
        tr.dataset.station=station.id;
        if(animate && station.id===selected)tr.classList.add('inspection-refresh');
        tr.classList.toggle('inspection-current',station.id===selected);
        el(tr,'th',station.device).scope='row';
        el(tr,'td',station.place+' · '+station.room);
        el(tr,'td',station.position.map(n=>n.toFixed(2)).join(', '));
      }
    }
    function inspect(station){
      const d=modal(ui,station.place+' · 现场照片',false,'返回');
      d.classList.add('inspection-dialog');
      const name=station.device.split(' ')[0];
      const hint=el(d.querySelector('h2'),'span','在照片中拖动，贴着轮廓框选'+name+'。','inspection-instruction');
      hint.setAttribute('role','status');
      const photo=el(d,'div',undefined,'inspection-photo');
      photo.tabIndex=0;photo.setAttribute('role','group');
      photo.setAttribute('aria-label','框选'+name+'。方向键移动光标，空格开始框选，回车确认。');
      const img=el(photo,'img');img.alt=station.place+'的模拟现场照片';img.draggable=false;
      const outline=el(photo,'span',undefined,'inspection-outline');outline.hidden=true;
      const cursor=el(photo,'i',undefined,'inspection-cursor');cursor.hidden=true;
      const feedback=el(d,'output','','inspection-feedback');
      feedback.setAttribute('role','status');
      let start=null,pointer=null,identified=false;
      let keyboard={x:50,y:50};
      const clamp=n=>Math.max(0,Math.min(100,n));
      function position(e){
        const r=img.getBoundingClientRect();
        return {x:clamp((e.clientX-r.left)*100/r.width),y:clamp((e.clientY-r.top)*100/r.height)};
      }
      function draw(end){
        const box={x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),w:Math.abs(end.x-start.x),h:Math.abs(end.y-start.y)};
        Object.assign(outline.style,{left:box.x+'%',top:box.y+'%',width:box.w+'%',height:box.h+'%'});
        outline.hidden=false;
        return box;
      }
      function finish(end){
        const box=draw(end);
        identified=inventory.matchesSelection(station,box);
        start=null;
        if(identified){
          ui.registerDevice(station,box);
          refresh(station.id,true);
          hint.textContent='识别正确，获得 1 分。';
          d.querySelector('header button').textContent='完成';
          cursor.hidden=true;feedback.textContent='';
          d.querySelector('header button').focus({preventScroll:true});
        }else feedback.textContent='请贴近设备轮廓重新框选。';
      }
      photo.onpointerdown=e=>{
        if(identified||!img.naturalWidth||!e.isPrimary||e.button!==0||pointer!==null)return;
        e.preventDefault();cursor.hidden=true;feedback.textContent='';
        start=position(e);pointer=e.pointerId;photo.setPointerCapture(pointer);draw(start);
      };
      photo.onpointermove=e=>{if(start&&e.pointerId===pointer)draw(position(e));};
      photo.onpointerup=e=>{
        if(!start||e.pointerId!==pointer)return;
        pointer=null;finish(position(e));
      };
      photo.onlostpointercapture=photo.onpointercancel=e=>{
        if(e.pointerId===pointer){pointer=null;start=null;outline.hidden=true;}
      };
      photo.onkeydown=e=>{
        if(identified||pointer!==null||!img.naturalWidth)return;
        const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
        if(delta){
          e.preventDefault();
          keyboard={x:clamp(keyboard.x+delta[0]),y:clamp(keyboard.y+delta[1])};
          cursor.hidden=false;cursor.style.left=keyboard.x+'%';cursor.style.top=keyboard.y+'%';
          if(start)draw(keyboard);
        }else if(e.key===' '||e.key==='Enter'){
          e.preventDefault();feedback.textContent='';
          if(start)finish(keyboard);else{start={...keyboard};draw(keyboard);}
        }
      };
      img.onerror=()=>{feedback.textContent='现场照片加载失败，请关闭后重新打开。';};
      img.src='assets/inspection/'+station.id+'.jpg';
      d.addEventListener('close',()=>{
        if(!identified||ui.locked||!ui.main.isConnected)return;
        requestAnimationFrame(()=>ui.map.querySelector('[data-device="device-'+station.id+'"]')?.focus({preventScroll:true}));
      },{once:true});
    }
    refresh();
    ui.pick(target=>{
      const station=inventory.stations.find(s=>target==='inspect-'+s.id||target==='device-'+s.id);
      if(!station)return;
      if(!ui.completed.has('found-'+station.id)){
        if(!ui.locked)inspect(station);
        return;
      }
      const key='logged-'+station.id;
      const known=ui.completed.has(key);
      if(!known&&!ui.locked)ui.record(key);
      refresh(station.id,!known);
    });
  }
  function bindDevices(ui){
    let selected='';
    el(ui.main,'p',ui.done||ui.locked?'点击已关联的设备或地图上的观测对象，查看它们的位置与观测范围。':'选择一台设备，再点击地图上它负责观测的楼栋、路口或河岸。');
    const list=table(ui.main,['设备','观测对象'],[]),rows=new Map();
    function refresh(){
      for(const [id,{select,object}] of rows){
        const linked=ui.completed.has(id);
        select.setAttribute('aria-pressed',String(selected===id));
        object.classList.toggle('association-pending',!linked);
        object.textContent=linked?model.stationById[id].place:(selected===id?'等待点选地点':'待关联');
      }
    }
    function choose(id,mode=ui.completed.has(id)?'review':'select'){
      selected=id;refresh();ui.focusStation(id,mode);
      const s=model.stationById[id];
      ui.say(ui.completed.has(id)?s.device+'已关联至'+s.place+'。':'已选 '+s.device+'，安装位置为'+s.place+' · '+s.room+'。请点选对应地点。');
    }
    for(const s of stations){
      const row=el(list.tBodies[0],'tr');
      rows.set(s.id,{select:button(el(row,'td'),s.device,()=>choose(s.id)),object:el(row,'td')});
    }
    refresh();
    ui.pick(target=>{
      if(target.startsWith('sensor-'))return choose(target.slice(7));
      if(!target.startsWith('site-'))return;
      const id=target.slice(5);
      if(selected&&!ui.completed.has(selected)&&!ui.done&&!ui.locked){
        if(selected!==id)return ui.say('这处地点与设备台账不符，请点击'+model.stationById[selected].place+'完成关联。');
        ui.record(id);choose(id,'matched');return;
      }
      if(ui.completed.has(id))return choose(id);
      ui.say('请先选择要关联的设备。');
    });
  }
  function stream(ui){
    const readings=ui.model.evidence(13);
    const startLabel='接入设备数据',emptyTime='--：--：--';
    let connected=ui.completed.has('stream')||ui.done;
    let lastTime=connected?(ui.streamTime||ui.model.baseTime):emptyTime;
    const header=el(ui.main,'div',undefined,'receiver-header');
    const heading=el(header,'h3','数据接收器');
    const clock=el(heading,'span',lastTime);
    const start=button(header,startLabel,receive);
    start.className='stream-start';
    start.toggleAttribute('data-connected',connected);
    start.disabled=ui.locked;
    const monitor=el(ui.main,'section');
    const ledger=table(monitor,['地点和设备','实时数据'],[]);
    ledger.classList.add('stream-monitor');
    const values=readings.map(([label],i)=>{
      const row=el(ledger.tBodies[0],'tr');row.dataset.streamRow=stations[i].id;
      el(row,'td',label);
      return el(el(row,'td'),'span','--','stream-value');
    });
    function showReading(i){
      const station=stations[i],value=values[i],reading=readings[i][1];
      if(station.kind!=='camera'){value.textContent=reading;return;}
      value.replaceChildren();
      const link=button(value,reading,()=>{
        const title=station.place+' · '+station.device;
        const dialog=modal(ui,title),video=el(dialog,'video',undefined,'stream-footage');
        video.setAttribute('aria-label',title+'模拟实时画面');
        video.loop=video.muted=video.playsInline=video.controls=video.autoplay=true;
        video.src='assets/monitoring/'+station.id+'.mp4';
        dialog.addEventListener('close',()=>video.pause(),{once:true});
        video.play().catch(()=>{});
      });
      link.className='stream-preview';link.setAttribute('aria-label',station.place+' · '+reading);
    }
    if(connected)values.forEach((_,i)=>showReading(i));

    async function receive(){
      if(start.disabled)return;
      start.disabled=true;
      start.removeAttribute('data-connected');
      const time=new Date().toTimeString().slice(0,8);
      clock.textContent=time;ui.say('');
      for(const value of values)value.textContent='--';
      ui.showStreamOverview();
      const ns='http://www.w3.org/2000/svg';
      const beam=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path'),head=document.createElementNS(ns,'circle');
      beam.classList.add('stream-beam');
      beam.setAttribute('aria-hidden','true');beam.style.display='none';
      path.setAttribute('pathLength','1');head.setAttribute('r','3.8');
      beam.append(path,head);ui.main.append(beam);
      const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
      for(const [i,station] of stations.entries()){
        start.textContent='正在接入（'+(i+1)+'/'+stations.length+'）';
        ui.setOnlineCount(i+1);
        const delivered=await transfer(i,station.id);
        if(!ui.main.isConnected)return;
        if(!delivered){
          beam.remove();clock.textContent=lastTime;
          values.forEach((v,i)=>{if(connected)showReading(i);else v.textContent='--';});
          ui.setOnlineCount(null);start.textContent=startLabel;start.disabled=false;
          start.toggleAttribute('data-connected',connected);
          ui.say('未能定位设备图标，请待场景载入后重新接入。');
          return;
        }
      }
      beam.remove();ui.finishStream(time);ui.setOnlineCount(null);
      connected=true;lastTime=time;
      start.setAttribute('data-connected','');
      start.textContent='接入完成（'+stations.length+'/'+stations.length+'）';
      ui.say('设备均已在线，实时数据已更新。');
      setTimeout(()=>{start.textContent=startLabel;start.disabled=false;},1000);

      function transfer(i,id){
        return new Promise(resolve=>{
          let onlineAt,arrivedAt,missingSince;
          function draw(now){
            if(!ui.main.isConnected){resolve(false);return;}
            const source=ui.map.querySelector('[data-stream-station="'+id+'"][data-stream-online]')?.getBoundingClientRect();
            if(!source?.width){
              beam.style.display='none';
              if(missingSince===undefined){missingSince=now;ui.showStreamOverview();}
              if(now-missingSince>3000){resolve(false);return;}
            }else{
              missingSince=undefined;
              onlineAt??=now;
              const elapsed=now-onlineAt;
              // Three 600 ms pulses finish before the packet leaves the icon.
              const progress=reduced?Number(elapsed>=350):Math.max(0,Math.min(1,(elapsed-1800)/1250));
              if(progress>0&&arrivedAt===undefined){
                const target=values[i].getBoundingClientRect();
                const x=source.left+source.width/2,y=source.top+source.height/2;
                const endX=target.left+target.width/2,endY=target.top+target.height/2;
                const dx=endX-x,dy=endY-y;
                const lift=Math.min(100,Math.max(35,Math.hypot(dx,dy)*.14));
                path.setAttribute('d',`M ${x} ${y} C ${x+dx*.34} ${y-lift}, ${endX-dx*.28} ${endY-lift*.6}, ${endX} ${endY}`);
                path.style.strokeDashoffset=1-progress;
                const point=path.getPointAtLength(path.getTotalLength()*progress);
                head.setAttribute('cx',point.x);head.setAttribute('cy',point.y);
                beam.style.display='';
                if(progress===1){showReading(i);arrivedAt=now;}
              }
              if(arrivedAt!==undefined&&now-arrivedAt>=(reduced?100:320)){
                beam.style.display='none';resolve(true);return;
              }
            }
            requestAnimationFrame(draw);
          }
          requestAnimationFrame(draw);
        });
      }
    }
  }
  function video(ui){
    const model=ui.model;
    const detected=()=>ui.completed.has('detect')||ui.done;
    el(ui.main,'p','打开'+camera.place+'的'+camera.device+'。系统自动检测车辆并将车牌号和实时车速写入观测表。');
    const openCamera=button(ui.main,'打开'+camera.place+'摄像头',open);
    openCamera.className='camera-start';
    openCamera.toggleAttribute('data-opened',detected());
    const readings=table(ui.main,['观测时间 / 帧号','车牌号','实时车速'],model.vehicles.map(v=>[v.time+' · '+v.frame,'--','--']));
    function read(){
      if(!detected())return;
      model.vehicles.forEach((v,i)=>{
        const cells=readings.tBodies[0].rows[i].cells;
        cells[1].textContent=v.plate;cells[2].textContent=v.speed+' km/h';
      });
    }
    let request=0;
    function open(){
      openCamera.setAttribute('data-opened','');
      const current=++request;
      ui.map.scrollIntoView({block:'nearest'});
      ui.focusStation(camera.id,'analysis',atTarget=>requestAnimationFrame(()=>{
        setTimeout(()=>{
          if(current===request&&ui.main.isConnected&&atTarget()&&!ui.body.querySelector('dialog[open]'))showVideo();
        },1000);
      }));
    }
    function showVideo(){
      const d=modal(ui,camera.place+' · '+camera.device+' · 目标检测',false,'完成');
      d.classList.add('video-analysis');
      const screen=el(d,'canvas',undefined,'obs-video');
      screen.dataset.detect='false';
      screen.width=480;screen.height=270;
      screen.setAttribute('aria-label',camera.place+'模拟监控画面，目标检测框显示车牌和车速');
      ui.attachCamera(screen);
      const feed=el(d,'output');
      let tick=0,clock;
      const transmit=()=>{
        if(!d.open||!d.isConnected){clearInterval(clock);return;}
        const sample=model.vehicles[tick++%model.vehicles.length];
        feed.textContent=sample.time+'  '+sample.plate+'  '+sample.speed+' km/h';
        readings.querySelectorAll('tbody tr').forEach((r,i)=>r.classList.toggle('obs-valid',i===(tick-1)%model.vehicles.length));
      };
      const startDetection=setTimeout(()=>{
        if(!d.open||!d.isConnected)return;
        ui.record('detect');
        screen.dataset.detect='true';
        read();transmit();
        clock=setInterval(transmit,1200);
      },1000);
      d.addEventListener('close',()=>{
        clearTimeout(startDetection);
        clearInterval(clock);
        if(ui.main.isConnected)ui.attachCamera(null);
      },{once:true});
    }
    ui.pick(id=>{if(id==='site-'+camera.id)open();});
    read();
  }
  function cleaning(ui){
    const {cases,read,grade}=cityAssessment.cleaning;
    const {sampleReview,stationById,readingText}=ui.model;
    const panel=ui.main;
    panel.classList.add('cleaning-work');
    const temp=sampleReview.find(entry=>entry.fillFrom);
    const repeat=sampleReview.find(entry=>!entry.accepted);
    const video=repeat.original;
    const level=sampleReview.find(({original})=>original.field==='水尺读数').original;
    const context={
      temperature:{
        source:stationById[temp.original.station].place+' · '+temp.original.time,
        problem:'温度为 '+readingText(temp.original)+'，设备用 999 表示缺测。上次有效读数为 '+readingText(temp.fillFrom)+'。',
        result:'补为 '+readingText(temp.accepted)+'，已标注为估算值。'},
      duplicate:{
        source:stationById[video.station].place+' · '+video.time,
        problem:'摄像头连续上报了两条 '+video.value+' 记录，设备编号、帧号和拍摄时间都相同。',
        result:'保留首条 '+video.value+'，已移除重复上报的副本。'},
      time:{
        source:'路口视频 '+video.time+'　水尺 '+level.time,
        problem:'设备都已校时。要对比同一秒内的观测，怎样处理毫秒部分？',
        result:'两条观测都归入 '+video.time.slice(0,8)+'，原时间已保留。'}
    };
    const historical=ui.done&&!ui.cleaningAnswers;
    let answers=historical?Object.fromEntries(cases.map(c=>[c.id,[c.correct]])):read(ui.cleaningAnswers);
    const head=el(panel,'header',undefined,'cleaning-header');
    const title=el(head,'div');
    el(title,'h3','数据清洗与时间对齐');
    const summary=el(title,'p');
    const change=button(head,'查看观测表',()=>{
      sheet.hidden=!sheet.hidden;
      operations.hidden=!sheet.hidden;
      change.textContent=sheet.hidden?'查看观测表':'返回处理';
      if(!sheet.hidden)showPage(0);
    });
    const operations=el(panel,'div',undefined,'cleaning-operations');
    const sheet=el(panel,'div',undefined,'cleaning-sheet');
    sheet.hidden=true;
    const entries=table(sheet,['原始采样时间','来源','原始记录','处理结果'],[]).tBodies[0];
    const pages=el(sheet,'div',undefined,'cleaning-pages');
    let page=0;
    const prev=button(pages,'上一页',()=>showPage(page-1));
    const counter=el(pages,'output');
    const next=button(pages,'下一页',()=>showPage(page+1));
    function showPage(index){
      const size=matchMedia('(max-height:500px)').matches?3:6;
      const count=Math.ceil(sampleReview.length/size);
      page=Math.max(0,Math.min(index,count-1));
      prev.disabled=page===0;next.disabled=page===count-1;
      counter.textContent=(page+1)+' / '+count;
      const [fill,remove,sync]=grade(answers).items;
      entries.replaceChildren();
      for(const {original,accepted,reason,fillFrom} of sampleReview.slice(page*size,(page+1)*size)){
        const row=el(entries,'tr');
        el(row,'td',original.time);
        el(row,'td',stationById[original.station].place);
        el(row,'td',original.field+' · '+readingText(original));
        const status=el(row,'td');
        if(reason && !(fillFrom?fill:remove).complete){
          row.className='obs-invalid';status.textContent=reason;continue;
        }
        if (!accepted)status.textContent='已去除副本';
        else status.textContent=(sync.complete?accepted.time.slice(0,8)+' · ':'')+
          (fillFrom?readingText(accepted)+'（估算）':'保留原值');
        if(reason || sync.complete)row.className='obs-valid';
      }
    }
    const rows=cases.map(({id,name,options,hint,correct},index)=>{
      const row=el(operations,'div',undefined,'cleaning-item');
      row.dataset.issue=id;
      const record=el(row,'div');
      const label=el(record,'label');
      label.htmlFor='cleaning-'+id;
      el(label,'span','0'+(index+1));label.append(name);
      const data=context[id];
      el(record,'small',data.source);
      el(record,'p',data.problem);
      const action=el(row,'div',undefined,'cleaning-action');
      const select=el(action,'select');
      select.id=label.htmlFor;
      select.required=true;
      select.add(new Option('请选择',''));
      for(const [key,text] of options)select.add(new Option(text,key));
      const apply=button(action,'确认处理',()=>{
        if(!select.value||select.disabled||apply.disabled)return;
        answers=read({[id]:[select.value]},answers);
        ui.saveCleaning(answers);
        update();
        if(select.disabled)(operations.querySelector('select:enabled')||ui.body.parentElement.querySelector('#apply'))?.focus({preventScroll:true});
        else select.focus({preventScroll:true});
      });
      const feedback=el(action,'p');
      feedback.setAttribute('role','status');
      feedback.id=select.id+'-feedback';
      select.setAttribute('aria-describedby',feedback.id);
      select.onchange=()=>{
        apply.disabled=!select.value;
        if(!answers[id])feedback.textContent=select.value?'核对处理方式后，点击“确认处理”。':'';
      };
      return item=>{
        select.disabled=item.complete || ui.locked || ui.done;
        row.dataset.state=item.complete?'complete':item.first?'retry':'pending';
        if(item.complete){
          select.value=correct;
          apply.disabled=true;
          apply.textContent=historical?'已处理':'✓ '+item.score+' / 5 分';
          feedback.textContent=data.result;
        }else{
          if(!select.value && item.first)select.value=item.first;
          apply.disabled=select.disabled||!select.value;
          if(item.first)feedback.textContent='请重选。'+hint;
        }
      };
    });
    function update(){
      const result=grade(answers);
      const left=result.items.filter(item=>!item.complete).length;
      rows.forEach((refresh,i)=>refresh(result.items[i]));
      summary.textContent=sampleReview.length+' 条原始记录　·　'+(left?'还有 '+left+' 项待处理':'已生成 '+ui.model.clean(true,true).length+' 条有效记录')+
        (historical?'':'　·　'+result.score+' / 15 分');
      ui.say(left?'逐项选择处理方式并确认。每项首次判断正确得 1 分，处理完成得 4 分。':'原始记录已保留，可在观测表查看处理前后的变化。');
    }
    update();
  }
  function fusion(ui){
    const model=ui.model,work=el(ui.main,'div',undefined,'fusion-work');
    ui.main.querySelector('.obs-status').classList.add('visually-hidden');
    if(ui.done||ui.completed.has('packages'))return showRecords();
    const icons={
      space:'M12 2 2 7l10 5 10-5-10-5ZM2 12l10 5 10-5M2 17l10 5 10-5',
      readings:'M2 12h5l3-9 4 18 3-9h5',
      video:'M3 5h13v14H3zM16 10l6-3v10l-6-3M6 9h3',
    };
    const intake=el(work,'section',undefined,'fusion-intake');
    const head=el(intake,'div',undefined,'fusion-heading');
    el(head,'h3','融合记录本');
    const count=el(head,'span');
    const sources=el(intake,'div',undefined,'fusion-sources');
    const imports=new Map();
    for(const source of model.fusionSources){
      const row=el(sources,'div',undefined,'fusion-source');
      const icon=el(row,'span',undefined,'fusion-icon');
      icon.innerHTML=`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[source.id]}"/></svg>`;
      const label=el(row,'div');
      el(label,'strong',source.name);el(label,'small',source.origin);
      el(row,'span',source.summary,'fusion-summary');
      const add=button(row,'汇入',()=>{
        ui.logFusion(source.id);updateIntake();
        ui.say('已汇入'+source.name+'。'+count.textContent);
        ([...imports.values()].find(b=>!b.disabled)||merge).focus();
      });
      imports.set(source.id,add);
    }
    const merge=button(intake,'按地点和时间融合',()=>{
      ui.logFusion('packages');
      if(!ui.completed.has('packages'))return;
      intake.remove();
      showRecords().focus({preventScroll:true});
      ui.say('融合完成，请选择观测地点和采样时刻。');
    });
    merge.className='fusion-merge';
    function updateIntake(){
      const journal=ui.fusionJournal();
      let added=0;
      for(const source of model.fusionSources){
        const b=imports.get(source.id),present=journal.some(entry=>entry.action===source.id);
        if(present)added++;
        b.textContent=present?'✓ 已汇入':'汇入';b.disabled=present||ui.locked;
        b.setAttribute('aria-label',(present?'已汇入':'汇入')+source.name);
        b.parentElement.classList.toggle('imported',present);
      }
      count.textContent='已汇入 '+added+' / '+imports.size+' 组数据';
      merge.disabled=ui.locked||added!==imports.size;
    }
    updateIntake();

    function showRecords(){
      const records=model.fusionRecords(),panel=el(work,'section',undefined,'fusion-results');
      const left=el(panel,'div'),right=el(panel,'div');
      const heading=el(left,'div',undefined,'fusion-heading');
      el(heading,'h3','融合记录');
      el(heading,'span',stations.length+' 处地点 · '+records.length+' 条记录');
      const selectors=el(left,'div',undefined,'fusion-filters');
      const place=appendChoice(selectors,'观测地点',stations.map(s=>[s.id,s.place]));
      const time=appendChoice(selectors,'采样时刻',model.windows.map(t=>[t,t]));
      const card=el(left,'dl',undefined,'fusion-card');
      const diaryHead=el(right,'div',undefined,'fusion-heading');
      el(diaryHead,'h3','来源日记');
      const prompt=el(right,'p',undefined,'fusion-empty');
      const diary=el(right,'ol',undefined,'fusion-diary');
      function display(){
        const r=records.find(r=>r.station===place.value&&r.time===time.value);
        card.replaceChildren();diary.replaceChildren();
        card.hidden=diary.hidden=!r;prompt.hidden=Boolean(r);
        if(!r){
          const missing=[!place.value&&'观测地点',!time.value&&'采样时刻'].filter(Boolean);
          prompt.textContent=missing.length?'请选择'+missing.join('和')+'，查看数据来源。':'该地点在这一时刻没有观测记录。';
          ui.say(prompt.textContent);
          return;
        }
        ui.say(r.object+' '+r.time+' 的融合记录和来源日记已更新。');
        function field(label,value){
          el(card,'dt',label);el(card,'dd',value);
        }
        field('设备',r.device);field('安装位置',r.room);field('坐标 XYZ',model.positionText(r));
        for(const row of r.observations)field(row.field,model.readingText(row));
        if(r.vehicle){field('识别车牌',r.vehicle.plate);field('实时车速',r.vehicle.speed+' km/h');}
        else if(model.stationById[r.station].kind==='camera')field('视频分析','此机位仅接入视频帧');
        if(r.ground!==undefined){field('岸面刻度',r.ground+' cm');field('积水深度',r.depth+' cm');}
        for(const entry of model.sourceDiary(r)){
          const item=el(diary,'li');
          el(item,'small','第 '+entry.step+' 步');
          el(item,'strong',entry.title);el(item,'p',entry.detail);
        }
      }
      place.onchange=()=>{display();if(place.value)ui.focusStation(place.value,'locate');};
      time.onchange=display;
      ui.pick(id=>{
        if(id.startsWith('sensor-')&&model.stationById[id.slice(7)]){place.value=id.slice(7);display();}
      });
      display();
      return place;
    }
  }
  function fire(ui){
    const {model,main}=ui;
    const inspect=button(main,'疑似出现火情，请查看详情',()=>{
      inspect.disabled=true;
      ui.focusStation(fireSite.id,'locate');
      const pending=['region','window','trace'].filter(id=>!ui.completed.has(id));
      pending.forEach((id,i)=>ui.record(id,{persist:i===pending.length-1}));
      sync();
      heading.focus({preventScroll:true});
    });
    inspect.className='fire-action';
    const detail=el(main,'section',undefined,'fire-detail');
    detail.hidden=true;
    const heading=el(detail,'h3','火警记录 · '+fireSite.place+' · 最近 5 分钟');
    heading.tabIndex=-1;
    el(detail,'small',fireSite.device+' · '+fireSite.room+' · 每分钟采样一次');
    const t=table(detail,['采样时刻','温度','烟雾指数'],model.fireReadings.map(r=>[r.time,r.temperature+' ℃',r.smokeIndex]));
    for(const row of Array.from(t.tBodies[0].rows).slice(-2))row.classList.add('fire-trigger');
    el(detail,'p','烟雾指数为 0–100 的仿真相对值。最近一次温度超过 60 ℃，同一设备检出烟雾，触发疑似火情。');
    const send=button(detail,'联系消防并发送详情',()=>{
      if(send.disabled)return;
      send.disabled=true;ui.dispatchFire();sync();
      ui.map.scrollIntoView({block:'nearest'});
    });
    send.className='fire-action';
    const status=el(ui.map,'output',undefined,'fire-dispatch-status');
    status.setAttribute('aria-live','polite');
    el(detail,'small','模拟调度 · 发送楼栋位置、设备编号和五条观测记录。');
    function sync(){
      if(!main.isConnected)return;
      const start=ui.dispatchTime();
      const reviewed=ui.completed.has('trace')||Boolean(start)||ui.done;
      inspect.hidden=reviewed;
      inspect.disabled=reviewed||ui.locked;
      detail.hidden=!reviewed;
      send.disabled=Boolean(start)||ui.locked;
      if(!start){
        ui.showFirePhase(reviewed?'detail':'alert');
        status.hidden=true;
        return;
      }
      const state=model.fireResponse(Date.now()-start);
      ui.showFirePhase(state.id);
      status.hidden=!state.label;status.textContent=state.label;
      if(state.id==='finished'){
        if(!ui.completed.has('alarm'))ui.record('alarm');
      }else setTimeout(sync,state.remaining+1);
    }
    sync();
    const startedAt=ui.dispatchTime();
    if(ui.completed.has('trace')&&(!startedAt||model.fireResponse(Date.now()-startedAt).id!=='finished')){
      ui.focusStation(fireSite.id,'locate');
    }
    if(!inspect.disabled){
      inspect.hidden=true;
      setTimeout(()=>{if(main.isConnected&&!inspect.disabled)inspect.hidden=false;},500);
    }
  }
  function traffic(ui){
    const {model,main}=ui;
    const folder='assets/monitoring/';
    const inspect=button(main,'公园东南路口疑似拥堵，查看详情',()=>{
      ui.saveTrafficCase({stage:'detail'});
      ui.focusStation(camera.id,'locate');
      sync();review.focus({preventScroll:true});
    });
    inspect.className='fire-action';
    const detail=el(main,'section',undefined,'traffic-detail');
    const snapshotPanel=el(detail,'div',undefined,'traffic-alert incident-review');
    const lanes=model.stoppedLanes;
    const rows=lanes[0].vehicles.map((_,i)=>lanes.flatMap(({vehicles})=>[vehicles[i].plate,vehicles[i].speed]));
    const snapshot=table(snapshotPanel,lanes.flatMap(()=>['模拟车牌','车速']),rows);
    const caption=snapshot.createCaption();
    el(caption,'strong',camera.place+' · '+camera.device);
    el(caption,'span','瞬时车速（km/h）');
    const reason=el(snapshotPanel,'div',undefined,'incident-reason');
    el(reason,'h3','疑似拥堵');
    const stopped=lanes.flatMap(lane=>lane.vehicles).filter(car=>car.speed===0).length;
    el(reason,'p',lanes.length+' 条车道上有 '+stopped+' 辆车同时停车排队，车流可能受阻。等红灯也会出现这种情况，请回看录像，核实车队是否持续滞留。');
    let viewing=!ui.trafficCase()?.dispatchedAt;
    function playRecording(){
      if(ui.trafficCase()?.stage==='detail')ui.saveTrafficCase({stage:'replay'});
      viewing=true;
      sync();
      video.focus({preventScroll:true});
      video.play().catch(()=>{});
    }
    const review=button(reason,'调取摄像头近5分钟画面',playRecording);
    review.className='stream-preview';
    const replayButton=button(detail,'回看事故画面',playRecording);
    replayButton.className='stream-preview';
    // Reuse the tablet viewport. The map keeps its camera for dispatch.
    const footage=el(ui.map,'section',undefined,'traffic-footage');
    const header=el(footage,'header');
    el(header,'strong',camera.place+' · '+camera.device);
    el(header,'span',model.atMinute(-3)+' — '+model.atMinute(2)+'　仿真回放');
    const media=el(footage,'div',undefined,'traffic-media');
    const video=el(media,'video',undefined,'stream-footage');
    video.controls=true;video.muted=true;video.playsInline=true;
    video.setAttribute('aria-label','红色直行车闯红灯，与侧向驶入的蓝色转弯车碰撞');
    const photos=el(media,'div',undefined,'collision-photos');
    for(const car of model.collisionVehicles){
      const card=el(photos,'figure');
      const zoom=button(card,'',()=>{
        const dialog=modal(ui,car.plate+' · '+car.maneuver);
        dialog.classList.add('collision-zoom');
        dialog.append(img.cloneNode());
      });
      zoom.setAttribute('aria-label','放大'+car.plate+'的事故抓拍');
      const img=el(zoom,'img');
      img.src=folder+car.photo;img.alt=car.maneuver+'的事故前监控抓拍';
      const caption=el(card,'figcaption');
      el(caption,'strong',car.plate);
      el(caption,'span',car.maneuver+' · '+car.meanSpeed.toFixed(1)+' km/h');
    }
    const note=el(footage,'small','事故车辆抓拍 · 单车均速按碰撞前 4 秒的轨迹计算。点击抓拍可放大。');
    const pending=el(detail,'p','请回看路口事故片段，核对碰撞前的车辆轨迹。');
    const evidence=el(detail,'div',undefined,'traffic-speeds');
    const windows=model.speedWindows(),mean=model.judge('C',windows.map(r=>r.speed));
    function speed(label,value){
      const observation=el(evidence,'div');
      el(observation,'small',label);
      el(observation,'strong',value);
    }
    for(const row of windows)speed(row.time,row.speed+' km/h');
    speed('三时段均速',mean.value+' km/h');
    speed('教学阈值 30 km/h',mean.status);
    const send=button(detail,'联系交警并发送详情',()=>{
      if(send.disabled)return;
      viewing=false;
      ui.saveTrafficCase({stage:'evidence',dispatchedAt:Date.now()});
      sync();replayButton.focus({preventScroll:true});
    });
    send.className='fire-action';
    const back=button(detail,'返回路口',()=>{
      viewing=false;sync();replayButton.focus({preventScroll:true});
    });
    const status=el(ui.map,'output',undefined,'fire-dispatch-status');
    status.setAttribute('aria-live','polite');
    function revealEvidence(){
      if(!main.isConnected||ui.trafficCase()?.stage!=='replay')return;
      ui.saveTrafficCase({stage:'evidence'});sync();
    }
    video.ontimeupdate=()=>{if(video.currentTime>=5)revealEvidence();};
    video.onended=revealEvidence;
    video.onerror=()=>{
      if(!main.isConnected)return;
      ui.say('视频加载失败。已展示事故抓拍：红色直行车越过红灯停止线，与侧向转弯的蓝车碰撞。');
      revealEvidence();
    };
    let timer;
    function sync(){
      if(!main.isConnected)return;
      clearTimeout(timer);
      const incident=ui.trafficCase();
      inspect.hidden=Boolean(incident);
      inspect.disabled=Boolean(incident)||ui.locked||ui.done;
      detail.hidden=!incident;
      const replay=incident?.stage==='replay',identified=incident?.stage==='evidence';
      footage.hidden=!viewing||!(replay||identified);
      snapshotPanel.hidden=replay||identified;
      replayButton.hidden=!identified||!footage.hidden;
      pending.hidden=!replay;
      photos.hidden=note.hidden=evidence.hidden=!identified;
      send.hidden=!identified||Boolean(incident?.dispatchedAt);
      back.hidden=footage.hidden||!incident?.dispatchedAt;
      if(replay||identified)ui.record('windows');
      if(identified)ui.record('average');
      if(footage.hidden)video.pause();
      else if(!video.hasAttribute('src'))video.src=folder+'junction-east-collision.mp4';
      const state=incident?.dispatchedAt?model.trafficResponse(Date.now()-incident.dispatchedAt):null;
      ui.showTrafficPhase(state?.id||(incident?'detail':'alert'));
      status.hidden=!footage.hidden||!state?.label;status.textContent=state?.label||'';
      send.disabled=Boolean(state)||ui.locked||ui.done;
      if(state?.id==='finished'){
        if(!ui.completed.has('congestion'))ui.record('congestion');
      }else if(state)timer=setTimeout(sync,state.remaining+1);
    }
    sync();
    if(ui.trafficCase()&&!ui.done)ui.focusStation(camera.id,'locate');
  }
  function gaugeChart(parent,model){
    function svg(tag,attrs,text){
      const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
      if(text!==undefined)node.textContent=text;
      return node;
    }
    const readings=model.floodReadings;
    const chart=svg('svg',{class:'gauge-chart',role:'img'});
    chart.setAttribute('aria-label',bank.place+'水位过程线，每 10 分钟采样，岸面刻度 '+model.bankGround+' 厘米。'+
      readings.map(r=>r.time+'，'+r.level+' 厘米').join('。'));
    parent.append(chart);
    // Percentage positions let the plot resize without shrinking the labels on phones.
    const x=i=>(16+76*i/(readings.length-1))+'%',y=value=>(80-(value-90)*1.45)+'%';
    chart.append(svg('text',{x:8,y:'1.25em'},'水位（cm）'));
    for(const level of [90,100,110,120,130]){
      const baseline=level===model.bankGround;
      chart.append(svg('line',{x1:'13%',x2:'95%',y1:y(level),y2:y(level),class:baseline?'gauge-threshold':'gauge-grid'}),
        svg('text',{x:'13%',dx:-5,y:y(level),dy:4,'text-anchor':'end'},level));
    }
    chart.append(svg('text',{x:x(readings.length-1),y:y(model.bankGround),dy:-6,'text-anchor':'end',class:'gauge-threshold-label'},'岸面 '+model.bankGround+' cm'));
    readings.forEach((r,i)=>{
      if(i)chart.append(svg('line',{x1:x(i-1),x2:x(i),y1:y(readings[i-1].level),y2:y(r.level),class:'gauge-trend'}));
    });
    readings.forEach((r,i)=>{
      chart.append(svg('circle',{cx:x(i),cy:y(r.level),r:4,class:'gauge-point'}),
        svg('text',{x:x(i),y:y(r.level),dy:-9,'text-anchor':'middle',class:'gauge-value'},r.level),
        svg('text',{x:x(i),y:'94%','text-anchor':'middle'},r.time.slice(0,5)));
    });
  }
  function flood(ui){
    const {model}=ui;
    const inspect=button(ui.main,'河道西岸水位异常，查看详情',()=>{
      ui.record('gauge');ui.focusStation(bank.id,'locate');sync();heading.focus({preventScroll:true});
    });
    inspect.className='fire-action';
    const detail=el(ui.main,'div',undefined,'flood-detail incident-review');
    const figure=el(detail,'figure');
    const caption=el(figure,'figcaption');
    const heading=el(caption,'strong',bank.place+' · 水位过程线');heading.tabIndex=-1;
    el(caption,'small',bank.device+' · '+bank.room);
    gaugeChart(figure,model);
    const reason=el(detail,'div',undefined,'incident-reason');
    el(reason,'h3','道路积水风险');
    const {floodReadings,bankGround}=model;
    const aboveBankCount=floodReadings.length-1-floodReadings.findLastIndex(r=>r.level<=bankGround);
    const explanation=el(reason,'p','水位40分钟内从 '+floodReadings[0].level+'\u00a0cm 升至 ');
    el(explanation,'strong',floodReadings.at(-1).level+' cm');
    explanation.append('，连续 '+aboveBankCount+' 次超过岸面刻度（'+bankGround+'\u00a0cm）。河水可能漫上西岸低洼步道，影响通行。');
    const send=button(reason,'通知道路部门应急响应',()=>{
      if(send.disabled)return;
      ui.dispatchFlood();sync();ui.map.scrollIntoView({block:'nearest'});
    });
    send.className='fire-action';
    const save=ui.body.parentElement.querySelector('#apply');
    if(save)reason.append(save);
    const status=el(ui.map,'output',undefined,'fire-dispatch-status');
    status.setAttribute('aria-live','polite');
    function sync(){
      if(!ui.main.isConnected)return;
      const start=ui.floodDispatchTime();
      const reviewed=ui.completed.has('gauge')||Boolean(start);
      inspect.hidden=reviewed;detail.hidden=!reviewed;
      inspect.disabled=reviewed||ui.locked||ui.done;
      const state=start?model.floodResponse(Date.now()-start):null;
      ui.showFloodPhase(state?.id||(reviewed?'detail':'alert'));
      send.disabled=Boolean(start)||ui.locked||ui.done;
      if(start)send.textContent='已通知道路部门';
      status.hidden=!state?.label;status.textContent=state?.label||'';
      if(start&&!ui.completed.has('dispatch'))ui.record('dispatch');
      if(state?.id==='finished'){
        if(!ui.completed.has('cordon'))ui.record('cordon');
        send.hidden=Boolean(save&&!save.disabled);
      }else if(state)setTimeout(sync,state.remaining+1);
    }
    sync();
    if(ui.completed.has('gauge')&&!ui.done)ui.focusStation(bank.id,'locate');
  }
  const operations=[inspectLocations,bindDevices,stream,cleaning,video,fusion,fire,traffic,flood];
  function open(number,kit){
    const main=el(kit.body,'section',undefined,'obs-work');
    const msg=el(main,'p','','obs-status');msg.setAttribute('role','status');
    const ui={...kit,number,main,say:text=>{msg.textContent=text;}};
    if(number===11&&!(kit.locked&&kit.completed.has('A')))inspectLocations(ui);
    else if(number===12)bindDevices(ui);
    else if(number===13)stream(ui);
    else if(number===14)cleaning(ui);
    else if(number===15)video(ui);
    else if(number===16)fusion(ui);
    else if(number===17&&((!kit.locked&&!kit.done)||kit.dispatchTime()))fire(ui);
    else if(number===18&&((!kit.locked&&!kit.done)||kit.trafficCase()))traffic(ui);
    else if(number===19&&!ui.model.legacyFlood)flood(ui);
    else if(kit.done||kit.locked){
      el(main,'strong',number===11?'原设备部署记录':ui.model.steps[number-11][2]);
      table(main,['观测项','操作记录'],ui.model.evidence(number,[...kit.completed]));
    }else operations[number-11](ui);
    main.append(msg);
  }
  return {requirements,open};
})();
