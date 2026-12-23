/* Living Scene · texture/tex-sky.js  (v2.9.2)
   🪨 Textures → 🌅 Sky: make your own procedural sky (GDM's sky, see js/sky.js).
   - live preview: "Look around" (drag to turn and tilt) or "Panorama" (the whole sky, flat)
   - presets, time of day, day cycle, clouds, stars, sun, storm / aurora / alien bands, your own colours
   - export: panorama PNG (2:1, for skyboxes in games) up to 8K × 4K, drawn in strips so phones cope,
     or a PNG of the current view
   - Send to Animate: 3D sky around the model (and its light on the model), or a live 2D background
   - Texture Library: skies save there too
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

var TXK={S:RSSky.clean(RSSky.PRESETS.clearday), preset:"clearday", view:{mode:"look",yaw:180,pitch:14,fov:75},
  painter:null, raf:0, target:"3d", busy:false};

function txSkyPainter(){
  if(TXK.painter) return TXK.painter;
  try{ TXK.painter=RSSky.makePainter($("skyView")); }catch(e){ console.error(e); txStatus("Sky preview couldn't start: "+e.message); }
  return TXK.painter;
}
// live preview: draws every frame while 🪨 Textures → 🌅 Sky is open
function txSkyLoop(now){
  TXK.raf=requestAnimationFrame(txSkyLoop);
  if(window.RS_ws!=="tex" || TX.mode!=="sky") return;
  var P=txSkyPainter(); if(!P) return;
  var r=$("txStage").getBoundingClientRect(), dpr=Math.min(window.devicePixelRatio||1,2), q=0.75;
  var w=Math.max(2,Math.round(r.width*dpr*q)), h=Math.max(2,Math.round(r.height*dpr*q));
  var E;
  if(TXK.view.mode==="pano"){
    var ph=Math.min(h,Math.round(w/2)), cw=w;           // keep the 2:1 shape, centred
    E=P.draw(TXK.S,now/1000,cw,ph,{mode:"pano"});
    $("skyView").style.height=(ph/q/dpr)+"px"; $("skyView").style.top="calc(50% - "+(ph/q/dpr/2)+"px)";
  } else {
    $("skyView").style.height=""; $("skyView").style.top="";
    E=P.draw(TXK.S,now/1000,w,h,TXK.view);
  }
  if(!txSkyLoop._t || now-txSkyLoop._t>250){
    txSkyLoop._t=now;
    var hh=Math.floor(E.hour), mm=Math.round((E.hour-hh)*60); if(mm===60){ hh=(hh+1)%24; mm=0; }
    txStatus("🌅 "+(hh<10?"0":"")+hh+":"+(mm<10?"0":"")+mm+(TXK.S.dayCycle?" · day cycle":"")+" · loops every "+E.loop+" s"+(TXK.view.mode==="look"?" · drag to look around":""));
  }
}
function txSkyStart(){ if(!TXK.raf) TXK.raf=requestAnimationFrame(txSkyLoop); }

// drag to look around (and pinch/wheel to zoom the view)
(function(){
  var cv=$("skyView"), down=null;
  cv.addEventListener("pointerdown",function(e){ down={x:e.clientX,y:e.clientY,yaw:TXK.view.yaw,pitch:TXK.view.pitch}; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener("pointermove",function(e){
    if(!down || TXK.view.mode!=="look") return;
    var r=cv.getBoundingClientRect(), k=TXK.view.fov/r.height;
    TXK.view.yaw=((down.yaw-(e.clientX-down.x)*k)%360+360)%360;
    TXK.view.pitch=Math.max(-60,Math.min(89,down.pitch+(e.clientY-down.y)*k));
  });
  cv.addEventListener("pointerup",function(){ down=null; txSaveSoon(); });
  cv.addEventListener("pointercancel",function(){ down=null; });
  cv.addEventListener("wheel",function(e){ e.preventDefault(); TXK.view.fov=Math.max(30,Math.min(110,TXK.view.fov+e.deltaY*0.05)); },{passive:false});
})();

function txSkyViews(){
  var v=$("skyViews"); v.innerHTML="";
  [["look","👀 Look around"],["pano","🗺 Panorama"]].forEach(function(x){
    var b=txEl("button","pill",x[1]); b.setAttribute("aria-pressed",TXK.view.mode===x[0]?"true":"false");
    b.addEventListener("click",function(){ TXK.view.mode=x[0]; txSkyViews(); }); v.appendChild(b);
  });
}

/* ---------- panel ---------- */
function txSkySlider(box,key,label,fmt,after){
  var r=RSSky.RANGES[key], w=txEl("div","slider");
  w.innerHTML='<div class="sliderhd"><label></label><span class="num mono"></span></div><input type="range">';
  var inp=w.querySelector("input"), num=w.querySelector(".num");
  w.querySelector("label").textContent=label;
  inp.min=r[0]; inp.max=r[1]; inp.step=r[2]; inp.value=TXK.S[key];
  fmt=fmt||function(v){ return String(Math.round(v*100)/100); };
  num.textContent=fmt(+TXK.S[key]);
  inp.addEventListener("input",function(){ TXK.S[key]=+inp.value; num.textContent=fmt(+inp.value); TXK.preset=null; if(after) after(); txSaveSoon(); });
  box.appendChild(w); return w;
}
function txSkyToggle(box,key,label,after){
  var b=txEl("button","pill",label); b.setAttribute("aria-pressed",TXK.S[key]?"true":"false");
  b.addEventListener("click",function(){ TXK.S[key]=!TXK.S[key]; b.setAttribute("aria-pressed",TXK.S[key]?"true":"false"); if(after) after(); txSaveSoon(); });
  box.appendChild(b); return b;
}
function txHourLabel(v){ var h=Math.floor(v), m=Math.round((v-h)*60); if(m===60){ h=(h+1)%24; m=0; } return (h<10?"0":"")+h+":"+(m<10?"0":"")+m; }
function txSkyBuild(){
  txSkyStart(); txSkyViews();
  var b=$("txSky"); b.innerHTML="";
  var lbl=TXK.preset?(RSSky.PRESET_LABELS.filter(function(p){ return p[0]===TXK.preset; })[0]||[0,"custom"])[1]:"custom";
  txHd(b,"🌅 Sky",lbl);
  var pr=txEl("div","pillrow"); b.appendChild(pr);
  buildChips(pr,RSSky.PRESET_LABELS.map(function(p){ return p[1]; }),TXK.preset?lbl:"",function(l){
    RSSky.PRESET_LABELS.forEach(function(p){ if(p[1]===l){ TXK.S=RSSky.clean(Object.assign({},RSSky.DEFAULTS,{seed:TXK.S.seed},RSSky.PRESETS[p[0]])); TXK.preset=p[0]; } });
    txSkyBuild(); $("txName").textContent=TXK.S.name; txSaveSoon();
  });
  var nm=txEl("div","txrow"); nm.innerHTML="<label>Sky name</label>";
  var ni=txEl("input","txnum"); ni.type="text"; ni.maxLength=64; ni.value=TXK.S.name; ni.style.width="170px";
  ni.addEventListener("input",function(){ TXK.S.name=ni.value; $("txName").textContent=txCurrentName(); txSaveSoon(); });
  nm.appendChild(ni); b.appendChild(nm);

  txSub(b,"Time of day");
  txSkySlider(b,"hour","Time",txHourLabel);
  var dc=txEl("div","pillrow"); b.appendChild(dc);
  txSkyToggle(dc,"dayCycle","🔄 Day cycle (moves through 24 h)",txSkyBuild);
  if(TXK.S.dayCycle) txSkySlider(b,"cycleSeconds","One whole day takes",function(v){ return v+" s"; });
  txSkySlider(b,"sunTurn","Sun direction (turns the sky)",function(v){ return Math.round(v)+"°"; });
  txSkySlider(b,"sunSize","Sun size",function(v){ return v+"%"; });

  txSub(b,"Weather & events");
  var ev=txEl("div","pillrow"); b.appendChild(ev);
  var EVS=[["clear","Clear"],["storm","⛈ Storm"],["aurora","🌌 Aurora"],["bands","🪐 Alien bands"]];
  buildChips(ev,EVS.map(function(e){ return e[1]; }),(EVS.filter(function(e){ return e[0]===TXK.S.event; })[0]||EVS[0])[1],function(l){
    EVS.forEach(function(e){ if(e[1]===l) TXK.S.event=e[0]; }); TXK.preset=null; txSaveSoon();
  });
  txSkySlider(b,"clouds","Clouds",function(v){ return v+"%"; }).style.marginTop="12px";
  txSkySlider(b,"cloudSpeed","Cloud speed");
  txSkySlider(b,"stars","Stars (at night)",function(v){ return v+"%"; });
  txSkySlider(b,"seed","Seed (where clouds and stars fall)");

  txSub(b,"Your own colours");
  txSkySlider(b,"customMix","Blend your colours in",function(v){ return v+"%"; });
  var cs=txEl("div","txcolors"); b.appendChild(cs);
  [["zenith","Top of sky"],["horizon","Horizon"],["glow","Sun glow"]].forEach(function(c){
    var l=txEl("label"); l.textContent=c[1]; var ci=txEl("input"); ci.type="color"; ci.value=TXK.S[c[0]];
    ci.addEventListener("input",function(){ TXK.S[c[0]]=ci.value; if(TXK.S.customMix<1){ TXK.S.customMix=60; txSkyBuild(); } TXK.preset=null; txSaveSoon(); });
    l.appendChild(ci); cs.appendChild(l);
  });
  txHint(b,"Pick colours, then raise the blend. They mix over the time of day, so a custom sky still gets its sunrise and night.");

  txSub(b,"Animation");
  if(!TXK.S.dayCycle) txSkySlider(b,"loopSeconds","Loop length (clouds, stars, aurora repeat exactly)",function(v){ return v+" s"; });
  else txHint(b,"With the day cycle on, everything loops once per day ("+TXK.S.cycleSeconds+" s).");

  txSkySend(b);
  txSkyExport(b);
}

