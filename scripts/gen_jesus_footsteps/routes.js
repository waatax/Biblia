'use strict';
/**
 * 《耶穌腳蹤》路線考察：古道節點與逐段說明（唯一來源）
 *
 * GAZETTEER  沿途地點 [緯度, 經度, 顯示名]
 * ROUTES     依全程站序 1–63，記錄「上一站 → 本站」怎麼走
 *   path   途經節點；'~x' 表示乘船到 x；'!x' 表示直接照節點畫線（城內街道、短坡）
 *   basis  text＝經文交代了走法或途經地  terrain＝依地形與古道推定  tradition＝地點本身屬傳統考證
 *   road / note / alt  走哪條路、地形如何、另有什麼可能
 * 節點之間的實際路徑由 build_footsteps_routes.js 在高程資料上計算，公里、升降與時數也由程式算出，不寫在文字裡。
 */
const GAZETTEER = {
  // 沿海平原與示非拉
  raphia: [31.289, 34.246, '拉法'], gaza: [31.504, 34.464, '迦薩'], ashkelon: [31.672, 34.572, '亞實基倫'],
  azotus: [31.754, 34.660, '亞實突'], jamnia: [31.866, 34.745, '雅比聶'], lydda: [31.951, 34.896, '呂大'],
  antipatris: [32.105, 34.931, '安提帕底'], socoh_sharon: [32.342, 35.010, '沙崙平原東緣'],
  aruna: [32.497, 35.095, '亞倫隘口'], megiddo: [32.580, 35.186, '米吉多'],
  elah: [31.690, 34.955, '以拉谷'], husan: [31.708, 35.135, '猶大山地西坡'],
  // 中央山脊大道
  rachel: [31.7196, 35.2022, '拉結墓'], ramat: [31.740, 35.2165, '猶大山脊'],
  gibeah: [31.8236, 35.2300, '基比亞'], ramah: [31.853, 35.231, '拉瑪'], beeroth: [31.905, 35.216, '比錄'],
  bethel: [31.930, 35.238, '伯特利'], lebonah: [32.070, 35.245, '利波拿'], well: [32.2096, 35.2850, '雅各井'],
  shechem: [32.2150, 35.2700, '示劍隘口'], sebaste: [32.272, 35.195, '撒馬利亞城'], dothan: [32.413, 35.246, '多坍'],
  ginae: [32.461, 35.300, '隱干寧'], jezreel: [32.557, 35.328, '耶斯列'], nazridge: [32.683, 35.302, '拿撒勒山脊'],
  // 下加利利
  nazareth: [32.702, 35.298, '拿撒勒'], reineh: [32.7215, 35.315, ''], cana: [32.750, 35.340, '迦拿'],
  turan: [32.770, 35.385, '圖蘭谷'], hattin: [32.796, 35.443, '哈廷角'], arbel: [32.8245, 35.4900, '亞伯勒峽谷'],
  magdala: [32.8260, 35.5140, '抹大拉'], gennesaret: [32.850, 35.516, '革尼撒勒平原'], tabgha: [32.8745, 35.5480, '七泉'],
  capernaum: [32.8815, 35.5750, '迦百農'], tabor: [32.678, 35.415, '他泊山東麓'], endor: [32.640, 35.385, '隱多珥'],
  // 加利利湖岸與船埠
  cap_harbor: [32.8803, 35.5752, '迦百農船埠'], sower: [32.8750, 35.5625, ''], kursi_shore: [32.8255, 35.6480, ''],
  beth_shore: [32.8880, 35.6330, '伯賽大灘岸'], genn_shore: [32.8530, 35.5235, ''], hippos_shore: [32.7800, 35.6420, '希坡港'],
  mag_shore: [32.8275, 35.5160, ''], jordan_in: [32.9010, 35.6120, '約旦河入湖口渡口'],
  lake_sw: [32.7180, 35.5700, '湖南端'],
  // 約旦河谷
  bethshan: [32.500, 35.505, '伯珊'], salim: [32.400, 35.535, '撒冷・哀嫩'], phasaelis: [32.045, 35.455, '法撒以利'],
  jericho: [31.866, 35.446, '耶利哥'], herodjericho: [31.852, 35.418, '希律的耶利哥'], hajla: [31.8330, 35.5400, '約旦河渡口'],
  pella: [32.447, 35.607, '培拉'], perea_n: [32.200, 35.590, '比利亞河谷'], perea_ford: [32.030, 35.560, ''],
  // 亞都冥上坡
  adummim: [31.8165, 35.3590, '亞都冥坡'], bethany: [31.7714, 35.2612, '伯大尼'], bethphage: [31.7770, 35.2510, '伯法其'],
  olivet: [31.7782, 35.2456, '橄欖山'],
  // 便雅憫東緣
  anathoth: [31.811, 35.259, '亞拿突'], michmash: [31.873, 35.279, '密抹'], rimmon: [31.932, 35.300, '臨門'],
  // 上加利利・腓尼基・黑門
  chorazin: [32.911, 35.563, '哥拉汛'], gischala: [33.022, 35.447, '吉斯迦拉'], qana: [33.209, 35.300, '泰爾腹地'],
  zarephath: [33.453, 35.292, '撒勒法'], litani_m: [33.338, 35.252, '利塔尼河口'],
  nabatieh: [33.378, 35.484, '黎巴嫩山南麓'], litani: [33.338, 35.545, '利塔尼峽谷'], abel: [33.262, 35.585, '伯亞伯瑪迦'],
  paneas: [33.246, 35.692, '該撒利亞•腓立比'], golan: [33.060, 35.790, '戈蘭高原'], golan_s: [32.860, 35.760, ''], hippos: [32.779, 35.665, '希坡'],
  huleh_e: [33.080, 35.655, '呼勒谷東緣'], jacobbridge: [33.010, 35.628, '上約旦河渡口'], hermon_f: [33.300, 35.770, '黑門山南麓'],
  // 耶路撒冷近郊
  motza: [31.794, 35.165, '摩撒'], nebi: [31.8325, 35.180, '米斯巴高地'], jaffa_gate: [31.7768, 35.2275, ''],
  damascus_gate: [31.7820, 35.2302, '北門'],
  // 耶路撒冷城內
  temple: [31.7780, 35.2354, '聖殿'], east_gate: [31.7790, 35.2370, '東門'], kidron_n: [31.7788, 35.2392, '汲淪谷'],
  flevit: [31.7779, 35.2424, '西坡下山路'], bridge: [31.7768, 35.2336, '泰羅波安谷橋'], upper: [31.7755, 35.2312, '上城'],
  zion: [31.7730, 35.2295, ''], street_n: [31.7754, 35.2338, '聖殿西南角'], street_m: [31.7732, 35.2346, '朝聖階梯街'],
  siloam: [31.7706, 35.2351, '西羅亞池'], steps_w: [31.7722, 35.2325, '階梯街'], water_gate: [31.7698, 35.2358, '南門'], kidron_s: [31.7712, 35.2374, ''],
  kidron_m: [31.7745, 35.2386, '汲淪谷底'], hulda: [31.7759, 35.2357, '戶勒大門'], second_wall: [31.7793, 35.2318, '第二道城牆門'],
  tyropoeon: [31.7790, 35.2331, '泰羅波安谷'], north_road: [31.7806, 35.2345, '']
};

