/* Living Scene · library.js
   Actions panel buttons and the Moves Library (save / apply / export / import).
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

/* ---------- v2: Actions panel ---------- */
function buildActionRows(){
  buildChips($("actLoopRow"),ACT_LOOPS.map(function(a){return a.l;}),(ACT_LOOPS.filter(function(a){return a.v===actLoop;})[0]||ACT_LOOPS[0]).l,function(lbl){
    ACT_LOOPS.forEach(function(a){ if(a.l===lbl) actLoop=a.v; });
    $("actVal").textContent=actLoop==="none"?"—":lbl;
    if(actLoop!=="none" && mode!=="play") setMode("play");
    buildActionRows(); save();
  });
  var row=$("actShotRow"); row.innerHTML="";
  ACT_SHOTS.forEach(function(a){
    var b=document.createElement("button"); b.className="pill"; b.textContent=a.l;
    b.addEventListener("click",function(){ triggerShot(a.v); if(a.v==="turnaround") setTimeout(save,(a.d*1000)/Math.max(0.2,G.speed)+60); });
    row.appendChild(b);
  });
}
buildActionRows();

/* ---------- v2.3: Moves Library (shared 2D + 3D) ----------
   A move = a named list of range channels. Saved in this browser, exportable as JSON. */
var LIB_KEY="rs_moves", libDeleting=false;
var STARTER_MOVES=[
  {name:"Gentle sway",       kind:"3d", ch:[{t:"rot",a:"z",min:-6,max:6,speed:0.6}]},
  {name:"Shoulder fwd/back", kind:"3d", ch:[{t:"rot",a:"x",min:-10,max:5,speed:0.9}]},
  {name:"Look around",       kind:"3d", ch:[{t:"rot",a:"y",min:-25,max:25,speed:0.4},{t:"rot",a:"x",min:-5,max:8,speed:0.7,phase:90}]},
  {name:"Tail swish",        kind:"3d", ch:[{t:"rot",a:"y",min:-20,max:20,speed:1.2},{t:"rot",a:"z",min:-5,max:5,speed:2.4}]},
  {name:"Breathing",         kind:"3d", ch:[{t:"scale",min:0,max:4,speed:0.7}]},
  {name:"Float up/down",     kind:"2d", ch:[{t:"move",ang:-90,min:-2,max:2,speed:0.6}]},
  {name:"Hair flutter",      kind:"2d", ch:[{t:"move",ang:0,min:-1.5,max:1.5,speed:2.2},{t:"twist",min:-4,max:4,speed:1.7,phase:60}]},
  {name:"Wobble",            kind:"2d", ch:[{t:"twist",min:-8,max:8,speed:1.4}]}
];
var moves=null;
function loadMoves(){
  try{ moves=JSON.parse(localStorage.getItem(LIB_KEY)); }catch(e){}
  if(!Array.isArray(moves)) moves=STARTER_MOVES.map(function(m){ return JSON.parse(JSON.stringify(m)); });
}
function saveMoves(){ try{ localStorage.setItem(LIB_KEY,JSON.stringify(moves)); }catch(e){} }
function libHint(t){ $("libHint").textContent=t; }

