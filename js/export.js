/* Living Scene · export.js
   📤 Export the animation as GIF, MP4 video, sprite sheet (PNG + JSON), PNG frames (ZIP) or a PNG snapshot.
   Works for the 2D image and the 3D model, fully offline (encoders are bundled in /vendor).

   How it works
   - The live loop pauses (window.RS_exporting) and this file renders every frame itself, stepping the
     animation clock exactly 1/fps each time. So exports are perfectly smooth even on a slow phone,
     and the editing helpers (points, handles, gizmos, buttons) never appear.
   - Each frame is composited onto one canvas in the same order as the stage:
     background → image/model → particles → light tint (soft-light) → glow (screen) → vignette.
   - "Transparent" skips the background; tints are then masked to the figure so empty areas stay clear.
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

var EX={
  format:"gif", len:3, fps:15, size:"512", area:"stage", bg:"scene", atmo:true,
  busy:false, cancel:false, result:null
};
var EX_FORMATS=[["gif","GIF"],["mp4","Video (MP4)"],["sheet","Sprite sheet"],["frames","PNG frames (ZIP)"],["png","Snapshot (PNG)"]];
var EX_FPS=[12,15,24,30];
var EX_SIZES=[["256","256 px"],["512","512 px"],["720","720 px"],["1080","1080 px"],["full","Full"]];
var EX_AREAS=[["stage","Stage"],["square","Square"],["image","Fit image"]];
var EX_BGS=[["scene","Scene"],["transparent","Transparent"]];

/* ---------- panel ---------- */
function exPick(row,list,cur,fn){
  buildChips($(row),list.map(function(x){return x[1];}),(list.filter(function(x){return x[0]===cur;})[0]||list[0])[1],function(lbl){
    list.forEach(function(x){ if(x[1]===lbl) fn(x[0]); }); renderExport();
  });
}
function renderExport(){
  exPick("exFormat",EX_FORMATS,EX.format,function(v){ EX.format=v; });
  exPick("exFps",EX_FPS.map(function(f){return [f,f+" fps"];}),EX.fps,function(v){ EX.fps=v; });
  exPick("exSize",EX_SIZES,EX.size,function(v){ EX.size=v; });
  var areas=kind==="3d"?EX_AREAS.slice(0,2):EX_AREAS;
  if(kind==="3d" && EX.area==="image") EX.area="stage";
  exPick("exArea",areas,EX.area,function(v){ EX.area=v; });
  exPick("exBg",EX_BGS,EX.bg,function(v){ EX.bg=v; });
  $("exVal").textContent=(EX_FORMATS.filter(function(f){return f[0]===EX.format;})[0]||[0,""])[1];
  $("exTimed").style.display=EX.format==="png"?"none":"block";
  $("exLen").value=Math.round(EX.len*10); $("exLenN").textContent=EX.len.toFixed(1)+" s";
  $("exAtmo").setAttribute("aria-pressed",EX.atmo?"true":"false");
  var n=Math.max(1,Math.round(EX.len*EX.fps)), note="";
  if(EX.format==="gif") note=n+" frames. GIFs use 256 colors per frame."+(EX.bg==="transparent"?" Transparent GIFs have hard edges (no soft see-through).":"");
  else if(EX.format==="mp4") note=n+" frames."+(EX.bg==="transparent"?" MP4 can't be transparent, so the scene background is used.":"")+" Plays everywhere; desktop Chrome may save WebM.";
  else if(EX.format==="sheet") note=n+" frames in one grid PNG + a JSON with frame size, count and fps (for PocketForge, GameMaker…).";
  else if(EX.format==="frames") note=n+" separate PNGs in a ZIP.";
  else note="Saves the current frame as a PNG.";
  if(EX.bg==="transparent" && kind==="2d" && !exImageHasAlpha()) note+=" Your image has no see-through areas, so only the space around it will be transparent.";
  $("exNote").textContent=note;
}
$("exLen").addEventListener("input",function(){ EX.len=Math.max(0.1,(+this.value)/10); $("exLenN").textContent=EX.len.toFixed(1)+" s"; renderExport(); });
$("exAtmo").addEventListener("click",function(){ EX.atmo=!EX.atmo; renderExport(); });
window.addEventListener("rs-kind",function(){ renderExport(); });

