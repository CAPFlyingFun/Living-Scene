/* Living Scene · water.js  (v2.9.1)
   🌊 Moving water in Animate, made from the same description as the still maps in 🪨 Textures
   (TexEngine.waterSpec), so the live water and the exported maps always match.

   Each frame the GPU works out:
     · the wave layers (time-based, each heading its own way, crests bent by the "natural variation" field)
     · two ripple layers: the ripple-only normal map scrolling in two directions (UV scrolling)
     · colour (deep → shallow), foam on the crests, transparency
     · optional extras: ✨ reflections, 🔍 refraction (a sandy bottom seen through the water), ☀️ caustics
   Looping: every wave moves a whole number of wavelengths and every ripple layer a whole number
   of tiles per loop (Loop length), so an export of that length (or a multiple) joins up exactly.

   Used by:  stage3d.js (3D floor / model / part: RSWater.patch)   and   the 2D background (RSWaterBG).
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

var RSWater=(function(){
  var GLSL=[
    "uniform vec4 uWL[4];",            // per layer: kx, ky, amplitude, phase
    "uniform vec4 uWM;",               // per layer: whole wavelengths per loop
    "uniform float uWT, uWLoop, uWCrest, uWBend, uWHeight, uWFoam, uWClear, uWRefl, uWRefr, uWCaus, uWGrad, uWRipN, uWFlipY;",
    "uniform vec2 uWS1, uWS2;",        // ripple scroll: whole tiles per loop
    "uniform sampler2D uWarp;",        // natural variation field (RG)
    "uniform sampler2D uWRip;",        // ripple-only normal map
    "uniform sampler2D uWNet;",        // v2.9.5 · 🏊 light net (pool caustics), grey
    "uniform float uWNetA, uWMoving;",
    "uniform vec3 uWDeep, uWShallow, uWFoamC, uWSky, uWBed0, uWBed1;",
    "float wLayer(int i){ return i==0?uWM.x:(i==1?uWM.y:(i==2?uWM.z:uWM.w)); }",
    // x = height 0..1, yz = slope per tile
    "vec3 waterWaves(vec2 uv){",
    "  vec2 wp=texture2D(uWarp,uv).rg-0.5;",
    "  float h=0.0, sum=0.0; vec2 g=vec2(0.0); float p=1.0+uWCrest*2.2;",
    "  for(int i=0;i<4;i++){",
    "    vec4 L=uWL[i]; if(L.z<=0.0) continue;",
    "    float w=(i==1||i==3)?wp.y:wp.x;",
    "    float x=6.2831853*(L.x*uv.x+L.y*uv.y)+L.w-6.2831853*wLayer(i)*uWT/uWLoop+uWBend*w;",
    "    float s=max(0.5+0.5*sin(x),1e-4);",
    "    h+=L.z*pow(s,p); sum+=L.z;",
    "    g+=L.z*p*pow(s,p-1.0)*0.5*cos(x)*6.2831853*vec2(L.x,L.y);",
    "  }",
    "  return vec3(h/max(sum,1e-4), g/max(sum,1e-4));",
    "}",
    // everything about the surface at uv: colour, alpha, tangent-space normal, extra light (caustics)
    "struct WaterOut { vec3 col; float a; vec3 n; vec3 glow; float foam; };",
    "WaterOut waterSurface(vec2 uv){",
    "  WaterOut o; float ph=uWT/uWLoop;",
    "  vec3 W=waterWaves(uv);",
    "  vec3 r1=texture2D(uWRip,uv+uWS1*ph).xyz*2.0-1.0;",
    "  vec3 r2=texture2D(uWRip,uv*2.0+uWS2*ph).xyz*2.0-1.0;",
    "  r1.y*=uWFlipY; r2.y*=uWFlipY;",
    "  vec2 rip=r1.xy+r2.xy*0.6;",
    "  o.n=normalize(vec3(W.yz*uWGrad*uWHeight+rip*uWRipN,1.0));",
    // the light net: two copies drifting a whole number of tiles per loop (one copy when still)
    "  float net=0.0;",
    "  if(uWNetA>0.0){",
    "    float n1=texture2D(uWNet,uv+uWS1*ph+o.n.xy*0.015).r;",
    "    float n2=texture2D(uWNet,uv+vec2(0.37,0.61)-uWS2*ph+o.n.xy*0.015).r;",
    "    net=clamp(max(n1,n2*0.85*uWMoving)*uWNetA,0.0,1.0);",
    "  }",
    "  float hh=clamp(0.5+(W.x-0.5)*uWHeight*1.6+rip.x*0.08,0.0,1.0);",
    "  vec3 col=mix(uWDeep,uWShallow,smoothstep(0.2,0.9,hh+net*0.22));",
    "  float foam=uWFoam>0.0?smoothstep(0.86-uWFoam*0.42,1.0-uWFoam*0.12,W.x+(length(rip)-0.3)*0.25)*min(1.0,uWFoam*2.2):0.0;",
    "  float caus=pow(clamp(1.0-abs(r1.x+r2.y)*1.7,0.0,1.0),7.0)*uWCaus;",
    "  o.glow=uWShallow*caus*0.45;",
    "  col=mix(col,mix(uWShallow,vec3(1.0),0.45),net);",
    "  o.glow+=uWShallow*net*0.18;",
    "  if(uWRefr>0.5){",
    "    vec2 buv=uv*1.3+o.n.xy*0.05;",
    "    float b=texture2D(uWRip,buv).z;",
    "    vec3 bed=mix(uWBed0,uWBed1,b)*mix(vec3(1.0),uWShallow*1.8,0.5)*(1.0+caus*1.5);",
    "    col=mix(col,bed,uWClear*0.75);",
    "    o.a=1.0;",
    "  } else o.a=1.0-uWClear*(1.0-foam);",
    "  o.col=mix(col,uWFoamC,foam);",
    "  o.foam=foam;",
    "  return o;",
    "}"
  ].join("\n");

  function hexLin(hex,THREE){ var c=new THREE.Color(hex); return c; }   // three converts sRGB hex to working space
  function rgb(hex){ var n=parseInt(String(hex).slice(1),16); return [((n>>16)&255)/255,((n>>8)&255)/255,(n&255)/255]; }
  function toLin(v){ return v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4); }

  // the natural-variation field as a small tiling picture (R = field A, G = field B)
  var _warpCache={};
  function warpCanvas(S){
    var key=S.seed+"";
    if(_warpCache[key]) return _warpCache[key];
    var n=64, f=TexEngine.waterWarpField(S,n), c=document.createElement("canvas"); c.width=c.height=n;
    var x=c.getContext("2d"), id=x.createImageData(n,n);
    for(var i=0;i<n*n;i++){ id.data[i*4]=Math.round((f[i*2]+.5)*255); id.data[i*4+1]=Math.round((f[i*2+1]+.5)*255); id.data[i*4+3]=255; }
    x.putImageData(id,0,0); _warpCache[key]=c; return c;
  }

  // v2.9.5: the light net as a small tiling grey picture (made once per look)
  var _netCache={};
  function netCanvas(S){
    var key=JSON.stringify([S.seed,S.netScale,S.waterNet]);
    if(_netCache[key]) return _netCache[key];
    var n=512, g=TexEngine.generateProcedural(n,Object.assign({},S,{materialPattern:"water",_part:"net"}));
    var c=document.createElement("canvas"); c.width=c.height=n;
    var x=c.getContext("2d"), id=x.createImageData(n,n); id.data.set(g.rgba); x.putImageData(id,0,0);
    _netCache={}; _netCache[key]=c; return c;
  }
  // the uniform values for a set of water settings S (from 🪨 Textures)
  function values(S){
    var W=TexEngine.waterSpec(S), L=[], M=[0,0,0,0];
    for(var i=0;i<4;i++){
      var l=W.layers[i];
      L.push(l?[l.kx,l.ky,l.amp,l.phase]:[0,0,0,0]);
      if(l) M[i]=l.m;
    }
    var base=Math.max(1,Math.round(100/Math.max(1,Number(S.waveLength))));
    var ns=Number(S.normalStrength)/100;
    return {W:W, L:L, M:M, loop:W.loop, crest:W.crest, bend:W.warp*16, height:W.height, foam:W.foam, clear:W.clear,
      refl:W.reflect?1:0, refr:W.refract?1:0, caus:W.caustics?1:0,
      grad:ns*0.11/base, ripN:ns*0.55, flipY:S.normalY?1:-1,
      s1:W.scroll1, s2:W.scroll2, net:W.net, moving:W.moving?1:0, deep:S.waterDeep, shallow:S.waterShallow, foamC:S.waterFoam, sky:"#9fc6df"};
  }

  /* ---------- 3D: turn a MeshStandardMaterial into live water ----------
     opts.displace: raise the surface with the waves (the floor plane); off for models (light only).
     Returns {uniforms, set(t)}; call set(seconds) each frame. */
  function patch(THREE, mat, S, ripTex, opts){
    var v=values(S);
    var warp=new THREE.CanvasTexture(warpCanvas(S)); warp.wrapS=warp.wrapT=THREE.RepeatWrapping;
    var netT=new THREE.CanvasTexture(v.net>0?netCanvas(S):(function(){ var c=document.createElement("canvas"); c.width=c.height=2; return c; })());
    netT.wrapS=netT.wrapT=THREE.RepeatWrapping;
    var U={
      uWL:{value:v.L.map(function(a){ return new THREE.Vector4(a[0],a[1],a[2],a[3]); })},
      uWM:{value:new THREE.Vector4(v.M[0],v.M[1],v.M[2],v.M[3])},
      uWT:{value:0}, uWLoop:{value:v.loop}, uWCrest:{value:v.crest}, uWBend:{value:v.bend}, uWHeight:{value:v.height},
      uWFoam:{value:v.foam}, uWClear:{value:v.clear}, uWRefl:{value:v.refl}, uWRefr:{value:v.refr}, uWCaus:{value:v.caus},
      uWGrad:{value:v.grad}, uWRipN:{value:v.ripN}, uWFlipY:{value:v.flipY},
      uWS1:{value:new THREE.Vector2(v.s1[0],v.s1[1])}, uWS2:{value:new THREE.Vector2(v.s2[0],v.s2[1])},
      uWarp:{value:warp}, uWRip:{value:ripTex}, uWNet:{value:netT}, uWNetA:{value:v.net}, uWMoving:{value:v.moving},
      uWDeep:{value:new THREE.Color(v.deep)}, uWShallow:{value:new THREE.Color(v.shallow)}, uWFoamC:{value:new THREE.Color(v.foamC)},
      uWSky:{value:new THREE.Color(v.sky)}, uWDisp:{value:opts&&opts.displace?opts.displace:0},
      uWBed0:{value:new THREE.Color("#4a3e2a")}, uWBed1:{value:new THREE.Color("#7a6a4a")}
    };
    mat.transparent=!v.refr && v.clear>0.001;
    mat.premultipliedAlpha=true;      // the 3D canvas is see-through: see-through water must be blended this way or it washes out
    mat.depthWrite=true;
    mat.onBeforeCompile=function(sh){
      Object.assign(sh.uniforms,U);
      sh.vertexShader=sh.vertexShader
        .replace("#include <common>","#include <common>\n"+GLSL+"\nuniform float uWDisp;")
        .replace("#include <begin_vertex>","#include <begin_vertex>\n#ifdef USE_MAP\n if(uWDisp>0.0){ vec3 wv=waterWaves(vMapUv); transformed+=objectNormal*(wv.x-0.5)*uWHeight*uWDisp; }\n#endif");
      sh.fragmentShader=sh.fragmentShader
        .replace("#include <common>","#include <common>\n"+GLSL+"\nWaterOut gWater;")
        .replace("#include <map_fragment>","#ifdef USE_MAP\n gWater=waterSurface(vMapUv);\n diffuseColor.rgb=gWater.col; diffuseColor.a*=gWater.a;\n#endif")
        .replace("#include <normal_fragment_maps>","#ifdef USE_NORMALMAP_TANGENTSPACE\n vec3 mapN=gWater.n; mapN.xy*=normalScale; normal=normalize(tbn*mapN);\n#endif")
        .replace("#include <lights_fragment_end>","#include <lights_fragment_end>\n{ float fres=pow(1.0-clamp(dot(normalize(vViewPosition),normal),0.0,1.0),3.0);\n totalEmissiveRadiance+=uWSky*min(fres,0.85)*0.55*uWRefl*(1.0-gWater.foam);\n totalEmissiveRadiance+=gWater.glow; }");
    };
    mat.customProgramCacheKey=function(){ return "rs-water-"+(opts&&opts.displace?"d":"n"); };
    mat.needsUpdate=true;
    return {uniforms:U, loop:v.W.moving?v.loop:0, set:function(t){ U.uWT.value=t%v.loop; }, dispose:function(){ warp.dispose(); netT.dispose(); }};
  }

  return {GLSL:GLSL, values:values, warpCanvas:warpCanvas, netCanvas:netCanvas, patch:patch, rgb:rgb, toLin:toLin};
})();

