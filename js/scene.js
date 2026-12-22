/* Living Scene · scene.js
   Atmosphere (light, particles, vignette, grain), scene presets, background, global sliders.
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

/* ---------- atmosphere (light / particles / vignette) ---------- */
var TINTS={
  none:{label:"None",sw:"#3a3d44",hue:null,glow:null},
  firelight:{label:"Firelight",sw:"#ff7a2e",flicker:true,
    hue:"radial-gradient(120% 90% at 50% 108%, #ff7a1f 0%, #b23c0a 40%, #241005 100%)",
    glow:"radial-gradient(90% 70% at 50% 112%, rgba(255,150,60,.55), rgba(255,120,30,0) 65%)"},
  moonlight:{label:"Moonlight",sw:"#6ea8c4",
    hue:"linear-gradient(180deg,#1a2f45 0%,#0a121d 100%)",
    glow:"radial-gradient(70% 50% at 50% -6%, rgba(150,190,230,.4), rgba(120,160,210,0) 60%)"},
  dusk:{label:"Dusk",sw:"#c56a8f",
    hue:"linear-gradient(180deg,#6a3b5a 0%,#b5623a 55%,#2a1626 100%)",
    glow:"radial-gradient(80% 60% at 50% 0%, rgba(255,180,120,.3), rgba(200,120,90,0) 60%)"},
  cold:{label:"Cold",sw:"#5b7c8f",
    hue:"linear-gradient(180deg,#22333d 0%,#0a1013 100%)",
    glow:"radial-gradient(120% 90% at 50% 50%, rgba(0,0,0,0) 40%, rgba(10,25,35,.5) 100%)"}
};
var curTint=TINTS.none, curTintKey="none";
function applyTint(key){
  curTintKey=key; curTint=TINTS[key];
  $("tintHue").style.background=curTint.hue||"transparent"; $("tintHue").style.opacity=curTint.hue?1:0;
  $("tintGlow").style.background=curTint.glow||"transparent"; $("tintGlow").style.opacity=curTint.glow?1:0;
}

