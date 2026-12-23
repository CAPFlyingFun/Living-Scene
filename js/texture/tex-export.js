/* Living Scene · texture/tex-export.js
   🪨 Textures: exporting + the Texture Library.
   - single maps (PNG; Base also WebP when this browser can make WebP), all five maps as a ZIP,
     game LOD tiers (128/256/512/1024/2048), batch ZIP for several photos
   - big sizes: one map at a time from a kept master (memory friendly); the device is tested
     for the size first and, if it can't, you're told why and offered the largest size that works
   - results go through the Share / Save sheet (Photos, Files) or download
   - project files: same JSON as Texture Lab v0.4 (old files open; new files open in the Lab)
   - Texture Library: named textures saved on this device, reopen to keep editing
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

var TXE={busy:false, cancel:false, result:null, libDeleting:false};
var TX_MAPS=["base","height","normal","rough","ao"];
function txMapLabel(m){ return {base:"BaseColor",height:"Height",normal:TX.S.normalY?"Normal_OpenGL":"Normal_DirectX",rough:"Roughness",ao:"AO"}[m]; }

/* ---------- export panel ---------- */
function txBuildExport(){
  var b=$("txExport"); b.innerHTML=""; txHd(b,"Export");
  // v2.9.4: picture format (Auto = JPEG for Base colour, PNG for data maps)
  txSub(b,"Format").style.marginTop="0";
  txFmtChips(b,txBuildExport);
  var fn=txEl("p","hint"); fn.textContent=txFmtNote(); b.appendChild(fn);
  var big=txIsBig();
  var g=txEl("div","txbtns"); g.style.marginTop="10px"; b.appendChild(g);
  var add=function(label,fn,cls){ var x=txEl("button","btn"+(cls?" "+cls:""),label); x.addEventListener("click",fn); g.appendChild(x); return x; };
  var lab=function(m,t){ return t+" "+txExt(txFmtFor(m)).toUpperCase(); };
  add(lab("base","Base"),function(){ txExportMap("base",txFmtFor("base")); },"primary");
  add("Base WebP",function(){ txExportMap("base","webp"); });
  add(lab("height","Height"),function(){ txExportMap("height",txFmtFor("height")); });
  add(lab("normal","Normal"),function(){ txExportMap("normal",txFmtFor("normal")); });
  add(lab("rough","Roughness"),function(){ txExportMap("rough",txFmtFor("rough")); });
  add(lab("ao","AO"),function(){ txExportMap("ao",txFmtFor("ao")); });
  var z=txEl("button","btn primary wide",big?"📦 All 5 maps · one file each":"📦 All 5 maps (ZIP)"); z.style.marginTop="8px"; z.addEventListener("click",txExportZip); b.appendChild(z);
  var t=txEl("button","btn wide","🎮 Game LOD tiers ZIP · 128 → 2048"); t.style.marginTop="8px"; t.addEventListener("click",txExportTiers); b.appendChild(t);
  if(TX.mode==="convert" && TX.batch.length>1){
    var bz=txEl("button","btn wide","📚 Batch ZIP · all "+TX.batch.length+" photos"); bz.style.marginTop="8px"; bz.addEventListener("click",txExportBatch); b.appendChild(bz);
  }
  var note=txEl("div","txnote"); note.id="txExNote";
  note.textContent="Exports use the Export size above ("+txExportSize(TX.S)+"²)."+(big?" Above 2K, maps are worked out strip by strip at full detail so a phone has the memory for them, and each map is its own file (tap its 📤 to save it to Photos or Files).":"")+
    " LOD tiers: Ultra Low 128 · Low 256 · Medium 512 · High 1024 · Ultra 2048 Base Color"+(TxCaps.webp()?" (WebP).":" (PNG — this browser can't make WebP).");
  b.appendChild(note);
  var pr=txEl("div","txprog"); pr.id="txProg"; pr.innerHTML='<div class="exbar"><i id="txBar"></i></div><span id="txProgTxt"></span>';
  var cn=txEl("button","clearlink","cancel"); cn.addEventListener("click",function(){ TXE.cancel=true; TxWork.restart(); }); pr.appendChild(cn); b.appendChild(pr);
  var res=txEl("div","exresult"); res.id="txResult";
  res.innerHTML='<div class="exprev" id="txResPrev"></div><div class="exinfo" id="txResInfo"></div><div id="txResList" style="display:none;margin-bottom:10px"></div>';
  var rr=txEl("div","row2"), sh=txEl("button","btn primary","📤 Share / Save"), dl=txEl("button","btn","⬇ Download");
  sh.addEventListener("click",txShareResult); dl.addEventListener("click",function(){ if(TXE.result) txDownload(TXE.result); });
  rr.appendChild(sh); rr.appendChild(dl); res.appendChild(rr); b.appendChild(res);
}
function txProg(p,t){ var e=$("txProg"); if(!e) return; e.classList.add("show"); $("txBar").style.width=Math.round(p*100)+"%"; $("txProgTxt").textContent=t||""; txStatus(t||""); }
function txProgDone(){ var e=$("txProg"); if(e) e.classList.remove("show"); }
function txExNote(t,warn){ var n=$("txExNote"); if(!n) return; n.textContent=t; n.classList.toggle("warn",!!warn); }

