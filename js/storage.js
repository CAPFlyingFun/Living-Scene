/* Living Scene · storage.js
   Loading images and saving the 2D project in this browser.
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

/* ---------- image loading ---------- */
var srcImage=null;
function loadImage(src,fromUser,cb){
  var img=new Image();
  img.onload=function(){
    srcImage=img; imgW=img.width||300; imgH=img.height||520; bboxCache=null;
    uploadTexture(img); texReady=true;
    buildMesh(); resizeGL();
    $("prompt").classList.toggle("show",!fromUser);
    var btn=$("charLoad"),txt=$("charLoadTxt"),clr=$("charClear");
    if(fromUser){ btn.classList.add("loaded"); txt.textContent="Character loaded — replace"; clr.style.display="block"; }
    else { btn.classList.remove("loaded"); txt.textContent="Load character PNG"; clr.style.display="none"; }
    if(cb) cb();
  };
  img.onerror=function(){ if(cb)cb(); };
  img.src=src;
}
function readFile(file,cb){ if(!file||!/^image\//.test(file.type))return; var fr=new FileReader(); fr.onload=function(){ cb(fr.result); }; fr.readAsDataURL(file); }

$("charLoad").addEventListener("click",function(){ $("charFile").click(); });
$("charFile").addEventListener("change",function(){ readFile(this.files[0],function(d){ loadImage(d,true,function(){ autoRig(); }); saveImg("rs_char",d); }); });
$("charClear").addEventListener("click",function(){ loadImage(PLACEHOLDER,false,function(){ autoRig(); }); delImg("rs_char"); });
$("bgLoad").addEventListener("click",function(){ $("bgFile").click(); });
$("bgFile").addEventListener("change",function(){ readFile(this.files[0],function(d){ setBg("__img",d); $("bgLoadTxt").textContent="Background loaded — replace"; saveImg("rs_bg",d); save(); }); });

/* ---------- persistence (guarded) ---------- */
function save(){
  try{
    var rig=handles.map(function(h){return {x:h.x,y:h.y,name:h.name,motion:h.motion,amp:h.amp,rad:h.rad,phase:h.phase,
      freq:h.freq,wave:h.wave,angle:h.angle,rotDeg:h.rotDeg,scl:h.scl,path:h.path,pathMode:h.pathMode,ch:h.ch,type:h.type,whole:h.whole,area:h.area};});
    var st={mode:mode,density:density,G:G,tint:curTintKey,fx:curFX,vig:vigOn,grain:grainOn,bgKey:bgKey,bgTile:bgTile,bgTileSize:bgTileSize,rig:rig,
      kind:kind,actLoop:actLoop,baseYaw:baseYaw};
    localStorage.setItem("rs_state",JSON.stringify(st));
    histTrack(JSON.stringify(rig));
  }catch(e){}
}

