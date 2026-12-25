'use strict';
const folio=document.querySelector('#folio');
const nav=document.querySelector('nav');
const views={view:'立體圖',top:'俯視圖',front:'正視圖',side:'側視圖',live:'旋轉模型'};
const drawings={panorama:'曠野全景',court:'外院平面',interior:'帳幕內部',scale:'尺寸對照'};
const drawingNotes={
  terrain:'北上東右。虛線對應右側剖面，地表高度以公尺表示。點原圖放大。',
  panorama:'情境插畫，不能用來量距或數柱。請切換至「外院平面」「帳幕內部」和「尺寸對照」查看比例尺。',
  scale:'每條水平虛線相隔一肘。院門簾高五肘，正好是帳幕豎板高度的一半。',
  court:'北上東右。由東門向西讀圖，先見燔祭壇，再見洗濯盆。點「原圖」放大查看尺寸。',
  interior:'北側是陳設餅桌，南側是金燈臺。香壇在幔子外，約櫃在幔子內。'
};
const labels={ArrowLeft:'左轉',ArrowRight:'右轉',ArrowUp:'俯看',ArrowDown:'平看','+':'放大','-':'縮小',Home:'重設'};
const bounds={jerusalem_core:[31.735,35.195,31.805,35.275],holy_land:[31.1,34.15,33.62,36],anatolia_aegean:[34.4,21.5,41.5,36.6]};
let current,base,viewer,serial=0;
// Same XY model coordinates and orthographic framing as build_architecture.py.
const plans=[
  [[0,0,108,58],[50,0,'東門'],[24,0,'燔祭壇'],[5,0,'洗濯盆'],[-14,0,'聖所'],[-30,0,'至聖所']],
  [[9,0,132,76],[29,6,'銅柱'],[25,0,'前廊'],[0,0,'外殿'],[-30,0,'內殿'],[39,-23,'銅海（東南）'],[62,0,'銅壇（距廊 22 肘）'],[-6,-25,'盆座']],
  [[0,0,104,104],[-2,-31,'水池'],[7,-12,'門樓'],[12,-6,'石料'],[6,15,'聖殿區']],
  [[0,0,104,104],[6,15,'聖殿平臺'],[6,-2,'南階'],[1,-19,'下城'],[-22,-11,'上城'],[-36,9,'宮殿區']],
  [[0,0,112,90],[-41,-15,'防波堤'],[-33,19,'港口入口'],[-20,0,'外港'],[6,0,'內側泊位'],[29,0,'岸上高臺']],
  [[0,0,100,76],[0,-12,'廣場'],[0,8,'審判臺'],[11,8,'側階'],[0,29,'柱廊']],
  [[0,7,110,84],[0,-28,'街道'],[0,-9,'舞臺'],[0,5,'表演區'],[0,22.5,'下走道'],[0,33.5,'上走道'],[25,23,'觀眾席']]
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
const templeViews={cutaway:'剖視尺寸',plan:'尺寸平面',section:'縱剖',courts:'兩院與異文',bronze:'銅器',materials:'木石彩飾',exterior:'完整外觀'};
// Label centres in percent of the 2400 x 1440 Blender camera frame.
const parts=[
  [40,11,'殿身','60 × 20 × 30','長六十、寬二十、高三十肘。長度包括外殿與內殿，前廊另計。','王上 6:2–3','11/6/2'],
  [65,28,'前廊','寬 20 深 10','廊橫跨殿寬，向外伸十肘。代下 3:4 記高一百二十肘，圖中廊高只作示意。','王上 6:3','11/6/3','代下 3:4','14/3/4'],
  [68,53,'銅柱','高 18 ＋ 頂 5','雅斤、波阿斯各圍十二肘，柱頂飾網、石榴與百合花。代下另記三十五肘。','王上 7:15–22','11/7/15','代下 3:15','14/3/15'],
  [47,37,'外殿','長 40','香柏木雕飾包金。金燈臺左右各五，模型示意造型，數量以經文為準。','王上 6:17–18','11/6/17','王上 7:49','11/7/49'],
  [22,25,'內殿','20 × 20 × 20','至聖所長、寬、高各二十肘，內貼精金。模型採內外殿同一地坪，內殿上方留出十肘，經文未詳述這段空間的用途。','王上 6:19–22','11/6/19'],
  [24,53,'基路伯','翼展 10','兩座橄欖木基路伯包金，各高十肘，每翅五肘。兩座展翅相接，合計二十肘。','王上 6:23–28','11/6/23','代下 3:11–13','14/3/11'],
  [9,44,'旁屋','寬 5／6／7','由下往上逐層加寬，每層高五肘。殿牆外有收進的臺階，用來承托屋梁。','王上 6:5–10','11/6/5'],
  [88,62,'銅壇','距廊 22 肘','長、寬各二十肘，高十肘。廊外緣至壇西緣採 22 肘，為後期類比。','代下 4:1','14/4/1'],
  [33,73,'盆座','4 × 4 × 3','銅座十具，南北各五。每座四輪，輪高一肘半。盆徑四肘，每盆容四十罷特。','王上 7:27–39','11/7/27'],
  [62,81,'銅海','東南 · 徑 10','殿前南側，高五肘。海心在廊外緣以東九肘、中軸以南二十三肘，為模型推定。口沿厚一掌，周圍三十肘。十二頭銅牛分向四方，每方三頭。兩卷分記二千與三千罷特。','王上 7:39','11/7/39','王上 7:23–26','11/7/23','代下 4:2–5','14/4/2'],
  [81,85,'院落','院界未載','內院用三層鑿石和一層香柏木。祭司院、大院及包銅的院門有記載，兩院長寬未載。','王上 6:36','11/6/36','代下 4:9','14/4/9']
];
function annotateTemple(stage){
  const panel=document.createElement('div');
  panel.className='part-note';
  panel.setAttribute('aria-live','polite');
  stage.after(panel);
  const pins=parts.map(([x,y,name,size],i)=>{
    const b=document.createElement('button');
    b.className='part-pin';
    b.style.left=x+'%';b.style.top=y+'%';
    b.innerHTML=(i+1)+'<span> '+name+' · '+size+'</span>';
    b.setAttribute('aria-label',(i+1)+' '+name+' '+size);
    b.onclick=e=>{e.stopPropagation();select(i)};
    stage.append(b);
    return b;
  });
  function select(i){
    pins.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
    const [,,name,size,note,...refs]=parts[i];
    panel.innerHTML='<strong>'+(i+1)+'　'+name+'　'+size+(i===10||size.endsWith('肘')?'':' 肘')+'</strong>　'+links(refs,true)+'<br>'+note;
  }
  select(0);
}
const templeNotes={
  plan:'圖上方為北。銅海在殿前東南側，廊至壇採 22 肘。廊深十肘另計，殿身六十肘由內殿二十肘和外殿四十肘組成。',
  section:'剖面採同一地坪，內殿上方的十肘高差有其他復原方案。圖中旁屋移至殿身內作比較。',
  courts:'院牆採虛擬範圍，不能據圖量距。右側分列兩卷記載。',
  bronze:'左圖與右圖用不同肘尺。容量分別按兩卷列出，沒有推算成公升。',
  materials:'材質按經文列出，色票與雕飾樣式為設計詮釋。',
  exterior:'閉合南牆及屋面。立體圖、俯視圖與側視圖採剖開狀態，方便讀取內部。'
};
function platesFor(i){
  if(!i)return drawings;
  return i===1?templeViews:{study:'空間導讀',terrain:'等高線與剖面'};
}
function sourceFor(v){
  if(v==='exterior')return base+'-exterior.jpg?v=70';
  if(v==='cutaway')return base+'-view.jpg?v=70';
  const suffix=v==='panorama'?'.png':'.svg';
  return 'assets/architecture/'+current.id+'-'+v+suffix+'?v=70';
}
function courtStudy(){
  return `<section class="plate court-study" id="court-study">
    <h2>從殿門到銅壇，途中有多遠？</h2>
    <p><a href="index.html#read/14/8/12">代下 8:12</a> 把壇定位在廊前，<a href="index.html#read/29/2/17">珥 2:17</a> 提到祭司在廊與壇之間。下圖沿東西軸比較水平距離，從廊外緣量到壇身近緣，包含踏步所佔的空間。</p>
    <div class="court-box">
      <div role="group" aria-label="切換廊壇距離假設">
        <button data-gap="22" aria-pressed="true">現有模型 · 22 肘</button>
        <button data-gap="13.75">按壇寬換算</button>
        <button data-gap="14">舊版配置 · 14 肘</button>
      </div>
      <svg viewBox="0 0 600 192" role="img" aria-label="殿門、廊、柱軸與壇身的軸向距離，單位為肘">
        <rect x="28" y="58" width="100" height="72" fill="#e8c78c"/>
        <path d="M28 44V142M118 43V142" stroke="#613c27" stroke-width="3"/>
        <path d="M128 48V149" stroke="#784628" stroke-dasharray="4 3"/>
        <g text-anchor="middle" font-size="17" fill="#213e39">
          <text x="28" y="30">殿門</text><text x="118" y="30">柱軸</text>
          <text x="74" y="90">前廊</text><text x="74" y="113">10 肘</text>
          <text x="128" y="172">廊外緣</text>
          <path id="gap-line" stroke="#1f645c" stroke-width="2"/>
          <text id="gap-value" y="85" font-size="21" font-weight="bold"></text>
          <g id="gap-altar"><rect y="58" width="200" height="72" fill="#88451e"/>
            <text x="100" y="101" fill="#fff9ed">銅壇　20 肘</text></g>
          <path d="M445 153v10m0-5h100m0-5v10" stroke="currentColor" stroke-width="2"/>
          <text x="495" y="184">10 肘</text>
        </g>
      </svg>
      <div role="status" id="gap-result"></div>
      <p>切換只調整這張比較圖。3D 與平面圖固定採 22 肘。前廊深 10 肘、壇寬 20 肘來自 <a href="index.html#read/11/6/3">王上 6:3</a>、<a href="index.html#read/14/4/1">代下 4:1</a>。柱軸退入廊內 1 肘是模型假設。圖中殿門指殿身入口，外院大門的位置仍未知。</p>
    </div>
    <div class="court-evidence">
      <article><h3>第一聖殿時期｜耶路撒冷的實物證據</h3>
      <p>聖殿山以南的俄斐勒（Ophel）發掘出兩座塔樓、一道門及相鄰的王室建築。這些遺構可供研究當時的城防與建築技術。發掘報告中的門沒有被確認為聖殿院門，不能用它與山頂的距離反推院深。</p>
      <p>即使知道外牆全長，仍須定位殿身、內院界線及祭壇，才能求出其中一段距離。模型地板的邊緣只界定展示範圍。</p>
      <a href="https://heb.archaeology.huji.ac.il/sites/default/files/archaeology/files/qedem29.pdf">希伯來大學《Qedem》29，俄斐勒發掘摘要 ↗</a></article>
      <article><h3>第二聖殿｜可計算的比較資料</h3>
      <p>《米示拿》記院長 187、寬 135 肘。由東向西依序是以色列人區 11、祭司區 11、壇 32、廊壇之間 22、殿 100、殿後 11 肘，合計 187。這組資料描述後期院落，不能當作所羅門外院的測量結果。</p>
      <p>假設兩代的廊壇距離與壇寬保持同一比例，可試算 22 × 20 ÷ 32 ＝ 13.75 肘。若保留相同的活動空間，則可試放 22 肘。兩種算法都缺少第一聖殿現場測量驗證，兩值也不代表上下限。</p>
      <a href="https://www.sefaria.org/Mishnah_Middot.5.1?lang=bi">《米示拿》Middot 5:1 ↗</a></article>
    </div>
    <h2>第三聖殿與古殿定位</h2>
    <p>古殿位置的研究、宗教團體的重建倡議和政府核准的工程，分屬不同問題。聖殿山也是穆斯林尊崇的尊貴禁地（Haram al-Sharif）。以下比較古址假說，沒有把現代宗教建築標成預定工地。</p>
    <div class="court-evidence">
      <article><h3>兩種古址假說</h3><p>Leen Ritmeyer 把至聖所定位在圓頂清真寺下的露出基岩。Asher Kaufman 則主張往西北移，在內平台西北部的靈魂圓頂附近。兩說採用不同的定位基準，均不能單獨證明所羅門銅壇的位置。</p>
      <a href="https://library.biblicalarchaeology.org/sidebar/where-was-the-temple/">《聖經考古評論》古址比較圖 ↗</a></article>
      <article><h3>誰在準備重建？</h3><p>聖殿研究所（Temple Institute）公開說明在場外準備祭壇的構想。這是宗教團體的計畫。以色列總理辦公室在 2024 年 7 月 24 日聲明維持聖殿山現狀。本次查閱的公開資料中，未找到政府核定的第三聖殿地塊或施工圖。</p>
      <a href="https://templeinstitute.org/frequently-asked-questions/">研究所自述 ↗</a>　<a href="https://www.gov.il/en/pages/spoke-updating240724">總理辦公室聲明 ↗</a></article>
    </div>
  </section>`;
}
function bindCourt(){
  const buttons=folio.querySelectorAll('[data-gap]');
  function draw(button){
    const d=Number(button.dataset.gap),x=128+10*d;
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    folio.querySelector('#gap-altar').setAttribute('transform','translate('+x+' 0)');
    folio.querySelector('#gap-line').setAttribute('d','M128 99v12m0-6H'+x+'m0-6v12');
    const value=folio.querySelector('#gap-value');
    value.setAttribute('x',(128+x)/2);value.textContent=d+' 肘';
    folio.querySelector('#gap-result').textContent='量至壇身近緣　｜　從殿門 '+(d+10)+' 肘　·　從柱軸 '+(d+1)+' 肘　·　從廊外緣 '+d+' 肘';
  }
  buttons.forEach(b=>b.onclick=()=>draw(b));
  draw(buttons[0]);
}
function atlasStudy(i){
  const studies=i===1?['plan','section','courts','bronze','materials']:['study','terrain'];
  const titles=platesFor(i);
  return '<section class="plate"><h2>'+(i===1?'尺寸、材料與經文依據':'空間導讀')+'</h2>'+
    (i===1?'<p>圖尺沿用古時的肘。內院與大院的名稱見 <a href="index.html#read/11/6/36">王上 6:36</a> 和 <a href="index.html#read/14/4/9">代下 4:9</a>。<a href="index.html#read/11/8/64">王上 8:64</a> 提及殿前院子當中，未記殿門到銅壇的距離。院落圖只畫相對位置。</p>':'')+
    '<div class="folio-plates">'+studies.map(v=>'<figure><a href="'+sourceFor(v)+'"><img loading="lazy" src="'+sourceFor(v)+'" alt="'+current.name+' · '+titles[v]+'"></a><figcaption><b>'+titles[v]+'</b>　'+(drawingNotes[v]||templeNotes[v]||'空間關係示意，點圖放大。')+'</figcaption></figure>').join('')+'</div></section>';
}
function render(){
  const i=Math.max(0,plates.findIndex(p=>p.id===location.hash.slice(1).replace(/^solomon-court$/,'solomon')));
  current=plates[i];base='assets/architecture/'+i;
  document.title=current.name+' · Biblia 建築圖集';
  nav.innerHTML=plates.map((p,j)=>`<a href="#${p.id}" ${i===j?'aria-current="page"':''}>0${j+1}　${p.short}</a>`).join('');
  views.front=i===2||i===3?'東側斜視':'正視圖';
  const faces=i===2||i===3?['東側俯看','南']:i===4?['西','南']:i===5?['北','西']:i===6?['西','南']:['東','南'];
  const names=['上方',...faces];
  folio.innerHTML=`
    <div class="row"><div><div class="id">圖版 0${i+1}　／　${current.era}</div><h1>${current.name}</h1>
    <p>${current.intro}</p></div><a download="${current.id}.blend" href="${base}.blend?v=70">下載 Blender 模型 ↓</a></div>
    <div class="layout"><div><div class="stage"></div>
    ${i===1?'<div class="axis-note">廊外緣 → 銅壇西緣　<b>22 肘</b>（後期類比）　｜　銅海在殿前東南側 · <a href="index.html#read/11/7/39">王上 7:39</a></div>':''}
    <div class="tools">${Object.entries({...platesFor(i),...views}).map(([v,t])=>`<button data-view="${v}">${t}</button>`).join('')}<a id="full">原圖 ↗</a></div>
    <div class="controls"></div><div class="caption" role="status"></div></div>
    <aside><article><h2>循經文讀圖</h2><p>${current.read}</p>${links(current.ref,true)}</article>
    <article><h3>模型如何呈現</h3>${current.model}</article>
    <article><h3>復原的限制</h3>${current.limit}${i===1?'<p><a href="#solomon-court">比較廊壇距離與第三聖殿選址說法 ↓</a></p>':''}</article></aside></div>
    ${i===1?courtStudy():''}
    ${i===0?tentStudy():atlasStudy(i)}
    <section class="plate"><h2>三視圖</h2><div class="grid">${['top','front','side'].map((v,j)=>`<figure><a href="${base}-${v}.jpg?v=70"><img src="${base}-${v}.jpg?v=70" alt="${current.name} · ${views[v]}"></a><figcaption>${views[v]}　／　${names[j]}</figcaption></figure>`).join('')}</div></section>
    ${i>=2?`<section class="plate"><h2>現代地形與古代建築</h2><p>${i<4?'俯視圖與等高線圖採同一範圍。模型地勢垂直放大約 1.5 倍，建築另作放大。谷地填土、開挖及平臺改造會改變今日地表，不能由等高線判定古牆基址。':'等高線呈現遺址周邊的現代地勢。建築模型採局部示意比例，未按現代高程放樣。'}</p><p><a href="https://www.google.com/maps/@${current.map[2]},${current.map[3]},850m/data=!3m1!1e3" target="_blank" rel="noopener">放大衛星影像 ↗</a>　<a href="https://registry.opendata.aws/terrain-tiles/">AWS Terrain Tiles</a> · <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Mapzen 高程資料與授權</a></p></section>`:''}
    <div class="context">${credit(current.photo)}${satellite(current.map)}</div>
    <div class="sources">研究與資料　${links(current.source)}</div>
    <div class="row"><a href="#${plates[(i+6)%7].id}">← ${plates[(i+6)%7].name}</a><a href="#${plates[(i+1)%7].id}">${plates[(i+1)%7].name} →</a></div>`;
  const map=folio.querySelector('.map'),img=map.querySelector('img');
  const photo=map.parentElement;
  window.BibliaMapView(photo,[map]);
  folio.querySelectorAll('.folio-plates img[src*="-terrain"]').forEach(image=>{
    window.BibliaMapView(image.parentElement,[image]);
  });
  const fit=()=>{
    const ratio=img.naturalWidth/img.naturalHeight;
    map.style.aspectRatio=String(ratio);
    map.style.width=Math.min(photo.clientWidth,photo.clientHeight*ratio,430*ratio)+'px';
  };
  img.onload=fit;if(img.naturalWidth)fit();
  window.onresize=fit;
  if(i===1)bindCourt();
  show(i===0?'panorama':i===1?'cutaway':'view');
  if(location.hash==='#solomon-court')folio.querySelector('#court-study').scrollIntoView();
  else window.scrollTo(0,0);
}
function tentStudy(){
  return `<section class="plate"><h2>從外院到幔子內</h2>
  <div class="tent-pair">
  <figure><a href="assets/architecture/tent-court.svg"><img src="assets/architecture/tent-court.svg" alt="會幕外院比例平面圖"></a>
  <figcaption>院子的東邊有三段，兩側各十五肘，中間二十肘是繡花門簾。院子四周的細麻帷子高五肘。<a href="index.html#read/2/27/13">出 27:13–18 ↗</a></figcaption></figure>
  <figure><a href="assets/architecture/tent-interior.svg"><img src="assets/architecture/tent-interior.svg" alt="帳幕內部與器具方位"></a>
  <figcaption>「把桌子安在幔子外帳幕的北面；把燈臺安在帳幕的南面，彼此相對。」<a href="index.html#read/2/26/35">出 26:35 ↗</a>　金香壇另設在幔子前。<a href="index.html#read/2/30/6">出 30:6 ↗</a></figcaption></figure>
  </div>
  <section class="plate"><h2>用同一把尺比較器具大小</h2>
  <p>各圖都用肘作圖尺，放大時比例尺與圖形同步縮放。不同時期的肘長換算有差異，這裡保留原單位。下表依《出埃及記》列出明載的數值。</p>
  <a href="assets/architecture/tent-scale.svg"><img class="scale-chart" src="assets/architecture/tent-scale.svg" alt="同一比例下的豎板、門簾與器具高度"></a>
  <table class="measure"><caption>尺寸單位　肘　／　— 表示未列出該項尺寸</caption>
  <thead><tr><th>構件</th><th>長</th><th>寬</th><th>高</th><th>出埃及記</th></tr></thead>
  <tbody>${[
    ['外院',100,50,5,'27:18'],['東門簾','—',20,5,'38:18'],['燔祭壇',5,5,3,'27:1'],['金香壇',1,1,2,'30:2'],
    ['陳設餅桌',2,1,1.5,'25:23'],['約櫃',2.5,1.5,1.5,'25:10'],['施恩座',2.5,1.5,'—','25:17']
  ].map(([t,l,w,h,r])=>`<tr><th scope="row">${t}</th><td>${l}</td><td>${w}</td><td>${h}</td><td><a href="index.html#read/2/${r.replace(':','/')}">${r}</a></td></tr>`).join('')}</tbody></table>
  <div class="sources"><h3>經文明載與圖面推算</h3>
  <p>南、北兩側各有二十塊板，每塊長十肘、寬一肘半。並排推算帳身長約 20 × 1.5 ＝ 30 肘。西端有六塊板和兩塊角板，角板如何銜接會影響總寬。本圖採寬約十肘、聖所約二十肘、至聖所約十肘的復原方案。<a href="index.html#read/2/26/15">出 26:15–25、33 ↗</a></p>
  <p>院柱按南北各二十、西十、東三加四加三，共六十根繪製。圖中等距排柱、轉角歸屬及器具間距為示意。<a href="index.html#read/2/27/9">出 27:9–16 ↗</a>　洗濯盆和金燈臺未記完整尺寸，符號不能用來量距。<a href="index.html#read/2/30/17">出 30:17–21 ↗</a>　<a href="index.html#read/2/25/31">出 25:31–40 ↗</a></p></div></section>
  <div class="sources"><h3>外院、營中與營外</h3>白色帷子圍住的是會幕外院。帷子以外還有以色列人的營地，出了營地才是「營外」。利未記所說把贖罪祭公牛的其餘部分搬到營外潔淨之地焚燒，與在院內壇上燒脂油是兩個地點。　<a href="index.html#read/4/2/2">民 2:2 ↗</a>　<a href="index.html#read/3/4/8">利 4:8–12 ↗</a></div></section>`;
}
async function show(v){
  const token=++serial;
  viewer?.destroy();viewer=null;
  const stage=folio.querySelector('.stage'),controls=folio.querySelector('.controls'),caption=folio.querySelector('.caption'),full=folio.querySelector('#full');
  folio.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===v)));
  stage.classList.toggle('temple-frame',current.id==='solomon'&&['cutaway','view','exterior'].includes(v));
  controls.replaceChildren();
  folio.querySelector('.part-note')?.remove();
  full.hidden=v==='live';
  stage.onclick=v==='live'?null:()=>full.click();
  const special=platesFor(plates.indexOf(current));
  if(v in special){
    full.href=sourceFor(v);
    stage.innerHTML=`<img src="${full.href}" alt="${current.name} · ${special[v]}">`;
    caption.textContent=drawingNotes[v]||templeNotes[v]||'按經文與研究資料呈現空間關係。點原圖放大。';
    if(v==='cutaway'){
      annotateTemple(stage);
      caption.textContent='Blender 正交剖視圖 · 點選標記讀經文，單位為肘。斜視會使長度縮短，量距請用「尺寸平面」和「縱剖」。點「立體圖」隱藏標記。';
    }
    return;
  }
  if(v!=='live'){
    full.href=base+'-'+v+'.jpg'+'?v=70';
    stage.innerHTML=`<img src="${full.href}" alt="${current.name} · ${views[v]}">`;
    caption.textContent='Blender · '+views[v]+'　／　'+(current.id==='solomon'&&v==='front'?'完整東立面':Number(base.split('/').pop())<2?'局部剖開的經文比例模型':'空間關係示意，非實測圖');
    if(v==='top')markPlan(stage,caption);
    if(current.id==='solomon'&&v==='top')stage.insertAdjacentHTML('beforeend','<span class="altar-span">22 肘</span>');
    return;
  }
  caption.textContent='載入模型中…';
  try{
    const response=await fetch(base+'.json'+'?v=70');
    if(!response.ok)throw Error('Model unavailable');
    const data=await response.json();
    if(token!==serial)return;
    stage.innerHTML='<canvas tabindex="0" aria-label="三維模型，可用方向鍵旋轉，加減鍵縮放"></canvas>';
    let shell;
    if(current.id==='solomon'){
      const extra=await fetch(base+'-shell.json?v=70');
      if(token!==serial)return;
      if(extra.ok)shell=await extra.json();
    }
    if(token!==serial)return;
    viewer=drawBuilding(stage.firstChild,data,shell);
    controls.innerHTML=Object.entries(labels).map(([key,l])=>`<button data-control="${key}">${l}</button>`).join('');
    if(shell){
      const button=document.createElement('button');
      button.textContent='合上屋面與南牆';
      button.onclick=()=>{button.textContent=viewer.toggle()?'剖開聖殿':'合上屋面與南牆';};
      controls.prepend(button);
    }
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
