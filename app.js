{
const VER=5,$=s=>document.querySelector(s),E=Engine;
const file=$('#file'),view=$('#view'),before=$('#before'),frame=$('#frame'),stage=$('#stage'),strip=$('#strip'),sheet=$('#sheet'),busy=$('#busy'),cut=$('#cut');
const ADJ=[['exposure','Экспозиция',-3,3,.05],['contrast','Контраст',-100,100,1],['temp','Температура',-100,100,1],['sat','Насыщенность',-100,100,1],['high','Света',-100,100,1],['shad','Тени',-100,100,1],['grain','Зернистость',-100,100,1],['vig','Виньетка',-100,100,1]];
const PREVIEW=1600,THUMB=168,TILE=1024,PAD=16,IOS=/iP(hone|ad|od)/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1,PHONE=IOS||/Android/.test(navigator.userAgent);
// Верхняя граница для сохранения: 50 Мп, на устройствах с малой памятью 24 Мп
const MAXPX=(navigator.deviceMemory&&navigator.deviceMemory<4?24.5:50)*1e6;
// Пресет хранится по имени-ключу: b0…b14 встроенные, u… загруженные
const mine=Own.list,preset=id=>id&&(id[0]==='b'?PRESETS[+id.slice(1)]:mine.find(x=>x.id===id));
const blank=()=>({p:'',a:100,adj:{...E.ZERO}}),copy=s=>({p:s.p,a:s.a,adj:{...s.adj}}),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
let kept=null,photo=null,S=blank(),hist=[blank()],at=0,comparing=false,cutX=.5;
const wait=()=>new Promise(r=>setTimeout(r));

// ---- окна
let sheetOff=null;
function say(title,text,btns,img){
  const box=sheet.firstElementChild;box.className='';box.innerHTML='<h2 id="sh"></h2>';box.firstChild.textContent=title;
  if(img){const i=new Image();i.src=img;i.alt='Готовый снимок';box.append(i)}
  if(text){const p=document.createElement('p');p.textContent=text;box.append(p)}
  btns.forEach(([t,f,keep],i)=>{const b=document.createElement('button');b.className=i?'line':'main';b.textContent=t;b.onclick=()=>{if(!keep)hide();f&&f(b)};box.append(b)});
  sheet.hidden=false;box.scrollTop=0;box.querySelector('button').focus({preventScroll:true})}
function hide(){sheet.hidden=true;const f=sheetOff;sheetOff=null;f&&f()}
sheet.onclick=e=>{if(e.target===sheet)hide()};
function work(t,k){busy.hidden=t==null;if(t!=null){busy.querySelector('p').textContent=t;busy.querySelector('b').style.width=(k||0)*100+'%'}}

// ---- снимок
const canvasOf=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
// <img> сам учитывает поворот из EXIF и открывает HEIC там, где это умеет телефон
async function load(f){
  if(!f)return;
  work('Проявляю снимок');await wait();
  const url=URL.createObjectURL(f),img=new Image();img.decoding='async';img.src=url;
  try{await img.decode();if(!img.naturalWidth)throw 0}
  catch(e){URL.revokeObjectURL(url);work(null);
    const heic=/hei[cf]/i.test(f.type+f.name);
    return say(heic?'HEIC здесь не открывается':'Не получилось открыть',heic?'Этот браузер не умеет читать HEIC. На iPhone «Зерно» его открывает, а здесь сначала сохрани снимок как JPEG.':'Похоже, это не фотография или файл повреждён. Подойдут JPEG, PNG и HEIC, если его поддерживает телефон.',[['Выбрать другое',()=>file.click()],['Закрыть']])}
  try{
    if(photo)URL.revokeObjectURL(photo.url);
    const w=img.naturalWidth,h=img.naturalHeight,k=Math.min(1,PREVIEW/Math.max(w,h)),pw=Math.max(1,Math.round(w*k)),ph=Math.max(1,Math.round(h*k));
    before.width=pw;before.height=ph;const c=before.getContext('2d');c.imageSmoothingQuality='high';c.fillStyle='#fff';c.fillRect(0,0,pw,ph);c.drawImage(img,0,0,pw,ph);
    photo={file:f,img,url,w,h,pw,ph,name:(f.name||'photo').replace(/\.[^.]+$/,'')};
    const g=Math.min(1,320/Math.max(pw,ph)),small=canvasOf(Math.max(2,Math.round(pw*g)),Math.max(2,Math.round(ph*g))),x=small.getContext('2d',{willReadFrequently:true});
    x.imageSmoothingQuality='high';x.drawImage(before,0,0,small.width,small.height);E.setGuide(small);
    const q=Math.min(1,560/Math.max(pw,ph)),lit=canvasOf(Math.max(2,Math.round(pw*q)),Math.max(2,Math.round(ph*q))),z=lit.getContext('2d',{willReadFrequently:true});z.imageSmoothingQuality='high';z.drawImage(before,0,0,lit.width,lit.height);E.setGlow(lit);
    S=blank();hist=[blank()];at=0;kept=null;compare(false);
    $('#hello').hidden=true;$('#lab').hidden=false;
    thumbs();fit();sync();strip.scrollTo(0,0);
  }catch(e){console.error(e);say('Не хватило памяти','Закрой другие приложения и попробуй ещё раз или выбери снимок поменьше.',[['Понятно']])}
  work(null)}
function thumbs(){
  const {pw,ph}=photo,k=THUMB/Math.min(pw,ph),W=Math.max(THUMB,Math.round(pw*k)),H=Math.max(THUMB,Math.round(ph*k)),ox=(W-THUMB)>>1,oy=(H-THUMB)>>1,t=canvasOf(THUMB,THUMB),c=t.getContext('2d');
  c.imageSmoothingQuality='high';c.drawImage(before,-ox,-oy,W,H);E.setSource(t);
  const out=new Uint8Array(THUMB*THUMB*4);
  strip.querySelectorAll('[data-p]').forEach(b=>{
    const x=b.querySelector('canvas').getContext('2d');
    if(!b.dataset.p)return x.drawImage(t,0,0);
    E.read(E.compile(preset(b.dataset.p)),THUMB,THUMB,[0,0],[ox,oy],[W,H],out);
    const d=x.createImageData(THUMB,THUMB);d.data.set(out);x.putImageData(d,0,0)});
  E.setSource(before)}
let raf=0;
const paint=()=>{if(!raf)raf=requestAnimationFrame(()=>{raf=0;if(photo&&!saving)E.draw(E.compile(preset(S.p),S.a,S.adj),photo.pw,photo.ph)})};
function fit(){
  if(!photo||!stage.clientWidth)return;const w=stage.clientWidth-8,h=stage.clientHeight-10,k=Math.min(w/photo.pw,h/photo.ph);
  frame.style.width=Math.round(photo.pw*k)+'px';frame.style.height=Math.round(photo.ph*k)+'px'}
new ResizeObserver(fit).observe(stage);

// ---- управление
function slider(host,key,label,min,max,step){
  const l=document.createElement('label');l.className='sl';l.innerHTML=`<span>${label}<output></output></span><input type="range" min="${min}" max="${max}" step="${step}">`;host.append(l);
  const r=l.querySelector('input'),o=l.querySelector('output'),def=key==='a'?100:0;
  const get=()=>key==='a'?S.a:S.adj[key],set=v=>{key==='a'?S.a=v:S.adj[key]=v};
  const show=()=>{const v=get(),q=x=>(x-min)/(max-min)*100,z=key==='a'?0:q(0),n=q(v);r.value=v;
    r.style.setProperty('--a',Math.min(z,n)+'%');r.style.setProperty('--b',Math.max(z,n)+'%');
    const t=key==='a'?v+'%':(v>0?'+':v<0?'−':'')+(step<1?Math.abs(v).toFixed(2).replace('.',','):Math.abs(v));o.textContent=t;r.setAttribute('aria-valuetext',t);l.classList.toggle('on',key!=='a'&&v!==0)};
  r.oninput=()=>{let v=+r.value;if(key!=='a'&&Math.abs(v)<(max-min)*.012)v=0;set(v);show();paint()};
  r.onchange=commit;
  // Двойное нажатие на название возвращает исходное значение
  let last=0;l.querySelector('span').onclick=e=>{e.preventDefault();const n=Date.now();if(n-last<400){set(def);commit()}last=n};
  return{show,r}}
const amount=slider($('#amount'),'a','Интенсивность',0,100,1),adj=ADJ.map(a=>slider($('#adj'),...a));
function tiles(){
  strip.innerHTML='';
  const add=(id,name)=>{const b=document.createElement('button');b.innerHTML=`<canvas width="${THUMB}" height="${THUMB}"></canvas>`;const s=document.createElement('span');s.textContent=name;b.append(s);b.dataset.p=id;strip.append(b)};
  add('','Оригинал');
  const n=document.createElement('button');n.id='add';n.innerHTML='<i aria-hidden="true"></i><span>Свои пресеты</span>';strip.append(n);
  mine.forEach(p=>add(p.id,p.name));PRESETS.forEach((p,i)=>add('b'+i,p.name))}
tiles();
strip.onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='add')return mine.length?manage():pick.click();const p=b.dataset.p;if(p===S.p)return;S.p=p;S.a=100;commit();b.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'nearest',inline:'center'})};
function commit(){if(!same(S,hist[at])){hist.length=at+1;hist.push(copy(S));if(hist.length>60)hist.shift();at=hist.length-1}sync()}
function sync(){
  amount.show();amount.r.disabled=!S.p;$('#amount').style.opacity=S.p?1:.4;adj.forEach(a=>a.show());
  strip.querySelectorAll('[data-p]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.p===S.p));
  $('#undo').disabled=!at;$('#redo').disabled=at===hist.length-1;$('#reset').disabled=same(S,blank());paint()}
const jump=k=>{if(hist[at+k]){at+=k;S=copy(hist[at]);sync()}};
$('#undo').onclick=()=>jump(-1);$('#redo').onclick=()=>jump(1);$('#reset').onclick=()=>{S=blank();commit()};
const tab=i=>[0,1].forEach(j=>{$('#t'+j).setAttribute('aria-selected',i===j);$('#p'+j).hidden=i!==j});
[0,1].forEach(i=>$('#t'+i).onclick=()=>{tab(i);if(!fresh.go())fresh.check(true)});
// Назад на главный экран. Если есть несохранённая обработка, сначала спрашиваем
function leave(){
  URL.revokeObjectURL(photo.url);photo=null;before.width=before.height=1;S=blank();hist=[blank()];at=0;compare(false);tab(0);
  $('#lab').hidden=true;$('#hello').hidden=false;if(!fresh.go())fresh.check(true)}
$('#home').onclick=()=>{
  if(!photo||saving)return;
  if(same(S,blank())||kept&&same(S,kept))return leave();
  say('Закрыть снимок?','Обработка не сохранена. Оригинал останется в галерее без изменений.',[['Сохранить',save],['Закрыть без сохранения',leave],['Продолжить обработку']])};
document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>file.click());
file.onchange=()=>{const f=file.files[0];file.value='';load(f)};
addEventListener('dragover',e=>e.preventDefault());addEventListener('drop',e=>{e.preventDefault();load(e.dataTransfer.files[0])});
addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!sheet.hidden)hide();
  if((e.metaKey||e.ctrlKey)&&e.code==='KeyZ'&&photo&&sheet.hidden&&busy.hidden){e.preventDefault();jump(e.shiftKey?1:-1)}});

