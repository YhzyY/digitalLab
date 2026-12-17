'use strict';

// The local export and the iLab attachment share the same PDF generator.
let reportPdfLibrary;
function loadReportPdfLibrary() {
  if (!reportPdfLibrary) {
    reportPdfLibrary = new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = 'assets/vendor/pdf-lib.min.js';
      script.onload = () => resolve(globalThis.PDFLib);
      script.onerror = () => {
        reportPdfLibrary = null;
        script.remove();
        reject(new Error('PDF 组件加载失败，请重试。'));
      };
      document.head.append(script);
    });
  }
  return reportPdfLibrary;
}

async function writtenReportFile(report, retest, model) {
  const {PDFDocument} = await loadReportPdfLibrary();
  const pdf = await PDFDocument.create();
  pdf.setTitle(cityReportData.title+' · 实验报告');
  const width=595, height=842, margin=46, lineHeight=19;
  const canvas=document.createElement('canvas');
  canvas.width=width*2; canvas.height=height*2;
  const ctx=canvas.getContext('2d');
  ctx.scale(2,2);
  const font = '"PingFang SC","Microsoft YaHei",sans-serif';
  let y, page, pictures;
  function newPage() {
    page=pdf.addPage([width,height]);
    pictures=[];
    ctx.fillStyle='#fff'; ctx.fillRect(0,0,width,height);
    ctx.fillStyle='#56685f'; ctx.font='9px '+font;
    ctx.fillText(cityReportData.title,margin,34);
    ctx.fillText(String(pdf.getPageCount()),width-margin-6,height-27);
    ctx.fillStyle='#cbd6ce'; ctx.fillRect(margin,42,width-2*margin,0.7);
    y=69;
  }
  async function finishPage() {
    const text=await pdf.embedPng(canvas.toDataURL('image/png'));
    page.drawImage(text,{x:0,y:0,width,height});
    for(const picture of pictures)page.drawImage(picture.img,picture.rect);
  }
  async function reserve(space) {
    if(y+space>height-margin) {await finishPage(); newPage();}
  }
  async function paragraph(text, size=11, bold=false) {
    const style=(bold?'600 ':'')+size+'px '+font;
    const lines=[];
    for(const part of text.replace(/\r\n?/g,'\n').split('\n')){
      let line='', used=0;
      ctx.font=style;
      for(const char of part) {
        const w=ctx.measureText(char).width;
        if(line && used+w>width-2*margin){lines.push(line);line='';used=0;}
        line+=char; used+=w;
      }
      lines.push(line);
    }
    for(const line of lines){
      await reserve(lineHeight);
      ctx.font=style; ctx.fillStyle=bold?'#21543e':'#22362c';
      ctx.fillText(line,margin,y);
      y+=lineHeight;
    }
  }
  async function heading(title) {
    await reserve(52);
    y+=9;
    await paragraph(title,14,true);
    y+=3;
  }
  newPage();
  await paragraph('实验报告',22,true);
  y+=10;
  await paragraph('实验名称　'+cityReportData.title,12,true);
  await heading('一、实验目的');
  await paragraph(cityReportData.purpose);
  for(const section of cityReportData.sections){
    await heading(section.title);
    for(const block of report[section.key]){
      if(block.image) {
        const img=await pdf.embedJpg(block.image);
        const scale=Math.min((width-2*margin)/img.width, (height-2*margin-70)/img.height, 0.75);
        const w=img.width*scale, h=img.height*scale;
        await reserve(h+15);
        pictures.push({img,rect:{x:margin, y:height-y-h+6, width:w, height:h}});
        y+=h+15;
      } else if(block.text) await paragraph(block.text);
    }
  }
  if(retest && model.validateReport(retest)){
    await heading('附　缺测复验记录');
    const {object,device}=model.replay(retest.id,retest.missing);
    const field=model.fields[retest.id].find(([key])=>key===retest.missing)[1];
    await paragraph(object+' · '+device+'　缺测项：'+field);
    await paragraph('重跑前：'+retest.before+'　重跑后：'+retest.after);
    await paragraph(retest.analysis);
  }
  await finishPage();
  const bytes=await pdf.save();
  return new File([bytes],'孪生城市多源数据融合与智能态势感知实验报告.pdf',{type:'application/pdf'});
}

async function downloadWrittenReportPdf(report, retest, model) {
  const file=await writtenReportFile(report,retest,model);
  const url=URL.createObjectURL(file);
  const link=document.createElement('a');
  link.href=url; link.download=file.name;
  document.body.append(link); link.click(); link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
