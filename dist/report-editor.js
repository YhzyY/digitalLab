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
  const nav=node(editor,'nav',undefined,'report-tabs');
  nav.setAttribute('aria-label','报告章节');
  const pages=['实验目的',...sections.map(section=>section.title.slice(2))].map(title=>{
    const button=node(nav,'button',title);
    button.type='button';
    return button;
  });
  const fields = node(editor,'fieldset',undefined,'report-fields');
  fields.setAttribute('aria-label','实验报告正文');
  const sheet = node(fields,'div',undefined,'report-rows');
  function row(label,index=0) {
    const section = node(sheet,'div',undefined,'report-row');
    section.dataset.page=index;
    const heading = node(section,'h3',label,'report-row-label');
    return {heading, body:node(section,'div',undefined,'report-cell')};
  }
  node(row('实验名称').body,'strong',title);
  node(row('一、实验目的').body,'p',purpose);
  const rules=row('填写要求').body;
  node(rules,'p','写清原理、操作步骤和实验心得。截图应能辨认地点、时间或读数，并在正文中说明它支持哪项判断。');
  node(rules,'p','保存草稿后可继续编辑。完成三节正文后，点击「核对成绩」检查得分并确认交班。');
  function selectPage(index) {
    pages.forEach((button,i)=>button.setAttribute('aria-pressed',String(index===i)));
    for(const section of sheet.children)section.hidden=Number(section.dataset.page)!==index;
    fields.scrollTop=0;
  }
  pages.forEach((button,i)=>button.onclick=()=>selectPage(i));
  const footer = node(editor,'div',undefined,'report-footer');
  const status = node(footer,'p',message || '', 'report-status');
  status.setAttribute('role','status');
  const actions = node(footer,'div',undefined,'report-actions');
  const saveButton = node(actions,'button',done?'保存修改':'保存草稿','button secondary');
  saveButton.hidden=locked;
  const pdfButton = node(actions,'button','导出 PDF','button secondary');
  const review = node(actions,'button',locked||(!remote&&done)?'查看成绩':'核对成绩','button');
  review.dataset.reviewScore='';
  let busy = false;
  function setBusy(value) {
    busy = value;
    fields.disabled = locked || busy;
    saveButton.disabled = locked || busy;
    pdfButton.disabled = busy;
    review.disabled = busy;
    pages.forEach(page=>page.disabled=busy);
    editor.setAttribute('aria-busy',String(value));
  }
  setBusy(false);
  const modified = () => { status.textContent = '有尚未保存的修改。'; };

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
  for (const [index,{key, title:heading, words,tips}] of sections.entries()) {
    const {heading:label, body} = row(heading,index+1);
    node(label,'small','约 '+words+' 字');
    node(body,'p',tips.join(''),'report-tips');
    const contents = node(body,'div',undefined,'report-blocks');
    const toolbar = node(body,'div',undefined,'report-tools');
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
        field.rows=draft[key].length===1?(key==='principle'?8:5):3;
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
  selectPage(0);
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
      selectPage(missing+1);
      status.textContent='请先填写'+pages[missing+1].textContent+'，也可以先保存草稿。';
      fields.querySelector('.report-row:not([hidden]) textarea').focus();
      return;
    }
    const result=assess(report);
    const dialog=node(editor,'dialog',undefined,'datum-quiz grade-review');
    dialog.setAttribute('aria-labelledby','score-title');
    const header=node(dialog,'header');
    node(header,'span','滨河测绘站　/　交班核对');
    node(header,'small',result.questions+' 道题');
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