/* ---------- Send to Animate ---------- */
function txSkySend(b){
  txSub(b,"➡️ Send to Animate");
  var row=txEl("div","pillrow"); b.appendChild(row);
  var T=[["3d","3D sky around the model"],["2d","2D background"]];
  buildChips(row,T.map(function(t){ return t[1]; }),(T.filter(function(t){ return t[0]===TXK.target; })[0])[1],function(l){
    T.forEach(function(t){ if(t[1]===l) TXK.target=t[0]; }); txSkyBuild();
  });
  if(TXK.target==="3d"){ var lm=txEl("div","pillrow"); lm.style.marginTop="10px"; b.appendChild(lm); txSkyToggle(lm,"lightModel","💡 Light the model with the sky"); }
  var go=txEl("button","btn primary wide","➡️ Send sky to Animate"); go.style.marginTop="12px";
  go.addEventListener("click",txSkySend_go); b.appendChild(go);
  txHint(b,TXK.target==="3d"
    ?"Surrounds your 3D model with this live sky (clouds drift, stars twinkle). With 💡 on, the sun or moon lights the model and moving water reflects the sky. Remove it in Animate → Materials."
    :"Makes this live sky the 2D background, looking the way the preview faces. Any other background replaces it.");
}
function txSkySend_go(){
  var S=Object.assign({},TXK.S);
  setWorkspace("anim");
  if(TXK.target==="2d"){
    if(kind!=="2d") setKind("2d");
    setBg("dark",null); save();
    RSSkyBG.start(S,{yaw:TXK.view.yaw,pitch:Math.max(0,Math.min(40,TXK.view.pitch)),fov:TXK.view.fov});
    txToast("🌅 “"+S.name+"” is now the background");
  } else {
    if(kind!=="3d") setKind("3d");
    if(window.RS3D && window.RS3D.setSky) window.RS3D.setSky(S);
    else window.RS3D_pendingSky=S;          // 3D still starting: it picks this up
    txToast("🌅 “"+S.name+"” surrounds the 3D scene");
  }
}

