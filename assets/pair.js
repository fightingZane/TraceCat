// Both canvases read the same selection. Only the drawings use local coordinates.
let pairEntry;
function pairFrom(previous){
 pairEntry=null;
 if(previous==='schematic')pairEntry=sheetStudy.selection();
 if(previous==='overview'&&tripModel){
   const i=content.querySelector('.mind-steps .is-step')?.dataset.step;
   if(tripModel.steps[i])pairEntry={focused:'n:'+tripModel.steps[i].name};
 }
}
function pairPage(){
 const pane=(id,title,control)=>'<section class="pair-pane '+id+'"><div class="pair-tools"><b>'+title+'</b>'+control+
  '<span class="push"></span><button data-pair-tool="minus" aria-label="缩小'+title+'">−</button><button data-pair-tool="plus" aria-label="放大'+title+'">＋</button>'+
  '<button data-pair-tool="fit">全图</button><button data-pair-tool="locate">定位</button></div>'+
  '<div class="pair-drawing"><svg id="'+id+'" tabindex="0" aria-label="'+title+'，点选器件、引脚或连线"></svg>'+
  '<div class="pair-tags"></div><div class="pair-empty" hidden></div></div>'+
  '<div class="pair-foot"><span></span><small></small></div></section>';
 return '<section id="pairStudy"><div class="pair-head">'+walkControls()+
 '<div class="push"></div><label title="关闭后，点图只更新高亮，保留两侧的缩放、位置和图纸页"><input type="checkbox" id="pairFollow" checked>自动跟随</label>'+
 '<button id="pairReset">回到模块</button><button id="pairExpand">专注看图</button></div>'+
 '<div class="pair-grid"><div id="pairMind"></div>'+
 pane('pairSch','原理图','<select id="pairPage" aria-label="原理图图纸页">'+join(D.sheets,(p,i)=>'<option value="'+esc(p)+'">'+number(i)+' · '+esc(p)+'</option>')+'</select>')+
 pane('pairPcb','PCB','<button id="pairStyle" title="在工程图与坐标走线图之间切换" hidden>走线图</button><small class="pair-key">正面视角 · 虚框为背面</small>')+
 '<div id="pairInfo" aria-live="polite"></div></div></section>';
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
 let selected={},steps=[],page='',focusPages=[],draft=false,position=-1;
 const currentStep=()=>steps[selected.step];
 function walkTo(i){
   if(i<0){position=-1;select({});return}
   if(steps[i])select({n:steps[i].name,step:i});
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
   v.foot.firstChild.textContent=available?'拖动平移 · 滚轮缩放':'缺少对应图纸';
 }
 function setView(v,b,smooth=true){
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
   const refs=new Set(r?[r]:module?m?.parts||[]:[]);
   const routeRefs=unique(steps.flatMap(s=>s.refs));
   const names=n?[n]:body?linesOf(r):module?unique(steps.map(s=>s.name)):[];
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
     const strong=!!r||routeRefs.includes(id);
     count++;focus.push(...points(b));
     outline+=rectBox(b,att(id)+' class="pair-outline'+(strong?' primary':'')+'" stroke="'+light+'" vector-effect="non-scaling-stroke"');
   }
   for(const {r:id,k:num,n:key,pt} of pins){
     const ownPin=id===r&&k===num, onPart=body&&id===r;
     if(!ownPin&&!onPart&&(!inks.has(key)||body))continue;
     if(n&&!r)focus.push(pt);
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
     labels.push([valid(pt)?r+'.'+k:r,valid(pt)?pt:[x+w/2,y]]);
   }else if(module){
     for(const id of routeRefs.slice(0,6)){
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
       labels.push([tag,P[id].pins[local[0][1]][v.pi]]);
     }
     if(anchors.length){
       focus.length=0;
       focus.push(...anchors);
     }
   }else if(n)labels.push(...linked.slice(0,5));
   if(r&&!boxes.has(r))focus.push(...linked.map(a=>a[1]));
   v.mark.innerHTML='<g class="pair-regions">'+area+'</g>'+outline+'<g class="'+(body?'pair-related':'pair-main')+'">'+lines+'</g>'+dots+chosen;
   v.labels=labels.map(([name,pt])=>{
     const el=document.createElement('span');
     el.textContent=name;
     return {el,pt};
   });
   v.tags.replaceChildren(...v.labels.map(label=>label.el));
   const pad=board?(step?6:r?3.6:3.3):(step?78:r?38:n?52:32);
   if(n&&!r&&!step&&area){
     const b=v.mark.querySelector('.pair-regions').getBBox();
     if(b.width)focus.push(...points([b.x,b.y,b.width,b.height]));
   }
   v.focus=focus.length?bounds(focus,pad,board?14:150):null;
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
   foot.textContent=v.warning||(!v.available?'':module?count+' 个模块器件':n?linked.length+' 个同网器件':board?(P[r].xy?.[2]===2?'背面':'板上位置'):page);
 }
 function locate(v){
   if(v.focus){
     const [,,w,h]=v.focus;
     setView(v,w>v.full[2]||h>v.full[3]?v.full:v.focus);
   }else setView(v,v.full);
 }
 function tree(){
   const mind=$('pairMind');
   steps=walkSteps(cursor);
   position=-1;
   const last=mind.firstElementChild?.scrollTop||0;
   mind.innerHTML=tripMind(steps,true);
   const list=mind.firstElementChild,active=list.querySelector('.here');
   list.scrollTop=last;
   if(active){
     const trunk=active.closest('.mind-trunk');
     if(trunk.scrollWidth>trunk.clientWidth)trunk.scrollLeft+=active.getBoundingClientRect().left-trunk.getBoundingClientRect().left-5;
     const a=active.getBoundingClientRect(),b=list.getBoundingClientRect();
     if(a.bottom>b.bottom-60||a.top<b.top)list.scrollTop+=a.top-b.top-58;
   }
 }
 function describe(){
   const {r,k,n}=selected,m=mods[cursor],isModule=!r&&!n;
   const step=currentStep();
   syncWalk(steps,position,step,!isModule&&!step);
   $('pairStudy').classList.toggle('walking',!!step);
   const netDesc=n?val(D.explain.nets,n):'';
   const value=r?r+(k!=null?'.'+k:''):n||m?.title||meta.title;
   const typ=r?k!=null?'引脚':'元件':n?'网络':'模块 '+number(cursor);
   const clickRef=(r,k)=>chip(att(r,k),r+(k!=null?'.'+k:''));
   $('pairInfo').scrollTop=0;
   if(step){
     $('pairInfo').innerHTML=walkPanel(step,position,page,focusPages,clickRef);
     return;
   }
   let extra='',note='',more='';
   if(isModule){
     note=m?.purpose||study.goal;
     extra=steps.length?'<small>点「下一步」开始，或选一段</small>'+join(steps,(s,i)=>'<button data-pair-step="'+i+'"><i style="background:'+s.color+'"></i>'+esc(s.name)+'</button>'):'<small>没有可追踪的连接，先点图上的器件查看已有引脚。</small>';
     if(m)more='<button data-mod="'+cursor+'">原理讲解 ↗</button>';
   }else if(r&&k==null){
     note=partText(r);
     const groups=grouped(keys(P[r].pins),p=>pinKind(r,p));
     extra=join(groups,([cat,nums])=>'<small>'+esc(cat)+'</small>'+join(nums,j=>chip(att(r,j),j+' 脚 · '+(P[r].pins[j][0]||'未标线名'))));
     more='<button'+attrs(r)+'>查零件 ↗</button>';
   }else{
     const name=r?P[r].pins[k][1]:'';
     note=(name?name+' · ':'')+(n?(netDesc||'高亮显示这组网络的连接。点下方脚号可以继续追到对应元件。'):'这个引脚没有标出网络，只定位当前引脚。');
     extra=(r?clickRef(r):'')+(n?join(ended(n),([id,num])=>clickRef(id,num)):'');
     more=n&&own(E,n)?'<button data-net="'+esc(n)+'">查全部连接 ↗</button>':'';
   }
   const list=focusPages.filter(p=>p!==page);
   const jump=join(list,p=>chip(' data-pair-page="'+esc(p)+'"',p+' ↗'));
   const title='<b>'+esc(value)+'</b>'+(r&&P[r].xy?.[2]===2?'<small>PCB 背面</small>':'')+(r&&n?chip(lineAttr(n),n):'')+(r&&k==null?'<small>'+esc(label(r))+'</small>':'');
   $('pairInfo').innerHTML='<div class="pair-summary"><strong>'+esc(typ)+'</strong>'+title+
      (jump?'<small>相关图页</small>'+jump:'')+'<span class="push"></span>'+more+'</div>'+
      '<div class="pair-explain">'+esc(note)+'</div>'+
      (extra?'<div class="pair-chips">'+extra+'</div>':'');
 }
 function bestPage(){
   const {r,n}=selected;
   const refs=mods[cursor]?.parts||[];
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
   if(!item.r&&!item.n)position=-1;
   else if(item.step!=null)position=item.step;
   else if(item.n){
     const match=steps.findIndex(s=>s.name===item.n);
     if(match>=0){
       position=match;
       if(!item.r)item.step=match;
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
   if(initialized)motion.enter($('pairInfo'));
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
 let returnPoint=null;
 function inspectItem(item,source){
   if(!returnPoint)returnPoint={cursor,position,selected,page,views:panes.map(v=>v.view.slice())};
   select(item,source);
   openInspector(item.r?{r:item.r,p:item.k}:{n:item.n},[],()=>{
     const prev=returnPoint;returnPoint=null;
     if(!prev||!root.isConnected)return;
     cursor=prev.cursor;tree();position=prev.position;select(prev.selected,null,prev.page);
     panes.forEach((v,i)=>setView(v,prev.views[i],false));
   });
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
   listen(svg,'wheel',e=>{
     if(!v.available)return;
     e.preventDefault();takeOver(v);
     const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
     zoom(v,e.deltaY>0?1.22:1/1.22,point);
   },{passive:false});
   listen(svg,'keydown',e=>{
     if(e.key==='0')setView(v,v.full);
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
     v.foot.firstChild.textContent=el?titleOf(decode(el)):'拖动平移 · 滚轮缩放';
   });
   listen(svg,'pointerleave',()=>{if(v.available)v.foot.firstChild.textContent='拖动平移 · 滚轮缩放'});
   for(const event of ['pointerup','pointercancel'])listen(window,event,e=>{if(e.pointerId===down?.id)down=null});
   listen(svg,'click',e=>{
     if(moved){moved=false;return}
     const hit=e.target.closest(hitSelector);if(!hit)return;
     const item=decode(hit);
     inspectItem(item,v);
     // Coincident pins and traces on different layers may share one screen pixel.
     const others=new Map();
     for(const el of document.elementsFromPoint(e.clientX,e.clientY)){
       if(el===hit||!svg.contains(el)||!el.matches(hitSelector)||el.matches('.pair-fill'))continue;
       const s=decode(el);if(!s)continue;
       if(s.r===selected.r&&s.k===selected.k&&s.n===selected.n)continue;
       if(s.r&&s.k==null&&selected.k!=null&&s.r===selected.r)continue;
       if(!s.r&&s.n===selected.n)continue;
       const a=s.r?att(s.r,s.k):lineAttr(s.n);
       others.set(a,chip(a,s.r?s.r+(s.k!=null?'.'+s.k:''):s.n));
     }
     if(others.size)$('pairInfo').insertAdjacentHTML('afterbegin','<div class="pair-others"><small>同一位置还有</small>'+[...others.values()].join('')+'</div>');
   });
 }
 listen(root,'click',e=>{
   if(e.target.closest('.pair-drawing'))return;
   const b=e.target.closest('button');if(!b)return;
   const d=b.dataset;
   if(d.pairModule!=null||d.pairStep!=null||['pairReset','pairNext','pairPrev','pairAll'].includes(b.id))closeInspector();
   if(d.pairTool){
     const v=b.closest('.pairPcb')?pcb:sch;
     if(d.pairTool==='fit')setView(v,v.full);
     else if(d.pairTool==='locate')locate(v);
     else zoom(v,d.pairTool==='minus'?1.4:1/1.4);
   }else if(d.pairModule!=null){
     cursor=+d.pairModule;
     tree();walkTo(-1);
   }else if(b.id==='pairReset')walkTo(position);
   else if(b.id==='pairNext')walkTo(position+1);
   else if(b.id==='pairPrev')walkTo(position-1);
   else if(b.id==='pairAll')walkTo(-1);
   else if(d.pairStep!=null)walkTo(+d.pairStep);
   else if(d.pairPage)select(selected,null,d.pairPage);
   else if(b.id==='pairStyle'){
     draft=!draft;
     const layer=pcb.svg.querySelector('.pair-draft');
     if(draft&&scene&&!layer.hasChildNodes())layer.innerHTML=boardDraft();
     pcb.svg.classList.toggle('is-image',!draft);
     motion.enter(pcb.svg);
     b.textContent=draft?'板图':'走线图';
     root.querySelector('.pair-key').hidden=draft||!pcb.svg.querySelector('.pair-back');
   }else if(b.id==='pairExpand')expand(!root.classList.contains('pair-full'));
   else if(b.matches(hitSelector))inspectItem(decode(b));
 });
 listen(document,'keydown',e=>{if(e.key==='Escape'&&!V.open&&!upload.open)expand(false)});
 listen(picker,'change',()=>{
   const p=picker.value;
   if(!focusPages.includes(p)){closeInspector();picker.value=p}
   if(!focusPages.includes(p)){
     const scores=mods.map(m=>m.parts.filter(r=>hasSheet(r)&&P[r].page===p).length);
     const best=Math.max(...scores);if(best>0)cursor=scores.indexOf(best);
     tree();select({},null,p);
   }else select(selected,null,p);
 });
 listen(follow,'change',()=>{
   if(!follow.checked)panes.forEach(takeOver);
   try{localStorage.setItem('pcb-pair-follow',follow.checked?'on':'off')}catch{}
 });
 tree();prepare(pcb,D.pcb);
 const token=intro?.focused||'',id=token.slice(2);
 select(token.startsWith('p:')&&own(P,id)?{r:id}:token.startsWith('n:')?{n:id}:{},null,intro?.page);
 const watch=new ResizeObserver(entries=>{
   for(const entry of entries)labelView(entry.target===sch.svg?sch:pcb);
 });
 panes.forEach(v=>watch.observe(v.svg));
 return ()=>{
   watch.disconnect();abort.abort();
   for(const v of panes){motion.stop(v.svg);cancelAnimationFrame(v.labelFrame)}
   document.body.classList.remove('pair-reading');side.classList.remove('open');
 };
}
