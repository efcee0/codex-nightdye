// Procedural space art for a grid whose cells are roughly twice as tall as wide.
// Make the noise field once. Bilinear sampling lets dust drift by sub-cell amounts.
const {abs,exp,cos,sin,atan2,sqrt,hypot,max,min,floor}=Math;
const tau=2*Math.PI;
const clamp=x=>max(0,min(1,x));
const gauss=x=>exp(-x*x);
function cloud(seed,noise) {
  const grid=256,field=new Float32Array(grid*grid);
  for(let i=0;i<field.length;i++)field[i]=noise(i,seed);
  function sample(x,y){
    const a=floor(x),b=floor(y),u=x-a,v=y-b;
    const x0=a&255,x1=(a+1)&255,y0=(b&255)*grid,y1=((b+1)&255)*grid;
    const s=u*u*(3-2*u), t=v*v*(3-2*v);
    return (field[y0+x0]*(1-s)+field[y0+x1]*s)*(1-t)+(field[y1+x0]*(1-s)+field[y1+x1]*s)*t;
  }
  return (x,y)=>{
    let f=0,k=.55;
    for(let j=0;j<5;j++){
      f+=k*(sample(x,y)-.5);
      const tmp=x;
      x=1.75*x-1.05*y+3.1; y=1.05*tmp+1.75*y+7.4;
      k*=.54;
    }
    return f;
  };
}

