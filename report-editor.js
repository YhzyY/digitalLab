'use strict';

function mountWrittenReport({editor, initial, locked, done, remote, message, retest, model, persist, assess}) {
  const {sections, title, purpose} = cityReportData;
  const draft = cityReportData.read(initial);
  function node(parent, tag, text, cls) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (cls) element.className = cls;
    parent.append(element);
    return element;
  }
  const name=node(editor,'header',undefined,'report-name');
  node(name,'strong','实验报告');
  const subject=node(name,'span',title);
  subject.setAttribute('aria-label','实验名称　'+title);
  const fields = node(editor,'fieldset',undefined,'report-fields');
  fields.setAttribute('aria-label','实验报告正文');
  const sheet = node(fields,'div',undefined,'report-rows');
  function row(label) {
    const section = node(sheet,'section',undefined,'report-row');
    const side=node(section,'div',undefined,'report-side');
    const heading=node(side,'h3',label,'report-row-label');
    return {section,side,heading,body:node(section,'div',undefined,'report-cell')};
  }
  node(row('一、实验目的').body,'p',purpose);
  const footer = node(editor,'div',undefined,'report-footer');
  const status = node(footer,'p',message || '', 'report-status');
  status.setAttribute('role','status');
  const actions = node(footer,'div',undefined,'report-actions');
  const saveButton = node(actions,'button',done?'保存修改':'保存草稿','button secondary');
  saveButton.hidden=locked;
  const pdfButton = node(actions,'button','导出报告','button secondary');
  const review = node(actions,'button',locked||(!remote&&done)?'查看成绩':'核对成绩','button');
  review.dataset.reviewScore='';
  let busy = false;
  function setBusy(value) {
    busy = value;
    fields.disabled = locked || busy;
    saveButton.disabled = locked || busy;
    pdfButton.disabled = busy;
    review.disabled = busy;
    editor.setAttribute('aria-busy',String(value));
  }
  setBusy(false);
  let highlight;
  function modified() {
    highlight?.cancel();
    status.textContent='有尚未保存的修改。';
  }

  async function screenshot(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const scale = Math.min(1, 1500/Math.max(img.naturalWidth,img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1,Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1,Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      return canvas.toDataURL('image/jpeg',0.79);
    } catch { throw new Error('无法读取这张截图，请选择 PNG、JPEG 或 WebP 图片。'); }
    finally { URL.revokeObjectURL(url); }
  }
  const editableRows=[];
  for (const {key, title:heading, words,tips} of sections) {
    const {section,side,heading:label,body} = row(heading);
    editableRows.push(section);
    node(label,'small','约 '+words+' 字');
    node(body,'p',tips.join(''),'report-tips');
    const contents = node(body,'div',undefined,'report-blocks');
    const toolbar = node(side,'div',undefined,'report-tools');
    const insert = node(toolbar,'button','插入截图');
    insert.type = 'button';
    insert.setAttribute('aria-label',heading+'，插入截图');
    const picker = node(toolbar,'input');
    picker.type='file'; picker.accept='image/png,image/jpeg,image/webp'; picker.multiple=true; picker.hidden=true;
    const count = node(toolbar,'span');
    const updateCount = () => { count.textContent = Array.from(draft[key].map(b=>b.text||'').join('').replace(/\s/g,'')).length+' 字'; };
    let active = draft[key].length-1;
    async function addImages(files) {
      if (busy || locked || !files.length) return;
      const area = contents.querySelector('[data-block="'+active+'"]');
      const index = active;
      const start = area.selectionStart;
      const end = area.selectionEnd;
      const blocks = draft[key];
      setBusy(true);
      status.textContent = '正在插入截图…';
      try {
        const insertions = [{text:blocks[index].text.slice(0,start)}];
        for (const file of files) {
          if (!['image/png','image/jpeg','image/webp'].includes(file.type)) throw new Error('请选择 PNG、JPEG 或 WebP 截图。');
          if (insertions.length>1) insertions.push({text:''});
          insertions.push({image:await screenshot(file)});
        }
        insertions.push({text:blocks[index].text.slice(end)});
        const next = [...blocks.slice(0,index),...insertions,...blocks.slice(index+1)];
        cityReportData.read({...draft,[key]:next});
        draft[key]=next;
        active=index+insertions.length-1;
        draw(); modified();
      } catch(error) { status.textContent=error.message; }
      finally { setBusy(false); }
      contents.querySelector('[data-block="'+active+'"]')?.focus();
    }
    insert.onclick=()=>picker.click();
    picker.onchange=()=>{ const files=Array.from(picker.files); picker.value=''; void addImages(files); };
    function draw() {
      contents.replaceChildren();
      draft[key].forEach((block,index)=>{
        if (block.image) {
          const figure=node(contents,'figure');
          const img=node(figure,'img');
          img.src=block.image; img.alt=heading+'截图 '+((index+1)/2);
          if (!locked) {
            const remove=node(figure,'button','移除截图');
            remove.type='button';
            remove.setAttribute('aria-label','移除'+img.alt);
            remove.onclick=()=>{
              const blocks=draft[key];
              const left=blocks[index-1].text, right=blocks[index+1].text;
              blocks.splice(index-1,3,{text:left+right});
              active=index-1;
              draw(); modified(); contents.querySelector('[data-block="'+active+'"]').focus();
            };
          }
          return;
        }
        const field=node(contents,'textarea');
        field.dataset.block=index;
        field.rows=3;
        field.value=block.text;
        field.placeholder='填写'+heading.slice(2)+'…';
        field.setAttribute('aria-label',heading+(index?'，截图后正文':''));
        field.onfocus=()=>{active=index;};
        field.oninput=()=>{block.text=field.value;modified();updateCount();};
        field.onpaste=event=>{
          const files=Array.from(event.clipboardData?.files || []);
          if (!files.length) return;
          event.preventDefault(); void addImages(files);
        };
      });
      updateCount();
    }
    draw();
    if(locked)insert.hidden=true;
  }
  saveButton.onclick=async()=>{
    setBusy(true);
    try {status.textContent=await persist(cityReportData.read(draft),false);}
    catch(error){status.textContent=error.message;}
    finally {setBusy(false);}
  };
  review.onclick=()=>{
    const handIn=!locked && (!done || remote);
    const report=cityReportData.read(draft);
    const missing=cityAssessment.reportParts(report).findIndex(part=>!part.chars);
    if(handIn && missing!==-1){
      status.textContent='请先填写'+sections[missing].title.slice(2)+'，也可以先保存草稿。';
      const section=editableRows[missing];
      const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
      section.querySelector('textarea').focus({preventScroll:true});
      section.scrollIntoView({behavior:'instant',block:section.offsetHeight>fields.clientHeight?'start':'center'});
      highlight?.cancel();
      const red='#d52020';
      highlight=section.animate(
        {outlineColor:reduce?[red,red]:['transparent',red,red,'transparent']},
        {duration:1400,easing:'ease-in-out'}
      );
      return;
    }
    const result=assess(report);
    const dialog=node(editor,'dialog',undefined,'datum-quiz grade-review');
    dialog.setAttribute('aria-labelledby','score-title');
    const header=node(dialog,'header');
    node(header,'span','滨河测绘站　/　交班核对');
    node(header,'small',result.questions+' 项判断');
    node(dialog,'h2','实验成绩　'+result.score+' / 100 分').id='score-title';
    const split=node(dialog,'div',undefined,'grade-split');
    for(const [label,value] of [['知识判断',result.theory],['实验操作',result.practice],['报告完整性',result.report]]) {
      const item=node(split,'div',label);
      node(item,'strong',value+' 分');
    }
    const detail=node(dialog,'div',undefined,'grade-detail');
    for(const module of cityExperiment.modules){
      const group=node(detail,'details');
      const rows=result.rows.slice(module.start-1,module.end);
      const sum=k=>rows.reduce((s,r)=>s+r[k],0);
      node(group,'summary',module.name+'　'+sum('points')+' / '+sum('max')+' 分');
      for (const row of rows) {
        const line=node(group,'div',undefined,'grade-row');
        node(line,'span',row.number+'　'+row.title);
        node(line,'b',row.points+' / '+row.max);
        if(row.coverage){
          const {problemScore,methodScore,complete}=row.coverage;
          node(group,'div','问题判断 '+problemScore+' / 2　补拍方式 '+methodScore+' / 2　验收 '+Number(complete)+' / 1','grade-row');
        }
        if(row.number===10 && row.questions)node(group,'div','对象编号判断 '+row.theory+' / 1　楼栋与桥梁挂接 '+row.practice+' / '+cityAssessment.registryPoints,'grade-row');
        if(row.number===11 && !row.questions)node(group,'div','照片框选 '+row.practice+' / '+row.max+' 台，每台 1 分','grade-row');
        if(row.cleaning)node(group,'div',row.cleaning.items.map(item=>item.name+' '+item.score+' / 5').join('　'),'grade-row');
        if(row.points<row.max)line.classList.add('missed');
      }
    }
    const note=node(dialog,'p',handIn?(remote?'确认后提交成绩，再上传本次报告 PDF。实验空间接收成绩后将锁定本次实验。':'确认后在本机完成实验并保存报告。'):'可展开各环节查看步骤分数。');
    note.setAttribute('role','status');
    const buttons=node(dialog,'footer');
    const back=node(buttons,'button',handIn?'返回修改':'返回报告');
    back.onclick=()=>dialog.close();
    if(handIn){
      const confirm=node(buttons,'button',remote?'确认交班并回传':'确认交班');
      confirm.dataset.confirmGrade='';
      confirm.onclick=async()=>{
        setBusy(true);
        back.disabled=confirm.disabled=true;
        note.textContent=remote?'正在保存记录并回传成绩和报告…':'正在保存实验结果…';
        try{
          await persist(report,true);
          dialog.close();
        }catch(error){note.textContent=error.message;}
        finally {setBusy(false);back.disabled=confirm.disabled=false;}
      };
    }
    dialog.oncancel=event=>{if(busy)event.preventDefault();};
    dialog.onclose=()=>dialog.remove();
    dialog.showModal();
  };
  pdfButton.onclick=async()=>{
    setBusy(true);
    status.textContent='正在生成 PDF…';
    try {
      await downloadWrittenReportPdf(cityReportData.read(draft),retest(),model);
      status.textContent='PDF 已导出。';
    } catch(error){status.textContent='导出失败。'+error.message;}
    finally {setBusy(false);}
  };
}
