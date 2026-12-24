'use strict';
// Each plate has a text witness, a reconstruction decision and independent photo credits.
const plates = [
  {
    id:'tent',short:'會幕',name:'曠野中的會幕',era:'出埃及敘事 · 曠野時期',
    intro:'從彩色東門向西走，依次經過祭壇和洗濯盆。進到帳幕後，幔子把最深處的約櫃與聖所隔開。',
    ref:['出埃及記 26:15–37','2/26/15','出埃及記 27:1–19','2/27/1','出埃及記 30:17–21','2/30/17','出埃及記 40:17–33','2/40/17'],
    read:'院子長一百肘、寬五十肘，東面門簾寬二十肘。祭壇長寬各五肘，高三肘。轉到俯視圖，從東面看壇、盆和帳幕的先後位置。',
    model:'院子按 2 比 1 建模。由每邊二十塊、各寬一肘半的板推算帳身長三十肘。立體圖中，南側板牆和上蓋局部移開，便於辨認香壇、陳設桌和燈臺。',
    limit:'未把肘換算成固定公尺。頂蓋輪廓、洗濯盆大小及院內間距屬圖解選擇。西奈地圖只給區域背景，亭納的現代複製品不能定位原會幕。',
    source:['出埃及記 26–27 章與尺寸對讀','https://www.biblegateway.com/passage/?search=Exodus+26-27&version=NIV'],
    photo:['亭納公園的現代全尺寸會幕複製品','Tabernacle_timna.jpg','Bigonese','PD'],map:['sinai_egypt','西奈半島與埃及東部']
  },
  {
    id:'solomon',short:'所羅門聖殿',name:'所羅門聖殿',era:'王國時期 · 第一聖殿敘事',
    intro:'從殿前兩根銅柱望進去，主殿和內殿排列在同一條軸線上。側面剖開後，可以看見殿內高度的變化。',
    ref:['列王紀上 6:2–10','11/6/2','列王紀上 6:16–28','11/6/16','列王紀上 7:15–49','11/7/15','歷代志下 3:3–17','14/3/3','歷代志下 4:1–10','14/4/1'],
    read:'殿長六十肘、寬二十肘、高三十肘。前廊另深十肘。四十肘的外殿之後，是長、寬、高各二十肘的內殿。轉到側視圖比較兩處天花的高度。',
    model:'先從「完整外觀」看三層旁屋，切換到「立體圖」移開南牆與屋面。由殿前兩根銅柱向西看，十座金燈臺分列兩旁，至聖所內兩尊基路伯的翅膀在中央相接。',
    limit:'模型採王上 7:15 的柱身十八肘，另加柱頂五肘。廊頂暫與殿身齊高。代下 3:4、15 另記廊高一百二十肘、柱高三十五肘，見「兩院與異文」。院界未詳。廊至壇 22 肘借用第二聖殿記錄。銅海置於殿前南側，海心距中軸 23 肘是模型假設。',
    source:['鐵器時代建築比較與復原圖 · Garfinkel 與 Mumcuoglu','https://www.mdpi.com/2077-1444/10/3/198','以色列自然與公園管理局 · 亞拉得遺址','https://en.parks.org.il/reserve-park/tel-arad-national-park/','列王紀上 6–7 章','https://www.biblegateway.com/passage/?search=1king+6-7&version=NIV'],
    photo:['亞拉得聖所復原區，另一處猶大聖所的空間比較','Tel-arad-sanctuary-reconstruktion.JPG','Mboesch','by-sa/4.0'],map:['jerusalem_core','耶路撒冷 · 聖殿山一帶',31.778,35.235]
  },
  {
    id:'wall',short:'尼希米城牆',name:'尼希米重建的城牆',era:'波斯時期 · 約公元前五世紀',
    intro:'從南端水池向北看，狹長山脊把住屋、城門和聖殿區串在一起。沿牆分段閱讀，便能理解不同家庭怎樣同時施工。',
    ref:['尼希米記 2:11–16','16/2/11','尼希米記 3:13–16','16/3/13','尼希米記 6:15','16/6/15'],
    read:'夜間察看城牆時，尼希米經過谷門、糞廠門和泉門。第三章又把修牆工作連到王園、池邊和大衛城的階梯。先找水池，再找東面的門樓與石料。',
    model:'採東南山脊上的緊湊城區假說。沿東丘向南下降，基德倫谷（汲淪谷）在東，中央谷在西。雙塔間的門扇示意分段修築的位置。可與下一頁的西側上城並看。',
    limit:'哪段現存牆體可定年於波斯時期仍有爭論。牆線、樓高、門數和池址均非實測復原。照片是多期遺跡，不能僅憑一段石牆認定為尼希米工程。',
    source:['波斯時期城牆範圍與考古爭議 · The Bible and Interpretation','https://bibleinterp.arizona.edu/articles/walls-nehemiah-built-town-jerusalem-persian-period','伊朗百科全書 · 耶路撒冷與波斯時代','https://www.iranicaonline.org/articles/jerusalem-and-iran/','城牆定年的不同觀點','https://doi.org/10.1080/09018328.2026.2742841'],
    photo:['大衛城東丘北端的發掘現場','Excavations_in_the_City_of_David_(6388957223).jpg','Ian Scott','by-sa/2.0'],map:['jerusalem_core','耶路撒冷 · 大衛城山脊',31.773,35.235]
  },
  {
    id:'jerusalem',short:'耶穌時代',name:'耶穌時代的耶路撒冷',era:'第二聖殿晚期 · 公元一世紀上半葉',
    intro:'聖殿平臺高過東南丘的民居。把視角轉向西面，隔著谷地可以看到另一片高地上的上城與宮殿區。',
    ref:['馬可福音 13:1–4','41/13/1','約翰福音 10:22–23','43/10/22','路加福音 19:37–44','42/19/37'],
    read:'馬可先寫門徒離殿時談論巨石，接著把視角移到對面的橄欖山。從南面側視圖看聖殿與下城的高差，再轉回俯視圖找出南側的寬階。',
    model:'以同一份現代高程網格比較兩個時期。此圖加入西側上城、宮殿塔樓、聖殿外院柱廊與南面階梯，重點在城市空間的擴張和人流。',
    limit:'模型集中表示核心城區，略去北部街區與部分城防，住宅以街廓代替。羅賓遜拱的遺跡說明西南角曾有架高通道，照片中的殘拱不等於圖中的南階。',
    source:['以色列博物館模型照片 · 密西根大學','https://image-database.nes.lsa.umich.edu/items/show/179','羅賓遜拱與第二聖殿西南角階道','https://www.madainproject.com/arch_of_robinson','耶路撒冷考古發掘彙編','https://vilnay.kinneret.ac.il/wp-content/uploads/2024/02/Jerusalem-revealed-archaeology-in-the-Holy-City.pdf#page=32'],
    photo:['第二聖殿平臺西南側的羅賓遜拱遺跡',"Robinson's_Arch,_Jerusalem.jpg",'Lilach Daniel','by/2.0'],map:['jerusalem_core','耶路撒冷 · 聖殿山西南角',31.776,35.234]
  },
  {
    id:'port',short:'該撒利亞',name:'該撒利亞的海港',era:'羅馬時期 · 地中海東岸',
    intro:'從海上看，兩道防波堤環抱港池，船隻從缺口進入。沿碼頭上岸，倉儲、公共建築和市街逐層展開。',
    ref:['使徒行傳 21:7–9','44/21/7','使徒行傳 23:31–35','44/23/31','使徒行傳 27:1–2','44/27/1'],
    read:'保羅曾在該撒利亞停留，後來又被押至希律的衙門。把陸路押送和出海前往義大利放在同一幅圖看，港口兼有交通與行政功能。',
    model:'先在俯視圖找外海、防波堤和內側泊位，再從西面看岸上的高臺。港池以希律所建的塞巴斯托斯港為原型，短堤提示內外水域之分。',
    limit:'海岸線及港工歷經破壞和淤積。船型、港口尺度和倉房位置為示意，沒有把岸上高臺指認為保羅受審或被囚的房間。',
    source:['水下考古港池平面圖','https://vilnay.kinneret.ac.il/wp-content/uploads/2023/09/Archaeological-park-for-divers-at-Sebastos-and-other-submerged.pdf#page=2','Biblical Archaeology Society · 希律港的防波堤','https://library.biblicalarchaeology.org/sidebar/caesareas-mighty-harbor/','該撒利亞國家公園','https://en.parks.org.il/reserve-park/caesarea-national-park/'],
    photo:['今日該撒利亞港岸與遺址','Holy_Land_2016_P0226_Caesarea_Maritima_Harbour.jpg','Fallaner','by-sa/4.0'],map:['holy_land','該撒利亞 · 地中海東岸',32.501,34.89]
  },
  {
    id:'corinth',short:'哥林多',name:'哥林多廣場與審判臺',era:'使徒時期 · 亞該亞',
    intro:'一小段高差就能改變廣場中的視線。站在低處看，審判臺從後方柱廊前突出，兩側階梯通往較高的露臺。',
    ref:['使徒行傳 18:1–4','44/18/1','使徒行傳 18:12–17','44/18/12'],
    read:'猶太人把保羅帶到迦流的公堂前。經文所用的 βῆμα 可以指官員登臨的高臺。讀到眾人被趕離時，留意這個空間與封閉法庭有何差別。',
    model:'將廣場、突出臺基、側階與柱廊分成四個層次。切換正視和側視，觀察臺前如何容納圍觀者，又如何把官員與人群分開。',
    limit:'哥林多廣場的臺基常被用來理解這段敘事，經文未描述迦流當天座位。臺面設施與柱廊經過簡化，方向依展示面安排。',
    source:['哥林多電腦復原計畫 · 高臺與商鋪','https://www.corinthcomputerproject.org/records/central-shops-bema-and-temple-hermes/','雅典美國古典研究學院 · 哥林多城史','https://ascsa.edu.gr/excavations/ancient-corinth/about-the-excavations-1/history-timeline','南佛羅里達大學 · 臺基影像檔案','https://digitalcommons.usf.edu/saskia/213/'],
    photo:['古哥林多廣場的 Bema 臺基','Bema_of_Corinth,_203028.jpg','Zde','by-sa/4.0'],map:['anatolia_aegean','哥林多 · 伯羅奔尼撒東北部',37.9055,22.879]
  },
  {
    id:'ephesus',short:'以弗所',name:'以弗所大劇場',era:'使徒時期 · 亞細亞',
    intro:'從街道看向舞臺後方，成排座席沿坡升高。側視圖最能看清低處表演區和高處觀眾之間的距離。',
    ref:['使徒行傳 19:23–34','44/19/23','使徒行傳 19:35–41','44/19/35'],
    read:'銀匠的爭議引發群眾聚集。被帶進劇場的是該猶和亞里達古，保羅想進去，門徒卻攔阻他。從高處俯瞰，試找出人群聚集與散去的空間。',
    model:'扇形座席圍繞低處的圓形區域。以不同顏色標出放射狀通道，兩道橫向走道把看臺分成三區，舞臺建築面向觀眾。',
    limit:'劇場在希臘化與羅馬時期多次改建。模型的座席數、舞臺高度和入口配置只解釋結構，不能由今日遺址倒推出保羅時代的確切容量。',
    source:['奧地利科學院 · 劇場分期與現場影像','https://www.oeaw.ac.at/news/baugeschichte-des-theaters-von-ephesos-rekonstruiert','奧地利考古研究所 · 以弗所城史','https://www.oeaw.ac.at/en/oeai/institute/branches/ephesos/history','劇場座席建築史研究','https://ah.metu.edu.tr/sites/ah.metu.edu.tr/files/mt_kongre-compressed.pdf#page=59'],
    photo:['以弗所劇場的石造座席與表演區','Great_Theatre,_Ephesus.jpg','Austrian Archaeological Institute','by-sa/3.0'],map:['anatolia_aegean','以弗所 · 小亞細亞西岸',37.941,27.342]
  }
];