function spaceScene(scene,{W,H,ratio,color,sky,spark,tint,rgb,mix,noise,random}){
  const count=W*H;
  const glint=(i,light,tone=0xe1f5ff)=>{
    const x=i%W,y=floor(i/W);
    if(light>.6 && x>0 && x<W-1 && y>0 && y<H-1) {
      for(const d of [-W,-1,1,W])color[i+d]=mix(color[i+d],tone,light*(abs(d)===1?.235:.11));
    }
    spark(i,light>.64?'+':'·',tint(tone,light));
  };
  const points=Array.from({length:count},(_,i)=>{
    const x=((i%W+.5)/W-.535)*ratio, y=(floor(i/W)+.5)/H-.5;
    return [x,y,hypot(x,y),atan2(y,x)];
  });
  if(scene<9) {
    const fbm=cloud(scene,noise);
    const field=points.map(([x,y,r,a])=>{
      const haze=fbm(x*4.6+1,y*4.6);
      const curls=fbm(x*10.7+11.5+haze,y*10.7+3.6-haze);
      const tendrils=fbm(r*37+sin(a)*6,cos(a)*8+r*4);
      return [haze,curls,tendrils];
    });
    return t=>{
      for(let i=0;i<count;i++){
        const [x,y,r,a]=points[i], [gas,dust,rays]=field[i];
        const roll=sin(t*.17+6*x+4*y), drift=cos(t*.123+3*x-6*y);
        const swirl=gas+.34*dust+.082*roll;
        if(scene===6) {
          // A stellar nursery with a backlit dust lane and hot blue core.
          const height=y+.275*x+.075*sin(x*7+t*.11);
          const depth=gauss((height+swirl*.58)*3.9)*gauss(x*.99);
          const lane=gauss((height+swirl*.36+dust*.13-.032*drift)*16);
          const red=depth*clamp(.82+swirl*2.5+.54*dust)*(1-.91*lane);
          const blue=gauss((height+swirl*.63-.08)*5)*gauss((x-.32)*1.91)*(1.1+gas);
          const core=gauss((r+swirl*.11)*6.9)*(.87+.12*roll);
          const dustLight=depth*gauss((lane-.6)*4)*.46;
          color[i]=rgb(9+198*red+49*blue+249*core+152*dustLight,
                       6+44*red+63*blue+206*core+80*dustLight,
                       28+105*red+147*blue+174*core+49*dustLight);
        }else if(scene===7) {
          // Two intertwined, expanding shock fronts in a wide field of dust.
          const flow=y+.29*sin(3.86*x+.13*t)+.07*sin(9*x-.14*t);
          const gap=flow+.34*swirl-.043*drift;
          const ribbon=gauss(gap*6.7)*(.7+gas);
          const filament=gauss((gap+dust*.08)*31);
          const second=gauss((gap+.08+.1*gas)*47);
          const copper=gauss((flow+.155-.045*roll+.21*dust)*16)*(.75+.65*swirl);
          const ice=gauss((gap-.086+.15*gas)*17)*.48;
          color[i]=rgb(4+29*ribbon+154*filament+224*copper+82*second,
                       12+110*ribbon+126*filament+88*copper+182*ice+159*second,
                       27+157*ribbon+110*filament+29*copper+198*ice+105*second);
        }else{
          // A foreshortened shell with a dark cavity and radial wisps.
          const ring=hypot(x*.78,y*1.13)+.028*sin(5*a+t*.19)+.036*dust+.015*roll;
          const threads=.81+.39*sin(65*a+2*sin(r*34)+t*.36)+rays;
          const halo=gauss((ring-.325)*8.1)*(.79+swirl+.27*threads);
          const edge=gauss((ring-.292-.031*gas)*25)*(.76+1.25*swirl+.29*threads);
          const gasShell=gauss((ring-.219)*13)*(1+.74*swirl);
          const center=gauss(ring*5.9);
          color[i]=rgb(6+175*halo+103*edge+18*gasShell,8+48*halo+112*edge+154*gasShell+26*center,
                       24+55*halo+73*edge+167*gasShell+50*center);
        }
      }
      sky(t);
      for(let n=0;n<8;n++) {
        const x=n===0&&scene!==7?.535:noise(n,scene+1), y=n===0&&scene!==7?.50:noise(n,scene+18);
        glint(floor(y*H)*W+floor(x*W),n?.63+.24*sin(n+t*.82):1,n%2?0xffdecd:0xcfeaff);
      }
    };
  }
  if(scene===9){
    return t=>{
      sky(t);
      const tilt=.31+.045*sin(t*.091), ca=cos(tilt),sa=sin(tilt);
      const opening=.25+.05*sin(t*.14),radius=min(.241,ratio*.275);
      for(let i=0;i<count;i++){
        const [x,y,r]=points[i];
        const u=(x*ca-y*sa)/radius,v=(x*sa+y*ca)/radius;
        const d=r/radius,ring=hypot(u,v/opening);
        const edge=gauss((d-1)*6);
        color[i]=rgb(8+47*edge+14*gauss(y*4),9+33*edge,27+68*edge+23*gauss(y*4));
        if(d<=1){
          const z=sqrt(1-d*d),light=clamp(.23+.82*z-.59*u-.38*v);
          const bands=sin(24*v+sin(6*u+t*.28)*.32)+.6*sin(51*v+.3*cos(3*u-t*.22));
          const shade=(.16+.84*light)*(.87+.125*bands);
          color[i]=rgb(234*shade+13,162*shade+13,98*shade+30+32*(1-z));
          spark(i,null,0);
        }
        if((v>0||d>1)&&ring>1.22&&ring<2.19) {
          const gap=(ring>1.76&&ring<1.89)?.22:1;
          const line=.8+.16*sin(ring*43)+.094*cos(ring*23);
          const intensity=clamp((2.2-ring)*5)*line*gap*(.87+.12*cos(t*.35+u*2));
          color[i]=mix(color[i],ring>1.87?0xcdbafa:0xffdea4,intensity);
          spark(i,null,0);
          if(intensity>.73 && abs(v)<.45)spark(i,'─',0xffdfba);
        }
      }
    };
  }
  if(scene===10){
    return t=>{
      sky(t);
      const angle=.14+.038*sin(t*.12),ca=cos(angle),sa=sin(angle);
      const radius=min(.218,ratio*.27);
      for(let i=0;i<count;i++){
        const [x,y,r,a]=points[i];
        const u=(x*ca-y*sa)/radius, v=(x*sa+y*ca)/radius,d=r/radius;
        const ring=gauss((d-1.025)*13);
        const lens=gauss((d-1.23)*5.5)*(.76+.22*cos(a*5-t*.61));
        const belt=v-.22*gauss(u*.98);
        const ripples=sin(t*1.24-abs(u)*11+a*3)*.16+sin(t*.93+u*7)*.12;
        const disk=gauss(belt*6.8)*exp(-abs(u)*.22)*(1.35+ripples);
        const space=d<1?.025:1;
        const cloud=gauss(v*1.95)*gauss(u*.44)*space;
        const energy=(1.08*ring+.99*lens)*space+1.3*disk+.46*cloud;
        const hot=ring*space+disk;
        color[i]=rgb(3+10*space+277*energy,3+7*space+100*energy+92*hot,10+17*space+37*energy+86*hot);
        if(d<1.35||disk>.25)spark(i,null,0);
        if(disk>.84)spark(i,'─',0xffefbb);
      }
    };
  }
  const particles=Array.from({length:Math.floor(count*.099)},(_,n)=>[noise(n,41)*tau,noise(n+66,4),noise(n,71)]);
  return t=>{
    for(let i=0;i<count;i++){
      const [,,r,a]=points[i];
      const nebula=gauss(r*3.3)*(.77+.15*sin(a*7+t*.11)+random[i]*.18);
      color[i]=rgb(5+49*nebula,8+67*nebula,19+142*nebula);
    }
    const focalX=W*(.535+.046*sin(t*.17)),focalY=H*(.5+.069*cos(t*.18));
    for(const [angle,offset,speed] of particles) {
      const p=(t*(.067+.124*speed)+offset)%1;
      const a=angle+.14*sin(t*.12);
      const dx=cos(a)*W*.84,dy=sin(a)*H*.86;
      const tone=speed>.8?0xffcfac:speed>.44?0x97d2ff:0xe9edff;
      const length=floor(6*p**4);
      for(let j=length;j>=0;j--){
        const scale=.013+p**2.4-j*.012;
        const x=floor(focalX+dx*scale),y=floor(focalY+dy*scale);
        if(x>=0&&x<W&&y>=0&&y<H) {
          const i=y*W+x,intensity=clamp((p+.2)*(1-j/(length+1)));
          const ch=j?'·':p>.81?'+':p>.57?'•':'.';
          if(p>.67)color[i]=mix(color[i],tone,.37*intensity);
          spark(i,ch,tint(tone,intensity));
        }
      }
    }
  };
}
module.exports=spaceScene;
