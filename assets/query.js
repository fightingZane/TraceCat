// The two workspaces share the same coordinate data and hit priority.
// Only an explicit lookup moves the camera. Picking a shape leaves it in place.
let activeQueryMap;
function queryFocus(item,move=true){
 return activeQueryMap?.focus(item,move)??false;
}
const queryScenes=new Map();
function queryScene(page){
 if(queryScenes.has(page))return queryScenes.get(page);
 const board=!schematic,scene=board?atlasScene():null,pi=board?3:2;
 const valid=pt=>Array.isArray(pt)&&Number.isFinite(pt[0])&&Number.isFinite(pt[1]);
 const align=val(D.align||{},page),img=val(I,page);
 const photo=!!(img&&valid(align)&&Number.isFinite(align[2])&&align[2]>0);
 const boxes=new Map(),nets=new Map(),all=[],pads=[];
 const pours=board?D.outline?.pours||{}:{},vias=board?D.outline?.netVias||{}:{};
 const boxRect=([x,y,w,h],attrs)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" '+attrs+'/>';
 const refAttr=r=>' data-q-ref="'+esc(r)+'"';
 let picture='',back='',fillHits='',lineHits='',copperHits='',bodies='',contacts='',simple='';
 if(photo){
   const [dx,dy,s]=align;
   picture='<use href="#img'+img[0]+'" transform="scale('+(1/s)+') translate('+(-dx)+' '+(-dy)+')"/>';
 }
 // The wider screen-space stroke helps pick a hairline. Exact-width traces sit
 // above all those strokes, so a nearby line never masks a direct copper hit.
 const names=board?new Set([...keys(T),...keys(pours),...keys(vias)]):keys(S);
 for(const n of names){
   if(!n)continue;
   const lines=board?val(T,n,[]):val(val(S,n,{}),page,[]);
   const regions=val(pours,n,[]),holes=val(vias,n,[]);
   if(!lines.length&&!regions.length&&!holes.length)continue;
   const attr=' data-q-net="'+esc(n)+'"',widths=new Map();
   let d='',areas='',drills='';
   for(const line of lines){
     const [x,y,u,v,width]=board?line.slice(1):line;
     if(![x,y,u,v].every(Number.isFinite)||(x===u&&y===v))continue;
     const seg='M'+x+' '+y+'L'+u+' '+v;
     d+=seg;
     if(board&&Number.isFinite(width)&&width>0)widths.set(width,(widths.get(width)||'')+seg);
     if(!board)all.push([x,y],[u,v]);
   }
   if(d){
     lineHits+='<path class="q-line" d="'+d+'"'+attr+'/>';
     if(!board)simple+='<path class="q-signal" d="'+d+'"/>';
   }
   for(const [w,path] of widths)copperHits+='<path class="q-width" stroke-width="'+w+'" d="'+path+'"'+attr+'/>';
   for(const [,path] of regions){
     const region='<path fill-rule="evenodd" d="'+esc(path)+'"';
     fillHits+=region+' class="q-fill"'+attr+'/>';
     areas+=region+' class="q-copper"/>';
   }
   for(const [x,y,diam] of holes){
     copperHits+=dot(x,y,diam/2,'transparent','class="q-via"'+attr);
     drills+=dot(x,y,diam/2,'currentColor','class="q-end"');
   }
   nets.set(n,{d,areas,drills});
 }
 for(const r of rs){
   const part=P[r];
   if(!board&&part.page!==page)continue;
   const center=board?part.xy:part.sy;
   const points=valid(center)?[center]:[];
   for(const [p,values] of Object.entries(part.pins)){
     const pt=values[pi];if(!valid(pt))continue;
     points.push(pt);pads.push({r,p,n:values[0],pt});
   }
   if(!points.length)continue;
   const b=scene?.footprints.get(r)?.bb||bounds(points,board?.35:5,board?1.2:18);
   boxes.set(r,b);
   if(!board)all.push([b[0],b[1]],[b[0]+b[2],b[1]+b[3]]);
 }
 // Draw large packages first so a tiny part inside a footprint is still selectable.
 const order=[...boxes].sort((a,b)=>b[1][2]*b[1][3]-a[1][2]*a[1][3]);
 for(const [r,b] of order){
   const [x,y,w,h]=b;
   bodies+=boxRect(b,'class="q-body"'+refAttr(r));
   if(board&&P[r].xy?.[2]===2)back+=boxRect(b,'class="q-rear"');
   if(!board)simple+=boxRect(b,'class="q-symbol"')+textAt(x+w/2,y+h/2,Math.min(9,w/(r.length*.65+1)),r,'#183f42');
 }
 function pad(pt,style){
   const [x,y,w,h]=pt;
   return board&&w>0&&h>0?boxRect([x-w/2,y-h/2,w,h],style):
     dot(x,y,board?.36:3.2,'transparent',style);
 }
 for(const {r,p,pt} of pads){
   contacts+=pad(pt,'class="q-pad"'+refAttr(r)+' data-q-pin="'+esc(p)+'"');
   if(!board)simple+=dot(pt[0],pt[1],1.6,'#24706c');
 }
 const hits=fillHits+lineHits+copperHits+bodies+contacts;
 const full=board?scene.vb.slice():photo?[-align[0]/align[2],-align[1]/align[2],img[1]/align[2],img[2]/align[2]]:bounds(all,20,30);
 if(board&&photo&&!D.redrawn){
   // Include the connector ends outside the outline without fitting large page margins.
   const edge=Math.max(full[2],full[3])*.033;
   full[0]-=edge;full[1]-=edge;full[2]+=2*edge;full[3]+=2*edge;
 }
 function highlight(item){
   if(!item)return '';
   const {r,p,n}=item;
   if(r){
     if(!boxes.has(r))return '';
     if(p==null)return boxRect(boxes.get(r),'class="q-picked"');
     const point=val(P[r].pins,p,[])[pi];
     return valid(point)?pad(point,'class="q-picked q-pin"'):'';
   }
   if(!n)return '';
   const net=nets.get(n);
   let out=net?net.areas+net.drills:'';
   if(net?.d)out+='<path class="q-halo" d="'+net.d+'"/><path class="q-lit" d="'+net.d+'"/>';
   for(const pin of pads)if(pin.n===n)out+=pad(pin.pt,'class="q-end"');
   return out;
 }
 const drawing={page,board,photo,picture,full,hits,back,boxes,highlight,
   draft:()=>board?tripDraft(scene):simple};
 queryScenes.set(page,drawing);
 return drawing;
}