// ---- свои пресеты
const pick=$('#pick');
function redraw(){const y=strip.scrollLeft;tiles();if(photo)thumbs();strip.scrollLeft=y;sync()}
pick.onchange=async()=>{
  const fs=[...pick.files];pick.value='';if(!fs.length)return;
  work('Читаю пресеты');await wait();const r=await Own.read(fs);work(null);redraw();
  const got=[...r.added,...r.renew];
  if(got.length){S.p=mine[0].id;S.a=100;commit();strip.scrollTo(0,0)}
  const t=[];
  if(r.renew.length)t.push('Обновлено: '+r.renew.map(x=>x.name).join(', ')+'.');
  if(r.same.length)t.push('Уже есть: '+r.same.join(', ')+'.');
  if(r.bad.length)t.push('Не получилось прочитать: '+r.bad.join(', ')+'. Подойдут XMP, DNG и JSON с настройками Lightroom. Архив ZIP сначала распакуй.');
  if(r.miss.length)t.push('Не всё из этих пресетов можно повторить: '+r.miss.join(', ')+'. Цвет может отличаться от Lightroom.');
  if(!r.saved)t.push('Телефон не дал их сохранить, после закрытия они пропадут.');
  if(got.length>1)t.push('Они стоят в начале ленты.');
  if(t.length)say(r.added.length?'Добавлено: '+r.added.length:r.renew.length?'Пресеты обновлены':'Новых пресетов нет',t.join(' '),[['Понятно']])};