var FXK={none:{label:"None"},embers:{label:"Embers"},dust:{label:"Dust"},fog:{label:"Fog"},ash:{label:"Ash"}};
var curFX="none", fxc=$("fx"), fxx=fxc.getContext("2d"), FXW=0,FXH=0,fxdpr=1, parts=[];
function sizeFX(){
  var r=$("stage").getBoundingClientRect(); fxdpr=Math.min(window.devicePixelRatio||1,2);
  FXW=r.width; FXH=r.height; fxc.width=Math.floor(FXW*fxdpr); fxc.height=Math.floor(FXH*fxdpr);
  fxc.style.width=FXW+"px"; fxc.style.height=FXH+"px"; fxx.setTransform(fxdpr,0,0,fxdpr,0,0);
}
function rnd(a,b){return a+Math.random()*(b-a);}
function seedFX(){
  parts=[]; if(curFX==="none"||FXW===0) return;
  var n=curFX==="fog"?7:curFX==="dust"?50:curFX==="ash"?42:42;
  for(var i=0;i<n;i++) parts.push(mkP(curFX,true));
}
function mkP(type,seeded){
  if(type==="fog") return {t:type,x:rnd(-.2,1.2)*FXW,y:rnd(.35,1)*FXH,r:rnd(90,180),vx:rnd(-.08,.08),a:rnd(.04,.11),hue:rnd(200,220)};
  if(type==="dust") return {t:type,x:rnd(0,FXW),y:rnd(0,FXH),r:rnd(.6,1.8),vx:rnd(-.12,.12),vy:rnd(-.1,.05),a:rnd(.15,.5),ph:rnd(0,6.28)};
  if(type==="ash")  return {t:type,x:rnd(0,FXW),y:seeded?rnd(0,FXH):-10,r:rnd(.8,2.2),vx:rnd(-.2,.2),vy:rnd(.25,.7),a:rnd(.2,.55),ph:rnd(0,6.28),g:rnd(120,170)};
  return {t:type,x:rnd(0,FXW),y:seeded?rnd(0,FXH):FXH+10,r:rnd(.8,2.4),vx:rnd(-.25,.25),vy:rnd(.5,1.4),a:rnd(.4,.9),ph:rnd(0,6.28),hue:rnd(18,40)};
}
function drawParticles(dt,time){
  fxx.clearRect(0,0,FXW,FXH); if(curFX==="none") return;
  for(var i=0;i<parts.length;i++){ var p=parts[i];
    if(p.t==="fog"){ p.x+=(p.vx+breeze*.3)*dt*60; if(p.x-p.r>FXW)p.x=-p.r; if(p.x+p.r<0)p.x=FXW+p.r;
      var g=fxx.createRadialGradient(p.x,p.y,0,p.x,p.y,p.r); g.addColorStop(0,"hsla("+p.hue+",25%,70%,"+p.a+")"); g.addColorStop(1,"hsla("+p.hue+",25%,70%,0)");
      fxx.fillStyle=g; fxx.beginPath(); fxx.arc(p.x,p.y,p.r,0,6.2832); fxx.fill();
    } else if(p.t==="dust"){ p.x+=(p.vx+breeze)*dt*60; p.y+=p.vy*dt*60; var tw=.5+.5*Math.sin(time*2+p.ph);
      if(p.y<-4)p.y=FXH+4; if(p.y>FXH+4)p.y=-4; if(p.x<-4)p.x=FXW+4; if(p.x>FXW+4)p.x=-4;
      fxx.fillStyle="rgba(220,215,200,"+(p.a*tw)+")"; fxx.beginPath(); fxx.arc(p.x,p.y,p.r,0,6.2832); fxx.fill();
    } else if(p.t==="ash"){ p.x+=(p.vx+breeze+Math.sin(time*1.5+p.ph)*.3)*dt*60; p.y+=p.vy*dt*60;
      if(p.y>FXH+10){ var np=mkP("ash",false); p.x=np.x;p.y=np.y;p.vx=np.vx;p.vy=np.vy;p.a=np.a;p.g=np.g; }
      fxx.fillStyle="rgba("+p.g+","+p.g+","+(p.g-8)+","+p.a+")"; fxx.beginPath(); fxx.arc(p.x,p.y,p.r,0,6.2832); fxx.fill();
    } else { p.x+=(p.vx+breeze+Math.sin(time*2+p.ph)*.35)*dt*60; p.y-=p.vy*dt*60;
      if(p.y<-10){ var q=mkP("embers",false); p.x=q.x;p.y=q.y;p.vx=q.vx;p.vy=q.vy;p.a=q.a;p.hue=q.hue; }
      var fl=.55+.45*Math.sin(time*8+p.ph);
      fxx.fillStyle="hsla("+p.hue+",100%,"+(58+fl*12)+"%,"+(p.a*fl)+")"; fxx.beginPath(); fxx.arc(p.x,p.y,p.r,0,6.2832); fxx.fill();
      fxx.fillStyle="hsla("+p.hue+",100%,70%,"+(p.a*fl*.25)+")"; fxx.beginPath(); fxx.arc(p.x,p.y,p.r*2.4,0,6.2832); fxx.fill();
    }
  }
}

/* ---------- scene presets (atmosphere only) ---------- */
var SCENES=[
  {id:"clear",name:"Clear",sw:"#8a8578",tint:"none",fx:"none",vig:false},
  {id:"campfire",name:"Campfire",sw:"#ff7a2e",tint:"firelight",fx:"embers",vig:true},
  {id:"night",name:"Night",sw:"#6ea8c4",tint:"moonlight",fx:"fog",vig:true},
  {id:"jungle",name:"Jungle",sw:"#5f9a52",tint:"none",fx:"dust",vig:false},
  {id:"obelisk",name:"Obelisk",sw:"#9ad0e6",tint:"cold",fx:"ash",vig:true},
  {id:"dream",name:"Dream",sw:"#c9a7d6",tint:"dusk",fx:"dust",vig:true}
];
var scenesEl=$("scenes");
SCENES.forEach(function(sc){
  var b=document.createElement("button"); b.className="scene"; b.setAttribute("aria-pressed","false");
  var s=document.createElement("span"); s.className="swatch"; s.style.background=sc.sw;
  b.appendChild(s); b.appendChild(document.createTextNode(sc.name));
  b.addEventListener("click",function(){ applyScene(sc); });
  scenesEl.appendChild(b); sc._el=b;
});
function markScene(id){ SCENES.forEach(function(s){ s._el.setAttribute("aria-pressed",s.id===id?"true":"false"); }); }
function applyScene(sc){
  markScene(sc.id);
  applyTint(sc.tint); setTintPressed(sc.tint);
  curFX=sc.fx; setFXPressed(sc.fx); sizeFX(); seedFX();
  setVig(sc.vig);
  save();
}

