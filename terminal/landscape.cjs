'use strict';

// Landmarks use a 128 × 72 drawing grid, anchored to the right-hand cliff.
// Keep the same scale on both axes, even in a very wide or tall terminal.
const {PI,sin,cos,min,max,round,floor,hypot,abs}=Math;
const tau=2*Math.PI;
function landscape({W,height,pixels,mix,noise}, {sky,ridges,cliff,rock}) {
  const scale=min(height/72,W/80);
  const X=x=>W+round((x-128)*scale);
  const Y=y=>round(height*.6+(y-43.2)*scale);
  function dot(x,y,c) {
    if(x>=0 && x<W && y>=0 && y<height) pixels[y*W+x]=c;
  }
  function path(color,points,radius=0) {
    const r=floor(radius*scale);
    for(let j=2;j<points.length;j+=2){
      const x=X(points[j-2]),y=Y(points[j-1]);
      const dx=X(points[j])-x,dy=Y(points[j+1])-y;
      const steps=max(1,abs(dx),abs(dy));
      for(let n=0;n<=steps;n++){
        const px=x+round(dx*n/steps),py=y+round(dy*n/steps);
        for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++){
          if(a*a+b*b<=(r+.3)**2)dot(px+a,py+b,color);
        }
      }
    }
  }
  function box(color,x,y,w,h){
    for(let py=Y(y);py<max(Y(y)+1,Y(y+h));py++)
      for(let px=X(x);px<max(X(x)+1,X(x+w));px++)dot(px,py,color);
  }
  function profile(points,u){
    for(let j=2;j<points.length;j+=2){
      const [x0,y0,x1,y1]=points.slice(j-2,j+2);
      if(u<=x1)return y0+(y1-y0)*(u-x0)/(x1-x0);
    }
    return points.at(-1);
  }
  // The horizon spans the whole window. Successive ridges occlude the last.
  for(let y=0;y<height;y++){
    // Use solid background cells in the quiet upper sky.
    const v=(y<height*.65?y-y%2:y)*72/height;
    const j=sky.findIndex(([stop])=>stop>v);
    const [start,c]=sky[j-1],[end,d]=sky[j];
    pixels.fill(mix(c,d,(v-start)/(end-start)),y*W,(y+1)*W);
  }
  const edge=[],layer=new Uint8Array(pixels.length);
  for(let x=0;x<W;x++){
    const u=x*128/W;
    for(const [i,[shade,light,points]] of ridges.entries()){
      const crest=profile(points,u)+.48*sin(.95*u+i*3)+.63*(noise(x,27+i)-.5);
      const top=round(height*crest/72);
      for(let y=top;y<height;y++){
        const depth=(y-top)/scale;
        const k=max(0,1-depth/6)*(.6+.24*cos(u*.78+depth*.7)+.16*noise(x,y));
        pixels[y*W+x]=mix(shade,light,k);
        layer[y*W+x]=i+1;
      }
    }
    // A broken lip and diagonal seams pick out the faces of the rock.
    const a=128+(x-W)/scale;
    const top=edge[x]=Y(profile(cliff,a)+.85*(noise(x,65)-.5));
    for(let y=max(0,top);y<height;y++){
      const d=(y-top)/scale,b=(y-height*.6)/scale;
      const seam=a+.58*b+sin(a*.23+b*.31)*1.9;
      const vein=sin(seam*1.21)+.55*cos(seam*2.36)+.7*sin(a*.35-b*.28);
      const k=.74+vein+.82*noise(x,y)+max(0,1.85-d*.54);
      pixels[y*W+x]=rock[min(rock.length-1,max(0,floor(k)))];
    }
  }
  return {scale,X,Y,edge,layer,dot,path,box};
}

