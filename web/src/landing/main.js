const video=document.querySelector('#water'),canvas=document.querySelector('#particles'),ctx=canvas.getContext('2d'),title=document.querySelector('h1');
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const ambient=document.createElement('video');ambient.src='/water-loop.mp4';ambient.muted=true;ambient.loop=true;ambient.playsInline=true;ambient.preload='auto';ambient.className='ambient';document.querySelector('.scene').prepend(ambient);
let points=[],W,H,frame,started=performance.now(),done=false,forced=false;
const clamp=t=>Math.max(0,Math.min(1,t)),ease=t=>t*t*(3-2*t);
function size(){W=innerWidth;H=innerHeight;const d=Math.min(devicePixelRatio,2);canvas.width=W*d;canvas.height=H*d;ctx.setTransform(d,0,0,d,0,0);const r=title.getBoundingClientRect(),c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');const style=getComputedStyle(title);x.font=`400 ${style.fontSize} Georgia`;x.textAlign='center';x.textBaseline='middle';x.fillText('SeptiClear',W/2,r.top+r.height*.49,W*.89);const data=x.getImageData(0,0,W,H).data;points=[];const step=W<600?2:2.5;for(let y=Math.max(0,Math.floor(r.top));y<Math.min(H,r.bottom);y+=step)for(let px=0;px<W;px+=step){const ix=Math.floor(px),iy=Math.floor(y);if(data[(iy*W+ix)*4+3]>100)points.push({x:px,y,seed:Math.random(),phase:Math.random()*6.28,lane:Math.random()*5,s:1+Math.random()*.65});}}
function finish(){done=true;document.body.classList.add('ready');document.querySelector('#skip').hidden=true;document.querySelector('#replay').hidden=false;}
// The clean-water loop plays at half speed so it reads as calm water.
const LOOP_SPEED=0.5;
function startAmbient(){if(reduce)return;ambient.currentTime=0;ambient.defaultPlaybackRate=LOOP_SPEED;ambient.playbackRate=LOOP_SPEED;ambient.play().then(()=>ambient.classList.add('visible')).catch(()=>{});}
function draw(now){const t=forced?10:(now-started)/1000;ctx.clearRect(0,0,W,H);if(t>1)document.body.classList.add('forming');if(t>8.5&&!done)finish();const appear=clamp(t/1.3);for(const p of points){const delay=2.2+(p.x/W)*1.5+p.seed*.5;const u=ease(clamp((t-delay)/4.4));const flow=(p.seed*W*1.7+t*80)%(W*1.7)-W*.35;const wave=H*.43+Math.sin(flow/W*7-t*1.2+p.lane*.38)*(45+p.lane*10)+Math.sin(flow/W*14-t*.8)*12;const x=flow*(1-u)+p.x*u,y=wave*(1-u)+p.y*u+Math.sin(t*1.4+p.phase)*.25*u;const alpha=appear*(.18+.64*u+.15*Math.sin(p.phase+t*.9));ctx.fillStyle=`rgba(215,244,255,${alpha})`;ctx.beginPath();ctx.ellipse(x,y,p.s*(1+.7*(1-u)),p.s*.75,Math.sin(t+p.phase)*.3,0,Math.PI*2);ctx.fill();}if(!document.hidden)frame=requestAnimationFrame(draw);}
function skip(){forced=true;finish();video.pause();startAmbient();}
document.querySelector('#skip').onclick=skip;document.querySelector('#replay').onclick=()=>{done=false;forced=false;document.body.classList.remove('ready','forming');document.querySelector('#skip').hidden=false;document.querySelector('#replay').hidden=true;ambient.classList.remove('visible');ambient.pause();video.currentTime=0;started=performance.now();video.play().catch(skip);};
video.addEventListener('ended',startAmbient);video.addEventListener('error',skip);addEventListener('resize',size);document.addEventListener('visibilitychange',()=>{if(!document.hidden){cancelAnimationFrame(frame);frame=requestAnimationFrame(draw);}});
document.fonts.ready.then(()=>{size();if(reduce){finish();video.pause();}else{video.play().catch(skip);frame=requestAnimationFrame(draw);}});

// Transition into the simulator: the water blurs and darkens into the simulator's
// still background while the title fades, then the simulator page opens.
const SIMULATOR='/simulator/';let leaving=false;
const pre=document.createElement('link');pre.rel='prefetch';pre.href=SIMULATOR;document.head.append(pre);
function enter(e){if(e)e.preventDefault();if(leaving||!document.body.classList.contains('ready'))return;leaving=true;try{sessionStorage.setItem('septiclear-arrive','1')}catch{}document.body.classList.add('leaving');setTimeout(()=>{location.href=SIMULATOR},reduce?0:900);}
document.querySelector('#start').addEventListener('click',enter);
addEventListener('wheel',e=>{if(e.deltaY>18)enter()},{passive:true});
addEventListener('keydown',e=>{if(['ArrowDown','PageDown',' '].includes(e.key)&&document.activeElement===document.body)enter(e)});
let touchY=null;addEventListener('touchstart',e=>{touchY=e.touches[0].clientY},{passive:true});
addEventListener('touchend',e=>{if(touchY!==null&&touchY-e.changedTouches[0].clientY>50)enter();touchY=null},{passive:true});
// Coming back with the browser's Back button: show the landing page again, not the faded state.
addEventListener('pageshow',e=>{if(e.persisted){leaving=false;document.body.classList.remove('leaving')}});
