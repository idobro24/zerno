// Свои пресеты: читаем настройки Camera Raw из XMP, DNG (там внутри тот же XMP) и JSON. Хранятся только в телефоне
const Own=(()=>{
const KEY='zerno.presets',list=[];
const C='Red|Orange|Yellow|Green|Aqua|Blue|Purple|Magenta';
const NUM=new RegExp(`^(Exposure2012|Contrast2012|Highlights2012|Shadows2012|Whites2012|Blacks2012|IncrementalTemperature|IncrementalTint|Vibrance|Saturation|Texture|Clarity2012|Dehaze|Sharpness|GrainAmount|GrainSize|GrainFrequency|PostCropVignetteAmount|(Hue|Saturation|Luminance)Adjustment(${C})|GrayMixer(${C})|SplitToning(ShadowHue|ShadowSaturation|HighlightHue|HighlightSaturation|Balance)|Parametric(Shadows|Darks|Lights|Highlights)|ColorGrade(MidtoneHue|MidtoneSat|MidtoneLum|ShadowLum|HighlightLum|GlobalHue|GlobalSat|GlobalLum))$`);
const CURVE=/^ToneCurvePV2012(Red|Green|Blue)?$/,DEF={GrainSize:25,GrainFrequency:50};
const num=(v,a,b,d)=>Number.isFinite(+v)&&v!=null?Math.min(b,Math.max(a,+v)):d;
// Дополнения «Зерна», которых нет в XMP: свечение и рецепт ч/б
function bloom(b){if(!b||typeof b!=='object')return null;
  const s=num(b.strength,0,1,0);return s?{strength:s,threshold:num(b.threshold,.2,.98,.77),radius:num(b.radiusRelativeToShortSide??b.radius,.002,.1,.02),warmth:num(b.warmth,0,1,0)}:null}
function mono(m){if(!Array.isArray(m)||m.length!==3)return null;const a=m.map(x=>num(x,0,2,0)),t=a[0]+a[1]+a[2];return t>.1?a.map(x=>+(x/t).toFixed(4)):null}
const QUIET=/^(Version|ProcessVersion|Name|Group|PresetType|UUID|Supports\w+|HasSettings|CameraModelRestriction|ToneCurveName\w*|Treatment|Bloom|MonoMix)$/;
// Что в JSON есть, а «Зерно» не знает
function extra(p,s){
  const u=[];for(const [k,v] of Object.entries(p.settings||{}))if(v&&!(k in s)&&!NUM.test(k)&&!CURVE.test(k)&&!QUIET.test(k)&&k!=='ConvertToGrayscale')u.push(k);
  for(const [k,v] of Object.entries(p.rendererNotes||{}))if(!/^(description|pipeline|referenceColorSamples|monochromeMixRGB|optionalHighlightBloom)$/.test(k)&&v)u.push(k);
  return u.slice(0,6)}
// Оставляем только знакомые параметры с допустимыми числами
function clean(raw,notes){
  const s={},B=bloom(notes?.optionalHighlightBloom||raw?.Bloom),M=mono(notes?.monochromeMixRGB||raw?.MonoMix);if(B)s.Bloom=B;if(M)s.MonoMix=M;
  for(const [k,v] of Object.entries(raw||{})){
    if(NUM.test(k)){const n=typeof v==='number'?v:parseFloat(v),m=/Hue$/.test(k)?360:k==='Exposure2012'?5:150;if(Number.isFinite(n)&&n)s[k]=Math.min(m,Math.max(-m,n))}
    else if(CURVE.test(k)&&Array.isArray(v)){
      const p=v.map(q=>Array.isArray(q)?q.map(Number):[]).filter(q=>q.length===2&&q.every(n=>n>=0&&n<=255)).sort((a,b)=>a[0]-b[0]).filter((q,i,a)=>!i||q[0]>a[i-1][0]);
      if(p.length>1&&p.some(q=>q[0]!==q[1]))s[k]=p}
    else if(k==='ConvertToGrayscale'&&(v===true||/^true$/i.test(v)))s[k]=true}
  return s}
const real=s=>Object.keys(s).some(k=>!(k in DEF)&&!/Hue$|Balance$/.test(k));
function fromXmp(text,file){
  const d=new DOMParser().parseFromString(text,'text/xml');if(d.querySelector('parsererror'))return null;
  const raw={},miss=new Set(),CRS='http://ns.adobe.com/camera-raw-settings/1.0/';let name='';
  // Сам пресет лежит в верхнем Description, вложенные (профиль, маски) не смешиваем с ним
  const top=[...d.getElementsByTagName('*')].filter(e=>e.localName==='Description'&&e.parentNode.localName==='RDF');
  for(const e of top){
    for(const a of e.attributes)if(a.namespaceURI===CRS)raw[a.localName]=a.value;
    for(const c of e.children)if(c.namespaceURI===CRS){
      const li=[...c.getElementsByTagName('*')].filter(x=>x.localName==='li');
      if(CURVE.test(c.localName))raw[c.localName]=li.map(x=>x.textContent.split(',').map(Number));
      else if(c.localName==='Name'){const x=li.find(x=>x.textContent.trim());if(x)name=x.textContent.trim()}
      else if(c.localName==='Look'&&/Name/.test(c.innerHTML))miss.add('цветовой профиль');
      else if(/Corrections$/.test(c.localName)&&li.length)miss.add('маски');
      else if(!li.length)raw[c.localName]=c.textContent.trim()}}
  if(raw.Treatment==='Black & White')raw.ConvertToGrayscale=true;
  if(['RedHue','RedSaturation','GreenHue','GreenSaturation','BlueHue','BlueSaturation','ShadowTint'].some(k=>parseFloat(raw[k])))miss.add('калибровка камеры');
  if(raw.CameraProfile&&!/^(Adobe Standard|Adobe Color|Embedded|Default Color|Color)$/i.test(raw.CameraProfile))miss.add('цветовой профиль');
  if(raw.WhiteBalance==='Custom'&&raw.Temperature&&raw.IncrementalTemperature==null)miss.add('баланс белого для RAW');
  const old=raw.Exposure2012==null&&raw.Contrast2012==null&&(raw.Exposure!=null||raw.FillLight!=null);if(old)miss.add('старые настройки тона (до 2012 года)');
  return[{name:name||file,settings:clean(raw),miss:[...miss]}]}
async function parse(f){
  const file=f.name.replace(/\.[^.]+$/,'').replace(/_/g,' ').trim()||'Пресет',text=(await f.text()).replace(/^\uFEFF/,'');
  if(/^\s*[[{]/.test(text)){const j=JSON.parse(text),a=Array.isArray(j)?j:j.presets||[j];return a.map((p,i)=>{const s=clean(p.settings||p,p.rendererNotes);return{name:String(p.name||(a.length>1?file+' '+(i+1):file)).trim(),settings:s,miss:extra(p,s)}})}
  const a=text.indexOf('<x:xmpmeta'),b=text.indexOf('</x:xmpmeta>',a);
  return a<0||b<0?null:fromXmp(text.slice(a,b+12),file)}
const store=()=>{try{localStorage.setItem(KEY,JSON.stringify(list));return true}catch(e){return false}};
async function read(files){
  const now=Date.now(),fresh=[],r={added:[],renew:[],same:[],bad:[],miss:[],saved:true},miss=new Set(),sig=s=>JSON.stringify(Object.entries(s).filter(([k,v])=>v&&DEF[k]!==v).sort(([a],[b])=>a<b?-1:1)),all=()=>[...PRESETS,...list,...fresh];
  for(const f of files){
    let ps=null;try{ps=f.size<2e8?await parse(f):null}catch(e){}
    ps=(ps||[]).filter(p=>real(p.settings));if(!ps.length){r.bad.push(f.name);continue}
    for(const p of ps){
      const name=p.name.slice(0,60),q=sig(p.settings),twin=all().find(x=>sig(x.settings)===q);
      if(twin){r.same.push(twin.name);continue}
      p.miss.forEach(m=>miss.add(m));
      // Пресет с тем же именем обновляется на месте, ключ прежний, поэтому открытый снимок его не теряет
      const old=list.findIndex(x=>x.name===name);
      if(old>=0){const x=list.splice(old,1)[0];x.settings=p.settings;x.t=now;fresh.push(x);r.renew.push(x);continue}
      let n=name,i=2;while(all().some(x=>x.name===n))n=name+' '+i++;
      const x={id:'u'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),name:n,settings:p.settings,t:now};fresh.push(x);r.added.push(x)}}
  // Последняя загрузка всегда первая, внутри неё порядок как в файле
  list.unshift(...fresh);
  r.miss=[...miss];if(fresh.length){r.saved=store();try{navigator.storage?.persist?.()}catch(e){}}
  return r}
try{for(const p of JSON.parse(localStorage.getItem(KEY)||'[]')){const s=clean(p.settings);if(typeof p.id==='string'&&/^u\w+$/.test(p.id)&&real(s))list.push({id:p.id,name:String(p.name),settings:s,t:+p.t||0})}
  // Загруженные до v5 стояли по старшинству. Время берём из ключа, соседние по времени считаем одной загрузкой
  let was=0,t=0;for(const p of list)if(!p.t){const q=parseInt(p.id.slice(1,9),36)||0;if(q-was>3000||!t)t=q;was=q;p.t=t}
  list.sort((a,b)=>b.t-a.t)}catch(e){}
return{list,read,drop(id){const i=list.findIndex(x=>x.id===id);if(i>=0){list.splice(i,1);store()}}}
})();
