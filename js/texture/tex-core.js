/* Living Scene · texture/tex-core.js
   Textures workspace — shared building blocks:
   - the settings list (same ids/ranges/defaults as Local Texture Lab v0.4, so old project JSON loads)
   - photo prep on canvas: resample + seamless (offset blend / mirror), copied from the Lab unchanged
   - the background worker client (falls back to the page if a worker can't start)
   - real browser capability checks: largest canvas this device can make, WebP encoding
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

/* ---------- settings (ids match Texture Lab v0.4) ---------- */
var TX_DEFAULTS={
  seed:3187, baseScale:5, baseStrength:65, rockScale:11, rockStrength:48, detailScale:42, detailStrength:24,
  tileBlend:10, heightContrast:125, largeForm:62, imageDetail:35, heightLow:4, heightHigh:96,
  normalStrength:125, roughness:78, roughVariation:22, aoStrength:55, aoRadius:4,
  shapeSharpness:75, patternStretch:5, reliefDepth:100, grainDensity:135, grainAmount:52, microSharpness:72,
  colorContrast:120, colorVariation:45, colorDetail:65,
  seamless:true, seamMethod:"offset", invertHeight:false, normalY:true,
  resolution:"512", customResolution:2048, previewLimit:"1024", masterLimit:"2048",
  lowColor:"#5b4634", midColor:"#89705a", highColor:"#a69b8d",
  materialPattern:"granular", patternDirection:"vertical", procName:"forest-soil", syncBatch:true,
  // v2.9.1 · 🌊 water (Living Scene only; Texture Lab ignores these)
  waterLayers:3, waveHeight:55, waveLength:25, waveDirection:30, waveSpread:70, waveCrest:30, waveWarp:55,
  rippleDensity:24, rippleStrength:45, flowSpeed:35, waterClear:35, foamAmount:15, loopSeconds:6,
  waterDeep:"#0b3550", waterShallow:"#2f8fa8", waterFoam:"#e8f4f6", waterNet:0, netScale:6,
  waterReflect:false, waterRefract:false, waterCaustics:false
};
// slider ranges (min, max, step) — same as the Lab
var TX_RANGES={
  seed:[1,9999,1], baseScale:[2,20,.5], baseStrength:[0,100,1], rockScale:[3,40,.5], rockStrength:[0,100,1],
  detailScale:[10,100,1], detailStrength:[0,100,1], tileBlend:[0,30,1], heightContrast:[20,250,1], largeForm:[0,100,1],
  imageDetail:[0,100,1], heightLow:[0,100,1], heightHigh:[1,100,1], normalStrength:[10,400,1], roughness:[0,100,1],
  roughVariation:[0,100,1], aoStrength:[0,100,1], aoRadius:[1,12,1], shapeSharpness:[0,100,1], patternStretch:[1,12,1],
  reliefDepth:[0,200,1], grainDensity:[12,512,1], grainAmount:[0,100,1], microSharpness:[0,100,1],
  colorContrast:[0,200,1], colorVariation:[0,100,1], colorDetail:[0,100,1],
  waterLayers:[1,4,1], waveHeight:[0,100,1], waveLength:[4,100,1], waveDirection:[0,359,1], waveSpread:[0,180,1], waveCrest:[0,100,1], waveWarp:[0,100,1],
  rippleDensity:[4,96,1], rippleStrength:[0,100,1], waterNet:[0,100,1], netScale:[2,24,1], flowSpeed:[0,100,1], waterClear:[0,95,1], foamAmount:[0,100,1], loopSeconds:[2,20,1]
};
var TX_BOOL=["seamless","invertHeight","normalY","syncBatch","waterReflect","waterRefract","waterCaustics"];
// settings that belong to one photo in a batch (Lab: conversionSettingIds)
var TX_CONVERT_KEYS=["seamless","tileBlend","heightContrast","largeForm","imageDetail","invertHeight",
  "heightLow","heightHigh","normalStrength","normalY","roughness","roughVariation",
  "aoStrength","aoRadius","resolution","customResolution","previewLimit","masterLimit","seamMethod"];
// tidy a settings object: numbers as numbers, booleans as booleans, unknown keys dropped
function txClean(src){
  var S={};
  Object.keys(TX_DEFAULTS).forEach(function(k){
    var v=(src && src[k]!==undefined)?src[k]:TX_DEFAULTS[k];
    if(TX_BOOL.indexOf(k)>=0) v=(v===true||v==="true"||v===1);
    else if(TX_RANGES[k]||k==="customResolution") v=Number(v);
    else v=String(v);
    S[k]=v;
  });
  return S;
}