function manage(){
  say('Свои пресеты','Хранятся только на этом устройстве. Сами файлы тоже сохрани у себя.',[['Загрузить ещё',()=>pick.click()],['Закрыть']]);
  const u=document.createElement('ul');u.className='own';
  mine.forEach(p=>{const l=document.createElement('li'),n=document.createElement('span'),b=document.createElement('button');n.textContent=p.name;b.textContent='Удалить';b.setAttribute('aria-label','Удалить '+p.name);
    let sure=0;b.onclick=()=>{if(!sure){sure=1;b.textContent='Точно?';b.className='sure';setTimeout(()=>{sure=0;b.textContent='Удалить';b.className=''},3000);return}
      Own.drop(p.id);l.remove();for(const h of hist)if(h.p===p.id)h.p='';if(S.p===p.id)S.p='';redraw();if(!mine.length)hide()};
    l.append(n,b);u.append(l)});
  sheet.firstElementChild.querySelector('p').after(u)}

// ---- до и после: шторка по кнопке, а если удерживать снимок, виден оригинал
function clip(){view.style.clipPath=comparing?`inset(0 0 0 ${cutX*100}%)`:'';cut.style.left=cutX*100+'%'}
function compare(on){comparing=on;cutX=.5;$('#cmp').setAttribute('aria-pressed',on);cut.hidden=!on;$('#tag').hidden=!on;clip()}
$('#cmp').onclick=()=>compare(!comparing);
let hold=0;
const move=e=>{const r=frame.getBoundingClientRect();cutX=Math.min(1,Math.max(0,(e.clientX-r.left)/r.width));clip()};
frame.onpointerdown=e=>{try{frame.setPointerCapture(e.pointerId)}catch(_){}if(comparing){hold=-1;move(e)}else hold=setTimeout(()=>{view.style.visibility='hidden';$('#tag').hidden=false},140)};
frame.onpointermove=e=>{if(hold===-1)move(e)};
frame.onpointerup=frame.onpointercancel=()=>{if(hold!==-1)clearTimeout(hold);hold=0;view.style.visibility='';$('#tag').hidden=!comparing};
frame.oncontextmenu=e=>e.preventDefault();

