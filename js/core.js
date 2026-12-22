/* Living Scene · core.js
   Shared state, placeholder figure, body-part presets, motion list, wave shapes and the range-channel engine + card UI (used by 2D and 3D).
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";
var APP_VERSION="2.9.3";   // bump with every release (also in sw.js)

var $=function(id){return document.getElementById(id);};

/* ---------- placeholder silhouette ---------- */
var PLACEHOLDER="data:image/svg+xml;utf8,"+encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="520" viewBox="0 0 300 520">'
  +'<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6b6459"/><stop offset="1" stop-color="#413c34"/></linearGradient></defs>'
  +'<g fill="url(#g)"><circle cx="150" cy="70" r="46"/>'
  +'<path d="M150 120 C110 120 92 150 90 190 L86 300 C85 320 100 322 104 302 L112 210 L114 210 L110 340 '
  +'C108 430 112 500 118 502 C132 506 134 470 138 400 L150 400 L162 400 C166 470 168 506 182 502 '
  +'C188 500 192 430 190 340 L186 210 L188 210 L196 302 C200 322 215 320 214 300 L210 190 C208 150 190 120 150 120 Z"/></g></svg>');

/* ---------- state ---------- */
var mode="rig";            // "rig" | "play"
var handles=[];            // {x,y,name,motion,amp,rad,phase,el, _testUntil}
var selected=-1;
var imgW=1, imgH=1, texReady=false;
var density=22;
var G={intensity:1, speed:1, size:1, voffset:0, rotation:0, flipH:false};
var fit={scale:1};
var rotCos=1, rotSin=0;
var stageW=0, stageH=0;

/* v2: which stage is active — "2d" (image mesh) or "3d" (GLB model, handled by the module script below) */
var kind="2d";

/* motion library (v2 adds rock → step, plus Custom and recorded Path) */
var MOTIONS=["pinned","breathe","bob","sway","nod","turn","swell","wave","drift",
             "rock","spin","pulse","squash","jump","shake","circle","figure8","step","custom","path"];
var MOTION_LABEL={pinned:"Pin",breathe:"Breathe",bob:"Bob",sway:"Sway",nod:"Nod",turn:"Turn",swell:"Swell",wave:"Wave",drift:"Drift",
                  rock:"Rock",spin:"Spin",pulse:"Pulse",squash:"Squash",jump:"Jump",shake:"Shake",circle:"Circle",figure8:"Figure 8",step:"Step",
                  custom:"Custom",path:"Path"};
var WAVES=[{v:"sine",l:"Smooth"},{v:"tri",l:"Linear"},{v:"square",l:"Snap"},{v:"saw",l:"Ramp"},{v:"noise",l:"Random"}];

/* wave shapes used by Custom motion (and 3D custom). x is a phase in radians; returns -1..1 */
function waveFn(k,x){
  var u=((x/(2*Math.PI))%1+1)%1;                // 0..1 position in the cycle
  switch(k){
    case "tri":    return u<0.5 ? 4*u-1 : 3-4*u;
    case "square": return Math.tanh(Math.sin(x)*6); // softened so the mesh doesn't tear
    case "saw":    return 2*u-1;
    case "noise":  return (Math.sin(x)+0.6*Math.sin(x*2.31+1.3)+0.3*Math.sin(x*4.7+2.1))/1.9;
    default:       return Math.sin(x);
  }
}
window.RS_waveFn=waveFn; // shared with the 3D module

/* ================= v2.2: RANGE CHANNELS (shared by 2D points and 3D bones) =================
   A channel = one axis that swings between min and max around the normal pose:
     value = (min+max)/2 + (max-min)/2 * wave(t*speed + phase)
   t is the animation clock (1.7 per second at 1× speed). Stack as many as you like; they add up. */
function chanValue(c,t){
  var v=waveFn(c.wave||"sine", t*(c.speed==null?1:c.speed)+(c.phase||0)*Math.PI/180);
  return (c.min+c.max)/2+(c.max-c.min)/2*v;
}
window.RS_chanValue=chanValue;
function rr(a,b){ return a+Math.random()*(b-a); }

// fill a channel with random-but-sensible values (keeps its type/axis unless told otherwise)
function randomizeChannel(c,spec){
  var ty=spec.types.filter(function(x){return x.v===c.t;})[0];
  var span=ty.rnd||15;
  c.min=-Math.round(rr(span*0.2,span)); c.max=Math.round(rr(span*0.2,span));
  c.speed=Math.round(rr(0.5,1.3)*10)/10; c.phase=Math.round(rr(0,360));
  if(ty.dir) c.ang=Math.round(rr(-180,180));
  return c;
}
window.RS_randomizeChannel=randomizeChannel;

// little slider row builder used inside channel cards
function mkSlider(label,min,max,step,val,fmt,onInput){
  var w=document.createElement("div"); w.className="slider";
  w.innerHTML='<div class="sliderhd"><label></label><span class="num mono"></span></div><input type="range">';
  var lab=w.querySelector("label"), num=w.querySelector(".num"), inp=w.querySelector("input");
  lab.textContent=label; inp.min=Math.min(min,val); inp.max=Math.max(max,val); inp.step=step; inp.value=val; num.textContent=fmt(+val);
  inp.addEventListener("input",function(){ num.textContent=fmt(+inp.value); onInput(+inp.value); });
  return w;
}
var DIRS=[["↑",-90],["↗",-45],["→",0],["↘",45],["↓",90],["↙",135],["←",180],["↖",-135]];

