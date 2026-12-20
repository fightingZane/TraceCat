// One callout per workspace. The camera moves, the annotation stays legible.
const guideProgress=[];
let guideHome=true;
function guideOverlay(root,actions){
 const dom=document.createElement('div');
 dom.className='guide-ui'+(actions.pair?' guide-dual':'');
 dom.hidden=true;
 dom.innerHTML='<svg class="guide-lead" aria-hidden="true"></svg>'+
 '<section class="guide-card" aria-label="随图讲解"><header><i></i><strong></strong><button data-guide="fold" aria-label="收起注释" title="收起注释">−</button></header>'+
 '<div class="guide-copy"><p></p><button class="guide-more" data-guide="more" aria-expanded="false">展开原理 ﹀</button><div class="guide-detail" hidden></div></div></section>'+
 '<div class="guide-bar"><button data-guide="all">全图</button><button data-guide="prev"></button>'+
 '<output aria-live="polite"></output><button class="primary" data-guide="next"></button><button data-guide="focus" title="重新聚焦 (F)">定位</button></div>';
 root.append(dom);
 const card=dom.querySelector('.guide-card'),lead=dom.querySelector('.guide-lead'),bar=dom.querySelector('.guide-bar');
 const btn=name=>dom.querySelector('[data-guide="'+name+'"]');
 const detail=dom.querySelector('.guide-detail'),copy=dom.querySelector('.guide-copy');
 let item,manual=null,dragging=null,frame=0;
 const below=()=>actions.pair||dom.clientWidth<790||innerWidth<=820;
 function pin(){
   if(dom.hidden)return;
   const w=dom.clientWidth,h=dom.clientHeight,cw=card.offsetWidth,ch=card.offsetHeight;
   const x=manual?.[0]??(below()?(w-cw)/2:22),y=manual?.[1]??(below()?h-bar.offsetHeight-ch-28:(h-ch-40)*.5);
   card.style.left=clip(x,6,Math.max(6,w-cw-6))+'px';
   card.style.top=clip(y,6,Math.max(6,h-ch-bar.offsetHeight-20))+'px';
 }
 function draw(){
   frame=0;
   if(dom.hidden||!dom.isConnected||!item)return;
   const region=dom.getBoundingClientRect(),box=card.getBoundingClientRect();
   const xy=item.anchor?.()||[];
   const points=Array.isArray(xy[0])?xy:[xy];
   let paths='';
   for(const [x,y] of points.filter(Array.isArray)){
     if(!(x>=region.left&&x<=region.right&&y>=region.top&&y<=region.bottom))continue;
     const ex=clip(x,box.left,box.right),ey=clip(y,box.top,box.bottom);
     if(Math.hypot(x-ex,y-ey)<8)continue;
     const a=ex-region.left,b=ey-region.top,u=x-region.left,v=y-region.top;
     const path='M'+a+' '+b+' L'+u+' '+v;
     paths+='<path d="'+path+'" stroke="#04131e96" stroke-width="4"/><path d="'+path+'" stroke="var(--ink)" stroke-width="1.8"/>'+
       '<circle cx="'+a+'" cy="'+b+'" r="4" fill="var(--ink)"/><circle cx="'+u+'" cy="'+v+'" r="7" stroke="#102731" stroke-width="4"/><circle cx="'+u+'" cy="'+v+'" r="7" stroke="var(--ink)" stroke-width="2.5"/>';
   }
   lead.innerHTML=paths;
 }
 function place(){if(!frame)frame=requestAnimationFrame(draw)}
 function resize(){pin();place()}
 const size=new ResizeObserver(resize);size.observe(dom);size.observe(card);
 function fit(svg,box){
   if(dom.hidden||!box||!svg?.clientWidth||!svg.clientHeight)return box;
   const [x,y,w,h]=box,W=svg.clientWidth,H=svg.clientHeight;
   // Reserve space in screen pixels, then express the padded frame in drawing coordinates.
   const left=below()?0:Math.min(W*.49,card.offsetWidth+38);
   const bottom=Math.min(H*.58,(below()?card.offsetHeight+15:0)+bar.offsetHeight+19);
   const scale=Math.min((W-left-16)/w,(H-bottom-16)/h);
   if(!(scale>0&&Number.isFinite(scale)))return box;
   return [x+w/2-(W+left)/2/scale,y+h/2-(H-bottom)/2/scale,W/scale,H/scale];
 }
 function more(set){
   detail.hidden=!set;
   btn('more').textContent=set?'收起原理 ︿':'展开原理 ﹀';
   btn('more').setAttribute('aria-expanded',String(set));
   card.classList.toggle('expanded',set);
   if(!set)copy.scrollTop=0;
   resize();
 }
 function fold(set){
   copy.hidden=set;card.classList.toggle('folded',set);
   btn('fold').textContent=set?'＋':'−';
   btn('fold').title=set?'展开注释':'收起注释';
   btn('fold').setAttribute('aria-label',btn('fold').title);
   resize()
 }
 function show(data){
   item=data;dom.hidden=false;manual=null;lead.replaceChildren();
   const {index,total}=data,label=data.label||actions.label;
   const unit=label==='步骤'?'步':label==='分区'?'组':(label||'步');
   dom.style.setProperty('--ink',data.color||'#63e4c4');
   card.querySelector('i').textContent=index>=0?number(index):'全';
   card.querySelector('strong').textContent=data.title;
   copy.querySelector('p').textContent=data.summary||'';
   detail.innerHTML=data.detail||'';
   btn('more').hidden=!data.detail;copy.scrollTop=0;
   btn('prev').textContent=data.prevText||'← 上一'+unit;btn('next').textContent=data.nextText||'下一'+unit+' →';
   btn('prev').disabled=!(data.prev??index>0);btn('next').disabled=!(data.next??index<total-1);
   btn('all').textContent=data.allText||'全图';
   dom.querySelector('output').textContent=index<0?'共 '+total+' '+unit:(index+1)+' / '+total;
   fold(false);more(false);motion.enter(card);
 }
 function toggle(){
   if(copy.hidden)fold(false);else if(!btn('more').hidden)more(detail.hidden);
 }
 dom.addEventListener('click',e=>{
   const op=e.target.closest('[data-guide]')?.dataset.guide;if(!op)return;
   e.stopPropagation();
   if(op==='fold')fold(!copy.hidden);
   else if(op==='more')toggle();
   else {if(V.open)closeInspector();actions[op]?.()}
 });
 function key(e){
   if(dom.hidden||e.defaultPrevented||resource||side.classList.contains('open')||V.open||upload.open||
      e.altKey||e.ctrlKey||e.metaKey||e.target.closest('input,textarea,select,[contenteditable]'))return;
   const action=({ArrowLeft:'prev',ArrowRight:'next',f:'focus',F:'focus','0':'all',' ':'more'})[e.key];
   if(!action||e.key===' '&&e.target.closest('button,summary'))return;
   e.preventDefault();btn(action).click()
 }
 const header=card.querySelector('header');
 header.onpointerdown=e=>{
   if(e.button||e.target.closest('button'))return;
   header.setPointerCapture(e.pointerId);dragging=[e.clientX-card.offsetLeft,e.clientY-card.offsetTop]
 };
 header.onpointermove=e=>{
   if(!dragging)return;
   manual=[e.clientX-dragging[0],e.clientY-dragging[1]];resize()
 };
 header.onpointerup=header.onlostpointercapture=header.onpointercancel=()=>dragging=null;
 header.ondblclick=()=>{manual=null;resize()};
 document.addEventListener('keydown',key);
 return {show,place,fit,hide(){dom.hidden=true},destroy(){
   document.removeEventListener('keydown',key);cancelAnimationFrame(frame);size.disconnect();dom.remove()
 }};
}

