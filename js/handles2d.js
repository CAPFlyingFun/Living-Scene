/* Living Scene · handles2d.js
   On-stage points: create/drag, path recording, direction arrows, range handles, area outline knobs, place-then-add and draw modes.
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

/* ---------- handles UI ---------- */
function addHandle(x,y,part,noSave){
  part=part||PARTS[PARTS.length-1]; // Custom
  var h=newHandleData({x:x,y:y,name:part.name,motion:part.motion,amp:part.amp,rad:part.rad});
  makeHandleEls(h);
  handles.push(h);
  var idx=handles.length-1;
  positionHandles();
  updateCount();
  select(idx);
  if(!noSave) save();
  return idx;
}
/* v2: one place that fills in every per-point field (old saves get sensible defaults) */
function newHandleData(r){
  return {x:r.x,y:r.y,name:r.name,motion:r.motion,amp:r.amp,rad:r.rad,phase:r.phase||0,
    freq:r.freq||1, wave:r.wave||"sine", angle:(r.angle==null?-90:r.angle), rotDeg:r.rotDeg||0, scl:r.scl||0,
    path:r.path||null, pathMode:r.pathMode||"pingpong",
    ch:(r.ch||[]).map(function(c){ return Object.assign({},c); }),   // v2.2 range channels
    type:r.type==="anchor"?"anchor":"point",                       // v2.7 ⚓ anchors freeze their area
    whole:!!r.whole,                                                 // v2.7.2 move the whole image (off = local only)
    area:r.area?JSON.parse(JSON.stringify(r.area)):{shape:"circle"}, // v2.7 circle / oval / poly
    _testUntil:0, el:null};
}

/* v2: path recording state. recArmed = waiting for a drag; rec = the drag being captured */
var recArmed=false, rec=null, REC_MAX=8000;
function setRecArmed(v){
  recArmed=v; $("recBtn").setAttribute("aria-pressed",v?"true":"false");
  $("recBtn").textContent=v?"● Armed — drag the point now":"● Record path";
  if(selected>=0&&handles[selected]) handles[selected].el.classList.toggle("rec",v);
}
function finishRecording(){
  if(!rec) return;
  var h=handles[rec.idx], S=rec.samples;
  h.el.classList.remove("rec");                    // the point stays home; the drag becomes its motion
  if(S.length>=3){
    var dur=Math.max(0.25,S[S.length-1][0]);
    // resample to 60 evenly-timed steps so playback speed matches how you dragged
    var pts=[], N=60, si=0;
    for(var i=0;i<N;i++){
      var tt=dur*i/(N-1);
      while(si<S.length-2 && S[si+1][0]<tt) si++;
      var a=S[si], b=S[Math.min(S.length-1,si+1)], span=Math.max(1e-6,b[0]-a[0]), f=Math.max(0,Math.min(1,(tt-a[0])/span));
      pts.push([Math.round((a[1]+(b[1]-a[1])*f)*10)/10, Math.round((a[2]+(b[2]-a[2])*f)*10)/10]);
    }
    h.path={pts:pts,dur:Math.round(dur*100)/100}; h.motion="path"; h.amp=1;
  }
  rec=null; setRecArmed(false); positionHandles(); showEditor(); save();
}