const R = {};
R[1] = { from: 'nazareth', basis: 'terrain', road: '中央山脊大道南下',
  path: ['nazridge', 'jezreel', 'ginae', 'dothan', 'sebaste', 'shechem', 'well', 'lebonah', 'bethel', 'beeroth', 'ramah', 'gibeah', 'jaffa_gate', 'ramat', 'rachel'],
  note: '先從拿撒勒山脊陡下耶斯列平原，過隱干寧後進入撒馬利亞山地，經示劍隘口接上沿分水嶺而行的山脊路。這條路避開東西兩側的深谷，水源與村落相連，是南北往來最短的一條。',
  alt: '若避開撒馬利亞，則改走約旦河谷，再由耶利哥上山。' };
R[2] = { basis: 'text', road: '伯利恆—耶路撒冷山脊路', path: ['rachel', 'ramat', '!jaffa_gate', '!upper', '!bridge'],
  note: '沿分水嶺北行，途經拉結墓。全程都在七百餘公尺的山脊上，起伏不大，半天可以來回。' };
R[3] = { basis: 'text', road: '同一條山脊路南返', path: ['!bridge', '!upper', '!jaffa_gate', 'ramat', 'rachel'],
  note: '希律在耶路撒冷，博士所走的正是這一小段路；兩地距離之近，說明約瑟為何必須連夜離開。' };
