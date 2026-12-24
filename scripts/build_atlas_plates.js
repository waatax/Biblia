'use strict';
// Print-ready study plates. Local coordinates in the sanctuary plan are cubits x 10.
const fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'../app/assets/architecture');
const ink='#193e3e', brass='#97521f', ivory='#fff9eb', plum='#532f45';
const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
function word(x,y,label,size=21,color=ink,anchor='middle',bold=500){
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" style="font-size:${size}px;font-weight:${bold}" fill="${color}">${label}</text>`;
}
function rect(x,y,w,h,c,b='none',sw=1){
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" stroke="${b}" stroke-width="${sw}"/>`;
}
function ring(x,y,r,c,b=brass){
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${b}" stroke-width="2"/>`;
}
function stroke(d,c=brass,w=1.6,dash='none'){
  return `<path d="${d}" stroke="${c}" stroke-width="${w}" stroke-dasharray="${dash}" fill="none"/>`;
}
function measure(x,y,w,label,v=false){
  return `<g transform="translate(${x} ${y}) rotate(${v?-90:0})">`+stroke('M0 0H'+w+'M0 -8v16M'+w+' -8v16')+word(w/2,-9,label,19,brass)+'</g>';
}
function scale(x,y,unit){
  return rect(x,y,unit*5,8,ink)+rect(x+unit*5,y,unit*5,8,'#b67c37')+word(x,y+30,'0',16)+word(x+unit*5,y+30,'5',16)+word(x+unit*10,y+30,'10 肘',16);
}
function plate(file,title,subtitle,content,foot){
  const src=`<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="960" viewBox="0 0 1440 960" role="img"><title>${title}</title>
  <defs><style>text{font-family:"Microsoft JhengHei","PingFang TC",sans-serif}</style>
  <linearGradient id="metal"><stop stop-color="#844321"/><stop offset=".32" stop-color="#edba72"/><stop offset=".6" stop-color="#a65928"/><stop offset="1" stop-color="#673321"/></linearGradient>
  <linearGradient id="leaf"><stop stop-color="#bc7924"/><stop offset=".48" stop-color="#ffe7a1"/><stop offset="1" stop-color="#c38425"/></linearGradient>
  <pattern id="stone" width="46" height="25" patternUnits="userSpaceOnUse"><rect width="46" height="25" fill="#e2caa5"/><path d="M0 0h46M0 12.5h46M0 0v13M23 13v12" stroke="#ac8d65" fill="none"/></pattern>
  <pattern id="hatch" width="9" height="9" patternUnits="userSpaceOnUse"><rect width="9" height="9" fill="#f3e4cf"/><path d="M0 9L9 0" stroke="#d3b48c"/></pattern></defs>
  ${rect(0,0,1440,960,'#fcf8ef')}${rect(26,26,1388,908,'none','#c8ad81')}
  ${word(70,87,title,37,ink,'start',700)}${word(1365,85,subtitle,21,brass,'end')}
  ${stroke('M70 116H1370M70 863H1370','#c8ad81')}
  ${content}
  ${word(720,907,foot,19)}
  </svg>`;
  fs.writeFileSync(path.join(root,file+'.svg'),src);
}
const metal='url(#metal)',leaf='url(#leaf)',stone='url(#stone)',hatch='url(#hatch)';
const north=(x,y)=>word(x,y,'北',19)+stroke('M'+x+' '+(y+72)+'v-54l-10 20m10-20 10 20',ink,3);
const X=x=>620+x*10,Y=y=>485-y*10;
function block(x,y,w,d,c){return rect(X(x),Y(y),w*10,d*10,c,brass,2);}
const plan=block(-48,18,68,36,hatch)+block(-40,10,60,20,'#ffe5a3')+block(-40,10,20,20,'#b88558')+block(20,10,10,20,stone)
 +seq(10,i=>stroke('M'+(220+i*60)+' 305v80m0 200v80','#bd9968'))
 +measure(220,145,600,'殿身長 60')+measure(220,194,200,'內殿 20')+measure(420,194,400,'外殿 40')+measure(820,194,100,'廊深 10')
 +measure(103,585,200,'殿寬 20',true)+word(858,525,'寬 20',16)
 +word(320,447,'至聖所',25,ivory)+word(320,532,'約櫃',18,ivory)+block(-31.25,.75,2.5,1.5,leaf)
 +word(620,493,'聖所',27)+word(858,483,'前廊',20)
 +seq(2,j=>{const s=j?1:-1;return ring(X(29),Y(s*6),60/Math.PI,metal)
 +seq(5,i=>ring(X(-15+i*7),Y(s*7),6,leaf)+block(-12.9+i*7,s*4+.45,1.8,.9,brass)
 +block(-34+13*i,25*s+2,4,4,metal)+ring(X(-32+13*i),Y(s*25),18,'#88aca8'))})
 +block(-15,1,2,2,metal)+word(445,491,'金壇',15)
 +block(52,10,20,20,metal)+rect(X(53),Y(9),180,180,plum)+word(1240,480,'銅壇',25,ivory)+word(1240,516,'20 × 20',23,ivory)
 +measure(1140,352,200,'20 肘')+measure(1378,585,200,'20 肘',true)
 +measure(920,485,220,'廊至壇 22 肘')+word(1030,526,'後期文獻類比',17)+stroke('M1010 542V665',ink,1,'4 5')
 +ring(1010,715,50,metal)+ring(1010,715,43,'#8fbbb7')+word(1090,721,'銅海  徑 10 · 東南側',22,ink,'start')
 +word(1360,317,'東',22)+north(1344,162)
 +word(1120,246,'盆座各五，南北分列',21)+word(530,795,'燈臺與桌各十件，圖中圓點為燈臺，短線為桌。',19)
 +word(1120,800,'海心在廊前 9 肘、中軸南 23 肘（推定）',19)+scale(100,794,10)
 +word(480,352,'旁屋帶  ·  示意',19)+word(481,635,'旁屋帶  ·  示意',19);