function attachHandleEvents(el,idxInit){
  el.addEventListener("pointerdown",function(e){
    if(!canEdit() || drawMode) return;         // Rig mode, or Play with 🦴 bones shown (not while drawing)
    // let this bubble to #rig so its handler marks downOnHandle=true (prevents stray adds)
    var idx=handles.indexOf(handleByEl(el)); if(idx<0) return;
    if(recArmed && idx===selected){
      // start capturing a path instead of moving the rest position
      var h0=handles[idx];
      rec={idx:idx, ox:h0.x, oy:h0.y, start:performance.now(), samples:[[0,0,0]]};
    } else { if(recArmed) setRecArmed(false); select(idx); }
    dragIdx=idx; dragMoved=false;
    try{ el.setPointerCapture(e.pointerId); }catch(_){}
    el.style.cursor="grabbing";
  });
  el.addEventListener("pointermove",function(e){
    if(dragIdx<0) return;
    var r=$("stage").getBoundingClientRect();
    var im=toImage(e.clientX-r.left, e.clientY-r.top);
    var h=handles[dragIdx];
    var nx=Math.max(-0.15*imgW,Math.min(1.15*imgW,im[0]));
    var ny=Math.max(-0.15*imgH,Math.min(1.15*imgH,im[1]));
    dragMoved=true;
    if(rec){
      // recording: the point's home stays put; the offset drives a live preview of the mesh
      rec.cur=[nx-rec.ox, ny-rec.oy];
      var el2=performance.now()-rec.start, last=rec.samples[rec.samples.length-1];
      if(el2-last[0]*1000>25) rec.samples.push([el2/1000, rec.cur[0], rec.cur[1]]);
      if(el2>REC_MAX){ finishRecording(); dragIdx=-1; }
    } else { h.x=nx; h.y=ny; }
    positionHandles();
  });
  var up=function(e){
    if(rec){ finishRecording(); }
    else if(dragIdx>=0){ save(); }
    el.style.cursor="grab";
    dragIdx=-1;
  };
  el.addEventListener("pointerup",up);
  el.addEventListener("pointercancel",up);
}
function handleByEl(el){ for(var i=0;i<handles.length;i++){ if(handles[i].el===el) return handles[i]; } return null; }
var dragIdx=-1, dragMoved=false;

/* v2: a point = its circle + (for Custom) a draggable arrow tip, MotionLeap-style.
   The arrow shows the direction the point travels; its length = Amount. */
var ARROW_K=0.084;                 // arrow length per 1.0× Amount, as a fraction of figure height
function makeHandleEls(h){
  var el=document.createElement("div");
  el.className="handle"+(h.motion==="pinned"?" pinned":"");
  el.innerHTML='<span class="core"></span><span class="lbl"></span>';
  el.querySelector(".lbl").textContent=h.name;
  $("rig").appendChild(el); h.el=el;
  attachHandleEvents(el);
  var tip=document.createElement("div"); tip.className="tip"; $("rig").appendChild(tip); h.tipEl=tip;
  var dragging=false;
  tip.addEventListener("pointerdown",function(e){
    if(!canEdit()) return; e.stopPropagation(); dragging=true; downOnHandle=true;
    var idx=handles.indexOf(h); if(idx>=0&&idx!==selected) select(idx);
    try{ tip.setPointerCapture(e.pointerId); }catch(_){}
  });
  tip.addEventListener("pointermove",function(e){
    if(!dragging) return;
    var r=$("stage").getBoundingClientRect(), im=toImage(e.clientX-r.left,e.clientY-r.top);
    var vx=im[0]-h.x, vy=im[1]-h.y, len=Math.sqrt(vx*vx+vy*vy);
    h.angle=Math.round(Math.atan2(vy,vx)*180/Math.PI);
    h.amp=Math.max(0,Math.min(3,len/(imgH*ARROW_K)));
    positionHandles(); if(handles[selected]===h) showEditor();
  });
  var up=function(){ if(dragging){ dragging=false; save(); } };
  tip.addEventListener("pointerup",up); tip.addEventListener("pointercancel",up);
}
function removeHandleEls(h){
  if(h.el&&h.el.parentNode) h.el.parentNode.removeChild(h.el);
  if(h.tipEl&&h.tipEl.parentNode) h.tipEl.parentNode.removeChild(h.tipEl);
}