// ---- сохранение: снимок в полном размере считается кусочками и сразу собирается в JPEG
let saving=false;
async function render(scale){
  const W=Math.max(1,Math.round(photo.w*scale)),H=Math.max(1,Math.round(photo.h*scale)),p=E.compile(preset(S.p),S.a,S.adj);
  const wk=new Worker('encoder.js?v='+VER),wait1=()=>new Promise((y,n)=>{wk.onmessage=e=>y(e.data);wk.onerror=e=>n(Error(e.message||'worker'))});
  try{
    wk.postMessage({begin:[W,H,94]});
    const sw=Math.min(TILE,W)+PAD*2,t=canvasOf(sw,512+PAD*2),c=t.getContext('2d',{willReadFrequently:true}),tile=new Uint8Array(TILE*512*4);let buf=new Uint8Array(W*512*4);c.imageSmoothingQuality='high';
    for(let y=0;y<H;y+=512){
      const h=Math.min(512,H-y);
      for(let x=0;x<W;x+=TILE){
        const w=Math.min(TILE,W-x);
        c.fillStyle='#fff';c.fillRect(0,0,t.width,t.height);
        // за краем снимка повторяется крайний ряд, чтобы не было светлой каймы
        const l=x?PAD:0,u=y?PAD:0;c.drawImage(photo.img,l-x,u-y,W,H);
        const rx=W-x+l,ry=H-y+u;
        if(rx<t.width)c.drawImage(t,rx-1,0,1,t.height,rx,0,t.width-rx,t.height);
        if(ry<t.height)c.drawImage(t,0,ry-1,t.width,1,0,ry,t.width,t.height-ry);
        E.setSource(t);E.read(p,w,h,[l,u],[x,y],[W,H],tile);
        if(w===W)buf.set(tile.subarray(0,w*h*4));else for(let j=0;j<h;j++)buf.set(tile.subarray(j*w*4,(j+1)*w*4),(j*W+x)*4)}
      const r=wait1();wk.postMessage({px:buf,h},[buf.buffer]);buf=(await r).px;
      work('Печатаю в полном размере',Math.min(1,(y+h)/H))}
    const r=wait1();wk.postMessage({end:1});return{blob:(await r).blob,W,H}
  }finally{wk.terminate()}}