plate('solomon-plan','所羅門聖殿　／　平面與器具','王上 6:2–20、7:39、49　·　代下 4:1–10',plan,'每 10 圖面單位折合 1 肘，請以肘尺讀圖。廊壇淨距 22 肘借用《米示拿》Middot 5:1，非第一聖殿實測。銅海方位依王上 7:39，精確位置為推定。');

const section=rect(144,305,960,480,'#f7d88b',brass,3)+rect(144,465,320,320,'#e7ae4e',brass,3)
 +rect(144,305,320,160,hatch,brass)+word(304,380,'上部空間',24)+word(304,416,'處理方式未載',18)
 +rect(1104,305,160,480,stone,brass,2)+rect(1120,402,128,383,ivory)
 +measure(144,194,960,'殿身 60 肘')+measure(144,258,320,'內殿 20')+measure(464,258,640,'外殿 40')+measure(1104,258,160,'廊深 10')
 +measure(99,785,320,'內殿高 20',true)+measure(1346,785,480,'殿身高 30 肘',true)
 +word(304,524,'至聖所',28)+word(304,560,'20 × 20 × 20',22)
 +word(785,464,'聖所',28)+word(785,500,'40 × 20 × 30',22)
 +seq(8,i=>rect(490+i*78,333,40,60,plum)+stroke('M'+(510+i*78)+' 333v60m-20-30h40','#c88236',3))
 +seq(2,i=>{const x=224+160*i;return rect(x-11,644,22,141,metal)+ring(x,637,12,leaf)+stroke('M'+(x-80)+' 632q40 47 80 47t80-47',brass,7)})
 +measure(144,609,320,'兩組翼展合 20')+word(305,756,'各高 10',18)
 +seq(3,i=>rect(695-16*i,705-80*i,80+i*16,80,stone,brass)+word(735-8*i,752-i*80,(5+i)+' 肘',19))
 +word(919,590,'旁屋橫剖示意',20)+word(918,628,'三層各高 5 肘',19)+word(920,663,'下、中、上寬 5、6、7',18)
 +rect(1150,497,61.12,288,metal)+rect(1148,417,64,80,leaf,brass)+word(1180,462,'5',21)+word(1180,648,'18',22,ivory)
 +word(1180,350,'前廊示意',20)+word(1180,375,'高度另見異文',16)
 +scale(145,809,16)+word(853,833,'內殿與外殿在同一地坪上展示。旁屋橫剖移入圖中，以便比較高度。',18);