// Keep the original hit elements in place while a choice is highlighted.
function queryTargets(svg,drawing,focusPage){
 const {hits,back,board}=drawing;
 // Query and PCB teaching share one set of hit shapes per page.
 if(drawing.hitLayer){
   const selection=document.createElementNS('http://www.w3.org/2000/svg','g');
   selection.classList.add('query-selected');
   svg.append(drawing.backLayer,selection,drawing.hitLayer);
 }else{
   svg.insertAdjacentHTML('beforeend','<g class="query-back">'+back+'</g><g class="query-selected"></g><g class="query-hit">'+hits+'</g>');
   drawing.backLayer=svg.querySelector('.query-back');drawing.hitLayer=svg.querySelector('.query-hit');
 }
 const mark=svg.querySelector('.query-selected'),targets=svg.querySelector('.query-hit');
 const decode=el=>{
   const {qRef:r,qPin:p,qNet:n}=el.dataset;
   return r?(p==null?{r}:{r,p}):n?{n}:null;
 };
 function paint(item){
   mark.innerHTML=drawing.highlight(item);
   svg.classList.toggle('q-selected',!!mark.childElementCount);
   return !!mark.childElementCount;
 }
 function inspect(item,extras=[]){
   paint(item);
   openInspector(item,extras);
 }
 function pick(e){
   const first=targets.contains(e.target)?decode(e.target):null;
   if(!first)return;
   const matches=new Map();
   const add=item=>{if(item)matches.set(JSON.stringify(item),item)};
   add(first);
   for(const el of document.elementsFromPoint(e.clientX,e.clientY)){
     if(targets.contains(el))add(decode(el));
   }
   const [chosen,...others]=matches.values();
   inspect(chosen,others);
 }
 const tip=document.createElement('div');
 tip.className='query-tip';tip.hidden=true;svg.parentNode.append(tip);
 function hide(){tip.hidden=true}
 targets.onpointerover=e=>{
   if(e.pointerType==='touch'||e.buttons||svg.classList.contains('is-moving'))return;
   const item=decode(e.target);if(!item)return;
   const {r,p,n}=item,wire=r&&p!=null?P[r].pins[p][0]:'';
   const title=r?r+(p!=null?'.'+p:'')+(board&&P[r].xy?.[2]===2?' · 背面':''):n;
   const subtitle=wire||(r&&p==null?label(r):'');
   const rect=svg.parentNode.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
   tip.style.left=x+'px';tip.style.top=y+'px';
   tip.style.transform='translate('+(x>rect.width/2?'calc(-100% - 12px)':'12px')+','+(y>rect.height/2?'calc(-100% - 12px)':'12px')+')';
   tip.textContent=title+(subtitle?' · '+subtitle:'');
   tip.hidden=false;
 };
 targets.onpointerout=hide;
 svg.onpointerleave=hide;
 const controller={focus:focusPage||paint};
 activeQueryMap=controller;
 return {pick,inspect,paint,hide,mark,cleanup(){
   if(activeQueryMap===controller)activeQueryMap=null;
   targets.onpointerover=targets.onpointerout=svg.onpointerleave=null;
   targets.remove();drawing.backLayer.remove();tip.remove();
 }};
}

