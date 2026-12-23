/* Living Scene · texture/tex-big.js  (v2.9.4)
   Big exports (above 2K) that a phone can manage, and the picture format choice.

   FORMAT (chips in Export): Auto · PNG · JPEG
     Auto = Base colour and skies as JPEG, the data maps (Height, Normal, Roughness, AO) as PNG:
     game engines read those maps as numbers, and JPEG's small changes can show as blocky shading.
   JPEG QUALITY, the Visual Sensor Studio way (src/v2/capture/visually-lossless.ts):
     try the ladder 1.00 · 0.98 · 0.95 · 0.92 · 0.90 on nine sample patches spread over the picture,
     and keep the lowest quality whose worst patch still scores SSIM ≥ 0.99 against the original
     (brightness and each colour channel). A sampled estimate, never a promise of lossless.
   BIG MAPS (Create mode, above 2048): worked out in strips of rows inside the worker; PNG maps are
     written straight into their files strip by strip, a JPEG map fills one picture strip by strip.
     Every map comes back as its own file with its own 📤 button (iPhone needs a fresh tap per share).
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

var TX_JPEG_LADDER=[1.00,0.98,0.95,0.92,0.90], TX_SSIM_MIN=0.99, TX_BIG_FROM=2048, TX_BAND=256;
var TXF={fmt:"auto"};
try{ TXF.fmt=localStorage.getItem("rs_txfmt")||"auto"; }catch(e){}
if(["auto","png","jpeg"].indexOf(TXF.fmt)<0) TXF.fmt="auto";
function txSetFmt(f){ TXF.fmt=f; try{ localStorage.setItem("rs_txfmt",f); }catch(e){} }
// the format one map is saved in
function txFmtFor(map){
  if(TXF.fmt==="png"||TXF.fmt==="jpeg") return TXF.fmt;
  return (map==="base"||map==="sky")?"jpeg":"png";
}
function txExt(fmt){ return fmt==="jpeg"?"jpg":fmt; }

/* ---------- SSIM (Wang et al. 2004; K1 .01, K2 .03, 8-bit), 8×8 windows ---------- */
var SS_C1=Math.pow(0.01*255,2), SS_C2=Math.pow(0.03*255,2);
function txSsim(a,b,w,h){
  var worst=1;
  for(var ch=0;ch<4;ch++){                         // 0..2 = R,G,B, 3 = brightness
    var sum=0, n=0;
    for(var by=0;by+8<=h;by+=8) for(var bx=0;bx+8<=w;bx+=8){
      var ma=0,mb=0,va=0,vb=0,cv=0,x,y,i,pa,pb;
      for(y=0;y<8;y++) for(x=0;x<8;x++){
        i=((by+y)*w+bx+x)*4;
        pa=ch<3?a[i+ch]:(.299*a[i]+.587*a[i+1]+.114*a[i+2]); pb=ch<3?b[i+ch]:(.299*b[i]+.587*b[i+1]+.114*b[i+2]);
        ma+=pa; mb+=pb;
      }
      ma/=64; mb/=64;
      for(y=0;y<8;y++) for(x=0;x<8;x++){
        i=((by+y)*w+bx+x)*4;
        pa=(ch<3?a[i+ch]:(.299*a[i]+.587*a[i+1]+.114*a[i+2]))-ma; pb=(ch<3?b[i+ch]:(.299*b[i]+.587*b[i+1]+.114*b[i+2]))-mb;
        va+=pa*pa; vb+=pb*pb; cv+=pa*pb;
      }
      va/=63; vb/=63; cv/=63;
      sum+=((2*ma*mb+SS_C1)*(2*cv+SS_C2))/((ma*ma+mb*mb+SS_C1)*(va+vb+SS_C2)); n++;
    }
    if(n) worst=Math.min(worst,sum/n);
  }
  return worst;
}
function txToBlob(c,mime,q){ return new Promise(function(res,rej){ try{ c.toBlob(function(b){ b?res(b):rej(new Error("This browser couldn't make the picture. Try a smaller size.")); },mime,q); }catch(e){ rej(e); } }); }
async function txDecode(blob,w,h){
  var bm=await createImageBitmap(blob), c=txCanvas(w,h), x=c.getContext("2d",{willReadFrequently:true});
  x.drawImage(bm,0,0); if(bm.close) bm.close();
  var d=x.getImageData(0,0,w,h).data; txRelease(c); return d;
}
// the lowest ladder quality whose nine sample patches all stay visually lossless
async function txJpegQuality(canvas){
  var W=canvas.width, H=canvas.height, P=Math.max(16,Math.min(256,Math.floor(Math.min(W,H)/3/16)*16));
  var ctx=canvas.getContext("2d",{willReadFrequently:true}), patches=[];
  for(var gy=0;gy<3;gy++) for(var gx=0;gx<3;gx++){
    var x=Math.floor(((gx+.5)*W/3-P/2)/16)*16, y=Math.floor(((gy+.5)*H/3-P/2)/16)*16;   // on JPEG's 16-px grid
    x=Math.max(0,Math.min(W-P,x)); y=Math.max(0,Math.min(H-P,y));
    var c=txCanvas(P,P); c.getContext("2d").putImageData(ctx.getImageData(x,y,P,P),0,0);
    patches.push({c:c, ref:c.getContext("2d",{willReadFrequently:true}).getImageData(0,0,P,P).data});
  }
  var pass=async function(q){
    var worst=1;
    for(var i=0;i<patches.length;i++){
      var d=await txDecode(await txToBlob(patches[i].c,"image/jpeg",q),P,P);
      worst=Math.min(worst,txSsim(patches[i].ref,d,P,P));
      if(worst<TX_SSIM_MIN) break;
    }
    return worst;
  };
  // binary search down the ladder (similarity falls as quality falls)
  var lo=0, hi=TX_JPEG_LADDER.length-1, best={q:1,ssim:1};
  while(lo<=hi){
    var mid=(lo+hi)>>1, q=TX_JPEG_LADDER[mid], s=await pass(q);
    if(s>=TX_SSIM_MIN){ best={q:q,ssim:s}; lo=mid+1; } else hi=mid-1;
  }
  patches.forEach(function(p){ txRelease(p.c); });
  return best;
}
// a canvas → JPEG at its visually-lossless quality
async function txJpeg(canvas){
  var Q=await txJpegQuality(canvas);
  var b=await txToBlob(canvas,"image/jpeg",Q.q);
  b.lsQuality=Q.q; return b;
}