// convert channels between 2D and 3D where it makes sense (others are skipped)
function convertChannels(ch,from,to){
  if(from===to) return ch.map(function(c){ return Object.assign({},c); });
  var out=[];
  ch.forEach(function(c){
    var base={speed:c.speed==null?1:c.speed, phase:c.phase||0, wave:c.wave||"sine"};
    if(c.t==="scale") out.push(Object.assign({t:"scale",min:c.min,max:c.max},base));
    else if(from==="3d"){   // 3D → 2D
      if(c.t==="rot" && c.a==="z") out.push(Object.assign({t:"twist",min:-c.max,max:-c.min},base));   // screen y points down, so flip
      else if(c.t==="move" && c.a==="x") out.push(Object.assign({t:"move",ang:0,min:c.min,max:c.max},base));
      else if(c.t==="move" && c.a==="y") out.push(Object.assign({t:"move",ang:-90,min:c.min,max:c.max},base));
    } else {                // 2D → 3D
      if(c.t==="twist") out.push(Object.assign({t:"rot",a:"z",min:-c.max,max:-c.min},base));
      else if(c.t==="move"){
        var a=(c.ang||0)*Math.PI/180, cx=Math.cos(a), cy=-Math.sin(a);
        if(Math.abs(cx)>0.05) out.push(Object.assign({t:"move",a:"x",min:Math.min(c.min*cx,c.max*cx),max:Math.max(c.min*cx,c.max*cx)},base));
        if(Math.abs(cy)>0.05) out.push(Object.assign({t:"move",a:"y",min:Math.min(c.min*cy,c.max*cy),max:Math.max(c.min*cy,c.max*cy)},base));
      }
    }
  });
  return out;
}
function renderLib(){
  var row=$("libRow"); row.innerHTML=""; row.classList.toggle("deleting",libDeleting);
  $("libCount").textContent=moves.length+(moves.length===1?" move":" moves");
  moves.forEach(function(m,i){
    var b=document.createElement("button"); b.className="pill";
    b.appendChild(document.createTextNode((libDeleting?"✕ ":"")+m.name+" "));
    var tag=document.createElement("span"); tag.className="kindtag"; tag.textContent=m.kind.toUpperCase(); b.appendChild(tag);
    b.addEventListener("click",function(){
      if(libDeleting){ moves.splice(i,1); saveMoves(); renderLib(); return; }
      applyMove(m);
    });
    row.appendChild(b);
  });
}
function applyMove(m){
  var chs=convertChannels(m.ch,m.kind,kind);
  if(!chs.length){ libHint('"'+m.name+'" has nothing that converts to '+kind.toUpperCase()+'.'); return; }
  if(kind==="2d"){
    var h=hsel(); if(!h){ libHint("Select a point first, then tap a move."); return; }
    chs.forEach(function(c){ if(c.t==="move"&&c.ang==null) c.ang=-90; h.ch.push(c); });
    h.activeCh=-1; renderChans2D(); positionHandles(); save();
    libHint('Added "'+m.name+'" to '+h.name+'.');
  } else {
    if(!window.RS3D||!window.RS3D.apply(chs,m.name)){ libHint("Select a bone first, then tap a move."); return; }
    var n=window.RS3D.selCount(); libHint('Added "'+m.name+'" to '+n+' bone'+(n===1?'':'s')+'.');
  }
}
$("libSave").addEventListener("click",function(){
  var name=$("libName").value.trim();
  var ch=null;
  if(kind==="2d"){ var h=hsel(); if(h) ch=h.ch.map(function(c){ var o=Object.assign({},c); return o; }); }
  else if(window.RS3D){ var cap=window.RS3D.capture(); if(cap) ch=cap.ch; }
  if(!ch){ libHint("Select a point or bone that has range channels, then Save."); return; }
  if(!ch.length){ libHint("That one has no range channels yet. Add some, then Save."); return; }
  if(!name) name="Move "+(moves.length+1);
  ch=ch.map(function(c){ var o={}; Object.keys(c).forEach(function(k){ if(k.charAt(0)!=="_") o[k]=c[k]; }); return o; });
  moves.push({name:name,kind:kind,ch:ch}); saveMoves(); renderLib();
  $("libName").value=""; libHint('Saved "'+name+'".');
});
$("libDel").addEventListener("click",function(){ libDeleting=!libDeleting; this.setAttribute("aria-pressed",libDeleting?"true":"false"); this.textContent=libDeleting?"Done":"Delete…"; renderLib();
  libHint(libDeleting?"Tap a move to delete it. Tap Done when finished.":"Tap a move to add it to the selected point or bone."); });
$("libExport").addEventListener("click",function(){
  var data={format:"rigstudio-moves",version:1,exported:new Date().toISOString(),
    note:"Each move = range channels. value = (min+max)/2 + (max-min)/2 * wave(seconds*1.7*speed + phase°). 3D: rot° on bone local axis, move % of model height on world axis. 2D: move % of image height along ang°, twist°, scale %.",
    moves:moves};
  var a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
  a.download="Rig Studio moves.json"; document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); },1500);
  libHint("Exported "+moves.length+" moves.");
});
$("libImport").addEventListener("click",function(){ $("libFile").click(); });
$("libFile").addEventListener("change",function(){
  var f=this.files&&this.files[0]; this.value=""; if(!f) return;
  var fr=new FileReader(); fr.onload=function(){
    try{
      var d=JSON.parse(fr.result); if(d.format!=="rigstudio-moves"||!Array.isArray(d.moves)) throw new Error("not a Rig Studio moves file");
      var names={}; moves.forEach(function(m){ names[m.name]=1; }); var n=0;
      d.moves.forEach(function(m){ if(!m||!m.name||!Array.isArray(m.ch)) return; var nm=m.name, k=2; while(names[nm]) nm=m.name+" "+(k++);
        names[nm]=1; moves.push({name:nm,kind:m.kind==="2d"?"2d":"3d",ch:m.ch}); n++; });
      saveMoves(); renderLib(); libHint("Imported "+n+" moves.");
    }catch(err){ libHint("Could not import: "+err.message); }
  }; fr.readAsText(f);
});
loadMoves(); renderLib();