/* does the loaded 2D image have see-through pixels? (sampled small, cached per image) */
var _exAlphaFor=null, _exAlpha=false;
function exImageHasAlpha(){
  if(typeof srcImage==="undefined" || !srcImage) return false;
  if(_exAlphaFor===srcImage) return _exAlpha;
  _exAlphaFor=srcImage; _exAlpha=false;
  try{
    var c=document.createElement("canvas"); c.width=c.height=64; var x=c.getContext("2d");
    x.drawImage(srcImage,0,0,64,64); var d=x.getImageData(0,0,64,64).data;
    for(var i=3;i<d.length;i+=4){ if(d[i]<245){ _exAlpha=true; break; } }
  }catch(e){}
  return _exAlpha;
}
// start on "Transparent" when the stage background is set to Transparent
function exDefaultBg(){ EX.bg=(bgKey==="checker" && !bgImg)?"transparent":"scene"; }

/* ---------- 🔁 loop helper: a length where every motion repeats together ---------- */
function exLoopPeriods(){
  var P=[], sp=Math.max(0.05,G.speed), w2p=function(w){ return w>0?2*Math.PI/w:0; };
  if(kind==="2d"){
    handles.forEach(function(h){
      if(h.type==="anchor") return;
      var w=1.7*sp*(h.freq||1);
      if(h.motion==="drift"){ [0.7,1.3,0.9,1.7].forEach(function(m){ P.push(w2p(w*m)); }); }
      else if(h.motion==="spin"){ var r=0.8*h.amp*G.intensity; if(r>0) P.push(2*Math.PI/(w*r)); }
      else if(h.motion==="path" && h.path){ P.push((h.pathMode==="loop"?1:2)*h.path.dur/(sp*(h.freq||1))); }
      else if(h.motion!=="pinned" && h.motion!=="shake") P.push(w2p(w));
      (h.ch||[]).forEach(function(c){ if(c.speed) P.push(w2p(1.7*sp*c.speed)); });
    });
    if(window.RSWaterBG && RSWaterBG.period()) P.push(RSWaterBG.period());   // v2.9.1: moving water loops too
    if(window.RSSkyBG && RSSkyBG.period()) P.push(RSSkyBG.period());         // v2.9.2: so does a live sky
  } else if(window.RS3D && window.RS3D.loopPeriods){ P=P.concat(window.RS3D.loopPeriods()); }
  var A={float:0.6,rock:0.8,breathe:0.7,bounce:2.4,sway:0.7,walk:3.2,turntable:0.6};   // whole-figure Action loops
  if(actLoop!=="none" && A[actLoop]) P.push(w2p(1.7*sp*A[actLoop]));
  return P.filter(function(p){ return p>0.05 && p<600; });
}
$("exLoop").addEventListener("click",function(){
  var P=exLoopPeriods(), hint=$("exLoopHint");
  if(!P.length){ hint.textContent="Nothing is moving yet. Add a motion first, or set a length by hand."; return; }
  var best=null, bestErr=1e9;
  for(var T=0.5;T<=20.0001;T+=0.01){
    var err=0;
    for(var i=0;i<P.length;i++){ var c=T/P[i]; if(c<0.97){ err=1e9; break; } var f=Math.abs(c-Math.round(c)); if(f>err) err=f; }
    if(err<0.02){ best=T; bestErr=err; break; }           // shortest length that loops cleanly
    if(err<bestErr){ bestErr=err; best=T; }
  }
  EX.len=Math.round(best*100)/100; renderExport();
  hint.textContent=bestErr<0.02?("✓ Loops cleanly at "+EX.len.toFixed(2)+" s."):("No perfect loop under 20 s. Closest is "+EX.len.toFixed(2)+" s. Making motion speeds simple multiples (×0.5, ×1, ×2) helps.");
});

