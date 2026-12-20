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
let launchView;
function switchTripModule(){
 if(guideHome||!tripModel?.changeModule||!mods[cursor])return false;
 tripModel.changeModule();
 return true;
}
function overview(){
 if(!mods.length)return '<div class="note">缺少足够的器件信息，请查看图纸与依据。</div>';
 if(guideHome){
   return '<section class="gd-home">'+systems(true)+'</section>';
 }
 const m=mods[cursor],steps=walkSteps(cursor);hi=new Set(m.parts);
 const scene=atlasScene(),page=scene.page,align=val(D.align||{},page);
 const availableImage=own(I,page)&&align&&align.length===3&&align[2]>0;
 const plate=schematic?'原理图':D.redrawn?'PCB 重绘图':'PCB 工程图';
 const full=scene.vb.slice();
 const picture=availableImage?'<use class="trip-image" href="#img'+I[page][0]+'" transform="scale('+(1/align[2])+') translate('+(-align[0])+' '+(-align[1])+')"/>':'';
 const contents=availableImage?'':tripDraft(scene);
 if(availableImage&&schematic)full.splice(0,4,-align[0]/align[2],-align[1]/align[2],I[page][1]/align[2],I[page][2]/align[2]);
 tripModel={scene,m,steps,full,availableImage};
 return '<section class="trip-center gd-board" id="trip-center">'+
   '<div class="gd-tools"><button id="trip-home">分工图</button><button id="trip-groups" aria-expanded="false"></button>'+
   '<div class="push"></div><button id="trip-scope">整条路径</button><button id="trip-wires">逐线看</button>'+
   (availableImage&&!schematic?'<button id="trip-mode">切到简图</button>':'')+
   '<button id="trip-sub" aria-label="缩小">−</button><button id="trip-plus" aria-label="放大">＋</button><button id="trip-zoom">专注看图</button></div>'+
   '<div class="trip-map"><svg class="trip-vector" aria-label="'+plate+'和当前模块高亮路径" viewBox="'+full.join(' ')+'">'+picture+
   '<g class="trip-draft" '+(availableImage?'style="display:none"':'')+'>'+contents+'</g><g class="trip-overlay"></g></svg><div class="trip-tags"></div></div>'+
   '<aside class="gd-menu" hidden>'+tripMind(steps)+'</aside></section>';
}
function mountTrip(){
 if(guideHome){
   return mountAtlas(content,(index,svg)=>{
     const mat=svg?.getScreenCTM();
     if(mat)launchView={x:mat.e,y:mat.f,k:mat.a};
     cursor=index;guideProgress[cursor]=0;guideHome=false;closeInspector();render();remember();
   });
 }
 const {scene,full,availableImage}=tripModel;
 let {m,steps}=tripModel;
 const root=$('trip-center'),map=root.querySelector('.trip-map'),svg=map.querySelector('svg'),labels=map.querySelector('.trip-tags'),overlay=map.querySelector('.trip-overlay');
 const targets=queryTargets(svg,queryScene(scene.page));
 const pi=schematic?2:3, scalar=schematic?10:1, span=Math.max(...full.slice(2));
 const segments=name=>schematic?val(val(S,name,{}),scene.page,[]):val(T,name,[]);
 let selected=-1,view=full.slice(),drag=null,moved=false,shown=[],mode=availableImage?'image':'draft';
 let tree=content.querySelector('.mind-tree');
 let buttons=tree.querySelectorAll('[data-step]'),labelFrame=0;
 function placeLabels(){
   guide.place();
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
   auto=false;
   const rx=point?.x??view[0]+view[2]/2,ry=point?.y??view[1]+view[3]/2;
   const f=clip(scale*view[2],full[2]/80,full[2]*1.6)/view[2];
   setView([rx+(view[0]-rx)*f,ry+(view[1]-ry)*f,view[2]*f,view[3]*f],!point)
 }
 const menu=root.querySelector('.gd-menu');
 let stops=guideStops(cursor),stage=guideProgress[cursor]??0,wire=false,anchor,frameBox;
 let auto=true;
 const guide=guideOverlay(map,{prev:()=>advance(-1),next:()=>advance(1),all:()=>{auto=false;setView(full.slice())},focus:refocus});
 function refocus(smooth=true){
   auto=true;
   if(frameBox)setView(guide.fit(svg,frameBox),smooth)
 }
 function advance(delta){
   if(wire){
     const j=selected+delta;
     if(j>=-1&&j<steps.length)choose(j,'wire');
     return;
   }
   const j=stage+delta;
   if(stops[j])return choose(j);
   const next=cursor+delta;
   if(!mods[next])return;
   cursor=next;guideProgress[cursor]=delta>0?0:guideStops(cursor).length-1;
   tripModel.changeModule();remember()
 }
 function currentAnchor(){
   const mat=svg.getScreenCTM();
   if(!mat||!anchor)return [];
   const pt=new DOMPoint(...anchor).matrixTransform(mat);return [pt.x,pt.y]
 }
 function choose(i,kind='stage',smooth=true){
   menu.hidden=true;$('trip-groups').setAttribute('aria-expanded','false');
   targets.paint(null);targets.hide();
   const all=i<0;wire=kind==='wire';
   if(wire&&i>=0)stage=Math.max(0,stops.findIndex(s=>s.steps.includes(i)));
   if(!wire)stage=i;
   guideProgress[cursor]=Math.max(0,stage);
   selected=wire?i:-1;
   const stop=stops[stage],step=wire?steps[i]:null;
   const show=all?steps:step?[step]:stop.steps.map(j=>steps[j]);
   const names=all?m.parts:step?[...new Set([...step.refs,...step.ends.map(a=>a[0])])]:stop.refs;
   const spots=[],markRefs=names.length?names:m.parts;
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
   const gap=missing.length?'只有焊盘记录，未读到 '+missing.join('、')+' 的走线或铺铜。':'';
   const primary=markRefs.find(r=>scene.centers.has(r));
   anchor=primary?scene.centers.get(primary):spots[0];
   const warn=lesson.warnings?.[0];
   const desc=all?m.purpose:step?step.what:stop.summary;
   let detail=all?moduleCard(m):step?'<h4>接线原理</h4><p>'+esc(step.why)+'</p><div class="chips">'+net(step.name)+join(step.ends,([r,p])=>ref(r,p))+'</div><h4>看图验证</h4><p>'+esc(step.check)+'</p>':guideDetails(cursor,stop);
   if(step&&D.sheets.length)detail+='<button class="gd-context" data-open-sheet="'+cursor+'" data-cross-net="'+esc(step.name)+'">在原理图中查看这条线 ↗</button>';
   if(warn)detail+='<div class="alert">'+rich(warn)+'</div>';
   const groupName=m.title;
   const total=wire?steps.length:stops.length;
   const pageColor=step?.color||mapColors[cursor%mapColors.length];
   guide.show({
     index:i,total,title:all?groupName:step?(step.captions.join(' → ')||step.name):stop.title,
     summary:[!meta.curated?'按图推断':'',desc,!spots.length?'这部分缺少板上位置。':'',gap].filter(Boolean).join(' '),
     detail,anchor:currentAnchor,color:pageColor,
     prev:i>0||!wire&&cursor>0&&i>=0,next:i<total-1||!wire&&cursor<mods.length-1,
     prevText:!wire&&i===0?'← 上一组':'',nextText:!wire&&i===total-1&&cursor<mods.length-1?'下一组 →':''
   });
   frameBox=all||!spots.length?full.slice():bounds(spots,Math.max(.9*scalar,span*.031),Math.max(4*scalar,span*.114));
   const clipPad=span*.007;
   let extra='';
   for(const r of m.parts){
     if(markRefs.includes(r))continue;
     const bb=scene.footprints.get(r)?.bb;if(!bb)continue;
     const [x,y,w,h]=bb;
     extra+='<rect x="'+(x-clipPad)+'" y="'+(y-clipPad)+'" width="'+(w+2*clipPad)+'" height="'+(h+2*clipPad)+'" rx="'+clipPad+'" fill="'+pageColor+'" opacity=".16"/>';
   }
   if(extra)overlay.insertAdjacentHTML('afterbegin',extra);
   for(const [j,el] of buttons.entries()){
     el.classList.toggle('is-step',wire&&j===i);el.setAttribute('aria-pressed',String(wire&&j===i))
   }
   $('trip-groups').textContent=number(cursor)+'  '+groupName+'  ▾';
   $('trip-wires').textContent=wire?'按功能看':'逐线看';
   $('trip-wires').disabled=!steps.length;
   $('trip-scope').textContent=all?'开始讲解':'整条路径';
   root.dataset.mode=wire?'wire':'stage';
   root.dataset.stage=stage;
   refocus(smooth);
 }
 tripModel.changeModule=()=>{
   m=tripModel.m=mods[cursor];steps=tripModel.steps=walkSteps(cursor);hi=new Set(m.parts);
   stops=guideStops(cursor);
   tree.outerHTML=tripMind(steps);
   tree=menu.querySelector('.mind-tree');
   buttons=tree.querySelectorAll('[data-step]');
   choose(guideProgress[cursor]??0);
 };
 root.addEventListener('click',e=>{
   const wireEl=e.target.closest('[data-wire-index],[data-step]');
   if(wireEl){choose(+(wireEl.dataset.wireIndex??wireEl.dataset.step),'wire');return}
   if(e.target.closest('.guide-ui'))return;
   if(map.contains(e.target)){
     e.stopPropagation();
     if(!menu.hidden){toggleMenu();return}
     if(moved){moved=false;return}
     const tag=e.target.closest('.trip-tags [data-part]');
     if(tag)targets.inspect({r:tag.dataset.part});
     else targets.pick(e);
   }
 });
 $('trip-home').onclick=()=>{closeInspector();guideHome=true;render();remember()};
 function toggleMenu(){
    menu.hidden=!menu.hidden;
    $('trip-groups').setAttribute('aria-expanded',String(!menu.hidden));
    if(!menu.hidden)tree.querySelector('.here')?.scrollIntoView({block:'nearest'})
 }
 $('trip-groups').onclick=toggleMenu;
 $('trip-wires').onclick=()=>wire?choose(Math.max(0,stage)):choose(stops[stage]?.steps[0]??0,'wire');
 $('trip-scope').onclick=()=>choose(stage<0||wire&&selected<0?0:-1,wire?'wire':'stage');
 $('trip-sub').onclick=()=>zoom(1.35);$('trip-plus').onclick=()=>zoom(.72);
 if($('trip-mode'))$('trip-mode').onclick=()=>{
    mode=mode==='image'?'draft':'image';
    const draft=svg.querySelector('.trip-draft');
    if(mode==='draft'&&!draft.hasChildNodes())draft.innerHTML=tripDraft(scene);
    svg.querySelector('.trip-image').style.display=mode==='image'?'':'none';
    draft.style.display=mode==='image'?'none':'';
    motion.enter(svg);

    $('trip-mode').textContent=mode==='draft'?'切回板图':'切到简图'
 };
 function focusMode(enabled){
    root.classList.toggle('trip-full',enabled);document.body.classList.toggle('trip-fullscreen',enabled);
    $('trip-zoom').textContent=enabled?'退出专注':'专注看图'
 }
 $('trip-zoom').onclick=()=>focusMode(!root.classList.contains('trip-full'));
 const onKey=e=>{if(e.key==='Escape'&&!V.open&&!upload.open&&!resource){if(!menu.hidden)toggleMenu();else focusMode(false)}};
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
  auto=false;moved=true;svg.setPointerCapture(e.pointerId);
  setView([u+(x-e.clientX)/scale,v+(y-e.clientY)/scale,view[2],view[3]],false)
 };
 svg.onpointerup=svg.onpointercancel=()=>drag=null;
 let sizeKey=map.clientWidth+' '+map.clientHeight;
 const watch=new ResizeObserver(()=>{
   const next=map.clientWidth+' '+map.clientHeight;
   if(sizeKey===next)return;
   sizeKey=next;
   if(auto)refocus(false);else queueLabels()
 });watch.observe(map);
 if(launchView?.k){
   const box=map.getBoundingClientRect(),{x,y,k}=launchView;
   view=[(box.left-x)/k,(box.top-y)/k,box.width/k,box.height/k];
   svg.setAttribute('viewBox',view.join(' '));
 }
 choose(guideProgress[cursor]??0,'stage',true);launchView=null;
 return ()=>{
   guide.destroy();targets.cleanup();
   motion.stop(svg);cancelAnimationFrame(labelFrame);watch.disconnect();
   document.removeEventListener('keydown',onKey);document.body.classList.remove('trip-fullscreen');tripModel=null;
 }
}
