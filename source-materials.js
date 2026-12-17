'use strict';

function fillSourceProgress(button, milliseconds = 720) {
  const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : milliseconds;
  return button.querySelector('.source-fill').animate(
    [{transform:'scaleX(0)'}, {transform:'scaleX(1)'}], {duration, easing:'linear'}
  ).finished;
}

function createMaterialFigure(id) {
  const [, title] = cityExperiment.materials.find(([key]) => key === id);
  const [reading, use] = {
    cad: [
      'CAD 是计算机辅助设计的简称。总平面图以俯视方式标出建筑、道路和场地的位置、尺寸与边界。',
      '构建数字孪生城市时，可提取建筑轮廓、定位道路，核对模型的比例和位置。'
    ],
    traffic: [
      '交通网络图用节点表示路口，用连线表示路段，记录道路之间的连接关系和通行方向。',
      '数字孪生系统用它匹配车辆轨迹与路段，模拟车流，分析拥堵和绕行路线。'
    ],
    dem: [
      '数字高程模型（DEM）用高程值描述地形起伏，常用网格记录各处地面相对统一基准面的高度。',
      '数字孪生系统用它重建地形、计算坡度，结合水位等数据模拟积水范围。'
    ]
  }[id];
  const figure = document.createElement('figure');
  figure.className = 'source-map';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', {
    cad: '完整街区 CAD 总平面图，标出建筑轮廓、公园、河道及道路',
    traffic: '完整街区交通网络图，标出道路、路口和四座跨河桥',
    dem: '完整街区数字高程模型，包含地面高程栅格、河床、护岸、景观湖和东岸低点剖面',
  }[id]);
  drawEngineeringMap(canvas, id);
  const caption = document.createElement('figcaption');
  caption.innerHTML = '<strong>' + title + '</strong><span>' + {
    cad: '完整街区 · 建筑轮廓 / 道路 / 绿化 / 水系',
    traffic: '完整街区 · 重点道路 / 街区道路 / 桥梁',
    dem: '完整街区 · 1 m 高程栅格 / A–A′ 剖面',
  }[id] + '</span>';
  const guide = document.createElement('div');
  guide.className = 'archive-guide';
  guide.id = 'archive-guide-' + id;
  guide.innerHTML = `<strong>${title}</strong><p>${reading}</p><p>${use}</p><small>点击放大图纸</small>`;
  figure.append(canvas, guide, caption);
  return figure;
}


