// app.js applies the initial theme before topView() connects the window.
function syncTitlebarTheme(theme){
 const label=theme==='dark'?'切换日间模式':'切换夜间模式';
 $('theme').title=label;
 $('theme').setAttribute('aria-label',label);
 if(!offline&&document.documentElement.classList.contains('native')){
  window.chrome.webview.postMessage(theme==='dark'?'dark':'light');
 }
}

function initTitlebar(){
 $('boardTitle').textContent=$('boardTitle').title=meta.title;
 // Importing multiple projects calls topView() again on the same page.
 const bar=$('titlebar');
 if(bar.dataset.initialized)return;
 bar.dataset.initialized='1';
 const menu=$('menu');
 side.setAttribute('aria-label','工程列表');
 new MutationObserver(()=>{
  const open=side.classList.contains('open');
  menu.setAttribute('aria-expanded',String(open));
  if(open){
   const current=side.querySelector('.current');
   current?.setAttribute('aria-current','page');
   current?.scrollIntoView({block:'nearest'});
   if(menu.matches(':focus-visible'))(current||side.querySelector('a'))?.focus({preventScroll:true});
  }
 }).observe(side,{attributes:true,attributeFilter:['class']});
 document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&side.classList.contains('open')&&!upload.open){
   event.preventDefault();
   event.stopImmediatePropagation();
   side.classList.remove('open');
   menu.focus();
  }
 },true);

 const host=!offline&&window.chrome?.webview;
 if(!host?.addEventListener||!host.postMessage)return;
 const root=document.documentElement;
 host.addEventListener('message',({data})=>{
  if(data!=='host-normal'&&data!=='host-maximized')return;
  const maximized=data==='host-maximized';
  $('winMax').classList.toggle('maximized',maximized);
  $('winMax').title=maximized?'还原':'最大化';
  $('winMax').setAttribute('aria-label',$('winMax').title);
  if(root.classList.contains('native'))return;

  root.classList.add('native');
  syncTitlebarTheme(root.dataset.theme);
  $('winMin').onclick=()=>host.postMessage('minimize');
  $('winMax').onclick=()=>host.postMessage('maximize');
  $('winClose').onclick=()=>host.postMessage('close');

  // Only the import dialog is modal. The lookup panel leaves the header active.
  const controls=$('windowControls');
  function placeControls(){
   const target=upload.open?upload:$('windowSlot');
   if(controls.parentElement!==target)target.append(controls);
  }
  new MutationObserver(placeControls).observe(upload,{attributes:true,attributeFilter:['open']});
  placeControls();
 });
 host.postMessage('ready');
}
