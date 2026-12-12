/* Living Scene · undo.js
   Undo / Redo for 2D (and the shared buttons that also drive 3D undo).
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

/* ---------- v2.7: Undo / Redo (2D) ----------
   Every save() compares the rig (points, anchors, areas, motions) with the last state.
   Quick bursts (slider drags) within 0.6 s count as one step. */
var hist=[], redoS=[], histCur=null, histT=0, histBusy=false, histGest=-1;
// each new touch/click starts a new undo step; everything during one drag is a single step
window.RS_gest=0;
document.addEventListener("pointerdown",function(e){ if(!e.target.closest("#undoBtn,#redoBtn")) window.RS_gest++; },true);
function histTrack(str){
  if(histBusy) return;
  if(histCur===null){ histCur=str; return; }
  if(str===histCur) return;
  var now=performance.now();
  if(window.RS_gest!==histGest || now-histT>1500){ hist.push(histCur); if(hist.length>100) hist.shift(); }
  histCur=str; histT=now; histGest=window.RS_gest; redoS.length=0; updateUndoUI();
}
function resetHistory(){ hist=[]; redoS=[]; histCur=null; save(); updateUndoUI(); }
function applyRigStr(str){
  histBusy=true;
  var keep=selected;
  rebuildHandlesFrom(JSON.parse(str));
  selected=(keep>=0 && keep<handles.length)?keep:-1;
  ghost=null; drawMode=null; renderModebar();
  showEditor(); positionHandles();
  histBusy=false; save();
}
function undo2D(){ if(!hist.length) return; redoS.push(histCur); histCur=hist.pop(); histT=0; applyRigStr(histCur); updateUndoUI(); }
function redo2D(){ if(!redoS.length) return; hist.push(histCur); histCur=redoS.pop(); histT=0; applyRigStr(histCur); updateUndoUI(); }
function updateUndoUI(){
  var u,r;
  if(kind==="3d" && window.RS3D && window.RS3D.undoState){ var st3=window.RS3D.undoState(); u=st3[0]; r=st3[1]; }
  else { u=hist.length>0; r=redoS.length>0; }
  $("undoBtn").disabled=!u; $("redoBtn").disabled=!r;
}
window.RS_updateUndoUI=function(){ updateUndoUI(); };
$("undoBtn").addEventListener("click",function(e){ e.stopPropagation(); if(kind==="3d"&&window.RS3D) window.RS3D.undo(); else undo2D(); });
$("redoBtn").addEventListener("click",function(e){ e.stopPropagation(); if(kind==="3d"&&window.RS3D) window.RS3D.redo(); else redo2D(); });
document.addEventListener("keydown",function(e){
  if(!(e.ctrlKey||e.metaKey) || e.key.toLowerCase()!=="z") return;
  if(e.target && /input|textarea/i.test(e.target.tagName) && e.target.type==="text") return;
  e.preventDefault();
  var redo=e.shiftKey;
  if(kind==="3d"&&window.RS3D){ redo?window.RS3D.redo():window.RS3D.undo(); } else { redo?redo2D():undo2D(); }
});