function mountSourceMaterials(root, complete, signal) {
  const room = root.querySelector('.station-set');
  const stage = root.querySelector('.archive #city-mount');
  root.dataset.surface = 'archive';
  const title = '滨海街区测绘资料';
  stage.innerHTML = `
    <div class="archive-cabinet" aria-hidden="true">
    <div class="archive-rack"></div>
    <div class="archive-shade"></div>
    <div class="archive-rig">
      <div class="binder">
        <div class="binder-base binder-blue">
          <div class="binder-inlay">
            <div class="binder-pocket"><span>图纸袋　/　共 3 张</span></div>
          </div>
        </div>
        <div class="binder-spine binder-blue"><span>${title}</span><i></i></div>
        <div class="binder-hinge">
          <div class="binder-face binder-blue">
            <div class="binder-label"><small>测绘档案　 /　 02</small><strong>${title}</strong><span>总平面 · 交通 · 高程</span></div>
          </div>
          <div class="binder-inner binder-blue">
            <div class="binder-inlay">
              <div class="binder-index"><small>测绘档案　 /　 02</small><strong>${title}</strong>
                ${cityExperiment.materials.map(([,name],i)=>`<div>0${i+1}　 ${name}</div>`).join('')}
              </div>
            </div>
          </div>
        </div>
        <div class="binder-clasp"><i></i><i></i><i></i></div>
      </div>
    </div>
    </div>
    <div class="archive-sheets" role="group" aria-label="${title}"></div>
    <button type="button" class="game-key finish-review" data-finish><kbd>E</kbd>完成查阅</button>
    <dialog class="archive-zoom">
      <button type="button" class="game-key" autofocus>收起图纸</button>
    </dialog>`;

  const find = selector => stage.querySelector(selector);
  const zoom = find('.archive-zoom');
  const finish = find('[data-finish]');
  finish.onclick = complete;
  function closePrint() {
    zoom.close();
    const paper=find('.archive-page.reading');
    if (paper) {
      paper.prepend(zoom.querySelector('.source-map'));
      paper.classList.remove('reading');
    }
  }
  zoom.onclick=closePrint;
  zoom.oncancel=event=>{event.preventDefault();closePrint();};
  // Move the original full-resolution print into the viewer. No second map
  // or scaled screenshot is needed, and Escape only dismisses this view.
  const pages = cityExperiment.materials.map(([id,name]) => {
    const paper = document.createElement('div');
    paper.className = 'archive-page';
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.source = id;
    button.setAttribute('aria-label','放大'+name);
    button.setAttribute('aria-describedby','archive-guide-'+id);
    const figure = createMaterialFigure(id);
    button.onclick = () => {
      paper.classList.add('reading');
      zoom.setAttribute('aria-label', name);
      zoom.prepend(figure);
      zoom.showModal();
    };
    paper.append(figure,button);
    find('.archive-sheets').append(paper);
    return paper;
  });

  function play(entering) {
    const book = find('.binder');
    const w = stage.clientWidth, h = stage.clientHeight;
    const width = book.offsetWidth, height = book.offsetHeight;
    // The empty slot in the cabinet photograph spans x=770..912, y=220..689.
    // The book turns about its centre, half a cover behind the row of spines.
    const depth = find('.binder-spine').offsetWidth;
    const slot = `translate3d(calc(.3vw - ${depth/2}px),-1.55dvh,${-width/2}px) rotateY(90deg) scaleY(${.496*h/height})`;
    const closed = 'translate3d(0,0,5dvh) rotateY(-7deg) rotateZ(-3deg)';
    const ease = 'cubic-bezier(.38,0,.23,1)';
    const slide = (offset, transform) => ({offset,transform,easing:ease});
    const fade = (from,to) => [{opacity:0,offset:from},{opacity:1,offset:to}];
    const dx = (w - room.offsetWidth)/2 + room.offsetWidth*.105;
    const dy = h/2 - room.offsetHeight*.25;
    const tracks = [
      [room,[slide(0,'translate(0,0) scale(1)'),slide(.29,`translate(${w/2-dx}px,${h/2-dy}px) scale(4.82)`)]],
      [find('.archive-cabinet'),[
        {offset:.16,opacity:0,transform:'scale(1.08) translateX(-3%)',easing:ease},
        {offset:.255,opacity:1}, {offset:.31,transform:'none'}
      ]],
      [find('.archive-shade'),fade(.34,.72)],
      [book,[
        slide(.31,slot),
        slide(.43,`translate3d(${-depth/2}px,0,${width*.46}px) rotateY(90deg)`),
        slide(.55,closed),slide(.65,closed),slide(.85,'translate3d(50%,25dvh,0) rotateX(34deg)')
      ]],
      [find('.binder-hinge'),[slide(.65,`translateZ(${depth}px) rotateY(0deg)`),slide(.86,'translateZ(0) rotateY(-180deg)')]],
      [find('.binder-spine'),[slide(.65,'rotateY(-90deg)'),slide(.82,'rotateY(-90deg) scaleX(0)')]],
      [find('.binder-clasp'),fade(.75,.81)],
      [finish,fade(.95,1)]
    ];
    const pocketX = w/2 + width*.48, pocketY = h*.76;
    pages.forEach((paper,i) => {
      const rect=paper.getBoundingClientRect();
      const x=pocketX-rect.x-rect.width/2, y=pocketY-rect.y-rect.height/2;
      const scale=Math.min(width*.72/rect.width,height*.54/rect.height);
      const start=.745+i*.03;
      tracks.push([paper,[
        {...slide(start,`translate(${x}px,${y}px) rotate(-7deg) scale(${scale})`),opacity:0},
        {offset:start+.038,opacity:1},
        slide(start+.195,'none')
      ]]);
    });
    // Hold the first and last poses outside each object's own time range.
    // Otherwise the browser would interpolate from the resting open folder.
    for (const [,frames] of tracks) {
      if (frames[0].offset>0) frames.unshift({...frames[0],offset:0});
      if (frames.at(-1).offset<1) frames.push({...frames.at(-1),offset:1});
    }
    return stationMotion.play(tracks,entering,signal,entering?2900:1860);
  }
  return {play};
}