/* ---------- background ---------- */
var BGS={
  dark:{label:"Cinematic",css:"radial-gradient(120% 100% at 50% 8%,#1a1c22 0%,#0a0b0e 70%)",sw:"#1a1c22"},
  night:{label:"Night",css:"linear-gradient(180deg,#0c1524 0%,#060a12 100%)",sw:"#0c1524"},
  sunset:{label:"Sunset",css:"linear-gradient(180deg,#3a2340 0%,#8a4a35 55%,#1c1016 100%)",sw:"#8a4a35"},
  jungle:{label:"Jungle",css:"radial-gradient(120% 100% at 40% 20%,#1f3a24 0%,#0c1610 75%)",sw:"#1f3a24"},
  checker:{label:"Transparent",css:null,sw:"#20222a"}
};
var bgKey="dark", bgImg=null, bgTile=false, bgTileSize=256;   // v2.9: a loaded/sent image can tile
Object.keys(BGS).forEach(function(k){
  var b=document.createElement("button"); b.className="pill"; b.setAttribute("aria-pressed",k===bgKey?"true":"false");
  var s=document.createElement("span"); s.className="sw"; s.style.background=BGS[k].sw; b.appendChild(s);
  b.appendChild(document.createTextNode(BGS[k].label));
  b.addEventListener("click",function(){ setBg(k,null); save(); });
  $("bgRow").appendChild(b); BGS[k]._el=b;
});
function setBg(key,img,keepWater){
  if(!keepWater && window.RSWaterBG) RSWaterBG.stop();     // v2.9.1: a new background ends live water
  if(window.RSSkyBG) RSSkyBG.stop();                       // v2.9.2: … and a live sky
  bgImg=img; bgKey=key;
  Object.keys(BGS).forEach(function(k){ BGS[k]._el.setAttribute("aria-pressed",(!img&&k===key)?"true":"false"); });
  var bg=$("bg"); bg.classList.remove("checker");
  if(img){ bg.style.backgroundImage="url("+img+")"; }
  else if(key==="checker"){ bg.style.backgroundImage=""; bg.classList.add("checker"); }
  else { bg.style.backgroundImage=BGS[key].css; }
  applyBgTile();
}
/* v2.9: tiled image background (e.g. a texture sent from 🪨 Textures) */
function applyBgTile(){
  var bg=$("bg"), on=!!(bgImg && bgTile);
  bg.style.backgroundSize=on?(bgTileSize+"px "+bgTileSize+"px"):"";
  bg.style.backgroundRepeat=on?"repeat":"";
  bg.style.backgroundPosition=on?"0 0":"";
  $("bgTileBox").style.display=bgImg?"block":"none";
  $("bgTileBtn").setAttribute("aria-pressed",bgTile?"true":"false");
  $("bgTileSizeBox").style.display=bgTile?"block":"none";
  $("bgTileSize").value=bgTileSize; $("bgTileNum").textContent=bgTileSize+" px";
}
function setBgTile(on,size){ bgTile=!!on; if(size) bgTileSize=Math.max(16,Math.min(1024,Math.round(size))); applyBgTile(); if(window.RSWaterBG) RSWaterBG.setTile(bgTileSize); }
$("bgTileBtn").addEventListener("click",function(){ setBgTile(!bgTile); save(); });
$("bgTileSize").addEventListener("input",function(){ setBgTile(true,+this.value); });
$("bgTileSize").addEventListener("change",function(){ save(); });

