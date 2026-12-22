/* Living Scene · texture/tex-send.js
   ➡️ Send to Animate — optional, and you pick the target every time.
   Textures stay their own thing (a ground texture isn't linked to your animation);
   sending copies the maps straight into Animate, no download / re-import:
     · 2D character image   · 2D background (tiled, adjustable tile size)
     · 3D floor plane       · 3D whole model   · 3D one part (tap it on the model)
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

var TXS={target:"floor", repeat:{floor:6,model:1,part:1}, tile:256, size:"preview", busy:false};
var TX_TARGETS=[["char","2D character"],["bg","2D background (tiled)"],["floor","3D floor"],["model","3D whole model"],["part","3D one part"]];

function txBuildSend(){
  var b=$("txSend"); b.innerHTML=""; txHd(b,"➡️ Send to Animate");
  var row=txEl("div","pillrow"); b.appendChild(row);
  buildChips(row,TX_TARGETS.map(function(t){return t[1];}),(TX_TARGETS.filter(function(t){return t[0]===TXS.target;})[0])[1],function(l){
    TX_TARGETS.forEach(function(t){ if(t[1]===l) TXS.target=t[0]; }); txBuildSend();
  });
  var t=TXS.target;
  if(t==="bg"){
    var w=txEl("div","slider"); w.style.marginTop="14px";
    w.innerHTML='<div class="sliderhd"><label>Tile size on screen</label><span class="num mono"></span></div><input type="range" min="16" max="1024" step="1">';
    var i=w.querySelector("input"), n=w.querySelector(".num"); i.value=TXS.tile; n.textContent=TXS.tile+" px";
    i.addEventListener("input",function(){ TXS.tile=+i.value; n.textContent=i.value+" px"; }); b.appendChild(w);
  } else if(t==="floor"||t==="model"||t==="part"){
    var w2=txEl("div","slider"); w2.style.marginTop="14px";
    w2.innerHTML='<div class="sliderhd"><label>Repeat (how many times it tiles)</label><span class="num mono"></span></div><input type="range" min="1" max="40" step="1">';
    var i2=w2.querySelector("input"), n2=w2.querySelector(".num"); i2.value=TXS.repeat[t]; n2.textContent=TXS.repeat[t]+"×";
    i2.addEventListener("input",function(){ TXS.repeat[t]=+i2.value; n2.textContent=i2.value+"×"; }); b.appendChild(w2);
  }
  txSub(b,"Size to send");
  var sz=txEl("div","pillrow"); b.appendChild(sz);
  buildChips(sz,["Preview size · fast","Export size"],TXS.size==="preview"?"Preview size · fast":"Export size",function(l){ TXS.size=l==="Export size"?"export":"preview"; txBuildSend(); });
  var go=txEl("button","btn primary wide","➡️ Send to Animate"); go.style.marginTop="12px"; go.addEventListener("click",txSend); b.appendChild(go);
  var hints={
    char:"Replaces the 2D character image (your points stay). Good for animating a texture like water or fabric with your own points.",
    bg:txIsWater()?"Sets a 🌊 moving water background, tiled. Change the tile size later in Animate → Background.":"Sets the 2D background and tiles it. You can change the tile size later in Animate → Background.",
    floor:txIsWater()?"Puts 🌊 moving water under your 3D model, with real waves. Change repeat and size later in Animate → Materials.":"Puts a textured floor under your 3D model. Change repeat and size later in Animate → Materials.",
    model:"Puts the material on every part of the 3D model. Remove it any time in Animate → Materials.",
    part:"After sending, tap the part of the 3D model that should get this material."
  };
  txHint(b,hints[t]);
}

// the maps to send: copies of the preview (instant) or freshly made at export size
async function txSendMaps(){
  if(TXS.size==="preview"){
    if(!TX.maps||!TX.maps.base) throw new Error("Nothing rendered yet.");
    var o={}; TX_MAPS.forEach(function(m){ o[m]=txCopy(TX.maps[m]); }); return o;
  }
  var S=Object.assign({},TX.S), size=txExportSize(S), work=Math.min(size,txMasterSize(S,size));
  var big=Math.max(size,work);
  if(big>=4096 && !TxCaps.canvas(big)){ size=work=TxCaps.maxCanvas(big); }
  txStatus("Making "+work+"² maps to send…");
  var base=await txMasterBase(work,TX.mode,S,txCurItem()&&txCurItem().img), out={base:base};
  for(var i=1;i<TX_MAPS.length;i++) out[TX_MAPS[i]]=await txMapCanvas(TX_MAPS[i],base,work);
  TxWork.run({kind:"free"}).catch(function(){});
  return out;
}
// v2.9.1: moving water needs a normal map of the RIPPLES ONLY (the waves are added live in Animate)
function txIsWater(){ return TX.mode==="create" && TX.S.materialPattern==="water"; }
async function txRippleNormal(size){
  var S=Object.assign({},TX.S,{_part:"ripple"});
  var out=await TxWork.run({mode:"create",size:size,S:S,maps:["normal"]});
  return txFromRGBA(out.normal,size);
}
// largest power of two ≤ n (plain WebGL can only repeat power-of-two pictures)
function txPow2(n){ var p=1; while(p*2<=n) p*=2; return p; }
async function txSend(){
  if(TXS.busy) return; TXS.busy=true; $("txBusy").classList.add("show");
  try{
    var maps=await txSendMaps(), name=txCurrentName(), t=TXS.target;
    var info={name:name, glY:!!TX.S.normalY, thumb:txThumb(maps.base,64)};
    var water=txIsWater() && t!=="char";
    if(water){
      info.water=Object.assign({},TX.S);
      var rn=await txRippleNormal(maps.base.width);
      txRelease(maps.normal); maps.normal=rn;
    }
    if(t==="char"||t==="bg"){
      var d=maps.base.toDataURL("image/png");
      setWorkspace("anim"); if(kind!=="2d") setKind("2d");
      if(t==="char"){
        loadImage(d,true,function(){ positionHandles(); save(); });
        saveImg("rs_char",d);
        txToast("“"+name+"” is now your 2D image");
      } else {
        setBg("__img",d); setBgTile(true,TXS.tile); saveImg("rs_bg",d);
        $("bgLoadTxt").textContent="Background loaded — replace"; save();
        if(water){
          var p2=Math.min(1024,txPow2(maps.normal.width)), rc=p2===maps.normal.width?maps.normal:txResample(maps.normal,p2);
          RSWaterBG.start({S:info.water, rip:rc.toDataURL("image/png")},TXS.tile);
          txToast("🌊 “"+name+"” is now a moving water background");
        } else txToast("“"+name+"” tiles the background");
      }
    } else {
      setWorkspace("anim"); if(kind!=="3d") setKind("3d");
      var req={maps:maps, target:t, repeat:TXS.repeat[t], info:info};
      if(window.RS3D && window.RS3D.applyMaterial) window.RS3D.applyMaterial(req);
      else (window.RS3D_pending=window.RS3D_pending||[]).push(req);     // 3D still starting: it picks this up
      if(t!=="part") txToast((water?"🌊 ":"")+"“"+name+"” → "+(t==="floor"?"3D floor":"whole model"));
    }
  }catch(e){ txStatus("Couldn't send: "+e.message); }
  finally{ TXS.busy=false; $("txBusy").classList.remove("show"); }
}
function txToast(msg){
  var t=$("rsToast");
  if(!t){ t=document.createElement("div"); t.id="rsToast"; t.className="rstoast"; document.body.appendChild(t); }
  t.textContent=msg; t.classList.add("show");
  clearTimeout(t._h); t._h=setTimeout(function(){ t.classList.remove("show"); },2600);
}
window.RS_toast=txToast;

// open the workspace you were in last time
try{ if(localStorage.getItem("rs_ws")==="tex") setTimeout(function(){ setWorkspace("tex"); },0); }catch(e){}