/* ---------- sizes (preview / calculation / export are independent) ---------- */
function txExportSize(S){
  var raw=S.resolution==="custom"?Number(S.customResolution):Number(S.resolution);
  return Math.max(64,Math.min(8192,Math.round(isFinite(raw)&&raw>0?raw:512)));
}
function txPreviewSize(S){ return Math.min(txExportSize(S),Number(S.previewLimit)||1024); }
function txMasterSize(S,size){ if(size===undefined) size=txExportSize(S); return Math.min(size,Number(S.masterLimit)||2048); }

/* ---------- canvas helpers (from the Lab) ---------- */
var txClamp=function(v,a,b){ if(a===undefined)a=0; if(b===undefined)b=1; return Math.max(a,Math.min(b,v)); };
var txSmooth=function(t){ return t*t*(3-2*t); };
function txCanvas(size,h){ var c=document.createElement("canvas"); c.width=size; c.height=h||size; return c; }
function txRelease(c){ if(c){ c.width=1; c.height=1; } }
function txCopy(src){ var c=txCanvas(src.width); c.getContext("2d").drawImage(src,0,0); return c; }
function txFromRGBA(rgba,size){
  var c=txCanvas(size), x=c.getContext("2d"), id=x.createImageData(size,size);
  id.data.set(rgba); x.putImageData(id,0,0); return c;
}
function txRGBA(c){ return c.getContext("2d",{willReadFrequently:true}).getImageData(0,0,c.width,c.height).data; }
// cover-fit a picture into a square (centre crop), high quality
function txResample(img,size){
  var c=txCanvas(size), ctx=c.getContext("2d");
  ctx.imageSmoothingEnabled=true; ctx.imageSmoothingQuality="high";
  var sw=img.naturalWidth||img.width, sh=img.naturalHeight||img.height;
  var s=Math.max(size/sw,size/sh), dw=sw*s, dh=sh*s;
  ctx.drawImage(img,(size-dw)/2,(size-dh)/2,dw,dh);
  return c;
}
function txMirrorSeamless(src,percent){
  if(percent<=0) return txCopy(src);
  var w=src.width, h=src.height, ctx=src.getContext("2d",{willReadFrequently:true});
  var data=ctx.getImageData(0,0,w,h), out=new ImageData(new Uint8ClampedArray(data.data),w,h);
  var p=data.data, q=out.data, x, y, k, i, j, t, avg;
  var bx=Math.max(1,Math.floor(w*percent/100)), by=Math.max(1,Math.floor(h*percent/100));
  var idx=function(x,y){ return (y*w+x)*4; }, lerp=function(a,b,t){ return a+(b-a)*t; };
  for(y=0;y<h;y++){
    for(x=0;x<bx;x++){
      t=(bx-x)/bx*.5;
      var xr=w-1-x; i=idx(x,y); j=idx(xr,y);
      for(k=0;k<3;k++){ avg=(p[i+k]+p[j+k])*.5; q[i+k]=lerp(p[i+k],avg,t*2); q[j+k]=lerp(p[j+k],avg,t*2); }
    }
  }
  var temp=new Uint8ClampedArray(q);
  for(y=0;y<by;y++){
    t=(by-y)/by*.5; var yr=h-1-y;
    for(x=0;x<w;x++){
      i=idx(x,y); j=idx(x,yr);
      for(k=0;k<3;k++){ avg=(temp[i+k]+temp[j+k])*.5; q[i+k]=lerp(temp[i+k],avg,t*2); q[j+k]=lerp(temp[j+k],avg,t*2); }
    }
  }
  for(i=3;i<q.length;i+=4) q[i]=255;
  var c=txCanvas(w,h); c.getContext("2d").putImageData(out,0,0); return c;
}
// roll the picture half a tile, then feather an un-flipped patch over each seam (no mirroring)
function txOffsetAxis(src,percent,vertical){
  var size=src.width, split=Math.floor(size/2), join=size-split;
  var band=Math.max(2,Math.min(Math.floor(size*.30),Math.round(size*percent/100)));
  var out=txCanvas(size), ctx=out.getContext("2d");
  if(vertical){
    ctx.drawImage(src,0,split,size,size-split,0,0,size,size-split);
    ctx.drawImage(src,0,0,size,split,0,join,size,split);
  }else{
    ctx.drawImage(src,split,0,size-split,size,0,0,size-split,size);
    ctx.drawImage(src,0,0,split,size,join,0,split,size);
  }
  var start=join-band, len=2*band, patch=document.createElement("canvas");
  patch.width=vertical?size:len; patch.height=vertical?len:size;
  var p=patch.getContext("2d");
  if(vertical) p.drawImage(src,0,start,size,len,0,0,size,len);
  else p.drawImage(src,start,0,len,size,0,0,len,size);
  var g=vertical?p.createLinearGradient(0,0,0,len):p.createLinearGradient(0,0,len,0);
  for(var i=0;i<=32;i++){ var t=i/32, m=txClamp((.5-Math.abs(t-.5))/.36); g.addColorStop(t,"rgba(0,0,0,"+txSmooth(m)+")"); }
  p.globalCompositeOperation="destination-in"; p.fillStyle=g; p.fillRect(0,0,patch.width,patch.height);
  ctx.drawImage(patch,vertical?0:start,vertical?start:0);
  txRelease(patch); return out;
}
function txMakeSeamless(src,percent,S){
  if(percent<=0) return txCopy(src);
  if(S.seamMethod==="mirror") return txMirrorSeamless(src,percent);
  var x=txOffsetAxis(src,percent,false), y=txOffsetAxis(x,percent,true);
  txRelease(x); return y;
}
// the prepared square base for a photo (Lab: materialBase)
function txMaterialBase(img,size,S){
  var base=txResample(img,size);
  if(S.seamless && Number(S.tileBlend)>0){ var next=txMakeSeamless(base,Number(S.tileBlend),S); txRelease(base); base=next; }
  return base;
}