/* Builds the list of channel cards.
   spec = {types:[{v,l,unit,lo,hi,step,axes?,dir?,rnd}], axes:[[v,l],...]}
   onChange(rerender) is called after every edit so the caller can save. */
function buildChannelUI(box,list,spec,onChange,opts){
  opts=opts||{};
  box.innerHTML="";
  if(!list.length){ var e=document.createElement("p"); e.className="hint"; e.style.margin="0";
    e.textContent="No range channels yet. Add one below, or tap 🎲 for a random one."; box.appendChild(e); return; }
  list.forEach(function(c,i){
    var ty=spec.types.filter(function(x){return x.v===c.t;})[0]||spec.types[0];
    var card=document.createElement("div"); card.className="chan"+(opts.active===i?" active":"");
    var hd=document.createElement("div"); hd.className="chanhd";
    var ttl=document.createElement("span"); ttl.textContent=(i+1)+" · "+ty.l+(ty.axes?" "+String(c.a).toUpperCase():"");
    var dice=document.createElement("button"); dice.className="chanbtn"; dice.textContent="🎲"; dice.title="Randomize this channel";
    dice.onclick=function(){ randomizeChannel(c,spec); onChange(true); };
    var del=document.createElement("button"); del.className="chanbtn"; del.textContent="✕"; del.title="Remove";
    del.onclick=function(){ list.splice(i,1); if(opts.onSelect&&opts.active!=null&&opts.active>=i) opts.onSelect(opts.active===i?-1:opts.active-1); onChange(true); };
    // 📐 = edit this channel with handles on the stage (tap again to stop)
    var edit=document.createElement("button"); edit.className="chanbtn"+(opts.active===i?" on":""); edit.textContent="📐"; edit.title="Edit on stage";
    edit.onclick=function(){ if(opts.onSelect) opts.onSelect(opts.active===i?-1:i); };
    if(!opts.onSelect) edit.style.display="none";
    hd.appendChild(ttl); hd.appendChild(edit); hd.appendChild(dice); hd.appendChild(del); card.appendChild(hd);
    var fmt=function(v){ return (v>0?"+":"")+(Math.round(v*10)/10)+ty.unit; };
    if(ty.axes){
      var ar=document.createElement("div"); ar.className="pillrow";
      buildChips(ar,spec.axes.map(function(a){return a[1];}),(spec.axes.filter(function(a){return a[0]===c.a;})[0]||spec.axes[0])[1],function(lbl){
        spec.axes.forEach(function(a){ if(a[1]===lbl) c.a=a[0]; }); onChange(true);
      });
      card.appendChild(ar);
    }
    if(ty.dir){
      var dr=document.createElement("div"); dr.className="pillrow";
      DIRS.forEach(function(d){ var b=document.createElement("button"); b.className="pill dirpill"; b.textContent=d[0];
        b.setAttribute("aria-pressed",Math.round(c.ang)===d[1]||(d[1]===180&&Math.abs(c.ang)===180)?"true":"false");
        b.onclick=function(){ c.ang=d[1]; onChange(true); }; dr.appendChild(b); });
      card.appendChild(dr);
      card.appendChild(mkSlider("Direction",-180,180,1,c.ang||0,function(v){return Math.round(v)+"°";},function(v){ c.ang=v; onChange(false); }));
    }
    card.appendChild(mkSlider("Min (from normal)",ty.lo,ty.hi,ty.step,c.min,fmt,function(v){ c.min=v; onChange(false); }));
    card.appendChild(mkSlider("Max (from normal)",ty.lo,ty.hi,ty.step,c.max,fmt,function(v){ c.max=v; onChange(false); }));
    card.appendChild(mkSlider("Speed",0,4,0.05,c.speed==null?1:c.speed,function(v){return "×"+v.toFixed(2);},function(v){ c.speed=v; onChange(false); }));
    card.appendChild(mkSlider("Phase / delay",0,360,1,c.phase||0,function(v){return Math.round(v)+"°";},function(v){ c.phase=v; onChange(false); }));
    var wr=document.createElement("div"); wr.className="pillrow";
    buildChips(wr,WAVES.map(function(w){return w.l;}),(WAVES.filter(function(w){return w.v===(c.wave||"sine");})[0]||WAVES[0]).l,function(lbl){
      WAVES.forEach(function(w){ if(w.l===lbl) c.wave=w.v; }); onChange(true);
    });
    card.appendChild(wr);
    box.appendChild(card);
  });
}
window.RS_buildChannelUI=buildChannelUI;

/* body-part presets: default motion / amount / radius(frac of height) */
var PARTS=[
  {name:"Head",  motion:"nod",     amp:1.0, rad:0.16},
  {name:"Chest", motion:"breathe", amp:1.0, rad:0.22},
  {name:"Belly", motion:"swell",   amp:1.2, rad:0.20},
  {name:"Hip",   motion:"sway",    amp:0.6, rad:0.22},
  {name:"L Hand",motion:"sway",    amp:1.5, rad:0.14},
  {name:"R Hand",motion:"sway",    amp:1.5, rad:0.14},
  {name:"L Foot",motion:"pinned",  amp:0.0, rad:0.16},
  {name:"R Foot",motion:"pinned",  amp:0.0, rad:0.16},
  {name:"Shoulder",motion:"bob",   amp:0.5, rad:0.18},
  {name:"Custom",motion:"custom",  amp:0.6, rad:0.16}
];

