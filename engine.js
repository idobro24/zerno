// Обработка на видеокарте телефона (WebGL2). Порядок близок к Camera Raw:
// локальный контраст → баланс белого → экспозиция → света и тени → тоновая кривая → HSL → насыщенность → кривые каналов → тонирование → свечение → виньетка → зерно
const Engine=(()=>{
const HUES=['Red','Orange','Yellow','Green','Aqua','Blue','Purple','Magenta'],CENTER=[0,30,60,120,180,240,270,300];
const VS=`#version 300 es
in vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;
const FS=`#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
out vec4 o;
uniform sampler2D uSrc,uGuide,uLut,uGlow;uniform float uBloom;uniform vec3 uWarm;uniform vec4 uMono;
uniform vec2 uPad,uSrcSize,uOff,uFull;
uniform float uFlip,uOutH;
uniform vec3 uWB;uniform float uGain,uCeil,uHi,uSh,uClar,uTex,uSharp,uSat,uVib,uVig;
uniform vec3 uHSL[8];uniform vec3 uTintS,uTintH,uTintM,uTintG;uniform float uRGB;uniform float uBal;
uniform float uGrain,uCell,uRough;
const vec3 W=vec3(.2126,.7152,.0722);
float Y(vec3 c){return dot(c,W);}
vec3 toLin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
vec3 toG(vec3 c){c=max(c,0.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
float lut(float x){return texture(uLut,vec2((clamp(x,0.,1.)*1023.+.5)/1024.,.5)).r;}
vec3 hue2rgb(float h){return clamp(abs(mod(h/60.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.);}
float at(vec2 q){return Y(texture(uSrc,q/uSrcSize).rgb);}
float ring(vec2 q,float r){float d=r*.7071;
  return (at(q+vec2(r,0))+at(q-vec2(r,0))+at(q+vec2(0,r))+at(q-vec2(0,r))+at(q+vec2(d,d))+at(q-vec2(d,d))+at(q+vec2(d,-d))+at(q-vec2(d,-d)))/8.;}
// Оттенок не «уплывает»: кривая применяется к наибольшему и наименьшему каналу, средний сохраняет своё место между ними (как в DNG SDK)
vec3 tone(vec3 c){
  float M=max(c.r,max(c.g,c.b)),m=min(c.r,min(c.g,c.b)),a=lut(M),b=lut(m);
  return M-m<1e-5?vec3(a):b+(a-b)*(c-m)/(M-m);}
vec3 fitGamut(vec3 c){
  float y=clamp(Y(c),0.,1.),M=max(c.r,max(c.g,c.b)),m=min(c.r,min(c.g,c.b)),k=1.;
  if(M>1.)k=min(k,(1.-y)/max(M-y,1e-5));if(m<0.)k=min(k,y/max(y-m,1e-5));
  return clamp(y+(c-y)*k,0.,1.);}
uint hash(uvec2 v){uint x=v.x*1597334677u^v.y*3812015801u;x=(x^(x>>15))*2246822519u;x=(x^(x>>13))*3266489917u;return x^(x>>16);}
float rnd(vec2 i,uint s){uint h=hash(uvec2(ivec2(i)+4096)+s*7919u);return float(h&65535u)/65535.+float(h>>16)/65535.-1.;}
float noise(vec2 p,uint s){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);
  return mix(mix(rnd(i,s),rnd(i+vec2(1,0),s),f.x),mix(rnd(i+vec2(0,1),s),rnd(i+vec2(1,1),s),f.x),f.y);}
void main(){
  vec2 p=gl_FragCoord.xy;if(uFlip>.5)p.y=uOutH-p.y;
  vec2 g=uOff+p,uv=g/uFull,q=p+uPad;float L=max(uFull.x,uFull.y);
  vec3 c=texture(uSrc,q/uSrcSize).rgb;
  float y=Y(c);vec2 ab=texture(uGuide,uv).rg;float base=clamp(ab.x*y+ab.y,0.,1.);
  // Чёткость, текстура, резкость
  float d=uClar*(y-base)*(1.-.7*pow(abs(2.*base-1.),2.));
  if(uTex!=0.)d+=uTex*(y-ring(q,max(1.,L*.0012)));
  if(uSharp!=0.)d+=uSharp*(y-ring(q,max(.7,L*.0003)));
  c*=clamp((y+d)/max(y,.004),.5,2.);
  // Баланс белого, экспозиция, света и тени: тон берётся у окружения, поэтому мелкие детали остаются
  vec3 l=toLin(clamp(c,0.,1.))*uWB*uGain;
  float b=pow(clamp(pow(base,2.2)*uGain,0.,1.),1./2.2);
  float wh=smoothstep(.35,.8,b)*(1.-.45*smoothstep(.85,1.,b)),ws=(1.-smoothstep(.05,.62,b));
  l*=exp2(uHi*wh+uSh*ws);
  float M=max(l.r,max(l.g,l.b));
  if(M>.7&&uCeil>1.){float k=(uCeil-.7)/.3,t=min(1.,(M-.7)/(uCeil-.7));l*=(.7+.3*k*t/(1.+(k-1.)*t))/M;}
  c=tone(clamp(toG(l),0.,1.));
  // HSL по восьми диапазонам с плавными переходами
  float C[9]=float[9](0.,30.,60.,120.,180.,240.,270.,300.,360.);
  M=max(c.r,max(c.g,c.b));float m=min(c.r,min(c.g,c.b)),cr=M-m;
  if(cr>.0005){
    float h=M==c.r?mod((c.g-c.b)/cr,6.):M==c.g?(c.b-c.r)/cr+2.:(c.r-c.g)/cr+4.;h*=60.;
    vec3 adj=vec3(0.);
    for(int i=0;i<8;i++)if(h>=C[i]&&h<=C[i+1]){adj=mix(uHSL[i],uHSL[(i+1)%8],smoothstep(0.,1.,(h-C[i])/(C[i+1]-C[i])));break;}
    float y0=Y(c),sv=cr/max(M,.001);
    if(adj.x!=0.){c=hue2rgb(mod(h+adj.x+360.,360.))*cr+m;c+=.6*(y0-Y(c));}
    y0=Y(c);c=y0+(c-y0)*(1.+adj.y);
    c*=exp2(adj.z*.55*smoothstep(.05,.55,sv));
    // Красочность сильнее меняет бледные цвета и бережёт кожу
    float skin=smoothstep(45.,20.,abs(h-24.)),f=uVib>0.?uVib*(1.-sv)*(1.-.5*skin):uVib*(1.-.4*sv);
    float ks=max(0.,(1.+uSat)*(1.+f));y0=Y(c);
    // Свой рецепт перевода в ч/б: включается настолько, насколько убран цвет
    float g0=mix(y0,dot(c,uMono.rgb),uMono.a*clamp(1.-ks,0.,1.));c=g0+(c-y0)*ks;
    c=fitGamut(c);}
  // Кривые каналов после насыщенности, иначе в ч/б пресетах пропадал бы их оттенок
  if(uRGB>.5)c=vec3(texture(uLut,vec2((c.r*1023.+.5)/1024.,.5)).g,texture(uLut,vec2((c.g*1023.+.5)/1024.,.5)).b,texture(uLut,vec2((c.b*1023.+.5)/1024.,.5)).a);
  // Раздельное тонирование теней и светов без изменения яркости
  y=Y(c);float pv=.5-uBal*.35,wH=smoothstep(pv-.45,pv+.45,y);
  c+=(uTintS*(1.-wH)*smoothstep(0.,.22,y)+uTintH*wH*(1.-.55*smoothstep(.85,1.,y))+uTintM*4.*wH*(1.-wH)*smoothstep(0.,.22,y)+uTintG*smoothstep(0.,.22,y));
  c=fitGamut(c);
  // Bloom: размытый свет ярких участков ложится поверх в режиме Screen, сам снимок не размывается
  if(uBloom>0.){vec3 b=texture(uGlow,uv).rgb*uWarm;b=mix(vec3(Y(b)),b,clamp(1.+uSat,0.,1.));c=1.-(1.-c)*(1.-clamp(b*uBloom,0.,1.));}
  float r=length((uv-.5)*1.41421);
  c*=exp2(uVig*smoothstep(.3,1.05,r));
  if(uGrain>0.){
    vec2 z=g/max(uCell,1.);y=Y(clamp(c,0.,1.));
    float n=mix(noise(z,1u),noise(z*.43+17.,2u)*1.15,uRough);
    c+=n*uGrain*min(1.,uCell)*(1.-.65*pow(abs(2.*y-1.),2.));}
  c+=(float(hash(uvec2(g)+99u)&1023u)/1023.-.5)*.96/255.;
  o=vec4(clamp(c,0.,1.),1.);}`;
let gl,prog,U={},src,guide,lut,glow,fbo,fboTex,fboW=0,fboH=0,canvas,ok=false,onlost=()=>{},maxTex=4096;
const U1=['uFlip','uOutH','uGain','uCeil','uHi','uSh','uClar','uTex','uSharp','uSat','uVib','uVig','uBal','uGrain','uCell','uRough','uRGB','uBloom'];
function tex(unit){const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,t);
  for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
  return t}
function setup(){
  gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
  if(!gl)return false;
  const sh=(t,s)=>{const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS)&&!gl.isContextLost())throw Error(gl.getShaderInfoLog(x));return x};
  prog=gl.createProgram();gl.attachShader(prog,sh(gl.VERTEX_SHADER,VS));gl.attachShader(prog,sh(gl.FRAGMENT_SHADER,FS));
  gl.bindAttribLocation(prog,0,'a');gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS)&&!gl.isContextLost())throw Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);U={};
  for(const n of [...U1,'uSrc','uGuide','uLut','uPad','uSrcSize','uOff','uFull','uWB','uHSL','uTintS','uTintH','uTintM','uTintG','uGlow','uWarm','uMono'])U[n]=gl.getUniformLocation(prog,n);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  src=tex(0);guide=tex(1);lut=tex(2);fboTex=tex(3);glow=tex(4);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));glowKey='';fbo=gl.createFramebuffer();fboW=fboH=0;
  gl.uniform1i(U.uSrc,0);gl.uniform1i(U.uGuide,1);gl.uniform1i(U.uLut,2);gl.uniform1i(U.uGlow,4);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.disable(gl.DITHER);maxTex=gl.getParameter(gl.MAX_TEXTURE_SIZE);
  return ok=true}
function init(c){canvas=c;
  c.addEventListener('webglcontextlost',e=>{e.preventDefault();ok=false});
  c.addEventListener('webglcontextrestored',()=>{if(setup())onlost()});
  return setup()}

// ---- Параметры → числа для шейдера. amount масштабирует сами настройки, как «Величина» в Lightroom
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
function spline(P){ // естественный кубический сплайн через точки кривой
  const n=P.length,x=P.map(p=>p[0]/255),y=P.map(p=>p[1]/255),h=[],m=Array(n).fill(0),u=Array(n).fill(0);
  for(let i=0;i<n-1;i++)h[i]=x[i+1]-x[i];
  for(let i=1;i<n-1;i++){const s=h[i-1]/(h[i-1]+h[i]),p=s*m[i-1]+2;m[i]=(s-1)/p;u[i]=(6*((y[i+1]-y[i])/h[i]-(y[i]-y[i-1])/h[i-1])/(h[i-1]+h[i])-s*u[i-1])/p}
  m[n-1]=0;for(let i=n-2;i>=0;i--)m[i]=m[i]*m[i+1]+u[i];
  return v=>{let i=0;while(i<n-2&&v>x[i+1])i++;const a=(x[i+1]-v)/h[i],b=1-a;return a*y[i]+b*y[i+1]+((a**3-a)*m[i]+(b**3-b)*m[i+1])*h[i]**2/6}}
const ZERO={exposure:0,contrast:0,temp:0,sat:0,high:0,shad:0,grain:0,vig:0};
function compile(preset,amount=100,adj=ZERO){
  const s=preset?.settings||{},k=amount/100,v=n=>(s[n]||0)*k,sum=(n,a)=>clamp(v(n)+a,-100,100)/100;
  const T=sum('IncrementalTemperature',adj.temp),N=v('IncrementalTint')/100,dz=v('Dehaze')/100;
  let wb=[Math.exp(.5*T+.12*N),Math.exp(-.3*N),Math.exp((T>0?-1.35:-.8)*T+.12*N)];
  const wy=.2126*wb[0]+.7152*wb[1]+.0722*wb[2];wb=wb.map(x=>x/wy);
  const gain=2**clamp(v('Exposure2012')+adj.exposure,-5,5),hi=sum('Highlights2012',adj.high),sh=sum('Shadows2012',adj.shad);
  const con=sum('Contrast2012',adj.contrast)+.6*dz,wt=v('Whites2012')/100,bl=v('Blacks2012')/100-.4*dz;
  const curve=s.ToneCurvePV2012?spline(s.ToneCurvePV2012):null,rgb=['Red','Green','Blue'].map(n=>s['ToneCurvePV2012'+n]?spline(s['ToneCurvePV2012'+n]):null),lut=new Float32Array(4096);
  // Параметрическая кривая и яркость из цветокоррекции: плавные горбики в своих диапазонах
  const hump=[['ParametricShadows',.12,.1],['ParametricDarks',.32,.13],['ParametricLights',.62,.13],['ParametricHighlights',.86,.1]].map(([n,m,w])=>[v(n)/100*.11,m,w]).filter(q=>q[0]);
  const gl=v('ColorGradeGlobalLum')/100,gs=v('ColorGradeShadowLum')/100,gm=v('ColorGradeMidtoneLum')/100,gh=v('ColorGradeHighlightLum')/100;
  for(let i=0,last=0;i<1024;i++){
    const x=i/1023;let y=x+con*1.15*x*(1-x)*(2*x-1);
    y=clamp(y+wt*.13*x**3+bl*.11*(1-x)**4,0,1);
    for(const [a,m,w] of hump)y+=a*Math.exp(-(((x-m)/w)**2)/2)*Math.min(1,x*12,(1-x)*12);
    if(curve)y+=k*(curve(clamp(y,0,1))-y);
    y+=.12*(gl*4*x*(1-x)+gs*(1-x)**2*Math.min(1,x*6)+gm*4*x*(1-x)+gh*x*x);
    last=lut[i*4]=Math.max(last,clamp(y,0,1));
    rgb.forEach((c,j)=>{lut[i*4+1+j]=c?clamp(x+k*(c(x)-x),0,1):x})}
  const bw=s.ConvertToGrayscale?1:0,hsl=new Float32Array(24);
  HUES.forEach((n,i)=>{const h=v('HueAdjustment'+n)/100,S=v('SaturationAdjustment'+n)/100,l=v((bw?'GrayMixer':'LuminanceAdjustment')+n)/100;
    const next=((CENTER[(i+1)%8]-CENTER[i])+360)%360,prev=((CENTER[i]-CENTER[(i+7)%8])+360)%360;
    hsl.set(bw?[0,0,l]:[h*Math.min(45,.9*(h>0?next:prev)),S,l],i*3)});
  const tint=(H,S)=>{const q=S*.3,c=[0,4,2].map(o=>clamp(Math.abs((H/60+o)%6-3)-1,0,1)),y=.2126*c[0]+.7152*c[1]+.0722*c[2];return c.map(x=>(x-y)*q)};
  const g=clamp(v('GrainAmount')+adj.grain,0,100)/100;
  const B=s.Bloom,mm=s.MonoMix;
  return{bloom:B&&k>0?{r:B.radius,t:B.threshold}:null,glow:B?B.strength*k*Math.min(1.5,2**(adj.exposure/2.2)):0,warm:B?[1,1-.14*B.warmth,1-.38*B.warmth]:[1,1,1],mono:mm?[...mm,1]:[0,0,0,0],
    rgb:rgb.some(Boolean)?1:0,tintM:tint(s.ColorGradeMidtoneHue||0,v('ColorGradeMidtoneSat')/100),tintG:tint(s.ColorGradeGlobalHue||0,v('ColorGradeGlobalSat')/100),
    wb,gain,hi:hi*1.1,sh:sh*1.25,ceil:Math.max(1,gain*Math.max(...wb)*2**Math.max(0,hi*.6)),lut,hsl,
    clar:v('Clarity2012')/100+.5*dz,tex:v('Texture')/100*1.1,sharp:v('Sharpness')/100*1.2,
    sat:(1+sum('Saturation',adj.sat)+.25*dz)*(1-bw*k)-1,vib:v('Vibrance')/100,
    tintS:tint(s.SplitToningShadowHue||0,v('SplitToningShadowSaturation')/100),tintH:tint(s.SplitToningHighlightHue||0,v('SplitToningHighlightSaturation')/100),bal:(s.SplitToningBalance||0)/100,
    vig:(x=>x>0?x*.55:x)(sum('PostCropVignetteAmount',adj.vig)),grain:g*.17,size:s.GrainSize||25,rough:clamp((s.GrainFrequency??50)/100,0,1)*.7}}
// ---- Bloom: маска ярких участков с их цветом, размытая на долю короткой стороны. Одна на весь снимок
let glowSrc=null,glowKey='';const glowMaps=new Map();
function setGlow(c){const x=c.getContext('2d').getImageData(0,0,c.width,c.height);glowSrc={w:c.width,h:c.height,d:x.data};glowMaps.clear();glowKey=''}
function glowMap(b){
  const key=b.t+'|'+b.r;if(glowMaps.has(key))return[key,glowMaps.get(key)];
  const {w,h,d}=glowSrc,n=w*h,o=new Float32Array(n*4),lo=Math.max(0,b.t-.05),hi=Math.min(1,b.t+.15);
  let sigma=b.r*Math.min(w,h);const r=Math.max(1,Math.round((Math.sqrt(4*sigma*sigma+1)-1)/2));
  for(let c=0;c<3;c++){
    let a=new Float32Array(n),t=new Float32Array(n);
    for(let i=0;i<n;i++){const y=(.2126*d[i*4]+.7152*d[i*4+1]+.0722*d[i*4+2])/255,q=Math.min(1,Math.max(0,(y-lo)/(hi-lo)));a[i]=d[i*4+c]/255*q*q*(3-2*q)}
    // три прохода среднего почти не отличить от гауссова размытия
    for(let k=0;k<3;k++){
      for(let y=0;y<h;y++){let s=0,m=y*w;for(let x=-r;x<=r;x++)s+=a[m+Math.min(w-1,Math.max(0,x))];for(let x=0;x<w;x++){t[m+x]=s/(2*r+1);s+=a[m+Math.min(w-1,x+r+1)]-a[m+Math.max(0,x-r)]}}
      for(let x=0;x<w;x++){let s=0;for(let y=-r;y<=r;y++)s+=t[Math.min(h-1,Math.max(0,y))*w+x];for(let y=0;y<h;y++){a[y*w+x]=s/(2*r+1);s+=t[Math.min(h-1,y+r+1)*w+x]-t[Math.max(0,y-r)*w+x]}}}
    for(let i=0;i<n;i++)o[i*4+c]=a[i]}
  if(glowMaps.size>7)glowMaps.delete(glowMaps.keys().next().value);
  glowMaps.set(key,o);return[key,o]}
let lastLut=null;
function params(p,full){
  if(p.bloom&&glowSrc){const [key,o]=glowMap(p.bloom);if(key!==glowKey){gl.activeTexture(gl.TEXTURE4);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,glowSrc.w,glowSrc.h,0,gl.RGBA,gl.FLOAT,o);glowKey=key}}
  gl.uniform3fv(U.uWarm,p.warm);gl.uniform4fv(U.uMono,p.mono);
  gl.activeTexture(gl.TEXTURE2);
  if(lastLut!==p.lut){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,1024,1,0,gl.RGBA,gl.FLOAT,p.lut);lastLut=p.lut}
  gl.uniform3fv(U.uWB,p.wb);gl.uniform3fv(U.uHSL,p.hsl);gl.uniform3fv(U.uTintS,p.tintS);gl.uniform3fv(U.uTintH,p.tintH);gl.uniform3fv(U.uTintM,p.tintM);gl.uniform3fv(U.uTintG,p.tintG);
  const L=Math.max(full[0],full[1]);
  for(const [n,x] of [['uGain',p.gain],['uCeil',p.ceil],['uHi',p.hi],['uSh',p.sh],['uClar',p.clar],['uTex',p.tex],['uSharp',p.sharp],['uSat',p.sat],['uVib',p.vib],['uVig',p.vig*1.1],['uBal',p.bal],['uGrain',p.grain],['uCell',L/2600*p.size/25],['uRough',p.rough],['uRGB',p.rgb],['uBloom',p.bloom?p.glow:0]])gl.uniform1f(U[n],x)}
// Карта окружения: управляемый фильтр по уменьшенной копии. Одна на весь снимок, поэтому между кусочками нет швов
function setGuide(small){
  const w=small.width,h=small.height,d=small.getContext('2d').getImageData(0,0,w,h).data,n=w*h,I=new Float32Array(n),Q=new Float32Array(n);
  for(let i=0;i<n;i++){I[i]=(.2126*d[i*4]+.7152*d[i*4+1]+.0722*d[i*4+2])/255;Q[i]=I[i]*I[i]}
  const r=Math.max(2,Math.round(Math.max(w,h)*.035));
  const box=a=>{const t=new Float32Array(n),o=new Float32Array(n);
    for(let y=0;y<h;y++){let s=0,c=0;for(let x=-r;x<w;x++){if(x+r<w){s+=a[y*w+x+r];c++}if(x-r-1>=0){s-=a[y*w+x-r-1];c--}if(x>=0)t[y*w+x]=s/c}}
    for(let x=0;x<w;x++){let s=0,c=0;for(let y=-r;y<h;y++){if(y+r<h){s+=t[(y+r)*w+x];c++}if(y-r-1>=0){s-=t[(y-r-1)*w+x];c--}if(y>=0)o[y*w+x]=s/c}}
    return o};
  const m=box(I),q=box(Q),A=new Float32Array(n),B=new Float32Array(n);
  for(let i=0;i<n;i++){const v=Math.max(0,q[i]-m[i]*m[i]);A[i]=v/(v+.012);B[i]=m[i]*(1-A[i])}
  const a=box(A),b=box(B),o=new Float32Array(n*2);for(let i=0;i<n;i++){o[i*2]=a[i];o[i*2+1]=b[i]}
  Engine.map={w,h,o};upGuide()}
function upGuide(){const g=Engine.map;if(!g||!ok)return;gl.activeTexture(gl.TEXTURE1);gl.texImage2D(gl.TEXTURE_2D,0,gl.RG16F,g.w,g.h,0,gl.RG,gl.FLOAT,g.o)}
function setSource(c){gl.activeTexture(gl.TEXTURE0);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,c);gl.uniform2f(U.uSrcSize,c.width,c.height)}
function place(pad,off,full,h,flip){gl.uniform2f(U.uPad,...pad);gl.uniform2f(U.uOff,...off);gl.uniform2f(U.uFull,...full);gl.uniform1f(U.uOutH,h);gl.uniform1f(U.uFlip,flip?1:0)}
// На экран
function draw(p,w,h){
  if(!ok)return;if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h);params(p,[w,h]);place([0,0],[0,0],[w,h],h,true);gl.drawArrays(gl.TRIANGLES,0,3)}
// В память: кусочек w×h снимка размером full, начиная с off
function read(p,w,h,pad,off,full,out){
  if(!ok)throw Error('gpu');
  if(w>fboW||h>fboH){fboW=Math.max(w,fboW);fboH=Math.max(h,fboH);gl.activeTexture(gl.TEXTURE3);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,fboW,fboH,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,fboTex,0)}
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.viewport(0,0,w,h);params(p,full);place(pad,off,full,h,false);gl.drawArrays(gl.TRIANGLES,0,3);
  gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,out);
  if(gl.isContextLost())throw Error('gpu')}
return{init,compile,setGlow,setGuide,upGuide,setSource,draw,read,ZERO,map:null,set onlost(f){onlost=()=>{lastLut=null;f()}},get ok(){return ok},get maxTex(){return maxTex}}
})();
