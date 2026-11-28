const fs=require('fs');
const t0=performance.now();
const day=JSON.parse(fs.readFileSync('day.json'));
const {coords,names,work}=JSON.parse(fs.readFileSync('coords.json'));
const tParse=performance.now()-t0;
const N=day.stops.length;
const dist=(a,b)=>{const r=Math.PI/180,x=(b[1]-a[1])*r*Math.cos((a[0]+b[0])*r/2),y=(b[0]-a[0])*r;return 6371000*Math.hypot(x,y)};
const walk=m=>m*1.3/1.25;
const t1=performance.now();
// connections: [dep, arr, from, to, trip]
const conns=[];
day.journeys.forEach((j,trip)=>{const a=j[2];for(let i=0;i+5<a.length;i+=3){conns.push([a[i+2],a[i+4],a[i],a[i+3],trip])}});
conns.sort((x,y)=>x[0]-y[0]);
const foot=Array.from({length:N},()=>[]);
for(let i=0;i<N;i++)for(let k=i+1;k<N;k++){if(Math.abs(coords[i][0]-coords[k][0])>0.004)continue;const m=dist(coords[i],coords[k]);if(m<=300){foot[i].push([k,walk(m)]);foot[k].push([i,walk(m)])}}
const target=new Map();for(let i=0;i<N;i++){const m=dist(coords[i],work);if(m<=2000)target.set(i,walk(m))}
const tBuild=performance.now()-t1;
const home=day.stops.indexOf('NSR:StopPlace:32541');
const XFER=60;
function search(start){
  const arr=new Float64Array(N).fill(Infinity), board=new Int32Array(day.journeys.length).fill(-1), prev=new Array(N).fill(null);
  arr[home]=start;
  let lo=0,hi=conns.length;while(lo<hi){const mid=(lo+hi)>>1;if(conns[mid][0]<start)lo=mid+1;else hi=mid}
  let best=Infinity,bestStop=-1;
  for(let i=lo;i<conns.length;i++){const c=conns[i];if(c[0]>best)break;
    if(board[c[4]]===-1&&arr[c[2]]<=c[0])board[c[4]]=i;
    if(board[c[4]]!==-1&&c[1]<arr[c[3]]-XFER){
      const s=c[3];arr[s]=c[1]+XFER;prev[s]=[board[c[4]],i];
      for(const [o,w] of foot[s])if(c[1]+w+XFER<arr[o]){arr[o]=c[1]+w+XFER;prev[o]=[board[c[4]],i,s]}
      if(target.has(s)){const f=c[1]+target.get(s);if(f<best){best=f;bestStop=s}}
    }}
  const legs=[];let s=bestStop;while(s!==-1&&prev[s]){const [b,e]=prev[s];legs.unshift(`${day.journeys[conns[b][4]][0]} ${names[conns[b][2]]}→${names[conns[e][3]]}`);s=conns[b][2]}
  return {best,legs};
}
const hm=s=>{const m=Math.round(s/60);return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')};
const t2=performance.now();let n=0;const out=[];
for(let h=6*3600;h<=9*3600;h+=300){const r=search(h);n++;if(h%1800===0)out.push(`${hm(h)} → ${hm(r.best)}  ${r.legs.join(' | ')}`)}
const tSearch=(performance.now()-t2)/n;
console.log(`parse ${tParse.toFixed(0)} ms, build ${tBuild.toFixed(0)} ms (${conns.length} connections), one search ${tSearch.toFixed(1)} ms`);
console.log(out.join('\n'));
