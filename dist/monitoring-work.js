'use strict';

globalThis.monitoringWork=(()=>{
  const model=cityScenarios,sites=model.sites,ids=Object.keys(sites);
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
  function check(parent,label,checked=false){
    const wrap=el(parent,'label',undefined,'obs-check'),input=el(wrap,'input');
    input.type='checkbox';input.checked=checked;wrap.append(label);return input;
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
    const prompt=el(ui.main,'p','点击图中的地点标签，用鼠标框选出该地点照片中的物联网设备','inspection-prompt');
    const heading=el(ui.main,'div',undefined,'inspection-heading');
    el(heading,'h3','设备台账');
    const count=el(heading,'output');
    const ledger=table(ui.main,['设备名称','安装位置'],[]);
    const body=ledger.tBodies[0];
    function refresh(selected,animate=false){
      const rows=inventory.rows(ui.completed);
      prompt.hidden=rows.length===inventory.stations.length;
      count.textContent=rows.length+' / '+inventory.stations.length;
      body.replaceChildren();
      if(!rows.length){
        const empty=el(el(body,'tr'),'td','在现场照片中框选设备，点击“完成”后，这里将显示设备名称和安装位置。');
        empty.colSpan=2;empty.className='inspection-empty';
      }
      for(const station of rows){
        const tr=el(body,'tr');
        tr.dataset.station=station.id;
        if(animate){
          tr.classList.add('inspection-refresh');
          tr.style.animationDelay=(body.rows.length-1)*75+'ms';
        }
        tr.classList.toggle('inspection-current',station.id===selected);
        el(tr,'th',station.device).scope='row';
        const pos=el(tr,'td',station.place+' · '+station.room);
        el(pos,'small','XYZ ('+station.position.map(n=>n.toFixed(2)).join(', ')+') m');
      }
    }
    function inspect(station){
      const d=modal(ui,station.place+' · 现场照片',false,'完成');
      d.classList.add('inspection-dialog');
      const name=station.device.split(' ')[0];
      const hint=el(d.querySelector('h2'),'span','用鼠标在照片中框选出'+name+'。','inspection-instruction');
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
        identified=inventory.matchesSelection(station,draw(end));
        start=null;
        if(identified){
          hint.textContent='识别成功！已获取该设备坐标';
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
        ui.record('found-'+station.id,{persist:false});
        ui.record('logged-'+station.id);
        refresh(station.id,true);
        ui.say('已登记 · '+station.device+' · '+station.place);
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
      ui.say((known?'已选中':'已登记')+' · '+station.device+' · '+station.place);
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
    const startLabel='开始接入数据',emptyTime='--：--：--';
    let connected=ui.completed.has('stream')||ui.done;
    let lastTime=connected?(ui.streamTime||ui.model.baseTime):emptyTime;
    const start=button(ui.main,startLabel,receive);
    start.disabled=ui.locked;
    const monitor=el(ui.main,'section');
    const heading=el(monitor,'h3'),clock=el(heading,'span',lastTime);
    heading.append(' · 数据流监控');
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
          ui.say('未能定位设备图标，请待场景载入后重新接入。');
          return;
        }
      }
      beam.remove();ui.finishStream(time);ui.setOnlineCount(null);
      connected=true;lastTime=time;
      start.textContent='接入完成（'+stations.length+'/'+stations.length+'）';
      ui.say('设备均已在线，实施数据已更新。');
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
    el(ui.main,'p','打开'+camera.place+'的'+camera.device+'。视频打开 1 秒后，系统自动检测车辆并将车牌号和实时车速写入观测表。');
    button(ui.main,'打开'+camera.place+'摄像头',open);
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
    const model=ui.model;
    const panel=ui.main;
    const dedup=check(panel,'去重与补缺 · 剔除异常值',ui.completed.has('clean'));
    const align=check(panel,'时间戳对齐 · 秒级同步',ui.completed.has('align'));
    dedup.disabled=align.disabled=ui.done||ui.locked;
    el(panel,'small','按设备和记录编号去重，只用同一设备的有效温度补缺。视频帧在下一步提取特征。');
    const columns=['采样时间','来源','观测值'];
    const out=el(panel,'div',undefined,'obs-clean-rows');
    const samples=table(out,columns,[]).tBodies[0];
    const archive=el(panel,'section',undefined,'obs-exceptions');
    el(archive,'h3','异常数据表');
    const rejected=table(archive,['原始采样时间','来源','异常观测'],[]).tBodies[0];
    let candidates=[],sequence=0,flight;

    function fill(row,sample){
      row.replaceChildren();
      el(row,'td',sample.time);el(row,'td',model.stationById[sample.station].place);
      el(row,'td',sample.field+' · '+model.readingText(sample));
      row.dataset.time=sample.time;
    }
    function explain(row,entry){
      row.className='obs-invalid';
      row.cells[0].textContent=entry.original.time;
      const action=entry.accepted?'已补为 '+model.readingText(entry.accepted):'已保留首条记录';
      el(row.cells[2],'small',entry.reason+' · '+action);
    }
    function updateTimes(){
      for(const row of samples.rows){
        row.cells[0].textContent=align.checked?row.dataset.time.slice(0,8):row.dataset.time;
        row.classList.toggle('obs-valid',align.checked&&ui.completed.has('clean'));
      }
    }
    function status(){
      ui.say(!ui.completed.has('clean')?'核对原始记录的温度、批次与采样时刻。':
        '异常原始记录已移入异常数据表。'+(align.checked?'有效观测已按秒对齐。':''));
    }
    function draw(cleaned){
      samples.replaceChildren();rejected.replaceChildren();archive.hidden=!cleaned;candidates=[];
      for(const entry of model.sampleReview){
        const sample=cleaned?entry.accepted:entry.original;
        if(sample){
          const row=el(samples,'tr');fill(row,sample);
          if(!cleaned&&entry.reason)candidates.push({row,entry});
        }
        if(cleaned&&entry.reason){
          const row=el(rejected,'tr');fill(row,entry.original);explain(row,entry);
        }
      }
      updateTimes();status();
    }
    async function transfer(run){
      const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
      const scroll={block:'nearest',behavior:reduced?'instant':'smooth'};
      const wait=ms=>new Promise(resolve=>setTimeout(resolve,reduced?0:ms));
      const active=()=>sequence===run&&panel.isConnected;
      for(const {row} of candidates)row.classList.add('obs-invalid');
      ui.say('已标出 '+candidates.length+' 条异常记录，正在逐条移入异常数据表。');
      for(const {row,entry} of candidates){
        row.scrollIntoView(scroll);
        await wait(1200);
        if(!active())return;
        archive.hidden=false;
        archive.scrollIntoView(scroll);
        await wait(650);
        if(!active())return;

        // Keep the source slot until the original row has landed in the lower table.
        const from=row.getBoundingClientRect(),slot=row.cloneNode(true);
        slot.style.visibility='hidden';row.replaceWith(slot);rejected.append(row);
        const to=row.getBoundingClientRect();
        if(!reduced){
          flight=row.animate([
            {transform:'translate('+(from.left-to.left)+'px,'+(from.top-to.top)+'px)'},
            {transform:'translate(0,0)'}
          ],{duration:1450,easing:'cubic-bezier(.42,0,.22,1)'});
          await flight.finished.catch(()=>{});
          if(!active())return;
          flight=null;
        }
        explain(row,entry);
        if(entry.accepted){
          fill(slot,entry.accepted);slot.className='';slot.style.visibility='';
          updateTimes();
        }else slot.remove();
      }
      ui.record('clean');updateTimes();status();
    }
    dedup.onchange=()=>{
      const run=++sequence;
      flight?.cancel();flight=null;
      if(dedup.checked)void transfer(run);
      else{ui.record('clean',{selected:false});draw(false);}
    };
    align.onchange=()=>{
      ui.record('align',{selected:align.checked});updateTimes();
      if(!dedup.checked||ui.completed.has('clean'))status();
    };
    draw(dedup.checked);
  }
  function fusion(ui){
    const model=ui.model,work=el(ui.main,'div',undefined,'fusion-work');
    const ready=()=>ui.done||ui.completed.has('packages');
    const intake=el(work,'section'),head=el(intake,'div',undefined,'fusion-heading');
    el(head,'h3','汇入数据来源');
    const count=el(head,'span');
    const imports=new Map();
    for(const source of model.fusionSources){
      const row=el(intake,'div',undefined,'fusion-source'),label=el(row,'div');
      el(label,'strong',source.name);el(label,'small',source.origin+' · '+source.summary);
      const add=button(row,'汇入',()=>{
        ui.logFusion(source.id);updateIntake();drawHistory();
        ui.say('已汇入'+source.name+'。');
        ([...imports.values()].find(b=>!b.disabled)||merge).focus();
      });
      add.setAttribute('aria-label','汇入'+source.name);
      imports.set(source.id,add);
    }
    const merge=button(intake,'按地点和时间融合',()=>{
      ui.logFusion('packages');updateIntake();drawHistory();showRecords();
      resultsTitle.focus();ui.say('融合完成，可以按地点和采样时刻追溯记录。');
    });
    merge.className='fusion-merge';
    const history=el(work,'details',undefined,'fusion-history');
    history.open=!ready();
    el(history,'summary','本步操作日记');
    const historyList=el(history,'ol');
    function drawHistory(){
      const journal=ui.fusionJournal();
      history.hidden=!journal.length;
      historyList.replaceChildren();
      for(const entry of journal){
        const source=model.fusionSources.find(s=>s.id===entry.action);
        const li=el(historyList,'li');
        const stamp=el(li,'time',new Date(entry.at).toLocaleTimeString('zh-CN',{hour12:false}));
        stamp.dateTime=new Date(entry.at).toISOString();stamp.title=new Date(entry.at).toLocaleString('zh-CN');
        li.append(source?'汇入'+source.name:entry.action==='refresh'?'随重新接入更新融合记录':'按地点和采样时刻完成融合');
        if(entry.action==='refresh')li.append('（接入时间 '+entry.batchTime+'）');
      }
    }
    function updateIntake(){
      const journal=ui.fusionJournal();
      let added=0;
      for(const [id,b] of imports){
        const present=ready()||journal.some(entry=>entry.action===id);
        if(present)added++;
        b.textContent=present?'已汇入':'汇入';b.disabled=present||ui.locked;
      }
      count.textContent=added+' / '+imports.size;
      merge.disabled=ready()||ui.locked||added!==imports.size;
      intake.hidden=ready();
    }
    let resultsTitle;
    function showRecords(){
      const records=model.fusionRecords(),panel=el(work,'section',undefined,'fusion-results');
      const heading=el(panel,'div',undefined,'fusion-heading');
      resultsTitle=el(heading,'h3','融合记录');resultsTitle.tabIndex=-1;
      el(heading,'span',stations.length+' 处地点 · '+records.length+' 条记录');
      const selectors=el(panel,'div',undefined,'fusion-filters');
      const place=appendChoice(selectors,'观测地点',stations.map(s=>[s.id,s.place]));
      const time=appendChoice(selectors,'采样时刻',model.windows.map(t=>[t,t]));
      place.value=ui.focusedStation()||camera.id;time.value=model.windows[0];
      const card=el(panel,'dl',undefined,'fusion-card');
      el(panel,'h3','来源日记');
      const diary=el(panel,'ol',undefined,'fusion-diary');
      function display(){
        const r=records.find(r=>r.station===place.value&&r.time===time.value);
        card.replaceChildren();diary.replaceChildren();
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
      place.onchange=()=>{display();ui.focusStation(place.value,'locate');};
      time.onchange=display;
      ui.pick(id=>{
        if(id.startsWith('sensor-')&&model.stationById[id.slice(7)]){place.value=id.slice(7);display();}
      });
      display();
      history.open=false;work.append(history);
    }
    updateIntake();drawHistory();
    if(ready())showRecords();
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
    const heading=el(detail,'h3',fireSite.place+' · 最近 5 分钟');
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
    const model=ui.model;
    const p=ui.main;
    el(p,'h3',camera.place+' · 时序分析');
    el(p,'p','使用'+camera.device+'的车辆特征记录。每个窗口各有一个有效车速样本，请勾选最近三个已完成窗口。');
    const rows=model.speedWindows();
    const history=[{time:model.atMinute(-1),speed:38},...rows];
    const hasMean=ui.completed.has('average')||ui.done;
    const draft=model.trafficDraft(ui.trafficDraft) || {
      times:hasMean?rows.map(r=>r.time):[],status:ui.completed.has('congestion')||ui.done?'拥堵':'',
    };
    const checks=history.map(r=>check(p,r.time+' · '+r.speed+' km/h',draft.times.includes(r.time)));
    const selected=()=>history.filter((_,i)=>checks[i].checked);
    const correct=()=>!checks[0].checked&&checks.slice(1).every(c=>c.checked);
    let average=hasMean&&correct()?model.judge('C',selected().map(r=>r.speed)):null;
    const calc=button(p,'计算平均车速',()=>{
      if(!correct())return ui.say('请勾选最近三个时间窗：'+rows.map(r=>r.time).join('、')+'。');
      average=model.judge('C',selected().map(r=>r.speed));
      if(!ui.done){ui.record('windows',{persist:false});ui.record('average',{persist:false});}
      sync();ui.say('已计算三个时间窗的平均车速，请对照教学阈值选择道路状态。');
    });
    const output=el(p,'output');
    const lookup=el(p,'details');el(lookup,'summary','教学阈值表');el(lookup,'p','平均车速 < 30 km/h 为拥堵，达到 30 km/h 为畅通。');
    const status=appendChoice(p,'道路状态',[['畅通','畅通'],['拥堵','拥堵']]);
    status.value=draft.status;
    const submit=button(p,'提交拥堵标记',()=>{
      if(status.value!==average?.status)return ui.say('请对照平均车速和 30 km/h 的阈值核对状态。');
      if(!ui.done){ui.record('congestion',{persist:false});sync();ui.say(camera.place+'已标记为拥堵，可以保存本步结果。');}
      else ui.say('复核完成 · '+camera.place+'平均车速 '+average.value+' km/h，判定为拥堵。');
    });
    function sync(persist=true){
      output.textContent=average?'平均车速 '+average.value+' km/h（截取一位小数）':'已选 '+selected().length+' 个时间窗，请选取最近三个。';
      calc.disabled=selected().length===0;
      submit.disabled=!average||!status.value;
      if(!ui.done&&persist)ui.saveTrafficDraft({times:selected().map(r=>r.time),status:status.value});
    }
    for(const c of checks)c.onchange=()=>{
      average=null;status.value='';
      if(!ui.done)for(const id of ['average','windows','congestion'])ui.record(id,{selected:false,persist:false});
      sync();ui.say('');
    };
    status.onchange=()=>{
      if(!ui.done)ui.record('congestion',{selected:false,persist:false});
      sync();
    };
    sync(false);
  }
  function flood(ui){
    const model=ui.model;
    const p=ui.main;
    const {floodEvent,bankGround}=model;
    el(p,'p','请选择已登记的水位传感器，再点选地图上的监测点，核对水尺和岸面刻度。也可以把设备拖到监测点。');
    let selected=false;
    const sensor=button(p,bank.device,()=>{selected=true;ui.chooseBank(true);ui.say('请点选'+bank.place+'监测点。');});
    sensor.draggable=true;sensor.ondragstart=e=>{selected=true;ui.chooseBank(true);e.dataTransfer.setData('text/plain',bank.id);};
    const target=button(p,bank.place+'监测点',()=>drop('site-'+bank.id));
    target.ondragover=e=>e.preventDefault();target.ondrop=e=>{e.preventDefault();drop('site-'+bank.id,e.dataTransfer.getData('text/plain'));};
    const readings=el(p,'div');
    function draw(){
      readings.replaceChildren();
      el(readings,'p','该观测点岸面与河水直接连通，岸面对应本地水尺 '+bankGround+' cm 刻度。水面超过岸面时，两者的差值就是该点的积水深度。');
      table(readings,['同一监测点','水尺读数'],[[floodEvent.time,floodEvent.level+' cm'],[floodEvent.offline,'-- · 设备离线']]);
    }
    function drop(id,drag){
      if(id==='sensor-'+bank.id){sensor.click();return;}
      if(!selected&&drag!==bank.id)return ui.say('请先选择水位传感器。');
      if(id!=='site-'+bank.id)return ui.say('所选地点与水位传感器的安装记录不符。');
      ui.record('match');selected=false;ui.chooseBank(false);draw();ui.say(bank.device+' · '+bank.place+'已匹配。');
    }
    ui.pick(drop);
    if(ui.completed.has('match'))draw();
    el(p,'small','教学阈值：积水深度为 0 cm 时正常，超过 0 至 10 cm 为轻度，超过 10 cm 为重度。每个时刻单独判定。');
    const opts=['正常','轻度积水','重度积水','未知'].map(v=>[v,v]);
    const first=appendChoice(p,floodEvent.time+' 积水等级',opts),second=appendChoice(p,floodEvent.offline+' 积水等级',opts);
    if(ui.completed.has('level'))first.value='重度积水';
    if(ui.completed.has('unknown'))second.value='未知';
    first.onchange=()=>ui.record('level',{selected:false});
    second.onchange=()=>ui.record('unknown',{selected:false});
    button(p,'提交监测点等级',()=>{
      if(!ui.completed.has('match'))return ui.say('请先把水位读数关联到河岸监测点。');
      if(first.value!==model.judge('B',[model.depthAtBank(floodEvent.level)]).status||second.value!==model.judge('B',[null]).status)return ui.say('请按水尺与岸面刻度之差判级，并检查下一时刻是否有有效读数。');
      ui.record('level');ui.record('unknown');ui.say(bank.place+' · '+floodEvent.time+' 重度积水，'+floodEvent.offline+' 未知。');
    });
  }
  function certificate(ui){
    const model=ui.model;
    const d=modal(ui,'数字孪生工程师认证报告',true);
    el(d,'h3','实验总成绩 100 / 100 分');
    el(d,'p','综合复验 10 / 10 分');
    table(d,['能力','完成记录'],[['数据采集','五台设备均已登记、关联并接入观测'],['清洗','温度极值处理、去重与秒级对齐'],['融合','已按地点和时刻关联观测，可逐条追溯来源'],['研判','火警、拥堵、积水各 4 / 4 分']]);
    const r=ui.report();if(r){
      const run=model.replay(r.id,r.missing);
      el(d,'p',run.object+' · '+run.device+' · '+r.before+' → '+r.after);
      table(d,['复验记录','观测'],[['缺测项',model.fields[r.id].find(([key])=>key===r.missing)[1]],['原始输入',JSON.stringify(run.input)],['重跑输入',JSON.stringify(run.altered)]]);
      el(d,'blockquote',r.analysis);
    }
    button(d,'完成',()=>d.close());
  }
  function retest(ui){
    const model=ui.model;
    const p=ui.main,scenario=appendChoice(p,'测试场景',ids.map(id=>[id,sites[id].scene]));
    const missing=appendChoice(p,'选择关键观测',[]);
    let run;
    const output=el(p,'p');
    function clear(){
      run=null;output.textContent='';for(const key of ['report','rerun','perturb'])ui.record(key,{selected:false});
      ui.saveReport(null);ui.saveRetest(null);
    }
    scenario.onchange=()=>{clear();missing.replaceChildren();setChoiceOptions(missing,model.fields[scenario.value]||[]);};
    missing.onchange=clear;
    button(p,'将观测设为缺测 / 掉线',()=>{
      if(!missing.value)return ui.say('请选择场景和一条关键观测。');
      clear();ui.saveRetest({id:scenario.value,missing:missing.value});ui.record('perturb');output.textContent=missing.selectedOptions[0].textContent+' → --';
    });
    button(p,'重跑态势研判',()=>{
      if(!ui.completed.has('perturb')||!missing.value)return ui.say('请先选择观测并设置缺测。');
      calculate();ui.record('rerun');form();
    });
    function calculate(){
      run=model.replay(scenario.value,missing.value);
      const unit={A:' ℃',B:' cm 积水深度',C:' km/h'}[run.id];
      const value=v=>v===null?'缺测':v+unit;
      output.textContent=run.object+' · '+run.device+' · 重跑前 '+run.before+'（'+value(run.beforeValue)+'） → 重跑后 '+run.after+'（'+value(run.afterValue)+'）';
    }
    function form(){
      if(!run)return ui.say('请先重跑研判。');
      const d=modal(ui,'态势判断复验报告',true);
      el(d,'p','缺测观测 · '+missing.selectedOptions[0].textContent);
      el(d,'p',output.textContent);
      const which=appendChoice(d,'记录测试场景',ids.map(id=>[id,sites[id].scene]));
      const opts=['正常','火警候选','拥堵','畅通','重度积水','未知'].map(s=>[s,s]);
      const before=appendChoice(d,'记录重跑前输出',opts),after=appendChoice(d,'记录重跑后输出',opts);
      const label=el(d,'label','结合缺测观测与判定规则，解释结果为何改变或保持。');
      const input=el(label,'textarea');input.rows=5;input.maxLength=1200;
      const feedback=el(d,'p');feedback.setAttribute('role','status');
      button(d,'提交报告',()=>{
        const report={id:which.value,missing:run.missing,before:before.value,after:after.value,analysis:input.value.trim()};
        if(report.id!==run.id||!model.validateReport(report)){feedback.textContent='请核对两次输出，并在分析中说明缺失项、判定规则和结果变化。';return;}
        ui.saveReport(report);ui.record('report');d.close();ui.finishReport();
      });
    }
    if(ui.retest&&ui.completed.has('perturb')&&model.replay(ui.retest.id,ui.retest.missing)){
      scenario.value=ui.retest.id;
      missing.replaceChildren();setChoiceOptions(missing,model.fields[scenario.value],ui.retest.missing);
      output.textContent=missing.selectedOptions[0].textContent+' → --';
      if(ui.completed.has('rerun'))calculate();
    }
    button(p,'填写复验报告',form);
    if(ui.report()&&ui.completed.has('report'))button(p,'查看认证报告',()=>certificate(ui));
  }
  const operations=[inspectLocations,bindDevices,stream,cleaning,video,fusion,fire,traffic,flood,retest];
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
    else if(number===18&&!kit.locked)traffic(ui);
    else if(kit.done||kit.locked){
      el(main,'strong',number===11?'原设备部署记录':model.steps[number-11][2]);
      if(number===20&&ui.report())button(main,'查看数字孪生工程师认证报告',()=>certificate(ui)).dataset.certificate='';
      else table(main,['观测项','操作记录'],ui.model.evidence(number,[...kit.completed]));
    }else operations[number-11](ui);
    if(number!==17&&model.rubric[number]){
      const rubric=el(main,'details');rubric.dataset.scoreStep=String(number);el(rubric,'summary','评分依据 · '+model.weights[number-1]+' 分');
      table(rubric,['考核点','分值'],model.rubric[number].map(([,label,points])=>[label,points]));
    }
    main.append(msg);
  }
  return {requirements,open};
})();
