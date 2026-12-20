// All geometry is in the project's own millimetres or schematic units. Pins
// point to real part origins; their screen labels may shift to avoid collisions.
const mapColors=['#ffbe63','#6ce4d3','#93b9ff','#ef9cbe','#b5e881','#bba9ff','#ff9566','#60dbf9','#ffe689'];
let atlasCleanup,boardScene,atlasDrawing;
function atlasScene(){
 if(boardScene)return boardScene;
 const board=!schematic, loc=board?'xy':'sy', pi=board?3:2, unit=board?1:10;
 const page=board?D.pcb:D.sheets.find(s=>rs.some(r=>P[r].page===s))||D.sheets[0];
 const outline=board&&D.outline||{}, edges=outline.path||'';
 const centers=new Map(), all=[], footprints=new Map();
 const valid=pos=>Array.isArray(pos)&&Number.isFinite(pos[0])&&Number.isFinite(pos[1]);
 if(edges&&outline.bounds?.length===4)all.push(outline.bounds.slice(0,2),outline.bounds.slice(2));
 for(const r of rs){
   const p=P[r], at=p[loc];if(!valid(at)||(!board&&p.page!==page))continue;
   centers.set(r,at);all.push(at);
   const pads=Object.values(p.pins).map(p=>p[pi]).filter(valid);
   const pts=[];
   for(const [x,y,w,h] of pads){
     const dx=board&&w?w*.5:unit*.15,dy=board&&h?h*.5:unit*.15;
     pts.push([x-dx,y-dy],[x+dx,y+dy]);
   }
   all.push(...pts);
   const bb=bounds(pts.length?pts:[at],unit*(board?.17:.4),unit*(board?1.15:2.2));
   footprints.set(r,{pads,bb});
 }
 const [x,y,w,h]=bounds(all,.9*unit,8*unit);
 const span=Math.max(w,h),pad=span*.022;
 const vb=[x-pad,y-pad,w+2*pad,h+2*pad];
 const rectAt=(box,cl,margin=0)=>{
   const [x,y,w,h]=box;
   return '<rect x="'+(x-margin)+'" y="'+(y-margin)+'" width="'+(w+margin*2)+'" height="'+(h+margin*2)+'" rx="'+Math.min(w*.19,h*.19,unit*.38)+'" class="'+cl+'"/>';
 };
 let base='',copper='',parts='',labels='';
 const transform=val(D.align||{},page);
 const drawing=!board&&own(I,page)&&transform;
 if(drawing){
   const [dx,dy,s]=transform;
   const [id,width,height]=I[page];
   base='<use href="#img'+id+'" transform="scale('+(1/s)+') translate('+(-dx)+' '+(-dy)+')"/>';
   vb.splice(0,4,-dx/s,-dy/s,width/s,height/s);
 }else if(edges){
   base='<path fill-rule="evenodd" class="atlas-substrate" d="'+esc(edges)+'"/>';
 }
 if(board){
   const tracks=new Map();
   for(const lines of Object.values(T))for(const [layer,x,y,u,v,sw] of lines){
     const k=(+layer===1?'a':'b')+Math.min(.48,Math.max(.055,sw||.1)).toFixed(2);
     if(!tracks.has(k))tracks.set(k,[]);
     tracks.get(k).push('M'+x+' '+y+'L'+u+' '+v);
   }
   for(const [k,segs] of tracks)copper+='<path d="'+segs.join('')+'" class="wire-'+k[0]+'" fill="none" stroke-width="'+k.slice(1)+'"/>';
   for(const [x,y,diam,hole] of outline.vias||[])copper+=dot(x,y,diam/2,'#6da491')+dot(x,y,hole/2,'#0c3034');
 }else if(!drawing){
   for(const n of keys(S))for(const [x,y,u,v] of val(S[n],page,[]))copper+='<path d="M'+x+' '+y+'L'+u+' '+v+'" stroke="#589589" stroke-width="1.5"/>';
 }
 // Back-side parts are drawn first. A separate overlay marks all parts of the selected function.
 const order=[...centers.keys()].sort((a,b)=>(P[b].xy?.[2]===2)-(P[a].xy?.[2]===2));
 for(const r of order){
   const {bb,pads}=footprints.get(r),[x,y,w,h]=bb, cx=x+w/2,cy=y+h/2;
   let body='';
   if(!drawing){
     const kind=partKind(r), chip=kind==='芯片与稳压器'||kind==='光耦'||kind==='开关管',port=kind==='接口与排针';
     body=rectAt(bb,'at-body '+(chip?'at-chip':port?'at-port':!board?'at-symbol':''));
     for(const [u,v,pw,ph,hole] of pads){
       const color=hole?'#f3c681':port?'#e3c48c':'#bdd4c8';
       if(board&&pw&&ph){
         body+=hole?dot(u,v,Math.min(pw,ph)*.5,color)+dot(u,v,Math.min(pw,ph)*.28,'#0b2127'):rect(u,v,pw,ph,color);
       }else body+=dot(u,v,.19*unit,'#87afa3');
     }
     let size=Math.min(w/(.59*r.length+.3),h*.59,span*.032);
     if(size>span/78||(!edges&&size>span/160)){
       size=Math.max(size,span/69);
       labels+=rect(cx,cy,(r.length*.6+.5)*size,size*1.26,'#0a282c')+textAt(cx,cy,size,r,'#e5f6ec')
     }
   }
   parts+='<g data-atlas-r="'+esc(r)+'"><title>'+esc(r+' · '+label(r))+'</title>'+body+rectAt(bb,'at-hit')+'</g>';
 }
 const graphic='<svg class="board-vector" viewBox="'+vb.join(' ')+'" aria-label="'+(board?'PCB 元件坐标图':'原理图器件位置')+'"><defs><linearGradient id="pcbTint" x1="0" x2="1" y1="0" y2="1"><stop stop-color="#215855"/><stop offset="1" stop-color="#103735"/></linearGradient></defs>'+base+
 '<g class="at-wires">'+copper+'</g>'+parts+'<g pointer-events="none">'+labels+'</g><g class="atlas-marks" pointer-events="none"></g></svg>';
 boardScene={graphic,centers,footprints,vb,board,edges,page};
 return boardScene;
}
function atlasItems(scene){
 const [xmin,ymin,w,h]=scene.vb;
 const items=mods.map((m,i)=>{
   const {title,purpose:note}=m;
   // Imported projects prefer an IC, connector, or the start of a trace to a nearby bypass capacitor.
   const traced=(m.trace||[]).filter(x=>x.startsWith('p:')).map(x=>x.slice(2));
   const core=m.parts.filter(r=>/芯片|光耦|开关管|按键|接口/.test(partKind(r)));
   const options=[...new Set([...traced,...core,...m.parts])].filter(r=>m.parts.includes(r)&&scene.centers.has(r));
   return {i,title,note,m,options,ink:mapColors[i%mapColors.length],r:null}
 });
 const taken=new Set(),chosen=[];
 for(const item of [...items].sort((a,b)=>a.options.length-b.options.length||a.i-b.i)){
   let high=-Infinity;
   const group=item.options.filter(r=>!taken.has(r));
   for(const [j,r] of (group.length?group:item.options).slice(0,50).entries()){
     const [x,y]=scene.centers.get(r);
     const distance=Math.min(.17,...chosen.map(p=>Math.hypot(x-p[0],y-p[1])/Math.max(w,h)));
     const score=Math.min(distance,.135)*80 - j*1.6;
     if(score>high){high=score;item.r=r;item.xy=[x,y]}
   }
   if(item.r){
     taken.add(item.r);chosen.push(item.xy);
     item.fx=(item.xy[0]-xmin)/w; item.fy=(item.xy[1]-ymin)/h
   }else{item.fx=.5;item.fy=1.1}
 }
 const sorted=[...items].sort((a,b)=>a.fx-b.fx);
 let split=Math.ceil(sorted.length/2);
 if(split>1&&sorted.length%2&&sorted[split-1].fx>.5)split--;
 sorted.forEach((z,j)=>z.side=j<split?'left':'right');
 return items;
}
function systems(landing=false){
 const scene=atlasScene(), items=atlasItems(scene);
 atlasModel={items,scene};
 const count=items.filter(t=>!!t.r).length;
 const note=!scene.board?'仅有原理图，标注按原理图位置显示。':!scene.edges?'未读到完整板框，按工程坐标标注器件。':'从正面看板，两面器件叠加显示。';
 const desc=scene.board?'PCB 分工图':'原理图分工图';
 const left=items.filter(x=>x.side==='left').length,right=items.length-left;
 const rail=side=>'<div class="atlas-rail at-'+side+'">'+join(items.filter(z=>z.side===side).sort((a,b)=>a.fy-b.fy),z=>
 '<button type="button" class="atlas-card" data-idx="'+z.i+'" style="--ink:'+z.ink+'" aria-expanded="false"><span class="at-name"><i>'+number(z.i)+'</i><b>'+esc(z.title)+'</b><span class="at-open">↗</span></span><span class="at-note">'+esc(z.note)+'</span><span class="at-ref">'+esc(z.r||'无位置数据')+(z.m.confidence==='待确认'?' · 待核对':'')+'</span></button>')+'</div>';
 const courses=automaticPaths();
 const more='<details class="at-study"><summary>按问题串起多个模块</summary>'+join(courses,([t,why,nums])=>'<section><h3>'+esc(t)+'</h3><p>'+esc(why)+'</p>'+join(nums.filter(j=>mods[j-1]),j=>gbtn(mods[j-1].title,j-1))+'</section>')+'</details>';
 return '<div class="atlas" data-mode="'+(scene.board?'pcb':'scheme')+'">'+
 (landing?'':'<div class="at-head"><h2>'+desc+'</h2><small>'+count+' / '+items.length+' 组已定位</small><span class="push"></span><button id="at-view">放大查图 ↗</button><button id="at-focus">专注看图</button></div>'+
 '<p class="at-help"><span class="at-desktop">悬停看范围，点击展开原理与追线。</span><span class="at-touch">点编号或说明读原理。</span>引线指向代表器件。'+note+'</p>')+
 '<div class="atlas-field" style="--rows:'+Math.max(left,right,1)+'">'+rail('left')+
 '<div class="atlas-board">'+(scene.centers.size?(!landing&&atlasDrawing?'':scene.graphic):'<span>本页没有可定位的器件</span>')+'</div>'+rail('right')+
 '<svg class="atlas-leads" aria-hidden="true"></svg><div class="atlas-points"></div>'+
 '<aside class="atlas-detail" aria-label="模块工作原理" hidden></aside></div>'+
 (landing?'':'<div class="at-goal"><strong>整板目标</strong><span>'+esc(study.goal)+'</span></div>'+more)+'</div>';
}

