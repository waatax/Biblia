'use strict';
const folio=document.querySelector('#folio');
const nav=document.querySelector('nav');
const views={view:'立體圖',top:'俯視圖',front:'正視圖',side:'側視圖',live:'旋轉模型'};
const drawings={panorama:'曠野全景',court:'外院平面',interior:'帳幕內部'};
const drawingNotes={
  panorama:'曠野營地的情境復原插畫。柱距、屋頂坡度和器具外形供想像，尺寸請看平面圖。',
  court:'北上東右。由東門向西讀圖，先見燔祭壇，再見洗濯盆。點「原圖」放大查看尺寸。',
  interior:'北側是陳設餅桌，南側是金燈臺。香壇在幔子外，約櫃在幔子內。'
};
const labels={ArrowLeft:'左轉',ArrowRight:'右轉',ArrowUp:'俯看',ArrowDown:'平看','+':'放大','-':'縮小',Home:'重設'};
const bounds={jerusalem_core:[31.735,35.195,31.805,35.275],holy_land:[31.1,34.15,33.62,36],anatolia_aegean:[34.4,21.5,41.5,36.6]};
let current,base,viewer,serial=0;
// Same XY model coordinates and orthographic framing as build_architecture.py.
const plans=[
  [[0,0,108,58],[50,0,'東門'],[24,0,'燔祭壇'],[5,0,'洗濯盆'],[-14,0,'聖所'],[-30,0,'至聖所']],
  [[5,0,111,66],[29,6,'銅柱'],[25,0,'前廊'],[0,0,'外殿'],[-30,0,'內殿'],[44,-16,'銅海']],
  [[0,0,104,108],[11,-36,'水池'],[24,-11,'門樓'],[30,8,'石料'],[10,25,'聖殿區']],
  [[0,0,104,108],[10,25,'聖殿平臺'],[10,6,'南階'],[7,-19,'下城'],[-28,-13,'上城'],[-38,11,'宮殿區']],
  [[0,0,112,90],[-41,-15,'防波堤'],[-33,19,'港口入口'],[-20,0,'外港'],[6,0,'內側泊位'],[29,0,'岸上高臺']],
  [[0,0,100,76],[0,-12,'廣場'],[0,8,'審判臺'],[11,8,'側階'],[0,29,'柱廊']],
  [[0,4,110,77],[0,-28,'街道'],[0,-9,'舞臺'],[0,5,'表演區'],[0,27.5,'橫向走道'],[25,23,'觀眾席']]
];
function markPlan(stage,caption){
  const [[cx,cy,w,h],...features]=plans[plates.indexOf(current)];
  const span=Math.max(w,1.44*h)*1.09;
  const list=document.createElement('ol');
  list.className='plan-key';
  features.forEach(([x,y,name],i)=>{
    const tag=document.createElement('span'),item=document.createElement('li');
    tag.className='locator';tag.textContent=i+1;tag.title=name;tag.setAttribute('aria-hidden','true');
    tag.style.left=(50+100*(x-cx)/span)+'%';
    tag.style.top=(50-144*(y-cy)/span)+'%';
    item.textContent=name;list.append(item);stage.append(tag);
  });
  caption.replaceChildren(list);
}
function links(list,bible){
  let result=[];
  for(let i=0;i<list.length;i+=2){
    const url=bible?'index.html#read/'+list[i+1]:list[i+1];
    result.push(`<a href="${url}">${list[i]} ↗</a>`);
  }
  return result.join('　');
}
function satellite([region,name,lat,lon]){
  const image='assets/maps/sat/'+region+'_sat.jpg';
  let pin='';
  if(lat){
    const [s,w,n,e]=bounds[region];
    pin=`<i style="left:${100*(lon-w)/(e-w)}%;top:${100*(n-lat)/(n-s)}%"></i>`;
  }
  return `<figure><h2>衛星區位</h2><a class="photo" href="${image}"><div class="map"><img src="${image}" alt="${name} 衛星圖">${pin}</div></a>
    <figcaption>${name} · ${pin?'圓點標示大致區位':'不標定營地'}<br>NASA GIBS · Landsat WELD / Blue Marble 現代合成影像</figcaption></figure>`;
}
function credit([title,file,author,license]){
  const url='https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(file);
  const rights=license==='PD'?'公有領域':`<a href="https://creativecommons.org/licenses/${license}/">CC ${license.replace('/',' ').toUpperCase()}</a>`;
  return `<figure><h2>實景對照</h2><a class="photo" href="${base}-site.jpg"><img src="${base}-site.jpg" alt="${title}"></a>
   <figcaption>${title}<br><a href="${url}">${author} · Wikimedia Commons</a> · ${rights} · 縮圖轉檔</figcaption></figure>`;
}
function render(){
  const i=Math.max(0,plates.findIndex(p=>p.id===location.hash.slice(1)));
  current=plates[i];base='assets/architecture/'+i;
  document.title=current.name+' · Biblia 建築圖集';
  nav.innerHTML=plates.map((p,j)=>`<a href="#${p.id}" ${i===j?'aria-current="page"':''}>0${j+1}　${p.short}</a>`).join('');
  const faces=i===4?['西','南']:i>=5?['展示正面','展示右側']:['東','南'];
  const names=['上方',...faces];
  folio.innerHTML=`
    <div class="row"><div><div class="id">圖版 0${i+1}　／　${current.era}</div><h1>${current.name}</h1>
    <p>${current.intro}</p></div><a download="${current.id}.blend" href="${base}.blend">下載 Blender 模型 ↓</a></div>
    <div class="layout"><div><div class="stage"></div>
    <div class="tools">${Object.entries(i===0?{...drawings,...views}:views).map(([v,t])=>`<button data-view="${v}">${t}</button>`).join('')}<a id="full">原圖 ↗</a></div>
    <div class="controls"></div><div class="caption" role="status"></div></div>
    <aside><article><h2>循經文讀圖</h2><p>${current.read}</p>${links(current.ref,true)}</article>
    <article><h3>模型如何呈現</h3>${current.model}</article>
    <article><h3>復原的限制</h3>${current.limit}</article></aside></div>
    ${i===0?tentStudy():''}
    <section class="plate"><h2>三視圖</h2><div class="grid">${['top','front','side'].map((v,j)=>`<figure><a href="${base}-${v}.jpg"><img src="${base}-${v}.jpg" alt="${current.name} · ${views[v]}"></a><figcaption>${views[v]}　／　${names[j]}</figcaption></figure>`).join('')}</div></section>
    <div class="context">${credit(current.photo)}${satellite(current.map)}</div>
    <div class="sources">研究與資料　${links(current.source)}</div>
    <div class="row"><a href="#${plates[(i+6)%7].id}">← ${plates[(i+6)%7].name}</a><a href="#${plates[(i+1)%7].id}">${plates[(i+1)%7].name} →</a></div>`;
  const map=folio.querySelector('.map'),img=map.querySelector('img');
  const fit=()=>{
    const ratio=img.naturalWidth/img.naturalHeight;
    map.style.aspectRatio=String(ratio);
    map.style.width=Math.min(map.parentElement.clientWidth,map.parentElement.clientHeight*ratio)+'px';
  };
  img.onload=fit;if(img.naturalWidth)fit();
  window.onresize=fit;
  show(i===0?'panorama':'view');
  window.scrollTo(0,0);
}
function tentStudy(){
  return `<section class="plate"><h2>從外院到幔子內</h2>
  <div class="tent-pair">
  <figure><a href="assets/architecture/tent-court.svg"><img src="assets/architecture/tent-court.svg" alt="會幕外院比例平面圖"></a>
  <figcaption>院子的東邊有三段，兩側各十五肘，中間二十肘是繡花門簾。院子四周的細麻帷子高五肘。<a href="index.html#read/2/27/13">出 27:13–18 ↗</a></figcaption></figure>
  <figure><a href="assets/architecture/tent-interior.svg"><img src="assets/architecture/tent-interior.svg" alt="帳幕內部與器具方位"></a>
  <figcaption>「把桌子安在幔子外帳幕的北面；把燈臺安在帳幕的南面，彼此相對。」<a href="index.html#read/2/26/35">出 26:35 ↗</a>　金香壇另設在幔子前。<a href="index.html#read/2/30/6">出 30:6 ↗</a></figcaption></figure>
  </div>
  <div class="sources"><h3>外院、營中與營外</h3>白色帷子圍住的是會幕外院。帷子以外還有以色列人的營地，出了營地才是「營外」。利未記所說把贖罪祭公牛的其餘部分搬到營外潔淨之地焚燒，與在院內壇上燒脂油是兩個地點。　<a href="index.html#read/4/2/2">民 2:2 ↗</a>　<a href="index.html#read/3/4/8">利 4:8–12 ↗</a></div></section>`;
}
async function show(v){
  const token=++serial;
  viewer?.destroy();viewer=null;
  const stage=folio.querySelector('.stage'),controls=folio.querySelector('.controls'),caption=folio.querySelector('.caption'),full=folio.querySelector('#full');
  folio.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===v)));
  controls.replaceChildren();
  full.hidden=v==='live';
  if(v in drawings){
    full.href='assets/architecture/tent-'+v+(v==='panorama'?'.png':'.svg');
    stage.innerHTML=`<img src="${full.href}" alt="會幕 · ${drawings[v]}">`;
    caption.textContent=drawingNotes[v];
    return;
  }
  if(v!=='live'){
    full.href=base+'-'+v+'.jpg';
    stage.innerHTML=`<img src="${full.href}" alt="${current.name} · ${views[v]}">`;
    caption.textContent='Blender · '+views[v]+'　／　'+(Number(base.split('/').pop())<2?'局部剖開的經文比例模型':'空間關係示意，非實測圖');
    if(v==='top')markPlan(stage,caption);
    return;
  }
  caption.textContent='載入模型中…';
  try{
    const response=await fetch(base+'.json');
    if(!response.ok)throw Error('Model unavailable');
    const data=await response.json();
    if(token!==serial)return;
    stage.innerHTML='<canvas tabindex="0" aria-label="三維模型，可用方向鍵旋轉，加減鍵縮放"></canvas>';
    viewer=drawBuilding(stage.firstChild,data);
    controls.innerHTML=Object.entries(labels).map(([key,l])=>`<button data-control="${key}">${l}</button>`).join('');
    caption.textContent='拖動旋轉，也可用方向鍵調整視角。互動版採簡化材質。';
  }catch(error){
    if(token!==serial)return;
    show('view');caption.textContent='此裝置目前無法顯示互動模型，已切換至立體圖。';
  }
}
folio.onclick=e=>{
  if(e.target.dataset.view)show(e.target.dataset.view);
  if(e.target.dataset.control)viewer?.control(e.target.dataset.control);
};
window.addEventListener('hashchange',render);
render();
