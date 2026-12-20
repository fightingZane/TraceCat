// Schematic study is page-local. Geometry stays in the EDA coordinate system.
// We transform the image into that same space, avoiding a second fit on resize.
const sheetStudy = (() => {
  const sheets = D.sheets || [];
  const ok = a => a && Number.isFinite(a[0]) && Number.isFinite(a[1]);
  const pinPoints = r => Object.values(P[r].pins).map(v=>v[2]).filter(ok);
  const onPage = (r,page) => own(P,r) && P[r].page===page && (ok(P[r].sy)||pinPoints(r).length);
  const pageParts = (m,page) => m.parts.filter(r=>onPage(r,page));
  const entries = page => mods.map((m,i)=>({m,i,parts:pageParts(m,page)})).filter(x=>x.parts.length);
  const brief = i => mods[i]?.title || '图纸内容';
  const clean = a => [...new Set(a.filter(Boolean))];
  const routeParts = m => (m.trace||[]).filter(v=>v.startsWith('p:')).map(v=>v.slice(2));
  const hasPins = n => own(E,n);
  let pageNo = 0, idx = -1, focused = '', layer = 'auto', missing = false;
  const frame = () => {
    const page=sheets[pageNo], choices=entries(page);
    const selected=choices.find(v=>v.i===idx)||choices.reduce((a,v)=>!a||v.parts.length>a.parts.length?v:a,null);
    idx=selected?.i??-1;
    const parts=selected?.parts || rs.filter(r=>onPage(r,page));
    const m=selected?.m || {nets:[],trace:[],parts};
    const present=new Set(parts);
    const local = new Set(parts.flatMap(linesOf));
    const segs=n=>val(val(S,n,{}),page,[]);
    const tracked = (m.trace||[]).filter(v=>v.startsWith('n:')).map(v=>v.slice(2));
    const main=clean([...tracked,...m.nets]).filter(n=>hasPins(n)&&local.has(n));
    const ranked=clean([...routeParts(m),...parts]).filter(r=>present.has(r));
    const signal = [...local].filter(n=>hasPins(n)&&segs(n).length && !/^(GND|AGND|PGND|VSS|0V)$/i.test(n));
    const localRoutes = clean([...main,...signal.filter(n=>E[n].filter(([r])=>present.has(r)).length>1)]);
    const hot=localRoutes.length?localRoutes:signal.slice(0,8);
    const jumped = sheets.map((p,j)=>j!==pageNo&&pageParts(m,p).length?j:null).filter(j=>j!==null);
    return {page,choices,parts,ranked,m,hot,main,jumped,segs,local};
  };
  function target(i,page,wire){
    const m=mods[i];
    let next=typeof page==='number'?page:sheets.indexOf(page);
    if(!sheets[next]){
      let best=0;
      sheets.forEach((name,j)=>{
        const pp=m?pageParts(m,name):[];
        const n=pp.length+(wire&&pp.some(r=>linesOf(r).includes(wire))?rs.length+1:0);
        if(n>best){best=n;next=j}
      });
    }
    pageNo=sheets[next]?next:0;
    missing=!!m && !sheets.some(s=>pageParts(m,s).length);
    idx=missing?-1:Number(i);
    focused=wire&&!missing&&m&&pageParts(m,sheets[pageNo]).some(r=>linesOf(r).includes(wire))?'n:'+wire:'';
    layer='auto';
  }
  function pageBar(f){
    return '<div class="sh-bar"><b>图纸页</b><div class="sh-pages">'+join(sheets,(p,i)=>
      '<button data-sh-page="'+i+'" aria-pressed="'+(i===pageNo)+'"><span>'+number(i)+'</span>'+esc(p)+'</button>')+
      '</div><small>'+rs.filter(r=>onPage(r,f.page)).length+' 个零件 · '+keys(S).filter(n=>f.segs(n).length).length+' 组有线段的网络</small></div>'+
      (f.choices.length?'<div class="sh-bar sh-functions"><b>看功能</b><div class="sh-pages">'+join(f.choices,({i})=>
        '<button data-sh-mod="'+i+'" title="'+esc(mods[i].title)+'" aria-pressed="'+(idx===i)+'">'+esc(brief(i))+'</button>')+'</div></div>':'');
  }
  function spot(t,k){
    return '<button class="sh-spot '+(t==='p'?'forPart':'forNet')+'" data-sh-spot="'+t+':'+esc(k)+'" title="在原理图中定位 '+esc(k)+'">'+esc(k)+'</button>';
  }
  function detail(f){
    const {page,m,ranked,main,parts,jumped}=f;
    if(idx<0)return '<h3>本页未匹配到功能模块</h3><p>可放大图纸查看，缺少连接记录的部分无法自动关联。</p>';
    const onThisPage=tok=>tok[0]==='p'?parts.includes(tok.slice(2)):f.local.has(tok.slice(2))&&hasPins(tok.slice(2));
    // Never join two separated trace fragments into an invented connection.
    const runs=[[]];
    for(const t of (m.trace||[])){if(onThisPage(t))runs[runs.length-1].push(t);else if(runs[runs.length-1].length)runs.push([])}
    let route=runs.sort((a,b)=>b.length-a.length)[0];
    if(route.length<2){
      const n=main[0]||f.hot[0];
      const rr=ranked.filter(r=>linesOf(r).includes(n));
      route=n&&rr.length?['p:'+rr[0],'n:'+n,...(rr.length>1?['p:'+rr[1]]:[])]:[];
    }
    const text=m.how;
    const hasPCB=!schematic&&parts.some(r=>P[r].xy);
    const cross=jumped.length?'<div class="sh-cross"><small>这个功能还出现在</small>'+join(jumped,j=>
        '<button data-sh-cross="'+j+'">'+esc(sheets[j])+' ↗</button>')+'</div>':'';
    const nets=clean([...main,...f.hot]).filter(n=>hasPins(n));
    return '<div class="sh-intro"><div class="eyebrow">模块 '+number(idx)+'　·　'+esc(m.confidence||'推断')+'</div>'+
      '<h3>'+esc(m.title)+'</h3><p>'+esc(m.purpose)+'</p></div>'+
      '<div class="sh-directions"><div><b>输入</b>'+esc(m.input)+'</div><div><b>输出</b>'+esc(m.output)+'</div></div>'+
      '<h4>这页怎么看？</h4><p>'+esc(text)+'</p>'+
      (route.length?'<h4>在图上逐个定位</h4><div class="sh-route">'+route.map(t=>spot(t[0],t.slice(2))).join('<i>›</i>')+'</div><small>按顺序点亮。顺序表示读图步骤，不代表电流方向。</small>':'')+
      (hasPCB?'<button class="primary sh-wide" data-mod="'+idx+'">回到 PCB 对照这个模块 ↗</button>':'<div class="alert">这一页没有可对应的 PCB 位置。仅按图上的连线讲解。</div>')+
      cross+'<h4>本页器件 <small>'+parts.length+' 个</small></h4>'+
      '<div class="sh-parts">'+join(ranked.slice(0,3),r=>'<div>'+ref(r)+'<p>'+esc(partText(r))+'</p></div>')+'</div>'+
      (ranked.length>3?panelFold('其余器件',ranked.length-3,partRows(ranked.slice(3))):'')+
      (nets.length?'<h4>相关网络</h4>'+chipGroup(nets,net):'')+
      (m.check?'<div class="note"><b>自己查一查</b>　'+esc(m.check)+'</div>':'');
  }
  function html(){
    if(!sheets.length)return '<div class="note">当前板图没有可匹配的原理图页。可以从功能导览和焊盘网络开始查。</div>';
    const f=frame();
    const miss=rs.filter(r=>!P[r].sy && P[r].xy);
    return '<section id="sheetStudy">'+(missing?'<div class="alert">所选模块没有配对的图纸，以下显示可核对的其他模块。</div>':'')+
      pageBar(f)+'<div class="sh-work"><div class="sh-board">'+
      '<div class="sh-tools"><button data-sh-tool="minus" aria-label="缩小">−</button><button data-sh-tool="plus" aria-label="放大">＋</button>'+
      '<button data-sh-tool="fit">整页</button><button data-sh-tool="focus">看本段</button><span class="push"></span>'+
      (own(I,f.page)&&D.align?.[f.page]?'<button data-sh-tool="layer">'+(layer==='simple'?'看图纸':'看简图')+'</button>':'')+
      '<button data-sh-tool="highlight" aria-pressed="true">高亮</button><button data-sh-tool="expand" title="放大工作区">放大图纸 ↗</button></div>'+
      '<div class="sh-canvas"><svg id="shDrawing" tabindex="0" aria-label="原理图，可拖动和缩放"></svg></div>'+
      '<div class="sh-caption"><span class="sh-dot"></span>本段器件 <span class="sh-dot sh-orange"></span>关键连线 <span class="push"></span><small id="shSource"></small></div>'+
      '<div id="shInspect"></div></div><aside class="sh-detail">'+detail(f)+'</aside></div>'+
      (miss.length?'<details class="sh-missing"><summary>'+miss.length+' 个板上零件未匹配原理图，已排除在本页定位之外</summary>'+chipGroup(miss,ref)+'</details>':'')+
      '</section>';
  }
  function paint(root,f){
    const svg=root.querySelector('#shDrawing');
    const {page,parts,ranked,main,hot,segs}=f;
    const transform=val(D.align||{},page);
    const photo=layer!=='simple'&&own(I,page)&&ok(transform)&&transform[2]>0;
    const pgParts=rs.filter(r=>onPage(r,page));
    const pgNets=keys(S).filter(n=>segs(n).length);
    const selected=new Set(parts);
    const pickedNet=focused.startsWith('n:')?focused.slice(2):'';
    const pickedRef=focused.startsWith('p:')?focused.slice(2):'';
    const selectedNets=new Set(pickedNet?[pickedNet]:pickedRef?linesOf(pickedRef).filter(n=>!/^(GND|VSS|AGND|PGND)$/i.test(n)):hot);
    const all=[], group=[], zoomTo=[];
    let picture='', base='', wires='', outline='', pins='', hits='';
    const path=(points,cls,token='')=>'<path d="'+points+'" class="'+cls+'" vector-effect="non-scaling-stroke"'+(token?' data-sh-spot="n:'+esc(token)+'"><title>'+esc(token)+'</title></path>':'/>');
    if(photo){
      const [id,w,h]=I[page], [tx,ty,scale]=transform;
      picture='<use href="#img'+id+'" transform="scale('+(1/scale)+') translate('+(-tx)+' '+(-ty)+')" pointer-events="none"/>';
      all.push([-tx/scale,-ty/scale],[(w-tx)/scale,(h-ty)/scale]);
    }
    for(const n of pgNets){
      const light=selectedNets.has(n);
      let line='';
      for(const [x,y,X,Y] of segs(n)){
        if(![x,y,X,Y].every(Number.isFinite))continue;
        if(!photo)all.push([x,y],[X,Y]);
        if(pickedNet===n)zoomTo.push([x,y],[X,Y]);
        line+='M'+x+' '+y+'L'+X+' '+Y;
      }
      if(!line)continue;
      if(!photo)base+=path(line,'sh-stroke');
      if(light)wires+=path(line,'sh-light sh-wire'+(pickedNet===n?' chosen':''));
      if(hasPins(n))hits+=path(line,'sh-target sh-curve',n);
    }
    const order=pgParts.map(r=>{
      const points=pinPoints(r);if(ok(P[r].sy))points.push(P[r].sy);
      return {r,points,box:bounds(points,5,18)};
    }).sort((a,b)=>b.box[2]*b.box[3]-a.box[2]*a.box[3]);
    for(const {r,points,box:[x,y,w,h]} of order){
      const cx=x+w/2,cy=y+h/2, member=selected.has(r);
      if(!photo)all.push([x,y],[x+w,y+h]);
      if(member)group.push([x,y],[x+w,y+h]);
      if(r===pickedRef)zoomTo.push([x,y],[x+w,y+h]);
      let linked=false, localPins='';
      for(const [pn,v] of Object.entries(P[r].pins)){
        const at=v[2];if(!ok(at))continue;
        const [u,z]=at, found=selectedNets.has(v[0]);
        if(pickedNet && pickedNet===v[0]){linked=true;zoomTo.push(at)}
        if(!photo) localPins+=dot(u,z,1.6,'#376960');
        if(found && (member||pickedNet||pickedRef))pins+=dot(u,z,2.3,'#f47a14','class="sh-light" stroke="#a44700" stroke-width="0.6"');
      }
      if(!photo)base+=rect(cx,cy,w,h,'#f8fcfa','stroke="#7c9a92" stroke-width=".8"')+textAt(cx,cy,Math.min(9,w/(r.length*.66+1)),r,'#153835')+localPins;
      if((!focused&&member)||linked||r===pickedRef){
        const strong=r===pickedRef||(!focused&&ranked[0]===r);
        outline+=rect(cx,cy,w,h,'#14c29a15','class="sh-light sh-border'+(strong?' chosen':'')+'" vector-effect="non-scaling-stroke"');
      }
      hits+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" class="sh-target sh-symbol" data-sh-spot="p:'+esc(r)+'"><title>'+esc(r)+' · '+esc(label(r))+'</title></rect>';
    }
    svg.innerHTML=picture+base+'<g pointer-events="none">'+outline+wires+pins+'</g>'+hits;
    const full=bounds(all,photo?0:20,30);
    const focusedBox=zoomTo.length?bounds(zoomTo,36,160):group.length?bounds(group,33,180):full;
    root.querySelector('#shSource').textContent=(photo?(D.redrawn?'坐标重绘':'工程预览 · 位置近似'):'位置简图')+' · 拖动平移，滚轮缩放';
    const inspect=root.querySelector('#shInspect');
    if(pickedRef){
      const nets=linesOf(pickedRef).filter(hasPins);
      inspect.innerHTML='<div class="sh-selection">'+ref(pickedRef)+'<b>'+esc(label(pickedRef))+'</b><button data-sh-tool="focus">返回本段</button></div><p>'+esc(partText(pickedRef))+'</p><div class="sh-route">'+join(nets.slice(0,7),n=>spot('n',n))+(nets.length>7?'<small>点绿色位号查全部引脚</small>':'')+'</div>';
    }else if(pickedNet){
      const ends=(val(E,pickedNet,[])).filter(([r])=>onPage(r,page));
      inspect.innerHTML='<div class="sh-selection">'+net(pickedNet)+'<b>本页 '+ends.length+' 个引脚</b><button data-sh-tool="focus">返回本段</button></div><p>'+esc(val(D.explain.nets,pickedNet)||'点蓝色线名查看这组连接的全部端点。')+'</p>'+
      (segs(pickedNet).length?'':'<small>未找到独立线段，只标出能定位的端点。</small>')+
      '<div class="sh-route">'+join(ends.slice(0,8),([r,p])=>ref(r,p))+(ends.length>8?'<small>点蓝色线名查全部端点</small>':'')+'</div>';
    }else{
      inspect.innerHTML='<span>点图上的器件或导线可单独定位，再点位号或线名查详情。'+(!hot.some(n=>segs(n).length)?' 这段未找到可高亮的导线，请对照引脚表。':'')+'</span>';
    }
    root.querySelectorAll('.sh-spot').forEach(el=>el.classList.toggle('sel',el.dataset.shSpot===focused));
    return {full,focusedBox};
  }
  function mount(){
    const root=$('sheetStudy');if(!root)return;
    const events=new AbortController();
    const listen=(el,name,fn,extra={})=>el.addEventListener(name,fn,{signal:events.signal,...extra});
    let svg,frameData,view,limits,down=null,dragged=false,wide=false;
    function set(b,smooth=true){view=b;motion.view(svg,b,smooth)}
    function takeOver(){view=motion.stop(svg)||view}
    function size(factor,point=null){
      const [x,y,w,h]=view;
      const pt=point||{x:x+w/2,y:y+h/2};
      const k=clip(w*factor,limits.full[2]/160,limits.full[2]*3)/w;
      set([pt.x+(x-pt.x)*k,pt.y+(y-pt.y)*k,w*k,h*k],!point);
    }
    function draw(recenter=true){
      takeOver();
      limits=paint(root,frameData);
      motion.enter($('shInspect'));
      const back=root.querySelector('.sh-wide[data-mod]');
      if(back){
        const match=focused.startsWith('n:')&&frameData.m.trace.includes(focused);
        back.dataset.returnNet=match?focused.slice(2):'';
        back.textContent=match?'在 PCB 上追 '+focused.slice(2)+' ↗':'回到 PCB 对照这个模块 ↗';
      }
      if(recenter)set(limits.focusedBox);
      svg.classList.remove('sh-hide');
      root.querySelector('[data-sh-tool="highlight"]').setAttribute('aria-pressed','true');
    }
    function show(redraw=true){
      const samePage=redraw&&frameData?.page===sheets[pageNo];
      if(redraw){
        takeOver();
        const t=document.createElement('template');t.innerHTML=html();
        root.replaceChildren(...t.content.firstElementChild.childNodes);
      }
      frameData=frame();
      svg=root.querySelector('#shDrawing');
      if(samePage&&view)set(view,false);
      draw();
      if(redraw){motion.enter(root.querySelector('.sh-detail'));if(!samePage)motion.enter(svg)}
      const current=root.querySelectorAll('.sh-pages [aria-pressed=true]');
      for(const button of current){
        const rail=button.parentElement;
        rail.scrollLeft=Math.max(0,button.getBoundingClientRect().left-rail.getBoundingClientRect().left-30);
      }
    }
    function expand(enabled){
      wide=enabled;root.classList.toggle('sh-full',wide);
      root.querySelector('[data-sh-tool="expand"]').textContent=wide?'收起图纸 ×':'放大图纸 ↗';
    }
    show(false);
    listen(root,'click',e=>{
      const b=e.target.closest('[data-sh-page],[data-sh-mod],[data-sh-tool],[data-sh-spot],[data-sh-cross]');
      if(!b || (svg.contains(b)&&dragged))return;
      const a=b.dataset;
      if('shPage' in a||'shMod' in a||'shCross' in a){
        closeInspector();
        if('shPage' in a){pageNo=+a.shPage;idx=-1}
        if('shMod' in a)idx=+a.shMod;
        if('shCross' in a)pageNo=+a.shCross;
        focused='';missing=false;show();return;
      }
      if('shSpot' in a){
        if(svg.contains(b)){
          const value=a.shSpot.slice(2),previous=focused;
          focused=a.shSpot;draw(false);
          openInspector(a.shSpot.startsWith('p:')?{r:value}:{n:value},[],()=>{
            if(root.isConnected){focused=previous;draw(false)}
          });
        }else{closeInspector();focused=a.shSpot;draw()}
        return;
      }
      switch(a.shTool){
        case 'minus':size(1.4);break;
        case 'plus':size(1/1.4);break;
        case 'fit':set(limits.full);break;
        case 'focus':closeInspector();focused='';draw();break;
        case 'expand':expand(!wide);break;
        case 'layer':layer=layer==='simple'?'auto':'simple';b.textContent=layer==='simple'?'看图纸':'看简图';draw(false);break;
        case 'highlight':b.setAttribute('aria-pressed',String(!svg.classList.toggle('sh-hide')));break;
      }
    });
    listen(root,'wheel',e=>{
      if(!svg.contains(e.target))return;
      e.preventDefault();
      takeOver();
      const mat=svg.getScreenCTM();
      if(mat)size(e.deltaY>0?1.2:1/1.2,new DOMPoint(e.clientX,e.clientY).matrixTransform(mat.inverse()));
    },{passive:false});
    listen(root,'pointerdown',e=>{
      if(!svg.contains(e.target)||e.button!==0)return;
      takeOver();dragged=false;down={x:e.clientX,y:e.clientY,b:view,id:e.pointerId};
    });
    listen(root,'pointermove',e=>{
      if(!down||e.pointerId!==down.id)return;
      const dx=down.x-e.clientX,dy=down.y-e.clientY;
      if(!dragged&&Math.hypot(dx,dy)<4)return;
      dragged=true;if(e.buttons)svg.setPointerCapture(e.pointerId);
      const [x,y,w,h]=down.b,scale=Math.max(w/svg.clientWidth,h/svg.clientHeight);
      set([x+dx*scale,y+dy*scale,w,h],false);
    });
    for(const ev of ['pointerup','pointercancel'])listen(window,ev,()=>down=null);
    listen(document,'keydown',e=>{
      if(V.open||$('upload').open)return;
      if(e.key==='Escape'&&wide)expand(false);
      if(e.target===svg&&['+','=','-','0'].includes(e.key)){
        e.preventDefault();if(e.key==='0')set(limits.full);else size(e.key==='-'?1.4:1/1.4);
      }
    });
    return ()=>{motion.stop(svg);events.abort()};
  }
  return {html,mount,target,selection:()=>({page:sheets[pageNo],index:idx,focused})};
})();
function sheetLesson(){return sheetStudy.html()}
function mountSheetLesson(){return sheetStudy.mount()}
function setSheetTarget(index,page,wire){sheetStudy.target(index,page,wire)}
