// Four logarithmic arms drawn with single-column ASCII on a black sky.
const {atan2,cos,sin,hypot,log,exp,floor,min,max,PI}=Math;
const clamp=x=>min(1,max(0,x));
const letters=['',".'.",'.::',':;:','+*:','*+o','o+','oO','O0o','0&8','8$%','#8$','@@#'];

module.exports=function pinwheel({W,H,color,ink,glyph,noise,tint,mix}){
  // A terminal row is about two columns high. Keep the disc on the right
  // and scale both axes together when the window becomes narrow.
  const size=min(2*H,.68*W),cx=W-.51*size,cy=.505*H;
  const disc=[],stars=[];
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const i=y*W+x,dx=(x+.5-cx)/size,dy=2*(y+.5-cy)/size;
    const u=.987*dx-.16*dy,v=(.16*dx+.987*dy)/.83;
    const r=hypot(u,v),a=atan2(v,u);
    if(noise(x,y+143)<.0033+.022*exp(-((r-.39)**2)*130)){
      stars.push({i,phase:noise(i,38)*2*PI});
    }
    const rim=hypot(dx+.02,dy*1.03);
    if(rim>.47)continue;
    // Slight variations in pitch keep the arms from being exact copies.
    const angle=4*(a-2.68*log((r+.09)/.30)+.072*sin(2*a+9*r)+.064*sin(a-8*r));
    const core=exp(-((r/.097)**2));
    const length=.423-.033*cos(2*a)-.012*cos(a);
    const reach=exp(-((r/length)**4))*clamp((.47-rim)*14);
    const blue=mix(0x78acff,0xbe8aff,clamp((r-.195)*6.6));
    const pearl=mix(0xffeed2,0xf2f6ff,clamp(r*12));
    const tone=mix(pearl,blue,clamp((r-.085)*17));
    color[i]=tint(0x75675d,exp(-((r/.064)**2)));
    disc.push({i,r,angle,core,reach,tone,grain:noise(x,y+75),
      pick:noise(x,y+112),phase:noise(x,y+176)*2*PI});
  }
  return time=>{
    // A quarter turn brings the next arm to the starting position.
    const p=((time+3)%16)*PI/8;
    glyph.fill(null);
    ink.fill(0);
    for(const {i,phase} of stars){
      glyph[i]='.';
      ink[i]=tint(0xe0caff,.76+.24*sin(3*p+phase));
    }
    for(const {i,r,angle,core,reach,tone,grain,pick,phase} of disc){
      const arm=exp((cos(angle-p)-1)*(2+1.25*r));
      const pulse=sin(3*p+phase);
      const light=core*1.37+(1-core)*arm*reach*(.98+.05*cos(41*r-p*2));
      // Stable per-cell grain lets the tips fade out into scattered dots.
      const level=floor(10*light+grain+min(1,light*6)*(2.65*(grain-.5)+.32*pulse));
      if(level<1)continue;
      const group=letters[min(letters.length-1,level)];
      glyph[i]=group[floor(pick*group.length)];
      // Quantize the twinkle to avoid rewriting every star at every tick.
      const intensity=.66+.42*light+.28*grain+.16*pulse;
      ink[i]=tint(tone,Math.round(16*min(1.32,intensity))/16);
    }
  };
};