plate('solomon-section','殿身縱剖　／　從內殿到前廊','王上 6:2–10、16–28　·　代下 3:3–14',section,'縱剖每肘 16 圖面單位。前廊暫與殿身齊頂，作展示假設。代下 3:4 記高 120 肘，另見尺寸異文圖。');


const note=(x,y,t)=>word(x,y,t,20,ink,'start');
let vessels=measure(122,223,300,'銅海直徑 10 肘')
 +stroke('M122 246Q122 396 236 396H308Q422 396 422 246Z',brass,6)
 +rect(122,241,300,12,metal)+measure(90,396,150,'高 5',true)
 +seq(2,i=>seq(21,j=>ring(133+j*14,265+i*11,3,leaf)))
 +seq(3,i=>{const x=205+i*68;return rect(x-19,397,38,44,metal)+ring(x,419,14,leaf)+stroke('M'+(x-20)+' 407l-7 -13m47 13 7-13m-40 44v22m27 0v-22',brass,6)})
 +word(272,508,'厚一掌 · 圍 30 肘',23)+word(272,546,'十二牛，四方各三，尾向內',20)
 +word(272,578,'殿前東南側 · 兩行野瓜，每肘十個',20)+word(272,620,'王上 7:23–26、代下 4:2–5',17,brass)
 +measure(570,263,120,'盆徑 4')+stroke('M570 283Q578 329 630 329T690 283Z',brass,5)
 +rect(608,330,45,30,metal)+rect(570,360,120,90,metal)+rect(577,372,106,56,leaf)
 +seq(2,i=>ring(593+i*74,454,22.5,ivory)+ring(593+i*74,454,6,brass))
 +measure(729,450,90,'高 3',true)+word(630,522,'盆座 4 × 4 × 3 肘',22)
 +word(630,558,'每座四輪，輪高 1½ 肘',19)+word(630,590,'小座高 1，口徑 1½，圓架高 ½',18)
 +word(630,625,'王上 7:27–38 · 每盆 40 罷特',17,brass)
 +rect(916,252,400,200,metal,brass)+seq(8,j=>rect(921+j*49,270,45,158,'#ae642e','#f4b455'))
 +measure(916,228,400,'銅壇 20 × 20 肘')+measure(885,452,200,'高 10',true)
 +word(1116,519,'殿前院中 · 代下 4:1',22)+word(1116,558,'距廊 22 肘為推估，階梯位置未載。',19)
 +scale(114,700,30)+scale(990,700,20)+word(266,780,'銅海與盆座共用左尺',19)+word(1090,780,'銅壇用右尺',19)
 +word(720,826,'銅海容量　王上 7:26 記二千罷特，代下 4:5 記三千罷特。',20);
plate('solomon-bronze','院內銅器　／　水與火','銅海、盆座每肘 30 圖面單位　·　銅壇每肘 20',vessels,'牛形、盆深、紋飾及支座銜接方式採示意。圓形依直徑繪製，經文所列圍長與按圓周率計算的數值有差異。');