function positionHandles(){
  var svg="";
  for(var i=0;i<handles.length;i++){
    var h=handles[i], rc=(rec&&rec.idx===i&&rec.cur)?rec.cur:null;
    var s=rc?toScreen(h.x+rc[0],h.y+rc[1]):toScreen(h.x,h.y);
    h.el.style.left=s[0]+"px"; h.el.style.top=s[1]+"px";
    var isA=(h.type==="anchor");
    h.el.classList.toggle("pinned",h.motion==="pinned" && !isA);
    h.el.classList.toggle("anchor",isA);
    h.el.classList.toggle("sel",i===selected);
    if(isA!==!!h._shownAsAnchor){                       // swap the dot for ⚓ (or back)
      h.el.querySelector(".core").textContent=isA?"⚓":"";
      h.el.querySelector(".lbl").textContent=isA?"Anchor":h.name;
      h._shownAsAnchor=isA;
    }
    // direction arrow for Custom points (back-and-forth line, so we draw it both ways faintly)
    var showTip=(h.motion==="custom" && !isA);
    if(h.tipEl) h.tipEl.classList.toggle("show",showTip);
    if(showTip){
      var ang=h.angle*Math.PI/180, L=h.amp*imgH*ARROW_K;
      var e2=toScreen(h.x+Math.cos(ang)*L, h.y+Math.sin(ang)*L), b2=toScreen(h.x-Math.cos(ang)*L, h.y-Math.sin(ang)*L);
      h.tipEl.style.left=e2[0]+"px"; h.tipEl.style.top=e2[1]+"px";
      var oneWay=(h.wave==="saw"), col=i===selected?"#ff8b3d":"#9fd0e6";
      if(!oneWay) svg+='<line x1="'+s[0]+'" y1="'+s[1]+'" x2="'+b2[0]+'" y2="'+b2[1]+'" stroke="'+col+'" stroke-width="2" stroke-dasharray="4 5" opacity=".6"/>';
      svg+='<line x1="'+s[0]+'" y1="'+s[1]+'" x2="'+e2[0]+'" y2="'+e2[1]+'" stroke="'+col+'" stroke-width="3" stroke-linecap="round"/>';
      // arrowhead
      var dx=e2[0]-s[0], dy=e2[1]-s[1], dl=Math.max(1,Math.sqrt(dx*dx+dy*dy)), ux=dx/dl, uy=dy/dl;
      var hx=e2[0]-ux*16, hy=e2[1]-uy*16;
      svg+='<polygon points="'+(e2[0]-ux*12)+','+(e2[1]-uy*12)+' '+(hx-uy*7)+','+(hy+ux*7)+' '+(hx+uy*7)+','+(hy-ux*7)+'" fill="'+col+'"/>';
    }
  }
  svg+=areaOverlay2D();
  svg+=rangeOverlay2D();
  svg+=placeDrawOverlay();
  $("arrows").innerHTML=svg;
}

/* ---------- v2.7: dashed area outline + shape knobs for the selected point/anchor ----------
   circle: one round knob = size.  oval: round knob = width + turn, square knob = height.
   custom: square knobs = corners, dashed ＋ knobs between them add a corner when dragged. */
var akPool=[], akDrag=null;
function akEl(i){
  if(akPool[i]) return akPool[i];
  var el=document.createElement("div"); el.className="ak"; $("rig").appendChild(el); akPool[i]=el;
  el.addEventListener("pointerdown",function(e){
    if(!el._ak) return; e.stopPropagation(); downOnHandle=true;
    var h=hsel(); if(!h) return;
    akDrag=Object.assign({},el._ak);
    if(akDrag.t==="mid"){                       // insert a new corner, then keep dragging it
      var P=h.area.pts; if(P.length<64){ P.splice(akDrag.i+1,0,[akDrag.x,akDrag.y]); h.area._v=(h.area._v||0)+1; akDrag={t:"v",i:akDrag.i+1}; }
      else { akDrag=null; return; }
    }
    try{ el.setPointerCapture(e.pointerId); }catch(_){}
  });
  el.addEventListener("pointermove",function(e){ if(akDrag) dragAreaKnob(e); });
  var up=function(){ if(akDrag){ akDrag=null; showEditor(); save(); } };
  el.addEventListener("pointerup",up); el.addEventListener("pointercancel",up);
  return el;
}
function areaOverlay2D(){
  var h=(selected>=0&&kind==="2d"&&canEdit())?handles[selected]:null, n=0, out="";
  if(h && !drawMode){
    var A=h.area||(h.area={shape:"circle"}), O=areaOutline(h).map(function(p){ return toScreen(p[0],p[1]); });
    var col=h.type==="anchor"?"#9fd0e6":"#ff8b3d";
    out+='<polygon points="'+O.map(function(p){return p[0]+","+p[1];}).join(" ")+'" fill="'+(h.type==="anchor"?"rgba(110,168,196,.10)":"rgba(255,139,61,.07)")+'" stroke="'+col+'" stroke-width="2" stroke-dasharray="7 6"/>';
    var sig=Math.max(1,h.rad*imgH), place=function(el,ip,role,cls,txt){
      var sp=toScreen(ip[0],ip[1]); el.style.left=sp[0]+"px"; el.style.top=sp[1]+"px";
      el.className="ak show"+(cls?" "+cls:""); el.textContent=txt||""; el._ak=role; };
    if(A.shape==="poly" && A.pts){
      var P=A.pts;
      for(var i=0;i<P.length;i++){
        place(akEl(n++),[h.x+P[i][0],h.y+P[i][1]],{t:"v",i:i},"");
        var nx=P[(i+1)%P.length], mx=(P[i][0]+nx[0])/2, my=(P[i][1]+nx[1])/2;
        place(akEl(n++),[h.x+mx,h.y+my],{t:"mid",i:i,x:mx,y:my},"mid","+");
      }
    } else {
      var ov=(A.shape==="oval"), r=ov?(A.rot||0)*Math.PI/180:0, ry=ov?sig*(A.ry||1):sig;
      place(akEl(n++),[h.x+Math.cos(r)*sig,h.y+Math.sin(r)*sig],{t:"rx"},"round");
      if(ov) place(akEl(n++),[h.x-Math.sin(r)*ry,h.y+Math.cos(r)*ry],{t:"ry"},"");
    }
  }
  for(var k=n;k<akPool.length;k++){ akPool[k].className="ak"; akPool[k]._ak=null; }
  return out;
}
function dragAreaKnob(e){
  var h=hsel(); if(!h) return;
  var r=$("stage").getBoundingClientRect(), im=toImage(e.clientX-r.left,e.clientY-r.top);
  var vx=im[0]-h.x, vy=im[1]-h.y, A=h.area;
  if(akDrag.t==="v"){ A.pts[akDrag.i]=[Math.round(vx*10)/10,Math.round(vy*10)/10]; A._v=(A._v||0)+1; }
  else if(akDrag.t==="rx"){
    h.rad=Math.max(0.01,Math.min(3,Math.hypot(vx,vy)/imgH));
    if(A.shape==="oval") A.rot=Math.round(Math.atan2(vy,vx)*180/Math.PI);
  } else if(akDrag.t==="ry"){
    var rr=(A.rot||0)*Math.PI/180, perp=-vx*Math.sin(rr)+vy*Math.cos(rr);
    A.ry=Math.max(0.05,Math.min(8,Math.abs(perp)/Math.max(1,h.rad*imgH)));
  }
  positionHandles();
}

