'use strict';
const $=id=>document.getElementById(id), keys=Object.keys, own=(obj,k)=>Object.hasOwn(obj,k);
const D=JSON.parse($('dataset').textContent), {parts:P,ends:E,aliases:A,images:I,traces:T,sl:S}=D;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const val=(o,k,f='')=>own(o,k)?o[k]:f;
const attrs=(r,p)=>' data-part="'+esc(r)+'"'+(p?' data-pin="'+esc(p)+'"':'');
const ref=(r,p)=>'<button class="chip"'+attrs(r,p)+'>'+esc(r)+(p?' · '+esc(p)+' 脚':'')+'</button>';
const net=n=>n?'<button class="chip net" data-net="'+esc(n)+'">'+esc(n)+'</button>':'没标线名';
const fmt=xy=>xy.slice(0,2).map(x=>x.toFixed(2)).join('，');
const label=r=>[P[r].value,P[r].model].filter(Boolean).join(' · ');
const where=r=>{const p=P[r];return [p.page?'原理图 '+p.page:'',p.xy?({1:'正面',2:'背面'}[p.xy[2]]||'板上')+'，位置 '+fmt(p.xy)+' 毫米':''].filter(Boolean).join('　')};
const V=$('viewer'), L=$('lens'), C=$('canvas'), F=$('search'), M=$('matches'), B=$('detail'), pick=$('layer');
const rs=keys(P), ns=keys(E), has=rs.length>0;
const options=[...(has&&D.mode==='board'?[['board',D.pcb,'板上位置']]:[]), ...D.sheets.filter(s=>rs.some(r=>P[r].page===s)).map(s=>['sheet',s,'原理图简图 · '+s]),...keys(I).map(s=>['photo',s,(D.redrawn?'重绘 · ':'图纸 · ')+s])];
pick.innerHTML=options.map((v,i)=>'<option value="'+i+'">'+esc(v[2])+'</option>').join('');
let active={}, historyStack=[], target=[], full=[], box=[], drag=null, moved=false;
const clip=(x,a,b)=>Math.max(a,Math.min(b,x));
const rect=(x,y,w,h,fill,extra='')=>'<rect x="'+(x-w/2)+'" y="'+(y-h/2)+'" width="'+w+'" height="'+h+'" rx="'+Math.min(w,h)*.15+'" fill="'+fill+'" '+extra+'/>';
const dot=(x,y,r,fill,extra='')=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'" '+extra+'/>';
const textAt=(x,y,size,s,color)=>'<text x="'+x+'" y="'+y+'" fill="'+color+'" font-size="'+size+'" text-anchor="middle" dominant-baseline="central">'+esc(s)+'</text>';
function bounds(a,pad,minSize){
  if(!a.length)return [0,0,100,70];
  let x=Infinity,y=Infinity,u=-Infinity,v=-Infinity;
  for(const pt of a){x=Math.min(x,pt[0]);y=Math.min(y,pt[1]);u=Math.max(u,pt[0]);v=Math.max(v,pt[1])}
  const w=Math.max(u-x+pad*2,minSize),h=Math.max(v-y+pad*2,minSize);
  return [(x+u-w)/2,(y+v-h)/2,w,h]
}
function diagram(board,page,hero=false,overlay=false){
  const loc=board?'xy':'sy', pi=board?3:2, unit=board?1:10, all=[], focus=[];
  const onPage=rs.filter(r=>P[r][loc]&&(board||P[r].page===page));
  let wires='', group='', lit='', tags='';
  const netNames=board?keys(T):keys(S);
  for(const n of netNames){
    const segs=board?T[n]:val(S[n],page,[]);
    const hot=active.n===n;
    if(overlay&&!hot)continue;
    let path='';
    for(const line of segs){
      const [x,y,X,Y]=board?line.slice(1):line;
      all.push([x,y],[X,Y]);if(hot)focus.push([x,y],[X,Y]);
      path+='M'+x+' '+y+'L'+X+' '+Y;
    }
    if(!path)continue;
    const item='<path d="'+path+'" fill="none" stroke="'+(hot?'#ff852c':board?'#39706e':'#98b6ad')+'" stroke-width="'+(hot?.32:hero?.11:.14)*unit+'" stroke-linecap="round" class="hit" data-net="'+esc(n)+'"/>';
    if(hot)lit+=item;else wires+=item
  }
  const boxes=[];
  for(const r of onPage){
    const p=P[r], [x,y]=p[loc], selected=active.r===r||((hero||active.module)&&hi.has(r));
    const pins=Object.entries(p.pins).filter(([,a])=>a[pi]);
    all.push([x,y]);
    const points=pins.map(([,a])=>a[pi]);
    const [bx,by,bw,bh]=bounds(points.length?points:[[x,y]],.45*unit,1.6*unit);
    const cx=bx+bw/2,cy=by+bh/2;
    const color=p.xy?.[2]===2?'#35576a':'#1b494e';
    if(selected&&(!active.p||!p.pins[active.p]?.[pi]))focus.push([x,y],...points);
    if(!overlay){
      group+=rect(cx,cy,bw,bh,board?color:'#f7fbf8','class="hit" stroke="'+(selected?'#ff9442':board?'#84beb5':'#598779')+'" stroke-width="'+(selected?.25:.08)*unit+'"'+attrs(r));
      if(selected)lit+=rect(cx,cy,bw,bh,'none','stroke="#ff9442" pointer-events="none" stroke-width="'+.23*unit+'"');
    }else if(selected)lit+=dot(x,y,1.8*unit,'#ff8d2244','stroke="#ec5411" stroke-width="'+.25*unit+'"');
    boxes.push([r,cx,cy,bw,bh,pins.length,selected]);
    for(const [pn,a] of pins){
      const [u,v,w,h,hole]=a[pi], chosen=selected&&active.p===pn, hot=chosen||!!active.n&&a[0]===active.n;
      all.push([u,v]);
      if(hot)focus.push([u,v]);
      if(overlay&&!hot&&!selected)continue;
      const attr=' class="hit"'+attrs(r,pn);
      const fill=hot?'#ffae35':selected?'#ffda88':board?'#b2d4be':'#488072';
      const mark=board&&w&&h&&!overlay?rect(u,v,w,h,fill,attr):dot(u,v,(overlay?.42:.28)*unit,fill,attr);
      if(hot||selected)lit+=mark;else group+=mark;
      if(hole&&!overlay)group+=dot(u,v,Math.min(w,h)*.18,'#0c2b33','pointer-events="none"');
      if(hot)lit+=dot(u,v,.56*unit,'none','stroke="'+(overlay?'#db3915':'#ff7820')+'" pointer-events="none" stroke-width="'+.16*unit+'"');
    }
  }
  const extent=bounds(all,2.4*unit,12*unit), scale=Math.max(extent[2],extent[3]);
  if(!overlay)for(const [r,x,y,w,h,n,selected] of boxes.sort((a,b)=>a[6]-b[6])){
    let size=Math.min(w/(.67*Math.max(2,r.length)),h*.52,2.6*unit);
    if(hero&&size<scale/55&&!selected)continue;if(hero&&size<scale/90)continue;
    if(!hero&&active.n&&Object.values(P[r].pins).some(pin=>pin[0]===active.n))continue;
    if(!hero&&active.p&&active.r&&!selected&&focus.some(([u,v])=>Math.abs(x-u)<w*.75+unit*2&&Math.abs(y-v)<h*.75+unit*2))continue;
    if(selected&&!hero)size=Math.max(size,unit*.68);
    if(size<.17*unit||!hero&&active.p&&selected&&focus.some(([u,v])=>Math.abs(x-u)<size*(r.length+.5)*.42&&Math.abs(y-v)<size))continue;
    const width=(r.length*.65+.45)*size;
    tags+=rect(x,y,width,size*1.24,selected?'#ffbe56':board?'#143b40':'#edfaf3','pointer-events="none"')+textAt(x,y,size,r,selected?'#37210c':board?'#ecfff6':'#155351');
  }
  return {html:wires+group+lit+tags,extent,focus,unit}
}
function setBox(b,smooth=true){box=b;motion.view(L,b,smooth)}
function grabView(){box=motion.stop(L)||box}
function draw(follow=false){
  grabView();
  const [mode,page]=options[+pick.value];
  const isPhoto=mode==='photo', board=mode==='board'||isPhoto&&page===D.pcb;
  C.style.background=isPhoto?'#ffffff':board?'#0d3037':'#f1f6f3';
  let hint='', html='';
  if(isPhoto){
    const [id,w,h]=I[page]; full=[0,0,w,h];target=active.page===page&&active.crop||full;
    html='<use href="#img'+id+'"/>';
    const transform=val(D.align,page);
    if(transform&&(active.r||active.n)){
      const [x,y,s]=transform, obj=diagram(board,page,false,true);
      if(obj.focus.length){
        html+='<g transform="translate('+x+' '+y+') scale('+s+')">'+obj.html+'</g>';
        target=bounds(obj.focus.map(([u,v])=>[x+s*u,y+s*v]),60,230);
        hint='橙色标记是按坐标估算的位置，请对照图纸。'
      }
    }
    if(!hint)hint='这里显示图纸。'+(has?'切回简图可以点零件和连线。':'')
  }else{
    const obj=diagram(board,page);
    full=obj.extent;html=obj.html;
    target=obj.focus.length?bounds(obj.focus,obj.unit*2.2,obj.unit*9):full;
    hint=(active.r||active.n)&&!obj.focus.length?'这页没有可定位的点。':board?'从正面看，两面叠在一起。点焊盘看脚号。':'简图只标位置和能对上的线，符号细节请看图纸。';
    if(active.n&&board&&!own(T,active.n))hint='这组线只找到焊盘，没读到直线段。';
  }
  $('hint').textContent=(active.r?active.r+(active.p?' · '+active.p+' 脚':'')+'　':active.n?active.n+'　':'')+hint+'　拖动看旁边，滚轮可缩放。';
  L.innerHTML=html;setBox(target,follow);
  if(!follow)motion.enter(L)
}
function go(state,idx=0,back=false,inPlace=false,preview=false){
  const moveCamera=!V.open||!M.hidden||$('quickHits')?.hidden===false;
  const pane=$('preview'), follow=V.open&&pane.open&&!back&&+pick.value===idx;
  if(V.open&&!back)historyStack.push([active,+pick.value,box,pane.open,B.scrollTop]);
  if(historyStack.length>100)historyStack.shift();
  if(!V.open){historyStack=[];V.show()}
  $('back').disabled=!historyStack.length;
  active=state;pick.value=String(Math.max(0,idx));F.value='';M.hidden=true;
  const photo=!!state.page||preview||state.module;
  pane.open=!!photo||(!inPlace&&follow);
  if(pane.open)draw(follow);
  else {motion.stop(L);L.replaceChildren();box=[]}
  describe();
  if(state.choices?.length)B.insertAdjacentHTML('afterbegin','<details class="alternate"><summary>同一位置还有 '+state.choices.length+' 项</summary><div class="chips">'+join(state.choices,inspectKey)+'</div></details>');
  if(tab==='query'&&(!inPlace||back)&&(state.r||state.n)&&!photo)queryFocus(state,moveCamera&&!back);
  motion.enter(B);
}
$('preview').ontoggle=()=>{
 if($('preview').open&&!L.hasChildNodes()&&V.open)draw();
};
function switchPage(mode,page){
  const i=options.findIndex(x=>x[0]===mode&&x[1]===page);
  if(i>=0)go(active,i,false,false,true)
}
function zoom(f,x=box[0]+box[2]/2,y=box[1]+box[3]/2,smooth=true){
  const actual=clip(box[2]*f,full[2]/350,full[2]*3)/box[2];
  setBox([x+(box[0]-x)*actual,y+(box[1]-y)*actual,box[2]*actual,box[3]*actual],smooth)
}
$('minus').onclick=()=>zoom(1.4);$('plus').onclick=()=>zoom(1/1.4);
$('whole').onclick=()=>setBox(full);$('locate').onclick=()=>setBox(target);
$('close').onclick=()=>closeInspector();
$('back').onclick=()=>{if(historyStack.length){const [s,i,b,wasOpen,scroll]=historyStack.pop();go(s,i,true,true,wasOpen);if(wasOpen&&b.length)setBox(b,false);B.scrollTop=scroll}};
pick.onchange=()=>{draw();if(!has){active={page:options[+pick.value][1]};describe()}};
V.addEventListener('close',()=>motion.stop(L));
C.onpointerdown=e=>{
  grabView();
  drag=[e.clientX,e.clientY,...box];moved=false;M.hidden=true;
};
C.onpointermove=e=>{
  if(!drag)return;
  const [x,y,a,b,w,h]=drag;
  if(!moved&&Math.hypot(x-e.clientX,y-e.clientY)<4)return;
  moved=true;
  if(e.buttons)C.setPointerCapture(e.pointerId);
  const scale=Math.max(w/C.clientWidth,h/C.clientHeight);
  setBox([a+(x-e.clientX)*scale,b+(y-e.clientY)*scale,w,h],false)
};
window.addEventListener('pointerup',()=>drag=null);
window.addEventListener('pointercancel',()=>drag=null);
C.addEventListener('wheel',e=>{
  e.preventDefault();grabView();const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(L.getScreenCTM().inverse());
  zoom(e.deltaY<0?.81:1.23,p.x,p.y,false)
},{passive:false});
const pinIndex=rs.flatMap(r=>Object.entries(P[r].pins).map(([pn,a])=>[r,pn,(r+'.'+pn).toLowerCase(),a[0],a[1]]));
const index=[...rs.map(k=>['part',k,[k,label(k),P[k].page,P[k].fp,val(D.explain.parts,k),...Object.values(P[k].pins).map(p=>p[1])].join(' '),label(k)]),
...ns.map(k=>['net',k,[k,...val(A,k,[]),val(D.explain.nets,k),...val(A,k,[]).map(x=>/^([A-K]\d+)$/.test(x)?'P'+x:x)].join(' '),val(A,k,[]).join(' / ')])];
function searchResults(value){
  const q=value.trim().toLowerCase();
  if(!q)return '';
  const hits=index.filter(a=>a[2].toLowerCase().includes(q)).map(a=>[a,a[1].toLowerCase()===q?0:a[1].toLowerCase().startsWith(q)?1:2]).sort((a,b)=>a[1]-b[1]).slice(0,90);
  const pinHits=q.includes('.')?pinIndex.filter(v=>v[2].startsWith(q)).sort((a,b)=>a[2].length-b[2].length).slice(0,30):[];
  const pinRows=pinHits.map(([k,p,,n,desc])=>'<button '+attrs(k,p)+'>'+esc(k)+'.'+esc(p)+'　'+esc(desc)+' <small>'+esc(n||'没标线名')+'</small></button>').join('');
  return pinRows+hits.map(([[type,k,,info]])=>'<button data-'+type+'="'+esc(k)+'">'+(type==='part'?'零件　':'连线　')+esc(k)+' <small>'+esc(info)+'</small></button>').join('')||'<p class="note">这份资料里没找到，试试更短的名字。</p>';
}
function match(){M.innerHTML=searchResults(F.value);M.hidden=!F.value.trim()}
F.oninput=match;F.onclick=match;
F.onkeydown=e=>{if(e.key==='Enter')M.querySelector('button')?.click()};
if(!options.length){options.push(['sheet','','简图']);pick.innerHTML='<option value="0">简图</option>'}
if(has)$('lookup').onclick=()=>showSearch();
else F.parentElement.hidden=true;
document.addEventListener('keydown',e=>{
  if(e.key==='/'&&has&&!$('upload').open&&!['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)){
    e.preventDefault();showSearch()
  }
});
document.addEventListener('click',e=>{
  if(e.target!==F&&!M.contains(e.target))M.hidden=true;
  if(C.contains(e.target)&&moved)return;
  if(e.defaultPrevented)return;
  const el=e.target.closest('[data-part],[data-net],[data-map],[data-page],[data-original],[data-sheet],[data-state]');
  if(!el)return;
  const v=el.dataset;
  if(v.part&&own(P,v.part)){
    const keep=V.open&&options[+pick.value][0]==='sheet'&&options[+pick.value][1]===P[v.part].page;
    go({r:v.part,p:v.pin},keep?+pick.value:(D.mode==='schematic'?Math.max(0,options.findIndex(a=>a[1]===P[v.part].page)):0))
  }else if(v.net&&own(E,v.net))go({n:v.net});
  else if(v.map!==undefined)go({module:true},Math.max(0,options.findIndex(a=>a[0]==='board'||a[0]==='sheet'&&[...hi].some(r=>P[r].page===a[1]))));
  else if(v.page)go({page:v.page,crop:v.box?.split(' ').map(Number)},options.findIndex(a=>a[0]==='photo'&&a[1]===v.page));
  else if(v.original)switchPage('photo',v.original);
  else if(v.sheet)switchPage('sheet',v.sheet);
  else if(v.state!==undefined){
    const parent=el.closest('.tryled');
    parent.querySelectorAll('[data-state]').forEach(b=>{b.classList.toggle('sel',b===el);b.setAttribute('aria-pressed',String(b===el))});
    parent.querySelectorAll('.lampLine').forEach((b,i)=>b.hidden=i!==+v.state)
  }
});