const court=rect(80,195,674,490,hatch,brass)+rect(146,267,451,343,ivory,ink,3)
 +word(412,238,'大院  ·  外側範圍示意',22)+word(370,313,'內院  ／  祭司院',22)
 +rect(196,382,207,103,leaf,brass)+word(299,444,'殿身',25)+rect(487,401,68,68,metal)+word(521,443,'壇',22,ivory)
 +stroke('M404 435H487',ink,2,'5 5')+word(444,418,'22 肘',17)
 +ring(435,546,28,metal)+word(535,554,'銅海 · 東南',19)
 +rect(727,392,36,82,metal)+word(665,437,'銅包門',20)
 +seq(3,j=>rect(103,721+j*26,186,25,stone,brass))+rect(103,700,186,21,'#81442b')
 +note(318,738,'三層鑿石加一層香柏木（王上 6:36）')
 +note(318,778,'廊至壇 22 肘採後期類比，院界未定。')
 +rect(858,197,100,600,stone,brass)+rect(966,647,100,150,leaf,brass)
 +measure(834,797,600,'廊高 120 肘 · 代下 3:4',true)+word(1014,625,'30',20)
 +word(911,831,'廊',20)+word(1016,831,'殿身',20)
 +rect(1150,477,68,270,metal)+rect(1142,402,84,75,leaf,brass)
 +measure(1255,747,270,'柱身 18',true)+measure(1255,477,75,'頂 5',true)
 +word(1223,198,'銅柱兩根',24)+word(1223,236,'各圍 12，柱頂徑 4',19)
 +word(1223,270,'王上 7:15–22',18,brass)+word(1223,310,'代下 3:15 另記 35 肘',18)
 +word(1223,348,'柱頂同記 5 肘',18)+word(1223,785,'百合花、網子與石榴',18)
 +word(1223,820,'每頂七組鍊飾',18);
plate('solomon-courts','兩院與門廊　／　哪些距離可以確定？','院落示意不設量尺　·　高度比較分組繪製',court,'左圖依王上 6:36、8:64 及代下 4:9–10 表達相對關係。中圖廊與殿同尺，右圖柱高另用每肘 15 圖面單位。');

const trim=(x,y,w,title,lines)=>rect(x,y,w,75+lines.length*41,'#f4ead9','#d7bc8c')+
 word(x+24,y+41,title,23,brass,'start',700)+lines.map((l,j)=>word(x+24,y+83+41*j,l,20,ink,'start')).join('');
const details=trim(78,165,607,'門洞與雕飾  ·  王上 6:31–35',[
 '內殿門口佔牆的五分之一，外殿為四分之一。','若按二十肘牆面換算，門寬分別為四、五肘。','內殿用橄欖木，外殿用橄欖木框和松木摺門。','門扇刻基路伯、棕樹與花，再貼金。'])
 +trim(78,451,607,'基路伯  ·  王上 6:23–28、代下 3:10–14',[
 '每尊高十肘，單翼五肘，左右合十肘。','外翼觸牆，內翼在中央相接，共跨二十肘。','橄欖木包金，面向外殿。幔子以細麻配藍、','紫及朱紅色線，繡有基路伯。'])
 +trim(734,165,621,'柱頭與銅器  ·  王上 7:17–22、42',[
 '每柱頂兩行石榴，兩頂共四百。柱身圍十二肘。','模型用十二除以圓周率推算直徑，約 3.82 肘。','銅海口沿形如百合花。銅盆座上有獅子、','基路伯、棕樹與瓔珞。'])
 +trim(734,451,621,'室內裝修  ·  王上 6:15–22、代下 3:8–9',[
 '香柏木板覆牆，松木板鋪地，內殿貼精金。','代下記至聖所用金六百他連得，金釘重五十舍客勒。','木、石、金、銅的顏色依材質配色，','經文沒有指定色票、雕花比例或表面光澤。'])
 +[ ['石材','#d3b58b'],['香柏木','#965331'],['橄欖木','#876939'],['精金','#eaba46'],['光亮的銅','#b56b35'],['藍線','#294886'],['紫線','#60315d'],['朱紅線','#b8322d'] ].map(([l,c],i)=>rect(98+i*158,738,134,38,c)+word(165+i*158,816,l,18)).join('');
plate('solomon-materials','木、石、金與銅　／　材料圖錄','尺寸與經文分列，材質為復原色',details,'代下 4:7–8 列十個燈臺、十張桌子，左右各五。模型只概括浮雕和器物輪廓，沒有逐一復刻每粒石榴。');