/* ---------- export: panorama PNG / this view ---------- */
function txSkyExport(b){
  txSub(b,"Export");
  txFmtChips(b,txSkyBuild);                                   // v2.9.4: Auto (JPEG) · PNG · JPEG
  var g=txEl("div","txbtns"); b.appendChild(g);
  [[2048,"Panorama 2K"],[4096,"Panorama 4K"],[8192,"Panorama 8K"]].forEach(function(x){
    var e=txEl("button","btn"+(x[0]===4096?" primary":""),x[1]); e.addEventListener("click",function(){ txSkyPano(x[0]); }); g.appendChild(e);
  });
  var v=txEl("button","btn","This view PNG"); v.addEventListener("click",txSkyShot); g.appendChild(v);
  var note=txEl("div","txnote"); note.id="txSkyNote";
  note.textContent="Panoramas are 2:1 (e.g. 4096 × 2048), the shape game engines use for sky domes and skyboxes, drawn at the current moment of the animation. "+
    (txFmtFor("sky")==="jpeg"?"JPEG: visually lossless (Sensor Studio's quality check), much smaller.":"PNG: exact, written strip by strip so big ones fit in a phone's memory.");
  b.appendChild(note);
  var res=txEl("div","exresult"); res.id="txSkyRes";
  res.innerHTML='<div class="exprev" id="txSkyResPrev"></div><div class="exinfo" id="txSkyResInfo"></div>';
  var rr=txEl("div","row2"), sh=txEl("button","btn primary","📤 Share / Save"), dl=txEl("button","btn","⬇ Download");
  sh.addEventListener("click",function(){ if(TXK.result){ TXE.result=TXK.result; txShareResult(); } });
  dl.addEventListener("click",function(){ if(TXK.result) txDownload(TXK.result); });
  rr.appendChild(sh); rr.appendChild(dl); res.appendChild(rr); b.appendChild(res);
}
function txSkyResult(file,info){
  TXK.result=[file];
  var p=$("txSkyResPrev"); p.innerHTML=""; var im=document.createElement("img"); im.src=URL.createObjectURL(file); p.appendChild(im);
  $("txSkyResInfo").textContent=file.name+" · "+info+" · "+(file.size>1048576?(file.size/1048576).toFixed(1)+" MB":Math.round(file.size/1024)+" KB");
  $("txSkyRes").classList.add("show"); txStatus("Export ready.");
}
async function txSkyPano(W){
  if(TXK.busy) return;
  var H=W/2, note=$("txSkyNote"), fmt=txFmtFor("sky");
  TXK.busy=true; $("txBusy").classList.add("show");
  var strip=document.createElement("canvas"), P=null, out=null;
  try{
    P=RSSky.makePainter(strip);
    if(W>(P.maxSize||4096)){ var m=P.maxSize; note.textContent="⚠ This device's graphics can draw "+m+" px wide at most; making "+m+" × "+(m/2)+"."; note.classList.add("warn"); W=m; H=W/2; }
    // JPEG needs the whole picture once; if this browser can't hold it, write PNG strip by strip instead
    if(fmt==="jpeg" && !TxCaps.canvas(W)){ fmt="png"; note.textContent="This browser can't hold a "+W+"-wide picture at once, so it's saved as PNG, strip by strip."; }
    var t=performance.now()/1000, sh=256, y=0, blob, png=null, ox=null;
    if(fmt==="png") png=new TexEngine.PngStream(W,H,3);
    else { out=document.createElement("canvas"); out.width=W; out.height=H; ox=out.getContext("2d"); }
    var px=new Uint8Array(W*sh*4), rgb=new Uint8Array(W*sh*3);
    while(y<H){
      var hh=Math.min(sh,H-y);
      P.draw(TXK.S,t,W,hh,{mode:"pano"},[0,y,W,H]);
      if(png){
        // read the strip back (WebGL rows come bottom-up) and add it to the PNG
        var gl=P.gl, buf=px.subarray(0,W*hh*4); gl.readPixels(0,0,W,hh,gl.RGBA,gl.UNSIGNED_BYTE,buf);
        var o=rgb.subarray(0,W*hh*3);
        for(var r=0;r<hh;r++){ var src=(hh-1-r)*W*4, dst=r*W*3; for(var x=0;x<W;x++){ o[dst+x*3]=buf[src+x*4]; o[dst+x*3+1]=buf[src+x*4+1]; o[dst+x*3+2]=buf[src+x*4+2]; } }
        await png.add(o);
      } else ox.drawImage(strip,0,y);
      y+=hh; txStatus("Drawing panorama… "+Math.round(y/H*100)+"%"); await txPause();
    }
    if(png) blob=await png.finish();
    else { txStatus("Choosing JPEG quality…"); await txPause(); blob=await txJpeg(out); }
    var f=new File([blob],txCurrentName()+"_sky_"+W+"x"+H+"."+txExt(fmt),{type:blob.type});
    if(blob.lsQuality) f.lsQuality=blob.lsQuality;
    txSkyResult(f,W+" × "+H+" panorama (equirectangular)"+(blob.lsQuality?" · JPEG "+Math.round(blob.lsQuality*100)+"%":" · PNG"));
    note.classList.remove("warn");
  }catch(e){ console.error(e); note.textContent="Export failed: "+e.message+" — try a smaller size."; note.classList.add("warn"); }
  finally{
    if(out) txRelease(out);
    if(P){ var lose=P.gl.getExtension("WEBGL_lose_context"); if(lose) lose.loseContext(); }
    TXK.busy=false; $("txBusy").classList.remove("show");
  }
}
async function txSkyShot(){
  var r=$("txStage").getBoundingClientRect(), dpr=Math.min(window.devicePixelRatio||1,2);
  var c=document.createElement("canvas"), P=RSSky.makePainter(c);
  P.draw(TXK.S,performance.now()/1000,Math.round(r.width*dpr),Math.round(r.height*dpr),Object.assign({},TXK.view,{mode:"look"}));
  var blob=await txBlob(c,"png");
  var lose=P.gl.getExtension("WEBGL_lose_context"); if(lose) lose.loseContext();
  txSkyResult(new File([blob],txCurrentName()+"_sky_view.png",{type:"image/png"}),c.width+" × "+c.height+" view");
}

// a small panorama thumbnail (Texture Library)
function txSkyThumb(){
  var c=document.createElement("canvas"), P=RSSky.makePainter(c);
  P.draw(TXK.S,performance.now()/1000,192,96,{mode:"pano"});
  var t=document.createElement("canvas"); t.width=96; t.height=96;
  t.getContext("2d").drawImage(c,48,0,96,96,0,0,96,96);
  var lose=P.gl.getExtension("WEBGL_lose_context"); if(lose) lose.loseContext();
  return t.toDataURL("image/jpeg",0.8);
}