/* ---------- drawing the CSS gradients we use, onto a canvas ---------- */
function exStops(parts){
  return parts.map(function(p){
    var m=p.trim().match(/^(.*?)\s+(-?[\d.]+)%$/);
    return m?{c:m[1].trim(),o:Math.max(0,Math.min(1,+m[2]/100))}:{c:p.trim(),o:null};
  });
}
function exSplitArgs(s){ var out=[],d=0,cur=""; for(var i=0;i<s.length;i++){ var ch=s[i]; if(ch==="(")d++; if(ch===")")d--; if(ch===","&&d===0){ out.push(cur); cur=""; } else cur+=ch; } out.push(cur); return out; }
function exFillGradient(x,css,w,h){
  if(!css) return;
  var m=css.match(/^(linear|radial)-gradient\((.*)\)$/); if(!m) return;
  var args=exSplitArgs(m[2]), g, stops;
  if(m[1]==="linear"){
    var ang=180, first=args[0].trim();
    if(/deg$/.test(first)){ ang=parseFloat(first); args.shift(); }
    var a=(ang-90)*Math.PI/180, L=Math.abs(w*Math.sin(ang*Math.PI/180))+Math.abs(h*Math.cos(ang*Math.PI/180));
    var cx=w/2, cy=h/2, dx=Math.cos(a)*L/2, dy=Math.sin(a)*L/2;
    g=x.createLinearGradient(cx-dx,cy-dy,cx+dx,cy+dy);
    stops=exStops(args);
    stops.forEach(function(s,i){ g.addColorStop(s.o!=null?s.o:i/(stops.length-1),s.c); });
    x.fillStyle=g; x.fillRect(0,0,w,h);
  } else {
    var sh=args[0].trim().match(/^([\d.]+)%\s+([\d.]+)%\s+at\s+([\d.\-]+)%\s+([\d.\-]+)%$/);
    if(!sh) return; args.shift();
    var rx=+sh[1]/100*w, ry=+sh[2]/100*h, px=+sh[3]/100*w, py=+sh[4]/100*h;
    x.save(); x.translate(px,py); x.scale(Math.max(1e-3,rx),Math.max(1e-3,ry));
    g=x.createRadialGradient(0,0,0,0,0,1);
    stops=exStops(args);
    stops.forEach(function(s,i){ g.addColorStop(s.o!=null?s.o:i/(stops.length-1),s.c); });
    x.fillStyle=g; x.fillRect(-px/Math.max(1e-3,rx),-py/Math.max(1e-3,ry),w/Math.max(1e-3,rx),h/Math.max(1e-3,ry));
    x.restore();
  }
}
var _exBgImg=null, _exBgSrc=null;
function exBgImage(){
  if(!bgImg) return null;
  if(_exBgSrc!==bgImg){ _exBgSrc=bgImg; _exBgImg=new Image(); _exBgImg.src=bgImg; }
  return (_exBgImg.complete && _exBgImg.naturalWidth)?_exBgImg:null;
}