/* can this device make the sizes we need? if not, explain + offer the largest that works */
function txGuard(size,work,retry){
  var big=Math.max(size,work);
  if(big<4096 || TxCaps.canvas(big)) return true;
  var mx=TxCaps.maxCanvas(big);
  txExNote("⚠ This browser can't make a "+big+"×"+big+" image (about "+mx+"×"+mx+" is its limit). Tap below to export at "+mx+"×"+mx+" instead, or open Living Scene in a desktop browser for full "+big+". (A strip-by-strip 8K PNG maker for phones is planned for a later update.)",true);
  var n=$("txExNote"), btn=txEl("button","btn wide","Export at "+mx+"×"+mx); btn.style.marginTop="8px";
  btn.addEventListener("click",function(){ retry(mx); }); n.appendChild(btn);
  return false;
}

/* ---------- making maps at full size ---------- */
// calculate the master (kept inside the worker); returns the base canvas
async function txMasterBase(work,mode,S,img){
  var base, out;
  if(mode==="convert"){
    if(!img) throw new Error("Choose a photo first.");
    base=txMaterialBase(img,work,S);
    await TxWork.run({kind:"master",mode:"convert",size:work,S:S,rgba:new Uint8ClampedArray(txRGBA(base))});
  } else {
    out=await TxWork.run({kind:"master",mode:"create",size:work,S:S});
    base=txFromRGBA(out.base,work);
  }
  return base;
}
async function txMapCanvas(map,base,work){
  if(map==="base") return base;
  var out=await TxWork.run({kind:"map",map:map});
  return txFromRGBA(out.data,work);
}
// a map at the export size (scaled from the master if needed), encoded
// big (strip-by-strip) exports: Create mode above 2K
function txIsBig(size){ return TX.mode==="create" && (size||txExportSize(TX.S))>TX_BIG_FROM; }
async function txEncode(canvas,size,format){
  var scaled=null;
  try{
    if(canvas.width!==size) scaled=txResample(canvas,size);
    if(format==="jpeg") return await txJpeg(scaled||canvas);     // v2.9.4: visually lossless JPEG
    return await txBlob(scaled||canvas,format);
  } finally { if(scaled) txRelease(scaled); }
}
function txWebpOrPng(format){ return (format==="webp" && !TxCaps.webp())?"png":format; }

async function txLock(fn){
  if(TXE.busy) return;
  TXE.busy=true; TXE.cancel=false; $("txResult").classList.remove("show");
  try{ await fn(); }
  catch(err){ if(!TXE.cancel){ console.error(err); txExNote("Export failed: "+err.message+" — try a smaller size.",true); } else txExNote("Export cancelled."); }
  finally{ TXE.busy=false; txProgDone(); TxWork.run({kind:"free"}).catch(function(){}); }
}
function txCurItem(){ return TX.batch[TX.active]||null; }