function ward(x,y,n,k){
  return seq(n,i=>seq(k,j=>rect(x+i*32+4*(j%2),y+31*j,24,22,'#f8ebcd','#bc9261')));
}
plate('port-study','該撒利亞　／　穿過防波堤','徒 21:7–9、23:31–35、27:1–2',
 rect(70,149,758,668,'#8ebcbe')+rect(565,149,263,668,'#efe0c1')+north(765,180)
 +seq(12,i=>stroke('M102 '+(230+i*44)+'q30 -9 60 0','#cce4dd',3))
 +stroke('M565 678L300 683L185 596L183 391L242 338M565 255L302 296M570 542H473V437','#d7bc90',36)
 +stroke('M565 678L300 683L185 596L183 391L242 338M565 255L302 296M570 542H473V437',ink,2)
 +ward(606,551,5,6)+ward(610,282,4,3)
 +rect(597,410,154,94,stone,ink)+word(672,464,'岸上高臺')
 +stroke('M128 204Q370 316 305 420T457 493',ivory,6,'12 10')
 +word(231,243,'入港方向')+word(326,512,'外港')+word(518,379,'泊位')+word(340,752,'南防波堤')+word(686,776,'沿岸街區')
 +trim(856,166,510,'從海上看港口',[
 '南側長堤向外環抱港池，北側堤頭',
 '留下入口。虛線只示意進港方向，',
 '不代表使徒的精確航跡。'])
 +trim(856,439,510,'從陸地看行政中心',[
 '徒 23 記述保羅在希律的衙門被看守。',
 '模型中的倉房和岸上高臺用來說明',
 '岸線功能，沒有標定被囚的房間。']),
 '依塞巴斯托斯港水下考古圖概括古岸線。今日海岸、十字軍城牆與羅馬港工分屬不同階段。');
plate('corinth-study','哥林多　／　廣場與高臺','徒 18:12–17　·　北方朝下',
 rect(80,160,734,644,stone)+rect(104,182,686,211,'#ceb58d')+
 seq(16,i=>ring(125+i*43,218,10,ivory))
 +word(446,278,'上層露臺與柱廊')
 +seq(2,s=>seq(4,i=>rect(110+471*s+i*53,303,48,81,ivory,brass))
 +seq(9,i=>rect(330+s*172,366+i*10,59,10,'#ead2a2',brass)))
 +rect(395,333,102,145,'#fff9ea',ink,3)+word(445,421,'高臺',23)+word(445,562,'下層廣場',28)+word(445,784,'↓ 北側街道',19,brass)
 +stroke('M447 700V496l-11 21m11-21 11 21',brass,4)+word(446,742,'從廣場望向審判臺',21)
 +trim(842,160,530,'抬高的發言位置',[
 '臺基向下層廣場突出，背後連著',
 '較高的露臺。階梯讓人繞過臺前，',
 '往來兩個平面。'])
 +trim(842,435,530,'辨認不同時期',[
 '迦流是在亞該亞任職的方伯。經文',
 '描述了審理和驅離的經過，沒有列出',
 '臺高或店鋪數。大理石飾面、側座與',
 '店鋪只能作廣場演變的比較。']),
 '按哥林多電腦復原計畫的廣場研究繪製關係圖，未按考古測繪比例。');
const arc=(r)=>'M'+(442-r)+' 528A'+r+' '+r+' 0 0 1 '+(442+r)+' 528';
plate('ephesus-study','以弗所　／　劇場的通道與座席','徒 19:23–41　·　西方朝下',
 rect(70,152,746,656,'#ede2cc')+seq(24,i=>stroke(arc(110+i*9+(i>=8?16:0)+(i>=16?16:0)),i%2?'#ae8b60':'#cfb38b',9))
 +seq(9,i=>{const a=(i+.5)*Math.PI/9;return stroke('M'+(442-110*Math.cos(a))+' '+(528-110*Math.sin(a))+'L'+(442-356*Math.cos(a))+' '+(528-356*Math.sin(a)),ivory,8)})
 +stroke(arc(186),ink,7)+stroke(arc(274),ink,7)+word(442,496,'表演區')+rect(206,549,472,80,metal)+word(442,599,'舞臺',24,ivory)
 +seq(12,i=>ring(226+i*39,652,9,ivory))+word(443,737,'臨街入口與柱廊',22)
 +trim(840,158,530,'看臺沿坡抬升',[
 '白色通道呈放射狀，綠色弧線是',
 '橫向走道。兩者相交，使人可以在',
 '不同高度轉向自己的座席區。'])
 +trim(840,440,530,'進劇場的是誰？',[
 '該猶與亞里達古被帶入劇場，保羅',
 '則受勸阻。這段經文並未說他站在',
 '臺上演說。現存劇場經歷多期改建，',
 '不能直接按今天的座位推算當時人數。']),
 '座席分區和排數僅示結構。圖面參考奧地利科學院的劇場建築史調查。');