R[4] = { basis: 'terrain', road: '經以拉谷下到沿海大道', path: ['husan', 'elah', 'ashkelon', 'gaza', 'raphia'],
  note: '從猶大山地西坡下降，順以拉谷出到非利士平原，在亞實基倫、迦薩接上沿海大道，向南直抵拉法邊界。過了拉法還要沿西奈北岸走約二百公里，才到尼羅河三角洲。',
  alt: '也可以先走山脊到希伯崙，再經別是巴往西南。福音書沒有記載走法，也沒有說住在埃及何處。' };
R[5] = { basis: 'text', road: '沿海大道北上，繞過猶太', path: ['gaza', 'ashkelon', 'azotus', 'jamnia', 'lydda', 'antipatris', 'socoh_sharon', 'aruna', 'megiddo'],
  note: '約瑟聽見亞基老作王，不敢往猶太去（太 2:22），最自然的選擇是沿海平原：一路平坦，經安提帕底到沙崙平原東緣，再穿過亞倫隘口進入耶斯列平原，上到拿撒勒。',
  alt: '沿海平原南段也在亞基老治下，但往來商旅多，不必經過耶路撒冷。' };
R[6] = { basis: 'terrain', road: '加利利朝聖隊伍的山脊路', path: ['nazridge', 'jezreel', 'ginae', 'dothan', 'sebaste', 'shechem', 'well', 'lebonah', 'bethel', 'beeroth', 'ramah', 'gibeah', '!damascus_gate', '!tyropoeon'],
  note: '約瑟夫記載加利利人上聖殿過節時，習慣取道撒馬利亞，趕路約需三天。親族鄰舍結伴同行，所以父母走了一天才發現孩子不在隊伍裡（路 2:44）。',
  alt: '另一條常走的路是約旦河谷，路較長，冬天較暖。' };
R[7] = { basis: 'text', road: '先回拿撒勒，十多年後再下約旦河', split: '其間回到拿撒勒長大（路 2:51）',
  path: ['!tyropoeon', '!damascus_gate', 'gibeah', 'ramah', 'beeroth', 'bethel', 'lebonah', 'well', 'shechem', 'sebaste', 'dothan', 'ginae', 'jezreel', 'nazridge', 'nazareth', 'tabor', 'bethshan', 'salim', 'phasaelis', 'jericho', 'hajla'],
  note: '這一段包含兩次旅程。十二歲過節後，祂先隨父母回拿撒勒；受洗時則是從加利利的拿撒勒出發（可 1:9）。後一程從他泊山腳下到伯珊，沿約旦河谷一路走低，直到海平面以下三百多公尺的河岸。' };
R[8] = { basis: 'tradition', road: '由河岸上到耶利哥西側荒山', path: ['hajla', 'jericho'],
  note: '離開河邊的叢林，越過耶利哥平原，迎面就是猶大曠野的石灰岩斷崖。雨水被西邊的山脊擋住，崖上幾乎寸草不生。傳統把試探之地定在耶利哥西側的山；經文只說是曠野。' };
R[9] = { basis: 'text', road: '回約旦河外，再沿河谷北上', path: ['jericho', 'hajla', 'phasaelis', 'salim', 'bethshan', 'tabor', 'turan'],
  note: '祂先回到約翰施洗的地方，招了頭幾個門徒，次日往加利利去（約 1:43）。沿約旦河谷北上到伯珊，再從他泊山東側轉進下加利利山地。河谷平直，適合趕路。',
  alt: '迦拿的位置有兩說：本圖採迦拿村（Kafr Kanna），另一說在北邊九公里的迦拿遺址（Khirbet Qana）。' };
R[10] = { basis: 'text', road: '圖蘭谷—亞伯勒峽谷下湖', path: ['turan', 'hattin', 'arbel', 'magdala', 'gennesaret', 'tabgha'],
  note: '經文說「下迦百農去」（約 2:12），這個「下」字很實在：先順圖蘭谷往東，過哈廷角，再穿過兩側峭壁夾峙的亞伯勒峽谷，直落湖邊。一天之內從山村下到海平面以下二百公尺。' };
