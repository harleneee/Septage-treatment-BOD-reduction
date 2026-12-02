import { useEffect, useMemo, useRef, useState } from 'react'
import { timeline, sceneState } from './animationTimeline.js'
import TreatmentScene from './TreatmentScene.jsx'
import './animation-v2.css'
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const fmt=v=>Number(v).toLocaleString('en-US',{maximumFractionDigits:2})
export default function AnimationPanel({run,stale,error}) {
 const data=useMemo(()=>JSON.parse(run.html.match(/const P = (\{[^\n]+\});/)[1]),[run])
 return <div>{stale&&<p className="animation-status">Inputs changed. Run again to animate the new values.</p>}{error&&<p role="alert">{error}</p>}<Playback key={run.id} data={data} plant={JSON.parse(run.inputs).plant}/></div>
}
function Playback({data,plant}) {
 const reduced=useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches)
 const phases=useMemo(()=>timeline(data,plant),[data,plant])
 const total=phases.at(-1).end
 const [time,setTime]=useState(reduced.current?total:0),[playing,setPlaying]=useState(!reduced.current),[speed,setSpeed]=useState(4),[width,setWidth]=useState(1200)
 useEffect(()=>{setSpeed(4)},[])
 const box=useRef(null)
 useEffect(()=>{const r=new ResizeObserver(([e])=>setWidth(e.contentRect.width));r.observe(box.current);return ()=>r.disconnect()},[])
 useEffect(()=>{if(!playing)return;let id,last;const tick=now=>{if(last!==undefined)setTime(t=>Math.min(total,t+Math.min((now-last)/1000,.1)*speed));last=now;id=requestAnimationFrame(tick)};id=requestAnimationFrame(tick);return ()=>cancelAnimationFrame(id)},[playing,speed,total])
 useEffect(()=>{if(time>=total)setPlaying(false)},[time,total])
 const phase=phases.find(p=>time<p.end)||phases.at(-1),progress=clamp((time-phase.start)/phase.duration,0,1)
 const seek=t=>{setTime(clamp(t,0,total));setPlaying(false)}
 const scene=sceneState(time,phases,data)
 const missing=data.stages.flatMap((s,i)=>s.present?[]:[i+1])
 const values=[scene.receiving>0?fmt(data.c0):'—',scene.settling.fill>0?fmt(scene.settling.bod):'—',scene.bio.fill>0?`${fmt(data.stages[2].bod_in)} → ${fmt(scene.bio.bod)}`:'—',scene.output>0?fmt(data.c_eff):'—']
 return <section ref={box} aria-label="Treatment animation" className="animation-v2" style={{height:1030*width/1200}}><div className="animation-v2-canvas" data-phase={phase.kind} data-playing={playing} style={{transform:`scale(${width/1200})`}}>
  <h2>Inside the treatment process</h2><p className="animation-subtitle">{plant} / {phase.name}</p><span className="animation-disclaimer">Illustrative playback</span>
  <TreatmentScene time={time} phases={phases} data={data} plant={plant}/>
  {['1. Screening & grit removal','2. Solids separation','3. Biological treatment','4. Polishing & disinfection'].map((name,i)=><div className={'animation-reading reading-'+i} key={name}><span>{name}</span><strong>{values[i]}{values[i]!=='—'?' mg/L':''}</strong></div>)}
  <p className="animation-bypass">{missing.length?`Stages ${missing.join(' and ')} are not present in this preset; the flow bypasses them.`:'All four treatment stages are included in this preset.'}</p>
  <div className="animation-explanation"><div><strong>{phase.name}</strong><p>{phase.description}</p></div><span>{phase.stage?`${fmt(phase.stage.removal_fraction*100*scene.stage(phase.index).process)}% removed at this stage`:phase.kind==='output'?`${data.passed?'Pass':'Fail'} · ${fmt(data.c_eff)} ${data.passed?'≤':'>'} ${fmt(data.limit)} mg/L`:phase.kind==='arrival'?`${fmt(data.flow)} m³/day`:''}</span></div>
  <div className="animation-controls"><button onClick={()=>{if(time>=total)setTime(0);setPlaying(p=>!p)}}>{playing?'Pause':'Play'}</button><button onClick={()=>{setTime(0);setPlaying(true)}}>Replay</button>{['collection','arrival','treatment','output'].map(kind=><button key={kind} aria-current={phase.kind===kind?'step':undefined} className="animation-step" onClick={()=>{if(kind==='output'){seek(total)}else{setTime(phases.find(p=>p.kind===kind)?.start??0);setPlaying(true)}}}>{kind[0].toUpperCase()+kind.slice(1)}</button>)}<select aria-label="Playback speed" value={speed} onChange={e=>setSpeed(Number(e.target.value))}><option value="0.5">0.5× speed</option><option value="1">1× speed</option><option value="2">2× speed</option><option value="4">4× speed</option><option value="6">6× speed</option></select></div>
  <input className="animation-seek" aria-label="Animation progress" type="range" min="0" max={total} step="0.05" value={time} onChange={e=>seek(Number(e.target.value))}/>
 </div></section>
}
