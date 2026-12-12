/* Living Scene · view2d.js
   2D pinch-zoom + pan gestures, and 🦴 show-bones-while-playing.
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

/* ---------- v2.3: 2D pinch-zoom + pan ----------
   One finger on empty stage = pan, two fingers = pinch-zoom + pan. Works in Rig and Play.
   Dragging points/handles is untouched. */
var VIEW={z:1,x:0,y:0}, viewPtrs={}, viewGesture=false, vStart=null;
function viewChanged(){
  $("viewReset").classList.toggle("show",VIEW.z!==1||Math.abs(VIEW.x)>1||Math.abs(VIEW.y)>1);
  positionHandles();
}
function ptrList(){ return Object.keys(viewPtrs).map(function(k){return viewPtrs[k];}); }
function gestureSnapshot(){
  var P=ptrList(), r=$("stage").getBoundingClientRect();
  var cxp=P.reduce(function(a,p){return a+p.x;},0)/P.length-r.left, cyp=P.reduce(function(a,p){return a+p.y;},0)/P.length-r.top;
  var d=P.length>1?Math.hypot(P[0].x-P[1].x,P[0].y-P[1].y):0;
  return {cx:cxp,cy:cyp,d:d,z:VIEW.z,x:VIEW.x,y:VIEW.y,n:P.length};
}
$("stage").addEventListener("pointerdown",function(e){
  if(kind!=="2d") return;
  if(drawMode || e.target.closest(".handle,.tip,.rh,.ak,.ghost,.modebar,.transport,.exitpresent,.viewreset,.prompt button")) return;
  viewPtrs[e.pointerId]={x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY};
  vStart=gestureSnapshot();
});
$("stage").addEventListener("pointermove",function(e){
  if(!viewPtrs[e.pointerId]) return;
  var p=viewPtrs[e.pointerId]; p.x=e.clientX; p.y=e.clientY;
  var P=ptrList();
  if(!viewGesture){
    var moved=P.length>1 || Math.abs(p.x-p.sx)+Math.abs(p.y-p.sy)>10;
    if(!moved) return;
    viewGesture=true; vStart=gestureSnapshot();
  }
  var g=gestureSnapshot();
  if(g.n!==vStart.n){ vStart=g; return; }               // finger added/removed: restart smoothly
  var z=vStart.z;
  if(g.n>1 && vStart.d>0) z=Math.max(0.5,Math.min(6,vStart.z*g.d/vStart.d));
  // keep the image point that was under the fingers' centre under it now
  var s0x=(vStart.cx-vStart.x-stageW/2)/vStart.z+stageW/2, s0y=(vStart.cy-vStart.y-stageH/2)/vStart.z+stageH/2;
  VIEW.z=z; VIEW.x=g.cx-stageW/2-(s0x-stageW/2)*z; VIEW.y=g.cy-stageH/2-(s0y-stageH/2)*z;
  viewChanged();
});
function viewUp(e){
  if(!viewPtrs[e.pointerId]) return;
  delete viewPtrs[e.pointerId];
  if(ptrList().length) vStart=gestureSnapshot();
  else setTimeout(function(){ viewGesture=false; },0);  // after #rig's tap check has run
}
$("stage").addEventListener("pointerup",viewUp);
$("stage").addEventListener("pointercancel",viewUp);
$("viewReset").addEventListener("click",function(e){ e.stopPropagation(); VIEW.z=1; VIEW.x=0; VIEW.y=0; viewChanged(); });

/* ---------- v2.4: 🦴 show bones while playing ----------
   Points (2D) / bone dots (3D) stay visible and editable during Play, so you can
   switch points, drag them, use 📐 range handles and sliders without stopping. */
var playEdit=false;
function canEdit(){ return !presenting && (mode==="rig" || playEdit); }   // never in the full-screen viewer
function setPlayEdit(v){
  playEdit=v; document.body.classList.toggle("play-edit",v);
  positionHandles();
  window.dispatchEvent(new CustomEvent("rs-playedit",{detail:v}));
  try{ localStorage.setItem("rs_playedit",v?"1":"0"); }catch(e){}
}
$("bonesBtn").addEventListener("click",function(e){ e.stopPropagation(); setPlayEdit(!playEdit); });
try{ if(localStorage.getItem("rs_playedit")==="1") setPlayEdit(true); }catch(e){}

