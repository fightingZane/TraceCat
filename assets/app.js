const {study,meta,lesson,catalog,offline}=D, mods=study.modules||[], schematic=D.mode==='schematic';
let cursor=0, hi=new Set(), tab='query', sortMode='function', pickKind='part', chapter=0;
const linesOf=r=>[...new Set(Object.values(P[r].pins).map(a=>a[0]).filter(Boolean))];
const grouped=(items,fn)=>{let t=new Map();for(const r of items){let k=fn(r);if(!t.has(k))t.set(k,[]);t.get(k).push(r)}return [...t.entries()]};
const number=i=>String(i+1).padStart(2,'0'), summary=(s,i)=>'<span>'+esc(s)+'</span><small>'+i+'</small>';
const link=(id,to='')=>offline?((catalog.length===1?location.href.split('#')[0]:id+'.html')+to):'/?b='+encodeURIComponent(id)+to;
const join=(a,fn)=>a.map((i,k)=>fn(i,k)).join('');
const rich=s=>esc(s).replace(/\[\[([pn]):(.+?)\]\]/g,(all,t,k)=>{const raw=k.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');return t==='p'&&own(P,raw)?ref(raw):t==='n'&&own(E,raw)?net(raw):k});
const gbtn=(txt,i)=>'<button class="jump" data-mod="'+i+'">'+esc(txt)+' ↗</button>';
const chipGroup=(items,fn)=>'<div class="chips">'+items.map(i=>fn(i)).join('')+'</div>';
const tableHtml=(cols,rows)=>'<div class="scroll"><table><thead><tr>'+join(cols,v=>'<th>'+esc(v)+'</th>')+'</tr></thead><tbody>'+join(rows,row=>'<tr>'+join(row,v=>'<td>'+v+'</td>')+'</tr>')+'</tbody></table></div>';
const panelFold=(name,n,body,open=false)=>'<details class="fold"'+(open?' open':'')+'><summary>'+summary(name,n)+'</summary>'+body+'</details>';
function partKind(r){
 const p=P[r],t=(p.model+' '+p.fp).toUpperCase(),x=p.ref.toUpperCase();
 if(/螺丝|MOUNT(?:ING)?[-_ ]?HOLE|SCREW|安装孔/.test(t+x))return '机械固定';
 if(/^(?:LED|红灯|绿灯)|^.*_LED$/.test(x)||/LED[-_\d ]|发光二极管/.test(t))return '指示灯';
 if(/NTC|SDNT/.test(t))return '热敏电阻';
 if(/电容|MLCC|CAP_|CAPACITOR|^C\d+$/.test(t)||/^C\d+$/.test(x)||/\d\s*[nµup]F$/i.test(p.value))return '电容';
 if(/电阻|RES_|OHM/.test(t)||/^R[NM]?\d+$/.test(x)||/[ΩΩ]/.test(p.value))return '电阻与排阻';
 if(/^SW\d+/.test(x)||/BUTTON|SWITCH|^SW-/.test(t))return '按键与开关';
 if(/CRYSTAL|晶振/.test(t))return '晶体与时钟';
 if(/^(?:TP|焊盘)/.test(x)||/TEST.POINT|烧录/.test(t))return '焊盘与测试点';
 if(lesson.ports.includes(r)||/CONN|USB-C|TYPE-C|HDR-|HEADER|插座|连接器/.test(t))return '接口与排针';
 if(/^Q\d/.test(x)||/MOSFET/.test(t))return '开关管';
 if(/^D\d/.test(x)||/DIODE|TVS/.test(t))return '二极管与保护';
 if(/^L\d|^FL\d/.test(x)||/INDUCTOR|电感|FILTER|^IND-/.test(t)||/\d\s*[uµm]H$/i.test(p.value))return '电感与滤波';
 if(/PC817|OPTO|光耦/.test(t))return '光耦';
 if(/^(?:U\d|IC\d|LDO|MAX|VCC|STM32)/.test(x))return '芯片与稳压器';
 return '其他器件'
}
function netKind(n,fn=''){
 let a=[n,...val(A,n,[])].filter(Boolean).join(' ').toUpperCase(), f=String(fn||'').toUpperCase(),s=a+' '+f;
 if(!n)return '未标线名';
 if(/USB.*D[+-]/.test(a))return 'USB 数据线';
 if(/(^|\s)([ADP]?GND\d*|GROUND|[AD]?VSS\d*|BAT-|BATT-|GNDIO)(\s|$)/.test(s))return '地与回路';
 if(/(FAULT|FLT|PWR_GOOD|PG#|#PG|STAT|#CHG|\bEN\b|ENABLE|RELAY|LED\d|STOP_SW|\bKEY)/.test(s))return '控制与状态';
 if(/(^|\s)(P?\+?\d+([.]\d+)?V(\d+)?(_\w*)?|VBAT|BAT\+|B\+|VCAP|[PAD]?VCC|VDD\w*|[DA]VDD|VIN|VOUT|VBUS|\w+_VCC|VIO|VSYS|VREF\w*)(\s|$)/.test(s))return '电源与参考';
 if(/SWCLK|SWD|TCK|TMS|JTDI|JTDO|BOOT|NRST|RESET|\bRST\b/.test(s))return '启动、复位与调试';
 if(/DCMI|CAMERA|PIXEL|HSYNC|VSYNC|PCLK/.test(s))return '图像采集';
 if(/SDIO|SDMMC|SD_CARD/.test(s))return '存储接口';
 if(/I[2²]C|SCL\b|SDA\b/.test(s))return 'I²C 总线';
 if(/SPI|MOSI|MISO|SCLK|CIPO|COPI/.test(s))return 'SPI 总线';
 if(/CAN[0-9_HL]|^CAN\b/.test(s))return 'CAN 通信';
 if(/(?:^|\s|RS|_)485/.test(s))return 'RS-485 通信';
 if(/USART|UART|(^|\s)(TX|RX)D?\d*(\s|$)/.test(s))return '串口通信';
 if(/STE[E]?P+ER/.test(s))return '步进控制';
 if(/SERVO|MOTOR|PWM|ELECTROMAGNET/.test(s))return '舵机与其他执行器';
 if(/(^|\s)D_[MP](\s|$)/.test(s))return '数据线对';
 if(/HALL|SONIC|RANGE|ADC|SENSE|^ID\b/.test(s))return '传感与采样';
 if(/OSC_|XTAL|MCO|HSE|LSE/.test(s))return '时钟与晶振';
 if(/^(?:\$\d+N\d+|图线\d+)/.test(a))return '局部连接';
 if(/(^|\s)P?[A-K]\d{1,2}(\s|$)/.test(s))return '通用输入输出';
 return '其他信号'
}
function pinKind(r,j){
 const [n,f]=P[r].pins[j];
 if(n&&/^(GND|VSS|AGND|PGND)$/i.test(f)&&!(/^(GND|VSS|AGND|PGND|0V|BAT-|GND\d+)$/i.test(n)))return '脚名与网络需核对';
 if(!n){if(/^N[./]?C\b/i.test(f))return '标为 NC';if(/^(P[A-K]\d+)/.test(f))return '未标线名 · 通用引脚';return '未标线名'}
 const category=netKind(n,f);
 if(['地与回路','电源与参考'].includes(category))return category;
 if(/^(FB|SW|COMP|BST|EN|SS|ILIM|ILM|OVLO|ISET|VSET|CE|EN\/UVLO|DVdt)$/i.test(f))return '电源控制与反馈';
 if(/^(CC1|CC2|D\+|D-|USB_DP|USB_DM)$/i.test(f)&&category==='局部连接')return '接口配置与数据';
 return category
}
function pinNet(n){return net(n)+(val(A,n,[]).length?'<small class="aliases">'+esc(A[n].join(' / '))+'</small>':'')}
function partText(k){return val(D.explain.parts,k)||label(k)||'查看脚号和连接判断用途。'}
function traceHtml(m){
 const list=(m.trace||[]).filter(t=>t.startsWith('p:')?own(P,t.slice(2)):own(E,t.slice(2)));
 if(!list.length)return '<p class="hint">没有找到可靠的连续路径，可以先查看零件的脚号表。</p>';
 return '<div class="trace">'+list.map((t,i)=>{
  const k=t.slice(2);if(t.startsWith('n:'))return net(k);
  const next=[list[i-1],list[i+1]].filter(v=>v?.startsWith('n:')).map(v=>v.slice(2));
  const pinlist=next.map(n=>E[n].filter(a=>a[0]===k).map(a=>a[1]).join('/')).filter(Boolean);
  return '<span>'+ref(k)+(pinlist.length?'<small>'+esc(pinlist.join(' → '))+' 脚</small>':'')+'</span>'
 }).join('<i>→</i>')+'</div>'
}
function partRows(parts){
 return '<div class="partsList">'+join(parts,r=>'<div>'+ref(r)+'<div><b>'+esc(label(r)||partKind(r))+'</b><p>'+esc(partText(r))+'</p></div></div>')+'</div>'
}
function linksFor(k,kind){
 return mods.map((m,i)=>(m[kind]||[]).includes(k)?gbtn(m.title,i):'').join('')
}
function categories(mode,parts=rs){
 if(mode==='function'){
   const wanted=new Set(parts), covered=new Set();
   const groups=mods.map(m=>[m.title,m.parts.filter(r=>{if(!wanted.has(r))return false;covered.add(r);return true})]);
   groups.push(['尚未归组',parts.filter(r=>!covered.has(r))]);return groups.filter(t=>t[1].length)
 }
 return grouped(parts,mode==='type'?partKind:r=>P[r].page||'仅板图')
}
function describe(){
 const {r,n,p,page}=active;
 let h='';
 if(active.context!=null&&mods[active.context]){
  const m=mods[active.context];
  h='<div class="eyebrow">功能模块</div><h3>'+esc(m.title)+'</h3><p class="purpose">'+esc(m.purpose)+'</p>'+flow(m)+'<h4>工作原理</h4><p>'+esc(m.how)+'</p>'+traceHtml(m)+glossary(m)+'<p class="note">'+esc(m.check)+'</p>'+join(grouped(m.parts,partKind),([name,refs])=>panelFold(name,refs.length,chipGroup(refs,ref)));
 }else if(r&&own(P,r)){
  const a=P[r],pins=Object.entries(a.pins),groups=grouped(pins,([j])=>pinKind(r,j));
  h='<div class="eyebrow">'+esc(partKind(r))+'</div><h3>'+esc(r)+'</h3><p class="sub mono">'+esc(label(r))+'</p><div class="purpose">'+esc(partText(r))+'</div><div class="chips">'+linksFor(r,'parts')+'</div><p class="hint">'+esc(where(r))+'</p>';
  const inView=mods[cursor]?.parts.includes(r)?mods[cursor]:mods.find(m=>m.parts.includes(r));if(inView)h+='<details class="context"><summary>在「'+esc(inView.title)+'」中承担什么任务？</summary><p>'+esc(inView.purpose)+'</p><p>'+esc(inView.how)+'</p>'+traceHtml(inView)+'</details>';
  if(p&&own(a.pins,p)){const pin=a.pins[p];h+='<div class="note"><b>'+esc(p)+' 脚　'+esc(pin[1])+'</b> '+net(pin[0])+'<small>'+esc(pinKind(r,p))+(pin[3]?' · 焊盘中心约在 '+fmt(pin[3])+' mm':'')+'</small></div>'}
  h+='<div class="chips">'+(a.page&&own(I,a.page)?'<button data-original="'+esc(a.page)+'">查看图纸</button>':'')+(a.sy&&!schematic?'<button data-sheet="'+esc(a.page)+'">原理图定位</button>':'')+(a.xy?'<button data-switchboard>板上位置</button>':'')+'</div>';
  h+='<h4>引脚分组 <small>'+pins.length+' 个脚</small></h4>';
  h+=join(groups,([title,list],i)=>panelFold(title,list.length,tableHtml(['脚号','脚名','网络'],list.map(([j,z])=>['<button class="chip '+(j===p?'sel':'')+'"'+attrs(r,j)+'>'+esc(j)+'</button>',esc(z[1]||'—'),pinNet(z[0])])),p?list.some(([j])=>j===p):pins.length<=10||(i===0&&list.length<=8)));
  h+='<details><summary>封装和工程记录</summary><p>'+esc(a.fp||'缺少封装')+'</p><p>编号　'+esc(a.uid||'未注明')+'</p>'+(a.lib&&a.value&&a.lib!==a.value?'<p>库中默认值 '+esc(a.lib)+'，图上采用 '+esc(a.value)+'。</p>':'')+'</details>';
 }else if(n&&own(E,n)){
  const aliases=val(A,n,[]), ends=E[n];
  h='<div class="eyebrow">'+esc(netKind(n))+'</div><h3>'+esc(n)+'</h3><div class="purpose">'+esc(val(D.explain.nets,n)||'这是一组同名连接。信号方向还要看器件引脚。')+'</div>'+(aliases.length?'<p>图中别名　'+esc(aliases.join(' / '))+'</p>':'')+'<div class="chips">'+linksFor(n,'nets')+'</div><h4>连接到 '+ends.length+' 个'+(schematic?'引脚':'焊盘')+'</h4>';
  const groups=grouped(ends,([r])=>partKind(r));
  h+=join(groups,([title,list],i)=>panelFold(title,list.length,tableHtml(['零件和脚','脚名'],list.map(([k,j])=>[ref(k,j),esc(P[k].pins[j][1]||'—')])),ends.length<=12||(i===0&&list.length<10)));
 }else{
  h='<div class="eyebrow">按功能查找</div><h3>'+esc(page||meta.title)+'</h3><p class="hint">展开某一组，只看这部分的零件。也可以直接搜索编号或线名。</p>';
  h+=join(categories('function'),([title,rows],i)=>panelFold(title,rows.length,chipGroup(rows,ref),i===cursor&&rows.length<9));
  h+='<h4>按器件类型查找</h4>'+join(categories('type'),([title,rows])=>panelFold(title,rows.length,chipGroup(rows,ref)));
  h+='<h4>按信号用途查找</h4>'+join(grouped(ns,netKind),([title,rows])=>panelFold(title,rows.length,chipGroup(rows,net)))
 }
 B.innerHTML=h;B.scrollTop=0
}
function figure(b){
 const page=b.image;if(!own(I,page))return '';
 const [id,w,h]=I[page],box=b.crop||[0,0,w,h];
 if(!box.every(Number.isFinite))return '';
 return '<figure><button aria-label="放大 '+esc(page)+'" data-page="'+esc(page)+'" data-box="'+box.join(' ')+'"><svg viewBox="'+box.join(' ')+'" style="aspect-ratio:'+box[2]+'/'+box[3]+'"><use href="#img'+id+'"/></svg></button><figcaption>'+esc(b.caption||page)+' <span>放大 ↗</span></figcaption></figure>'
}
function block(b){
 if(typeof b==='string')return '<p>'+rich(b)+'</p>';
 if(b.image)return figure(b);
 if(b.route)return '<div class="trace">'+b.route.map(rich).join(' → ')+'</div>';
 if(b.heading)return '<h3>'+esc(b.heading)+'</h3>';
 if(b.cards)return '<div class="pair">'+join(b.cards,([t,z])=>'<div class="tile"><b>'+esc(t)+'</b><p>'+rich(z)+'</p></div>')+'</div>';
 if(b.table)return tableHtml(b.table,b.rows.map(r=>r.map(rich)));
 if(b.steps)return '<ol>'+join(b.steps,v=>'<li>'+rich(v)+'</li>')+'</ol>';
 if(b.question)return '<details class="qa"><summary>'+esc(b.question)+'</summary>'+join(Array.isArray(b.answer)?b.answer:[b.answer],block)+'</details>';
 if(b.demo)return '<div class="tryled"><b>'+esc(b.demo)+'</b><div class="chips">'+join(b.states,(v,i)=>'<button class="'+(!i?'sel':'')+'" data-state="'+i+'">'+esc(v[0])+'</button>')+'</div>'+join(b.states,(v,i)=>'<div class="lampLine" '+(i?'hidden':'')+'>'+(v.length>2?'<i class="'+(v[2]?'lit':'')+'"></i>':'')+rich(v[1])+'</div>')+'<small>按图推演，不会操作实物</small></div>';
 if(b.tree){
  const branch=x=>Array.isArray(x)?'<li>'+rich(x[0])+'<ul>'+x[1].map(branch).join('')+'</ul></li>':'<li>'+rich(x)+'</li>';
  return '<div class="tree"><strong>'+esc(b.caption)+'</strong><ul>'+branch(b.tree)+'</ul></div>'
 }
 for(const k of ['note','alert','formula'])if(b[k])return '<div class="'+k+'">'+rich(b[k])+'</div>';
 return ''
}
function flow(m){
 return '<div class="io"><div><small>输入</small><p>'+esc(m.input)+'</p></div><b>→</b><div><small>输出</small><p>'+esc(m.output)+'</p></div></div>'
}
function givenTab(id,title){return '<button data-tab="'+id+'" class="'+(tab===id?'sel':'')+'">'+esc(title)+'</button>'}
function moduleCard(m){
 const info=traceHtml(m);
 const related=mods.map((x,i)=>[x,i,x.nets.filter(n=>m.nets.includes(n)&&!['GND','AGND','PGND'].includes(n))]).filter(([x,i,g])=>i!==cursor&&g.length);
 return '<div class="chapterTitle"><div class="eyebrow">模块 '+number(cursor)+'　/　'+esc(m.confidence||'推断')+'</div><h2>'+esc(m.title)+'</h2></div>'+
 '<p class="purposeBig">'+esc(m.purpose)+'</p>'+flow(m)+'<h3>它是怎么工作的？</h3><p>'+esc(m.how)+'</p>'+glossary(m)+
 '<h3>核对器件和脚号</h3>'+info+'<div class="note"><strong>试着查一查</strong>　'+esc(m.check)+'</div>'+
 (related.length?'<h3>与其他模块的联系</h3>'+join(related.slice(0,6),([v,i,n])=>'<div class="related">'+gbtn(v.title,i)+chipGroup(n.slice(0,3),net)+'</div>'):'')+
 '<h3>模块里的零件</h3>'+join(grouped(m.parts,partKind),([title,group],i)=>panelFold(title,group.length,partRows(group),i===0&&group.length<7))+
 (m.nets.length?'<h3>关键网络</h3>'+chipGroup(m.nets,net):'')+
 '<div class="row next">'+join(m.chapters||[],i=>lesson.chapters[i-1]?'<button data-chapter="'+(i-1)+'">细读 · '+esc(lesson.chapters[i-1].short)+' ↗</button>':'')+'<span class="push"></span>'+(mods.length>1?gbtn(cursor===mods.length-1?'回到第一个模块':'下一个模块',(cursor+1)%mods.length):'')+'</div>'
}
function filterItems(q){
 const term=q.trim().toLowerCase(),str=x=>String(x).toLowerCase().includes(term);
 if(pickKind==='net')return join(grouped(ns.filter(n=>str([n,...val(A,n,[]),val(D.explain.nets,n)])),v=>netKind(v)),([g,rows])=>panelFold(g,rows.length,join(rows,n=>'<div class="netRow">'+net(n)+'<span>'+esc(val(D.explain.nets,n))+'</span><small>'+E[n].length+' 个脚</small></div>'),!!q));
 if(pickKind==='pin'){
  let pins=pinIndex.filter(x=>str(x)||str(pinKind(x[0],x[1]))||str(val(A,x[3],[])));
  return join(grouped(pins,x=>pinKind(x[0],x[1])),([g,rows])=>panelFold(g,rows.length,join(grouped(rows,v=>v[0]),([r,all])=>panelFold(r,all.length,tableHtml(['脚号','脚名','线名'],all.map(([k,j,,n,f])=>[ref(k,j),esc(f||'—'),pinNet(n)])),rows.length<10)),pins.length<50));
 }
 const list=rs.filter(r=>str([r,P[r].page,label(r),P[r].fp,partKind(r),partText(r),...linesOf(r)]));
 return join(categories(sortMode,list),([g,rows],i)=>panelFold(g,rows.length,partRows(rows),!!q||(!i&&rows.length<=10)))
}
function browse(){
 return '<h2>零件、网络与引脚</h2>'+
 '<div class="row switch">'+join([['part','零件',rs.length],['net','网络',ns.length],['pin','引脚',pinIndex.length]],([k,t,v])=>'<button class="'+(pickKind===k?'sel':'')+'" data-kind="'+k+'">'+t+' '+v+'</button>')+
 '<span class="push"></span>'+(pickKind==='part'?'<select id="sort" aria-label="零件分类">'+join([['function','按功能模块'],['type','按器件类型'],['page','按图纸页面']],([k,t])=>'<option value="'+k+'" '+(k===sortMode?'selected':'')+'>'+t+'</option>')+'</select>':'<small>按用途分组</small>')+
 '<input type="search" id="filter" placeholder="输入编号、型号、用途或线名" aria-label="筛选"></div><div class="list" id="results">'+filterItems('')+'</div>'
}
function ports(){
 return '<h2>接口怎么分工？</h2><p>按工程脚号查。相同外形可能有不同接法，先确认接口方向和第 1 脚。</p><input id="portFilter" placeholder="输入接口名、供电线或信号名" aria-label="筛选接口">'+join(grouped(lesson.ports.filter(r=>own(P,r)),r=>mods.find(m=>m.parts.includes(r))?.title||'其他接口'),([g,rows])=>'<section class="portGroup"><h3>'+esc(g)+'</h3>'+join(rows,r=>{
 const p=P[r],sets=grouped(keys(p.pins),k=>p.pins[k][0]);
 return '<div class="portRow"><div>'+ref(r)+'<p>'+esc(partText(r))+'</p></div><div class="pinMap">'+join(sets,([n,a])=>'<span>'+esc(a.join('、'))+' 脚 '+net(n)+'</span>')+'</div></div>'})+'</section>')+'<p id="none" hidden>没有匹配的接口。</p>'
}
function lessonPage(){
 const list=lesson.chapters;
 if(!list.length)return '<h2>从连接记录开始核对</h2>'+join(mods,(m,i)=>panelFold(m.title,m.parts.length,flow(m)+'<p>'+esc(m.how)+'</p>'+glossary(m)+traceHtml(m)+'<p>'+esc(m.check)+'</p>'+gbtn('查看模块',i),i===cursor));
 const c=list[chapter];
 return '<div class="reader"><div class="modList"><h3>分节讲解</h3>'+join(list,(z,i)=>'<button class="'+(chapter===i?'here':'')+'" data-chapter="'+i+'"><i>'+number(i)+'</i><span>'+esc(z.short||z.title)+'</span></button>')+'</div><article class="course"><div class="eyebrow">第 '+number(chapter)+' 节</div><h2>'+esc(c.title)+'</h2>'+join(c.blocks,block)+
 '<div class="row next">'+(chapter?'<button data-chapter="'+(chapter-1)+'">← 上一节</button>':'')+'<span class="push"></span>'+(chapter<list.length-1?'<button class="primary" data-chapter="'+(chapter+1)+'">下一节 · '+esc(list[chapter+1].short)+' →</button>':'<button data-dismiss-resource>返回图纸</button>')+'</div></article></div>'
}
function evidence(){
 return '<h2>图纸与判断依据</h2><p class="mono">'+esc(D.source)+'</p><div class="row">'+join([['零件条目',rs.length],['引脚记录',pinIndex.length],['网络',ns.length],['可见铜线段',D.audit.lines||0]],([a,b])=>'<div class="stat"><strong>'+b+'</strong><small>'+a+'</small></div>')+'</div>'+
 '<div class="note">'+(D.redrawn?'图纸按工程坐标与符号重绘，用于理解连接和定位。':'图纸来自本工程的预览图。')+' 功能导览高亮能核对的走线、同网焊盘和已保存的实心铺铜。简图省略部分铺铜、曲线、过孔和丝印。网络表示设计中的连接关系，不能证明实际导通。功能说明也不能代替对程序与实物的核对。</div>'+
 join([...D.limits,...lesson.warnings],s=>'<p class="hint">· '+rich(s)+'</p>')+
 '<div class="pair">'+join(keys(I),page=>figure({image:page,caption:page+' · '+(D.redrawn?'重绘图':'工程预览')}))+'</div><h3>资料来源</h3>'+join(lesson.sources,x=>Array.isArray(x)&&/^https:\/\//.test(x[1])?'<p><a href="'+esc(x[1])+'" rel="noreferrer noopener" target="_blank">'+esc(x[0])+' ↗</a></p>':'<p>'+esc(x)+'</p>')+
 (meta.curated?'':'<p>自动解读在本机运行，根据型号、网络名称和相邻器件判断用途。未识别的自定义器件、同名网络和不同版本图纸可能产生歧义。先用引脚表核实，再查相应器件手册。</p>')
}
const upload=$('upload'),side=$('side'), content=$('content'), nav=$('nav');
const available=new Set(catalog.map(x=>x.id));
const tabs={query:['部件查询',queryPage],overview:['PCB 讲解',overview],system:['整板分工',systems],...(D.sheets.length&&typeof sheetLesson==='function'?{schematic:['原理图讲解',sheetLesson]}:{}),pair:['对照讲解',pairPage],browse:['零件与引脚',browse]};
if(lesson.ports.length)tabs.ports=['接口速查',ports];
if(lesson.chapters.length)tabs.lesson=['分节精读',lessonPage];
tabs.evidence=['图纸与依据',evidence];
function libraryList(items){
 return join(grouped(items,v=>v.curated?v.group:v.id.split('_')[0]),([id,a])=>{
 const g=a[0].group;
 return '<section><div class="groupTitle">'+esc(g)+'</div>'+join(a,m=>'<a title="'+esc(m.source)+'" class="'+(m.id===meta.id?'current':'')+'" href="'+link(m.id)+'"><i class="'+(m.mode==='board'?'pcb':'sch')+'"></i><span>'+esc(m.title)+'</span><small>'+m.count+'</small></a>')+'</section>'
 })
}
function topView(){
 document.title=meta.title+' · PCB Learn';
 initTitlebar();
 $('home').href=offline?(catalog.length>1?'index.html':location.href.split('#')[0]+'#overview'):link('demo');
 const added=catalog.filter(v=>!v.curated), examples=catalog.filter(v=>v.curated);
 side.innerHTML=(added.length?'<div class="rail">我的工程</div>'+libraryList(added):'')+
 (examples.length?'<div class="rail">'+(offline?'离线讲义':'内置工程')+' <small>'+new Set(examples.map(x=>x.group)).size+'</small></div>'+libraryList(examples):'')+
 '';
 $('heading').innerHTML='<div><div class="eyebrow">'+esc(meta.group)+'　/　'+(schematic?'原理图':'PCB')+'</div></div><div class="push"></div><div class="meta"><span>'+mods.length+' 个模块</span><span>'+rs.length+' 个零件</span><span>'+ns.length+' 组网络</span><b class="'+(meta.curated?'':'auto')+'">'+(meta.curated?'精读版':'自动推断')+' · ELI12</b></div>';
 $('export').href='/export?b='+encodeURIComponent(meta.id);
 $('export').hidden=$('add').hidden=offline;
 $('lookup').hidden=!has;
 if(!$('pictures').hasChildNodes())$('pictures').innerHTML=keys(I).map(s=>{const [i,w,h,src]=I[s];return '<image id="img'+i+'" width="'+w+'" height="'+h+'" href="'+src+'"/>'}).join('');
}
function positionLesson(reset){
 if(reset)window.scrollTo(0,0);
 for(const el of content.querySelectorAll('.modList .here')){
  const list=el.closest('.modList'),rail=el.closest('.mind-trunk')||list;
  const a=el.getBoundingClientRect(),b=list.getBoundingClientRect(),r=rail.getBoundingClientRect();
  if(list.scrollHeight>list.clientHeight&&(a.top<b.top||a.bottom>b.bottom-56))list.scrollTop+=a.top-b.top-60;
  if(rail.scrollWidth>rail.clientWidth&&(a.left<r.left||a.right>r.right))rail.scrollLeft+=a.left-r.left-12;
 }
}
function applyTheme(t){
 document.documentElement.dataset.theme=t;
 syncTitlebarTheme(t);
 try{localStorage.setItem('pcb-theme',t)}catch{}
}
applyTheme(document.documentElement.dataset.theme);
$('theme').onclick=()=>applyTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');
let busy=false;
async function readFiles(files){
 if(!files.length||busy||offline)return;
 busy=true;$('drop').disabled=true;$('cancel').disabled=true;
 if(!upload.open)upload.showModal();
 let result='', count=0, first='',failed=false;
 for(const [i,file] of Array.from(files).entries()){
  $('job').innerHTML=result+'<div class="note">正在读取 '+(i+1)+' / '+files.length+'　'+esc(file.name)+'<progress></progress></div>';
  try{
   if(!/\.epro2?$/i.test(file.name))throw Error('目前支持 .epro 和 .epro2 文件。');
   if(!file.size||file.size>64*1024**2)throw Error('请选择非空且不超过 64 MB 的工程。');
   const response=await fetch('/import',{method:'POST',headers:{'X-PCB-Learn':'1','X-File-Name':encodeURIComponent(file.name)},body:file});
   const data=await response.json();if(!response.ok)throw Error(data.error||'读取失败。');
   result+='<div class="job"><b>'+esc(file.name)+'</b><p>'+({cached:'已在本机工程库中',new:'分析完成，已加入工程库'})[data.status]+' · 选择一页开始阅读</p>'+join(data.items,m=>'<a href="'+link(m.id)+'">'+esc(m.title)+'　'+m.count+' 个零件 ↗</a>')+'</div>';
   count+=data.items.length;first=data.items[0].id;
   for(const m of data.items)if(!available.has(m.id)){catalog.push(m);available.add(m.id)}
  }catch(err){
   failed=true;result+='<div class="alert">'+esc(file.name)+'　'+esc(err.message==='Failed to fetch'?'与本机应用的连接已中断，请重新启动 PCB Learn。':err.message)+'</div>'
  }
 }
 busy=false;$('files').value='';$('drop').disabled=false;$('cancel').disabled=false;
 $('job').innerHTML=result;
 if(count===1&&!failed){location.assign(link(first));return}
 if(count)topView()
}
if(!offline){
 $('add').onclick=()=>{closeInspector();side.classList.remove('open');$('job').innerHTML='';upload.showModal()};
 $('cancel').onclick=()=>upload.close();
 upload.oncancel=e=>{if(busy)e.preventDefault()};
 $('drop').onclick=()=>$('files').click();
 $('files').onchange=e=>readFiles(e.target.files);
 document.addEventListener('dragover',e=>{e.preventDefault();if(!busy&&!V.open){$('dragveil').hidden=upload.open;$('drop').classList.add('hover')}});
 const leave=()=>{$('dragveil').hidden=true;$('drop').classList.remove('hover')};
 document.addEventListener('dragleave',e=>{if(!e.relatedTarget)leave()});
 document.addEventListener('drop',e=>{e.preventDefault();leave();if(!V.open)readFiles(e.dataTransfer.files)});
 setInterval(()=>fetch('/ping').catch(()=>{}),25000)
}
