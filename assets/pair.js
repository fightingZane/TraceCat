// Both canvases read the same selection. Only the drawings use local coordinates.
let pairEntry;
function pairFrom(previous){
 pairEntry=null;
 if(previous==='schematic')pairEntry=sheetStudy.selection();
 if(previous==='overview'&&tripModel){
   const i=content.querySelector('.mind-steps .is-step')?.dataset.step;
   if(tripModel.steps?.[i])pairEntry={focused:'n:'+tripModel.steps[i].name,step:+i};
 }
 if(V.open&&active.r&&own(P,active.r)){
   pairEntry={...pairEntry,focused:'p:'+active.r,pin:active.p,page:P[active.r].page};
 }
}
function pairPage(){
 const pane=(id,title,control)=>'<section class="pair-pane '+id+'"><div class="pair-tools"><b>'+title+'</b>'+control+
  '<span class="push"></span><button data-pair-tool="minus" aria-label="缩小'+title+'">−</button><button data-pair-tool="plus" aria-label="放大'+title+'">＋</button>'+
  '<button data-pair-tool="fit">全图</button><button data-pair-tool="locate">定位</button></div>'+
  '<div class="pair-drawing"><svg id="'+id+'" tabindex="0" aria-label="'+title+'，点选器件、引脚或连线"></svg>'+
  '<div class="pair-tags"></div><div class="pair-empty" hidden></div></div>'+
  '<div class="pair-foot"><span></span><small></small></div></section>';
 return '<section id="pairStudy"><div class="pair-head">'+
 '<button id="pairDirectory" aria-expanded="false" aria-controls="pairMind">'+iconPath('M4 6h16M4 12h16M4 18h16')+'<span>功能目录</span></button>'+
 '<b id="pairModuleName"></b><div class="pair-level" role="group" aria-label="讲解方式">'+
 '<button id="pairSections">按功能</button><button id="pairWires">逐线看</button></div>'+
 '<div class="push"></div><button id="pairReset" hidden>回到讲解</button>'+
 '<label title="关闭后，点图只更新高亮，保留两侧的缩放、位置和图纸页"><input type="checkbox" id="pairFollow" checked>自动跟随</label>'+
 '<button id="pairExpand">专注看图</button></div>'+
 '<div class="pair-grid pair-canvas"><div id="pairMind" hidden></div>'+
 pane('pairSch','原理图','<select id="pairPage" aria-label="原理图图纸页">'+join(D.sheets,(p,i)=>'<option value="'+esc(p)+'">'+number(i)+' · '+esc(p)+'</option>')+'</select>')+
 pane('pairPcb','PCB','<button id="pairStyle" title="在工程图与坐标走线图之间切换" hidden>走线图</button><small class="pair-key">正面视角 · 虚框为背面</small>')+
 '</div></section>';
}
function mountPair(){
 const root=$('pairStudy'),follow=$('pairFollow'),picker=$('pairPage'),intro=pairEntry;
 pairEntry=null;
 const abort=new AbortController();
 const listen=(el,type,fn,opts={})=>el.addEventListener(type,fn,{signal:abort.signal,...opts});
 const valid=pt=>pt&&Number.isFinite(pt[0])&&Number.isFinite(pt[1]);
 const att=(r,p)=>' data-pair-ref="'+esc(r)+'"'+(p!=null?' data-pair-pin="'+esc(p)+'"':'');
 const lineAttr=n=>' data-pair-net="'+esc(n)+'"';
 const chip=(attr,s)=>'<button'+attr+'>'+esc(s)+'</button>';
 const points=([x,y,w,h])=>[[x,y],[x+w,y+h]];
 const rectBox=([x,y,w,h],style)=>rect(x+w/2,y+h/2,w,h,'transparent',style);
 const unique=a=>[...new Set(a.filter(Boolean))];
 const hasSheet=r=>P[r]&&D.sheets.includes(P[r].page)&&(valid(P[r].sy)||Object.values(P[r].pins).some(v=>valid(v[2])));
 const sheetLines=(n,p)=>val(val(S,n,{}),p,[]);
 const pours=D.outline?.pours||{},vias=D.outline?.netVias||{};
 const ended=n=>val(E,n,[]);
 const sheetPages=n=>D.sheets.filter(p=>sheetLines(n,p).length||ended(n).some(([r,k])=>P[r]?.page===p&&valid(P[r].pins[k]?.[2])));
 const scene=schematic?null:atlasScene();
 const sch={svg:$('pairSch'),board:false,pi:2},pcb={svg:$('pairPcb'),board:true,pi:3};
 const panes=[sch,pcb];
 const grid=root.querySelector('.pair-grid'),mind=$('pairMind'),directory=$('pairDirectory');
 let selected={},steps=[],stops=[],page='',focusPages=[],draft=false;
 let wireMode=false,position=-1,returnPoint=null;
 const currentStep=()=>steps[selected.step];
 const currentStop=()=>stops[selected.section];
 const guide=guideOverlay(grid,{
   pair:true,label:'段',prev:()=>advance(-1),next:()=>advance(1),
   focus:()=>panes.forEach(v=>locate(v)),all:()=>select({})
 });
 function advance(direction){
   const i=position+direction;
   if(!wireMode&&position>=0&&(i<0||i>=stops.length)&&mods[cursor+direction]){
     cursor+=direction;
     tree();
     teach(direction>0?0:stops.length-1);
   }else if(i<0)select({});
   else if(wireMode)walkTo(i);
   else if(stops[i])teach(i);
 }
 function walkTo(i){
   if(!steps[i])return;
   wireMode=true;
   const section=stops.findIndex(s=>s.steps.includes(i));
   if(section>=0)guideProgress[cursor]=section;
   select({n:steps[i].name,step:i});
 }
 function teach(i){
   wireMode=false;
   if(!stops[i]){select({});return}
   guideProgress[cursor]=i;
   select({section:i});
 }
 function resume(){
   const i=guideProgress[cursor];
   teach(stops[i]?i:0);
 }
 function directoryOpen(yes){
   mind.hidden=!yes;
   directory.setAttribute('aria-expanded',String(yes));
   if(yes){
     const row=mind.querySelector('.is-step')||mind.querySelector('.here');
     row?.scrollIntoView({block:'nearest'});
     motion.enter(mind);
   }
 }
 try{follow.checked=localStorage.getItem('pcb-pair-follow')!=='off'}catch{}
 if(mods[intro?.index])cursor=intro.index;
 document.body.classList.add('pair-reading');
 picker.hidden=!D.sheets.length;
 // The atlas hover targets would overlap the pair's own component targets.
 const boardDraft=()=>tripDraft(scene).replace(/<rect [^>]*class="at-hit"[^>]*\/>/g,'');
 // Keep unselected nets and pins clickable. Decorative overlays never intercept input.
 function prepare(v,name){
   const {board,svg,pi}=v, align=val(D.align||{},name), img=val(I,name);
   motion.stop(svg);
   v.view=null;
   const photo=!!(img&&valid(align)&&align[2]>0);
   const all=[],boxes=new Map(),nets=new Map(),pins=[];
   let base='',image='',wires='',fills='',symbols='',pads='',holes='',backs='',widths='';
   if(photo){
     const [dx,dy,s]=align,[i,w,h]=img;
     image='<use href="#img'+i+'" transform="scale('+(1/s)+') translate('+(-dx)+' '+(-dy)+')"/>';
     all.push([-dx/s,-dy/s],[(w-dx)/s,(h-dy)/s]);
   }
   if(board&&scene&&(!photo||draft))base=boardDraft();
   const netKeys=board?(scene?unique([...keys(T),...keys(pours),...keys(vias)]):[]):keys(S);
   for(const n of netKeys){
     const segs=board?val(T,n,[]):sheetLines(n,name);
     const regions=board?val(pours,n,[]):[], drill=board?val(vias,n,[]):[];
     if(!segs.length&&!regions.length&&!drill.length)continue;
     const pts=[],a=lineAttr(n),byWidth=new Map();
     let d='';
     for(const row of segs){
       const [x,y,u,z]=board?row.slice(1):row;
       if(![x,y,u,z].every(Number.isFinite)||(x===u&&y===z))continue;
       const piece='M'+x+' '+y+'L'+u+' '+z;
       d+=piece;
       if(board&&Number.isFinite(row[5])&&row[5]>0){
         byWidth.set(row[5],(byWidth.get(row[5])||'')+piece);
       }
       pts.push([x,y],[u,z]);
     }
     for(const [w,path] of byWidth)widths+='<path class="pair-width" stroke-width="'+w+'" d="'+path+'"'+a+'/>';
     if(d){
       if(!board&&!photo)base+='<path d="'+d+'" stroke="#3a7567" stroke-width="1.3" fill="none"/>';
       wires+='<path class="pair-line" d="'+d+'"'+a+'/>';
     }
     for(const [,path] of regions)fills+='<path class="pair-fill" d="'+esc(path)+'" fill-rule="evenodd"'+a+'/>';
     for(const [x,y,w] of drill)holes+=dot(x,y,w/2,'transparent',a);
     nets.set(n,{d,pts,regions,drill});
     if(!photo)for(const pt of pts)all.push(pt);
   }
   for(const r of rs){
     const part=P[r];
     if(board?!scene:part.page!==name||!name)continue;
     const es=Object.entries(part.pins).filter(([,a])=>valid(a[pi]));
     const pos=board?part.xy:part.sy;
     if(!valid(pos)&&!es.length)continue;
     const pts=es.map(([,a])=>a[pi]);
     if(valid(pos))pts.push(pos);
     const b=board?(scene.footprints.get(r)?.bb||bounds(pts,.45,1.2)):bounds(pts,4.5,17);
     boxes.set(r,b);
     if(!photo)all.push(...points(b));
     for(const [k,a] of es)pins.push({r,k,n:a[0],pt:a[pi]});
   }
   // Small, nested symbols take priority over the envelope of a larger footprint.
   const order=[...boxes].sort((a,b)=>b[1][2]*b[1][3]-a[1][2]*a[1][3]);
   for(const [r,bb] of order){
     const [x,y,w,h]=bb;
     if(!board&&!photo)base+=rectBox(bb,'class="pair-simple"')+textAt(x+w/2,y+h/2,Math.min(9,w/(r.length*.66+1)),r,'#173d39');
     if(board&&P[r].xy?.[2]===2)backs+=rectBox(bb,'class="pair-back" vector-effect="non-scaling-stroke"');
     symbols+=rectBox(bb,'class="pair-body"'+att(r));
   }
   for(const {r,k,pt:[x,y,w,h]} of pins){
     const a='class="pair-pad"'+att(r,k);
     if(!board&&!photo)base+=dot(x,y,1.65,'#376960');
     if(board&&P[r].xy?.[2]===2&&w&&h)backs+=rect(x,y,w,h,'#d7edff77');
     pads+=board&&w&&h?rect(x,y,w,h,'transparent',a):dot(x,y,board?.42:3.3,'transparent',a);
   }
   const full=board&&scene&&scene.centers.size?scene.vb:bounds(all,photo?0:board?1:20,board?6:30);
   const available=!!(photo||boxes.size||nets.size);
   const empty=svg.parentNode.querySelector('.pair-empty');
   empty.hidden=available;
   empty.textContent=board?'这页没有配对的 PCB，无法在板上定位。':'这块板没有可定位的原理图。可在右侧查焊盘和走线。';
   for(const el of svg.closest('section').querySelectorAll('[data-pair-tool]'))el.disabled=!available;
   if(board){
     $('pairStyle').hidden=!photo||!scene;
     root.querySelector('.pair-key').hidden=!backs||!photo||draft;
   }
   svg.innerHTML='<g class="pair-base"><g class="pair-photo">'+image+backs+'</g><g class="pair-draft">'+base+'</g></g>'+
      '<g class="pair-mark"></g><g class="pair-hit">'+fills+widths+wires+holes+symbols+pads+'</g>';
   svg.classList.toggle('is-image',photo&&(!board||!draft));
   Object.assign(v,{available,full,boxes,nets,pins,photo,mark:svg.querySelector('.pair-mark'),tags:svg.parentNode.querySelector('.pair-tags'),foot:svg.closest('section').querySelector('.pair-foot')});
   v.hover=null;v.foot.classList.remove('hovering');
 }
 function setView(v,b,smooth=true,auto=false){
   v.auto=auto;
   const samePage=!!v.view;
   v.view=b;
   motion.view(v.svg,b,smooth&&samePage,()=>smooth?labelView(v):queueLabels(v));
 }
 function takeOver(v){
   const current=motion.stop(v.svg);
   if(current){v.view=current;queueLabels(v)}
 }
 function queueLabels(v){
   if(!v.labelFrame)v.labelFrame=requestAnimationFrame(()=>labelView(v));
 }
 function labelView(v){
   cancelAnimationFrame(v.labelFrame);v.labelFrame=0;
   if(v.svg.isConnected)guide.place();
   if(!v.labels.length||!v.svg.isConnected||v.svg.classList.contains('is-moving'))return;
   const m=v.svg.getScreenCTM();if(!m)return;
   const box=v.svg.getBoundingClientRect(),used=[];
   // Measure all labels first so positioning one never forces layout for the next.
   const positions=v.labels.map(({el,pt})=>{
     const at=new DOMPoint(...pt.slice(0,2)).matrixTransform(m),x=at.x-box.x,y=at.y-box.y;
     if(x<0||y<0||x>box.width||y>box.height)return null;
     const w=el.offsetWidth,h=el.offsetHeight;
     const left=clip(x-w/2,3,box.width-w-3),top=y>h+17?y-h-15:y+15;
     if(used.some(([a,b,c])=>left<a+c+5&&a<left+w+5&&Math.abs(b-top)<h+4))return null;
     used.push([left,top,w]);
     return {left,top};
   });
   positions.forEach((p,i)=>{
     const {el}=v.labels[i];
     el.style.visibility=p?'':'hidden';
     if(p){el.style.left=p.left+'px';el.style.top=p.top+'px'}
   });
 }
 function zoom(v,f,at){
   const [x,y,w,h]=v.view,ox=at?.x??x+w/2,oy=at?.y??y+h/2;
   const k=clip(w*f,v.full[2]/180,v.full[2]*2)/w;
   setView(v,[ox+(x-ox)*k,oy+(y-oy)*k,w*k,h*k],!at);
 }

 // A module shows its reading path. A pin selects one net, never all unnamed pins.
 function mark(v){
   const {board,boxes,nets,pins}=v,{r,k,n}=selected;
   const module=!r&&!n,body=r&&k==null,m=mods[cursor];
   const step=currentStep();
   const stop=currentStop(),path=stop?stop.steps.map(i=>steps[i]).filter(Boolean):steps;
   const localRefs=stop?.refs||m?.parts||[];
   const refs=new Set(r?[r]:module?localRefs:[]);
   const routeRefs=unique(path.flatMap(s=>s.refs));
   const names=n?[n]:body?linesOf(r):module?unique(path.map(s=>s.name)):[];
   const inks=new Map(names.map((name,i)=>{
     const j=steps.findIndex(s=>s.name===name);
     const tone=body?0:j<0?i:j;
     return [name,board?tripColors[tone%tripColors.length]:['#e56a00','#007bcc','#bf3dac','#35832b','#c23f22','#7852cd'][tone%6]];
   }));
   let area='',lines='',outline='',dots='',chosen='',count=0,wireCount=0;
   const focus=[],linked=[],seen=new Set(),labels=[];
   const light=board?'#7bffe0':'#008870';
   for(const [key,color] of inks){
     const g=nets.get(key);if(!g)continue;
     const a=lineAttr(key);
     const style=' stroke="'+color+'" vector-effect="non-scaling-stroke"';
     if(g.d){
       lines+='<path d="'+g.d+'" class="pair-trace"'+a+style+'/>';
       wireCount++;
       if(n&&!r)for(const pt of g.pts)focus.push(pt);
     }
     if(!body||ended(key).length<=12){
       for(const [,d] of g.regions)area+='<path d="'+esc(d)+'" fill-rule="evenodd" fill="'+color+'" class="pair-copper"'+a+style+'/>';
       for(const [x,y,width,hole] of g.drill){
         dots+=dot(x,y,width/2,color,a+' class="pair-via"')+dot(x,y,hole/2,'#10292b');
         if(n&&!r)focus.push([x,y]);
       }
     }
   }
   for(const id of refs){
     const b=boxes.get(id);if(!b)continue;
     const strong=!!r||!!stop||routeRefs.includes(id);
     count++;focus.push(...points(b));
     outline+=rectBox(b,att(id)+' class="pair-outline'+(strong?' primary':'')+'" stroke="'+light+'" vector-effect="non-scaling-stroke"');
   }
   for(const {r:id,k:num,n:key,pt} of pins){
     const ownPin=id===r&&k===num, onPart=body&&id===r;
     if(!ownPin&&!onPart&&(!inks.has(key)||body))continue;
     if(n&&!r||stop&&refs.has(id))focus.push(pt);
     if(n&&!seen.has(id)){linked.push([id,pt]);seen.add(id)}
     const [x,y,w,h]=pt,color=ownPin?(board?'#fff':'#092e40'):onPart?light:inks.get(key);
     const a=att(id,num)+(key?lineAttr(key):'')+' class="pair-point" vector-effect="non-scaling-stroke"';
     const rad=board?Math.max(.17,Math.min(w||.7,h||.7)*.32):2.2;
     if(ownPin){
       chosen=dot(x,y,rad,color,a)+dot(x,y,rad*1.56,'none','class="pair-ring" vector-effect="non-scaling-stroke"');
       focus.push(pt);
     }else dots+=dot(x,y,rad,color,a);
   }
   if(n&&linked.length<=16)for(const [id] of linked){
     if(id!==r&&boxes.has(id))outline+=rectBox(boxes.get(id),att(id)+' class="pair-peer" stroke="'+light+'" vector-effect="non-scaling-stroke"');
   }
   if(r&&boxes.has(r)){
     const [x,y,w,h]=boxes.get(r),pt=k!=null?P[r].pins[k][v.pi]:null;
     labels.push([valid(pt)?r+'.'+k:r,valid(pt)?pt:[x+w/2,y],r,k]);
   }else if(module){
     const visible=stop?unique([...routeRefs.filter(id=>refs.has(id)),...refs]):routeRefs;
     for(const id of visible.filter(id=>boxes.has(id)).slice(0,6)){
       const b=boxes.get(id);if(b)labels.push([id,[b[0]+b[2]/2,b[1]]]);
     }
   }else if(step){
     // A whole net can branch to dozens of pads. Keep the two landmarks in
     // view, with a distinct ring at each actual pin, not a line between them.
     const anchors=[];
     for(const [id,ends] of step.groups){
       if(!boxes.has(id))continue;
       const local=ends.filter(([,num])=>valid(P[id].pins[num][v.pi]));
       if(!local.length)continue;
       const bound=boxes.get(id);
       outline+=rectBox(bound,att(id)+' class="pair-outline primary" stroke="'+light+'" vector-effect="non-scaling-stroke"');
       for(const [,num] of local){
         const pt=P[id].pins[num][v.pi],[x,y,w,h]=pt;
         const rad=board?Math.max(.39,Math.min(w||1,h||1)*.51):4.1;
         chosen+=dot(x,y,rad,'none','class="walk-ring" vector-effect="non-scaling-stroke"');
         anchors.push(pt);
       }
       const tag=id+'.'+local.slice(0,3).map(e=>e[1]).join('/')+(local.length>3?'…':'');
       labels.push([tag,P[id].pins[local[0][1]][v.pi],id,local.length===1?local[0][1]:null]);
     }
     if(anchors.length){
       focus.length=0;
       focus.push(...anchors);
     }
   }else if(n)labels.push(...linked.slice(0,5));
   if(r&&!boxes.has(r))focus.push(...linked.map(a=>a[1]));
   v.mark.innerHTML='<g class="pair-regions">'+area+'</g>'+outline+'<g class="'+(body?'pair-related':'pair-main')+'">'+lines+'</g>'+dots+chosen;
   v.labels=labels.map(([name,pt,part=name,pin])=>{
     const el=document.createElement('button');
     el.textContent=name;
     el.dataset.pairRef=part;
     if(pin!=null)el.dataset.pairPin=pin;
     el.style.visibility='hidden';
     return {el,pt};
   });
   v.tags.replaceChildren(...v.labels.map(label=>label.el));
   const pad=board?(step?5:r?3.6:3.3):(step?64:r?38:n?52:32);
   if(n&&!r&&!step&&area){
     const b=v.mark.querySelector('.pair-regions').getBBox();
     if(b.width)focus.push(...points([b.x,b.y,b.width,b.height]));
   }
   v.focus=focus.length?bounds(focus,pad,board?14:150):null;
   // Choose a real pin or part as the callout anchor. A bounding-box centre may be empty.
   const representative=[...refs].find(id=>boxes.has(id));
   if(!step&&representative){
     const [x,y,w,h]=boxes.get(representative);
     v.anchor=k!=null&&valid(P[representative].pins[k]?.[v.pi])?P[representative].pins[k][v.pi]:[x+w/2,y+h/2];
   }else v.anchor=labels[0]?.[1]||null;
   const misses=[];
   if(v.available){
     if(r&&!boxes.has(r))misses.push(board?'未找到该元件的板上位置':'本页没有该元件');
     else if(k!=null&&!valid(P[r].pins[k][v.pi]))misses.push(board?'该脚缺少焊盘坐标':'该脚缺少图纸坐标');
     if(n&&!wireCount&&!area)misses.push(linked.length?(board?'无走线记录，仅标同网焊盘':'本页无独立线段，仅标引脚'):(board?'板上没有可定位的同网连接':'本页无该网络'));
     if(body&&board&&names.length&&!wireCount&&!area)misses.push('未读到走线，点引脚查同网焊盘');
     if(module&&!count&&!wireCount&&!area)misses.push(board?'模块无匹配的板上位置':'本页无此模块');
     else if(module&&board&&names.length&&!wireCount&&!area)misses.push('未读到这段走线，仅标焊盘');
   }
   v.warning=misses.join(' · ');
   const foot=v.foot.lastChild;
   foot.classList.toggle('pair-warn',!!v.warning);
   foot.textContent=v.warning||(!v.available?'':module?count+' 个器件':n?linked.length+' 个同网器件':board?(P[r].xy?.[2]===2?'背面':'板上位置'):page);
 }
 // Follow both drawings with one shared explanation. Direct inspection leaves
 // the clicked canvas untouched, including its exact zoom and pan values.
 function anchors(){
   return panes.flatMap(v=>{
     if(!v.available||!v.anchor||v.svg.classList.contains('is-moving'))return [];
     const matrix=v.svg.getScreenCTM();
     if(!matrix)return [];
     const p=new DOMPoint(...v.anchor.slice(0,2)).matrixTransform(matrix);
     const b=v.svg.getBoundingClientRect();
     return p.x>=b.left&&p.x<=b.right&&p.y>=b.top&&p.y<=b.bottom?[[p.x,p.y]]:[];
   });
 }
 function locate(v,smooth=true){
   const b=v.focus&&v.focus[2]<=v.full[2]&&v.focus[3]<=v.full[3]?v.focus:v.full;
   const small=matchMedia('(max-width:650px)').matches;
   setView(v,small?b:guide.fit(v.svg,b),smooth,true);
 }
 function tree(){
   steps=walkSteps(cursor);
   stops=mods[cursor]?guideStops(cursor):[];
   position=-1;
   const last=mind.firstElementChild?.scrollTop||0;
   mind.innerHTML=tripMind(steps,true);
   const list=mind.firstElementChild;
   list.scrollTop=last;
   const active=list.querySelector('.here');
   const branch=active?.nextElementSibling;
   if(branch){
     const group=document.createElement('div');
     group.className='mind-steps pair-stops';
     group.innerHTML=join(stops,(s,i)=>'<button data-pair-stop="'+i+'">'+esc(s.title)+'</button>');
     branch.before(group);
     branch.classList.add('pair-wires');
   }
   $('pairModuleName').textContent=active?.querySelector('span')?.textContent||mods[cursor]?.title||meta.title;
 }
 function describe(){
   const {r,k,n}=selected,m=mods[cursor],step=currentStep(),stop=currentStop();
   const free=!!(r||n&&!step),count=wireMode?steps.length:stops.length;
   $('pairSections').setAttribute('aria-pressed',String(!wireMode));
   $('pairWires').setAttribute('aria-pressed',String(wireMode));
   $('pairWires').disabled=!steps.length;
   $('pairReset').hidden=!free;
   root.classList.toggle('walking',!!step);
   root.classList.toggle('by-wire',wireMode);
   for(const el of mind.querySelectorAll('[data-pair-stop],[data-pair-step]')){
     const hit=+el.dataset.pairStop===selected.section||+el.dataset.pairStep===selected.step;
     el.classList.toggle('is-step',hit);el.setAttribute('aria-pressed',String(hit));
   }
   const related=focusPages.filter(p=>p!==page);
   const jump=join(related,p=>chip(' data-pair-page="'+esc(p)+'"',p+' ↗'));
   const clickRef=(id,num)=>chip(att(id,num),id+(num!=null?'.'+num:''));
   const metaPages=jump?'<div class="pair-links"><b>相关图页</b>'+jump+'</div>':'';
   // A query replaces the guide without resizing either diagram.
   if(returnPoint){guide.hide();return}
   let title,summary,detail,color=mapColors[cursor%mapColors.length];
   if(stop){
     title=stop.title;summary=stop.summary;detail=metaPages+guideDetails(cursor,stop);
   }else if(step){
     title=step.name+' · '+(step.captions.join(' → ')||'检查网络端点');
     summary=step.what;color=step.color;
     detail=walkPanel(step,position,page,focusPages,clickRef);
   }else if(free){
     title=r?r+(k!=null?'.'+k+(n?' · '+n:''): ''):n;
     summary=r&&k==null?partText(r):val(D.explain.nets,n)||(!n?'这个引脚没有标出网络，只定位当前引脚。':'查看两张图上相同的引脚和连接。');
     detail=metaPages+(r?clickRef(r,k):'')+(n?chip(lineAttr(n),n):'');
   }else{
     title=m?.title||meta.title;
     summary=m?.purpose||study.goal;
     detail=metaPages+'<p>'+esc(m?.how||'')+'</p>'+join(wireMode?steps:stops,(s,i)=>
       wireMode?chip(' data-pair-step="'+i+'"',s.name):chip(' data-pair-stop="'+i+'"',s.title));
   }
   const prevGroup=!!stop&&position===0&&cursor>0;
   const nextGroup=!!stop&&position===count-1&&cursor+1<mods.length;
   if(!meta.curated&&!free)summary='按图推断 · '+summary;
   guide.show({index:position,total:count,title,summary,anchor:anchors,color,
     prevText:prevGroup?'← 上一组':null,nextText:nextGroup?'下一组 →':null,
     detail:detail?'<div id="pairInfo">'+detail+'</div>':'',
     allText:'整条路径',label:wireMode?'步':'段',prev:position>0||prevGroup,next:position+1<count||nextGroup});
 }
 function bestPage(){
   const {r,n}=selected;
   const refs=currentStop()?.refs||mods[cursor]?.parts||[];
   const weight=p=>refs.filter(id=>hasSheet(id)&&P[id].page===p).length;
   focusPages=n?sheetPages(n):r?[]:D.sheets.filter(p=>weight(p)>0).sort((a,b)=>weight(b)-weight(a));
   const step=currentStep();
   if(step){
     const ends=unique(step.ends.map(([id,k])=>valid(P[id].pins[k][2])&&P[id].page)).filter(p=>D.sheets.includes(p));
     if(ends.length){
       focusPages=ends;
       const original=step.refs.map(id=>P[id]?.page).find(p=>ends.includes(p));
       return original||ends[0];
     }
   }
   if(r&&hasSheet(r)){
     const p=P[r].page;focusPages=unique([p,...focusPages]);return p;
   }
   if(n&&focusPages.includes(page))return page;
   if(n)return focusPages.find(p=>sheetLines(n,p).length)||focusPages[0]||page;
   return focusPages[0]||page||D.sheets[0]||'';
 }
 function select(item,source=null,manual=''){
   selected=item;
   // Keep a valid reading path when a shared part belongs to more than one module.
   if(source&&follow.checked){
     const matches=mods.map((m,i)=>({i,hit:item.r?m.parts.includes(item.r):(m.trace||[]).includes('n:'+item.n)})).filter(x=>x.hit);
     if(matches.length===1&&cursor!==matches[0].i){
       cursor=matches[0].i;tree();
     }
   }
   if(!item.r&&!item.n)position=item.section??-1;
   else if(item.step!=null)position=item.step;
   else if(item.n&&!item.r&&!returnPoint){
     const match=steps.findIndex(s=>s.name===item.n);
     if(match>=0){
       position=match;item.step=match;wireMode=true
     }
   }
   const target=bestPage(),moving=!source||follow.checked;
   const next=manual||(moving&&source!==sch?target:'')||page||D.sheets[0]||'';
   const initialized=!!sch.mark;
   if(!sch.mark||page!==next){
     page=next;picker.value=page;
     prepare(sch,page);
     if(initialized)motion.enter(sch.svg);
   }
   panes.forEach(mark);
   describe();
   guide.place();
   for(const v of panes){
     if(moving&&source!==v)locate(v);
     else {takeOver(v);labelView(v)}
   }
 }

 function decode(el){
   const {pairRef:r,pairPin:k,pairNet:name}=el.dataset;
   if(r&&own(P,r))return {r,k,n:k==null?'':P[r].pins[k][0]};
   if(name)return {n:name};
 }
 // A free inspection can temporarily change both drawings. Restore the
 // reading path and both independent viewports when the panel is dismissed.
 function inspectItem(item,source,extras=[]){
   if(!returnPoint)returnPoint={cursor,position,selected,page,wireMode,views:panes.map(v=>v.view.slice()),auto:panes.map(v=>v.auto),
     open:grid.querySelector('.guide-card').classList.contains('expanded'),
     folded:grid.querySelector('.guide-card').classList.contains('folded')};
   select(item,source);
   openInspector(item.r?{r:item.r,p:item.k}:{n:item.n},extras,()=>{
     const prev=returnPoint;returnPoint=null;
     if(!prev||!root.isConnected)return;
     cursor=prev.cursor;tree();wireMode=prev.wireMode;position=prev.position;
     select(prev.selected,null,prev.page);
     if(prev.open)grid.querySelector('[data-guide=more]').click();
     if(prev.folded)grid.querySelector('[data-guide=fold]').click();
     panes.forEach((v,i)=>setView(v,prev.views[i],false,prev.auto[i]));
   });
   // Keep the diagram that just followed the user's click visible.
   if(source)V.classList.toggle('on-left',source===sch);
 }
 const hitSelector='[data-pair-ref],[data-pair-net]';
 function titleOf(s){
   return s.r?s.r+(s.k!=null?'.'+s.k+' · '+(s.n||'未标线名'):' · '+label(s.r)):s.n;
 }
 function expand(on){
   root.classList.toggle('pair-full',on);
   $('pairExpand').textContent=on?'退出专注':'专注看图';
 }
 for(const v of panes){
   const {svg}=v;
   let down=null,moved=false;
   listen(svg.parentNode.querySelector('.pair-tags'),'click',e=>{
     const hit=e.target.closest('button');
     if(hit){e.stopPropagation();inspectItem(decode(hit),v)}
   });
   listen(svg,'wheel',e=>{
     if(!v.available)return;
     e.preventDefault();takeOver(v);
     const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
     zoom(v,e.deltaY>0?1.22:1/1.22,point);
   },{passive:false});
   listen(svg,'keydown',e=>{
     if(e.key==='0'){e.preventDefault();setView(v,v.full)}
     if(e.key==='-'||e.key==='+'||e.key==='=')zoom(v,e.key==='-'?1.35:.74);
   });
   listen(svg,'pointerdown',e=>{
     if(e.button!==0||!v.available)return;
     takeOver(v);
     down={x:e.clientX,y:e.clientY,view:v.view,scale:svg.getScreenCTM().a,id:e.pointerId};moved=false;
   });
   listen(svg,'pointermove',e=>{
     if(down&&down.id===e.pointerId&&e.buttons){
       const dx=down.x-e.clientX,dy=down.y-e.clientY;
       if(!moved&&Math.hypot(dx,dy)<4)return;
       moved=true;svg.setPointerCapture(e.pointerId);
       const [x,y,w,h]=down.view;
       setView(v,[x+dx/down.scale,y+dy/down.scale,w,h],false);return;
     }
     if(!v.available)return;
     const el=e.target.closest(hitSelector);
     if(v.hover===el)return;
     v.hover=el;
     v.foot.classList.toggle('hovering',!!el);
     v.foot.firstChild.textContent=el?titleOf(decode(el)):'';
   });
   listen(svg,'pointerleave',()=>{v.hover=null;v.foot.classList.remove('hovering')});
   for(const event of ['pointerup','pointercancel'])listen(window,event,e=>{if(e.pointerId===down?.id)down=null});
   listen(svg,'click',e=>{
     if(moved){moved=false;return}
     const hit=e.target.closest(hitSelector);if(!hit)return;
     const item=decode(hit);
     // Coincident pins and traces on different layers may share one screen pixel.
     const others=new Map();
     for(const el of document.elementsFromPoint(e.clientX,e.clientY)){
       if(el===hit||!svg.contains(el)||!el.matches(hitSelector)||el.matches('.pair-fill'))continue;
       const s=decode(el);if(!s)continue;
       if(s.r===item.r&&s.k===item.k&&s.n===item.n)continue;
       if(s.r&&s.k==null&&item.k!=null&&s.r===item.r)continue;
       if(!s.r&&s.n===item.n)continue;
       const a=s.r?att(s.r,s.k):lineAttr(s.n);
       others.set(a,s.r?{r:s.r,p:s.k}:{n:s.n});
     }
     inspectItem(item,v,[...others.values()]);
   });
 }
 // Let both cameras make room for the expanded explanation. A manual view
 // remains untouched until the reader requests location or another step.
 listen(grid.querySelector('.guide-ui'),'click',e=>{
   if(e.target.closest('[data-guide=more],[data-guide=fold]')&&!returnPoint){
     for(const v of panes)if(v.auto)locate(v);
   }
 });
 listen(V,'click',e=>{
   if(!returnPoint)return;
   const alt=e.target.closest('.alternate [data-part],.alternate [data-net]');
   if(!alt)return;
   const {part:r,pin:k,net:n}=alt.dataset;
   const item=r?{r,k,n:k==null?'':P[r].pins[k][0]}:{n};
   e.stopPropagation();
   inspectItem(item,V.classList.contains('on-left')?sch:pcb);
 });
 listen(document,'pointerdown',e=>{
   if(!mind.hidden&&!mind.contains(e.target)&&!directory.contains(e.target))directoryOpen(false);
 });
 listen(root,'click',e=>{
   if(e.target.closest('.pair-drawing'))return;
   const b=e.target.closest('button');if(!b)return;
   const d=b.dataset;
   if(b===directory){closeInspector();directoryOpen(mind.hidden);return}
   if(d.pairTool){
     const v=b.closest('.pairPcb')?pcb:sch;
     if(d.pairTool==='fit')setView(v,v.full);
     else if(d.pairTool==='locate')locate(v);
     else zoom(v,d.pairTool==='minus'?1.4:1/1.4);
     return
   }
   if(b.matches('[data-part],[data-net]')&&b.closest('.guide-detail')){
     e.stopPropagation();
     inspectItem(d.part?{r:d.part,k:d.pin,n:d.pin?P[d.part].pins[d.pin][0]:''}:{n:d.net});
     return
   }
   if(b.matches(hitSelector)){inspectItem(decode(b));return}
   if(b.id==='pairReset'){
     if(returnPoint)closeInspector();else resume();
     return;
   }
   if(d.pairModule!=null||d.pairStop!=null||d.pairStep!=null||d.wireIndex!=null||
      b.id==='pairSections'||b.id==='pairWires'){
     closeInspector();directoryOpen(false);
     if(d.pairModule!=null){
       cursor=+d.pairModule;tree();
       if(wireMode&&steps.length)walkTo(0);else teach(0);
     }else if(d.pairStop!=null)teach(+d.pairStop);
     else if(b.id==='pairSections')resume();
     else if(b.id==='pairWires')walkTo(currentStop()?.steps[0]??0);
     else walkTo(+(d.pairStep??d.wireIndex));
   }else if(d.pairPage)select(selected,null,d.pairPage);
   else if(b.id==='pairStyle'){
     draft=!draft;
     const layer=pcb.svg.querySelector('.pair-draft');
     if(draft&&scene&&!layer.hasChildNodes())layer.innerHTML=boardDraft();
     pcb.svg.classList.toggle('is-image',!draft);
     motion.enter(pcb.svg);
     b.textContent=draft?'板图':'走线图';
     root.querySelector('.pair-key').hidden=draft||!pcb.svg.querySelector('.pair-back');
   }else if(b.id==='pairExpand')expand(!root.classList.contains('pair-full'));

 });
 listen(document,'keydown',e=>{
   if(e.key!=='Escape'||V.open||upload.open)return;
   if(!mind.hidden){directoryOpen(false);directory.focus()}
   else expand(false);
 });
 listen(picker,'change',()=>{
   const p=picker.value;
   if(!focusPages.includes(p)){closeInspector();picker.value=p}
   if(!focusPages.includes(p)){
     const scores=mods.map(m=>m.parts.filter(r=>hasSheet(r)&&P[r].page===p).length);
     const best=Math.max(...scores);if(best>0)cursor=scores.indexOf(best);
     tree();
     const j=stops.findIndex(s=>s.refs.some(id=>hasSheet(id)&&P[id].page===p));
     wireMode=false;
     if(j>=0){guideProgress[cursor]=j;select({section:j},null,p)}
     else select({},null,p);
   }else select(selected,null,p);
 });
 listen(follow,'change',()=>{
   if(!follow.checked)panes.forEach(takeOver);
   try{localStorage.setItem('pcb-pair-follow',follow.checked?'on':'off')}catch{}
 });
 tree();prepare(pcb,D.pcb);
 const token=intro?.focused||'',id=token.slice(2);
 if(token.startsWith('p:')&&own(P,id)){
   const k=intro?.pin;
   select(k!=null&&own(P[id].pins,k)?{r:id,k,n:P[id].pins[k][0]}:{r:id},null,intro?.page);
 }else if(intro?.step!=null&&steps[intro.step]?.name===id)walkTo(intro.step);
 else if(token.startsWith('n:')&&own(E,id))select({n:id},null,intro?.page);
 else if(intro?.refs?.length){
   const scores=stops.map(s=>s.refs.filter(r=>intro.refs.includes(r)).length);
   const best=scores.indexOf(Math.max(...scores));
   if(scores[best]>0){guideProgress[cursor]=best;select({section:best},null,intro.page)}
   else select({},null,intro.page);
 }else resume();
 const watch=new ResizeObserver(entries=>{
   for(const entry of entries){
     const v=entry.target===sch.svg?sch:pcb;
     if(v.auto&&!returnPoint)locate(v,false);
     else labelView(v);
   }
 });
 panes.forEach(v=>watch.observe(v.svg));
 return ()=>{
   watch.disconnect();abort.abort();guide.destroy();
   for(const v of panes){motion.stop(v.svg);cancelAnimationFrame(v.labelFrame)}
   document.body.classList.remove('pair-reading');side.classList.remove('open');
 };
}
