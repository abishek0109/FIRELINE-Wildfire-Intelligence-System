import type { Cell, FireState } from '../types';
export const SIZE=64, RESOLUTION_M=100, STEP_MIN=10;
export function seededGrid(seed=2026): Cell[] {
  let n=seed>>>0; const rand=()=>{n=(1664525*n+1013904223)>>>0;return n/4294967296;};
  return Array.from({length:SIZE*SIZE},(_,i)=>{const x=i%SIZE,y=Math.floor(i/SIZE);const ridge=Math.sin(x/8)+Math.cos(y/11);const fuel=Math.min(1,Math.max(.08,.55+ridge*.12+(rand()-.5)*.25));return {state:0 as FireState,fuel,moisture:.18+rand()*.3,risk:0,intensity:0};});
}
export function ignite(grid:Cell[], x=31,y=31) { const next=grid.map(c=>({...c}));next[y*SIZE+x]={...next[y*SIZE+x],state:1,intensity:.6};return next; }
export function step(grid:Cell[], wind=0.55, moisture=0.24):Cell[] {
  const next=grid.map(c=>({...c}));
  for(let y=0;y<SIZE;y++) for(let x=0;x<SIZE;x++){const i=y*SIZE+x,c=grid[i]; if(c.state!==0) { if(c.state===1){next[i].state=2;next[i].intensity=Math.max(.08,c.intensity*.5);} continue; }
    let pressure=0; for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=SIZE||yy>=SIZE)continue;const n=grid[yy*SIZE+xx];if(n.state===1){const downwind=dx>0?wind:0.15;pressure+=.17+c.fuel*.15+downwind-c.moisture*.32-moisture*.2;}}
    const terrain=.02*Math.sin(x/9); const p=Math.max(0,Math.min(.92,pressure+terrain)); next[i].risk=p;
    // Deterministic threshold field; transparent demonstration only, not probabilistic fire physics.
    const threshold=((x*17+y*31+(x*y)%19)%100)/100;
    if(p>threshold){next[i].state=1;next[i].intensity=Math.min(1,p*c.fuel);}
  } return next;
}
export function summary(grid:Cell[]){const burning=grid.filter(c=>c.state===1).length,burned=grid.filter(c=>c.state===2).length;return {burning,burned,areaHa:+((burning+burned)*1).toFixed(1),contained:grid.every(c=>c.state!==1)};}
