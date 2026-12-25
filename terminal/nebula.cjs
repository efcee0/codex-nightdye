// Two square pixels per terminal cell. The space between clouds is RGB 0,0,0.
// These ramps share their shadows so the cool and warm clouds meet cleanly.
const violet = [0,0x110e2e,0x22174e,0x392184,0x5b32bf,0x9944e8,0xd57aff,0xffc6ff,0xfff5ff];
const rose   = [0,0x110e2e,0x22174e,0x4c1c65,0x882784,0xd63794,0xff6689,0xffab91,0xffebc7];
const ice    = [0,0x110e2e,0x22174e,0x23358a,0x2258c3,0x378deb,0x5cdaff,0x96fffc,0xe5ffff];
const starColors = [0x403a84,0x3964ac,0x9b499d,0x88c9fb,0xffe8c6];
const {sin,cos,floor,min,max,abs,PI} = Math;
const dither = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];

// A fixed lattice keeps the dust attached to the clouds as they move.
function turbulence(noise) {
  const grid=Float32Array.from({length:4096},(_,i)=>noise(i,83)-.5);
  function sample(x,y) {
    const a=floor(x),b=floor(y);
    const u=x-a,v=y-b;
    const i=a&63,j=(a+1)&63,k=(b&63)<<6,l=((b+1)&63)<<6;
    const s=u*u*(3-2*u),t=v*v*(3-2*v);
    return (grid[k+i]*(1-s)+grid[k+j]*s)*(1-t)+(grid[l+i]*(1-s)+grid[l+j]*s)*t;
  }
  return (x,y)=>sample(x,y)+.53*sample(x*2-y,y*2+x)+.26*sample(5*x,5*y)+.12*sample(10*x,10*y);
}

module.exports = function pixelNebula({W,height,pixels,noise}) {
  const field=turbulence(noise);
  // Outline of the two banks of gas. Each lobe has its own radii and density.
  const lobes=[
    [ .05,.75,.21,.087,.52],[.17,.69,.14,.127,.78],[.25,.63,.12,.116,.85],
    [ .34,.66,.14,.153,.85],[.40,.55,.105,.172,.91],[.50,.51,.162,.144,.93],
    [ .62,.44,.139,.191,1.00],[.69,.35,.11,.178,.94],[.78,.289,.159,.15,.87],
    [ .89,.26,.115,.139,.71],[.97,.165,.14,.099,.56],
    [ .39,.83,.087,.06,.43],[.53,.695,.12,.053,.61],[.64,.623,.114,.095,.57],
    [ .72,.53,.101,.149,.68],[.81,.47,.09,.076,.44],
    [ .31,.42,.08,.075,.52],[.41,.369,.112,.092,.65],[.535,.33,.11,.062,.49]
  ];
  const map=[];
  const stars=[];
  for(let y=0;y<height;y++) for(let x=0;x<W;x++) {
    const i=y*W+x,u=(x+.5)/W,v=(y+.5)/height;
    const warp=field(9*u,6*v+10), grain=field(16*u+17,10*v+5);
    const a=u+.048*warp, b=v+.109*warp+.058*grain;
    let density=0;
    for(const [cx,cy,rx,ry,strength] of lobes) {
      const d=((a-cx)/rx)**2+((b-cy)/ry)**2;
      const value=max(0,strength*(1.24-.74*d));
      // Round the visible joins between puffs while preserving a stepped rim.
      density=max(density,value)+.09*min(density,value);
    }
    if(density>.01){
      const dust=field(13*u+3,8*v+26);
      const seam=b-.79+.55*a+.076*sin(14*a)+.077*dust;
      const zone=a+.08*warp-.18*(v-.5);
      const ramp=zone<.34 ? ice : zone>.59 && seam<.095 ? rose : violet;
      const stipple=(dither[(y&3)*4+(x&3)]-7.5)/16;
      map.push({i,density,dust,seam,ramp,stipple,phase:7*a-3*b,grain});
    }
    const r=noise(i,92);
    if(r<.010) stars.push([i,noise(i,33)*PI*2,floor(noise(i,21)*3)]);
  }

  function point(x,y,c) {
    if(x>=0 && y>=0 && x<W && y<height) pixels[y*W+x]=c;
  }
  function flare(u,v,phase,large,c) {
    const x=floor(u*W),y=floor(v*height);
    const pulse=sin(phase);
    point(x,y,pulse<-.48?starColors[4]:0xffffff);
    const radius=large ? (pulse>.48?3:pulse>-.75?2:1) : (pulse>-.18?1:0);
    for(let k=1;k<=radius;k++){
      const shade=k===radius ? c[5] : k===1?c[8]:c[6];
      point(x,y-k,shade);point(x,y+k,shade);
      if(k<3){point(x-k,y,shade);point(x+k,y,shade);}
    }
    if(radius===3) for(const dx of [-1,1]) for(const dy of [-1,1]) point(x+dx,y+dy,c[3]);
  }
  return time=>{
    const p=time*PI/8;
    pixels.fill(0);
    for(const {i,density,dust,seam,ramp,stipple,phase,grain} of map) {
      const wave=sin(p+phase);
      const lane=abs(seam+.019*wave+.011*cos(2*p-phase));
      const hollow=max(0,1-lane*17);
      const edge=max(0,1-abs(lane-.069)*26);
      const level=6.74*density-1.61+1.89*dust+.75*grain-5.3*hollow+
        1.83*edge+.53*wave+.22*sin(2*p+grain*3+phase)+.93*stipple;
      pixels[i]=ramp[min(8,max(0,floor(level+.5)))];
    }
    for(const [i,phase,tone] of stars) {
      if(!pixels[i] || pixels[i]===violet[1]) {
        const t=sin(p*3+phase);
        pixels[i]=starColors[t>.97?4:t>.76?3:tone];
      }
    }
    // Pixel sprites with stepped twinkle frames. Leave the upper left quiet.
    flare(.207,.256,2*p+3.7,true,ice);
    flare(.075,.439,3*p+1.6,false,rose);
    flare(.319,.682,2*p+.9,true,ice);
    flare(.486,.415,3*p+3.1,false,violet);
    flare(.646,.365,2*p+4.1,true,rose);
    flare(.800,.754,2*p+1.2,true,violet);
    flare(.52,.856,3*p+.5,false,ice);
    flare(.909,.538,2*p+5.5,false,rose);
  };
};
