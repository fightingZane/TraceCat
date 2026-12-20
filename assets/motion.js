// A new action replaces the previous one. No animation queues or delays before input.
const motion=(()=>{
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const flights=new Map(), fades=new WeakMap();
 const ease='cubic-bezier(.2,.78,.25,1)';
 const enabled=()=>!reduce.matches&&!document.hidden;
 function enter(el){
   if(!el||!el.animate||!enabled())return;
   const prev=fades.get(el);
   // Keep the current level of visibility on rapid switches, avoiding a repeated flash.
   const opacity=prev?.playState==='running'?getComputedStyle(el).opacity:.48;
   prev?.cancel();
   fades.set(el,el.animate([{opacity},{opacity:1}],{duration:155,easing:ease}));
 }
 function indicator(nav,previous){
   const button=nav.querySelector('.sel');
   let line=nav.querySelector('.nav-ink');
   if(!line){
     line=document.createElement('i');line.className='nav-ink';line.ariaHidden='true';
   }
   if(line.parentNode===button)return;
   for(const animation of line.getAnimations())animation.cancel();
   button.append(line);
   const edge=nav.getBoundingClientRect(), b=button.getBoundingClientRect();
   if(b.left<edge.left||b.right>edge.right)nav.scrollLeft+=b.left-edge.left-(edge.width-b.width)/2;
   if(!previous||!enabled())return;
   const next=line.getBoundingClientRect();
   if(!next.width||!previous.width)return;
   line.animate([{transform:'translateX('+(previous.left-next.left)+'px) scaleX('+previous.width/next.width+')'},
                 {transform:'none'}],{duration:182,easing:ease});
 }
 // Render the destination once. Transform a composited layer from the
 // previous camera instead of rebuilding fine copper and text every frame.
 function clear(svg,finished){
   const f=flights.get(svg);if(!f)return;
   flights.delete(svg);f.animation.cancel();
   svg.classList.remove('is-moving');
   if(finished&&svg.isConnected)f.done?.();
 }
 function stop(svg){
   const f=flights.get(svg);if(!f)return null;
   // Resolve the instantaneous camera, even during a second, third, ... click.
   const {a,e,f:y}=new DOMMatrix(getComputedStyle(svg).transform);
   const [x0,y0,w,h]=f.box,scale=f.scale*a;
   const here=[x0+w/2-w/(2*a)-e/scale,y0+h/2-h/(2*a)-y/scale,w/a,h/a];
   clear(svg,false);svg.setAttribute('viewBox',here.join(' '));
   return here;
 }
 function view(svg,box,smooth=false,done=null){
   const to=box.join(' ');
   const before=stop(svg)||svg.getAttribute('viewBox')?.split(' ').map(Number);
   svg.setAttribute('viewBox',to);
   if(!before||!smooth||!enabled()||!svg.animate||!svg.isConnected||before.join(' ')===to){
     done?.();return;
   }
   const w=svg.clientWidth,h=svg.clientHeight;
   const fit=b=>Math.min(w/b[2],h/b[3]);
   const scale=fit(box),start=fit(before),ratio=start/scale;
   const offset=j=>(box[j]+box[j+2]/2-before[j]-before[j+2]/2)*start;
   const x=offset(0),y=offset(1);
   const reading=!!svg.closest('#content')&&document.body.dataset.view!=='query';
   const distance=Math.hypot(x/w,y/h);
   if(!Number.isFinite(ratio)||!Number.isFinite(distance)||ratio<=0||(!reading&&(ratio<.11||ratio>9||distance>5))){
     enter(svg);done?.();return;
   }
   svg.classList.add('is-moving');
   const transform=(a,b,k)=>'translate('+a+'px,'+b+'px) scale('+k+')';
   const frames=[{transform:transform(x,y,ratio)}];
   let duration=185;
   if(reading){
     duration=ratio<.65||ratio>1.6?435:325;
     if(distance>1.2&&distance/ratio>1.2){
       const k=Math.min(.88,ratio*.88,.95*ratio/distance);
       frames.push({transform:transform(x*k/ratio/2,y*k/ratio/2,k),offset:.53});
       duration=515;
     }
   }
   frames.push({transform:transform(0,0,1)});
   const animation=svg.animate(frames,{duration,easing:frames.length>2?'ease-in-out':'cubic-bezier(.24,.73,.2,1)'});
   flights.set(svg,{animation,box,scale,done});
   animation.onfinish=()=>{if(flights.get(svg)?.animation===animation)clear(svg,true)};
 }
 const settle=()=>{if(!enabled())for(const svg of flights.keys())clear(svg,true)};
 reduce.addEventListener('change',settle);document.addEventListener('visibilitychange',settle);
 return {enter,view,stop,indicator};
})();
