import test from 'node:test'
import assert from 'node:assert/strict'
import { timeline, sceneState, particleCount } from '../src/components/animationTimeline.js'
const data={c0:700,c_eff:7.7,limit:50,stages:[{present:false,bod_in:700,bod_out:700},{present:true,name:'Settling',bod_in:700,bod_out:121},{present:true,name:'Biological',bod_in:121,bod_out:7.7},{present:false,bod_in:7.7,bod_out:7.7}]}
const phases=timeline(data,'Baliwag')
test('tanks remain empty until the truck starts unloading',()=>{for(let t=0;t<=28;t+=.2){const s=sceneState(t,phases,data);assert.equal(s.receiving,0);assert.equal(s.settling.fill,0);assert.equal(s.bio.fill,0);assert.equal(s.output,0)}})
test('truck follows a continuous route including every phase boundary',()=>{let prev=sceneState(0,phases,data).truck;for(let t=.01;t<=50;t+=.01){const next=sceneState(t,phases,data).truck;assert.ok(Math.hypot(next.x-prev.x,next.y-prev.y)<8,`jump at ${t}`);prev=next}})
test('house pumping drains one tank and accumulates truck load',()=>{for(let i=0;i<3;i++){const p=phases.find(p=>p.house===i),s=sceneState(p.start+4,phases,data);assert.equal(s.hose.house,i);assert.equal(s.hose.pumping,true);assert.equal(s.houses[i],.5);assert.ok(Math.abs(s.load-(i+.5)/3)<1e-9)}})
test('treatment begins only after filling and reaches model endpoint',()=>{for(const p of phases.filter(p=>p.stage)){const early=sceneState(p.start+1,phases,data).stage(p.index);assert.equal(early.bod,p.stage.bod_in);assert.equal(early.process,0);const end=sceneState(p.end,phases,data).stage(p.index);assert.equal(end.bod,p.stage.bod_out);assert.equal(end.fill,1)}assert.equal(sceneState(50,phases,data).output,1)})

test("truck keeps the same size throughout playback",()=>{for(let t=0;t<=50;t+=.05)assert.equal(sceneState(t,phases,data).truck.scale,1)})

test("particle density follows BOD across treatment and output",()=>{assert.equal(particleCount(7.7,700),1);assert.equal(particleCount(0,700),0);assert.ok(particleCount(121,700)>particleCount(7.7,700));const end=sceneState(50,phases,data);assert.equal(particleCount(end.bio.bod,data.c0),particleCount(data.c_eff,data.c0))})
