// Сборка JPEG полосами в отдельном потоке. Большой холст не нужен, поэтому снимок не упирается в ограничения iPhone.
// Цвет без прореживания (4:4:4).
const ZZ=[0,1,5,6,14,15,27,28,2,4,7,13,16,26,29,42,3,8,12,17,25,30,41,43,9,11,18,24,31,40,44,53,10,19,23,32,39,45,52,54,20,22,33,38,46,51,55,60,21,34,37,47,50,56,59,61,35,36,48,49,57,58,62,63];
const QY=[16,11,10,16,24,40,51,61,12,12,14,19,26,58,60,55,14,13,16,24,40,57,69,56,14,17,22,29,51,87,80,62,18,22,37,56,68,109,103,77,24,35,55,64,81,104,113,92,49,64,78,87,103,121,120,101,72,92,95,98,112,100,103,99];
const QC=[17,18,24,47,99,99,99,99,18,21,26,66,99,99,99,99,24,26,56,99,99,99,99,99,47,66,99,99,99,99,99,99,...Array(32).fill(99)];
const DCY=[[0,1,5,1,1,1,1,1,1,0,0,0,0,0,0,0],[0,1,2,3,4,5,6,7,8,9,10,11]],DCC=[[0,3,1,1,1,1,1,1,1,1,1,0,0,0,0,0],[0,1,2,3,4,5,6,7,8,9,10,11]];
const hex=s=>s.match(/../g).map(x=>parseInt(x,16));
const ACY=[[0,2,1,3,3,2,4,3,5,5,4,4,0,0,1,0x7d],hex('0102030004110512213141061351610722711432'+'8191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa')];
const ACC=[[0,2,1,2,4,4,3,4,7,5,4,4,0,1,2,0x77],hex('0001020311040521310612415107617113223281'+'08144291a1b1c109233352f0156272d10a162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a636465666768696a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9fa')];
const huff=([n,v])=>{const c=new Uint16Array(256),l=new Uint8Array(256);let code=0,k=0;for(let i=0;i<16;i++){for(let j=0;j<n[i];j++){c[v[k]]=code++;l[v[k++]]=i+1}code<<=1}return{c,l}};
const H=[huff(DCY),huff(ACY),huff(DCC),huff(ACC)];
let W,chunks,buf,pos,acc,bits,dc,fY,fC;
const byte=b=>{if(pos===buf.length){chunks.push(buf);buf=new Uint8Array(1<<20);pos=0}buf[pos++]=b};
const put=(v,n)=>{acc=acc<<n|v;bits+=n;while(bits>=8){const b=acc>>bits-8&255;byte(b);if(b===255)byte(0);bits-=8}acc&=(1<<bits)-1};
const word=v=>{byte(v>>8);byte(v&255)};
function begin(w,h,q){
  W=w;chunks=[];buf=new Uint8Array(1<<20);pos=0;acc=bits=0;dc=[0,0,0];
  const sc=q<50?5000/q:200-2*q,A=[1,1.387039845,1.306562965,1.175875602,1,.785694958,.541196100,.275899379];
  const T=t=>t.map(x=>Math.min(255,Math.max(1,Math.floor((x*sc+50)/100)))),ty=T(QY),tc=T(QC),F=t=>Float32Array.from(t,(x,i)=>1/(x*A[i>>3]*A[i&7]*8));
  fY=F(ty);fC=F(tc);
  [0xff,0xd8,0xff,0xe0,0,16,74,70,73,70,0,1,1,0,0,1,0,1,0,0].forEach(byte);
  word(0xffdb);word(132);[ty,tc].forEach((t,i)=>{byte(i);const z=[];t.forEach((x,j)=>z[ZZ[j]]=x);z.forEach(byte)});
  word(0xffc0);word(17);byte(8);word(h);word(w);byte(3);[1,0x11,0,2,0x11,1,3,0x11,1].forEach(byte);
  word(0xffc4);word(2+[DCY,ACY,DCC,ACC].reduce((a,t)=>a+17+t[1].length,0));[[0,DCY],[0x10,ACY],[1,DCC],[0x11,ACC]].forEach(([id,t])=>{byte(id);t[0].forEach(byte);t[1].forEach(byte)});
  word(0xffda);word(12);[3,1,0,2,0x11,3,0x11,0,63,0].forEach(byte)}
const D=[new Float32Array(64),new Float32Array(64),new Float32Array(64)],Z=new Int32Array(64);
function dct(d,o,s){
  const a=d[o],b=d[o+s],c=d[o+2*s],e=d[o+3*s],f=d[o+4*s],g=d[o+5*s],h=d[o+6*s],i=d[o+7*s];
  const t0=a+i,t7=a-i,t1=b+h,t6=b-h,t2=c+g,t5=c-g,t3=e+f,t4=e-f;
  let p=t0+t3,q=t0-t3,r=t1+t2,u=t1-t2;d[o]=p+r;d[o+4*s]=p-r;const z1=(u+q)*.707106781;d[o+2*s]=q+z1;d[o+6*s]=q-z1;
  p=t4+t5;r=t5+t6;u=t6+t7;const z5=(p-u)*.382683433,z2=.5411961*p+z5,z4=1.306562965*u+z5,z3=r*.707106781,z11=t7+z3,z13=t7-z3;
  d[o+5*s]=z13+z2;d[o+3*s]=z13-z2;d[o+s]=z11+z4;d[o+7*s]=z11-z4}
function block(d,f,k,hd,ha){
  for(let i=0;i<64;i+=8)dct(d,i,1);for(let i=0;i<8;i++)dct(d,i,8);
  for(let i=0;i<64;i++)Z[ZZ[i]]=Math.round(d[i]*f[i]);
  const num=(v,h,run)=>{const a=v<0?-v:v,n=a?32-Math.clz32(a):0,s=run<<4|n;put(h.c[s],h.l[s]);if(n)put(v<0?v+(1<<n)-1:v,n)};
  num(Z[0]-dc[k],hd,0);dc[k]=Z[0];
  let e=63;while(e>0&&!Z[e])e--;
  for(let i=1,r=0;i<=e;i++){if(!Z[i]){r++;continue}while(r>15){put(ha.c[0xf0],ha.l[0xf0]);r-=16}num(Z[i],ha,r);r=0}
  if(e<63)put(ha.c[0],ha.l[0])}
function strip(px,h){
  const [y,b,r]=D;
  for(let Y=0;Y<h;Y+=8)for(let X=0;X<W;X+=8){
    for(let j=0,n=0;j<8;j++){const row=Math.min(h-1,Y+j)*W;for(let i=0;i<8;i++,n++){const o=(row+Math.min(W-1,X+i))*4,R=px[o],G=px[o+1],B=px[o+2];
      y[n]=.299*R+.587*G+.114*B-128;b[n]=-.168736*R-.331264*G+.5*B;r[n]=.5*R-.418688*G-.081312*B}}
    block(y,fY,0,H[0],H[1]);block(b,fC,1,H[2],H[3]);block(r,fC,2,H[2],H[3])}}
function end(){if(bits)put((1<<8-bits)-1,8-bits);word(0xffd9);chunks.push(buf.slice(0,pos));const b=new Blob(chunks,{type:'image/jpeg'});chunks=buf=null;return b}
onmessage=({data:m})=>{
  if(m.begin)begin(...m.begin);
  else if(m.px){strip(m.px,m.h);postMessage({px:m.px},[m.px.buffer])}
  else if(m.end)postMessage({blob:end()})};
