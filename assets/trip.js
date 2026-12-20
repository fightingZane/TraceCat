// Replay by net. A step lights only recorded segments and matching pads.
// Never draw a straight synthetic trace between pad coordinates.
const tripColors=['#ffcc4b','#42e8fa','#f0a0fb','#91ef7f','#ff9871','#a7afff'];
let tripModel;
function tripSteps(m){
 const tokens=m.trace||[];
 return tokens.flatMap((a,k)=>{
   if(!a.startsWith('n:')||!own(E,a.slice(2)))return [];
   const name=a.slice(2);
   const refs=[tokens[k-1],tokens[k+1]].filter(s=>s?.startsWith('p:')&&own(P,s.slice(2))).map(s=>s.slice(2));
   const ends=E[name].filter(([r])=>refs.includes(r));
   const captions=refs.map(r=>{
     const pins=ends.filter(([p])=>p===r).map(([,j])=>j);
     return r+(pins.length?'.'+pins.slice(0,3).join('/')+(pins.length>3?'…':''):'')
   });
   return [{name,refs,ends,captions}];
 }).map((s,i)=>({...s,color:tripColors[i%tripColors.length]}))
}
function tripBranch(steps,paired=false){
 const stepKey=paired?'data-pair-step':'data-step';
 return '<div class="mind-steps">'+join(steps,(s,i)=>
 '<button '+stepKey+'="'+i+'" style="--step:'+s.color+'"><b><i></i>'+esc(s.name)+'</b><small>'+esc(s.captions.join(' → ')||'检查网络端点')+'</small></button>')+'</div>';
}
function tripMind(steps,paired=false){
 const moduleKey=paired?'data-pair-module':'data-mod';
 const branch=tripBranch(steps,paired);
 return '<section class="modList mind-tree"><div class="mind-title"><b>功能思维导图</b><small>'+mods.length+' 组</small></div><div class="mind-root">'+esc(meta.title)+'</div><div class="mind-trunk">'+join(mods,(x,i)=>
   '<div class="mind-group"><button '+moduleKey+'="'+i+'" class="'+(i===cursor?'here':'')+'" title="'+esc(x.title)+'"><i>'+number(i)+'</i><span>'+esc(x.title)+'</span><small>'+(i===cursor?'−':'＋')+'</small></button>'+(i===cursor?branch:'')+'</div>')+
 '</div></section>'
}
function tripDraft(scene){
 const graphic=scene.graphic;
 return graphic.slice(graphic.indexOf('>')+1,graphic.lastIndexOf('</svg>'));
}
function switchTripModule(){
 if(!tripModel?.changeModule||!mods[cursor])return false;
 tripModel.changeModule();
 return true;
}
function overview(){
 if(!mods.length)return '<div class="note">缺少足够的器件信息，请查看图纸与依据。</div>';
 const m=mods[cursor],steps=tripSteps(m);hi=new Set(m.parts);
 const scene=atlasScene(),page=scene.page,align=val(D.align||{},page);
 const availableImage=own(I,page)&&align&&align.length===3&&align[2]>0;
 const plate=schematic?'原理图':D.redrawn?'PCB 重绘图':'PCB 工程图';
 const full=scene.vb.slice();
 const picture=availableImage?'<use class="trip-image" href="#img'+I[page][0]+'" transform="scale('+(1/align[2])+') translate('+(-align[0])+' '+(-align[1])+')"/>':'';
 const contents=availableImage?'':tripDraft(scene);
 if(availableImage&&schematic)full.splice(0,4,-align[0]/align[2],-align[1]/align[2],I[page][1]/align[2],I[page][2]/align[2]);
 tripModel={scene,m,steps,full,availableImage};
 const sheetButton=D.sheets.length&&typeof sheetLesson==='function'?'<button class="open-sheet" data-open-sheet="'+cursor+'">原理图对照 ↗</button>':'';
 return '<div class="trip-layout"><div class="goal"><div class="eyebrow">整板目标</div><p>'+esc(study.goal)+'</p><button data-tab="system">看分工图 ↗</button></div>'+
 '<div class="trip-deck">'+tripMind(steps)+'<section class="trip-center" id="trip-center">'+
 '<div class="trip-heading"><b>跟着连接走一遍</b><span class="push"></span>'+sheetButton+'<button id="trip-zoom">专注看图</button></div>'+
 '<div class="trip-paper '+(schematic?'is-schematic':'')+'"><div class="trip-tools"><small id="trip-kind">'+(availableImage?plate:'坐标简图')+'</small><span class="push"></span>'+
 (availableImage&&!schematic?'<button id="trip-mode">切到简图</button>':'')+'<button id="trip-sub" aria-label="缩小">−</button><button id="trip-plus" aria-label="放大">＋</button><button id="trip-fit">全图</button></div>'+
 '<div class="trip-map"><svg class="trip-vector" aria-label="'+plate+'和当前模块高亮路径" viewBox="'+full.join(' ')+'">'+picture+
 '<g class="trip-draft" '+(availableImage?'style="display:none"':'')+'>'+contents+'</g><g class="trip-overlay"></g></svg><div class="trip-tags"></div></div>'+
 '<div id="trip-legend"></div><div id="trip-note" hidden></div></div>'+
 '<div class="trip-buttons"><button id="trip-prev">← 上一步</button><button id="trip-all">整条路径</button><button id="trip-next">下一步 →</button><span class="push"></span><small id="trip-count"></small></div>'+
 '<div id="trip-explain" aria-live="polite"></div><div class="trip-foot"><span>滚轮缩放 · 拖动平移</span><button data-map>查零件和引脚 ↗</button></div>'+
 (lesson.warnings.length?'<div class="alert">'+rich(lesson.warnings[0])+'</div>':'')+'</section>'+
 '<article id="module" class="module">'+moduleCard(m)+'</article></div></div>'
}
function mountTrip(){
 const {scene,full,availableImage}=tripModel;
 let {m,steps}=tripModel;
 const root=$('trip-center'),map=root.querySelector('.trip-map'),svg=map.querySelector('svg'),labels=map.querySelector('.trip-tags'),overlay=map.querySelector('.trip-overlay');
 const targets=queryTargets(svg,queryScene(scene.page));
 const pi=schematic?2:3, scalar=schematic?10:1, span=Math.max(...full.slice(2));
 const segments=name=>schematic?val(val(S,name,{}),scene.page,[]):val(T,name,[]);
 let selected=-1,view=full.slice(),drag=null,moved=false,shown=[],mode=availableImage?'image':'draft';
 const tree=content.querySelector('.mind-tree');
 let buttons=tree.querySelectorAll('[data-step]'),labelFrame=0;
 function placeLabels(){
   cancelAnimationFrame(labelFrame);labelFrame=0;
   if(svg.classList.contains('is-moving'))return;
   if(!svg.isConnected||!shown.length){labels.innerHTML='';return}
   const rect=map.getBoundingClientRect(),mat=svg.getScreenCTM();if(!mat)return;
   const used=[];let html='';
   for(const [r,color] of shown){
     const bb=scene.footprints.get(r)?.bb;if(!bb)continue;
     const [a,b,w,h]=bb;
     const p=new DOMPoint(a+w/2,b+h/2).matrixTransform(mat),cx=p.x-rect.left,cy=p.y-rect.top;
     if(cx<0||cy<0||cx>rect.width||cy>rect.height)continue;
     const tw=Math.min(160,Math.max(36,r.length*7.6+14)),th=23;
     const dh=clip(h*mat.d/2+7,9,85);
     const tries=[[0,-dh-th],[0,dh],[tw*.52+9,-th/2],[-tw*.52-9,-th/2],[0,-dh-th*2-4],[0,dh+th+4]];
     let bx=0,by=0,cost=Infinity;
     tries.forEach(([dx,dy],i)=>{
       const x=clip(cx+dx-tw/2,2,rect.width-tw-2),y=clip(cy+dy,2,rect.height-th-2);
       const loss=i*6+(cx>=x&&cx<=x+tw&&cy>=y&&cy<=y+th?85:0)+used.reduce((n,[l,t,sz])=>n+(x<l+sz+3&&x+tw+3>l&&y<t+th+2&&y+th+2>t?150:0),0);
       if(loss<cost){cost=loss;bx=x;by=y}
     });
     used.push([bx,by,tw]);
     const vx=bx+tw/2,vy=by+th/2;
     html+='<i style="left:'+cx+'px;top:'+cy+'px;width:'+Math.hypot(vx-cx,vy-cy)+'px;transform:rotate('+Math.atan2(vy-cy,vx-cx)+'rad);background:'+color+'"></i>'+
      '<button '+attrs(r)+' title="'+esc(r)+'" style="left:'+bx+'px;top:'+by+'px;width:'+tw+'px;--step:'+color+'">'+esc(r)+'</button>'
   }
   labels.innerHTML=html
 }
 function queueLabels(){
   if(!labelFrame)labelFrame=requestAnimationFrame(placeLabels);
 }
 function takeOver(){
   targets.hide();
   const current=motion.stop(svg);
   if(current){view=current;queueLabels()}
 }
 function setView(box,smooth=true){
   targets.hide();
   view=box;
   motion.view(svg,box,smooth,smooth?placeLabels:queueLabels);
 }
 function zoom(scale,point){
   const rx=point?.x??view[0]+view[2]/2,ry=point?.y??view[1]+view[3]/2;
   const f=clip(scale*view[2],full[2]/80,full[2]*1.6)/view[2];
   setView([rx+(view[0]-rx)*f,ry+(view[1]-ry)*f,view[2]*f,view[3]*f],!point)
 }
 function choose(i,smooth=true){
   targets.paint(null);
   selected=i;const all=i<0, step=steps[i], show=all?steps:[step];
   const names=[...new Set(all?(m.trace||[]).filter(s=>s.startsWith('p:')&&own(P,s.slice(2))).map(s=>s.slice(2)):step.refs)];
   const spots=[],markRefs=names.length?names:all?m.parts:[];
   shown=[];
   const missing=[];
   let pads='',wires='',outlines='',fills='',vias='';
   for(const s of show){
     const pours=schematic?[]:val(D.outline?.pours||{},s.name,[]);
     const holes=schematic?[]:val(D.outline?.netVias||{},s.name,[]);
     for(const [layer,d] of pours)fills+='<path d="'+esc(d)+'" class="trip-pour" data-pour-net="'+esc(s.name)+'" data-layer="'+esc(layer)+'" fill-rule="evenodd" fill="'+s.color+'" stroke="'+s.color+'" stroke-width=".8" vector-effect="non-scaling-stroke" fill-opacity=".3" stroke-opacity=".88" pointer-events="none"/>';
     for(const [x,y,outer,inner] of holes) vias+=dot(x,y,outer/2,s.color,'class="trip-via"')+dot(x,y,inner/2,'#10292b');
     const path=segments(s.name).map(v=>{
       const [x,y,u,vv]=schematic?v:v.slice(1);
       return x===u&&y===vv?'':'M'+x+' '+y+'L'+u+' '+vv
     }).join('');
     if(path)wires+='<path d="'+path+'" vector-effect="non-scaling-stroke" class="trip-halo"/><path d="'+path+'" class="trip-wire" data-route-net="'+esc(s.name)+'" stroke="'+s.color+'" vector-effect="non-scaling-stroke"/>';
     else if(!pours.length)missing.push(s.name);
     for(const [r,j] of E[s.name]){
       const xy=P[r].pins[j]?.[pi];
       if(!xy||!scene.centers.has(r))continue;
       const [x,y,w,h]=xy, main=s.refs.includes(r);
       if(main||!s.refs.length)spots.push([x,y]);
       const radius=Math.max(span*(main?.006:.0035),Math.min(w||0,h||0)*.38);
       pads+=dot(x,y,radius,s.color,'class="trip-pad" vector-effect="non-scaling-stroke" stroke="'+(main?'white':'#112e33')+'" stroke-width="'+(main?1.7:.7)+'"'+attrs(r,j));
     }
   }
   for(const r of markRefs){
     const bb=scene.footprints.get(r)?.bb;if(!bb)continue;
     const [x,y,w,h]=bb,margin=.23*scalar;
     const color=show.find(s=>s.refs.includes(r))?.color||'#ffe197';
     spots.push([x,y],[x+w,y+h]);
     outlines+='<rect class="trip-component" '+attrs(r)+' x="'+(x-margin)+'" y="'+(y-margin)+'" width="'+(w+2*margin)+'" height="'+(h+2*margin)+'" rx="'+margin+'" vector-effect="non-scaling-stroke" stroke="'+color+'" fill="'+color+'30"/>';
     if(names.length||markRefs.length<7)shown.push([r,color]);
   }
   overlay.innerHTML=fills+outlines+wires+vias+pads;
   const toggle=root.querySelector('[data-open-sheet]');
   if(toggle){toggle.dataset.openSheet=cursor;toggle.dataset.crossNet=step?.name||''}
   const chosen=all||!spots.length?full:bounds(spots,Math.max(.9*scalar,span*.047),Math.max(6*scalar,span*.155));
   for(const [j,el] of buttons.entries()){
    el.classList.toggle('is-step',j===i);el.setAttribute('aria-pressed',String(j===i))
   }
   $('trip-kind').title=availableImage?(D.redrawn?'依据工程坐标重绘':'按工程图像坐标对齐，定位可能有少量偏差'):'暂无图纸预览';
   $('trip-count').textContent=steps.length?(all?'共 '+steps.length+' 段':(i+1)+' / '+steps.length):'器件定位';
   $('trip-all').classList.toggle('sel',all);$('trip-prev').disabled=all;$('trip-next').disabled=i>=steps.length-1;
   $('trip-legend').innerHTML=join(steps,(s,k)=>'<button data-step="'+k+'" class="'+(all||i===k?'':'faded')+'" style="--step:'+s.color+'"><i></i>'+esc(s.name)+'</button>')||'<small>没有可标注的网络</small>';
   const note=all?null:walkSteps(cursor)[i];
   const detail=all?'<b>整条路径</b>　'+(steps.length?'选择线名逐段追线，点图上的零件和走线查看详情。':'当前只标出能定位的零件。'):
     '<b>第 '+(i+1)+' 段</b>　'+net(step.name)+'　'+join(note.ends,([r,j])=>ref(r,j))+
     '<div class="trip-reason">'+join([['这一步',note.what],['接线原理',note.why],['看图验证',note.check]],([title,text])=>
       '<strong>'+title+'</strong><span>'+esc(text)+'</span>')+'</div>';
   const gap=missing.length?'未读到 '+missing.map(esc).join('、')+(schematic?' 的图纸线段，只标已知引脚。':' 的走线或铺铜，仅显示同网焊盘。'):(!steps.length?'这个模块缺少可追踪的网络。':'');
   $('trip-note').hidden=!gap;$('trip-note').innerHTML=gap;
   const evidence=schematic?'这里仅有原理图，无法定位实物。':show.length>missing.length?'高亮包括'+[wires?'走线':'',fills?'铺铜区域':'',vias?'过孔':'',pads?'焊盘':''].filter(Boolean).join('、')+'。不同层叠加显示，分支也会亮起。':'';
   $('trip-explain').innerHTML=detail+'<div class="hint">'+(spots.length?'':'缺少对应位置。')+evidence+'</div>';
   $('trip-explain').scrollTop=0;
   setView(chosen,smooth);
   if(smooth)motion.enter($('trip-explain'));
 }
 // Reuse the drawing, active layer and tool handlers across modules.
 tripModel.changeModule=()=>{
   m=tripModel.m=mods[cursor];steps=tripModel.steps=tripSteps(m);hi=new Set(m.parts);
   const old=tree.querySelector('.here'),next=tree.querySelector('[data-mod="'+cursor+'"]');
   old.classList.remove('here');old.querySelector('small').textContent='＋';
   tree.querySelector('.mind-steps').remove();
   next.classList.add('here');next.querySelector('small').textContent='−';
   next.insertAdjacentHTML('afterend',tripBranch(steps));
   buttons=tree.querySelectorAll('[data-step]');
   $('module').innerHTML=moduleCard(m);
   $('module').scrollTop=0;
   choose(-1);
   motion.enter($('module'));
 };
 root.onclick=e=>{
   if(map.contains(e.target)){
     e.stopPropagation();
     if(moved){moved=false;return}
     const tag=e.target.closest('.trip-tags [data-part]');
     if(tag)targets.inspect({r:tag.dataset.part});
     else targets.pick(e);
     return;
   }
   const step=e.target.closest('[data-step]');
   if(step)choose(+step.dataset.step);
 };
 tree.onclick=e=>{
   const step=e.target.closest('[data-step]');
   if(step)choose(+step.dataset.step);
 };
 $('trip-all').onclick=()=>choose(-1);$('trip-prev').onclick=()=>choose(Math.max(-1,selected-1));
 $('trip-next').onclick=()=>{if(selected<steps.length-1)choose(selected+1)};
 $('trip-fit').onclick=()=>setView(full.slice());$('trip-sub').onclick=()=>zoom(1.35);$('trip-plus').onclick=()=>zoom(.72);
 if($('trip-mode'))$('trip-mode').onclick=()=>{
    mode=mode==='image'?'draft':'image';
    const draft=svg.querySelector('.trip-draft');
    if(mode==='draft'&&!draft.hasChildNodes())draft.innerHTML=tripDraft(scene);
    svg.querySelector('.trip-image').style.display=mode==='image'?'':'none';
    draft.style.display=mode==='image'?'none':'';
    motion.enter(svg);
    $('trip-kind').textContent=mode==='draft'?'坐标简图':D.redrawn?'PCB 重绘图':'PCB 工程图';
    $('trip-mode').textContent=mode==='draft'?'切回板图':'切到简图'
 };
 function focusMode(enabled){
    root.classList.toggle('trip-full',enabled);document.body.classList.toggle('trip-fullscreen',enabled);
    $('trip-zoom').textContent=enabled?'退出专注':'专注看图'
 }
 $('trip-zoom').onclick=()=>focusMode(!root.classList.contains('trip-full'));
 const onKey=e=>{if(e.key==='Escape'&&!V.open&&!upload.open)focusMode(false)};
 document.addEventListener('keydown',onKey);
 svg.onwheel=e=>{
    e.preventDefault();takeOver();
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    zoom(e.deltaY<0?.8:1.25,p);
 };
 svg.onpointerdown=e=>{
    takeOver();
    drag=[e.clientX,e.clientY,view[0],view[1],svg.getScreenCTM().a];moved=false;
 };
 svg.onpointermove=e=>{
  if(!drag||!e.buttons)return;
  const [x,y,u,v,scale]=drag;
  if(!moved&&Math.hypot(e.clientX-x,e.clientY-y)<4)return;
  moved=true;svg.setPointerCapture(e.pointerId);
  setView([u+(x-e.clientX)/scale,v+(y-e.clientY)/scale,view[2],view[3]],false)
 };
 svg.onpointerup=svg.onpointercancel=()=>drag=null;
 const watch=new ResizeObserver(placeLabels);watch.observe(map);
 choose(-1,false);
 return ()=>{
   targets.cleanup();
   motion.stop(svg);cancelAnimationFrame(labelFrame);watch.disconnect();
   document.removeEventListener('keydown',onKey);document.body.classList.remove('trip-fullscreen');tripModel=null;
 }
}