function queryPage(){
 const icon=d=>'<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>';
 const button=(key,title,d,caption='')=>'<button data-query-tool="'+key+'" title="'+title+'" aria-label="'+title+'">'+icon(d)+caption+'</button>';
 const pages=schematic&&D.sheets.length?'<select id="queryPage" aria-label="选择原理图页">'+join(D.sheets,p=>'<option value="'+esc(p)+'">'+esc(p)+'</option>')+'</select>':'';
 return '<section id="queryStudy" aria-label="图纸查询"><div class="query-map">'+
   '<svg id="queryDrawing" tabindex="0" aria-label="点选零件、引脚或连线，拖动平移，滚轮缩放"></svg>'+
   '<span class="query-notice" hidden role="status"></span></div>'+
   '<div class="query-bar">'+pages+
   button('layer','切换底图','M12 3 2.5 8 12 13 21.5 8Z M3 12l9 5 9-5 M3 16l9 5 9-5','<span></span>')+
   '<span class="query-caption"></span><span class="push"></span><small>拖动平移　滚轮缩放</small>'+
   '<div class="query-scale">'+button('minus','缩小','M5 12h14')+'<output id="queryScale" aria-label="缩放比例">100%</output>'+button('plus','放大','M5 12h14M12 5v14')+'</div>'+
   button('fit','显示全图','M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5','全图')+
   '</div></section>';
}
function mountQuery(){
 const root=$('queryStudy'),svg=$('queryDrawing'),picker=$('queryPage'),scale=$('queryScale');
 const layer=root.querySelector('[data-query-tool="layer"]'),caption=root.querySelector('.query-caption'),notice=root.querySelector('.query-notice');
 const events=new AbortController();
 const listen=(el,name,fn,extra={})=>el.addEventListener(name,fn,{signal:events.signal,...extra});
 let drawing,targets,view,down=null,dragged=false,draft=false;
 const source=()=>schematic?'原理图':D.redrawn?'PCB 重绘图':'PCB 工程图';
 function showLayer(){
   const image=drawing.photo&&!draft;
   const simple=svg.querySelector('.query-simple');
   if(!image&&!simple.hasChildNodes())simple.innerHTML=drawing.draft();
   svg.classList.toggle('q-image',image);
   root.dataset.paper=schematic?'sheet':!image?'draft':D.redrawn?'redrawn':'pcb';
   layer.hidden=!drawing.photo;
   layer.querySelector('span').textContent=image?'切到简图':'切回图纸';
   layer.setAttribute('aria-pressed',String(!image));
   caption.textContent=(image?source():'坐标简图')+(drawing.back?' · 虚框为背面':'');
 }
 function resetPage(page){
   targets?.cleanup();motion.stop(svg);down=null;
   drawing=queryScene(page);
   if(picker)picker.value=page;
   svg.innerHTML='<g class="query-picture">'+drawing.picture+'</g><g class="query-simple"></g>';
   targets=queryTargets(svg,drawing,focus);
   showLayer();
   notice.hidden=!!(drawing.photo||drawing.hits);
   notice.textContent='当前图页没有可显示的坐标或预览。';
   setView(drawing.full,false);
 }
 function updateScale(){
   const fit=b=>Math.min(svg.clientWidth/b[2],svg.clientHeight/b[3]);
   const ratio=fit(view)/fit(drawing.full);
   if(Number.isFinite(ratio))scale.value=Math.round(100*ratio)+'%';
 }
 function setView(b,smooth=true){
   targets.hide();view=b;
   motion.view(svg,b,smooth);updateScale();
 }
 function takeOver(){
   targets.hide();
   const current=motion.stop(svg);
   if(current){view=current;updateScale()}
 }
 function zoom(k,at){
   const [x,y,w,h]=view,ox=at?.x??x+w/2,oy=at?.y??y+h/2;
   const f=clip(k*w,drawing.full[2]/220,drawing.full[2]*2.5)/w;
   setView([ox+(x-ox)*f,oy+(y-oy)*f,w*f,h*f],!at);
 }
 function focus(item,move=true){
   if(item&&!move)return targets.paint(item);
   if(!item){notice.hidden=!!(drawing.photo||drawing.hits);return targets.paint(null)}
   let page=drawing.page;
   if(schematic){
     if(item.r&&own(P,item.r)&&D.sheets.includes(P[item.r].page))page=P[item.r].page;
     else if(item.n){
       const matches=p=>val(val(S,item.n,{}),p,[]).length||val(E,item.n,[]).some(([r,k])=>P[r]?.page===p&&P[r].pins[k]?.[2]);
       if(!matches(page))page=D.sheets.find(matches)||page;
     }
   }
   const changed=page!==drawing.page;
   if(changed)resetPage(page);
   const found=targets.paint(item);
   notice.hidden=found;
   if(!found){notice.textContent='未找到对应坐标，已保留当前视野。';return false}
   const b=targets.mark.getBBox(),full=drawing.full,span=Math.max(full[2],full[3]);
   // Keep nearby parts in view when the target is a single pad.
   const pad=schematic?38:Math.min(span*.08,item.p!=null?2:3.2);
   const min=schematic?160:Math.min(full[2],full[3],span*.5,Math.max(8,span*.235));
   const box=bounds([[b.x,b.y],[b.x+b.width,b.y+b.height]],pad,min);
   setView(box[2]>full[2]||box[3]>full[3]?full:box,!changed);
   if(changed)motion.enter(svg);
   return true;
 }
 resetPage(atlasScene().page);
 listen(root,'click',e=>{
   const tool=e.target.closest('[data-query-tool]')?.dataset.queryTool;
   if(tool==='fit')setView(drawing.full);
   if(tool==='minus'||tool==='plus')zoom(tool==='minus'?1.35:1/1.35);
   if(tool==='layer'){draft=!draft;targets.hide();showLayer();motion.enter(svg)}
 });
 if(picker)listen(picker,'change',()=>{resetPage(picker.value);motion.enter(svg)});
 listen(svg,'keydown',e=>{
   if(!['0','+','-','='].includes(e.key)||e.ctrlKey||e.metaKey)return;
   e.preventDefault();
   if(e.key==='0')setView(drawing.full);else zoom(e.key==='-'?1.35:1/1.35);
 });
 listen(svg,'wheel',e=>{
   e.preventDefault();takeOver();
   const pos=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
   zoom(e.deltaY>0?1.2:1/1.2,pos);
 },{passive:false});
 listen(svg,'pointerdown',e=>{
   if(e.button!==0)return;
   takeOver();dragged=false;
   down={x:e.clientX,y:e.clientY,id:e.pointerId,view,scale:svg.getScreenCTM().a};
 });
 listen(svg,'pointermove',e=>{
   if(!down||e.pointerId!==down.id||!e.buttons)return;
   const dx=down.x-e.clientX,dy=down.y-e.clientY;
   if(!dragged&&Math.hypot(dx,dy)<4)return;
   if(!dragged){svg.setPointerCapture(e.pointerId);dragged=true}
   const [x,y,w,h]=down.view;
   setView([x+dx/down.scale,y+dy/down.scale,w,h],false);
 });
 for(const name of ['pointerup','pointercancel'])listen(window,name,e=>{if(e.pointerId===down?.id)down=null});
 listen(svg,'click',e=>{
   if(dragged){dragged=false;return}
   if(drawing.hits)notice.hidden=true;
   targets.pick(e);
 });
 const watch=new ResizeObserver(updateScale);watch.observe(svg);
 return ()=>{watch.disconnect();events.abort();targets.cleanup();motion.stop(svg)};
}
