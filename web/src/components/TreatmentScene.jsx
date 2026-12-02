import { useId } from 'react'
import { sceneState, particleCount } from './animationTimeline.js'
const asset=n=>`/animation-v2/${n}.svg`
const specs=[
 {name:'imgReceivingTank',x:49,y:164,w:245,h:248,path:'M13 81 L61 55 L231 73 V187 L183 214 L13 195 Z',top:65,bottom:213},
 {name:'imgSolidsSeparator',x:322,y:182,w:172,h:210,path:'M9 57 Q86 20 163 57 V108 L96 180 Q86 188 76 180 L9 108 Z',top:50,bottom:182},
 {name:'imgBiologicalReactor',x:544,y:152,w:255,h:268,path:'M10 79 Q127 30 244 79 V210 Q127 265 10 210 Z',top:73,bottom:240},
 {name:'imgFinalOutputVessel',x:855,y:212,w:159,h:197,path:'M9 59 Q80 22 150 59 V147 Q80 180 9 147 Z',top:56,bottom:171}
]
function color(bod,data){const u=Math.min(1,Math.max(0,Math.log(Math.max(bod,1)/Math.max(data.limit,1))/Math.log(Math.max(data.c0/data.limit,1.01))));return `rgb(${Math.round(50+105*u)},${Math.round(175-65*u)},${Math.round(198-132*u)})`}
function Tank({spec,fill,bod,process=0,active,time,kind,data,uid}){
 const y=spec.bottom-(spec.bottom-spec.top)*fill,clip=uid+kind
 return <g transform={`translate(${spec.x} ${spec.y})`} data-tank={kind} data-fill={fill.toFixed(3)} data-bod={bod}>
  <defs><clipPath id={clip}><path d={spec.path}/></clipPath><linearGradient id={clip+'water'} x2="0" y2="1"><stop stopColor={color(bod,data)} stopOpacity=".9"/><stop offset="1" stopColor={color(bod,data)} stopOpacity=".55"/></linearGradient></defs>
  <image href={asset(spec.name+'-back')} width={spec.w} height={spec.h}/>
  <g clipPath={`url(#${clip})`} opacity={fill>0?1:0}>
   <path d={`M0 ${y} Q${spec.w*.25} ${y-4*Math.sin(time*2)} ${spec.w*.5} ${y} T${spec.w} ${y} V${spec.h} H0Z`} fill={`url(#${clip}water)`}/>
   <ellipse cx={spec.w/2} cy={y+2} rx={spec.w*.48} ry="10" fill={color(bod,data)} opacity=".45"/>
   {Array.from({length:particleCount(bod,data.c0)},(_,i)=>{const x=15+(i*43%(spec.w-30));let py=y+12+(i*29%Math.max(1,spec.bottom-y-20));if(kind==='settling')py+=(spec.bottom-py)*process;const opacity=.65;return <circle key={i} cx={x} cy={py} r={1.5+i%2} fill="#d8ba7e" opacity={opacity}/>})}
   {kind==='settling'&&<path d={`M0 ${spec.bottom-30*process} Q90 ${spec.bottom-45*process} 180 ${spec.bottom-30*process} V220 H0Z`} fill="#4e4130" opacity={process}/>}
   {kind==='bio'&&active&&Array.from({length:26},(_,i)=><circle key={'b'+i} cx={25+i*31%205} cy={spec.bottom-((time*26+i*17)%Math.max(1,spec.bottom-y))} r={2+i%3} stroke="#c0f5fb" strokeWidth="1" fill="none" opacity=".75"/>)}
  </g>
  <image href={asset(spec.name+'-front')} width={spec.w} height={spec.h}/>
 </g>
}
export default function TreatmentScene({time,phases,data,plant}){
 const uid=useId().replace(/:/g,''),s=sceneState(time,phases,data),truck=s.truck
 const hose=s.hose,tx=truck.x+20*truck.scale,ty=truck.y+45*truck.scale
 const hx=hose?.unload?155:245+(hose?.house??0)*150,hy=hose?.unload?330:120
 const hosePath=`M${tx} ${ty} Q${tx-20} ${hy+35} ${hx} ${hy}`
 return <svg className="treatment-scene" viewBox="0 0 1080 710" role="img" aria-label="Septage is collected, unloaded, settled and biologically treated">
  <image href={asset('imgCollectionGround')} x="172" y="51" width="736.5" height="96"/>
  {['One','Two','Three'].map((n,i)=><g key={n}><image href={asset('imgHouse'+n)} x={206+i*150} y={i===1?-3:6} width="99.5" height="132.2"/><defs><clipPath id={uid+'house'+i}><path d={`M${222+i*150} 112 L${271+i*150} 120 V132 L${222+i*150} 124Z`}/></clipPath></defs><rect clipPath={`url(#${uid+'house'+i})`} x={219+i*150} y={132-22*s.houses[i]} width="56" height={22*s.houses[i]} fill="#987343" opacity=".9"/><text x={247+i*150} y="148" textAnchor="middle" fill="#a5bcc7" fontSize="11">House {i+1}</text></g>)}
  <g transform="translate(0 120)"><image href={asset('imgGrounding')} x="37" y="386" width="990" height="43"/>
  <image href={asset('imgSeparatorSupport')} x="327" y="287" width="156" height="124"/>
  <Tank spec={specs[0]} fill={s.receiving} bod={data.c0} time={time} kind="receiving" data={data} uid={uid}/>
  <Tank spec={specs[1]} {...s.settling} time={time} kind="settling" data={data} uid={uid}/>
  <Tank spec={specs[2]} {...s.bio} time={time} kind="bio" data={data} uid={uid}/>
  <Tank spec={specs[3]} fill={s.output} bod={data.c_eff} time={time} kind="output" data={data} uid={uid}/>
  {[['imgReceivingToSeparatorPipe',267,242,69,75,s.settling.fill],['imgSeparatorToReactorPipe',478,262,83,70,s.bio.fill],['imgReactorToOutputPipe',779,265,91,63,s.output]].map(([name,x,y,w,h,fill])=><g key={name}><image href={asset(name)} x={x} y={y} width={w} height={h}/>{fill>0&&fill<1&&<path d={`M${x} ${y+h-12} H${x+w*.45} V${y+16} H${x+w}`} fill="none" stroke="#b3dfd7" strokeWidth="3" strokeDasharray="4 9" strokeDashoffset={-time*28}/>}</g>)}
  <image href={asset('imgCleanOutlet')} x="1002" y="318" width="42.5" height="41"/>
  </g><path d="M15 245 H1030" stroke="#426371" strokeWidth="1" strokeDasharray="5 8" opacity=".5"/><g transform={`translate(${truck.x} ${truck.y}) scale(${truck.scale})`} data-truck-x={truck.x} data-truck-y={truck.y}>
   <image href={asset('imgVacuumTruck')} width="201" height="97"/>
   <rect x="53" y="34" width="48" height="9" rx="3" fill="#132f3b"/><rect x="53" y="34" width={48*s.load} height="9" rx="3" fill="#c6a06c"/>
  </g>
  <g data-destination={plant==='Maynilad'?'further-treatment':'receiving-water'}>
   <path d="M1040 479 V635 Q1040 650 1025 650" fill="none" stroke="#456c7a" strokeWidth="11"/>
   <path d="M1040 479 V635 Q1040 650 1025 650" fill="none" stroke="#94c4ce" strokeWidth="2"/>
   {plant==='Maynilad'?<g>
    <rect x="620" y="638" width="408" height="62" rx="15" fill="#153b4c" stroke="#538a9a"/>
    <text x="642" y="664" fill="#e8f4f6" fontSize="16">Further sewage treatment</text>
    <text x="642" y="686" fill="#a5bcc7" fontSize="13">Septage effluent continues to the sewage plant</text>
   </g>:<g>
    <defs><linearGradient id={uid+'river'} x2="0" y2="1"><stop stopColor="#286b81" stopOpacity=".8"/><stop offset="1" stopColor="#123c50"/></linearGradient></defs>
    <path d="M16 650 Q150 641 280 650 T550 650 T820 650 T1064 650 V700 H16Z" fill={`url(#${uid}river)`}/>
    <path d="M16 650 Q150 641 280 650 T550 650 T820 650 T1064 650" fill="none" stroke="#73b4c4" strokeWidth="1.5"/>
    <text x="35" y="679" fill="#d6ebef" fontSize="15">Receiving body of water</text>
    {Array.from({length:15},(_,i)=><path key={i} d={`M${300+i*48} ${663+i%3*11} q12 ${Math.sin(time+i)*2} 25 0`} fill="none" stroke="#94d5df" strokeWidth="1" opacity=".4"/>)}
    {s.output>.7&&<ellipse cx="1025" cy="656" rx={18+(time*8%18)} ry="5" fill="none" stroke={color(data.c_eff,data)} strokeWidth="2" opacity=".75"/>}
   </g>}
   {s.output>.7&&<path d="M1040 479 V635 Q1040 650 1025 650" fill="none" stroke={color(data.c_eff,data)} strokeWidth="5" strokeDasharray="8 5" strokeDashoffset={-time*30}/>}
  </g>
  {hose&&<g data-pumping={hose.pumping}><path d={hosePath} fill="none" stroke="#557f8b" strokeWidth="7" pathLength="1" strokeDasharray={`${hose.extension} 1`}/>{hose.pumping&&<path d={hosePath} fill="none" stroke="#c4a16a" strokeWidth="3" strokeDasharray="5 6" strokeDashoffset={time*(hose.unload?-35:35)}/>}</g>}
 </svg>
}