R[11] = { basis: 'terrain', road: '約旦河谷—亞都冥上坡', path: ['tabgha', 'gennesaret', 'magdala', 'lake_sw', 'bethshan', 'salim', 'phasaelis', 'jericho', 'herodjericho', 'adummim', 'bethany', '!bethphage', '!olivet', '!flevit', '!kidron_n', '!east_gate'],
  note: '從湖西岸南行，沿約旦河谷走到耶利哥，再爬上亞都冥坡。最後這一段是全程最吃力的：由海平面以下二百多公尺，一口氣升到橄欖山頂的八百公尺。',
  alt: '也可能走撒馬利亞山脊路，約短三分之一，但翻山較多。' };
R[12] = { basis: 'text', road: '下亞都冥坡到約旦河', path: ['!east_gate', '!kidron_n', '!flevit', '!olivet', '!bethphage', 'bethany', 'adummim', 'herodjericho', 'jericho'],
  note: '離開耶路撒冷往猶太地去，在那裡施洗（約 3:22）。要有足夠的水，最合理的地點是約旦河下游。福音書沒有寫明在哪一段河岸。' };
R[13] = { basis: 'text', road: '回到山脊大道，經過撒馬利亞', path: ['jericho', 'michmash', 'bethel', 'lebonah'],
  note: '「必須經過撒馬利亞」（約 4:4）。從耶利哥北側爬回便雅憫山地，在伯特利接上山脊大道，往北走到示劍谷口。雅各井正在兩條路的分岔處，午正時分走到這裡，又累又渴。',
  alt: '若從約旦河谷直接轉入法里亞乾谷，也可以從東邊上到敘加。' };
R[14] = { basis: 'text', road: '出撒馬利亞山地，過耶斯列平原', path: ['shechem', 'sebaste', 'dothan', 'ginae', 'jezreel', 'nazridge', 'reineh'],
  note: '祂在敘加住了兩天，往加利利去（約 4:43）。穿過示劍隘口，經多坍平原從隱干寧下到耶斯列平原，再上拿撒勒山脊，抵達迦拿。' };
R[15] = { basis: 'terrain', road: '下加利利山間小路', path: ['reineh'],
  note: '兩個村子之間只隔一道低矮的山脊，不到兩小時就到。拿撒勒坐落在四面環山的小盆地裡，盆地南緣就是陡降耶斯列平原的山崖。' };
R[16] = { basis: 'text', road: '圖蘭谷—亞伯勒峽谷下湖', path: ['turan', 'hattin', 'arbel', 'magdala', 'gennesaret', 'tabgha'],
  note: '被趕出拿撒勒後，祂下到迦百農（路 4:31）。走的仍是圖蘭谷與亞伯勒峽谷這條天然通道，出了峽谷就是革尼撒勒平原。約瑟夫說這片平原的果樹四季結實。' };
R[17] = { basis: 'tradition', road: '湖岸緩坡', path: ['tabgha'],
  note: '沿湖岸西行到七泉，再走上湖邊的緩坡。山勢平緩，坡面微凹，站在下方說話，坡上的人也聽得見。經文只說「上了山」，沒有寫山名。' };
R[18] = { basis: 'text', road: '回迦百農，再越過他泊山麓', path: ['tabgha', 'capernaum', 'tabgha', 'gennesaret', 'magdala', 'arbel', 'hattin', 'tabor', 'endor'],
  note: '講完了話，祂先進迦百農醫治百夫長的僕人（路 7:1），才往拿因去。由湖邊爬回下加利利高地，繞過他泊山東麓，再沿摩利岡北坡到拿因。腳程快的話一天可到，正好在城門口遇見出殯的隊伍。' };
R[19] = { basis: 'terrain', road: '原路返湖，上哥拉汛', path: ['endor', 'tabor', 'hattin', 'arbel', 'magdala', 'gennesaret', 'tabgha', 'capernaum'],
  note: '回到湖邊之後，從迦百農後方的玄武岩坡地往上走三公里多，就是哥拉汛。黑色石頭鋪滿山坡，房屋與會堂都用這種石頭砌成。' };