/* ---------- big maps in strips ----------
   maps: which maps (TX_MAPS names); returns File[] (one per map) */
async function txBigMaps(maps,size,S,progress){
  var name=txCurrentName(), files=[], fmt={};
  maps.forEach(function(m){ fmt[m]=txFmtFor(m); });
  // a JPEG map needs one whole picture: check this browser can make it, else it goes PNG
  maps.forEach(function(m){ if(fmt[m]==="jpeg" && !TxCaps.canvas(size)) fmt[m]="png"; });
  var png=maps.filter(function(m){ return fmt[m]==="png"; }), jpegs=maps.filter(function(m){ return fmt[m]==="jpeg"; });
  // pass 1: every PNG map + the first JPEG map; one more pass for each other JPEG map
  var passes=[{png:png, jpeg:jpegs[0]||null}];
  for(var i=1;i<jpegs.length;i++) passes.push({png:[], jpeg:jpegs[i]});
  if(!png.length && !jpegs.length) return files;
  var steps=Math.ceil(size/TX_BAND)*passes.length, done=0;
  for(var pi=0;pi<passes.length;pi++){
    var P=passes[pi], canvas=null, ctx=null;
    await TxWork.run({kind:"bigStart", size:size, S:S, png:P.png, jpeg:P.jpeg});
    if(P.jpeg){ canvas=txCanvas(size); ctx=canvas.getContext("2d"); }
    try{
      for(var y0=0;y0<size;y0+=TX_BAND){
        if(TXE.cancel){ await TxWork.run({kind:"bigCancel"}).catch(function(){}); return []; }
        var y1=Math.min(size,y0+TX_BAND), out=await TxWork.run({kind:"band", y0:y0, y1:y1});
        if(out.rgba) ctx.putImageData(new ImageData(out.rgba,size,y1-y0),0,y0);
        done++;
        progress(done/steps,"Making "+[].concat(P.png,P.jpeg?[P.jpeg]:[]).map(txMapLabel).join(", ")+" · "+size+"² · "+Math.round(y1/size*100)+"%");
      }
      var fin=await TxWork.run({kind:"bigFinish"});
      P.png.forEach(function(m){ files.push(new File([fin.blobs[m]],name+"_"+txMapLabel(m)+"_"+size+".png",{type:"image/png"})); });
      if(P.jpeg){
        progress(done/steps,"Choosing JPEG quality ("+txMapLabel(P.jpeg)+")…"); await txPause();
        var jb=await txJpeg(canvas);
        var f=new File([jb],name+"_"+txMapLabel(P.jpeg)+"_"+size+".jpg",{type:"image/jpeg"}); f.lsQuality=jb.lsQuality;
        files.push(f);
      }
    } finally { if(canvas) txRelease(canvas); }
  }
  // keep the order Base, Height, Normal, Roughness, AO
  files.sort(function(a,b){ return txMapOrder(a.name)-txMapOrder(b.name); });
  return files;
}
function txMapOrder(n){ var o=["BaseColor","Height","Normal","Roughness","AO"]; for(var i=0;i<o.length;i++) if(n.indexOf("_"+o[i])>=0) return i; return 9; }