let atlasModel;
function mountAtlas(container=content,start){
 const {items,scene}=atlasModel;
 const root=container.querySelector('.atlas'),field=root.querySelector('.atlas-field');
 // Retain the geometry subtree only. Event listeners belong to the new field.
 if(!start&&atlasDrawing)field.querySelector('.atlas-board').append(atlasDrawing);
 const svg=field.querySelector('.board-vector'),links=field.querySelector('.atlas-leads'),points=field.querySelector('.atlas-points');
 const detail=field.querySelector('.atlas-detail');
 let pinned=-1,hot=-1,activeIndex=-1,frame=0;
 const cards=items.map(z=>field.querySelector('.atlas-card[data-idx="'+z.i+'"]'));
 const locate=r=>items.find(z=>z.r===r)||items.find(z=>z.m.parts.includes(r));
 points.innerHTML=join(items,z=>z.r?'<button class="atlas-pin" aria-label="'+esc(number(z.i)+' '+z.title+' '+z.r)+'" data-idx="'+z.i+'" style="--ink:'+z.ink+'" title="'+esc(z.r+' · '+z.title)+'">'+number(z.i)+'</button>':'');
 const pins=items.map(z=>points.querySelector('[data-idx="'+z.i+'"]'));
 function highlight(index,redraw=false){
   if(activeIndex===index&&!redraw)return;
   activeIndex=index;
   root.classList.toggle('at-highlight',index>=0);
   for(const el of field.querySelectorAll('[data-idx]'))el.classList.toggle('is-active',+el.dataset.idx===index);
   if(!svg)return;
   const markers=svg.querySelector('.atlas-marks');
   if(index<0){markers.replaceChildren();return}
   const z=items[index],span=Math.max(...scene.vb.slice(2));
   markers.style.setProperty('--ink',z.ink);
   markers.innerHTML=join(z.m.parts,r=>{
    if(!scene.footprints.has(r))return '';
    const [x,y,w,h]=scene.footprints.get(r).bb, margin=span*.003;
    return '<rect x="'+(x-margin)+'" y="'+(y-margin)+'" width="'+(w+margin*2)+'" height="'+(h+margin*2)+'" rx="'+margin+'" vector-effect="non-scaling-stroke"/>';
   });
 }
 // Anchor in SVG space, project into the field after layout. If two roles share
 // a component, separate the badges and keep a short line to the true origin.
 function layout(){
   if(!field.isConnected||!svg)return;
   const box=field.getBoundingClientRect(),mat=svg.getScreenCTM();
   if(!mat||!box.width)return;
   const phone=getComputedStyle(field).getPropertyValue('--narrow').trim()==='1';
   const host=svg.getBoundingClientRect(),placed=[],segments=[];
   const size=(pins.find(Boolean)?.offsetWidth||24),rad=size/2;
   const minX=host.left-box.left-rad*.25,maxX=host.right-box.left+rad*.25;
   const minY=host.top-box.top-rad*.25,maxY=host.bottom-box.top+rad*.25;
   for(const z of items){
    if(!z.xy)continue;
    const t=new DOMPoint(...z.xy).matrixTransform(mat);
    const ux=t.x-box.left,uy=t.y-box.top;
    let x=ux,y=uy,cost=Infinity;
    for(let k=0;k<=100;k++){
      const r=k?size*(1+Math.floor((k-1)/16))*.78:0,a=k*2*Math.PI/16;
      const tx=clip(ux+r*Math.cos(a),minX,maxX),ty=clip(uy+r*Math.sin(a),minY,maxY);
      const score=Math.hypot(tx-ux,ty-uy)+placed.reduce((s,p)=>s+Math.max(0,size+4-Math.hypot(tx-p.x,ty-p.y))*32,0);
      if(score<cost){x=tx;y=ty;cost=score}
      if(!cost)break
    }
    placed.push({x,y});z.x=x;z.y=y;
    const pin=pins[z.i];pin.style.left=x+'px';pin.style.top=y+'px';
    if(Math.hypot(ux-x,uy-y)>rad-1)segments.push('<path class="atlas-tail" d="M'+x+' '+y+'L'+ux+' '+uy+'" stroke="'+z.ink+'"/>'+dot(ux,uy,3,z.ink));
   }
   // Minimise leader crossings without moving the actual component endpoints.
   for(const side of ['left','right']){
    const dir=side==='left'?1:-1;
    const sideItems=items.filter(z=>z.side===side&&z.xy).sort((a,b)=>a.y-b.y);
    const cardPos=z=>{const b=cards[z.i].getBoundingClientRect();return [((dir>0?b.right:b.left)-box.left),b.top-box.top+b.height/2]};
    const cardHeight=cards[sideItems[0]?.i]?.offsetHeight||90;
    if(!phone){
     const c=sideItems.map(cardPos).sort((a,b)=>a[1]-b[1]);
     for(let pass=0;pass<3;pass++)for(let j=0;j<sideItems.length-1;j++){
       const a=sideItems[j],b=sideItems[j+1], [sx,sy]=c[j], ey=c[j+1][1];
       const near=Math.min(Math.abs(a.x-sx),Math.abs(b.x-sx));
       const score=(u,v)=>{
         const yy=sy+(u.y-sy)*near/Math.max(1,Math.abs(u.x-sx));
         const zz=ey+(v.y-ey)*near/Math.max(1,Math.abs(v.x-sx));
         return Math.max(0,yy-zz+size*.78)*6+Math.abs(sy-u.y)+Math.abs(ey-v.y)
       };
       if(score(b,a)<score(a,b)-.2)sideItems.splice(j,2,b,a)
     }
    }
    for(const [i,z] of sideItems.entries())cards[z.i].style.order=phone?z.i:i;
    for(const z of sideItems){
     const [sx,sy]=cardPos(z),x=z.x,y=z.y;
     const bend=dir*Math.min(18,Math.abs(x-sx)*.16);
     const d='M'+sx+' '+sy+'h'+bend+'L'+x+' '+y;
     if(!phone)segments.push('<g style="--ink:'+z.ink+'"><path class="at-outline" d="'+d+'"/><path class="atlas-line" data-idx="'+z.i+'" d="'+d+'"/>'+dot(sx,sy,3.2,z.ink)+'</g>');
    }
   }
   links.setAttribute('viewBox','0 0 '+box.width+' '+box.height);
   links.innerHTML=segments.join('');
   highlight(pinned>=0?pinned:hot,true)
 }
 function resize(){cancelAnimationFrame(frame);frame=requestAnimationFrame(layout)}
 function showDetail(i,scroll=true){
   pinned=i;hot=-1;
   cards.forEach((el,k)=>el.setAttribute('aria-expanded',String(k===i)));
   if(i<0){
     detail.hidden=true;detail.replaceChildren();root.removeAttribute('data-selected');highlight(-1);return;
   }
   const z=items[i],m=z.m;
   hi=new Set(m.parts);
   detail.hidden=false;root.dataset.selected=z.side;detail.style.setProperty('--ink',z.ink);
   const role=z.r?ref(z.r)+' <small>'+esc(label(z.r))+'</small>':'<small>未找到可定位的器件</small>';
   detail.innerHTML='<div class="at-detail-head"><span class="at-name"><i>'+number(i)+'</i><b>'+esc(z.title)+'</b></span><span class="push"></span><button data-at-dismiss aria-label="关闭模块讲解">×</button></div>'+
    '<div class="at-article"><div>'+role+'</div><p>'+esc(m.purpose)+'</p><div class="at-io"><p><b>输入</b> '+esc(m.input)+'</p><p><b>输出</b> '+esc(m.output)+'</p></div>'+
    '<h4>工作原理 <small>'+esc(m.confidence)+'</small></h4><p>'+esc(m.how)+'</p>'+
    '<h4>沿这条路径查图</h4><small>点零件或线名定位，箭头表示查看顺序。</small>'+traceHtml(m)+
    '<p class="hint">'+esc(m.check)+'</p>'+glossary(m)+'</div>'+
    '<div class="at-actions"><button data-at-locate>查图</button><button data-mod="'+i+'" class="primary">完整讲解 ↗</button></div>';
   detail.querySelector('.at-article').scrollTop=0;highlight(i,true);
   if(scroll){
    const narrow=getComputedStyle(field).getPropertyValue('--narrow').trim()==='1';
    if(narrow)detail.scrollIntoView({block:'nearest'});
    else if(detail.getBoundingClientRect().bottom>innerHeight-8||detail.getBoundingClientRect().top<70)field.scrollIntoView({block:'nearest'})
   }
 }
 function which(el){
    const hit=el.closest('.atlas-card,.atlas-pin,[data-atlas-r]');
    if(!hit)return -1;
    return hit.dataset.idx!==undefined?+hit.dataset.idx:locate(hit.dataset.atlasR)?.i??-1
 }
 field.onpointerover=e=>{
   if(pinned!==-1||e.pointerType==='touch')return;
   hot=which(e.target);highlight(hot)
 };
 field.onpointerleave=()=>{hot=-1;if(pinned<0)highlight(-1)};
 field.onfocusin=e=>{if(pinned<0)highlight(which(e.target))};
 field.onfocusout=()=>{if(pinned<0)highlight(-1)};
 field.onclick=e=>{
    if(e.target.closest('[data-at-dismiss]')){showDetail(-1);return}
    if(e.target.closest('[data-at-locate]')){go({module:true});return}
    if(detail.contains(e.target))return;
    if(start){
      const part=e.target.closest('[data-atlas-r]')?.dataset.atlasR;
      if(part){openInspector({r:part});return}
      const group=which(e.target);
      if(group>=0)start(group,svg);
      return
    }
    const i=which(e.target);
    if(i===-1&&pinned===-1)return;
    showDetail(i===pinned?-1:i)
 };
 if(!start)$('at-view').onclick=()=>go(pinned<0?{}:{module:true});
 function focusMode(set){
   root.classList.toggle('at-full',set);document.body.classList.toggle('atlas-full',set);
   $('at-focus').textContent=set?'退出专注':'专注看图';resize();
 }
 if(!start)$('at-focus').onclick=()=>focusMode(!root.classList.contains('at-full'));
 function escape(e){
  if(e.key!=='Escape'||V.open||upload.open)return;
  if(pinned>=0)showDetail(-1);
  else if(root.classList.contains('at-full'))focusMode(false)
 }
 document.addEventListener('keydown',escape);
 const atlasObserver=new ResizeObserver(resize);
 atlasObserver.observe(field);
 if(svg)atlasObserver.observe(svg);
 layout();
 const cleanup=()=>{
   if(!start&&svg){svg.querySelector('.atlas-marks').replaceChildren();svg.remove();atlasDrawing=svg}
   document.removeEventListener('keydown',escape);atlasObserver?.disconnect();cancelAnimationFrame(frame);
   if(!start){document.body.classList.remove('atlas-full');atlasCleanup=null;atlasModel=null}
 };
 if(!start)atlasCleanup=cleanup;
 return cleanup;
}