/* build tint + fx chip rows */
function setTintPressed(key){ Object.keys(TINTS).forEach(function(k){ if(TINTS[k]._el) TINTS[k]._el.setAttribute("aria-pressed",k===key?"true":"false"); }); }
function setFXPressed(key){ Object.keys(FXK).forEach(function(k){ if(FXK[k]._el) FXK[k]._el.setAttribute("aria-pressed",k===key?"true":"false"); }); }
Object.keys(TINTS).forEach(function(k){
  var b=document.createElement("button"); b.className="pill"; b.setAttribute("aria-pressed",k==="none"?"true":"false");
  var s=document.createElement("span"); s.className="sw"; s.style.background=TINTS[k].sw; b.appendChild(s);
  b.appendChild(document.createTextNode(TINTS[k].label));
  b.addEventListener("click",function(){ applyTint(k); setTintPressed(k); markScene(null); save(); });
  $("tintRow").appendChild(b); TINTS[k]._el=b;
});
Object.keys(FXK).forEach(function(k){
  var b=document.createElement("button"); b.className="pill"; b.setAttribute("aria-pressed",k==="none"?"true":"false");
  b.textContent=FXK[k].label;
  b.addEventListener("click",function(){ curFX=k; setFXPressed(k); sizeFX(); seedFX(); markScene(null); save(); });
  $("fxRow").appendChild(b); FXK[k]._el=b;
});
var vigOn=false;
function setVig(v){ vigOn=v; $("vignette").style.opacity=v?1:0; $("vigToggle").setAttribute("aria-pressed",v?"true":"false"); }
$("vigToggle").addEventListener("click",function(){ setVig(!vigOn); markScene(null); save(); });
var grainOn=true;
$("grainToggle").addEventListener("click",function(){ grainOn=!grainOn; this.setAttribute("aria-pressed",grainOn?"true":"false"); $("grain").style.display=grainOn?"block":"none"; save(); });

/* ---------- sliders (mesh + global) ---------- */
$("densSlider").addEventListener("input",function(){
  density=+this.value; $("densNum").textContent=density;
  $("densVal").textContent=density<16?"Light":density<28?"Medium":"Fine";
  buildMesh(); save();
});
$("intensity").addEventListener("input",function(){ G.intensity=(+this.value)/100; $("intNum").textContent=G.intensity.toFixed(2)+"×"; save(); });
$("speed").addEventListener("input",function(){ G.speed=(+this.value)/100; $("spdNum").textContent=G.speed.toFixed(2)+"×"; save(); });
$("size").addEventListener("input",function(){ G.size=(+this.value)/100; $("szNum").textContent=Math.round(G.size*100)+"%"; recomputeFit(); positionHandles(); save(); });
$("voffset").addEventListener("input",function(){ G.voffset=(+this.value)/100; $("voNum").textContent=(+this.value); recomputeFit(); positionHandles(); save(); });

/* orientation */
function refreshRotUI(){ var d=Math.round(G.rotation); $("rotSlider").value=d; $("rotNum").textContent=d+"°"; }
function setRotation(deg){
  deg=((deg%360)+360)%360; if(deg>180)deg-=360;   // normalize to (-180,180]
  G.rotation=deg; recomputeFit(); positionHandles(); refreshRotUI(); save();
}
$("rotL").addEventListener("click",function(){ setRotation(G.rotation-90); });
$("rotR").addEventListener("click",function(){ setRotation(G.rotation+90); });
$("rotSlider").addEventListener("input",function(){ G.rotation=+this.value; $("rotNum").textContent=(+this.value)+"°"; recomputeFit(); positionHandles(); save(); });
$("flipH").addEventListener("click",function(){ G.flipH=!G.flipH; this.setAttribute("aria-pressed",G.flipH?"true":"false"); recomputeFit(); positionHandles(); save(); });
$("rotReset").addEventListener("click",function(){ G.flipH=false; $("flipH").setAttribute("aria-pressed","false"); setRotation(0); });

