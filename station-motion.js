'use strict';

// Each track shares the same timeline. Reverse playback puts objects back in
// the opposite order, including when the user opts out of a task with Esc.
globalThis.stationMotion = (() => {
  async function play(tracks, entering, signal, duration, update) {
    if (signal.aborted || matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate) return;
    const animations = tracks.map(([element, frames, easing='linear']) => element.animate(frames,{
      duration, easing, fill:'both', direction:entering?'normal':'reverse'
    }));
    const clock=animations[0];
    let raf;
    const tick=()=>{
      const progress=clock.effect.getComputedTiming().progress;
      if(progress!==null)update(progress);
      raf=requestAnimationFrame(tick);
    };
    const stop=()=>animations.forEach(a=>a.cancel());
    signal.addEventListener('abort',stop,{once:true});
    if(update)tick();
    try {
      await Promise.all(animations.map(a=>a.finished));
    } catch(e) {
      if (e.name!=='AbortError')throw e;
    } finally {
      cancelAnimationFrame(raf);
      signal.removeEventListener('abort',stop);
      stop();
    }
  }

  // Pinhole projection calibrated to the four corners of the plan on the
  // 1672 x 941 studio set. Rotate about the paper centre as the eye rises.
  // Keep projection off the final controls so picking uses exact CSS pixels.
  function projection(room, plane, sheet) {
    const w=plane.offsetWidth, h=plane.offsetHeight;
    const dx=plane.offsetLeft + w/2 - room.parentElement.clientWidth/2;
    const dy=plane.offsetTop + h/2 - room.parentElement.clientHeight/2;
    const [width,height,y,z]=sheet ? [618.47,530.94,91.93,307.83] : [812,750,77,252];
    const sx=room.offsetWidth/1672, sy=room.offsetHeight/941;
    return [
      `translate(${-dx}px,${-dy}px) scale(${sx},${sy}) perspective(1232.14px) translate3d(-28.67px,${y}px,${z}px) rotate3d(.98873,-.09621,.11470,75.952deg) scale(${width/w},${height/h})`,
      `translate(0px,0px) scale(1,1) perspective(1232.14px) translate3d(0px,0px,0px) rotate3d(.98873,-.09621,.11470,0deg) scale(1,1)`
    ];
  }

  function table(root,desk,city,signal) {
    const room=root.querySelector('.station-set');
    const cover=room.querySelector('.desk-prop');
    const mat=document.createElement('div');
    mat.className='desk-mat';
    mat.setAttribute('aria-hidden','true');
    room.after(mat);
    root.dataset.surface=cover?'paper':'model';
    const plane=document.createElement('div');
    if (cover) {
      plane.className='paper-stack';
      cover.setAttribute('aria-hidden','true');
      desk.before(plane);
      plane.append(desk,cover);
      const fit=()=>plane.style.setProperty('--room-pose',projection(room,plane,true)[0]);
      const resize=new ResizeObserver(fit);
      resize.observe(plane);
      resize.observe(room);
      signal.addEventListener('abort',()=>resize.disconnect(),{once:true});
      fit();
    }
    const map=desk.querySelector('.map');
    if (!cover) signal.addEventListener('abort',()=>city.setTableLift(null),{once:true});
    let roomCentre;
    let first=true;
    return {
      before(){
        if(!cover && root.dataset.view==='room')roomCentre=map.getBoundingClientRect();
      },
      async play(entering){
        const ease='cubic-bezier(.42,0,.2,1)';
        const [floor,level]=projection(room,mat,false);
        const tracks=[
          [mat, [{transform:floor,opacity:0},{offset:.16,opacity:0},{offset:.54,opacity:1},{transform:level,opacity:1}],ease],
          [room,[{transform:'scale(1)'},{transform:'translateY(-23%) scale(1.57)'}],ease]
        ];
        if(cover){
          const [start,end]=projection(room,plane,true);
          tracks.push(
            [plane,[{transform:start},{transform:end}],ease],
            [cover,[{opacity:1},{opacity:1,offset:.46},{opacity:0,offset:.82},{opacity:0}]],
            [desk,[{opacity:0},{opacity:0,offset:.46},{opacity:1,offset:.82},{opacity:1}]]
          );
          for (const tool of cover.querySelectorAll('.draft-rule,.draft-pencil')) {
            tracks.push([tool,[{translate:'0 0'},{translate:'0 0',offset:.26},{translate:'90% 0',opacity:0,offset:.69},{opacity:0}]]);
          }
        } else {
          // The live WebGL canvas keeps its scene, devices and last user pose.
          // Only move the viewfinder while its actual perspective camera orbits.
          const field=map.getBoundingClientRect(), base=roomCentre||field;
          const x=base.x+base.width/2-field.x-field.width/2;
          const y=base.y+base.height/2-field.y-field.height/2;
          const scale=Math.max(base.height/field.height,base.width/field.width);
          tracks.push([map,[{transform:`translate(${x}px,${y}px) scale(${scale})`},{transform:'none'}],ease],
            [desk.querySelector('.instrument'),[{opacity:0,translate:'0 40%'},{offset:.57,opacity:0},{opacity:1,translate:'0 0'}]]);
          if(first && entering)city.topView();
          first=false;
        }
        await play(tracks,entering,signal,entering?1050:820,cover?null:city.setTableLift);
        if(!cover&&!signal.aborted)city.setTableLift(null);
      }
    };
  }
  return {table,play};
})();
