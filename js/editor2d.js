/* Living Scene · editor2d.js
   The point editor panel: body part, motion, sliders, area, range channels, delete; tap-to-place on the stage.
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

/* ---------- editor ---------- */
function select(idx){ selected=idx; positionHandles(); showEditor(); }
function showEditor(){
  var ed=$("editor"), no=$("noSel");
  if(selected<0 || !handles[selected]){ ed.classList.remove("show"); no.style.display="block"; return; }
  ed.classList.add("show"); no.style.display="none";
  var h=handles[selected];
  var isA=(h.type==="anchor");
  $("edName").textContent=isA?"⚓ Anchor":h.name;
  $("ptOnly").style.display=isA?"none":"block";          // anchors only have an area
  $("testBtn").style.display=isA?"none":"";
  renderAreaUI(h);
  if(isA) return;
  // name row
  buildChips($("nameRow"),PARTS.map(function(p){return p.name;}),h.name,function(nm){
    var p=partByName(nm); h.name=nm; h.motion=p.motion; h.amp=p.amp; h.rad=p.rad;
    h.el.querySelector(".lbl").textContent=nm;
    showEditor(); positionHandles(); save();
  });
  // "Path" only shows once this point has a recorded path
  var mList=MOTIONS.filter(function(m){ return m!=="path" || h.path; });
  buildChips($("motionRow"),mList.map(function(m){return MOTION_LABEL[m];}),MOTION_LABEL[h.motion],function(lbl){
    for(var i=0;i<MOTIONS.length;i++) if(MOTION_LABEL[MOTIONS[i]]===lbl) h.motion=MOTIONS[i];
    positionHandles(); showEditor(); save();
  });
  $("ampSlider").value=Math.round(h.amp*100); $("ampNum").textContent=h.amp.toFixed(1)+"×";
  $("radSlider").value=Math.round(h.rad*100); $("radNum").textContent=Math.round(h.rad*100)+"%";
  // v2 fields
  $("frqSlider").value=Math.round(h.freq*100); $("frqNum").textContent=h.freq.toFixed(1)+"×";
  var phd=Math.round(((h.phase*180/Math.PI)%360+360)%360); $("phSlider").value=phd; $("phNum").textContent=phd+"°";
  $("customBox").style.display=h.motion==="custom"?"block":"none";
  $("angSlider").value=h.angle; $("angNum").textContent=Math.round(h.angle)+"°";
  $("crotSlider").value=h.rotDeg; $("crotNum").textContent=Math.round(h.rotDeg)+"°";
  $("sclSlider").value=Math.round(h.scl*100); $("sclNum").textContent=Math.round(h.scl*100)+"%";
  buildChips($("waveRow"),WAVES.map(function(w){return w.l;}),(WAVES.filter(function(w){return w.v===h.wave;})[0]||WAVES[0]).l,function(lbl){
    WAVES.forEach(function(w){ if(w.l===lbl) h.wave=w.v; }); showEditor(); positionHandles(); save();
  });
  buildChips($("pathModeRow"),["Ping-pong","Loop"],h.pathMode==="loop"?"Loop":"Ping-pong",function(lbl){
    h.pathMode=lbl==="Loop"?"loop":"pingpong"; showEditor(); save();
  });
  $("pathModeRow").style.display=h.path?"flex":"none";
  $("pathClear").style.display=h.path?"inline-block":"none";
  $("pathHint").textContent=h.path
    ? "Recorded "+h.path.dur.toFixed(1)+" s path. Amount scales it, Speed retimes it. Record again to replace it."
    : "Tap Record, then drag this point on the stage. Let go to finish (max 8 s). Play repeats your drag.";
  renderChans2D();
}
/* v2.7: Area section (shape chips + sliders) */
var AREA_SHAPES=[["circle","Circle"],["oval","Oval"],["poly","Custom"]];
function renderAreaUI(h){
  var A=h.area||(h.area={shape:"circle"});
  buildChips($("areaRow"),AREA_SHAPES.map(function(a){return a[1];}),(AREA_SHAPES.filter(function(a){return a[0]===A.shape;})[0]||AREA_SHAPES[0])[1],function(lbl){
    var v=AREA_SHAPES.filter(function(a){return a[1]===lbl;})[0][0];
    if(v==="poly"){
      // start from the current outline (8 corners) so you can reshape it right away
      if(!(A.pts&&A.pts.length>2)){
        var O=areaOutline(h), pts=[]; for(var i=0;i<O.length;i+=7) pts.push([Math.round((O[i][0]-h.x)*10)/10,Math.round((O[i][1]-h.y)*10)/10]);
        A.pts=pts; if(A.feather==null) A.feather=0.03;
      }
    }
    if(v==="oval"){ if(!A.ry) A.ry=0.6; if(A.rot==null) A.rot=0; }
    A.shape=v; A._v=(A._v||0)+1;
    renderAreaUI(h); positionHandles(); save();
  });
  var isPt=(h.type!=="anchor");
  $("wholeRow").style.display=isPt?"flex":"none"; $("wholeHint").style.display=isPt?"block":"none";
  $("wholeBtn").setAttribute("aria-pressed",h.whole?"true":"false");
  $("wholeHint").textContent=h.whole?"On: this point's motion carries the whole image (⚓ anchors still hold)."
                                    :"Off: only this point's area moves; the rest of the image stays still.";
  $("radBox").style.display=A.shape==="poly"?"none":"block";
  $("radSlider").value=Math.round(h.rad*100); $("radNum").textContent=Math.round(h.rad*1000)/10+"%";
  $("ovalBox").style.display=A.shape==="oval"?"block":"none";
  $("ovySlider").value=Math.round((A.ry||1)*100); $("ovyNum").textContent=Math.round((A.ry||1)*100)+"%";
  $("ovrSlider").value=A.rot||0; $("ovrNum").textContent=(A.rot||0)+"°";
  $("polyBox").style.display=A.shape==="poly"?"block":"none";
  var fe=A.feather==null?0.03:A.feather; $("feaSlider").value=fe*100; $("feaNum").textContent=Math.round(fe*1000)/10+"%";
}
/* v2.2: 2D range channels */
var CH2D={types:[
    {v:"move", l:"Move", unit:"%", lo:-25,hi:25,step:0.5, dir:true, rnd:8},
    {v:"twist",l:"Twist",unit:"°", lo:-60,hi:60,step:1, rnd:15},
    {v:"scale",l:"Scale",unit:"%", lo:-40,hi:40,step:1, rnd:10}], axes:null};
