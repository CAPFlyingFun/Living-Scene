/* Living Scene · app.js
   Image/Model switch, the bridge to the 3D module, resize and start-up.
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

/* ---------- v2: Image (2D) / Model (3D) ---------- */
function setKind(k,silent){
  kind=k;
  document.body.classList.toggle("kind-3d",k==="3d");
  $("kind2d").setAttribute("aria-pressed",k==="2d"?"true":"false");
  $("kind3d").setAttribute("aria-pressed",k==="3d"?"true":"false");
  if(recArmed) setRecArmed(false);
  if(k==="2d"){ $("stageBadge").classList.remove("show"); setTimeout(resizeGL,30); }
  window.dispatchEvent(new CustomEvent("rs-kind",{detail:k}));
  ghost=null; drawMode=null; renderModebar();
  updateUndoUI();
  if(!silent) save();
}
$("kind2d").addEventListener("click",function(){ setKind("2d"); });
$("kind3d").addEventListener("click",function(){ setKind("3d"); });

/* Bridge so the 3D module (separate <script type="module">) can read shared state */
window.RSBridge={
  kind:function(){ return kind; },
  mode:function(){ return mode; },
  canEdit:function(){ return canEdit(); },          // Rig mode, or Play with 🦴 on
  G:function(){ return G; },
  time:function(){ return tAcc; },          // animation clock (already scaled by Speed)
  action:function(){ return AX; },          // current whole-figure Action transform
  setMode:function(m){ setMode(m); },
  badge:function(txt){ var b=$("stageBadge"); b.textContent=txt||""; b.classList.toggle("show",!!txt && kind==="3d"); },
  status:function(txt){ $("m3Status").textContent=txt; },
  statusText:function(){ return $("m3Status").textContent; },
  chips:buildChips,
  waves:WAVES
};

/* ---------- resize ---------- */
if(window.ResizeObserver){ new ResizeObserver(function(){ resizeGL(); }).observe($("stage")); }
window.addEventListener("resize",function(){ resizeGL(); });
window.addEventListener("orientationchange",function(){ setTimeout(function(){ resizeGL(); sizeFX(); seedFX(); },200); });

/* ---------- init ---------- */
function init(){
  var ok=initGL();
  restore();
  if(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches){ $("rmNote").classList.add("show"); }
  if(ok){ requestAnimationFrame(function(n){ last=n; requestAnimationFrame(frame); }); }
}
init();
$("appVer").textContent="v"+APP_VERSION;   // version label comes from core.js