/* ---------- one composited frame ---------- */
// crop = area of the stage (CSS px) to export
function exCrop(){
  var W=stageW, H=stageH;
  if(EX.area==="square"){ var s=Math.min(W,H); return {x:(W-s)/2,y:(H-s)/2,w:s,h:s}; }
  if(EX.area==="image" && kind==="2d"){
    var pts=[toScreen(0,0),toScreen(imgW,0),toScreen(0,imgH),toScreen(imgW,imgH)];
    var x0=Math.min.apply(null,pts.map(function(p){return p[0];})), x1=Math.max.apply(null,pts.map(function(p){return p[0];}));
    var y0=Math.min.apply(null,pts.map(function(p){return p[1];})), y1=Math.max.apply(null,pts.map(function(p){return p[1];}));
    var pad=0.06*Math.max(x1-x0,y1-y0);
    x0=Math.max(0,x0-pad); y0=Math.max(0,y0-pad); x1=Math.min(W,x1+pad); y1=Math.min(H,y1+pad);
    return {x:x0,y:y0,w:Math.max(8,x1-x0),h:Math.max(8,y1-y0)};
  }
  return {x:0,y:0,w:W,h:H};
}
// output pixel size for a crop
function exOutSize(crop){
  var dpr=Math.min(window.devicePixelRatio||1,2), w;
  w=(EX.size==="full")?crop.w*dpr:+EX.size;
  var h=w*crop.h/crop.w;
  // even numbers (video encoders need them)
  w=Math.max(2,Math.round(w/2)*2); h=Math.max(2,Math.round(h/2)*2);
  return {w:w,h:h};
}
var exOut=document.createElement("canvas"), exX=exOut.getContext("2d",{willReadFrequently:true});
var exTmp=document.createElement("canvas"), exTX=exTmp.getContext("2d");
// draws a full-stage layer (CSS px space) into the output, cropped + scaled
function exLayer(ctx,crop,out,drawFn){
  ctx.save();
  ctx.scale(out.w/crop.w,out.h/crop.h); ctx.translate(-crop.x,-crop.y);
  drawFn(ctx);
  ctx.restore();
}
function exComposite(src,crop,out,transparent){
  if(exOut.width!==out.w||exOut.height!==out.h){ exOut.width=out.w; exOut.height=out.h; exTmp.width=out.w; exTmp.height=out.h; }
  var x=exX; x.setTransform(1,0,0,1,0,0); x.globalCompositeOperation="source-over"; x.globalAlpha=1;
  x.clearRect(0,0,out.w,out.h);
  var W=stageW, H=stageH;
  // 1) background
  if(!transparent){
    var bi=exBgImage();
    exLayer(x,crop,out,function(c){
      c.fillStyle="#0a0b0e"; c.fillRect(0,0,W,H);
      var wbg=(kind==="2d" && window.RSWaterBG && RSWaterBG.active())?RSWaterBG.renderAt(exNowMs/1000,W,H,Math.max(1,out.w/crop.w)):null;
      if(!wbg && kind==="2d" && window.RSSkyBG && RSSkyBG.active()) wbg=RSSkyBG.renderAt(exNowMs/1000,W,H,Math.max(1,out.w/crop.w));   // v2.9.2: live sky
      if(wbg){ c.drawImage(wbg,0,0,W,H); }   // v2.9.1: live water background, this frame's moment
      else if(bi && bgTile){   // v2.9: tiled background, same tile size as on screen
        var ts=bgTileSize;
        for(var ty=0;ty<H;ty+=ts) for(var tx=0;tx<W;tx+=ts) c.drawImage(bi,tx,ty,ts,ts);
      }
      else if(bi){ var s=Math.max(W/bi.naturalWidth,H/bi.naturalHeight), iw=bi.naturalWidth*s, ih=bi.naturalHeight*s; c.drawImage(bi,(W-iw)/2,(H-ih)/2,iw,ih); }
      else if(bgKey!=="checker" && BGS[bgKey]) exFillGradient(c,BGS[bgKey].css,W,H);
    });
  }
  // 2) the image mesh or the 3D model (canvas pixels → stage CSS px)
  exLayer(x,crop,out,function(c){ c.drawImage(src,0,0,src.width,src.height,0,0,W,H); });
  if(EX.atmo){
    // 3) particles
    if(curFX!=="none") exLayer(x,crop,out,function(c){ c.drawImage(fxc,0,0,fxc.width,fxc.height,0,0,W,H); });
    // 4+5) light tint (soft-light) and glow (screen); in transparent mode they only touch the figure
    var layers=[];
    if(curTint && curTint.hue) layers.push([curTint.hue,"soft-light",1]);
    if(curTint && curTint.glow) layers.push([curTint.glow,"screen",parseFloat($("tintGlow").style.opacity||"1")||1]);
    if(vigOn) layers.push(["radial-gradient(120% 100% at 50% 42%,transparent 45%,rgba(0,0,0,.72) 100%)","source-over",1]);
    layers.forEach(function(L){
      if(transparent){
        // draw the effect on a copy, then keep only where the figure is
        exTX.setTransform(1,0,0,1,0,0); exTX.globalCompositeOperation="source-over"; exTX.clearRect(0,0,out.w,out.h);
        exTX.drawImage(exOut,0,0);
        exTX.globalCompositeOperation=L[1]; exTX.globalAlpha=L[2];
        exLayer(exTX,crop,out,function(c){ exFillGradient(c,L[0],W,H); });
        exTX.globalAlpha=1; exTX.globalCompositeOperation="destination-in"; exTX.drawImage(exOut,0,0);
        x.clearRect(0,0,out.w,out.h); x.drawImage(exTmp,0,0);
      } else {
        x.globalCompositeOperation=L[1]; x.globalAlpha=L[2];
        exLayer(x,crop,out,function(c){ exFillGradient(c,L[0],W,H); });
        x.globalCompositeOperation="source-over"; x.globalAlpha=1;
      }
    });
  }
  return exOut;
}

