'use strict';
// Orthographic projection of the same prisms written to the editable Blender file.
function drawBuilding(canvas, [palette, solids, terrain=[]],shell=[]) {
  const gl=canvas.getContext('webgl',{antialias:true,alpha:false,preserveDrawingBuffer:true});
  if(!gl) throw Error('WebGL unavailable');
  const vertices=[];
  const colors=Object.fromEntries(Object.entries(palette).map(([m,col])=>[m,col.match(/../g).map(v=>parseInt(v,16)/255)]));
  let count=0,closed=false;
  let index=0;
  for(const [material,z,h,points] of solids.concat(shell)){
    if(index++===solids.length)count=vertices.length/10;
    const shine=['gold','bronze','brass'].includes(material)?1:0;
    const low=points.map(([x,y])=>[x,y,z]),high=points.map(([x,y])=>[x,y,z+h]);
    function triangle(a,b,c,light){
      const color=colors[material].map(v=>v*light);
      const u=b.map((v,i)=>v-a[i]),w=c.map((v,i)=>v-a[i]);
      const normal=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];
      const len=Math.hypot(...normal)||1;
      for(const p of [a,b,c]) vertices.push(...p,...color,...normal.map(v=>v/len),shine);
    }
    for(let i=1;i<points.length-1;i++){
      triangle(high[0],high[i],high[i+1],1);
      triangle(low[0],low[i+1],low[i],.55);
    }
    for(let i=0;i<points.length;i++){
      const k=(i+1)%points.length,dx=low[k][0]-low[i][0],dy=low[k][1]-low[i][1];
      const light=.72+.21*(.8*dx+.6*dy)/(Math.hypot(dx,dy)||1);
      triangle(low[i],low[k],high[k],light);
      triangle(low[i],high[k],high[i],light);
    }
  }
  for(const [key,mesh] of terrain){
    for(let i=0;i<mesh.length;i+=3){
      const [a,b,c]=mesh.slice(i,i+3);
      const u=b.map((v,j)=>v-a[j]),v=c.map((x,j)=>x-a[j]);
      const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      const length=Math.hypot(...n)||1;
      for(const pt of [a,b,c])vertices.push(...pt,...colors[key],...n.map(x=>x/length),0);
    }
  }
  const program=gl.createProgram();
  function shader(type,source){
    const sh=gl.createShader(type);
    gl.shaderSource(sh,source);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
    gl.attachShader(program,sh);gl.deleteShader(sh);
  }
  shader(gl.VERTEX_SHADER,`
    attribute vec3 pos,paint,normal;
    attribute float metal;
    uniform vec3 right,up,eye;
    uniform float scale;
    varying vec3 color;
    void main(){
      vec3 p=pos-vec3(0.,0.,6.);
      gl_Position=vec4(dot(p,right)*scale,dot(p,up)*scale*1.44,-dot(p,eye)*.008,1.);
      vec3 l=normalize(vec3(.42,-.6,1.));
      float spec=pow(max(dot(normal,normalize(l+eye)),0.),18.);
      color=paint*(.87+.18*max(dot(normal,l),0.))+vec3(1.,.88,.62)*metal*(.05+.4*spec);
    }`);
  shader(gl.FRAGMENT_SHADER,'precision mediump float; varying vec3 color; void main(){gl_FragColor=vec4(color,1.);}');
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Could not link shaders');
  gl.useProgram(program);
  const buffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
  ['pos','paint','normal','metal'].forEach((name,i)=>{
    const a=gl.getAttribLocation(program,name);
    gl.vertexAttribPointer(a,i===3?1:3,gl.FLOAT,false,40,12*i);gl.enableVertexAttribArray(a);
  });
  canvas.width=1440;canvas.height=1000;
  gl.viewport(0,0,1440,1000);gl.enable(gl.DEPTH_TEST);
  gl.clearColor(.94,.918,.86,1);
  let yaw=.58,pitch=.58,zoom=1,drag;
  const loc=name=>gl.getUniformLocation(program,name);
  function paint(){
    const s=Math.sin(yaw),c=Math.cos(yaw),p=Math.sin(pitch),q=Math.cos(pitch);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform3f(loc('right'),c,s,0);
    gl.uniform3f(loc('up'),-s*p,c*p,q);
    gl.uniform3f(loc('eye'),s*q,-c*q,p);
    gl.uniform1f(loc('scale'),zoom/81);
    gl.drawArrays(gl.TRIANGLES,0,closed||!count?vertices.length/10:count);
  }
  function move(dx,dy,factor=1){
    yaw+=dx;pitch=Math.max(.025,Math.min(1.571,pitch+dy));
    zoom=Math.min(4,Math.max(.5,zoom*factor));paint();
  }
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=e;};
  canvas.onpointermove=e=>{
    if(!drag||drag.pointerId!==e.pointerId)return;
    move((drag.clientX-e.clientX)*.012,(e.clientY-drag.clientY)*.009);drag=e;
  };
  canvas.onlostpointercapture=()=>{drag=null;};
  const actions={ArrowLeft:[-.2,0],ArrowRight:[.2,0],ArrowUp:[0,.14],ArrowDown:[0,-.14],'+':[0,0,1.25],'-':[0,0,.8]};
  function control(key){
    if(key==='Home'){yaw=.58;pitch=.58;zoom=1;paint();}
    else if(actions[key])move(...actions[key]);
  }
  canvas.onkeydown=e=>{if(e.key==='Home'||actions[e.key]){e.preventDefault();control(e.key);}};
  paint();
  return {control,toggle(){closed=!closed;paint();return closed;},destroy(){gl.deleteBuffer(buffer);gl.deleteProgram(program);gl.getExtension('WEBGL_lose_context')?.loseContext();}};
}