R[20] = { basis: 'terrain', road: '由玄武岩坡下到湖邊', path: ['capernaum', 'cap_harbor'],
  note: '耶穌從房子裡出來，坐在海邊（太 13:1）。迦百農與七泉之間有一處小灣，岸坡像半圓形劇場，人在船上說話，岸上可以聽得清楚。' };
R[21] = { basis: 'text', road: '乘船橫渡加利利湖', path: ['~kursi_shore'],
  note: '傍晚開船往對岸去。湖面低於海平面二百多公尺，四周高地的冷空氣順著峽谷灌下來，風浪說起就起。東岸只有庫爾西附近的山坡直逼湖水，與豬群闖下山崖的描述相合。',
  alt: '抄本有格拉森、加大拉、革革沙三種寫法；庫爾西符合地形，但不是唯一可能。' };
R[22] = { basis: 'text', road: '乘船回迦百農，再上拿撒勒', path: ['kursi_shore', '~cap_harbor', 'tabgha', 'gennesaret', 'magdala', 'arbel', 'hattin', 'turan'],
  note: '祂先坐船渡回西岸，醫好血漏的婦人，叫睚魯的女兒復活（可 5:21），然後離開那裡回到家鄉（可 6:1）。出亞伯勒峽谷後一路上坡，升高五百多公尺。' };
R[23] = { basis: 'text', road: '下湖乘船，退到野地', path: ['turan', 'hattin', 'arbel', 'magdala', 'gennesaret', 'tabgha', 'cap_harbor', '~beth_shore'],
  note: '門徒傳道回來，他們坐船暗暗往曠野地方去（可 6:32）。眾人看見，就沿湖岸步行，從上約旦河渡口過河，比船先到。伯賽大一帶是約旦河沖積出來的青草平原。' };
R[24] = { basis: 'text', road: '夜裡逆風過湖', path: ['beth_shore', '~genn_shore'],
  note: '門徒搖櫓約十里多路（約 6:19），船在海中被風浪搖撼。夜裡四更天，祂從海面上走過去。本來要往迦百農，最後在西南邊的革尼撒勒靠岸（可 6:53）。' };
R[25] = { basis: 'text', road: '沿湖岸回迦百農', path: ['tabgha'],
  note: '沿革尼撒勒平原北行，繞過湖岸岬角與七泉，不到兩小時就進迦百農。會堂遺址下方仍留著第一世紀的玄武岩地基。' };
R[26] = { basis: 'terrain', road: '橫越上加利利山地', path: ['chorazin', 'gischala', 'qana'],
  note: '離開那裡，往泰爾、西頓的境內去（太 15:21）。向西北爬上上加利利高地，越過八百公尺上下的山嶺，再一路下降到地中海岸。這一帶山高林密，已經走出希律的轄境。' };
R[27] = { basis: 'text', road: '腓尼基沿海大道', path: ['litani_m', 'zarephath'],
  note: '離了泰爾的境界，祂先往北經過西頓（可 7:31）。沿海平原狹長，右手是黎巴嫩山，左手是海，途中經過以利亞寄居過的撒勒法。這裡是福音書記載祂走到最北的地方。' };
R[28] = { basis: 'text', road: '翻過黎巴嫩山南端，下戈蘭高原', path: ['nabatieh', 'litani', 'abel', 'paneas', 'golan', 'golan_s', 'hippos'],
  note: '馬可記載祂由西頓「從低加坡里境內來到加利利海」（可 7:31），等於向東繞了一大圈：翻過黎巴嫩山南端，橫越利塔尼峽谷，沿黑門山腳進入戈蘭高原，再從東邊下到湖岸。',
  alt: '確切走法不詳，本圖依山口與河谷的位置推定。' };
R[29] = { basis: 'text', road: '由東岸乘船到馬加丹', path: ['hippos_shore', '~mag_shore', 'magdala'],
  note: '叫眾人散去後，祂上船來到馬加丹境內（太 15:39）。馬加丹多認為就是西岸的抹大拉，位在亞伯勒峽谷出口，以醃魚業聞名。' };
R[30] = { basis: 'text', road: '乘船往湖的東北岸', path: ['mag_shore', '~beth_shore'],
  note: '離開法利賽人，又上船往海那邊去（可 8:13）。途中門徒為忘了帶餅而議論，祂提醒他們防備法利賽人的酵。' };