/* ---------- stepping the animation ---------- */
var exSaved=null;
function exBegin(){
  exSaved={tAcc:tAcc, mode:mode};
  window.RS_exporting=true;
  mode="play";                          // loops/actions run as in Play (without touching the buttons)
}
function exEnd(){
  if(!exSaved) return;
  tAcc=exSaved.tAcc; mode=exSaved.mode; exSaved=null;
  window.RS_exporting=false;
}
// renders frame i and returns the composited canvas
var exNowMs=0;   // v2.9.1: the frame's clock, for live water
function exRenderFrame(i,t0,fakeNow0,crop,out,transparent){
  var dt=1/EX.fps, t=t0+i*dt*G.speed*1.7, now=fakeNow0+i*1000/EX.fps;
  exNowMs=now;
  tAcc=t;
  renderScene(now,dt,t,true);
  var src=canvas;
  if(kind==="3d"){ if(!window.RS3D||!window.RS3D.renderAt) throw new Error("3D isn't ready yet"); src=window.RS3D.renderAt(t,dt,now,transparent); }
  return exComposite(src,crop,out,transparent);
}
function exYield(){ return new Promise(function(r){ setTimeout(r,0); }); }
function exProgress(p,txt){ $("exProg").classList.add("show"); $("exBar").style.width=Math.round(p*100)+"%"; $("exProgTxt").textContent=txt||Math.round(p*100)+"%"; }
function exVendor(path){ return import(new URL(path,document.baseURI).href); }
function exName(ext){
  var base=(kind==="3d"?($("m3Name").textContent||"model"):"living-scene").replace(/\.(glb|gltf)$/i,"").replace(/[^\w\- ]+/g,"").trim()||"living-scene";
  return base+" "+new Date().toISOString().slice(0,19).replace(/[T:]/g,"-")+"."+ext;
}
function canvasBlob(c,type,q){ return new Promise(function(res){ c.toBlob(function(b){ res(b); },type||"image/png",q); }); }

/* ---------- tiny ZIP writer (store only; PNGs are already compressed) ---------- */
var CRC_T=(function(){ var t=new Uint32Array(256); for(var n=0;n<256;n++){ var c=n; for(var k=0;k<8;k++) c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1); t[n]=c>>>0; } return t; })();
function crc32(u8){ var c=0xFFFFFFFF; for(var i=0;i<u8.length;i++) c=CRC_T[(c^u8[i])&0xFF]^(c>>>8); return (c^0xFFFFFFFF)>>>0; }
function makeZip(files){   // files: [{name, data:Uint8Array}]
  var parts=[], central=[], offset=0, enc=new TextEncoder();
  files.forEach(function(f){
    var nm=enc.encode(f.name), crc=crc32(f.data), sz=f.data.length;
    var lh=new DataView(new ArrayBuffer(30));
    lh.setUint32(0,0x04034b50,true); lh.setUint16(4,20,true); lh.setUint16(8,0,true);
    lh.setUint32(14,crc,true); lh.setUint32(18,sz,true); lh.setUint32(22,sz,true); lh.setUint16(26,nm.length,true);
    parts.push(new Uint8Array(lh.buffer),nm,f.data);
    var ch=new DataView(new ArrayBuffer(46));
    ch.setUint32(0,0x02014b50,true); ch.setUint16(4,20,true); ch.setUint16(6,20,true);
    ch.setUint32(16,crc,true); ch.setUint32(20,sz,true); ch.setUint32(24,sz,true); ch.setUint16(28,nm.length,true); ch.setUint32(42,offset,true);
    central.push(new Uint8Array(ch.buffer),nm);
    offset+=30+nm.length+sz;
  });
  var csize=central.reduce(function(a,b){return a+b.length;},0);
  var end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true); end.setUint16(8,files.length,true); end.setUint16(10,files.length,true);
  end.setUint32(12,csize,true); end.setUint32(16,offset,true);
  return new Blob(parts.concat(central,[new Uint8Array(end.buffer)]),{type:"application/zip"});
}

