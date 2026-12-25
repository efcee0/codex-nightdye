'use strict';
// Each cell carries a 24-bit background and optionally a decorative glyph.
// Terminal text always wins over this layer. All glyphs occupy one column.
const {sin,cos,exp,hypot,atan2,max,min,floor,abs}=Math;
// Keep renderer indexes stable. The same shortcuts and labels drive the CLI,
// preview, Studio and the live picker. Number keys 1–4 define the starter order.
const scenes = [
  // slug          label              key  accent    space rotation
  ['galaxy',      'Galaxy',          'y', 0xd5aaff, true],
  ['matrix',      'Digital rain',    'i', 0x55f6af],
  ['waves',       'Neon waves',      'w', 0x71dfff],
  ['embers',      'Embers',          'h', 0xffae64],
  ['city',        'Night city',      '5', 0xff83ce],
  ['aurora',      'Aurora',          '6', 0x5de2cd],
  ['orion',       'Orion Nebula',    '4', 0xff93cc, true],
  ['veil',        'Veil Nebula',     '8', 0x75edff, true],
  ['helix',       'Helix Nebula',    '9', 0xffad90, true],
  ['saturn',      'Saturn',          's', 0xffdb9e, true],
  ['blackhole',   'Black hole',      'b', 0xff9c58, true],
  ['starflight',  'Starflight',      'f', 0x93caff, true],
  ['nebula',      'Pixel Nebula',    'n', 0xe6aaff, true],
  ['pine',        'Ember Pine',      '2', 0xffab70],
  ['observatory', 'Signal Ridge',    'o', 0x94c6ff],
  ['pinwheel',    'Pinwheel Galaxy', '3', 0xc3abff, true],
  ['moonlake',    'Moonlake',        '1', 0x65ebdc]
];
const slugs = scenes.map(([slug]) => slug);
const names = scenes.map(([,name]) => name);
const keys = scenes.map(([,,key]) => key).join('');
const accents = scenes.map(([,,,accent]) => accent);
const indexes = scenes.map((_,i) => i);
const space = indexes.filter(i => scenes[i][4]);
const starters = Array.from('1234', key => keys.indexOf(key));
const gallery = [...starters, ...indexes.filter(i => !starters.includes(i))];

const pixelScenes = {
  ...require('./landscape.cjs'),
  nebula: require('./nebula.cjs'),
  moonlake: require('./generated.cjs')
};
const sat=n=>min(255,max(0,n))|0;
const rgb=(r,g,b)=>(sat(r)<<16)|(sat(g)<<8)|sat(b);
const tint=(c,k)=>rgb((c>>16)*k,((c>>8)&255)*k,(c&255)*k);
const mix=(a,b,k)=>rgb((a>>16)*(1-k)+(b>>16)*k,((a>>8)&255)*(1-k)+((b>>8)&255)*k,(a&255)*(1-k)+(b&255)*k);
const fract=x=>x-floor(x);
const noise=(x,y=0)=>fract(sin(x*117.13+y*32.17)*43758.56);
const digits='0123456789KX!|>/:=+&*#$%z{}[]_01<>101';

