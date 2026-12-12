/* Living Scene · transport.js
   Rig / Play mode, Play button and full-screen viewer.
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

/* ---------- mode + transport ---------- */
function setMode(m){
  mode=m;
  if(m==="play" && recArmed) setRecArmed(false);
  window.dispatchEvent(new CustomEvent("rs-mode",{detail:m}));
  $("segRig").setAttribute("aria-pressed",m==="rig"?"true":"false");
  $("segPlay").setAttribute("aria-pressed",m==="play"?"true":"false");
  document.body.classList.toggle("playing",m==="play");
  $("playIcon").innerHTML = m==="play"
    ? '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>'
    : '<path d="M7 4l13 8-13 8z"/>';
  save();
}
$("segRig").addEventListener("click",function(){ setMode("rig"); });
$("segPlay").addEventListener("click",function(){ setMode("play"); });
$("playBtn").addEventListener("click",function(){ setMode(mode==="play"?"rig":"play"); });

var presenting=false;
function setPresent(v){
  presenting=v; document.body.classList.toggle("present",v); document.body.classList.remove("peek");
  positionHandles();
  window.dispatchEvent(new CustomEvent("rs-playedit",{detail:playEdit}));   // lets 3D hide dots + gizmos
  setTimeout(resizeGL,60);
}
$("presentBtn").addEventListener("click",function(){ setMode("play"); setPresent(true); });
$("exitPresent").addEventListener("click",function(){ setPresent(false); });
$("stage").addEventListener("click",function(e){
  if(!presenting) return;
  if(e.target.closest(".play")||e.target.closest(".scene")) return;
  var tp=$("transport"); tp.classList.add("peek"); document.body.classList.add("peek");
  clearTimeout($("stage")._pk); $("stage")._pk=setTimeout(function(){ tp.classList.remove("peek"); document.body.classList.remove("peek"); },2600);
});
document.addEventListener("keydown",function(e){
  if(e.key==="Escape"&&presenting) setPresent(false);
  if(e.key===" "){ e.preventDefault(); setMode(mode==="play"?"rig":"play"); }
});

