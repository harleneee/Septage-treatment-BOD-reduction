export const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v))
export const smooth=v=>{const u=clamp(v);return u*u*(3-2*u)}
export function timeline(data,plant){
 const list=[{kind:'collection',name:'Households',duration:3,description:'Wastewater collects in each household’s septic tank.'},...Array.from({length:3},(_,house)=>({kind:'collection',name:`Collecting from house ${house+1}`,house,duration:6,description:'The truck connects its hose and pumps septage into its tank.'})),{kind:'arrival',name:'Transport to the facility',duration:6,description:'The loaded vacuum truck drives to the receiving tank.'},{kind:'arrival',name:'Unloading septage',unload:true,duration:5,description:'The truck pumps its collected septage into the receiving tank.'},...data.stages.flatMap((stage,index)=>stage.present?[{kind:'treatment',name:stage.name,index,stage,duration:7,description:['Screens retain debris while grit settles.','Suspended solids settle into the sludge zone.','Aeration supports microorganisms as organic matter is removed.','Final polishing completes this treatment stage.'][index]}]:[]),{kind:'output',name:'Output',duration:4,description:plant==='Maynilad'?'Septage effluent continues to further sewage treatment.':'Effluent flows through the outlet into the receiving body of water.'}]
 let start=0;return list.map(p=>{const v={...p,start,end:start+p.duration};start=v.end;return v})
}
export function sceneState(time,phases,data){
 const houses=[0,1,2].map(i=>{const p=phases.find(p=>p.house===i);return 1-clamp((time-p.start-3)/2)})
 const pump=phases.find(p=>p.house!==undefined&&time>=p.start+2&&time<p.end)
 let truck={x:0,y:145,scale:1};let hose=null
 for(let i=0;i<3;i++){
  const p=phases.find(p=>p.house===i);if(time<p.start)break
  const previous=i?180+(i-1)*150:0,target=180+i*150
  truck={x:previous+(target-previous)*smooth((time-p.start)/2),y:145,scale:1}
  if(pump===p){const u=time-p.start;hose={house:i,extension:u<3?smooth(u-2):u>5?1-smooth(u-5):1,pumping:u>=3&&u<5}}
 }
 const drive=phases.find(p=>p.name==='Transport to the facility'),unload=phases.find(p=>p.unload)
 if(time>=drive.start){const u=clamp((time-drive.start)/6);const points=[[480,145],[850,145],[850,185],[5,185]];const k=Math.min(2,Math.floor(u*3)),f=smooth(u*3-k);truck={x:points[k][0]+(points[k+1][0]-points[k][0])*f,y:points[k][1]+(points[k+1][1]-points[k][1])*f,scale:1};hose=null}
 const unloaded=clamp((time-unload.start-1)/3)
 if(time>=unload.start&&time<unload.end)hose={unload:true,extension:time<unload.start+1?smooth(time-unload.start):time>unload.end-1?1-smooth(time-(unload.end-1)):1,pumping:time>=unload.start+1&&time<unload.end-1}
 const stage=i=>{const p=phases.find(p=>p.index===i),s=data.stages[i];if(!p)return {fill:0,process:1,bod:s.bod_out,active:false};const local=time-p.start;const process=smooth((local-2.5)/4);return {fill:clamp(local/2.5),process,bod:process===1?s.bod_out:s.bod_in+(s.bod_out-s.bod_in)*process,active:local>=0&&time<p.end}}
 const output=phases.at(-1)
 return {truck,hose,houses,load:(3-houses.reduce((a,b)=>a+b,0))/3*(1-unloaded),receiving:unloaded,settling:stage(1),bio:stage(2),output:clamp((time-output.start)/3),stage}
}

// Identical BOD concentrations must have identical illustrative particle counts.
export const particleCount=(bod,influent)=>bod<=0||influent<=0?0:Math.max(1,Math.round(38*Math.min(1,bod/influent)))