/* ---------- background worker client ---------- */
var TxWork={
  w:null, seq:0, waiting:{}, failed:false,
  start:function(){
    if(this.w||this.failed) return;
    try{
      this.w=new Worker("js/texture/tex-worker.js");
      var self=this;
      this.w.onmessage=function(e){ var d=e.data, cb=self.waiting[d.id]; if(!cb) return; delete self.waiting[d.id]; d.ok?cb.res(d.out):cb.rej(new Error(d.error)); };
      this.w.onerror=function(e){ console.warn("Texture worker failed, using the page instead",e); self.failed=true; self.w=null;
        Object.keys(self.waiting).forEach(function(k){ self.waiting[k].rej(new Error("worker stopped")); }); self.waiting={}; };
    }catch(e){ this.failed=true; this.w=null; }
  },
  // job: {mode, size, S, rgba?, maps} or {kind:"master"|"map"|"free", ...}; resolves with typed arrays
  local:{},
  run:function(job){
    this.start();
    var self=this;
    if(!this.w){
      // fallback: same engine on the page (slower UI, same pixels)
      return new Promise(function(res,rej){ setTimeout(function(){ try{ res(TexEngine.handle(job,self.local)); }catch(e){ rej(e); } },0); });
    }
    var id=++this.seq;
    return new Promise(function(res,rej){
      self.waiting[id]={res:res,rej:rej};
      var msg=Object.assign({id:id},job), transfer=job.rgba?[job.rgba.buffer]:[];
      self.w.postMessage(msg,transfer);
    });
  },
  // stop everything in flight (used when settings change mid-render)
  restart:function(){
    if(this.w){ this.w.terminate(); this.w=null; }
    var W=this.waiting; this.waiting={};
    Object.keys(W).forEach(function(k){ W[k].rej(new Error("cancelled")); });
  }
};

/* ---------- what this browser can really do (tested, not guessed from phone vs PC) ---------- */
var TxCaps={
  _canvas:{}, _webp:null,
  // can this device make (and read back) an n×n canvas?
  canvas:function(n){
    if(this._canvas[n]!==undefined) return this._canvas[n];
    var ok=false, c=null;
    try{
      c=document.createElement("canvas"); c.width=n; c.height=n;
      var x=c.getContext("2d");
      if(x){ x.fillStyle="#ff0000"; x.fillRect(n-1,n-1,1,1); var d=x.getImageData(n-1,n-1,1,1).data; ok=(d[0]===255 && d[3]===255); }
    }catch(e){ ok=false; }
    if(c){ c.width=1; c.height=1; }
    this._canvas[n]=ok; return ok;
  },
  // largest square up to `want` that works here (checks a few steps down)
  maxCanvas:function(want){
    var steps=[8192,6144,4096,3072,2048,1536,1024,512];
    if(this.canvas(want)) return want;
    for(var i=0;i<steps.length;i++) if(steps[i]<want && this.canvas(steps[i])) return steps[i];
    return 256;
  },
  webp:function(){
    if(this._webp!==null) return this._webp;
    try{ var c=document.createElement("canvas"); c.width=c.height=2; this._webp=c.toDataURL("image/webp").indexOf("data:image/webp")===0; }
    catch(e){ this._webp=false; }
    return this._webp;
  }
};

/* ---------- small helpers ---------- */
function txStem(name){ return String(name||"texture").replace(/\.[^.]+$/,"").replace(/[\\/:*?"<>|]+/g,"_").trim()||"texture"; }
function txPause(){ return new Promise(function(r){ setTimeout(r,0); }); }
function txBlob(canvas,format){
  var mime=format==="webp"?"image/webp":"image/png";
  return new Promise(function(res,rej){
    try{ canvas.toBlob(function(b){
      if(!b) return rej(new Error("This browser couldn't make the image. Try a smaller size."));
      if(b.type!==mime) return rej(new Error("This browser can't save "+mime+"."));
      res(b);
    },mime,format==="webp"?.93:undefined); }catch(e){ rej(e); }
  });
}
