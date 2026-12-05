'use strict';

function mountWrittenReport({editor, guide, initial, locked, message, retest, model, persist}) {
  const {sections, title, purpose} = cityReportData;
  const draft = cityReportData.read(initial);
  function node(parent, tag, text, cls) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (cls) element.className = cls;
    parent.append(element);
    return element;
  }
  function guideSection(heading, points) {
    const section = node(guide,'section');
    node(section,'h3',heading);
    const list = node(section,'ul');
    for (const point of points) node(list,'li',point);
  }
  guideSection('一、实验目的',['围绕本页给出的实验目的，说明观测数据如何支持城市事件判断。']);
  for (const section of sections) guideSection(section.title+'（约 '+section.words+' 字）',section.tips);
  guideSection('五、格式与保存',['截图应能辨认地点、时间或关键读数，并在正文中说明它支持哪项判断。','点击“保存”即可完成本步，之后仍可补充正文和截图并再次保存。导出 PDF 时会保留正文和截图。']);

  const fields = node(editor,'fieldset',undefined,'report-fields');
  fields.setAttribute('aria-label','实验报告正文');
  const sheet = node(fields,'div',undefined,'report-rows');
  function row(label) {
    const section = node(sheet,'div',undefined,'report-row');
    const heading = node(section,'h3',label,'report-row-label');
    return {heading, body:node(section,'div',undefined,'report-cell')};
  }
  node(row('实验名称').body,'strong',title);
  node(row('一、实验目的').body,'p',purpose);
  const footer = node(editor,'div',undefined,'report-footer');
  const status = node(footer,'p',message || '', 'report-status');
  status.setAttribute('role','status');
  const actions = node(footer,'div',undefined,'report-actions');
  const saveButton = node(actions,'button','保存','button');
  const pdfButton = node(actions,'button','导出 PDF','button secondary');
  let busy = false;
  function setBusy(value) {
    busy = value;
    fields.disabled = locked || busy;
    saveButton.disabled = locked || busy;
    pdfButton.disabled = busy;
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
  for (const {key, title:heading, words} of sections) {
    const {heading:label, body} = row(heading);
    node(label,'small','约 '+words+' 字');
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
  saveButton.onclick=async()=>{
    setBusy(true);
    try {status.textContent=await persist(cityReportData.read(draft));}
    catch(error){status.textContent=error.message;}
    finally {setBusy(false);}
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