function txExportMap(map,format,forceSize){
  var S=Object.assign({},TX.S), size=forceSize||txExportSize(S), work=Math.min(size,txMasterSize(S,size));
  if(format!=="webp" && txIsBig(size)){ txBigRun([map],size,S); return; }
  if(!forceSize && !txGuard(size,work,function(mx){ txExportMap(map,format,mx); })) return;
  if(TX.mode==="convert" && !txCurItem()){ txExNote("Choose a photo first.",true); return; }
  var fmt=txWebpOrPng(format);
  txLock(async function(){
    txProg(.1,"Calculating "+work+"² master…"); await txPause();
    var base=await txMasterBase(work,TX.mode,S,txCurItem()&&txCurItem().img);
    if(TXE.cancel) return;
    txProg(.6,"Making "+txMapLabel(map)+" "+size+"²…"); await txPause();
    var c=await txMapCanvas(map,base,work);
    var blob=await txEncode(c,size,fmt);
    if(c!==base) txRelease(c); txRelease(base);
    var name=txCurrentName()+"_"+txMapLabel(map)+"_"+size+"."+txExt(fmt);
    txShowResult([new File([blob],name,{type:blob.type})],size+"×"+size+(work<size?" (scaled from "+work+"²)":"")+(fmt!==format?" · saved as PNG (no WebP in this browser)":""));
  });
}
async function txAddMaterial(files,name,mode,S,img,size,folder,step){
  var work=Math.min(size,txMasterSize(S,size));
  step(0,"Calculating "+name+" · "+work+"² master…"); await txPause();
  var base=await txMasterBase(work,mode,S,img);
  for(var i=0;i<TX_MAPS.length;i++){
    if(TXE.cancel) return;
    var m=TX_MAPS[i];
    step((i+1)/(TX_MAPS.length+1),name+" · "+txMapLabel(m)+" "+size+"²…"); await txPause();
    var f=txFmtFor(m), c=await txMapCanvas(m,base,work), blob=await txEncode(c,size,f);
    if(c!==base) txRelease(c);
    files.push({name:(folder||"")+name+"_"+txMapLabel(m)+"."+txExt(f),data:new Uint8Array(await blob.arrayBuffer())});
  }
  txRelease(base);
}
function txExportZip(e,forceSize){
  var S=Object.assign({},TX.S), size=forceSize||txExportSize(S), work=Math.min(size,txMasterSize(S,size));
  if(txIsBig(size)){ txBigRun(TX_MAPS.slice(),size,S); return; }     // v2.9.4: one file per map, strip by strip
  if(!forceSize && !txGuard(size,work,function(mx){ txExportZip(null,mx); })) return;
  if(TX.mode==="convert" && !txCurItem()){ txExNote("Choose a photo first.",true); return; }
  txLock(async function(){
    var files=[], nm=txCurrentName();
    await txAddMaterial(files,nm,TX.mode,S,txCurItem()&&txCurItem().img,size,"",function(p,t){ txProg(p*.95,t); });
    if(TXE.cancel) return;
    txProg(.97,"Building ZIP…");
    txShowResult([new File([makeZip(files)],nm+"_"+size+"_PBR.zip",{type:"application/zip"})],"Five "+size+"² PBR maps (Base, Height, Normal, Roughness, AO)");
  });
}
function txExportTiers(){
  var S=Object.assign({},TX.S), work=txMasterSize(S,2048);
  if(TX.mode==="convert" && !txCurItem()){ txExNote("Choose a photo first.",true); return; }
  var fmt=txWebpOrPng("webp");
  txLock(async function(){
    var files=[], nm=txCurrentName();
    txProg(.05,"Calculating "+work+"² game master…"); await txPause();
    var base=await txMasterBase(work,TX.mode,S,txCurItem()&&txCurItem().img);
    var tiers=[["ultra-low",128],["low",256],["medium",512],["high",1024],["ultra",2048]];
    for(var i=0;i<tiers.length;i++){
      if(TXE.cancel) return;
      txProg((i+1)/6,"Encoding "+tiers[i][0]+" · "+tiers[i][1]+"²…"); await txPause();
      var blob=await txEncode(base,tiers[i][1],fmt);
      files.push({name:tiers[i][0]+"/"+nm+"."+fmt,data:new Uint8Array(await blob.arrayBuffer())});
    }
    txRelease(base);
    txShowResult([new File([makeZip(files)],nm+"_Game_Tiers.zip",{type:"application/zip"})],"Base Color at 128 · 256 · 512 · 1024 · 2048 ("+fmt.toUpperCase()+")");
  });
}
function txExportBatch(){
  if(TX.mode!=="convert"||TX.batch.length<2) return;
  var shared=TX.S.syncBatch?txCaptureConvert():null, cur=txCaptureConvert();
  txLock(async function(){
    var files=[];
    for(var i=0;i<TX.batch.length;i++){
      if(TXE.cancel) return;
      var it=TX.batch[i], S=txClean(Object.assign({},TX.S,shared||it.settings||cur)), size=txExportSize(S);
      var big=Math.max(size,Math.min(size,txMasterSize(S,size)));
      if(big>=4096 && !TxCaps.canvas(big)){ size=TxCaps.maxCanvas(big); S.resolution=String(size); }
      await txAddMaterial(files,it.name,"convert",S,it.img,size,String(i+1).padStart(2,"0")+"_"+it.name+"/",
        function(p,t){ txProg((i+p)/TX.batch.length*.95,(i+1)+"/"+TX.batch.length+" · "+t); });
      await TxWork.run({kind:"free"});
    }
    if(TXE.cancel) return;
    txProg(.97,"Building batch ZIP…");
    txShowResult([new File([makeZip(files)],"Texture_Batch_"+TX.batch.length+"_PBR.zip",{type:"application/zip"})],files.length+" PNG maps from "+TX.batch.length+" photos");
  });
}