// Ember Pine Over Misty Ridges. The wind moves through the valleys and
// carries sparks past a wind-sculpted pine, silhouetted against the sun.
function pine(ctx){
  const {W,height,pixels,mix,noise}=ctx;
  const {scale,X,Y,edge,layer,dot,path}=landscape(ctx,{
    sky:[[0,0x100e11],[31,0x1c1416],[50,0x2a1d1c],[63,0x84513a],[72,0x372420]],
    ridges:[
      [0x392727,0x56362c,[0,65,17,59,32,65,46,62,61,64,73,60,83,56,100,62,128,57]],
      [0x21191a,0x34201f,[0,66,10,63,23,67,36,65,48,61,61,65,75,66,92,62,128,68]],
      [0x100e12,0x24191b,[0,67,14,69,29,65,48,70,65,66,79,69,100,64,128,67]]
    ],
    cliff:[82,75,88,70,96,67,101,65,105,57,111,53,115,47,120,44,128,37],
    rock:[0x100d10,0x24191a,0x432f29,0x6a4836,0x926343]
  });
  const before=pixels.slice();
  const bark=0x0d0b0e,bronze=0x815338,light=0xd38a50;
  // Exposed roots and the two twists of the trunk.
  path(bark,[101,66,106,57,113,52,113,47,116,44,122,41,123,37,121,33,112,29],2.45);
  path(bark,[114,30,111,28,113,25,118,23,119,19,127,16,130,12],1.3);
  path(bronze,[99,65,105,56,112,52,111,47,114,44,120,41,121,37,119,33,110,29,110,26,117,22,119,18,128,15],.85);
  path(light,[104,57,111,52,111,47,114,44,119,42]);
  path(light,[119,35,116,32,111,31,109,28,111,25,116,23]);
  path(bronze,[107,66,109,56,115,53,115,48,123,42,125,38,124,34,121,32]);
  path(bark,[108,62,109,56,112,54,114,49,113,47,118,43,125,40,130,36]);
  path(bark,[123,35,120,32,113,30,111,27,113,25]);
  path(bronze,[118,25,120,21,124,20,127,18]);
  path(0x573622,[113,49,114,46,120,43,123,40,123,36,121,33,115,31,113,29]);
  // The lower bough reaches well past the edge of the cliff.
  for(const branch of [
    [113,28,108,28,104,29,101,32,95,33,90,32,86,34,80,35],
    [113,26,110,24,104,24,101,23,96,25],
    [119,19,115,20,110,19,106,20],
    [126,17,129,13,125,10,118,9,114,10],
    [123,34,127,33,130,31]
  ]){
    path(bark,branch,.8);
    path(bronze,branch.map((n,i)=>i%2?n-1:n));
  }
  // Tufts of needles grow in uneven, overlapping fans. The rim catches light.
  for(const [cx,cy,rx,ry] of [
    [83,34,5,1.7],[88,32,6,2.3],[93,31,6,3.2],[98,32,4,2.2],
    [98,24,5,1.6],[103,23,5,2.5],[108,23,4,1.8],
    [111,19,4,1.65],[115,18,5,2.5],[121,17,4,1.7],
    [115,10,5,1.8],[120,9,6,2.5],[125,8,6,3.3],[129,32,5,2.1]
  ]){
    for(let x=X(cx-rx);x<=X(cx+rx);x++){
      const d=(x-X(cx))/(scale*rx);
      const fan=ry*max(0,1-d*d);
      const top=Y(cy-fan*(.72+.48*noise(x,cy))-.6*d);
      const base=Y(cy-.6*d+.7*noise(x,cx));
      for(let y=top;y<=base;y++){
        const k=noise(x,y);
        dot(x,y,y===top ? (k<.23?light:bronze) : k<.25?0x613d2c:k<.52?0x2f1e1c:bark);
      }
    }
  }
  // Only update exposed sky and valleys. The trunk and boughs occult the disc.
  const sun=[],mist=[];
  for(let y=0;y<height;y++)for(let x=0;x<W;x++){
    const i=y*W+x;
    if(y>=edge[x] || pixels[i]!==before[i])continue;
    const dx=(x-X(108))/scale,dy=(y-Y(17))/scale;
    const r=hypot(dx,dy),v=y*72/height;
    if(r<22)sun.push({i,r,dx,dy,grain:noise(x,y)});
    if(v>48 && v<71 && layer[i]<3)mist.push({i,u:x*128/W,v});
  }
  const base=pixels.slice();
  const embers=Array.from({length:max(8,round(scale*19))},(_,i)=>({
    offset:noise(i,90),x:76+noise(i,31)*57,drift:9+noise(i,33)*26,
    rise:25+noise(i,34)*41,phase:tau*noise(i,91)
  }));
  return time=>{
    const p=tau*((time%16)/16);
    pixels.set(base);
    for(const {i,r,dx,dy,grain} of sun){
      const halo=max(0,(22-r)/15);
      const haze=sin(dy*1.9+.12*dx+p)+.48*sin(dy*3.5-.15*dx+2*p);
      if(r<=7.1){
        const k=.43+dy*.054+.1*grain+.16*max(0,haze-.38);
        pixels[i]=mix(0xffb858,0xe03e1e,min(1,k));
      }else{
        const k=halo**3*(.26+.04*cos(p)+.03*haze);
        pixels[i]=mix(base[i],0xff5c23,round(k*64)/64);
      }
    }
    for(const {i,u,v} of mist){
      // Separate wisps roll behind the peaks and across the near valley.
      const a=u*.095+p,b=u*.22+2*p;
      const curl=sin(b+v*.41)+.48*cos(.31*u+3*p-v*.86);
      const far=layer[i]===0?max(0,1-abs(v-66+.113*u+1.3*sin(a)+curl)*.25):0;
      const near=max(0,1-abs(v-68+.023*u+sin(a*2)-.8*curl)*.4);
      const strength=(far*far*(.27+.15*sin(a+v*.24))+near*near*(.19+.1*cos(b)))*(.89+.11*sin(b*2));
      pixels[i]=mix(base[i],0xffc688,round(strength*48)/48);
    }
    for(const {offset,x,drift,rise,phase} of embers){
      const age=(offset+p/tau)%1;
      const px=X(x-drift*age+1.7*sin(3*p+phase));
      const py=Y(69-age*rise+1.3*cos(2*p+phase));
      if(px<0 || px>=W || py<0 || py>=height || py>=edge[px])continue;
      const i=py*W+px;
      const k=sin(PI*age)*(.73+.27*sin(6*p+phase));
      pixels[i]=mix(pixels[i],0xff983d,k);
    }
  };
}