/* ---------- the exporters ---------- */
async function exportRun(){
  if(EX.busy) return;
  if(kind==="2d" && !(gl && texReady)){ $("exNote").textContent="Load an image first."; return; }
  if(kind==="3d" && !(window.RS3D && window.RS3D.hasModel && window.RS3D.hasModel())){ $("exNote").textContent="The 3D stage is still loading."; return; }
  EX.busy=true; EX.cancel=false; EX.result=null;
  $("exResult").classList.remove("show"); $("exGo").disabled=true;
  var crop=exCrop(), out=exOutSize(crop);
  var transparent=(EX.bg==="transparent" && EX.format!=="mp4");
  var n=EX.format==="png"?1:Math.max(1,Math.round(EX.len*EX.fps));
  var t0=tAcc, now0=performance.now();
  try{
    exBegin();
    if(EX.format==="png"){
      // snapshot of exactly what's on screen now (no time step)
      exNowMs=now0;
      renderScene(now0,0,t0,exSaved.mode==="play");
      var src=kind==="3d"?window.RS3D.renderAt(t0,0,now0,transparent):canvas;
      exComposite(src,crop,out,transparent);
      var pb=await canvasBlob(exOut);
      exDone([new File([pb],exName("png"),{type:"image/png"})],out,1);
    }
    else if(EX.format==="gif") await exportGIF(n,t0,now0,crop,out,transparent);
    else if(EX.format==="mp4") await exportMP4(n,t0,now0,crop,out);
    else if(EX.format==="sheet") await exportSheet(n,t0,now0,crop,out,transparent);
    else if(EX.format==="frames") await exportFrames(n,t0,now0,crop,out,transparent);
  }catch(err){
    console.error(err);
    if(!EX.cancel) $("exNote").textContent="Export failed: "+(err.message||err);
  }finally{
    exEnd(); EX.busy=false; $("exGo").disabled=false;
    $("exProg").classList.remove("show");
    if(EX.cancel) $("exNote").textContent="Export cancelled.";
  }
}

async function exportGIF(n,t0,now0,crop,out,transparent){
  var lib=await exVendor("vendor/gifenc/gifenc.esm.js");
  var enc=lib.GIFEncoder(), delay=Math.round(1000/EX.fps);
  for(var i=0;i<n;i++){
    if(EX.cancel) return;
    var c=exRenderFrame(i,t0,now0,crop,out,transparent);
    var data=exX.getImageData(0,0,out.w,out.h).data;
    var fmt=transparent?"rgba4444":"rgb565";
    var pal=lib.quantize(data,256,{format:fmt,oneBitAlpha:transparent?true:false,clearAlpha:transparent,clearAlphaThreshold:128});
    var idx=lib.applyPalette(data,pal,fmt);
    var opt={palette:pal,delay:delay};
    if(transparent){ var ti=pal.findIndex(function(p){ return p[3]===0; }); if(ti>=0){ opt.transparent=true; opt.transparentIndex=ti; } opt.dispose=2; }
    enc.writeFrame(idx,out.w,out.h,opt);
    exProgress((i+1)/n,"Frame "+(i+1)+" / "+n);
    await exYield();
  }
  enc.finish();
  exDone([new File([enc.bytes()],exName("gif"),{type:"image/gif"})],out,n);
}

