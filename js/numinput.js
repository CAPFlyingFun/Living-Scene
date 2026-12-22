/* Living Scene · numinput.js
   Tap any slider number to type an exact value.
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

/* ---------- v2.7: tap any slider's number to type an exact value ----------
   Typed values may go past the slider's normal range (the slider stretches to fit).
   data-k on a slider = how many slider units make 1 shown unit (e.g. 100 for "1.5×"). */
var SLIDER_K={ampSlider:100,frqSlider:100,intensity:100,speed:100,m3Amp:100,m3Frq:100,m3PoseDur:10};
document.addEventListener("click",function(e){
  var num=e.target.closest(".slider .num"); if(!num || num.querySelector("input")) return;
  var sl=num.closest(".slider"), rng=sl&&sl.querySelector('input[type=range]'); if(!rng) return;
  var k=+(rng.getAttribute("data-k")||SLIDER_K[rng.id]||1);
  var old=num.textContent, cur=parseFloat(old.replace(/\u2212/g,"-").replace(/[^0-9.\-+]/g,""));
  var inp=document.createElement("input"); inp.type="text"; inp.inputMode="decimal"; inp.className="numin";
  inp.value=isNaN(cur)?"":String(cur);
  num.textContent=""; num.appendChild(inp); inp.focus(); inp.select();
  var done=false;
  function commit(ok){
    if(done) return; done=true;
    var x=parseFloat(String(inp.value).replace(/\u2212/g,"-").replace(",","."));
    num.textContent=old;
    if(!ok || isNaN(x)) return;
    var v=x*k;
    rng.step="any";
    if(v<+rng.min) rng.min=v; if(v>+rng.max) rng.max=v;   // stretch so the value fits exactly
    rng.value=v;
    rng.dispatchEvent(new Event("input",{bubbles:true}));
    rng.dispatchEvent(new Event("change",{bubbles:true}));
  }
  inp.addEventListener("keydown",function(ev){ if(ev.key==="Enter"){ ev.preventDefault(); commit(true); inp.blur(); } else if(ev.key==="Escape"){ commit(false); } });
  inp.addEventListener("blur",function(){ commit(true); });
  inp.addEventListener("click",function(ev){ ev.stopPropagation(); });
});
function saveImg(k,d){ try{ localStorage.setItem(k,d); }catch(e){} }
function delImg(k){ try{ localStorage.removeItem(k); }catch(e){} }

function rebuildHandlesFrom(rig){
  clearRig();
  rig.forEach(function(r){
    var h=newHandleData(r);
    makeHandleEls(h); handles.push(h);
  });
  positionHandles(); updateCount();
}

function restore(){
  var st=null; try{ st=JSON.parse(localStorage.getItem("rs_state")); }catch(e){}
  var savedChar=null,savedBg=null;
  try{ savedChar=localStorage.getItem("rs_char"); }catch(e){}
  try{ savedBg=localStorage.getItem("rs_bg"); }catch(e){}

  if(st){
    density=st.density||22; bgKey=st.bgKey||"dark";
    bgTile=!!st.bgTile; bgTileSize=st.bgTileSize||256;
    G=Object.assign({intensity:1,speed:1,size:1,voffset:0,rotation:0,flipH:false}, st.G||{});
    $("densSlider").value=density; $("densNum").textContent=density; $("densVal").textContent=density<16?"Light":density<28?"Medium":"Fine";
    $("intensity").value=Math.round(G.intensity*100); $("intNum").textContent=G.intensity.toFixed(2)+"×";
    $("speed").value=Math.round(G.speed*100); $("spdNum").textContent=G.speed.toFixed(2)+"×";
    $("size").value=Math.round(G.size*100); $("szNum").textContent=Math.round(G.size*100)+"%";
    $("voffset").value=Math.round(G.voffset*100); $("voNum").textContent=Math.round(G.voffset*100);
    applyTint(st.tint||"none"); setTintPressed(st.tint||"none");
    curFX=st.fx||"none"; setFXPressed(curFX);
    actLoop=st.actLoop||"none"; baseYaw=st.baseYaw||0; buildActionRows();
    $("actVal").textContent=actLoop==="none"?"—":(ACT_LOOPS.filter(function(a){return a.v===actLoop;})[0]||{l:"—"}).l;
    if(st.kind==="3d") setKind("3d",true);
    setVig(!!st.vig); grainOn=st.grain!==false; $("grainToggle").setAttribute("aria-pressed",grainOn?"true":"false"); $("grain").style.display=grainOn?"block":"none";
  }

  $("flipH").setAttribute("aria-pressed", G.flipH?"true":"false");
  refreshRotUI();

  var afterImg=function(){
    if(st&&st.rig&&st.rig.length){ rebuildHandlesFrom(st.rig); }
    else { autoRig(); }
    sizeFX(); seedFX();
    setMode("rig"); // always start in rig for editing
    resetHistory();   // v2.7: undo starts fresh each visit
  };

  if(savedChar){ loadImage(savedChar,true,afterImg); } else { loadImage(PLACEHOLDER,false,afterImg); }
  if(savedBg){ setBg("__img",savedBg); $("bgLoadTxt").textContent="Background loaded — replace"; }
  else setBg(bgKey,null);
}