async function save(){
  if(saving||!photo)return;saving=true;work('Печатаю в полном размере',0);await wait();
  let out=null,scale=Math.min(1,Math.sqrt(MAXPX/(photo.w*photo.h)),65500/Math.max(photo.w,photo.h));
  for(let i=0;i<3&&!out;i++)try{out=await render(scale)}catch(e){console.error(e);scale*=.7;await new Promise(r=>setTimeout(r,400))}
  saving=false;if(E.ok){E.setSource(before);paint()}work(null);
  if(!out)return say('Не получилось сохранить','Снимку не хватило памяти. Закрой другие приложения и попробуй ещё раз.',[['Попробовать ещё раз',save],['Закрыть']]);
  const done=copy(S),name=photo.name+'-zerno.jpg',f=new File([out.blob],name,{type:'image/jpeg'}),url=URL.createObjectURL(f);
  sheetOff=()=>setTimeout(()=>URL.revokeObjectURL(url),60000);
  const down=()=>{const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();kept=done};
  const can=PHONE&&navigator.canShare&&navigator.canShare({files:[f]}),share=async b=>{try{await navigator.share({files:[f]});kept=done;b.textContent='Готово'}catch(e){if(e.name!=='AbortError')down()}};
  const mb=(out.blob.size/1048576).toFixed(1).replace('.',',');
  say('Снимок готов',`${out.W} × ${out.H}, ${mb} МБ, JPEG.`+(out.W<photo.w?` Оригинал ${photo.w} × ${photo.h}, пришлось уменьшить из-за памяти устройства.`:'')+(IOS&&can?' В следующем окне выбери «Сохранить изображение», и он появится в «Фото».':''),
    IOS&&can?[['Сохранить в «Фото»',share,1],['Скачать файлом',down,1],['Закрыть']]:[['Скачать',b=>{down();b.textContent='Скачано'},1],...(can?[['Поделиться',share,1]]:[]),['Закрыть']],url)}
$('#save').onclick=save;

// ---- как пользоваться и что нового
function notes(title,list,btns){
  say(title,'',btns);const d=document.createElement('dl');d.className='notes';
  for(const [t,x] of list){const a=document.createElement('dt'),b=document.createElement('dd');a.textContent=t;b.textContent=x;d.append(a,b)}
  const box=sheet.firstElementChild,by=document.createElement('p');box.firstChild.after(d);by.className='by';by.textContent='Created by Irina Dobroslavskaya. Версия '+VER;box.append(by)}