var live2d=false;
function renderChans2D(){
  var h=hsel(); if(!h) return;
  if(h.activeCh!=null && h.activeCh>=h.ch.length) h.activeCh=-1;
  buildChannelUI($("chans2d"),h.ch,CH2D,function(rerender){ if(rerender) renderChans2D(); positionHandles(); save(); },
    {active:h.activeCh, onSelect:function(i){ h.activeCh=i; renderChans2D(); positionHandles(); }});
}
function addChan2D(t){
  var h=hsel(); if(!h) return;
  var c={t:t,min:t==="scale"?-10:-8,max:t==="scale"?10:8,speed:1,phase:0,wave:"sine"};   // big enough to grab on stage
  if(t==="move") c.ang=-90;
  if(t==="twist"){ c.min=-10; c.max=10; }
  h.ch.push(c); h.activeCh=h.ch.length-1; renderChans2D(); positionHandles(); save();   // new channel opens on stage
}
function buildChips(container,labels,current,onPick){
  container.innerHTML="";
  labels.forEach(function(lbl){
    var b=document.createElement("button");
    b.className="pill"; b.setAttribute("aria-pressed",lbl===current?"true":"false");
    b.textContent=lbl;
    b.addEventListener("click",function(){ onPick(lbl); });
    container.appendChild(b);
  });
}

