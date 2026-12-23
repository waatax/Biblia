const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const load=id=>fs.readFileSync(path.resolve(__dirname,'../app/assets/architecture/tent-'+id+'.svg'),'utf8');
const court=load('court'),inside=load('interior'),scale=load('scale');
function size(svg,id,unit,w,h){
  const rect=svg.match(new RegExp('<rect id="'+id+'"[^>]+>'))[0];
  const dim=k=>Number(rect.match(new RegExp(' '+k+'="([^"]+)"'))[1]);
  assert.deepEqual([dim('width')/unit,dim('height')/unit],[w,h],id);
  return [dim('x')+dim('width')/2,dim('y')+dim('height')/2];
}
size(court,'court',10,100,50);
size(court,'altar',10,5,5);
assert.match(court,/<rect id="gate" [^>]*y="300" [^>]*height="200"/);
assert.equal(court.match(/class="post"/g).length,60);
for(const [id,w,h] of [['ark',2.5,1.5],['table',2,1],['incense',1,1]]){
  const [x,y]=size(court,id,10,w,h);
  const [u,v]=size(inside,id,32,w,h);
  assert.deepEqual([(x-250)/10,(y-350)/10],[(u-120)/32,(v-190)/32]);
}
for(const [id,w,h] of [['board',1.5,10],['gate',20,5],['altar',5,3],['incense',1,2],['table',2,1.5],['ark',2.5,1.5]])size(scale,id,20,w,h);
assert(court.includes('M100 705h100'));
assert(inside.includes('M99 581h160'));
assert(scale.includes('M100 510h200'));
console.log('✓ 外院、門簾、60 根柱、器具三面尺寸、兩圖定位及三把肘尺通過驗證');
