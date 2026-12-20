// Reading order is an index within one module. The same net may teach a
// different connection in another module, even when it has the same name.
function walkSteps(i){
 if(!mods[i])return [];
 return tripSteps(mods[i]).map((s,j)=>{
   const note=D.walk[i][j];
   const groups=grouped(note.ends,([r])=>r);
   const captions=groups.map(([r,pins])=>r+'.'+pins.slice(0,3).map(a=>a[1]).join('/')+(pins.length>3?'…':''));
   return {...s,...note,groups,captions};
 });
}

function walkControls(){
 return '<div class="walk-nav"><b>跟着连接走一遍</b>'+
   '<button id="pairPrev" disabled>← 上一步</button><button id="pairAll" aria-pressed="true">整条路径</button>'+
   '<button class="primary" id="pairNext">下一步 →</button><span id="pairCount" aria-live="polite"></span></div>';
}

function syncWalk(steps,index,active,manual){
 const count=steps.length;
 $('pairPrev').disabled=index<0;
 $('pairNext').disabled=index+1>=count;
 $('pairAll').setAttribute('aria-pressed',String(!manual&&!active));
 $('pairCount').textContent=!count?'暂无分段':index<0?'共 '+count+' 步':(index+1)+' / '+count+' 步';
 $('pairReset').hidden=!manual;
 $('pairReset').textContent=index<0?'回到模块':'回到第 '+(index+1)+' 步';
 const mind=$('pairMind');
 for(const el of mind.querySelectorAll('[data-pair-step]')){
   const match=+el.dataset.pairStep===index;
   el.classList.toggle('is-step',match);
   el.setAttribute('aria-pressed',String(match));
   if(!match||!el.offsetHeight)continue;
   const list=mind.firstElementChild,b=list.getBoundingClientRect(),a=el.getBoundingClientRect();
   if(a.bottom>b.bottom-8)list.scrollTop+=a.bottom-b.bottom+8;
   if(a.top<b.top+8)list.scrollTop+=a.top-b.top-8;
 }
}

function walkPanel(step,index,page,pages,clickRef){
 const {name,groups,example,what,why,check}=step;
 const missing=groups.some(([r,pins])=>!pins.some(([,k])=>P[r].pins[k][2]));
 const notes=meta.curated?'':' · 按接线推测';
 const origin=example?'同网示例':groups.length===1?'已知端点':'查图顺序';
 const pair=groups.map(([r,pins])=>{
   const article=join(pins,([id,num])=>clickRef(id,num));
   return '<span class="walk-node">'+article+'</span>';
 }).join('<span class="walk-arrow" aria-hidden="true">→</span>');
 const jump=pages.some(p=>p!==page)?'<div class="walk-pages" aria-label="这段连接的图纸页">'+join(pages,p=>
   '<button '+(p===page?'disabled':'data-pair-page="'+esc(p)+'"')+' aria-pressed="'+(p===page)+'">'+esc(p)+'</button>')+'</div>':'';
 const nearby=groups.length>1&&missing&&D.sheets.length?'部分端点仅见于板图':'';
 const info=(cls,title,body)=>'<div class="walk-'+cls+'"><h4>'+title+'</h4><p>'+esc(body)+'</p></div>';
 return '<div class="pair-summary"><strong>第 '+(index+1)+' 步'+notes+'</strong>'+
   '<b class="walk-wire"><i style="background:'+step.color+'"></i>'+esc(name)+'</b>'+
   '<div class="walk-ends" title="按顺序查图，箭头不代表电流方向"><small>'+origin+'</small>'+pair+'</div>'+
   (nearby?'<small class="pair-warn">'+nearby+'</small>':'')+'<span class="push"></span>'+jump+
   '<button data-net="'+esc(name)+'">查全部连接 ↗</button></div>'+
   '<div class="walk-copy">'+info('what','这一步做什么',what)+info('why','为什么这样接',why)+info('check','看图验证',check)+'</div>';
}
