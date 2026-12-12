/* Living Scene · mesh2d.js
   2D WebGL setup, the warp mesh, and image ↔ screen fitting (includes pinch-zoom/pan view).
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

/* ---------- WebGL setup ---------- */
var canvas=$("gl"), gl=null, prog=null, tex=null;
var aPos, aUV, uTex;
var posBuf, uvBuf, idxBuf, uvArr=null, idxArr=null, posArr=null, vertCount=0, idxCount=0;
var cols=1, rows=1;

function initGL(){
  try{
    gl=canvas.getContext("webgl",{alpha:true,premultipliedAlpha:false,antialias:true,preserveDrawingBuffer:true})
      || canvas.getContext("experimental-webgl",{alpha:true,premultipliedAlpha:false,antialias:true});
  }catch(e){ gl=null; }
  if(!gl){ $("webglfail").style.display="flex"; return false; }

  var vs="attribute vec2 aPos;attribute vec2 aUV;varying vec2 vUV;void main(){vUV=aUV;gl_Position=vec4(aPos,0.0,1.0);}";
  var fs="precision mediump float;uniform sampler2D uTex;varying vec2 vUV;void main(){gl_FragColor=texture2D(uTex,vUV);}";
  prog=makeProgram(vs,fs);
  if(!prog){ $("webglfail").style.display="flex"; return false; }
  gl.useProgram(prog);
  aPos=gl.getAttribLocation(prog,"aPos");
  aUV=gl.getAttribLocation(prog,"aUV");
  uTex=gl.getUniformLocation(prog,"uTex");
  posBuf=gl.createBuffer(); uvBuf=gl.createBuffer(); idxBuf=gl.createBuffer();
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0,0,0,0);
  return true;
}
function makeShader(type,src){
  var s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){ console.error(gl.getShaderInfoLog(s)); return null; }
  return s;
}
function makeProgram(vsSrc,fsSrc){
  var v=makeShader(gl.VERTEX_SHADER,vsSrc), f=makeShader(gl.FRAGMENT_SHADER,fsSrc);
  if(!v||!f) return null;
  var p=gl.createProgram(); gl.attachShader(p,v); gl.attachShader(p,f); gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)){ console.error(gl.getProgramInfoLog(p)); return null; }
  return p;
}
function uploadTexture(img){
  if(!gl) return;
  if(!tex) tex=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
}

/* ---------- mesh ---------- */
function buildMesh(){
  rows=Math.max(6,Math.round(density));
  cols=Math.max(4,Math.round(density*imgW/imgH));
  var vx=cols+1, vy=rows+1;
  vertCount=vx*vy;
  uvArr=new Float32Array(vertCount*2);
  posArr=new Float32Array(vertCount*2);
  var i=0;
  for(var iy=0;iy<vy;iy++){
    for(var ix=0;ix<vx;ix++){
      uvArr[i*2]=ix/cols; uvArr[i*2+1]=iy/rows; i++;
    }
  }
  // indices
  var tris=[];
  for(var y=0;y<rows;y++){
    for(var x=0;x<cols;x++){
      var a=y*vx+x, b=a+1, c=a+vx, d=c+1;
      tris.push(a,c,b, b,c,d);
    }
  }
  idxArr=new Uint16Array(tris); idxCount=tris.length;
  if(gl){
    gl.bindBuffer(gl.ARRAY_BUFFER,uvBuf); gl.bufferData(gl.ARRAY_BUFFER,uvArr,gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,idxBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,idxArr,gl.STATIC_DRAW);
  }
}

/* ---------- fit (image px -> stage css px) ---------- */
function recomputeFit(){
  var r=$("stage").getBoundingClientRect();
  stageW=r.width; stageH=r.height;
  var rad=G.rotation*Math.PI/180; rotCos=Math.cos(rad); rotSin=Math.sin(rad);
  var ac=Math.abs(rotCos), as=Math.abs(rotSin);
  // half-extents of the rotated image rectangle, so the whole figure stays framed at any angle
  var halfW=(ac*imgW+as*imgH)/2, halfH=(as*imgW+ac*imgH)/2;
  var pad=0.9;
  var base=Math.min(stageW*pad/(2*halfW), stageH*pad/(2*halfH));
  fit.scale=base*G.size;
}
// image space (0..imgW,0..imgH) -> stage css px, centered, with flip + rotation
function toScreen(px,py){
  var x=px-imgW/2, y=py-imgH/2;
  if(G.flipH) x=-x;
  var rx=x*rotCos-y*rotSin, ry=x*rotSin+y*rotCos;
  var sx=stageW/2+rx*fit.scale, sy=stageH/2+ry*fit.scale+G.voffset*stageH;
  return [stageW/2+(sx-stageW/2)*VIEW.z+VIEW.x, stageH/2+(sy-stageH/2)*VIEW.z+VIEW.y];   // v2.3 pinch-zoom / pan
}
function toImage(sx,sy){
  sx=(sx-VIEW.x-stageW/2)/VIEW.z+stageW/2; sy=(sy-VIEW.y-stageH/2)/VIEW.z+stageH/2;          // undo zoom / pan first
  var rx=(sx-stageW/2)/fit.scale, ry=(sy-stageH/2-G.voffset*stageH)/fit.scale;
  var x=rx*rotCos+ry*rotSin, y=-rx*rotSin+ry*rotCos; // inverse rotation
  if(G.flipH) x=-x;
  return [x+imgW/2, y+imgH/2];
}