// Split by purpose. A stop can cover several electrical nets. Pins stay in the walk table.
function inferredStops(m,walk){
 if(walk.length<2)return [];
 const type=m.id?.split('-')[0],n=walk.length;
 const first=walk[0].name,last=walk[n-1].name;
 const supply=netKind(first)==='电源与参考';
 const power=['charge','boost','ldo','buck','switching','supply'].includes(type);
 // Group around a change of function, not around every pin or bend.
 if(power&&supply&&m.input?.includes(first)&&m.output?.includes(last))
   return [['从哪里取电',1],['看电源转换后的去向',n-1]];
 if(type==='load'&&n>2&&m.output?.includes(last))
   return [['控制信号到开关',n-1],['开关与负载的连接',1]];
 if(supply&&['imu','mcu','io','servo','serial','debug','led','ic'].includes(type)&&
    !['地与回路','电源与参考'].includes(netKind(last)))
   return [['找到供电端',1],[type==='led'?'谁控制灯亮灭':'沿信号查看连接',n-1]];
 return [];
}
function guideStops(index){
 const m=mods[index],walk=walkSteps(index);
 if(!m)return [];
 const title=m.title;
 const groups=meta.curated?(D.guidePlan?.[index]||[]):inferredStops(m,walk);
 const chunks=groups.length?groups:[[title,walk.length]];
 let k=0;
 const result=chunks.map(([name,n,extras=[],brief])=>{
   const steps=walk.slice(k,k+n).map((_,p)=>p+k);k+=n;
   const notes=steps.map(i=>walk[i]);
   const refs=[...new Set([...extras,...notes.flatMap(s=>s.ends.map(a=>a[0]))])].filter(r=>own(P,r));
   return {title:name,summary:brief||(chunks.length===1?m.purpose:notes.map(s=>s.what).join('')),
     why:chunks.length===1?m.how:notes.map(s=>s.why).join(''),check:notes.at(-1)?.check||m.check,
     steps,refs:refs.length?refs:m.parts.slice()};
 });
 // Never drop a wire when an imported revision has more lines than the guide.
 for(;k<walk.length;k++)result.at(-1).steps.push(k);
 return result;
}
function guideDetails(index,stop){
 const walk=walkSteps(index);
 return '<h4>为什么这样接</h4><p>'+esc(stop.why)+'</p>'+
   (stop.refs.length?'<div class="chips">'+join(stop.refs,r=>ref(r))+'</div>':'')+
   (stop.steps.length?'<h4>沿线看引脚</h4>'+join(stop.steps,i=>{
     const s=walk[i];return '<button class="gd-wire" data-wire-index="'+i+'"><b>'+esc(s.name)+'</b> '+esc(s.captions.join(' → ')||'查看连接')+'</button>'
   }):'')+(stop.check?'<h4>看图验证</h4><p>'+esc(stop.check)+'</p>':'')+
   '<button class="gd-context" data-mod="'+index+'">查看模块与相关零件 ↗</button>';
}