/* ================= 2D: a live water background (tiled) =================
   A small WebGL canvas inside the stage background. Draws every frame while Animate (2D) is showing,
   and on demand for exports (RSWaterBG.renderAt). */
var RSWaterBG=(function(){
  var cv=null, gl=null, prog=null, U={}, texRip=null, texWarp=null, texNet=null, on=false, S=null, v=null, tile=256, ripURL=null;
  var VS="attribute vec2 p; void main(){ gl_Position=vec4(p,0.0,1.0); }";
  var FS="precision highp float;\n"+RSWater.GLSL+
    "\nuniform vec2 uRes; uniform float uTile;\n"+
    "void main(){\n"+
    "  vec2 px=vec2(gl_FragCoord.x, uRes.y-gl_FragCoord.y);\n"+
    "  WaterOut o=waterSurface(px/uTile);\n"+
    "  vec3 L=normalize(vec3(-0.45,0.55,0.75)), V=vec3(0.0,0.0,1.0), H=normalize(L+V);\n"+
    "  float dif=0.62+0.38*dot(o.n,L);\n"+
    "  float spec=pow(max(dot(o.n,H),0.0),70.0)*0.55;\n"+
    "  vec3 c=o.col*dif+spec*(1.0-o.foam)+o.glow;\n"+
    "  c+=uWSky*pow(1.0-o.n.z,1.5)*1.6*uWRefl;\n"+
    "  gl_FragColor=vec4(c,1.0);\n"+
    "}";
  function sh(type,src){ var s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s); if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
  function tex(img){
    var t=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
    var pot=(img.width&(img.width-1))===0 && (img.height&(img.height-1))===0;
    if(pot){ gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR); }
    else gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    var wrap=pot?gl.REPEAT:gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,wrap);
    return t;
  }
  function init(){
    if(gl) return true;
    cv=document.createElement("canvas"); cv.id="waterBg";
    cv.style.cssText="position:absolute;inset:0;width:100%;height:100%;display:none;";
    $("bg").appendChild(cv);
    gl=cv.getContext("webgl",{preserveDrawingBuffer:true,alpha:false,antialias:false});
    if(!gl) return false;
    prog=gl.createProgram(); gl.attachShader(prog,sh(gl.VERTEX_SHADER,VS)); gl.attachShader(prog,sh(gl.FRAGMENT_SHADER,FS)); gl.linkProgram(prog);
    if(!gl.getProgramParameter(prog,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    var b=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,b); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    var loc=gl.getAttribLocation(prog,"p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
    ["uWL","uWM","uWT","uWLoop","uWCrest","uWBend","uWHeight","uWFoam","uWClear","uWRefl","uWRefr","uWCaus","uWGrad","uWRipN","uWFlipY",
     "uWS1","uWS2","uWarp","uWRip","uWDeep","uWShallow","uWFoamC","uWSky","uWBed0","uWBed1","uWNet","uWNetA","uWMoving","uRes","uTile"].forEach(function(n){ U[n]=gl.getUniformLocation(prog,n); });
    return true;
  }
  function lin(hex){ var c=RSWater.rgb(hex); return [c[0],c[1],c[2]]; }   // plain canvas: no colour management, sRGB as is
  function upload(){
    gl.useProgram(prog);
    var L=[]; v.L.forEach(function(a){ L.push(a[0],a[1],a[2],a[3]); });
    gl.uniform4fv(U.uWL,new Float32Array(L)); gl.uniform4f(U.uWM,v.M[0],v.M[1],v.M[2],v.M[3]);
    gl.uniform1f(U.uWLoop,v.loop); gl.uniform1f(U.uWCrest,v.crest); gl.uniform1f(U.uWBend,v.bend); gl.uniform1f(U.uWHeight,v.height);
    gl.uniform1f(U.uWFoam,v.foam); gl.uniform1f(U.uWClear,v.clear); gl.uniform1f(U.uWRefl,v.refl); gl.uniform1f(U.uWRefr,v.refr); gl.uniform1f(U.uWCaus,v.caus);
    gl.uniform1f(U.uWGrad,v.grad*1.6); gl.uniform1f(U.uWRipN,v.ripN); gl.uniform1f(U.uWFlipY,v.flipY);
    gl.uniform2f(U.uWS1,v.s1[0],v.s1[1]); gl.uniform2f(U.uWS2,v.s2[0],v.s2[1]);
    gl.uniform3fv(U.uWDeep,lin(v.deep)); gl.uniform3fv(U.uWShallow,lin(v.shallow)); gl.uniform3fv(U.uWFoamC,lin(v.foamC)); gl.uniform3fv(U.uWSky,lin(v.sky));
    gl.uniform3fv(U.uWBed0,lin("#7a6a4c")); gl.uniform3fv(U.uWBed1,lin("#b8a47c"));
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,texWarp); gl.uniform1i(U.uWarp,0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,texRip); gl.uniform1i(U.uWRip,1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D,texNet); gl.uniform1i(U.uWNet,2);
    gl.uniform1f(U.uWNetA,v.net); gl.uniform1f(U.uWMoving,v.moving);
  }
  function draw(tSec,w,h,dpr){
    if(cv.width!==w||cv.height!==h){ cv.width=w; cv.height=h; }
    gl.viewport(0,0,w,h); gl.useProgram(prog);
    gl.uniform2f(U.uRes,w,h); gl.uniform1f(U.uTile,tile*dpr); gl.uniform1f(U.uWT,v.loop?tSec%v.loop:0);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
  var raf=0;
  function loop(now){
    raf=requestAnimationFrame(loop);
    if(!on || window.RS_exporting || window.RS_ws==="tex" || kind!=="2d") return;
    var dpr=Math.min(window.devicePixelRatio||1,2), r=$("bg").getBoundingClientRect();
    // the water is soft, so half resolution looks the same and costs a quarter
    var q=0.6, w=Math.max(2,Math.round(r.width*dpr*q)), h=Math.max(2,Math.round(r.height*dpr*q));
    draw(now/1000,w,h,dpr*q);
  }
  // start live water on the background. data: {S, rip (dataURL of the ripple-only normal map)}
  function start(data,size){
    if(!data||!data.S) return;
    try{ if(!init()) return; }catch(e){ console.warn("water background",e); return; }
    S=data.S; v=RSWater.values(S); ripURL=data.rip; if(size) tile=size;
    var img=new Image();
    img.onload=function(){
      if(texRip) gl.deleteTexture(texRip); if(texWarp) gl.deleteTexture(texWarp); if(texNet) gl.deleteTexture(texNet);
      texRip=tex(img); texWarp=tex(RSWater.warpCanvas(S));
      var nc=document.createElement("canvas"); nc.width=nc.height=2;
      texNet=tex(v.net>0?RSWater.netCanvas(S):nc); upload();
      on=true; cv.style.display="block";
      if(!raf) raf=requestAnimationFrame(loop);
    };
    img.src=data.rip;
    try{ localStorage.setItem("rs_bgwater",JSON.stringify({S:S,rip:data.rip})); }catch(e){}
  }
  function stop(){
    on=false; if(cv) cv.style.display="none";
    try{ localStorage.removeItem("rs_bgwater"); }catch(e){}
  }
  // one frame for the exporter, at stage size (CSS px × scale)
  function renderAt(tSec,cssW,cssH,scale){
    if(!on) return null;
    var w=Math.max(2,Math.round(cssW*scale)), h=Math.max(2,Math.round(cssH*scale));
    draw(tSec,w,h,scale);
    return cv;
  }
  function setTile(px){ tile=px; }
  // last session's water background (the app restored the picture already)
  try{
    var saved=JSON.parse(localStorage.getItem("rs_bgwater")||"null");
    if(saved && bgImg) setTimeout(function(){ start(saved,bgTileSize); },0);
  }catch(e){}
  return {start:start, stop:stop, renderAt:renderAt, setTile:setTile, active:function(){ return on; }, period:function(){ return on&&v&&v.W.moving?v.loop:0; }};
})();
