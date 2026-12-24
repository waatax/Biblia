'use strict';
// Offline publication checks. Run with node scripts/verify_architecture.js
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const app=path.join(__dirname,'..','app');
const read=name=>fs.readFileSync(path.join(app,name),'utf8');
const plates=new Function(read('architecture.js')+'\nreturn plates;')();
const template=read('architecture.html');
assert.equal(new Set(plates.map(p=>p.id)).size,7);
for(const file of template.matchAll(/(?:href|src)="(architecture[^"?]+)\?/g))assert(read(file[1]).length);
for(const [i,p] of plates.entries()){
  assert(p.ref.length>=4 && p.ref.length%2===0);
  assert(p.source.length>=2 && p.source.length%2===0);
  assert(p.photo.every(Boolean));
  const file='assets/architecture/'+i;
  for(const view of ['view','front','side','top','site']){
    const data=fs.readFileSync(path.join(app,file+'-'+view+'.jpg'));
    assert(data.length>5000 && data.readUInt16BE(0)===0xffd8 && data.readUInt16BE(data.length-2)===0xffd9);
  }
  assert(fs.statSync(path.join(app,file+'.blend')).size>50000);
  const [palette,solids]=JSON.parse(read(file+'.json'));
  assert(solids.length>=40);
  for(const [key,z,h,xy] of solids){
    assert(palette[key] && Number.isFinite(z) && h>0 && xy.length>=3 && xy.flat().every(Number.isFinite));
  }
  assert(fs.existsSync(path.join(app,'assets/maps/sat',p.map[0]+'_sat.jpg')));
  console.log(p.name,solids.length,'件');
}
const assets='assets/architecture/';
for(const plate of ['plan','section','courts','bronze','materials'].map(x=>'solomon-'+x)
  .concat(['wall','jerusalem','port','corinth','ephesus'].map(x=>x+'-study'))){
  const svg=read(assets+plate+'.svg');
  assert(svg.includes('</svg>')&&!/NaN|undefined/.test(svg),plate);
}
const relief=i=>JSON.parse(read(assets+i+'.json'))[2];
assert.deepEqual(relief(2),relief(3));
assert.equal(relief(2).filter(([m])=>m.startsWith('hill')).reduce((n,[m,v])=>n+v.length,0),104*104*6);
for(const {id} of plates.slice(2)){
  const svg=read(assets+id+'-terrain.svg');
  assert(svg.includes('地表剖面') && !/NaN|undefined/.test(svg));
}
const temple=JSON.parse(read(assets+'1.json'))[1];
// Inspect the exported mesh footprints rather than trusting the captions.
function blocks(material,width,depth,height,z){
  return temple.filter(([m,b,h,xy])=>{
    const span=i=>Math.max(...xy.map(p=>p[i]))-Math.min(...xy.map(p=>p[i]));
    return m===material && b===z && h===height &&
      Math.abs(span(0)-width)<.001 && Math.abs(span(1)-depth)<.001;
  });
}
assert.equal(blocks('cedar',60,20,2,0).length,1);
assert.equal(blocks('stone',60,1.1,30,2).length,1);
assert.equal(blocks('lime',10,20,2,0).length,1);
assert.equal(blocks('gold',20,20,.16,22).length,1);
assert.equal(blocks('bronze',12/Math.PI,12/Math.PI,18,2).length,2);
assert.equal(blocks('brass',10,10,.08,7.49).length,1);
assert.equal(blocks('brass',4,4,.15,2.85).length,10);
assert.equal(blocks('brass',1.8,.9,.22,3.55).length,10);
assert.equal(blocks('brass',1.6,1.6,.25,2.03).length,10);
for(let j=0;j<3;j++)assert.equal(blocks('lime',60,5+j,.25,6.75+j*5).length,1);
assert(!fs.existsSync(path.join(app,assets+'solomon-cutaway.png')));
assert.equal(temple.filter(([k,z,h])=>k==='bronze'&&h===18).length,2);
const porchEast=Math.max(...blocks('lime',10,20,2,0)[0][3].map(p=>p[0]));
const altarWest=Math.min(...blocks('bronze',20,20,10,0)[0][3].map(p=>p[0]));
assert.equal(altarWest-porchEast,22);
const sea=blocks('brass',10,10,.08,7.49)[0][3];
assert.equal(Math.min(...sea.map(p=>p[0]))+5,porchEast+9);
assert.equal(Math.min(...sea.map(p=>p[1]))+5,-23);
assert(read(assets+'solomon-plan.svg').includes('廊至壇 22 肘'));
assert(JSON.parse(read(assets+'1-shell.json')).length);
const win={};
for(const f of ['bible_geography_dem','geography_atlas_renderer']){
  new Function('window','document',read('data/'+f+'.js').replace('window.BibliaGeographyAtlas = {','window.BibliaGeographyAtlas = { reliefFactor, surface, computeTerrainTransform,'))(win,{});
}
const regions=Object.values(win.BIBLIA_GEO_DEM.regions),atlas=win.BibliaGeographyAtlas;
assert.equal(regions.length,9);
for(const r of regions){
  assert(fs.existsSync(path.join(app,r.heightmapPath)));
  atlas.state.exag=0;
  const auto=atlas.reliefFactor(r);
  const normal=atlas.computeTerrainTransform(r);
  assert(auto>=4 && auto<55);
  atlas.state.exag=-1;
  assert(atlas.reliefFactor(r)>auto);
  atlas.state.exag=1;
  assert(Math.abs(atlas.computeTerrainTransform(r).yScale*auto-normal.yScale)<1e-8);
}
assert.deepEqual(atlas.surface(32,34,-1000),[0,255]);
assert.deepEqual(atlas.surface(31.87,35.45,-245),[-245,0]);
console.log('✓ 建築模型、三視圖、實景照片、衛星圖與九區地形倍率通過驗證');