$("ampSlider").addEventListener("input",function(){ if(selected<0)return; handles[selected].amp=(+this.value)/100; $("ampNum").textContent=handles[selected].amp.toFixed(1)+"×"; positionHandles(); save(); });
$("radSlider").addEventListener("input",function(){ if(selected<0)return; handles[selected].rad=(+this.value)/100; $("radNum").textContent=Math.round(handles[selected].rad*1000)/10+"%"; positionHandles(); save(); });
$("ovySlider").addEventListener("input",function(){ var h=hsel(); if(!h)return; h.area.ry=(+this.value)/100; $("ovyNum").textContent=this.value+"%"; positionHandles(); save(); });
$("ovrSlider").addEventListener("input",function(){ var h=hsel(); if(!h)return; h.area.rot=+this.value; $("ovrNum").textContent=this.value+"°"; positionHandles(); save(); });
$("feaSlider").addEventListener("input",function(){ var h=hsel(); if(!h)return; h.area.feather=(+this.value)/100; $("feaNum").textContent=this.value+"%"; save(); });
$("testBtn").addEventListener("click",function(){ if(selected<0)return; handles[selected]._testUntil=performance.now()+2400; });
/* v2 point controls */
function hsel(){ return selected>=0?handles[selected]:null; }
$("frqSlider").addEventListener("input",function(){ var h=hsel(); if(!h)return; h.freq=(+this.value)/100; $("frqNum").textContent=h.freq.toFixed(1)+"×"; save(); });
$("phSlider").addEventListener("input",function(){ var h=hsel(); if(!h)return; h.phase=(+this.value)*Math.PI/180; $("phNum").textContent=this.value+"°"; save(); });
$("angSlider").addEventListener("input",function(){ var h=hsel(); if(!h)return; h.angle=+this.value; $("angNum").textContent=this.value+"°"; positionHandles(); save(); });
$("crotSlider").addEventListener("input",function(){ var h=hsel(); if(!h)return; h.rotDeg=+this.value; $("crotNum").textContent=this.value+"°"; save(); });
$("sclSlider").addEventListener("input",function(){ var h=hsel(); if(!h)return; h.scl=(+this.value)/100; $("sclNum").textContent=this.value+"%"; save(); });
$("recBtn").addEventListener("click",function(){
  if(!hsel()) return;
  if(mode!=="rig") setMode("rig");
  setRecArmed(!recArmed);
});
$("ch2Move").addEventListener("click",function(){ addChan2D("move"); });
$("ch2Twist").addEventListener("click",function(){ addChan2D("twist"); });
$("ch2Scale").addEventListener("click",function(){ addChan2D("scale"); });
$("ch2Rand").addEventListener("click",function(){
  var h=hsel(); if(!h) return;
  var types=["move","move","twist","scale"], t=types[Math.floor(Math.random()*types.length)];
  var c=randomizeChannel({t:t,wave:"sine"},CH2D); h.ch.push(c); renderChans2D(); save();
});
$("ch2Live").addEventListener("click",function(){ live2d=!live2d; this.setAttribute("aria-pressed",live2d?"true":"false"); });
$("pathClear").addEventListener("click",function(){ var h=hsel(); if(!h)return; h.path=null; if(h.motion==="path") h.motion="sway"; showEditor(); positionHandles(); save(); });
$("delPt").addEventListener("click",function(){
  if(selected<0)return; var h=handles[selected];
  if(recArmed) setRecArmed(false);
  removeHandleEls(h);
  handles.splice(selected,1); selected=-1; updateCount(); showEditor(); positionHandles(); save();
});
$("edClose").addEventListener("click",function(){ if(recArmed) setRecArmed(false); selected=-1; showEditor(); positionHandles(); });

/* tap empty stage to add a point (rig mode) */
var downX=0,downY=0,downOnHandle=false;
/* v2.7: drawing an area — tap to add corners, or drag a finger to trace */
var drawing=false, lastDrawS=null;
function stageImg(e){ var r=$("stage").getBoundingClientRect(); return {im:toImage(e.clientX-r.left,e.clientY-r.top), sx:e.clientX, sy:e.clientY}; }
$("rig").addEventListener("pointerdown",function(e){
  if(drawMode){
    e.stopPropagation(); downOnHandle=true;
    var p=stageImg(e); drawMode.pts.push(p.im); drawing=true; lastDrawS=[p.sx,p.sy];
    try{ $("rig").setPointerCapture(e.pointerId); }catch(_){}
    renderModebar(); positionHandles(); return;
  }
  if(mode!=="rig") return;
  if(e.target.closest(".handle,.ak,.ghost,.tip,.rh")){ downOnHandle=true; return; }
  downOnHandle=false; downX=e.clientX; downY=e.clientY;
});
$("rig").addEventListener("pointermove",function(e){
  if(!drawMode||!drawing) return;
  var p=stageImg(e);
  if(Math.hypot(p.sx-lastDrawS[0],p.sy-lastDrawS[1])>12){ drawMode.pts.push(p.im); lastDrawS=[p.sx,p.sy]; renderModebar(); positionHandles(); }
});
$("rig").addEventListener("pointerup",function(e){
  if(drawMode){ drawing=false; return; }
  if(mode!=="rig"||downOnHandle||viewGesture) return;      // a pan/pinch is not a tap
  var moved=Math.abs(e.clientX-downX)+Math.abs(e.clientY-downY);
  if(moved>10) return;
  var r=$("stage").getBoundingClientRect();
  var im=toImage(e.clientX-r.left, e.clientY-r.top);
  if(im[0]<-0.2*imgW||im[0]>1.2*imgW||im[1]<-0.2*imgH||im[1]>1.2*imgH) return;
  // v2.7: don't add right away — drop a marker you can drag, then confirm in the bar
  startGhost(im[0],im[1]);
});

$("addPt").addEventListener("click",function(){ startGhost(imgW*0.5,imgH*0.4); });
$("addAnchor").addEventListener("click",function(){ startGhost(imgW*0.5,imgH*0.4); });
$("drawArea").addEventListener("click",function(){ startDraw("point",null); });
$("redrawArea").addEventListener("click",function(){ var h=hsel(); if(h) startDraw(h.type,h); });
$("autoRig").addEventListener("click",autoRig);
$("clearRig").addEventListener("click",clearRig);

/* v2.7.2: per-point "Move whole image" switch */
$("wholeBtn").addEventListener("click",function(){
  var h=hsel(); if(!h||h.type==="anchor") return;
  h.whole=!h.whole; renderAreaUI(h); positionHandles(); save();
});