/* ---------- v2.9.5: 📦 ZIP of finished files, without copying them ----------
   The ZIP is a list of pieces (headers + the files themselves), so it doesn't need a second
   112 MB copy in memory; only the checksums are worked out, a chunk at a time.
   Stored (not re-compressed): PNG and JPEG are already compressed. */
async function txZipFiles(files,progress){
  var enc=new TextEncoder(), parts=[], central=[], offset=0, d=new Date();
  var dosTime=(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1), dosDate=((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate();
  var total=files.reduce(function(a,f){ return a+f.size; },0), seen=0;
  for(var i=0;i<files.length;i++){
    var f=files[i], name=enc.encode(f.name.split("/").pop()), crc=0xFFFFFFFF;
    var reader=f.stream().getReader();
    for(;;){ var r=await reader.read(); if(r.done) break; crc=TexEngine.crc32(r.value,crc); seen+=r.value.length; if(progress) progress(seen/total); }
    crc=(crc^0xFFFFFFFF)>>>0;
    var lh=new Uint8Array(30+name.length), lv=new DataView(lh.buffer);
    lv.setUint32(0,0x04034b50,true); lv.setUint16(4,20,true); lv.setUint16(6,0x0800,true); lv.setUint16(8,0,true);
    lv.setUint16(10,dosTime,true); lv.setUint16(12,dosDate,true); lv.setUint32(14,crc,true);
    lv.setUint32(18,f.size,true); lv.setUint32(22,f.size,true); lv.setUint16(26,name.length,true); lv.setUint16(28,0,true); lh.set(name,30);
    var ch=new Uint8Array(46+name.length), cv=new DataView(ch.buffer);
    cv.setUint32(0,0x02014b50,true); cv.setUint16(4,20,true); cv.setUint16(6,20,true); cv.setUint16(8,0x0800,true); cv.setUint16(10,0,true);
    cv.setUint16(12,dosTime,true); cv.setUint16(14,dosDate,true); cv.setUint32(16,crc,true); cv.setUint32(20,f.size,true); cv.setUint32(24,f.size,true);
    cv.setUint16(28,name.length,true); cv.setUint32(42,offset,true); ch.set(name,46);
    parts.push(lh,f); central.push(ch); offset+=lh.length+f.size;
  }
  var cdSize=central.reduce(function(a,c){ return a+c.length; },0), end=new Uint8Array(22), ev=new DataView(end.buffer);
  ev.setUint32(0,0x06054b50,true); ev.setUint16(8,files.length,true); ev.setUint16(10,files.length,true); ev.setUint32(12,cdSize,true); ev.setUint32(16,offset,true);
  return new Blob(parts.concat(central,[end]),{type:"application/zip"});
}

/* ---------- result list: one 📤 per file (a fresh tap each, as iPhone requires) ---------- */
function txShowFiles(files,info,listId,prevId,infoId,cardId){
  var list=$(listId); if(!list) return;
  list.innerHTML="";
  if(files.length<2){ list.style.display="none"; return; }
  list.style.display="block";
  files.forEach(function(f){
    var r=txEl("div","matrow");
    var mb=f.size/1048576, q=f.lsQuality?" · JPEG "+Math.round(f.lsQuality*100)+"%":"";
    r.innerHTML='<span></span><button class="btn">📤</button>';
    r.querySelector("span").textContent=f.name+" · "+(mb>=1?mb.toFixed(1)+" MB":Math.round(f.size/1024)+" KB")+q;
    var b=r.querySelector("button"); b.style.cssText="height:36px;padding:0 14px;border-radius:9px;border:1px solid var(--line);background:var(--panel-2);color:var(--ink);";
    b.addEventListener("click",function(){ txShareFiles([f]); });
    list.appendChild(r);
  });
  // 📦 one ZIP of all of them (made on a tap; then a fresh 📤 tap shares it)
  var zb=txEl("button","btn wide","📦 Make one ZIP of all "+files.length+" files"); zb.style.marginTop="10px";
  zb.addEventListener("click",async function(){
    zb.disabled=true; zb.textContent="Making ZIP…";
    try{
      var blob=await txZipFiles(files,function(p){ zb.textContent="Making ZIP… "+Math.round(p*100)+"%"; });
      var base=(files[0].name.split("_")[0]||"textures"), size=(files[0].name.match(/_(\d+)\.\w+$/)||[0,""])[1];
      var zf=new File([blob],base+(size?"_"+size:"")+"_maps.zip",{type:"application/zip"});
      var r=txEl("div","matrow"); r.innerHTML='<span></span><button class="btn">📤</button>';
      r.querySelector("span").textContent="📦 "+zf.name+" · "+(zf.size/1048576).toFixed(1)+" MB";
      var sb=r.querySelector("button"); sb.style.cssText="height:36px;padding:0 14px;border-radius:9px;border:1px solid var(--ember);background:var(--panel-2);color:var(--ink);";
      sb.addEventListener("click",function(){ txShareFiles([zf]); });
      zb.replaceWith(r);
    }catch(e){ zb.disabled=false; zb.textContent="📦 Couldn't make the ZIP ("+e.message+"). Try again"; }
  });
  list.appendChild(zb);
}
async function txShareFiles(files){
  try{ if(navigator.canShare && navigator.canShare({files:files})){ await navigator.share({files:files,title:files.length===1?files[0].name:"Living Scene"}); return; } }
  catch(e){ if(e && e.name==="AbortError") return; }
  txDownload(files);
}

/* ---------- format chips (Export) ---------- */
function txFmtChips(box,onChange){
  var row=txEl("div","pillrow"); box.appendChild(row);
  var L=[["auto","Auto"],["png","PNG · exact"],["jpeg","JPEG · smaller"]];
  buildChips(row,L.map(function(x){ return x[1]; }),(L.filter(function(x){ return x[0]===TXF.fmt; })[0])[1],function(l){
    L.forEach(function(x){ if(x[1]===l) txSetFmt(x[0]); }); if(onChange) onChange();
  });
  return row;
}
function txFmtNote(){
  return TXF.fmt==="auto"?"Auto: Base colour and skies as JPEG (visually lossless, much smaller), Height / Normal / Roughness / AO as PNG (exact; engines read them as numbers).":
    TXF.fmt==="png"?"PNG: every map exact, biggest files.":
    "JPEG: every map smaller. Fine for looks; data maps (Normal especially) can show faint blocky shading in 3D.";
}