const info=()=>notes('Как пользоваться',[
  ['Выбери фото','Подойдут JPEG, PNG и HEIC, если его открывает телефон. Оригинал не меняется, снимок никуда не отправляется.'],
  ['Примерь пресет','Листай ленту: каждый пресет показан на твоём снимке. «Интенсивность» делает его мягче.'],
  ['Подстрой','Во вкладке «Настройка» ползунки добавляются к пресету. Двойное нажатие на название возвращает ноль.'],
  ['Сравни','Удерживай снимок, чтобы увидеть оригинал. Кнопка «До и после» включает шторку, её можно двигать.'],
  ['Отмени','Стрелки наверху отменяют и возвращают шаги, «Сбросить» убирает всё сразу.'],
  ['Сохрани','Готовый снимок сохраняется отдельным JPEG в полном размере, самые большие немного уменьшаются.'],
  ['Вернись на главный экран','Стрелка слева вверху закрывает снимок. Там можно выбрать другое фото.'],
  ['Свои пресеты','Плитка с плюсом загружает XMP, DNG и JSON. Они хранятся только на этом устройстве.'],
  ['Обновления','«Зерно» обновляется само, когда переходишь между вкладками. Проверить вручную: круглая стрелка внизу экрана.']],
  [['Понятно'],['Что нового',news]]);
// Для следующего выпуска поменяйте id и список: экран один раз откроется сам
const NEWS={id:3,list:[
  ['Свечение Bloom','Мягкий свет вокруг ярких участков, сам снимок остаётся резким. Работает в пресетах, где оно задано. Если такой пресет уже загружен, загрузи его файл ещё раз.'],
  ['Новые пресеты первыми','Последняя загрузка теперь стоит в самом начале ленты. Пресет с тем же названием обновляется, а не дублируется.'],
  ['Назад на главный экран','Стрелка слева вверху закрывает снимок. Если обработка не сохранена, «Зерно» сначала спросит.'],
  ['Обновление без переустановки','Новая версия включается при переходе между вкладками или по круглой стрелке внизу. Снимок и настройки остаются на месте.'],
  ['Свои пресеты','Загружай XMP, DNG и JSON с настройками Lightroom: плитка с плюсом в начале ленты.'],
  ['Как пользоваться','Подсказки теперь под кнопкой «i» внизу экрана.']]};
const seen=v=>{try{if(v)localStorage.setItem('zerno.news',v);return +localStorage.getItem('zerno.news')}catch(e){return NEWS.id}};
function news(){seen(NEWS.id);notes('Что нового',NEWS.list,[['Понятно']])}
document.querySelectorAll('[data-info]').forEach(b=>b.onclick=info);

// ---- обновление. Снимок и все шаги переживают перезагрузку: на секунду кладём их в память телефона
const shelf=(mode,f)=>new Promise((y,n)=>{const o=indexedDB.open('zerno',1);o.onupgradeneeded=()=>o.result.createObjectStore('s');o.onerror=()=>n(o.error);
  o.onsuccess=()=>{const t=o.result.transaction('s',mode),r=f(t.objectStore('s'));t.oncomplete=()=>{o.result.close();y(r.result)};t.onerror=t.onabort=()=>{o.result.close();n(t.error)}}});
