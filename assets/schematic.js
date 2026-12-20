// A region belongs to one schematic page. Modules enter only when crossing to/from PCB.
const sheetStudy = (() => {
  const sheets = D.sheets || [];
  const ok = a => a && Number.isFinite(a[0]) && Number.isFinite(a[1]);
  const unique = items => [...new Set(items.filter(Boolean))];
  const pinPoints = r => Object.values(P[r].pins).map(v=>v[2]).filter(ok);
  const onPage = (r,page) => own(P,r) && P[r].page===page && (ok(P[r].sy)||pinPoints(r).length);
  const hasPins = n => own(E,n);
  const pages = new Map();
  const palette = ['#087969','#326ab8','#975a14','#7355aa','#a63c66','#326e90'];
  const tint = i => palette[i % palette.length];
  let pageIndex=true, pageNo=0, regionNo=0, focused='', layer='auto', missing=false, origin=-1;

  function regions(page){
    if(pages.has(page))return pages.get(page);
    const choices=[];
    for(const data of val(D.regions||{},page,[])){
      const parts=unique(data.parts).filter(r=>onPage(r,page));
      if(parts.length)choices.push({...data,parts});
    }
    if(!choices.length){
      const parts=rs.filter(r=>onPage(r,page));
      if(parts.length)choices.push({
        title:page,parts,nets:[],source:'整页',
        purpose:'本页有 '+parts.length+' 个可定位的元件，未读到可靠的分区。',
        how:'从图纸中的器件和引脚查看它们的接线。'
      });
    }
    pages.set(page,choices);
    return choices;
  }

  function counterpart(){
    const region=regions(sheets[pageNo])[regionNo];
    if(!region)return -1;
    const parts=new Set(region.parts);
    const picked=focused.startsWith('p:')?focused.slice(2):'';
    const wire=focused.startsWith('n:')?focused.slice(2):'';
    let best=0,index=-1;
    mods.forEach((m,i)=>{
      const count=m.parts.filter(r=>parts.has(r)).length;
      if(!count)return;
      const score=count + (origin===i?rs.length:0) +
        (m.parts.includes(picked)||wire&&m.trace?.includes('n:'+wire)?2*rs.length:0);
      if(score>best){best=score;index=i}
    });
    return index;
  }

  // Preserve the incoming net if that module has a matching endpoint on this page.
  function target(i,page,wire){
    const allowed=typeof page==='number'?page:sheets.indexOf(page);
    const src=mods[i], group=new Set(src?.parts||[]);
    const refs=new Set((val(E,wire,[])).map(row=>row[0]));
    pageIndex=false;
    pageNo=sheets[allowed]?allowed:0;regionNo=0;focused='';origin=i;
    let best=0;
    sheets.forEach((p,j)=>{
      if(sheets[allowed]&&allowed!==j)return;
      regions(p).forEach((region,k)=>{
        const shared=region.parts.filter(r=>group.has(r));
        if(!shared.length)return;
        const hits=shared.filter(r=>refs.has(r)).length;
        const score=shared.length+hits*(rs.length+1);
        if(score>best){
          best=score;pageNo=j;regionNo=k;focused=hits?'n:'+wire:'';
        }
      });
    });
    missing=!!src&&!best;
  }

  function html(){
    if(!sheets.length)return '<div class="note">当前工程没有可匹配的原理图页。</div>';
    const tool=(name,title,label=title)=>'<button data-sh-tool="'+name+'" title="'+title+'" aria-label="'+title+'">'+label+'</button>';
    return '<section id="sheetStudy"><div class="sh-board">'+
      '<div class="sh-toolbar"><div class="sh-pages" role="group" aria-label="图纸页">'+
        join(sheets,(p,i)=>'<button data-sh-page="'+i+'" title="'+esc(p)+'"><span>'+number(i)+'</span>'+esc(p)+'</button>')+
      '</div><div class="sh-tools">'+
        '<select id="shRegion" aria-label="本页分区"></select>'+
        tool('minus','缩小','−')+tool('plus','放大','＋')+tool('fit','整页')+tool('focus','本区')+
        '<button class="sh-extra" aria-label="图纸显示设置" aria-expanded="false" data-sh-tool="options">•••</button>'+
        '<div class="sh-extra-panel">'+tool('layer','看简图')+tool('highlight','高亮')+tool('expand','专注看图')+'</div>'+
      '</div></div>'+
      '<div class="sh-canvas"><svg id="shDrawing" tabindex="0" aria-label="原理图，可点选器件、引脚和导线，拖动平移，滚轮缩放"></svg>'+
        '<div id="shPins"></div><div id="shStatus" role="status" hidden></div></div>'+
    '</div></section>';
  }

  const pathOf = lines => join(lines,([x,y,u,z])=>'M'+x+' '+y+'L'+u+' '+z);
  const stroke = d => 'd="'+d+'" vector-effect="non-scaling-stroke"';
  const corners = ([x,y,w,h])=>[[x,y],[x+w,y+h]];
  const ring = ([x,y,w,h],cls)=>rect(x+w/2,y+h/2,w,h,'transparent','class="'+cls+'" vector-effect="non-scaling-stroke"');

  // Keep the paper and hit targets mounted while moving between regions.
  function prepare(svg,page){
    const transform=val(D.align||{},page);
    const canShow=own(I,page)&&ok(transform)&&transform[2]>0;
    const photo=layer!=='simple'&&canShow;
    const all=[], boxes=new Map(), wires=new Map(), pads=[];
    let picture='', base='', hits='', pinHits='';
    if(photo){
      const [id,w,h]=I[page], [tx,ty,scale]=transform;
      picture='<use href="#img'+id+'" transform="scale('+(1/scale)+') translate('+(-tx)+' '+(-ty)+')" pointer-events="none"/>';
      all.push([-tx/scale,-ty/scale],[(w-tx)/scale,(h-ty)/scale]);
    }
    for(const n of keys(S)){
      const segs=val(S[n],page,[]).filter(([x,y,u,z])=>[x,y,u,z].every(Number.isFinite)&&(x!==u||y!==z));
      if(!segs.length)continue;
      const d=pathOf(segs);
      wires.set(n,{segs,d});
      if(!photo){
        for(const [x,y,u,z] of segs)all.push([x,y],[u,z]);
        base+='<path class="sh-stroke" '+stroke(d)+'/>';
      }
      if(hasPins(n))hits+='<path class="sh-curve" '+stroke(d)+' data-sh-spot="n:'+esc(n)+'"><title>'+esc(n)+'</title></path>';
    }
    const order=rs.filter(r=>onPage(r,page)).map(r=>{
      const points=pinPoints(r);
      if(ok(P[r].sy))points.push(P[r].sy);
      return [r,bounds(points,5,18)];
    }).sort(([,a],[,b])=>b[2]*b[3]-a[2]*a[3]);
    for(const [r,box] of order){
      const [x,y,w,h]=box;
      boxes.set(r,box);
      if(!photo){
        all.push(...corners(box));
        base+=rect(x+w/2,y+h/2,w,h,'#f8fcfa','stroke="#7c9a92" stroke-width=".8"')+
          textAt(x+w/2,y+h/2,Math.min(9,w/(r.length*.66+1)),r,'#153835');
      }
      hits+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" class="sh-symbol" data-sh-spot="p:'+esc(r)+'"><title>'+esc(r)+' · '+esc(label(r))+'</title></rect>';
      for(const [pin,[n,,point]] of Object.entries(P[r].pins)){
        if(!ok(point))continue;
        const [u,z]=point;
        pads.push({r,pin,n,point});
        if(!photo)base+=dot(u,z,1.6,'#376960');
        pinHits+='<circle cx="'+u+'" cy="'+z+'" r="3.2" class="sh-pin" data-sh-spot="p:'+esc(r)+'" data-sh-pin="'+esc(pin)+'"><title>'+esc(r+'.'+pin+'  '+(n||''))+'</title></circle>';
      }
    }
    const choices=regions(page).map((region,i)=>{
      const area=bounds(region.parts.flatMap(r=>corners(boxes.get(r))),13,38);
      return {...region,i,area};
    });
    svg.innerHTML=picture+base+'<g id="shLights" pointer-events="none"></g><g id="shPick" pointer-events="none"></g>'+hits+pinHits;
    return {page,boxes,wires,pads,choices,canShow,photo,full:bounds(all,photo?0:20,30)};
  }

  // A label such as +5V can recur many times. Follow only recorded segments
  // connected to pins here, then crop the highlight to this local drawing.
  function nearby(lines,pins,box){
    const [x,y,w,h]=box;
    const edges=lines.filter(([a,b,c,d])=>Math.min(a,c)<=x+w&&Math.max(a,c)>=x&&Math.min(b,d)<=y+h&&Math.max(b,d)>=y);
    const touches=([a,b,c,d],[u,v])=>{
      const s=c-a,t=d-b,k=clip(((u-a)*s+(v-b)*t)/(s*s+t*t),0,1);
      return Math.hypot(u-a-k*s,v-b-k*t)<.15;
    };
    const points=pins.slice(), result=[];
    while(points.length&&edges.length){
      const p=points.pop();
      for(let i=edges.length-1;i>=0;i--){
        if(!touches(edges[i],p))continue;
        const [line]=edges.splice(i,1);
        result.push(line);
        points.push(line.slice(0,2),line.slice(2,4));
      }
    }
    return result;
  }

  function highlight(scene,region){
    const {parts,area}=region, members=new Set(parts);
    const wire=focused.startsWith('n:')?focused.slice(2):'';
    const part=focused.startsWith('p:')?focused.slice(2):'';
    const local=scene.pads.filter(p=>members.has(p.r)&&p.n);
    const preferred=unique([wire,...region.nets]).filter(n=>hasPins(n)&&local.some(p=>p.n===n));
    const names=preferred.length?preferred:unique(local.map(p=>p.n)).filter(hasPins);
    const selected=new Set(wire?[wire]:part?linesOf(part):names);
    const [x,y,w,h]=area, frame=[x-20,y-20,w+40,h+40];
    let ink='',marks='';
    for(const n of selected){
      const trace=scene.wires.get(n);
      if(!trace)continue;
      const lines=nearby(trace.segs,local.filter(p=>p.n===n).map(p=>p.point),frame);
      if(lines.length)ink+='<path class="sh-wire" data-sh-wire="'+esc(n)+'" '+stroke(pathOf(lines))+'/>';
    }
    const ends=local.filter(p=>selected.has(p.n));
    for(const p of ends)marks+=dot(...p.point.slice(0,2),2,'#fc8621','stroke="#954404" stroke-width=".5"');
    const linked=unique(ends.map(p=>p.r));
    const anchor=part||(wire?parts.find(r=>linked.includes(r)):null)||parts[0];
    const lit=join(parts,r=>ring(scene.boxes.get(r),'sh-border'+(anchor===r||wire&&linked.includes(r)?' chosen':'')));
    const [sx,sy,sw,sh]=scene.full;
    // Keep the complete sheet available for context. The clear area follows the
    // whole group, not an isolated symbol or a far-away branch with the same name.
    const veil='<path class="sh-veil" fill-rule="evenodd" d="M'+(sx-150)+' '+(sy-150)+'h'+(sw+300)+'v'+(sh+300)+'h'+(-sw-300)+'z'+
      'M'+(x-24)+' '+(y-18)+'h'+(w+53)+'v'+(h+36)+'h'+(-w-53)+'z"/>';
    $('shLights').innerHTML=veil+'<defs><clipPath id="shCrop"><rect x="'+frame[0]+'" y="'+frame[1]+'" width="'+frame[2]+'" height="'+frame[3]+'"/></clipPath></defs>'+
      lit+'<g clip-path="url(#shCrop)">'+ink+'</g>'+marks;
    const points=part?corners(scene.boxes.get(part)):wire?linked.flatMap(r=>corners(scene.boxes.get(r))):[];
    return {anchor,names,hasWires:!!ink,box:bounds(points.length?points:corners(area),34,160)};
  }

  function details(scene,region,data){
    const spot=(type,key)=>'<button class="chip'+(type==='n'?' net':'')+'" data-sh-spot="'+type+':'+esc(key)+'">'+esc(key)+'</button>';
    const related=unique(region.parts.flatMap(linesOf)).filter(hasPins);
    const networks=unique([...data.names,...related]);
    function chips(items,type,count,label){
      const group=list=>'<div class="sh-route">'+join(list,k=>spot(type,k))+'</div>';
      return group(items.slice(0,count))+(items.length<=count?'':'<details><summary>其余 '+(items.length-count)+' '+label+'</summary>'+group(items.slice(count))+'</details>');
    }
    const links=sheets.flatMap((p,i)=>p===scene.page?[]:data.names.filter(n=>val(E,n,[]).some(([r])=>onPage(r,p))).map(n=>[i,n]));
    const link=counterpart();
    const back=!schematic&&link>=0&&region.parts.some(r=>P[r].xy);
    return '<div class="sh-principle">'+
      (region.how?'<p>'+esc(region.how)+'</p>':'')+
      (region.check?'<b>看图验证</b><p>'+esc(region.check)+'</p>':'')+
      '<b>本区器件</b>'+chips(region.parts,'p',10,'个器件')+
      (networks.length?'<b>相连网络</b>'+chips(networks,'n',Math.min(8,data.names.length||6),'条网络'):'')+
      (!data.hasWires?'<p>没有匹配到本区导线，只标出可定位的器件和引脚。</p>':'')+
      (links.length?'<b>同名线还出现在哪页</b><div class="sh-route">'+join(links,([i,wire])=>
        '<button class="chip net" data-sh-cross="'+i+'" data-sh-wire="'+esc(wire)+'">'+esc(sheets[i])+' · '+esc(wire)+' ↗</button>'
      )+'</div>':'')+
      (back&&!focused?'<button class="sh-wide" data-mod="'+link+'">在 PCB 上看相关电路 ↗</button>':'')+
      '<small>'+esc(region.source)+(scene.photo?(D.redrawn?' · 图纸重绘':' · 原图位置近似'):' · 位置简图')+'</small></div>';
  }
  function mount(){
    const root=$('sheetStudy');if(!root)return;
    const events=new AbortController();
    const listen=(el,name,fn,extra={})=>el.addEventListener(name,fn,{signal:events.signal,...extra});
    const svg=$('shDrawing'), canvas=svg.parentElement, picker=$('shRegion'), badges=$('shPins'), status=$('shStatus');
    const tool=name=>root.querySelector('[data-sh-tool="'+name+'"]');
    let scene,view,down=null,dragged=false,wide=false,overview=false,automatic=true,detail=null;
    let lastWidth=canvas.clientWidth,lastHeight=canvas.clientHeight;
    const current=()=>scene.choices[regionNo];
    const g=guideOverlay(canvas,{
      prev:()=>choose(regionNo-1),next:()=>choose(regionNo+1),focus:()=>choose(regionNo),
      all:()=>whole(),label:'分区'
    });

    function position(){
      if(!overview){g.place();return}
      const mat=svg.getScreenCTM();
      if(!mat)return;
      const outer=canvas.getBoundingClientRect(), taken=[];
      const mobile=outer.width<690;
      for(const b of badges.children){
        const [x,y,w,h]=scene.choices[+b.dataset.shJump].area;
        const {x:cx,y:cy}=new DOMPoint(x,y).matrixTransform(mat);
        b.hidden=cx+w*mat.a<outer.left||cx>outer.right||cy+h*mat.d<outer.top||cy>outer.bottom;
        if(b.hidden)continue;
        let left=cx-outer.left,top=cy-outer.top-b.offsetHeight+3;
        const width=b.offsetWidth, height=b.offsetHeight;
        left=clip(left,3,outer.width-width-3);
        top=clip(top,3,outer.height-height-3);
        for(let attempt=0;attempt<8&&taken.some(box=>Math.abs(box[0]-left)<(mobile?30:Math.max(width,box[2]))&&Math.abs(box[1]-top)<height+3);attempt++)
          top=clip(top+(height+4),3,outer.height-height-3);
        taken.push([left,top,width]);
        b.style.translate=left+'px '+top+'px';
      }
    }
    function set(box,smooth=true){
      view=box;
      motion.view(svg,box,smooth,position);
    }
    function takeOver(){
      view=motion.stop(svg)||view;
      position();
    }
    function resize(){
      if(!scene||(lastWidth===canvas.clientWidth&&lastHeight===canvas.clientHeight))return;
      lastWidth=canvas.clientWidth;lastHeight=canvas.clientHeight;
      if(automatic)set(overview?scene.full:g.fit(svg,detail.box),false);
      else position();
    }
    function size(factor,point=null){
      automatic=false;
      const [x,y,w,h]=view;
      const pt=point||{x:x+w/2,y:y+h/2};
      const k=clip(w*factor,scene.full[2]/160,scene.full[2]*3)/w;
      set([pt.x+(x-pt.x)*k,pt.y+(y-pt.y)*k,w*k,h*k],!point);
    }
    function anchor(){
      const mat=svg.getScreenCTM();
      const box=scene.boxes.get(detail.anchor);
      if(!box||!mat)return [];
      const [x,y,w,h]=box;
      const pos=canvas.clientWidth<790?new DOMPoint(x+w*.3,y+h):new DOMPoint(x+Math.min(w*.08,4),y);
      const p=pos.matrixTransform(mat);
      return [p.x,p.y];
    }
    function statusLine(){
      let text='';
      if(!scene.choices.length)text='本页没有可定位的器件，可查看整页。';
      else if(missing)text='该模块没有对应图纸，现按本页分区展示。';
      else if(focused){
        const back=counterpart(), wire=focused.slice(2);
        text='<span id="shInspect"><span class="sh-selection">'+net(wire)+'</span></span>'+
          '<button data-sh-tool="clear">返回分区</button>'+
          (back>=0&&!schematic?'<button class="sh-wide" data-mod="'+back+'" data-return-net="'+esc(wire)+'">回到 PCB ↗</button>':'');
      }
      status.innerHTML=text;status.hidden=!text;
    }
    function whole(smooth=true){
      pageIndex=true;closeInspector();overview=true;automatic=true;focused='';g.hide();
      picker.value='-1';badges.hidden=false;
      $('shLights').innerHTML=join(scene.choices,({i,area:[x,y,w,h]})=>
        '<rect class="sh-area" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" stroke="'+tint(i)+'" fill="'+tint(i)+'" vector-effect="non-scaling-stroke"/>');
      badges.innerHTML=join(scene.choices,({i,title})=>
        '<button data-sh-jump="'+i+'" title="'+esc(title)+'" aria-label="'+esc(title)+'" style="--zone:'+tint(i)+'">'+
        '<b>'+number(i)+'</b><span>'+esc(title)+'</span></button>');
      statusLine();
      set(scene.full,smooth);
    }
    function focus(smooth=true){
      if(!current()){whole(smooth);return}
      pageIndex=false;automatic=true;overview=false;badges.hidden=true;
      const section=current();
      detail=highlight(scene,section);
      picker.value=String(regionNo);
      statusLine();
      g.show({
        index:regionNo,total:scene.choices.length,title:section.title,
        summary:section.purpose,detail:details(scene,section,detail),anchor,
        color:tint(regionNo),allText:'整页'
      });
      set(g.fit(svg,detail.box),smooth);
    }
    function choose(i){
      if(!scene.choices[i])return;
      closeInspector();
      regionNo=i;focused='';origin=-1;missing=false;
      focus();
    }
    function showPage(){
      motion.stop(svg);
      scene=prepare(svg,sheets[pageNo]);
      if(!scene.choices[regionNo])regionNo=0;
      tool('layer').hidden=!scene.canShow;
      tool('focus').disabled=!scene.choices.length;
      for(const b of root.querySelectorAll('[data-sh-page]')){
        const on=+b.dataset.shPage===pageNo;
        b.setAttribute('aria-pressed',String(on));
        if(on){
          const rail=b.parentElement;
          rail.scrollLeft=b.offsetLeft-(rail.clientWidth-b.offsetWidth)/2;
        }
      }
      picker.innerHTML='<option value="-1">整页分区</option>'+join(scene.choices,({title,i})=>
        '<option value="'+i+'" data-sh-region="'+i+'">'+number(i)+' · '+esc(title)+'</option>');
      picker.disabled=!scene.choices.length;
      set(scene.full,false);
      if(pageIndex&&scene.choices.length>1)whole(false);else focus();
    }
    function mark(item){
      const pick=$('shPick');
      if(!item){pick.replaceChildren();return}
      const {r,p,n}=item;
      const pt=r&&p!=null?P[r].pins[p]?.[2]:null;
      const line=n?scene.wires.get(n)?.d:'';
      pick.innerHTML=r?ring(scene.boxes.get(r),'sh-selected')+
        (pt?dot(pt[0],pt[1],3,'#1778c6','stroke="#fff" stroke-width="1"'):''):
        (line?'<path class="sh-net-selected" '+stroke(line)+'/>':'')+
        join(scene.pads.filter(p=>p.n===n),p=>dot(...p.point.slice(0,2),2.5,'#1778c6'));
    }
    function inspect(button,e){
      const matches=new Map();
      const add=b=>{
        const token=b.dataset.shSpot;
        if(!token)return;
        const value=token.slice(2), pin=b.dataset.shPin;
        const item=token[0]==='p'?(pin!=null?{r:value,p:pin}:{r:value}):{n:value};
        matches.set(JSON.stringify(item),item);
      };
      add(button);
      if(svg.contains(button))for(const b of document.elementsFromPoint(e.clientX,e.clientY))if(svg.contains(b))add(b);
      const [first,...other]=matches.values();
      mark(first);
      openInspector(first,other,()=>{if(root.isConnected)mark(null)});
    }
    function expand(enabled){
      wide=enabled;root.classList.toggle('sh-full',wide);
      const b=tool('expand');
      b.textContent=wide?'退出专注':'专注看图';b.setAttribute('aria-pressed',String(wide));
    }
    const closeOptions=()=>tool('options').setAttribute('aria-expanded','false');
    listen(document,'pointerdown',e=>{
      if(!e.target.closest('.sh-extra,.sh-extra-panel'))closeOptions();
    });
    listen(root,'click',e=>{
      const b=e.target.closest('[data-sh-page],[data-sh-tool],[data-sh-spot],[data-sh-jump],[data-sh-cross]');
      if(!b&&overview&&!dragged&&svg.contains(e.target)){
        const mat=svg.getScreenCTM();
        if(mat){
          const at=new DOMPoint(e.clientX,e.clientY).matrixTransform(mat.inverse());
          const hits=scene.choices.filter(({area:[x,y,w,h]})=>at.x>=x&&at.x<=x+w&&at.y>=y&&at.y<=y+h);
          if(hits.length===1)choose(hits[0].i);
        }
        return;
      }
      if(!b || (svg.contains(b)&&dragged))return;
      const a=b.dataset;
      if('shPage' in a||'shCross' in a){
        closeInspector();
        pageIndex=!a.shWire;
        pageNo=+(a.shPage??a.shCross);regionNo=0;origin=-1;focused='';missing=false;
        if(a.shWire){
          const target=regions(sheets[pageNo]).findIndex(s=>s.parts.some(r=>linesOf(r).includes(a.shWire)));
          if(target>=0){regionNo=target;focused='n:'+a.shWire}
        }
        showPage();return;
      }
      if('shJump' in a){choose(+a.shJump);return}
      if('shSpot' in a){inspect(b,e);return}
      if(a.shTool!=='options')closeOptions();
      switch(a.shTool){
        case 'options':b.setAttribute('aria-expanded',String(b.getAttribute('aria-expanded')!=='true'));break;
        case 'minus':size(1.4);break;
        case 'plus':size(1/1.4);break;
        case 'fit':whole();break;
        case 'clear':
        case 'focus':choose(regionNo);break;
        case 'expand':expand(!wide);break;
        case 'layer':
          closeInspector();takeOver();
          layer=layer==='simple'?'auto':'simple';b.textContent=layer==='simple'?'看图纸':'看简图';
          scene=prepare(svg,sheets[pageNo]);
          if(overview)whole(false);
          else {
            detail=highlight(scene,current());
            root.querySelector('.guide-detail').innerHTML=details(scene,current(),detail);position();
          }
          break;
        case 'highlight':b.setAttribute('aria-pressed',String(!svg.classList.toggle('sh-hide')));break;
      }
    });
    listen(picker,'change',()=>{
      if(+picker.value<0)whole();else choose(+picker.value);
      picker.blur();
    });
    listen(svg,'wheel',e=>{
      e.preventDefault();takeOver();
      const mat=svg.getScreenCTM();
      if(mat)size(e.deltaY>0?1.2:1/1.2,new DOMPoint(e.clientX,e.clientY).matrixTransform(mat.inverse()));
    },{passive:false});
    listen(svg,'pointerdown',e=>{
      if(e.button!==0)return;
      if(svg.classList.contains('is-moving')){takeOver();automatic=false}
      dragged=false;down={x:e.clientX,y:e.clientY,b:view,id:e.pointerId};
    });
    listen(svg,'pointermove',e=>{
      if(!down||e.pointerId!==down.id)return;
      const dx=down.x-e.clientX,dy=down.y-e.clientY;
      if(!dragged&&Math.hypot(dx,dy)<4)return;
      automatic=false;dragged=true;if(e.buttons)svg.setPointerCapture(e.pointerId);
      const [x,y,w,h]=down.b,scale=Math.max(w/svg.clientWidth,h/svg.clientHeight);
      set([x+dx*scale,y+dy*scale,w,h],false);
    });
    for(const ev of ['pointerup','pointercancel'])listen(window,ev,()=>down=null);
    listen(document,'keydown',e=>{
      if(e.defaultPrevented||V.open||upload.open||resource||side.classList.contains('open'))return;
      if(e.key==='Escape'){
        if(tool('options').getAttribute('aria-expanded')==='true')closeOptions();else if(wide)expand(false);
      }
      if(e.target===svg&&['+','=','-'].includes(e.key)){
        e.preventDefault();size(e.key==='-'?1.4:1/1.4);
      }
      if(overview&&['f','F','ArrowRight'].includes(e.key)&&!e.target.closest('input,textarea,select'))choose(regionNo);
    });
    const watcher=new ResizeObserver(resize);
    watcher.observe(canvas);
    tool('highlight').setAttribute('aria-pressed','true');
    showPage();
    return ()=>{watcher.disconnect();g.destroy();motion.stop(svg);events.abort()};
  }

  function selection(){
    const page=sheets[pageNo], area=regions(page)[regionNo];
    const chosen=V.open&&active.r?'p:'+active.r:V.open&&active.n?'n:'+active.n:focused;
    if(pageIndex&&!chosen)return {page,index:-1,region:-1,refs:[]};
    return {page,index:counterpart(),focused:chosen,region:regionNo,refs:area?.parts||[]};
  }
  return {html,mount,target,selection};
})();
function sheetLesson(){return sheetStudy.html()}
function mountSheetLesson(){return sheetStudy.mount()}
function setSheetTarget(index,page,wire){sheetStudy.target(index,page,wire)}