// Signal Ridge Night Observatory. The distant sky, receiver and warning
// lights are separate layers so the stars never shine through the dish.
function observatory(ctx){
  const {W,height,pixels,mix,noise}=ctx;
  const {scale,X,Y,edge,dot,path,box}=landscape(ctx,{
    sky:[[0,0x020814],[31,0x051024],[51,0x0b1b37],[58,0x2b345b],[64,0xa05666],[72,0x47223e]],
    ridges:[
      [0x171e39,0x644b6e,[0,66,32,68,50,62,59,63,71,58,74,59,81,62,103,62,128,58]],
      [0x0b172c,0x213456,[0,65,8,64,17,61,28,65,37,63,46,66,59,62,71,65,89,62,128,64]],
      [0x051021,0x12273d,[0,66,12,69,22,70,39,66,55,70,66,68,81,67,128,61]]
    ],
    cliff:[74,76,81,68,86,65,89,60,94,57,98,47,101,46,105,43,124,43,128,41],
    rock:[0x040d1d,0x0d2036,0x1c3353,0x344669,0x4d587b]
  });
  const stars=[];
  for(let y=0;y<height*.74;y++)for(let x=0;x<W;x++){
    const i=y*W+x;
    if(x>=X(99) && y>=Y(17) || y>=edge[x])continue;
    if(noise(i,86)<.0065){
      stars.push({x,y,phase:tau*noise(i,11),light:noise(i,31),rate:1+floor(3*noise(i,38))});
    }
  }
  function fir(x,y,size){
    const h=round(size*scale);
    for(let j=0;j<=h;j++){
      const r=floor(j*(.17+.11*noise(x,j))+.2);
      for(let dx=-r;dx<=r;dx++){
        const tip=dx===-r && noise(x,j)>.46;
        dot(x+dx,y-h+j,tip?0x215058:dx<0?0x0b2b37:0x020b16);
      }
    }
  }
  for(let x=max(0,X(79));x<W;x++){
    if(x<X(101) && noise(x,55)>.51)fir(x,edge[x],2+5*noise(x,47));
  }
  fir(X(126),Y(44),10);
  for(const [x,y,size] of [
    [74,73,7],[80,72,9],[85,73,6],[89,72,6],[93,72,10],[98,70,13],
    [101,69,9],[104,69,17],[108,67,9],[112,64,15],[115,62,8],[118,61,14],[121,57,8],[126,56,11]
  ])fir(X(x),Y(y),size);

  // Lattice mast and service platform.
  const dark=0x08152c,steel=0x35496e,rim=0x8893b1;
  path(steel,[120,39,122,21,123,39]);
  path(rim,[122,23,122,19]);
  path(0x263556,[121,37,123,35,121,33,123,31,121,29,122,27,121,25]);
  box(steel,120,28,5,1);
  // Station, roofline, railing and lit windows.
  box(dark,105,38,19,6);
  box(0x444563,106,39,10,4);
  box(0x243656,120,37,5,6);
  box(steel,105,38,14,1);
  box(rim,105,38,9,.6);
  box(steel,119,36,6,1);
  box(0x192941,100,43,26,1);
  path(0x243957,[100,44,102,46,104,44]);
  path(steel,[100,43,100,42,105,42,105,43]);
  box(0xff9f46,121,38,1,1.6);
  box(0xffbe60,124,40,1,1);
  for(const x of [107,109.5,112,114.5]){
    box(0x9c5940,x,39.5,1.5,3);
    box(0xff9341,x,40,1.5,2);
    box(0xffdc84,x,40,1.5,1);
  }
  // The reflector pivots about a fixed bearing above the station roof.
  box(steel,111,33,5,5);
  box(dark,114,34,2,3);
  box(rim,111,35,2,1);
  box(0x4c638e,110,37,7,1);
  function dish(angle){
    const c=cos(angle),s=sin(angle);
    for(let y=max(0,Y(20));y<=min(height-1,Y(37));y++)for(let x=max(0,X(101));x<X(120);x++){
      const dx=(x-X(113))/scale,dy=(y-Y(34))/scale;
      const a=dx*c-dy*s,b=dx*s+dy*c+5.3;
      const q=(a/8.5)**2;
      const i=y*W+x;
      // Partial edge coverage keeps the narrow rim and feed supports
      // steady as they cross a pixel, even in an 80-column window.
      const coat=(color,d)=>{if(d>-.5/scale)pixels[i]=mix(pixels[i],color,min(1,.5+d*scale));};
      if(b>0)coat(b>3?0x172f51:0x354970,(1-q-(b/5.5)**2)*3);
      const r=q+(b/2.55)**2;
      if(r<1.8){
        const k=min(1,.22+.61*r+.06*b+.12*sin(a*1.5));
        coat(mix(0x394d74,0xd2d5f2,k),(1-r)*1.5);
      }
      if(b> -6.3 && b<1.1){
        const strut=min(abs(abs(a)-(.82*b+5.15)),abs(a)*.8);
        coat(0x13203a,.45-strut);
      }
      coat(0xffcca0,1-hypot(a,b+6.25));
    }
  }
  const base=pixels.slice();
  const bx=X(122),by=Y(19);
  return time=>{
    const p=tau*((time%16)/16);
    pixels.set(base);
    for(const {x,y,phase,light,rate} of stars){
      const k=(.2+.74*light**3)*(.69+.31*sin(p*rate+phase));
      dot(x,y,mix(base[y*W+x],light>.85?0xc9e3ff:0x7da7e5,k));
    }
    // A brief streak crosses open sky once per loop. Fade both ends.
    const age=((time+4)%16)/1.52;
    if(age<1){
      const length=max(3,round(.085*W));
      for(let n=length;n>=0;n--){
        const x=floor(W*(.73-age*.31))+n,y=floor(height*(.1+age*.29-n*.29/(W*.31)));
        const k=sin(age*PI)*(1-n/length)**1.8;
        if(x>=0 && x<W && y>=0 && y<height && (x<X(99) || y<Y(17))){
          const i=y*W+x;
          pixels[i]=mix(pixels[i],0xe1f4ff,k);
        }
      }
    }
    dish(.57+.2*sin(p));
    // A red obstruction light with a brief bright core and softer falloff.
    const flash=(.5+.5*cos(8*p))**5;
    const radius=max(2,round(4*scale));
    for(let y=max(0,by-radius);y<=min(height-1,by+radius);y++){
      for(let x=max(0,bx-radius);x<=min(W-1,bx+radius);x++){
        const r=hypot(x-bx,y-by)/radius;
        const k=max(0,1-r)**3*(.12+.75*flash);
        const i=y*W+x;
        pixels[i]=mix(base[i],0xff102d,k);
      }
    }
    dot(bx,by,mix(0xc61b37,0xffb478,flash));
    dot(X(124),Y(27),mix(0x4f2034,0xff2948,1-flash));
  };
}

module.exports = {pine, observatory};
