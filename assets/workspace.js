// Two workspaces. The index and study materials sit above the live drawing.
// They never remount the main diagram or change its current step.
const shelf=$('shelf'),shelfBody=$('resourceBody'),modeTools=$('modeTools');
const explanations=['overview','schematic','pair'];
const moreViews=['system','lesson','evidence'],indices=['browse','ports'];
let displayed,lessonCleanup,explainMode=schematic&&tabs.schematic?'schematic':'overview';
let resource='',priorHighlights,restoreInspection;
const iconPath=path=>'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
const searchIcon=iconPath('M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M15.5 15.5 21 21');
const inspectKey=item=>item.r?ref(item.r,item.p):item.n?net(item.n):'';
function openInspector(item,extras=[],restore){
 if(restore&&!restoreInspection)restoreInspection=restore;
 go({...item,choices:extras},0,false,true);
}
function closeInspector(){
 if(!V.open)return;
 V.close();
 motion.stop(L);M.hidden=true;
 const restore=restoreInspection;restoreInspection=null;
 restore?.();
 queryFocus(null);
 V.classList.remove('on-left');
 active={};historyStack=[];
 if(/^#(part|net)=/.test(location.hash))remember();
}
function showSearch(){
 if(tab==='query'&&!V.open&&!resource&&$('partQuery')){
   const input=$('partQuery');input.focus();input.select();return;
 }
 if(!V.open)go({});
 F.focus();F.select()
}
function bindQuickSearch(){
 const input=$('partQuery'),results=$('quickHits');
 if(!input)return;
 let index=-1;
 function update(){
   index=-1;results.innerHTML=searchResults(input.value);
   results.hidden=!input.value.trim();
   input.setAttribute('aria-expanded',String(!results.hidden));
 }
 input.oninput=update;
 input.onfocus=update;
 input.onkeydown=e=>{
   if(e.isComposing)return;
   const list=results.querySelectorAll('button');
   if(e.key==='Enter'){
     e.preventDefault();(list[index]||list[0])?.click();return
   }
   if(!['ArrowDown','ArrowUp'].includes(e.key)||!list.length)return;
   e.preventDefault();
   if(index>=0)list[index].classList.remove('sel');
   index=index<0?(e.key==='ArrowDown'?0:list.length-1):(index+(e.key==='ArrowDown'?1:-1)+list.length)%list.length;
   list[index].classList.add('sel');list[index].scrollIntoView({block:'nearest'});
 };
}
function navigation(){
 const primary=tab==='query'?'query':'explain';
 const next=primary==='query';
 if(!displayed)nav.innerHTML=givenTab('query','部件查询')+givenTab('explain','原理讲解');
 for(const b of nav.querySelectorAll('button')){
   const selected=b.dataset.tab===primary;
   b.classList.toggle('sel',selected);
   if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
 }
 if(!displayed||next!==(displayed==='query')){
   modeTools.innerHTML=(next?
    '<div class="quick-box"><label class="quick-search">'+searchIcon+'<input type="search" id="partQuery" autocomplete="off" placeholder="搜位号、引脚或网络" aria-label="部件搜索" aria-controls="quickHits" aria-expanded="false"></label><div id="quickHits" hidden></div></div>':
    join(explanations,id=>'<button data-tab="'+id+'"'+(!tabs[id]?' disabled title="此工程没有原理图"':'')+'>'+({overview:'PCB 讲解',schematic:'原理图讲解',pair:'对照讲解'})[id]+'</button>'))+
    '<button id="moreStudy" aria-expanded="false" aria-controls="shelf">'+(next?'分类索引':'更多资料')+iconPath('m6 9 6 6 6-6')+'</button>';
   if(next)bindQuickSearch();
 }
 for(const b of modeTools.querySelectorAll('[data-tab]')){
    b.classList.toggle('sel',b.dataset.tab===tab);b.setAttribute('aria-pressed',String(b.dataset.tab===tab))
 }
 document.body.dataset.view=tab;
}
function render(reset=true){
 const changed=displayed!==tab;
 if(!changed&&tab==='overview'&&switchTripModule()){positionLesson(reset);return}
 const oldLine=changed?nav.querySelector('.nav-ink')?.getBoundingClientRect():null;
 lessonCleanup?.();lessonCleanup=null;
 if(tab!=='query')explainMode=tab;
 navigation();
 content.innerHTML=tabs[tab][1]();
 if(tab==='query')lessonCleanup=mountQuery();
 if(tab==='overview'&&mods.length)lessonCleanup=mountTrip();
 if(tab==='schematic')lessonCleanup=mountSheetLesson();
 if(tab==='pair')lessonCleanup=mountPair();
 positionLesson(reset);
 if(changed)motion.indicator(nav,oldLine);
 if(displayed)motion.enter(content);
 displayed=tab;
}
function bindIndex(){
 if($('filter'))$('filter').oninput=e=>{$('results').innerHTML=filterItems(e.target.value)||'<p>没有找到匹配项。</p>'};
 if($('sort'))$('sort').onchange=e=>{sortMode=e.target.value;$('filter').oninput({target:$('filter')})};
 if($('portFilter'))$('portFilter').oninput=e=>{
   const q=e.target.value.toLowerCase();
   for(const row of shelfBody.querySelectorAll('.portRow'))row.hidden=!row.textContent.toLowerCase().includes(q);
   for(const section of shelfBody.querySelectorAll('.portGroup'))section.hidden=!section.querySelector('.portRow:not([hidden])');
   $('none').hidden=!!shelfBody.querySelector('.portGroup:not([hidden])')
 };
}
function closeShelf(){
 if(!resource)return;
 atlasCleanup?.();hi=priorHighlights;
 shelf.hidden=true;shelfBody.replaceChildren();resource='';
 $('moreStudy').setAttribute('aria-expanded','false')
}
function openShelf(key){
 if(!tabs[key])return;
 closeInspector();
 if(!resource)priorHighlights=hi;
 atlasCleanup?.();hi=priorHighlights;
 resource=key;shelf.hidden=false;shelf.dataset.resourcePage=key;
 $('moreStudy').setAttribute('aria-expanded','true');
 $('resourceTabs').innerHTML=join((indices.includes(key)?indices:moreViews).filter(id=>tabs[id]),id=>
   '<button data-resource="'+id+'" class="'+(key===id?'sel':'')+'">'+tabs[id][0]+'</button>');
 shelfBody.innerHTML=tabs[key][1]();
 shelfBody.scrollTop=0;
 if(key==='system')mountAtlas(shelfBody);
 if(indices.includes(key))bindIndex();
 const row=shelfBody.querySelector('.modList .here');
 if(row)row.parentElement.scrollTop=Math.max(0,row.offsetTop-72);
 motion.enter(shelfBody);
}
function route(){
 const hash=location.hash.slice(1),q=new URLSearchParams(hash);
 const r=q.get('part'),n=q.get('net');
 closeInspector();closeShelf();
 if(r&&own(P,r)||n&&own(E,n)){
   if(!displayed)render();
   go(r&&own(P,r)?{r,p:q.get('pin')}:{n});return
 }
 let additional='';
 if(own(tabs,hash)){
   if(moreViews.includes(hash)||indices.includes(hash)){
     additional=hash;tab=indices.includes(hash)?'query':explainMode;
   }else tab=hash;
 }
 if(hash==='explain')tab=explainMode;
 if(q.has('module')&&mods[+q.get('module')]){cursor=+q.get('module');tab='overview'}
 if(q.has('chapter')&&lesson.chapters[+q.get('chapter')]){
   chapter=+q.get('chapter');tab=explainMode;additional='lesson';
 }
 render();if(additional)openShelf(additional);
}
function remember(){
 const anchor=tab==='overview'?'module='+cursor:tab;
 try{history.replaceState(null,'','#'+anchor)}catch{}
}
function hideQuick(){
 const menu=$('quickHits');
 if(menu){menu.hidden=true;$('partQuery').setAttribute('aria-expanded','false')}
}
document.addEventListener('click',e=>{
 if(!e.target.closest('.quick-search'))hideQuick();
 if(side.classList.contains('open')&&!side.contains(e.target)&&!$('menu').contains(e.target))side.classList.remove('open');
 if(e.target===shelf||e.target.closest('#closeShelf,[data-dismiss-resource]')){closeInspector();closeShelf();return}
 if(e.target.closest('#moreStudy')){
   if(resource){closeInspector();closeShelf()}else openShelf(tab==='query'?'browse':'system');
   return;
 }
 const el=e.target.closest('[data-resource],[data-tab],[data-mod],[data-chapter],[data-kind],[data-switchboard],[data-open-sheet]');if(!el)return;
 const v=el.dataset;
 if(v.resource){openShelf(v.resource);return}
 if(v.switchboard!==undefined){go(active,0,false,false,true);return}
 if(v.kind){pickKind=v.kind;openShelf('browse');return}
 if(v.chapter!==undefined){chapter=+v.chapter;openShelf('lesson');return}
 if(v.mod!==undefined&&(!el.closest('.mind-tree,.row.next,.at-actions,.sh-wide')||V.contains(el))){
   go({context:+v.mod});return;
 }
 const next=v.tab==='explain'?explainMode:v.tab;
 if(next==='pair'&&tab!=='pair')pairFrom(tab);
 closeInspector();closeShelf();
 if(next===tab&&v.openSheet===undefined)return;
 if(next&&[...indices,...moreViews].includes(next)){openShelf(next);return}
 if(next)tab=next;
 if(v.openSheet!==undefined){setSheetTarget(+v.openSheet,undefined,v.crossNet);tab='schematic'}
 if(v.mod!==undefined){cursor=+v.mod;tab='overview'}
 render();remember();
 if(v.returnNet&&tab==='overview'){
   const idx=tripModel.steps.findIndex(s=>s.name===v.returnNet);
   if(idx>=0)content.querySelector('.mind-steps [data-step="'+idx+'"]')?.click()
 }
 if(v.mod!==undefined&&matchMedia('(max-width:820px)').matches)document.querySelector('.mind-tree')?.scrollIntoView({block:'start'});
});
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape'||upload.open)return;
 if($('quickHits')&&!$('quickHits').hidden)hideQuick();
 else if(V.open&&!M.hidden)M.hidden=true;
 else if(V.open)closeInspector();
 else if(resource)closeShelf();
 else return;
 e.preventDefault();e.stopImmediatePropagation()
},true);
$('swap').onclick=()=>V.classList.toggle('on-left');
$('menu').onclick=()=>{closeInspector();closeShelf();side.classList.toggle('open')};
window.addEventListener('hashchange',route);