/* ---------- v2.7: place-then-add + draw-an-area modes ---------- */
var ghost=null, ghostEl=null, drawMode=null;    // drawMode = {pts:[], kind:"point"|"anchor", target:handle|null}
function placeDrawOverlay(){
  if(!ghostEl){
    ghostEl=document.createElement("div"); ghostEl.className="ghost"; $("rig").appendChild(ghostEl);
    var gd=false;
    ghostEl.addEventListener("pointerdown",function(e){ e.stopPropagation(); downOnHandle=true; gd=true; try{ghostEl.setPointerCapture(e.pointerId);}catch(_){} });
    ghostEl.addEventListener("pointermove",function(e){ if(!gd||!ghost) return; var r=$("stage").getBoundingClientRect(), im=toImage(e.clientX-r.left,e.clientY-r.top); ghost.x=im[0]; ghost.y=im[1]; positionHandles(); });
    var gu=function(){ gd=false; }; ghostEl.addEventListener("pointerup",gu); ghostEl.addEventListener("pointercancel",gu);
  }
  var showG=!!ghost && kind==="2d" && mode==="rig";
  ghostEl.classList.toggle("show",showG);
  if(showG){ var g=toScreen(ghost.x,ghost.y); ghostEl.style.left=g[0]+"px"; ghostEl.style.top=g[1]+"px"; }
  var out="";
  if(drawMode && drawMode.pts.length){
    var S=drawMode.pts.map(function(p){ return toScreen(p[0],p[1]); });
    var col=drawMode.kind==="anchor"?"#9fd0e6":"#ff8b3d";
    out+='<polyline points="'+S.map(function(p){return p[0]+","+p[1];}).join(" ")+(S.length>2?" "+S[0][0]+","+S[0][1]:"")+'" fill="'+(S.length>2?"rgba(255,255,255,.06)":"none")+'" stroke="'+col+'" stroke-width="2.5" stroke-dasharray="7 5"/>';
    S.forEach(function(p,i){ out+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r="'+(i===0?6:3.5)+'" fill="'+col+'"/>'; });
  }
  return out;
}
function renderModebar(){
  var mb=$("modebar"), html="";
  if(drawMode){
    html='<div class="mbtxt">'+(drawMode.target?"Redraw the shape: tap corners or drag your finger":"Tap corners or drag your finger to outline the area")+' · '+drawMode.pts.length+' pts</div>';
    if(!drawMode.target) html+='<button data-a="kpt" aria-pressed="'+(drawMode.kind==="point")+'">Moves</button><button data-a="kan" aria-pressed="'+(drawMode.kind==="anchor")+'">⚓ Freeze</button>';
    html+='<button data-a="back">↶ corner</button><button data-a="dcancel">✕</button><button class="ok" data-a="done">✓ Done</button>';
  } else if(ghost){
    html='<div class="mbtxt">Drag the marker or tap somewhere else, then choose</div>'+
      '<button class="ok" data-a="gpt">✓ Point</button><button data-a="gan">⚓ Anchor</button><button data-a="gdraw">✏️ Draw</button><button data-a="gcancel">✕</button>';
  }
  mb.innerHTML=html; mb.classList.toggle("show",!!html);
}
$("modebar").addEventListener("pointerdown",function(e){ e.stopPropagation(); });
$("modebar").addEventListener("click",function(e){
  var b=e.target.closest("button"); if(!b) return; e.stopPropagation();
  var a=b.getAttribute("data-a");
  if(a==="gpt"){ var g=ghost; ghost=null; addHandle(g.x,g.y); }
  else if(a==="gan"){ var g2=ghost; ghost=null; addAnchor(g2.x,g2.y); }
  else if(a==="gdraw"){ ghost=null; startDraw("point",null); return; }
  else if(a==="gcancel"){ ghost=null; }
  else if(a==="kpt"){ drawMode.kind="point"; }
  else if(a==="kan"){ drawMode.kind="anchor"; }
  else if(a==="back"){ drawMode.pts.pop(); }
  else if(a==="dcancel"){ drawMode=null; }
  else if(a==="done"){ finishDraw(); return; }
  renderModebar(); positionHandles();
});
function startGhost(x,y){ drawMode=null; ghost={x:x,y:y}; if(mode!=="rig") setMode("rig"); renderModebar(); positionHandles(); }
function startDraw(kindName,target){
  if(mode!=="rig") setMode("rig");
  ghost=null; drawMode={pts:[],kind:kindName,target:target}; renderModebar(); positionHandles();
}
function finishDraw(){
  var D=drawMode; if(!D) return;
  if(D.pts.length<3){ $("modebar").querySelector(".mbtxt").textContent="Need at least 3 corners"; return; }
  var P=simplifyPoly(D.pts);
  drawMode=null; renderModebar();
  if(D.target){
    var h=D.target; h.area={shape:"poly",feather:(h.area&&h.area.feather!=null)?h.area.feather:0.03,
      pts:P.map(function(p){ return [Math.round((p[0]-h.x)*10)/10,Math.round((p[1]-h.y)*10)/10]; })};
    positionHandles(); showEditor(); save(); return;
  }
  // new point at the shape's centre
  var cx=0,cy=0; P.forEach(function(p){ cx+=p[0]; cy+=p[1]; }); cx/=P.length; cy/=P.length;
  var idx=D.kind==="anchor"?addAnchor(cx,cy,true):addHandle(cx,cy,null,true);
  var h2=handles[idx];
  h2.area={shape:"poly",feather:0.03,pts:P.map(function(p){ return [Math.round((p[0]-cx)*10)/10,Math.round((p[1]-cy)*10)/10]; })};
  positionHandles(); showEditor(); save();
}
function addAnchor(x,y,noSave){
  var idx=addHandle(x,y,{name:"Anchor",motion:"pinned",amp:0,rad:0.08},true);
  handles[idx].type="anchor"; handles[idx].area={shape:"circle"};
  positionHandles(); showEditor(); if(!noSave) save();
  return idx;
}

/* v2.3: Blender-style range handles for the active 2D channel.
   Blue = Min, orange = Max. Move: drag Max anywhere (sets direction + reach), Min slides along the line.
   Twist: drag around the ring. Scale: drag in/out. The faint circles mark the far ends (the "ghost"). */
var rhMin=null, rhMax=null, rhDrag=null;
function rangeChan(){
  var h=(selected>=0)?handles[selected]:null;
  if(!h||kind!=="2d"||!canEdit()||h.activeCh==null||h.activeCh<0||!h.ch[h.activeCh]) return null;
  return {h:h,c:h.ch[h.activeCh]};
}
function rangePts(h,c){
  var s=toScreen(h.x,h.y), R=56;
  if(c.t==="move"){
    var a=(c.ang||0)*Math.PI/180, f=function(v){ var d=v/100*imgH; return toScreen(h.x+Math.cos(a)*d,h.y+Math.sin(a)*d); };
    return {s:s,min:f(c.min),max:f(c.max)};
  }
  if(c.t==="twist"){
    var g=function(v){ var t=(v-90)*Math.PI/180; return [s[0]+Math.cos(t)*R,s[1]+Math.sin(t)*R]; };
    return {s:s,min:g(c.min),max:g(c.max),R:R};
  }
  var R2=40; return {s:s,min:[s[0]+R2*(1+c.min/100),s[1]],max:[s[0]+R2*(1+c.max/100),s[1]+0.01],R:R2};
}
function rangeOverlay2D(){
  if(!rhMin){
    rhMin=document.createElement("div"); rhMin.className="rh min"; rhMin.textContent="MIN";
    rhMax=document.createElement("div"); rhMax.className="rh max"; rhMax.textContent="MAX";
    $("rig").appendChild(rhMin); $("rig").appendChild(rhMax);
    [rhMin,rhMax].forEach(function(el){
      el.addEventListener("pointerdown",function(e){ e.stopPropagation(); downOnHandle=true; rhDrag=(el===rhMin?"min":"max"); try{el.setPointerCapture(e.pointerId);}catch(_){} });
      el.addEventListener("pointermove",function(e){ if(rhDrag) dragRange2D(e); });
      var up=function(){ if(rhDrag){ rhDrag=null; renderChans2D(); save(); } };
      el.addEventListener("pointerup",up); el.addEventListener("pointercancel",up);
    });
  }
  var rc=rangeChan();
  rhMin.classList.toggle("show",!!rc); rhMax.classList.toggle("show",!!rc);
  if(!rc) return "";
  var P=rangePts(rc.h,rc.c), c=rc.c, out="";
  rhMin.style.left=P.min[0]+"px"; rhMin.style.top=P.min[1]+"px";
  rhMax.style.left=P.max[0]+"px"; rhMax.style.top=P.max[1]+"px";
  if(c.t==="move"){
    out+='<line x1="'+P.min[0]+'" y1="'+P.min[1]+'" x2="'+P.max[0]+'" y2="'+P.max[1]+'" stroke="#fff" stroke-width="3" opacity=".85"/>';
    out+='<circle cx="'+P.min[0]+'" cy="'+P.min[1]+'" r="22" fill="none" stroke="#6ea8c4" stroke-dasharray="3 4"/>';
    out+='<circle cx="'+P.max[0]+'" cy="'+P.max[1]+'" r="22" fill="none" stroke="#ff8b3d" stroke-dasharray="3 4"/>';
  } else if(c.t==="twist"){
    out+='<circle cx="'+P.s[0]+'" cy="'+P.s[1]+'" r="'+P.R+'" fill="none" stroke="#fff" stroke-width="1" opacity=".25"/>';
    var pts=[]; for(var k=0;k<=24;k++){ var v=c.min+(c.max-c.min)*k/24, t=(v-90)*Math.PI/180; pts.push((P.s[0]+Math.cos(t)*P.R)+","+(P.s[1]+Math.sin(t)*P.R)); }
    out+='<polyline points="'+pts.join(" ")+'" fill="none" stroke="#fff" stroke-width="4" opacity=".85"/>';
    out+='<line x1="'+P.s[0]+'" y1="'+P.s[1]+'" x2="'+P.min[0]+'" y2="'+P.min[1]+'" stroke="#6ea8c4" stroke-width="2"/>';
    out+='<line x1="'+P.s[0]+'" y1="'+P.s[1]+'" x2="'+P.max[0]+'" y2="'+P.max[1]+'" stroke="#ff8b3d" stroke-width="2"/>';
  } else {
    out+='<circle cx="'+P.s[0]+'" cy="'+P.s[1]+'" r="'+(P.R*(1+c.min/100))+'" fill="none" stroke="#6ea8c4" stroke-width="2"/>';
    out+='<circle cx="'+P.s[0]+'" cy="'+P.s[1]+'" r="'+(P.R*(1+c.max/100))+'" fill="none" stroke="#ff8b3d" stroke-width="2"/>';
  }
  return out;
}
function dragRange2D(e){
  var rc=rangeChan(); if(!rc) return;
  var h=rc.h, c=rc.c, ty=CH2D.types.filter(function(x){return x.v===c.t;})[0];
  var r=$("stage").getBoundingClientRect(), mx=e.clientX-r.left, my=e.clientY-r.top;
  var clamp=function(v){ return Math.round(Math.max(ty.lo,Math.min(ty.hi,v))*10)/10; };
  if(c.t==="move"){
    var im=toImage(mx,my), vx=im[0]-h.x, vy=im[1]-h.y;
    if(rhDrag==="max"){ c.ang=Math.round(Math.atan2(vy,vx)*180/Math.PI); c.max=clamp(Math.hypot(vx,vy)/imgH*100); if(c.min>c.max) c.min=c.max; }
    else { var a=(c.ang||0)*Math.PI/180; c.min=clamp((vx*Math.cos(a)+vy*Math.sin(a))/imgH*100); }
  } else if(c.t==="twist"){
    var s=toScreen(h.x,h.y), v=Math.atan2(my-s[1],mx-s[0])*180/Math.PI+90; if(v>180) v-=360;
    c[rhDrag]=clamp(Math.round(v));
  } else {
    var s2=toScreen(h.x,h.y); c[rhDrag]=clamp(Math.round((Math.hypot(mx-s2[0],my-s2[1])/40-1)*100));
  }
  positionHandles();
}
function updateCount(){ $("ptCount").textContent=handles.length+(handles.length===1?" point":" points"); }

function clearRig(){
  for(var i=0;i<handles.length;i++) removeHandleEls(handles[i]);
  handles=[]; selected=-1; updateCount(); showEditor(); positionHandles(); save();
}

function autoRig(){
  clearRig();
  computeBBox(function(b){
    var cx=b.x+b.w/2;
    var add=function(nm,fx,fy){
      var p=partByName(nm);
      var i=addHandle(b.x+b.w*fx, b.y+b.h*fy, p);
      return handles[i];
    };
    add("Head", 0.5, 0.10);
    add("Chest",0.5, 0.34);
    add("Belly",0.5, 0.52);
    add("Hip",  0.5, 0.66);
    var lh=add("L Hand",0.14,0.50); lh.phase=0;
    var rh=add("R Hand",0.86,0.50); rh.phase=Math.PI;
    add("L Foot",0.36,0.99);
    add("R Foot",0.64,0.99);
    // gentle default amounts
    selected=-1; showEditor(); positionHandles(); updateCount(); save();
  });
}
function partByName(nm){ for(var i=0;i<PARTS.length;i++){ if(PARTS[i].name===nm) return PARTS[i]; } return PARTS[PARTS.length-1]; }

/* silhouette bounding box from alpha (downscaled scan) */
var bboxCache=null;
function computeBBox(cb){
  // scan the current texture source image via an offscreen canvas
  var img=srcImage;
  if(!img){ cb({x:0,y:0,w:imgW,h:imgH}); return; }
  try{
    var SCAN=200;
    var sc=SCAN/Math.max(img.width,img.height);
    var cw=Math.max(1,Math.round(img.width*sc)), chh=Math.max(1,Math.round(img.height*sc));
    var c=document.createElement("canvas"); c.width=cw; c.height=chh;
    var cx2=c.getContext("2d"); cx2.drawImage(img,0,0,cw,chh);
    var data=cx2.getImageData(0,0,cw,chh).data;
    var minx=cw,miny=chh,maxx=0,maxy=0,found=false;
    for(var y=0;y<chh;y++){
      for(var x=0;x<cw;x++){
        if(data[(y*cw+x)*4+3]>16){ found=true;
          if(x<minx)minx=x; if(x>maxx)maxx=x; if(y<miny)miny=y; if(y>maxy)maxy=y; }
      }
    }
    if(!found){ cb({x:0,y:0,w:imgW,h:imgH}); return; }
    var bx=minx/cw*imgW, by=miny/chh*imgH, bw=(maxx-minx+1)/cw*imgW, bh=(maxy-miny+1)/chh*imgH;
    cb({x:bx,y:by,w:bw,h:bh});
  }catch(e){ cb({x:0,y:0,w:imgW,h:imgH}); }
}