// DEM samples are pixel centres, north first. Reproduce each crop from AWS
// elevation-tiles-prod/terrarium/13/{x}/{y}.png at (u,v) +/- grid radius.
// Height in metres = 256*R + G + B/256 - 32768, rounded to 0.1 m.
for(const [id,name,step,dx,dy,notes] of [
 ['wall','尼希米城牆',10,-1,19,['沿東丘向南走，山脊逐漸降低。','池與門樓表示敘事中的空間關係，','位置尚無定論。']],
 ['jerusalem','耶穌時代的耶路撒冷',10,6,-15,['從西丘跨越中央谷，到達殿區。','向東越過汲淪谷，地勢再度爬升，','通往橄欖山。']],
 ['port','該撒利亞',5,1,-8,['西面臨地中海，向東進入低平海岸。','近零高程也可包含陸地。現代地表','無法顯示古防波堤或港池水深。']],
 ['corinth','哥林多',10,-6,4,['廣場位在山麓，南往衛城方向。','柱廊、商鋪及臺階的局部落差，','小於區域高程網格可分辨的尺度。']],
 ['ephesus','以弗所',20,11,-7,['由西側平地向東進入山坡。','劇場座席順坡上升，舞臺在西側。','今日平原已受長期沖積影響。']]
]){
 const city=['wall','jerusalem'].includes(id);
 const [tx,ty,u,v,g]=require('./'+(city?'jerusalem':id)+'-dem.json');
 const n=g.length-1,r=n/2,k=650/n,X=i=>95+k*i,Y=j=>151+k*j;
 const meters=40075017/2097152/Math.cosh(Math.PI*(1-2*(ty+(v+.5)/256)/8192));
 const min=Math.min(...g.flat()),max=Math.max(...g.flat()),bands={},lines={};
 const fmt=x=>+x.toFixed(1);
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
   const a=[i,j,g[j][i]],b=[i+1,j,g[j][i+1]],c=[i+1,j+1,g[j+1][i+1]],d=[i,j+1,g[j+1][i]];
   const mean=(a[2]+b[2]+c[2]+d[2])/4;
   const level=Math.floor((mean-min)*12/(max-min));
   bands[level]=(bands[level]||'')+'M'+fmt(X(i))+' '+fmt(Y(j))+'h'+fmt(k+.25)+'v'+fmt(k+.25)+'h-'+fmt(k+.25)+'Z';
   for(const tri of [[a,b,d],[d,b,c]]){
     const heights=tri.map(p=>p[2]);
     for(let h=(Math.floor(Math.min(...heights)/step)+1)*step;h<=Math.max(...heights);h+=step){
       if(h<=0)continue;
       const pts=[];
       tri.forEach(([x,y,z],t)=>{
         const [l,m,w]=tri[(t+1)%3];
         if((z<h)!==(w<h)){
           const f=(h-z)/(w-z);
           pts.push(fmt(X(x+f*(l-x)))+' '+fmt(Y(y+f*(m-y))));
         }
       });
       if(pts.length===2)lines[h]=(lines[h]||'')+'M'+pts.join('L');
     }
   }
 }
 let map=Object.entries(bands).map(([l,path])=>'<path fill="hsl('+(161-11*l)+',32%,'+(76+1*l)+'%)" d="'+path+'"/>').join('');
 map+=Object.entries(lines).map(([h,path])=>stroke(path,h%(5*step)?'#78826a':'#495e4f',h%(5*step)?.75:1.7)).join('');
 const tag=(x,y,t)=>rect(x-t.length*11-6,y-21,t.length*22+12,30,ivory)+word(x,y,t,20);
 map+=rect(95,151,650,650,'none',ink)+north(125,181);
 const dist=city?250:id==='port'?100:200;
 map+=stroke('M105 822h'+fmt(dist*k/meters),ink,5)+word(120+dist*k/meters,830,dist+' m',18,ink,'start');
 if(city){
   const path=[[0,17],[2,25],[12,25],[14,1],[9,-9],[4,-24],[0,-34],[-5,-34],...(id==='wall'?[[-4,-22],[0,1]]:[[-17,-31],[-30,-18],[-39,3],[-39,19],[-20,19]])];
   const trace='M'+path.map(([x,y])=>[fmt(X(r+x)),fmt(Y(r-y))].join(' ')).join('L')+'Z';
   const overlay=stroke(trace,plum,4,'9 6')+rect(X(r+(id==='wall'?.5:-3)),Y(r-(id==='wall'?22:29.5)),k*(id==='wall'?11:18),k*(id==='wall'?14:29),'#f5dfad',brass,3)
    +tag(457,384,'殿區')+tag(260,452,id==='wall'?'西丘':'上城')+tag(353,550,'中央谷')+tag(529,568,'汲淪谷')+tag(635,374,'橄欖山坡')+tag(334,759,'欣嫩谷')+tag(419,612,'東丘');
   plate(id+'-study',name+'　／　山脊與城界',id==='wall'?'尼 2–3 章':'可 13:1–4',map+overlay+
    trim(786,166,575,'讀圖方向',notes)+trim(786,447,575,'紫色虛線　／　推測城界',id==='wall'?['採緊湊城區假說。由南端往北，','沿狹長山脊上行至殿區。','圖中未逐一定位經文所列城門。']:['西丘街區與東丘共用一道外圍城防。','北段僅作示意，未畫後期第三牆。','土黃色為擴建後的聖殿平臺。']),
    '北上東右　·　現代地表每 10 公尺一線。城界和殿區沿用模型座標，不能當作考古測量線。');
 }
 const row=r+dy,profile=g[row],low=Math.floor(min/step)*step,high=Math.ceil(max/step)*step;
 const py=h=>460-228*(h-low)/(high-low);
 map+=stroke('M95 '+Y(row)+'H745',plum,2.5,'8 5')+ring(X(r+dx),Y(row),7,ivory,plum);
 // Label index contours on the unobstructed terrain sheet.
 const used=[];
 for(const [h,path] of Object.entries(lines)){
   if(h%(step*(city?5:2)))continue;
   for(const [,sx,sy] of path.matchAll(/M([0-9.]+) ([0-9.]+)/g)){
     const x=+sx,y=+sy;
     if(x<163||x>705||y<190||y>762||Math.abs(y-Y(row))<27||used.some(([a,b])=>Math.hypot(a-x,b-y)<92))continue;
     used.push([x,y]);
     map+=rect(x-19,y-11,38,22,ivory)+word(x,y+6,h,16,ink,'middle',700);
     break;
   }
 }
 const graph=word(815,181,'西 → 東　／　地表剖面（公尺）',25,ink,'start',700)+
 seq(3,i=>{const h=low+(high-low)*i/2;return stroke('M865 '+py(h)+'H1350','#c3b59a')+word(852,py(h)+6,h,17,ink,'end')})+
 stroke('M'+profile.map((h,i)=>fmt(865+485*i/n)+' '+fmt(py(h))).join('L'),plum,3)+ring(865+485*(r+dx)/n,py(profile[r+dx]),6,ivory,plum)+
 word(1100,505,'西　←　約 '+Math.round(n*meters)+' m　→　東',19)+
 trim(788,550,579,'圓點　／　'+({wall:'大衛城',jerusalem:'聖殿山',port:'港岸',corinth:'廣場',ephesus:'劇場'})[id]+'附近',notes);
 plate(id+'-terrain',name+'　／　現代等高線','等高距 '+step+' m　·　綠低褐高　·　虛線為剖面位置',map+graph,
 'Mapzen Terrain Tiles　·　z13 / '+tx+' / '+ty+'　·　網格間距約 '+meters.toFixed(1)+' m，原始解析度可能較粗。剖面縱軸放大，非古代地面。');
}