R[31] = { basis: 'text', road: '沿上約旦河谷北上', path: ['jacobbridge', 'huleh_e'],
  note: '從湖邊往北，沿呼勒谷東緣貼著戈蘭高原山腳走，避開谷中的沼澤。愈往北水愈豐沛，到黑門山腳，約旦河的水源直接從岩壁下湧出來。' };
R[32] = { basis: 'tradition', road: '黑門山南坡', path: ['hermon_f'],
  note: '過了六天，祂帶著彼得、雅各、約翰暗暗上了高山（太 17:1）。黑門山就在該撒利亞•腓立比背後，山頂終年大半時間積雪。他們未必登上主峰。',
  alt: '教會傳統把變像地點定在他泊山，但他泊山當時山頂可能有駐軍，離該撒利亞也遠。' };
R[33] = { basis: 'text', road: '下山，經加利利回迦百農', path: ['hermon_f', 'paneas', 'huleh_e', 'jacobbridge', 'jordan_in'],
  note: '他們離開那地方，經過加利利，耶穌不願意人知道（可 9:30）。從高山一路降到湖邊，落差超過二千公尺；門徒在路上爭論誰為大（可 9:33–34）。' };
R[34] = { basis: 'text', road: '過耶斯列平原，進撒馬利亞山地', path: ['tabgha', 'gennesaret', 'magdala', 'arbel', 'hattin', 'tabor', 'jezreel', 'ginae', 'dothan'],
  note: '祂定意向耶路撒冷去（路 9:51），選的是穿過撒馬利亞的近路。隱干寧一帶是加利利與撒馬利亞的分界，常有衝突；約瑟夫就記過朝聖客在這裡被殺。村莊不肯接待，正是這種背景。',
  alt: '經文沒有寫村名，本圖標示的位置只是示意。' };
R[35] = { basis: 'text', road: '中央山脊大道', path: ['sebaste', 'shechem', 'well', 'lebonah', 'bethel', 'beeroth', 'ramah', 'gibeah', '!damascus_gate', '!tyropoeon'],
  note: '弟兄們上去以後，祂也上去過節，不是明去，似乎是暗去的（約 7:10）。山脊大道在利波拿一段盤旋上下，過了伯特利便平緩許多，從北面進城。' };
R[36] = { basis: 'text', road: '朝聖階梯街下到西羅亞池', path: ['!hulda', '!street_n', '!street_m'],
  note: '住棚節每天有祭司到西羅亞池打水，再沿階梯街上聖殿。這條石階街道已經出土，從聖殿西南角直通池邊，落差約一百公尺。瞎子就是摸索著走下這條路去洗的。' };
R[37] = { basis: 'terrain', road: '出城往西北山地', path: ['!street_m', '!street_n', '!tyropoeon', '!damascus_gate', 'nebi'],
  note: '七十個門徒兩個兩個往前走，到祂自己所要到的各城各地方去（路 10:1）。猶太山地的村落多在山脊與山坡上，彼此相望，卻隔著深谷。本圖標示的位置只是代表。' };
R[38] = { basis: 'text', road: '繞過橄欖山北側到伯大尼', path: ['nebi', 'gibeah', 'anathoth', '!olivet', '!bethphage'],
  note: '從山地東行，越過橄欖山背後就是伯大尼。村子在東坡，看不見聖城，往東望去是一片下降的曠野。' };
R[39] = { basis: 'text', road: '越過橄欖山進聖殿', path: ['!bethphage', '!olivet', '!flevit', '!kidron_n', '!east_gate'],
  note: '伯大尼離耶路撒冷約有六里路（約 11:18），翻過橄欖山，下汲淪谷，再上聖殿東側。冬天所羅門廊可以擋住西風和雨。' };
R[40] = { basis: 'text', road: '下亞都冥坡，過約旦河', path: ['!east_gate', '!kidron_n', '!flevit', '!olivet', '!bethphage', 'bethany', 'adummim', 'herodjericho', 'jericho', 'hajla'],
  note: '祂逃出他們的手，又往約旦河外去（約 10:39–40）。一天的下坡路，由山頂降到河谷；過了河就是希律安提帕管的比利亞，猶太公會管不到。' };