async function exportMP4(n,t0,now0,crop,out){
  // best path: WebCodecs H.264 + mp4-muxer, frame by frame (iPhone iOS 16.4+, Chrome, Edge)
  var codec=null;
  if(typeof VideoEncoder!=="undefined"){
    var tries=["avc1.640028","avc1.4D0028","avc1.42E028","avc1.42E01F"];
    for(var k=0;k<tries.length;k++){
      try{ var s=await VideoEncoder.isConfigSupported({codec:tries[k],width:out.w,height:out.h,bitrate:8e6,framerate:EX.fps}); if(s&&s.supported){ codec=tries[k]; break; } }catch(e){}
    }
  }
  if(codec){
    var M=await exVendor("vendor/mp4-muxer/mp4-muxer.mjs");
    var muxer=new M.Muxer({target:new M.ArrayBufferTarget(),video:{codec:"avc",width:out.w,height:out.h,frameRate:EX.fps},fastStart:"in-memory"});
    var encErr=null;
    var encoder=new VideoEncoder({output:function(chunk,meta){ muxer.addVideoChunk(chunk,meta); },error:function(e){ encErr=e; }});
    encoder.configure({codec:codec,width:out.w,height:out.h,bitrate:Math.round(Math.min(12e6,out.w*out.h*EX.fps*0.12)),framerate:EX.fps});
    for(var i=0;i<n;i++){
      if(EX.cancel){ try{ encoder.close(); }catch(e){} return; }
      if(encErr) throw encErr;
      exRenderFrame(i,t0,now0,crop,out,false);
      var vf=new VideoFrame(exOut,{timestamp:Math.round(i*1e6/EX.fps),duration:Math.round(1e6/EX.fps)});
      encoder.encode(vf,{keyFrame:i%(EX.fps*2)===0}); vf.close();
      while(encoder.encodeQueueSize>4) await new Promise(function(r){ setTimeout(r,5); });
      exProgress((i+1)/n,"Frame "+(i+1)+" / "+n);
      await exYield();
    }
    await encoder.flush(); muxer.finalize();
    exDone([new File([muxer.target.buffer],exName("mp4"),{type:"video/mp4"})],out,n);
    return;
  }
  // fallback: record the canvas in real time (older browsers)
  if(!exOut.captureStream || typeof MediaRecorder==="undefined") throw new Error("this browser can't record video");
  exRenderFrame(0,t0,now0,crop,out,false);
  var type=["video/mp4;codecs=avc1","video/mp4","video/webm;codecs=vp9","video/webm"].filter(function(t){ return MediaRecorder.isTypeSupported(t); })[0]||"";
  var stream=exOut.captureStream(EX.fps), chunks=[];
  var rec=new MediaRecorder(stream,type?{mimeType:type,videoBitsPerSecond:8e6}:{});
  rec.ondataavailable=function(e){ if(e.data&&e.data.size) chunks.push(e.data); };
  var stopped=new Promise(function(r){ rec.onstop=r; });
  rec.start();
  var start=performance.now();
  for(var j=0;j<n;j++){
    if(EX.cancel) break;
    exRenderFrame(j,t0,now0,crop,out,false);
    exProgress((j+1)/n,"Recording "+(j+1)+" / "+n);
    var due=start+(j+1)*1000/EX.fps; await new Promise(function(r){ setTimeout(r,Math.max(0,due-performance.now())); });
  }
  rec.stop(); await stopped;
  if(EX.cancel) return;
  var mime=rec.mimeType||type||"video/webm", ext=/mp4/.test(mime)?"mp4":"webm";
  exDone([new File([new Blob(chunks,{type:mime})],exName(ext),{type:mime.split(";")[0]})],out,n);
}