/* ---------- result card + Share / Save ---------- */
// v2.9.4: big maps, strip by strip
function txBigRun(maps,size,S){
  txLock(async function(){
    var t0=performance.now();
    var files=await txBigMaps(maps,size,S,function(p,t){ txProg(p*.98,t); });
    if(TXE.cancel || !files.length) return;
    var secs=Math.round((performance.now()-t0)/1000);
    txShowResult(files,(files.length>1?files.length+" maps · ":"")+size+"×"+size+" · made in "+secs+" s");
  });
}
function txShowResult(files,info){
  TXE.result=files;
  if(typeof txShowFiles==="function") txShowFiles(files,info,"txResList");
  var f=files[0], prev=$("txResPrev"); prev.innerHTML="";
  if(/^image\//.test(f.type)){ var im=document.createElement("img"); im.src=URL.createObjectURL(f); prev.appendChild(im); }
  else prev.innerHTML='<div style="padding:20px;color:#aaa;font-size:13px">🗜 '+f.name+'</div>';
  var kb=files.reduce(function(a,b){ return a+b.size; },0)/1024;
  $("txResInfo").textContent=f.name+" · "+info+" · "+(kb>1024?(kb/1024).toFixed(1)+" MB":Math.round(kb)+" KB");
  $("txResult").classList.add("show");
  txExNote(files.length>1?"Done! Tap a 📤 to save one map to Photos or Files, or Share / Save for all of them at once.":"Done! Tap Share / Save to put it in Photos or Files, or send it.");
  txStatus("Export ready.");
}
async function txShareResult(){
  var files=TXE.result; if(!files) return;
  try{ if(navigator.canShare && navigator.canShare({files:files})){ await navigator.share({files:files,title:"Living Scene texture"}); return; } }
  catch(e){ if(e && e.name==="AbortError") return; }
  txDownload(files);
}
function txDownload(files){
  files.forEach(function(f,i){ setTimeout(function(){
    var a=document.createElement("a"); a.href=URL.createObjectURL(f); a.download=f.name; document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); },4000);
  },i*400); });
}