R[41] = { basis: 'text', road: '過河回猶太，上亞都冥坡', path: ['hajla', 'jericho', 'herodjericho', 'adummim'],
  note: '門徒說猶太人近來要拿石頭打祂，祂仍要回去（約 11:8）。從河谷上伯大尼是整天的爬坡，升高超過一千公尺。' };
R[42] = { basis: 'text', road: '沿曠野邊緣北行', path: ['anathoth', 'michmash', 'rimmon'],
  note: '祂離開那裡，往靠近曠野的地方去，到了一座城，名叫以法蓮（約 11:54）。這條路走在山地與曠野交界處，左邊是村落田地，右邊是下降到約旦河谷的荒坡。' };
R[43] = { basis: 'text', road: '北繞撒馬利亞與加利利邊界，再下比利亞', path: ['bethel', 'lebonah', 'well', 'shechem', 'sebaste', 'dothan', 'ginae', 'jezreel', 'bethshan', 'pella', 'perea_n'],
  note: '路加記載祂往耶路撒冷去，經過撒馬利亞和加利利（路 17:11）；馬太說祂來到猶太的境界，約旦河外（太 19:1）。合起來看，祂先向北到兩地邊界，從伯珊過河，再沿東岸南下。過節的隊伍常走這條路。' };
R[44] = { basis: 'text', road: '過約旦河渡口到耶利哥', path: ['hajla'],
  note: '沿東岸走到耶利哥對面的渡口，涉水過河，與當年以色列人進迦南的方向相同。過河後是棕樹與香膏園的綠洲，海拔仍在海平面以下二百多公尺。' };
R[45] = { basis: 'text', road: '亞都冥上坡', path: ['herodjericho', 'adummim'],
  note: '耶穌走在前頭上耶路撒冷去（路 19:28）。羅馬時代的路沿著乾谷南側的山脊往上，沒有樹蔭，也幾乎沒有水。好撒馬利亞人的比喻，背景就是這條路。' };
R[46] = { basis: 'text', road: '橄欖山東坡', path: ['!bethphage'],
  note: '從伯大尼往上走不到一公里。祂在這裡打發兩個門徒往對面村子去牽驢駒（太 21:1–2）。' };
R[47] = { basis: 'text', road: '登上橄欖山脊', path: ['!olivet'],
  note: '一翻過山脊，聖殿與全城忽然出現在眼前，中間只隔著汲淪谷。祂看見城，就為它哀哭（路 19:41）。' };
R[48] = { basis: 'text', road: '下橄欖山，過汲淪谷進聖殿', path: ['!flevit', '!kidron_n', '!east_gate'],
  note: '將近下橄欖山的時候，眾門徒大聲讚美神（路 19:37）。山坡很陡，谷底與山頂相差一百多公尺，過了谷再上聖殿東側。' };
R[49] = { basis: 'tradition', road: '過泰羅波安谷橋上西南山', path: ['!bridge', '!upper', '!zion'],
  note: '這幾天祂白天在殿裡教訓人，夜間出城住在橄欖山（路 21:37），週四傍晚再進城。圖上只畫城內這一段：由聖殿西側跨過泰羅波安谷，走上較高的西南山。樓房的位置出於傳統。' };
R[50] = { basis: 'text', road: '沿階梯街出南門，入汲淪谷', path: ['!steps_w', '!siloam', '!water_gate', '!kidron_s', '!kidron_m'],
  note: '說了這話，就同門徒出去，過了汲淪溪（約 18:1）。從西南山順階梯街下到城的最低處，出門後沿谷底北行。正逢滿月，聖殿的高牆在左上方。' };
R[51] = { basis: 'text', road: '汲淪谷到橄欖山腳', path: ['!kidron_n'],
  note: '園子就在谷的東側。客西馬尼的意思是榨油處，山坡上滿是橄欖樹。從這裡往東翻過山就是曠野，祂沒有走那條路。' };
R[52] = { basis: 'tradition', road: '押回上城', path: ['!kidron_n', '!kidron_m', '!kidron_s', '!water_gate', '!siloam', '!steps_w'],
  note: '兵丁帶著祂沿原路回城，先到亞那面前，再到該亞法的府第。先降到城的最低處，再順階梯街往上爬，升高約一百公尺。大祭司府第的確實位置未定，一說在錫安山東坡，一說在山頂附近。' };