let touch=false;
for(const t of ['pointerdown','pointerup','pointercancel'])addEventListener(t,()=>{touch=t==='pointerdown'},true);
const fresh={ready:0,busy:false,last:0,
  free:()=>sheet.hidden&&busy.hidden&&!saving&&!touch,
  mark(){document.body.classList.toggle('fresh',!!this.ready)},
  // Сама перезагружается один раз на версию, чтобы не зациклиться. Кнопка срабатывает всегда
  go(hand){
    if(!this.ready||!this.free())return false;
    try{if(!hand&&sessionStorage.getItem('zerno.upd')===String(this.ready))return false;sessionStorage.setItem('zerno.upd',this.ready)}catch(e){if(!hand)return false}
    this.start();return true},
  async start(){
    work('Обновляю');
    try{if(photo){const at0=at;await shelf('readwrite',s=>s.put({file:photo.file,name:photo.file.name,hist,at:at0,tab:$('#p0').hidden?1:0,t:Date.now()},'keep'))}}
    catch(e){work(null);return say('Снимок не сохранится при обновлении','Сначала сохрани его, потом обнови «Зерно».',[['Хорошо'],['Обновить сейчас',()=>location.reload()]])}
    try{(await navigator.serviceWorker?.getRegistration())?.update().catch(()=>{})}catch(e){}
    location.reload()},
  async check(auto){
    const now=Date.now();if(this.busy||auto&&now-this.last<5000)return;this.busy=true;this.last=now;let ok=true;
    if(!auto)document.body.classList.add('seek');
    try{const r=await fetch('index.html',{cache:'no-store'});if(!r.ok)throw 0;const v=+(/app\.js\?v=(\d+)/.exec(await r.text())||[])[1];if(!v)throw 0;this.ready=v>VER?v:0}catch(e){ok=false}
    this.busy=false;document.body.classList.remove('seek');this.mark();
    if(auto){if(this.ready&&Date.now()-now<4000)this.go();return}
    if(!this.free())return;
    if(ok&&this.ready)this.go(true);
    else if(ok&&navigator.onLine)say('Всё свежее','У тебя последняя версия: '+VER+'.',[['Понятно'],['Что нового',news]]);
    else say('Нет сети','Проверю обновление, когда появится интернет.',[['Понятно']])}};
document.querySelectorAll('[data-update]').forEach(b=>b.onclick=()=>fresh.check());
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!photo)fresh.check(true)});
// Возвращаем снимок после обновления
async function resume(){
  let k=null;try{if(!sessionStorage.getItem('zerno.upd'))return;k=await shelf('readwrite',s=>{const r=s.get('keep');s.delete('keep');return r})}catch(e){}
  if(!k||Date.now()-k.t>120000)return;
  await load(new File([k.file],k.name,{type:k.file.type}));if(!photo)return;
  hist=k.hist.map(h=>({p:preset(h.p)?h.p:'',a:h.a,adj:{...E.ZERO,...h.adj}}));at=Math.min(k.at,hist.length-1);S=copy(hist[at]);tab(k.tab);sync();
  strip.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'center'})}

// ---- запуск и установка
if(!E.init(view)){document.querySelector('.enter .main').disabled=true;$('#how').hidden=false;$('#how').textContent='Этому браузеру не хватает WebGL 2. Обнови телефон или открой «Зерно» в свежей версии Safari или Chrome.'}
E.onlost=()=>{if(photo){E.upGuide();E.setSource(before);paint()}};
const alone=navigator.standalone===true||matchMedia('(display-mode:standalone)').matches;
let offer=null;const inst=$('#install');
addEventListener('beforeinstallprompt',e=>{e.preventDefault();offer=e;inst.hidden=false});
addEventListener('appinstalled',()=>{inst.hidden=true});
if(IOS&&!alone)inst.hidden=false;
inst.onclick=async()=>{if(offer){offer.prompt();await offer.userChoice;offer=null;inst.hidden=true}
  else say('На экран «Домой»','Открой «Зерно» в Safari, нажми «Поделиться», затем «На экран „Домой“».',[['Понятно']])};
if('serviceWorker' in navigator&&/github\.io$|^localhost$/.test(location.hostname))navigator.serviceWorker.register('sw.js').catch(()=>{});
// Новичку показывать «Что нового» незачем, а тем, кто уже пользовался, экран откроется один раз
const old=!!navigator.serviceWorker?.controller||mine.length>0||seen()>0;
resume().finally(()=>{if(!old)seen(NEWS.id);else if(seen()!==NEWS.id&&sheet.hidden)news()});
}