/* ---------- Texture Library + project files ---------- */
function txBuildLibrary(){
  var b=$("txLib"); b.innerHTML=""; var hd=txHd(b,"Texture Library","…");
  var row=txEl("div","row2");
  var nm=txEl("input","txnum"); nm.type="text"; nm.id="txLibName"; nm.placeholder="Name"; nm.value=txCurrentName(); nm.style.flex="1"; nm.style.width="auto";
  var sv=txEl("button","btn primary","💾 Save"); sv.style.flex="0 0 auto";
  sv.addEventListener("click",txLibSave); row.appendChild(nm); row.appendChild(sv); b.appendChild(row);
  var th=txEl("div","txthumbs"); th.id="txLibThumbs"; th.style.marginTop="10px"; b.appendChild(th);
  var r2=txEl("div","row2"); r2.style.marginTop="4px";
  var dl=txEl("button","btn danger",TXE.libDeleting?"Done":"Delete…");
  dl.addEventListener("click",function(){ TXE.libDeleting=!TXE.libDeleting; txBuildLibrary(); });
  r2.appendChild(dl); b.appendChild(r2);
  if(typeof txLookSection==="function") txLookSection(b);   // v2.9.3: 📋 look files for other agents
  if(TX.mode==="sky"){ txHint(b,"Skies save here with all their settings; tap one to open it."); txLibThumbs(th,hd); return; }
  txSub(b,"Project file (works with Texture Lab v0.4)");
  var r3=txEl("div","row2"), ps=txEl("button","btn","Save project"), pl=txEl("button","btn","Open project");
  ps.addEventListener("click",txSaveProject); pl.addEventListener("click",function(){ $("txProjFile").click(); });
  r3.appendChild(ps); r3.appendChild(pl); b.appendChild(r3);
  if(!$("txProjFile")){ var fi=txEl("input"); fi.type="file"; fi.id="txProjFile"; fi.accept=".json,application/json"; document.body.appendChild(fi);
    fi.addEventListener("change",function(){ var f=this.files&&this.files[0]; this.value=""; if(f) txLoadProject(f); }); }
  txHint(b,"The library keeps settings and your original photo, so you can come back and keep editing. Project files hold settings only (no photos), same as the Lab.");
  txLibThumbs(th,hd);
}
function txLibThumbs(th,hd){
  TxDB.libAll().then(function(items){
    items.sort(function(a,b){ return (b.updated||0)-(a.updated||0); });
    hd.querySelector(".val").textContent=items.length+(items.length===1?" texture":" textures");
    th.classList.toggle("deleting",TXE.libDeleting);
    if(!items.length){ th.innerHTML='<span class="hint" style="margin:0">Nothing saved yet.</span>'; return; }
    items.forEach(function(it){
      var t=txEl("button","txthumb"); t.innerHTML='<img alt=""><span></span>';
      t.querySelector("img").src=it.thumb||""; t.querySelector("span").textContent=(TXE.libDeleting?"✕ ":"")+(it.mode==="sky"?"🌅 ":"")+it.name;
      t.addEventListener("click",function(){
        if(TXE.libDeleting){ TxDB.libDel(it.id).then(txBuildLibrary); return; }
        txLibOpen(it);
      });
      th.appendChild(t);
    });
  }).catch(function(){ hd.querySelector(".val").textContent="unavailable"; });
}
async function txLibSave(){
  var name=($("txLibName").value||txCurrentName()).trim().slice(0,64)||"texture";
  if(TX.mode==="sky"){   // v2.9.2: 🌅 skies save to the library too
    var sk={id:"s"+Date.now()+Math.floor(Math.random()*1e4),name:name,mode:"sky",sky:Object.assign({},TXK.S,{name:name}),preset:TXK.preset,thumb:txSkyThumb(),updated:Date.now()};
    try{ await TxDB.libPut(sk); txStatus("Saved “"+name+"” to the Texture Library."); txBuildLibrary(); }catch(e){ txStatus("Couldn't save: "+e.message); }
    return;
  }
  if(!TX.maps||!TX.maps.base){ txStatus("Nothing to save yet."); return; }
  var it=txCurItem();
  var item={id:"t"+Date.now()+Math.floor(Math.random()*1e4),name:name,mode:TX.mode,S:Object.assign({},TX.S),preset:TX.preset,
    srcName:TX.srcName,source:(TX.mode==="convert"&&it)?{blob:it.blob,fileName:it.fileName,name:it.name}:null,
    thumb:txThumb(TX.maps.base,96),updated:Date.now()};
  try{ await TxDB.libPut(item); txStatus("Saved “"+name+"” to the Texture Library."); txBuildLibrary(); }
  catch(e){ txStatus("Couldn't save: "+e.message); }
}
async function txLibOpen(item){
  if(item.mode==="sky"){ TX.mode="sky"; TXK.S=RSSky.clean(item.sky); TXK.preset=item.preset||null; txBuildPanel(); txStatus("Opened “"+item.name+"”."); txSaveSoon(); return; }
  TX.mode=item.mode==="convert"?"convert":"create"; TX.S=txClean(item.S); TX.preset=item.preset||null; TX.srcName=item.srcName||item.name;
  if(TX.mode==="create") TX.S.procName=TX.S.procName||item.name;
  if(item.source && item.source.blob){
    try{ var img=await txImageFromBlob(item.source.blob);
      TX.batch=[{img:img,blob:item.source.blob,fileName:item.source.fileName,name:item.source.name,thumb:txThumb(img),settings:txCaptureConvert()}]; TX.active=0; }
    catch(e){ txStatus("The saved photo couldn't be read."); }
  }
  txBuildPanel(); txSchedule(); txStatus("Opened “"+item.name+"”.");
}
// same format as Texture Lab v0.4 (app, version 3, mode, sourceName, values keyed by control id)
function txSaveProject(){
  var values={}; Object.keys(TX.S).forEach(function(k){ values[k]=TX.S[k]; });
  var data={app:"Local Texture Lab",version:3,mode:TX.mode,sourceName:TX.srcName,values:values,livingScene:APP_VERSION};
  var f=new File([JSON.stringify(data,null,2)],txCurrentName()+"_texture_project.json",{type:"application/json"});
  txShowResult([f],"Project settings (no photos)");
}
async function txLoadProject(file){
  try{
    var p=JSON.parse(await file.text()), v=p.values||{};
    TX.S=txClean(Object.assign({},TX.S,v));
    if(p.mode==="create" && !Object.prototype.hasOwnProperty.call(v,"materialPattern")) TX.S.materialPattern="classic";
    if(p.mode==="create"||p.mode==="convert") TX.mode=p.mode;
    TX.srcName=p.sourceName||TX.srcName; TX.preset=null;
    txBuildPanel(); txSchedule();
    txStatus("Project settings loaded."+(TX.mode==="convert"?" Photos aren't stored in project files; choose the photo again if needed.":""));
  }catch(e){ txStatus("Couldn't open that project: "+e.message); }
}