function buildScene(width,height,index,settings) {
  const W=width,H=height,ratio=Math.min(4,W/(H*2));
  const count=W*H, color=new Uint32Array(count), ink=new Uint32Array(count), glyph=Array(count);
  if(slugs[index]==='pinwheel'){
    const draw=require('./pinwheel.cjs')({W,H,color,ink,glyph,noise,tint,mix});
    return time=>{ draw(time); return {color,ink,glyph,pixels:false,black:true}; };
  }
  const pixelScene=pixelScenes[slugs[index]];
  if(pixelScene){
    const pixels=new Uint32Array(2*count);
    const draw=pixelScene({W,height:2*H,pixels,noise,rgb,tint,mix},settings);
    return time=>{
      draw(time);
      // Put the brighter half in the foreground so text inherits the shadow.
      for(let i=0;i<count;i++){
        const j=i+floor(i/W)*W,top=pixels[j],bottom=pixels[j+W];
        color[i]=min(top,bottom);
        ink[i]=top===bottom?0:max(top,bottom);
        glyph[i]=top===bottom?null:top>bottom?'▀':'▄';
      }
      return {color,ink,glyph,pixels:true};
    };
  }
  const random=Float32Array.from({length:count},(_,i)=>noise(i,345));
  const stars=Array.from(random, (v,i)=>v>.965?i:-1).filter(i=>i>=0);
  function spark(i,ch,fg) {glyph[i]=ch; ink[i]=fg;}
  function sky(t) {
    for(const i of stars) {
      const p=noise(i);
      const light=(.45+.22*sin(p*43+t*1.6))*(p+.45);
      spark(i,p>.935?'+':p>.7?'·':'.',tint(p>.5?0xc7dfff:0xffdabc,light));
    }
  }
  function galaxy() {
    const points=Array.from({length:count},(_,i)=>{
      const x=((i%W+.5)/W-.61)*ratio,y=(floor(i/W)+.5)/H-.43;
      const a=x*.914-y*.405,b=(y*.914+x*.405)*2.34;
      const r=hypot(a,b), angle=atan2(b,a);
      return [r,angle*3-r*20,exp(-r*r*6),exp(-r*18)];
    });
    return t=>{
      for(let i=0;i<count;i++) {
        const [r,a,cloud,nucleus]=points[i];
        const arms=(.52+.48*sin(a-t*.29+random[i]*.68))**3;
        const dust=cloud*(.23+arms*(.36+random[i]*.54));
        color[i]=rgb(7+130*dust+260*nucleus,9+64*dust+185*nucleus,26+172*dust+145*nucleus);
        if (r<.74 && arms*random[i]>.77) spark(i,'·',0xc4c4f7);
      }
      sky(t);
      const p=fract(t/8);
      if(p<.26) for(let n=0;n<9;n++) {
        const x=floor(W*(.94-1.25*p))+n, y=floor(H*(.082+.94*p)-n*.36);
        if(x>=0 && x<W && y>=0 && y<H) spark(y*W+x,n?'·':'*',tint(0xc2eaff,1-n*.104));
      }
    };
  }
  function matrix() {
    const cols=Array.from({length:W},(_,x)=>[noise(x,1)*H*2,noise(x,2)*7+3,7+floor(noise(x,3)*H*.64),noise(x,4)]);
    return t=>{
      color.fill(0x03100e);
      for(let x=0;x<W;x++){
        const [start,rate,length,v]=cols[x];
        const head=floor(start+rate*t)%(H+length+5);
        for(let j=0;j<length;j++){
          const y=head-j;
          if(y<0||y>=H)continue;
          const k=(1-j/length)**1.36*(.45+.55*v);
          const i=y*W+x;
          const ch=digits[floor(noise(i,floor(t*(.87+v*2)+random[i]*6))*digits.length)];
          color[i]=rgb(2,16+k*51,13+k*26);
          spark(i,ch,tint(j===0?0xc4ffed:0x13f582,k));
        }
      }
    };
  }
  function waves() {
    const palette=[0x1285ff,0x22e6fc,0x8966ff,0xff4bc4,0xff796f];
    return t=>{
      for(let x=0;x<W;x++) {
        const u=x/W,s=u*4, tone=mix(palette[floor(s)],palette[floor(s)+1],fract(s));
        const a=.48+.16*sin(6.4*u+t*.44)+.082*sin(10*u-t*.29);
        const b=.48+.15*cos(6.2*u-t*.36)+.105*cos(9*u+t*.34);
        const d=.57+.19*sin(5*u-t*.33+1.3);
        for(let y=0;y<H;y++){
          const v=(y+.5)/H,i=y*W+x;
          const dist=min(abs(v-a),abs(v-b),abs(v-d)*1.3);
          const fill=v>min(a,b)&&v<max(a,b)?.19+.066*cos(v*98+u*9):0;
          const glow=fill+.78*exp(-dist*H*.89)+.22*exp(-dist*10);
          color[i]=mix(0x070a20,tone,min(1,glow));
          if(dist*H<.45) spark(i,'─',tone);
        }
      }
    };
  }
  function embers() {
    const particles=Array.from({length:floor(W*.95)},(_,i)=>[noise(i,77),noise(i,61),noise(i+117)*.13+.034,noise(i,99)]);
    return t=>{
      for(let x=0;x<W;x++){
        const u=x/W, plume=1+.19*sin(t*1.9+u*18)+.115*sin(u*55-t);
        for(let y=0;y<H;y++) {
          const i=y*W+x, v=(y+.6)/H;
          const flame=plume*exp((v-1)*5.4);
          color[i]=rgb(17+212*flame+41*v*v,7+89*flame*flame,18+5*flame);
        }
      }
      for(const [start,phase,rate,k] of particles) {
        const p=fract(phase+t*rate), x=floor(W*fract(start+.033*sin(phase*70+p*9+t*.48)+p*.1));
        const y=H-1-floor(H*p),i=y*W+x;
        const strength=(1-p**2)*(.75+.25*sin(t*3+k*36));
        color[i]=mix(color[i],0xff5e0c,.41*strength*k);
        spark(i,k>.84?'✦':k>.6?'*':k>.37?'•':'·',tint(k>.71?0xffd088:0xff7725,strength));
      }
    };
  }
  function city() {
    const horizon=floor(.815*H);
    const buildings=Array.from({length:W},(_,x)=>{
      const tower=floor(x/max(4,floor(W/21)));
      const edge=abs(x/W-.64);
      const h=.08+.31*noise(tower,57)+edge*.64;
      return [horizon-floor(H*h),tower];
    });
    for(let x=0;x<W;x++) {
      const [roof,tower]=buildings[x];
      const tone=[0x56e8fd,0xf759ac,0xc795ff][tower%3];
      const side=x===0||tower!==buildings[x-1][1];
      for(let y=0;y<horizon;y++) {
        const i=y*W+x,v=y/H,r=hypot((x/W-.64)*ratio,v-.34);
        color[i]=mix(0x090b24,0xd14baf,min(1,v*v*1.76+.45*exp(-5*r)));
        if(r<.176 && (v<.335||y%3!==1)) color[i]=mix(0xffc886,0xec197e,min(1,(v-.165)*3.1));
        if(y>=roof){
          color[i]=side?0x241342:0x0c102b;
          if(y===roof || side && y<roof+H*.13)color[i]=tint(tone,.61);
          else if(random[i]>.79)spark(i,random[i]>.94?'▪':'·',tint(tone,random[i]));
        }else if(y===roof-2&&side)spark(i,'•',0xff416a);
        else if(y===roof-1&&side)spark(i,'│',0xb256a4);
      }
    }
    const base=color.slice(),lights=ink.slice(),windows=glyph.slice();
    return t=>{
      color.set(base); ink.set(lights);
      for(let i=0;i<count;i++)glyph[i]=windows[i];
      for(let y=horizon;y<H;y++) for(let x=0;x<W;x++){
        const dx=floor(2*sin(20*y+t*2+x*.22));
        const j=(horizon-1-2*(y-horizon))*W+max(0,min(W-1,x+dx));
        color[y*W+x]=tint(lights[j]||base[j],.26+.18*sin(t*2+x+y));
      }
      for(let n=0;n<W*1.08;n++){
        const p=fract(t*(.4+noise(n,2)*.62)+noise(n,9));
        const x=floor(fract(noise(n,786)-p*.11)*W);
        const i=floor(p*H)*W+x;
        if(!glyph[i])spark(i,'╱',tint(0xaec2ff,.28+noise(n,5)*.4));
      }
    };
  }
  function aurora() {
    return t=>{
      sky(t);
      for(let x=0;x<W;x++){
        const u=x/W;
        const ridge=.66+.072*cos(u*9)+.071*sin(u*17)+.045*noise(x);
        const a=.355+.148*sin(6.2*u+t*.22)+.065*sin(13*u-t*.17);
        const b=.266+.13*cos(7.57*u-t*.165)+.043*cos(u*17+t*.22);
        for(let y=0;y<H;y++) {
          const i=y*W+x, v=(y+.5)/H, water=v>.79;
          const z=water?.79-(v-.79)*2.79+.026*sin(y*110+u*9+t*2):v;
          const green=exp(-abs(z-a)*(z<a?6:32))*(.72+.27*noise(x,39));
          const violet=exp(-abs(z-b)*(z<b?7:27))*(.71+.23*sin(u*6+t*.16));
          color[i]=rgb(5+114*violet+25*green,10+38*z+175*green+66*violet,31+72*z+112*green+153*violet);
          if(z>ridge){
            color[i]=z>ridge+.053?0x060d20:0x1d3250;
            glyph[i]=null;
          }
          if(water)color[i]=tint(color[i],.56+.12*sin(y*79+x*.21+t*1.6));
        }
      }
    };
  }
  const draw=index<6 ? [galaxy,matrix,waves,embers,city,aurora][index]()
    : require('./space.cjs')(index,{W,H,ratio,color,sky,spark,tint,rgb,mix,noise,random});
  return time=>{ glyph.fill(null); ink.fill(0); draw(time); return {color,ink,glyph,pixels:false}; };
}
module.exports={names,slugs,keys,space,starters,gallery,accents,buildScene,rgb,tint,mix};
