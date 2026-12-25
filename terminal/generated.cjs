'use strict';

// Moonlake. The seed fixes the landscape. Only the stars, haze and reflected
// light change over time. One pixel is half a terminal cell.
const {abs, cos, exp, floor, hypot, min, max, round, sin, PI}=Math;
const tau=2*PI;
const clamp=n=>max(0,min(1,n));

module.exports=function moonlake({W,height:H,pixels,noise,tint,mix},
    {seed='moonlake',colors=[0x68acff,0xc68cff,0xffda96]}={}){
  let hash=2166136261;
  for(const char of seed)hash=Math.imul(hash^char.codePointAt(0),16777619);
  const random=(x,y=0)=>noise(x+(hash&65535),y+(hash>>>16));
  const [primary,secondary,highlight]=colors;
  const night=mix(0x030419,primary,.035);
  const twilight=mix(primary,secondary,.53);
  const moon=mix(highlight,0xffffff,.38);
  const shadow=tint(night,.45);
  const scale=min(H,W);
  const sky=min(H-1,max(1,round(H*(.66+.07*random(1)))));
  const mx=W*(.6+.21*random(2)),my=H*(.2+.09*random(3));
  const radius=max(.6,scale*(.077+.045*random(4)));
  const phase=random(5)<.35?2.2:.52+.65*random(6);
  const side=random(7)<.5?-1:1;
  const summit=.14+.25*random(8);
  const stars=[],mist=[];

  // Broken ridgelines from successive, smaller triangular peaks. Project a
  // ridge down the slope to pick out facets that face the moon.
  function ridge(x,layer){
    const u=x/W;
    let relief=0;
    for(let n=0;n<4;n++){
      const pos=u*(4+layer*2)*2**n;
      const j=floor(pos),f=pos-j;
      const a=random(j,10+4*layer+n),b=random(j+1,10+4*layer+n);
      relief+=((1-f)*a+f*b-.5)*.21*.49**n;
    }
    const valley=clamp(abs(u-mx/W)*3.8);
    const peak=clamp(1-abs(u-summit)*4.4);
    const level=[.56-.12*valley-.178*peak,.616-.07*valley,.686-.126*valley**2][layer];
    return min(sky-1,max(0,round(H*(level+relief*(.38+.64*valley)))));
  }
  const ridges=[0,1,2].map(k=>Array.from({length:W},(_,x)=>ridge(x,k)));
  const rock=[.31,.15,.04].map(k=>mix(night,twilight,k));
  for(let x=0;x<W;x++){
    const dx=x+.5-mx;
    const glow=exp(-abs(dx)/(.41*W));
    const horizon=mix(secondary,highlight,.92*glow);
    for(let y=0;y<sky;y++){
      const i=y*W+x,v=(y+.5)/sky,dy=y+.5-my;
      const r=hypot(dx,dy)/radius;
      const grain=random(x,y+80);
      let c=mix(night,primary,.62*v**1.72);
      c=mix(c,horizon,clamp((v-.24)*1.91)**2*(.49+.46*glow));
      c=mix(c,primary,.44*exp(-.88*max(0,r-1)));
      c=mix(c,highlight,.31*exp(-2*abs(r-1)));
      if(r<=1){
        const lit=hypot(dx/radius+side*phase*.88,dy/radius+phase*.43);
        c=lit>.99 ? mix(moon,highlight,.16+.11*dy/radius+.1*grain) : mix(night,primary,.18);
      }else if(y<ridges[0][x] && r>1.25 && grain<.014){
        stars.push({i,light:random(i,21),offset:tau*random(i,22),sky:c});
      }
      for(let k=0;k<3;k++){
        const depth=y-ridges[k][x];
        if(depth<0)continue;
        const facing=Math.sign(dx);
        const seam=sin((x+facing*depth*.65)*.79)+.32*sin(x*1.73+depth*.88);
        const j=min(W-1,max(0,x+facing*round(1+depth*.68+seam)));
        const sunlit=clamp((ridges[k][x]-ridges[k][j])/(1.5+depth*.34));
        const snow=(.22*clamp(seam)+sunlit)*exp(-depth/(.13*H))*(.51+.49*grain);
        c=mix(rock[k],horizon,[.72,.34,.09][k]*snow);
        const fog=clamp(1-(sky-y)/(.17*H))**2;
        c=mix(c,horizon,[.52,.43,.19][k]*fog);
      }
      pixels[i]=c;
      if(v>.39 && y<ridges[1][x] && r>.85)mist.push({i,v,u:x/W,sky:c});
    }
  }

  // Black spruce on the nearer shore. Use the same silhouettes as the
  // source of the rippled reflections so the banks stay attached.
  function spruce(x,base,h,c){
    for(let j=0;j<h;j++){
      const y=base-h+1+j;
      if(y<0 || y>=H)continue;
      const branches=(j*5.5/h)%1;
      const reach=floor(j*(.054+.14*branches+.067*random(x,j))+.38);
      const start=max(0,x-reach),end=min(W,x+reach+1);
      pixels.fill(c,y*W+start,y*W+end);
    }
  }
  for(let x=0;x<W;x++){
    if(random(x,41)>.57)spruce(x,ridges[2][x],round(scale*.053*random(x,42)),night);
  }
  const shore=W*(.29+.12*random(43));
  const bank=x=>min(H-1,round(H*(.63+.39*x/shore+.03*random(x,44))));
  for(let x=0;x<shore;x++){
    for(let y=bank(x);y<H;y++)pixels[y*W+x]=shadow;
  }
  for(let j=0;j<6;j++){
    const x=floor(shore*(j+.63*random(j,45))/6);
    const h=(.8+.52*random(j,46))*(.43-.061*j);
    spruce(x,bank(x),round(scale*h),shadow);
  }
  const backdrop=pixels.slice();
  const rows=[];
  for(let y=sky;y<H;y++){
    const depth=(y-sky)/(H-sky);
    rows.push({y,depth,offset:tau*random(y,46),reflect:(sky-1)*(1-depth)});
  }
  return time=>{
    const p=tau*(time%16)/16;
    pixels.set(backdrop);
    for(const {i,light,offset,sky} of stars){
      if(sky!==backdrop[i])continue;
      const k=(.16+.84*light**3)*(.73+.26*sin(offset+3*p));
      pixels[i]=mix(backdrop[i],moon,k);
    }
    for(const {i,v,u,sky} of mist){
      if(sky!==backdrop[i])continue;
      const wave=.48+.052*sin(6*u+p)+.022*sin(17*u+2*p);
      const k=clamp(1-abs(wave-v)*22)*(.09+.08*cos(21*u+3*p));
      pixels[i]=mix(backdrop[i],moon,round(k*64)/64);
    }
    for(const {y,depth,offset,reflect} of rows){
      const wave=offset+p*3;
      const span=1+depth*H*.045;
      const light=.56+.44*cos(offset+p*2);
      for(let x=0;x<W;x++){
        const i=y*W+x;
        if(backdrop[i]===shadow)continue;
        const a=x/scale*37+wave;
        // Whole cycles in p keep the reflection continuous at the loop.
        const ripple=sin(a)*.6+.4*cos(2*a-2*p+offset);
        const sy=min(sky-1,max(0,round(reflect+span*ripple)));
        const sx=min(W-1,max(0,x+round(span*sin(a+p))));
        const c=backdrop[sy*W+sx];
        const water=mix(night,c,.74-.37*depth);
        const beam=clamp(1-abs(x-mx+span*ripple*2)/(radius*(.55+1.13*depth)));
        const flash=beam*clamp(.5+.6*ripple+light*.65)**3*(.54+.41*light);
        pixels[i]=mix(water,moon,flash);
      }
    }
  };
};