R[53] = { basis: 'tradition', road: '穿過上城到衙門', path: ['!upper', '!bridge', '!tyropoeon'],
  note: '清早，眾人把耶穌從該亞法那裡往衙門內解去（約 18:28）。本圖依傳統標在聖殿西北角的安東尼亞堡。',
  alt: '許多考古學者認為巡撫駐在上城西側的希律王宮，那麼這一段會短得多。' };
R[54] = { basis: 'tradition', road: '回上城見希律', path: ['!tyropoeon', '!bridge'],
  note: '彼拉多聽說祂是加利利人，就把祂送到希律那裡（路 23:7）。希律安提帕過節時多半住在哈斯摩尼舊宮，位在上城東緣，正對聖殿。' };
R[55] = { basis: 'tradition', road: '再送回彼拉多', path: ['!bridge', '!tyropoeon'],
  note: '希律和兵丁戲弄祂，給祂穿上華麗衣服，又送回彼拉多那裡（路 23:11）。一早之間，祂在這兩處之間走了一個來回。' };
R[56] = { basis: 'tradition', road: '出城往各各他', path: ['!tyropoeon', '!second_wall'],
  note: '他們出來的時候，遇見古利奈人西門（太 27:32）。這裡在第二道城牆外不遠，是廢棄的採石場，靠近城，路過的人都看得見（約 19:20）。後世的苦路大致沿這個方向，但街道已經改變。' };
R[57] = { basis: 'text', road: '園中新墳墓', path: [],
  note: '在祂釘十字架的地方有一個園子，園子裡有一座新墳墓（約 19:41）。安息日將到，他們把祂安放在近處。' };
R[58] = { basis: 'text', road: '同一座墳墓', path: [], note: '七日的第一日清早，婦女來到墳墓，石頭已經挪開。這一站與上一站在同一個地方。' };
R[59] = { basis: 'tradition', road: '出城往西北下坡', path: ['!damascus_gate', 'nebi'],
  note: '以馬忤斯離耶路撒冷約有二十五里（路 24:13）。本圖採里程相合的庫貝巴。出城後沿山脊往西北，過米斯巴高地，一路起伏，兩個人邊走邊談，兩三個小時可到。',
  alt: '另有尼哥波立（今拉特倫附近，約三十公里）、摩撒（約七公里）等說法，前者太遠，後者太近。' };
R[60] = { basis: 'text', road: '當夜趕回耶路撒冷', path: ['nebi', '!damascus_gate', '!tyropoeon', '!upper', '!zion'],
  note: '他們就立時起身，回耶路撒冷去（路 24:33）。天已經黑了，山路起伏，兩人仍趕著回去報信。圖上畫的是兩個門徒走的路。' };
R[61] = { basis: 'terrain', road: '門徒北返加利利', path: ['!upper', '!tyropoeon', '!damascus_gate', 'gibeah', 'ramah', 'beeroth', 'bethel', 'lebonah', 'well', 'shechem', 'sebaste', 'dothan', 'ginae', 'jezreel', 'tabor', 'hattin', 'arbel', 'magdala', 'gennesaret'],
  note: '天使吩咐門徒往加利利去，在那裡要見祂（可 16:7）。圖上畫的是門徒回鄉的路。福音書沒有描述復活的主如何來到湖邊，只說祂站在岸上（約 21:4）。' };
R[62] = { basis: 'tradition', road: '湖畔上山', path: ['!tabgha'],
  note: '十一個門徒往加利利去，到了耶穌約定的山上（太 28:16）。經文沒有寫山名，本圖標在湖西北的高地，俯瞰他們起初蒙召的湖岸。' };
R[63] = { basis: 'terrain', road: '門徒經約旦河谷回耶路撒冷', path: ['tabgha', 'gennesaret', 'magdala', 'lake_sw', 'bethshan', 'salim', 'phasaelis', 'jericho', 'herodjericho', 'adummim', 'bethany'],
  note: '祂領他們到伯大尼的對面（路 24:50），在橄欖山被接上升。之後門徒從橄欖山回耶路撒冷，約有安息日可走的路程（徒 1:12）。圖上畫的是門徒從加利利回來的路。' };

module.exports = { GAZETTEER, ROUTES: R };