async function exportSheet(n,t0,now0,crop,out,transparent){
  var cols=Math.ceil(Math.sqrt(n)), rows=Math.ceil(n/cols);
  // iPhones can't make canvases over ~16.7 million pixels: shrink frames if needed
  var fw=out.w, fh=out.h, MAXA=16000000, MAXS=16384;
  var k=Math.min(1,Math.sqrt(MAXA/(fw*cols*fh*rows)),MAXS/(fw*cols),MAXS/(fh*rows));
  if(k<1){ fw=Math.max(2,Math.floor(fw*k)); fh=Math.max(2,Math.floor(fh*k)); }
  var sheet=document.createElement("canvas"); sheet.width=fw*cols; sheet.height=fh*rows;
  var sx=sheet.getContext("2d"), frames=[];
  for(var i=0;i<n;i++){
    if(EX.cancel) return;
    exRenderFrame(i,t0,now0,crop,out,transparent);
    var x=(i%cols)*fw, y=Math.floor(i/cols)*fh;
    sx.drawImage(exOut,0,0,out.w,out.h,x,y,fw,fh);
    frames.push({x:x,y:y,w:fw,h:fh});
    exProgress((i+1)/n,"Frame "+(i+1)+" / "+n);
    await exYield();
  }
  var name=exName("png"), base=name.replace(/\.png$/,"");
  var pb=await canvasBlob(sheet);
  var meta={format:"living-scene-spritesheet",version:1,image:name,frameWidth:fw,frameHeight:fh,frameCount:n,columns:cols,rows:rows,
    fps:EX.fps,durationSeconds:Math.round(n/EX.fps*1000)/1000,loop:true,transparent:transparent,
    order:"left-to-right, top-to-bottom",frames:frames};
  var jb=new Blob([JSON.stringify(meta,null,2)],{type:"application/json"});
  exDone([new File([pb],name,{type:"image/png"}),new File([jb],base+".json",{type:"application/json"})],{w:fw,h:fh},n,
    cols+"×"+rows+" grid · "+sheet.width+"×"+sheet.height+" px"+(k<1?" (frames shrunk to fit the phone's limit)":""));
}

async function exportFrames(n,t0,now0,crop,out,transparent){
  var files=[], pad=String(n-1).length;
  for(var i=0;i<n;i++){
    if(EX.cancel) return;
    exRenderFrame(i,t0,now0,crop,out,transparent);
    var b=await canvasBlob(exOut);
    files.push({name:"frame_"+String(i).padStart(Math.max(3,pad),"0")+".png",data:new Uint8Array(await b.arrayBuffer())});
    exProgress((i+1)/n,"Frame "+(i+1)+" / "+n);
    await exYield();
  }
  var zip=makeZip(files);
  exDone([new File([zip],exName("zip"),{type:"application/zip"})],out,n);
}

/* ---------- result: preview + Share / Download (needs a fresh tap on iPhone) ---------- */
function exDone(files,size,n,extra){
  EX.result=files;
  var f=files[0], prev=$("exPrev"); prev.innerHTML="";
  if(/^image\//.test(f.type)){ var im=document.createElement("img"); im.src=URL.createObjectURL(f); prev.appendChild(im); }
  else if(/^video\//.test(f.type)){ var v=document.createElement("video"); v.src=URL.createObjectURL(f); v.muted=true; v.loop=true; v.autoplay=true; v.playsInline=true; v.controls=true; prev.appendChild(v); }
  else { prev.innerHTML='<div style="padding:22px;color:#aaa;font-size:13px">🗜 '+files.length+' file ready</div>'; }
  var kb=files.reduce(function(a,b){ return a+b.size; },0)/1024;
  $("exInfo").textContent=files.map(function(x){return x.name;}).join(" + ")+" · "+size.w+"×"+size.h+" px"+(n>1?" · "+n+" frames":"")+
    " · "+(kb>1024?(kb/1024).toFixed(1)+" MB":Math.round(kb)+" KB")+(extra?" · "+extra:"");
  $("exResult").classList.add("show");
  $("exNote").textContent="Done! Tap Share / Save to put it in Photos or Files, or send it.";
}
$("exShare").addEventListener("click",async function(){
  var files=EX.result; if(!files) return;
  try{
    if(navigator.canShare && navigator.canShare({files:files})){ await navigator.share({files:files,title:"Living Scene"}); return; }
  }catch(e){ if(e && e.name==="AbortError") return; }
  exDownloadAll(files);
});
$("exDownload").addEventListener("click",function(){ if(EX.result) exDownloadAll(EX.result); });
function exDownloadAll(files){
  files.forEach(function(f,i){
    setTimeout(function(){
      var a=document.createElement("a"); a.href=URL.createObjectURL(f); a.download=f.name;
      document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); },4000);
    },i*400);
  });
}
$("exGo").addEventListener("click",exportRun);
$("exCancel").addEventListener("click",function(){ EX.cancel=true; });

exDefaultBg();
renderExport();
