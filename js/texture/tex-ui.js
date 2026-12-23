/* Living Scene · texture/tex-ui.js
   🪨 Textures workspace UI: the workspace switch, the panel (every Texture Lab v0.4 control),
   presets, batch photos, the live preview with pinch-zoom/pan, and automatic saving.
   Rendering runs in the background worker; if you change a setting mid-render the newest
   settings always get rendered (the Lab could skip them).
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

var TX={
  mode:"create", view:"base", S:txClean(), preset:null, maps:null, busy:false, dirty:false, token:0,
  batch:[], active:0, srcName:"texture", opened:false, built:false
};

/* ---------- Texture Lab presets (unchanged) ---------- */
var TX_PRESET_DEFAULTS={materialPattern:"granular",patternDirection:"vertical",patternStretch:5,shapeSharpness:75,reliefDepth:100,
  baseScale:5,baseStrength:45,rockScale:18,rockStrength:65,detailScale:65,detailStrength:45,
  grainDensity:145,grainAmount:70,microSharpness:72,colorContrast:120,colorVariation:45,colorDetail:65,
  normalStrength:125,roughness:78,roughVariation:22,aoStrength:55,aoRadius:4,heightLow:4,heightHigh:96};
var TX_PRESETS={
 rocky:{procName:"forest-soil",lowColor:"#38261b",midColor:"#786047",highColor:"#b49b7a",grainDensity:135,grainAmount:52,colorContrast:130,colorDetail:48},
 sand:{procName:"fine-sand",lowColor:"#a18a5c",midColor:"#cbbb94",highColor:"#f1e4bc",baseStrength:13,rockStrength:35,grainDensity:310,grainAmount:65,detailStrength:18,shapeSharpness:85,microSharpness:85,colorContrast:110,reliefDepth:55,normalStrength:100,roughness:86,aoStrength:25},
 gravel:{procName:"gravel",materialPattern:"pebbles",lowColor:"#302b27",midColor:"#756c61",highColor:"#c8b9a6",rockScale:21,rockStrength:95,baseStrength:21,grainDensity:110,grainAmount:33,shapeSharpness:79,reliefDepth:145,colorContrast:147,normalStrength:160,aoStrength:67},
 mud:{procName:"wet-mud",lowColor:"#2c211a",midColor:"#66503b",highColor:"#89725b",baseScale:7,baseStrength:70,rockScale:10,rockStrength:26,grainDensity:100,grainAmount:22,detailStrength:25,microSharpness:38,reliefDepth:72,roughness:36,roughVariation:18,normalStrength:95,aoStrength:35},
 cracked:{procName:"dry-cracked-soil",materialPattern:"cracked",lowColor:"#392719",midColor:"#9a704b",highColor:"#c4a477",rockScale:14,rockStrength:100,baseStrength:22,grainAmount:35,grainDensity:145,shapeSharpness:90,normalStrength:145,reliefDepth:140,aoStrength:72},
 cliff:{procName:"cliff-rock",materialPattern:"stone",lowColor:"#302e2a",midColor:"#77756b",highColor:"#b7b2a3",baseScale:4,baseStrength:72,rockScale:9,rockStrength:73,detailStrength:40,grainAmount:32,grainDensity:125,shapeSharpness:83,reliefDepth:135,normalStrength:155,roughness:86,aoStrength:70},
 bark:{procName:"tree-bark",materialPattern:"bark",lowColor:"#35261e",midColor:"#78614f",highColor:"#af9a80",baseScale:5,baseStrength:38,rockScale:11,rockStrength:100,patternStretch:7,shapeSharpness:82,grainDensity:130,grainAmount:35,detailStrength:42,reliefDepth:135,normalStrength:165,roughness:87,aoStrength:70,colorContrast:148},
 wood:{procName:"weathered-wood",materialPattern:"wood",lowColor:"#3d2920",midColor:"#866644",highColor:"#c2a37d",baseScale:4,baseStrength:20,rockScale:13,rockStrength:88,patternStretch:10,shapeSharpness:70,grainDensity:180,grainAmount:26,detailStrength:30,normalStrength:115,reliefDepth:84,roughness:72,aoStrength:38},
 greenleaf:{procName:"green-leaf",materialPattern:"veins",lowColor:"#29471d",midColor:"#568038",highColor:"#a7be65",baseScale:7,baseStrength:45,rockScale:17,rockStrength:55,patternStretch:3,shapeSharpness:89,grainDensity:200,grainAmount:22,detailStrength:22,reliefDepth:45,normalStrength:90,roughness:54,aoStrength:19,colorContrast:115},
 dryleaf:{procName:"dry-leaf",materialPattern:"veins",lowColor:"#66401f",midColor:"#a87839",highColor:"#d5aa6d",baseScale:8,baseStrength:65,rockScale:18,rockStrength:60,patternStretch:3,shapeSharpness:86,grainDensity:190,grainAmount:35,detailStrength:40,reliefDepth:65,normalStrength:100,roughness:80,aoStrength:28,colorContrast:135},
 // v2.9.1 · 🌊 water presets (all procedural, tile seamlessly, loop when moving)
 calmwater:{waterNet:0,waveWarp:50,procName:"calm-water",materialPattern:"water",waterLayers:2,waveHeight:25,waveLength:35,waveDirection:20,waveSpread:50,waveCrest:10,rippleDensity:18,rippleStrength:30,flowSpeed:15,waterClear:45,foamAmount:0,waterDeep:"#0e3d57",waterShallow:"#3a8fa3",normalStrength:90,roughness:10,roughVariation:10,aoStrength:8,waterCaustics:false},
 ocean:{waterNet:0,waveWarp:70,procName:"ocean",materialPattern:"water",waterLayers:4,waveHeight:85,waveLength:30,waveDirection:15,waveSpread:80,waveCrest:60,rippleDensity:28,rippleStrength:45,flowSpeed:55,waterClear:15,foamAmount:35,waterDeep:"#04243d",waterShallow:"#1d6f8f",waterFoam:"#eaf4f7",normalStrength:160,roughness:18,roughVariation:20,aoStrength:12,waterCaustics:false},
 lake:{waterNet:0,waveWarp:60,procName:"lake",materialPattern:"water",waterLayers:3,waveHeight:35,waveLength:22,waveDirection:40,waveSpread:90,waveCrest:20,rippleDensity:26,rippleStrength:40,flowSpeed:22,waterClear:30,foamAmount:5,waterDeep:"#123a3a",waterShallow:"#3f7f78",normalStrength:110,roughness:12,roughVariation:12,aoStrength:10,waterCaustics:false},
 river:{waterNet:0,waveWarp:45,procName:"river",materialPattern:"water",waterLayers:3,waveHeight:40,waveLength:14,waveDirection:0,waveSpread:25,waveCrest:35,rippleDensity:40,rippleStrength:55,flowSpeed:75,waterClear:40,foamAmount:15,waterDeep:"#1b3d3f",waterShallow:"#4f8a7c",normalStrength:140,roughness:15,roughVariation:15,aoStrength:10,waterCaustics:false},
 pond:{waterNet:0,waveWarp:55,procName:"pond",materialPattern:"water",waterLayers:2,waveHeight:18,waveLength:40,waveDirection:60,waveSpread:120,waveCrest:5,rippleDensity:14,rippleStrength:35,flowSpeed:8,waterClear:25,foamAmount:0,waterDeep:"#1d3a26",waterShallow:"#4f7a4a",normalStrength:80,roughness:8,roughVariation:10,aoStrength:6,waterCaustics:false},
 puddle:{waterNet:0,waveWarp:60,procName:"rain-puddle",materialPattern:"water",waterLayers:2,waveHeight:6,waveLength:45,waveDirection:20,waveSpread:95,waveCrest:0,rippleDensity:34,rippleStrength:70,flowSpeed:12,waterClear:75,foamAmount:0,waterDeep:"#2c2f33",waterShallow:"#6b7178",normalStrength:70,roughness:4,roughVariation:8,aoStrength:4,waterCaustics:false},
 pool:{waveWarp:45,procName:"pool-caustics",materialPattern:"water",waterLayers:2,waveHeight:12,waveLength:40,waveDirection:20,waveSpread:80,waveCrest:10,rippleDensity:20,rippleStrength:30,flowSpeed:25,waterClear:45,foamAmount:0,waterNet:80,netScale:7,waterDeep:"#0a3f9e",waterShallow:"#2b6fdc",normalStrength:110,roughness:8,roughVariation:8,aoStrength:4,waterCaustics:false},
 shallow:{waterNet:0,waveWarp:60,procName:"shallow-water",materialPattern:"water",waterLayers:3,waveHeight:30,waveLength:18,waveDirection:35,waveSpread:60,waveCrest:25,rippleDensity:30,rippleStrength:45,flowSpeed:30,waterClear:70,foamAmount:8,waterDeep:"#13606e",waterShallow:"#4fb3b0",normalStrength:110,roughness:10,roughVariation:10,aoStrength:6,waterCaustics:true}
};
var TX_PRESET_LABELS=[["rocky","Forest Soil"],["sand","Fine Sand"],["gravel","Gravel"],["mud","Wet Mud"],["cracked","Dry Cracked Soil"],
  ["cliff","Cliff Rock"],["bark","Tree Bark"],["wood","Weathered Wood"],["greenleaf","Green Leaf"],["dryleaf","Dry Leaf"],
  ["calmwater","🌊 Calm Water"],["ocean","🌊 Ocean"],["lake","🌊 Lake"],["river","🌊 River"],["pond","🌊 Pond"],["puddle","🌊 Rain Puddle"],["shallow","🌊 Shallow Water"],["pool","🏊 Pool / Caustics"]];
var TX_PATTERNS=[["granular","Granular · soil/sand"],["pebbles","Pebbles · gravel"],["cracked","Cracked plates"],["stone","Stone ridges"],
  ["bark","Vertical bark"],["wood","Wood grain"],["veins","Leaf veins"],["classic","Classic v0.3 noise"],["water","🌊 Water"]];
var TX_RES=[["64","64"],["128","128"],["256","256"],["512","512"],["768","768"],["1024","1024"],["1536","1536"],["2048","2K"],["4096","4K"],["8192","8K"],["custom","Custom"]];
var TX_VIEWS=[["base","Base"],["height","Height"],["normal","Normal"],["rough","Roughness"],["ao","AO"],["tiles","3×3 Tiles"],["relief","Relief"]];

/* ---------- small UI builders (Living Scene style) ---------- */
function txEl(tag,cls,html){ var e=document.createElement(tag); if(cls) e.className=cls; if(html!=null) e.innerHTML=html; return e; }
function txHd(box,title,val){ var h=txEl("div","grouphd"); h.innerHTML="<span>"+title+"</span>"+(val!=null?'<span class="val">'+val+"</span>":""); box.appendChild(h); return h; }
function txSub(box,title){ var s=txEl("div","subhd"); s.textContent=title; box.appendChild(s); return s; }
function txHint(box,text){ var p=txEl("p","hint"); p.textContent=text; box.appendChild(p); return p; }
// a slider bound to a setting (tap its number to type an exact value)
function txSlider(box,key,label,fmt){
  var r=TX_RANGES[key], w=txEl("div","slider");
  w.innerHTML='<div class="sliderhd"><label></label><span class="num mono"></span></div><input type="range">';
  var inp=w.querySelector("input"), num=w.querySelector(".num");
  w.querySelector("label").textContent=label;
  inp.min=Math.min(r[0],TX.S[key]); inp.max=Math.max(r[1],TX.S[key]); inp.step=r[2]; inp.value=TX.S[key];
  fmt=fmt||function(v){ return String(Math.round(v*100)/100); };
  num.textContent=fmt(+TX.S[key]);
  inp.addEventListener("input",function(){ TX.S[key]=+inp.value; num.textContent=fmt(+inp.value); txChanged(); });
  box.appendChild(w); return w;
}
function txToggle(box,key,label,onChange){
  var b=txEl("button","pill"); b.textContent=label; b.setAttribute("aria-pressed",TX.S[key]?"true":"false");
  b.addEventListener("click",function(){ TX.S[key]=!TX.S[key]; b.setAttribute("aria-pressed",TX.S[key]?"true":"false"); if(onChange) onChange(); txChanged(); });
  box.appendChild(b); return b;
}
function txChips(box,key,list,onPick){
  var row=txEl("div","pillrow"); box.appendChild(row);
  var draw=function(){
    buildChips(row,list.map(function(x){return x[1];}),(list.filter(function(x){return String(x[0])===String(TX.S[key]);})[0]||[0,""])[1],function(lbl){
      list.forEach(function(x){ if(x[1]===lbl) TX.S[key]=x[0]; }); draw(); if(onPick) onPick(); txChanged();
    });
  };
  draw(); return row;
}

/* ---------- panel ---------- */
function txBuildPanel(){
  TX.built=true;
  // mode
  buildChips($("txMode"),["Create","Convert photo","🌅 Sky"],TX.mode==="create"?"Create":TX.mode==="sky"?"🌅 Sky":"Convert photo",function(l){
    TX.mode=(l==="Create")?"create":(l==="🌅 Sky")?"sky":"convert"; txBuildPanel(); txSchedule();
  });
  // v2.9.2: 🌅 Sky mode has its own panel; the texture sections step aside (the Texture Library stays)
  var isSky=(TX.mode==="sky");
  document.body.classList.toggle("tx-sky",isSky);
  ["txCreateSrc","txConvertSrc","txStructure","txWater","txLayers","txColor","txHeight","txPBR","txRes","txSend","txExport"].forEach(function(id){ $(id).style.display=isSky?"none":""; });
  $("txSky").style.display=isSky?"block":"none";
  if(isSky){ $("txName").textContent=(typeof TXK!=="undefined")?TXK.S.name:"sky"; if(typeof txSkyBuild==="function") txSkyBuild(); if(typeof txBuildLibrary==="function") txBuildLibrary(); return; }
  var isC=(TX.mode==="create"), isW=isC && TX.S.materialPattern==="water";
  ["txCreateSrc","txStructure"].forEach(function(id){ $(id).style.display=isC?"block":"none"; });
  ["txLayers","txColor"].forEach(function(id){ $(id).style.display=(isC&&!isW)?"block":"none"; });
  $("txWater").style.display=isW?"block":"none";
  $("txConvertSrc").style.display=isC?"none":"block";
  $("txName").textContent=txCurrentName();

  // --- Create: preset + seed
  var b=$("txCreateSrc"); b.innerHTML=""; txHd(b,"Preset",TX.preset?(TX_PRESET_LABELS.filter(function(p){return p[0]===TX.preset;})[0]||[0,""])[1]:"custom");
  var pr=txEl("div","pillrow"); b.appendChild(pr);
  buildChips(pr,TX_PRESET_LABELS.map(function(p){return p[1];}),TX.preset?(TX_PRESET_LABELS.filter(function(p){return p[0]===TX.preset;})[0]||[0,""])[1]:"",function(l){
    TX_PRESET_LABELS.forEach(function(p){ if(p[1]===l) txApplyPreset(p[0]); });
  });
  var nm=txEl("div","txrow"); nm.innerHTML='<label>Texture name</label>';
  var nmi=txEl("input","txnum"); nmi.type="text"; nmi.maxLength=64; nmi.value=TX.S.procName; nmi.style.width="170px";
  nmi.addEventListener("input",function(){ TX.S.procName=nmi.value; $("txName").textContent=txCurrentName(); txSaveSoon(); });
  nm.appendChild(nmi); b.appendChild(nm);
  txSlider(b,"seed","Random seed (same seed = same texture)");
  var rs=txEl("button","btn wide","🎲 New seed"); rs.addEventListener("click",function(){ TX.S.seed=1+Math.floor(Math.random()*9999); txBuildPanel(); txSchedule(); }); b.appendChild(rs);

  // --- Convert: photos, batch, seamless
  b=$("txConvertSrc"); b.innerHTML=""; txHd(b,"Photos",TX.batch.length?TX.batch.length+" image"+(TX.batch.length===1?"":"s"):"none");
  var lb=txEl("button","loadbtn"+(TX.batch.length?" loaded":""),'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15l-5-5L5 21"/><path d="M21 5H3v14"/><circle cx="8.5" cy="8.5" r="1.5"/></svg><span>'+(TX.batch.length?"Choose different photos":"Choose photos (up to 10)")+"</span>");
  lb.addEventListener("click",function(){ $("txFile").click(); }); b.appendChild(lb);
  if(!$("txFile")){ var fi=txEl("input"); fi.type="file"; fi.id="txFile"; fi.accept="image/*"; fi.multiple=true; document.body.appendChild(fi);
    fi.addEventListener("change",function(){ txAddFiles(Array.from(this.files||[])); this.value=""; }); }
  if(TX.batch.length){
    var th=txEl("div","txthumbs"); b.appendChild(th);
    TX.batch.forEach(function(it,i){
      var t=txEl("button","txthumb"+(i===TX.active?" sel":"")); t.title=it.fileName||it.name;
      t.innerHTML='<img alt=""><span></span>'; t.querySelector("img").src=it.thumb; t.querySelector("span").textContent=it.name;
      t.addEventListener("click",function(){ txSelectItem(i); }); th.appendChild(t);
    });
    if(TX.batch.length>1){
      var nav=txEl("div","row2"); var pv=txEl("button","btn","← Previous"), nx=txEl("button","btn","Next →");
      pv.addEventListener("click",function(){ txSelectItem(TX.active-1); }); nx.addEventListener("click",function(){ txSelectItem(TX.active+1); });
      nav.appendChild(pv); nav.appendChild(nx); b.appendChild(nav);
      var sy=txEl("div","pillrow"); sy.style.marginTop="10px"; b.appendChild(sy);
      txToggle(sy,"syncBatch","🔗 Same settings for all",function(){
        if(TX.S.syncBatch){ var sh=txCaptureConvert(); TX.batch.forEach(function(it){ it.settings=Object.assign({},sh); }); }
        else if(TX.batch[TX.active]) TX.batch[TX.active].settings=txCaptureConvert();
      });
      var ap=txEl("div","row2"); ap.style.marginTop="10px";
      var aa=txEl("button","btn","Apply current to all"), rm=txEl("button","btn danger","Remove this one");
      aa.addEventListener("click",function(){ var c=txCaptureConvert(); TX.batch.forEach(function(it){ it.settings=Object.assign({},c); }); txStatus("Applied current settings to "+TX.batch.length+" images."); txSaveSoon(); });
      rm.addEventListener("click",txRemoveItem); ap.appendChild(aa); ap.appendChild(rm); b.appendChild(ap);
    } else {
      var rm1=txEl("button","clearlink","remove photo"); rm1.addEventListener("click",txRemoveItem); b.appendChild(rm1);
    }
    var cl=txEl("button","clearlink","clear all photos"); cl.addEventListener("click",txClearBatch); b.appendChild(cl);
    txHint(b,TX.batch.length>1?("Viewing "+(TX.active+1)+" of "+TX.batch.length+" · "+(TX.S.syncBatch?"settings shared":"each photo has its own settings")+". Your original photos are kept unchanged."):"Your original photo is kept unchanged; every edit can be undone by changing the settings.");
  }
  txSub(b,"Seamless tiling");
  var sl=txEl("div","pillrow"); b.appendChild(sl); txToggle(sl,"seamless","Make edges tile smoothly");
  txChips(b,"seamMethod",[["offset","Offset blend · no mirror"],["mirror","Mirror · legacy"]]).style.marginTop="8px";
  txSlider(b,"tileBlend","Tile blend width",function(v){ return v+"%"; }).style.marginTop="12px";

  // --- Create: material structure, layers, colour
  b=$("txStructure"); b.innerHTML=""; txHd(b,"Material structure");
  var wasWater=TX.S.materialPattern==="water";
  txChips(b,"materialPattern",TX_PATTERNS,function(){ if((TX.S.materialPattern==="water")!==wasWater) txBuildPanel(); });
  if(isW) txBuildWater();
  else {
  txSlider(b,"shapeSharpness","Edge sharpness").style.marginTop="14px";
  txSlider(b,"patternStretch","Directional stretch (bark, wood, veins)");
  txSub(b,"Grain direction"); txChips(b,"patternDirection",[["vertical","Vertical"],["horizontal","Horizontal"]]);
  txSlider(b,"reliefDepth","Relief depth").style.marginTop="14px";
  txHint(b,"Every pattern repeats on its own grid, so created textures always tile without flipping.");
  }

  b=$("txLayers"); b.innerHTML=""; txHd(b,"Layers");
  txSub(b,"Layer 1 · Base terrain"); txSlider(b,"baseScale","Large shape frequency"); txSlider(b,"baseStrength","Strength");
  txSub(b,"Layer 2 · Surface shapes"); txSlider(b,"rockScale","Structure frequency"); txSlider(b,"rockStrength","Rock amount");
  txSub(b,"Layer 3 · Fine detail"); txSlider(b,"detailScale","Tiny surface detail"); txSlider(b,"detailStrength","Detail strength");
  txSub(b,"Layer 4 · Micro grain"); txSlider(b,"grainDensity","Grain density"); txSlider(b,"grainAmount","Grain amount"); txSlider(b,"microSharpness","Micro sharpness");

  b=$("txColor"); b.innerHTML=""; txHd(b,"Color & contrast");
  txSlider(b,"colorContrast","Color contrast"); txSlider(b,"colorVariation","Color variation"); txSlider(b,"colorDetail","Micro color detail");
  var cs=txEl("div","txcolors"); b.appendChild(cs);
  [["lowColor","Low"],["midColor","Mid"],["highColor","High / rock"]].forEach(function(c){
    var l=txEl("label"); l.textContent=c[1]; var ci=txEl("input"); ci.type="color"; ci.value=TX.S[c[0]];
    ci.addEventListener("input",function(){ TX.S[c[0]]=ci.value; txChanged(); }); l.appendChild(ci); cs.appendChild(l);
  });

  // --- height / shape (photo controls only in Convert)
  b=$("txHeight"); b.innerHTML=""; txHd(b,"Height / shape");
  if(!isC){
    txSlider(b,"heightContrast","Height contrast"); txSlider(b,"largeForm","Large form weight"); txSlider(b,"imageDetail","Fine detail");
    var iv=txEl("div","pillrow"); b.appendChild(iv); txToggle(iv,"invertHeight","Invert height (dark = raised)");
    iv.style.marginBottom="12px";
  }
  txSlider(b,"heightLow","Height levels · low"); txSlider(b,"heightHigh","Height levels · high");

  // --- PBR
  b=$("txPBR"); b.innerHTML=""; txHd(b,"PBR maps");
  txSlider(b,"normalStrength","Ground bumpiness (normal strength)");
  var ny=txEl("div","pillrow"); b.appendChild(ny); ny.style.marginBottom="12px";
  txToggle(ny,"normalY","Godot / OpenGL normal (+Y)");
  txSlider(b,"roughness","Surface roughness"); txSlider(b,"roughVariation","Roughness variation");
  txSlider(b,"aoStrength","Crevice darkness (AO)"); txSlider(b,"aoRadius","AO radius");

  // --- resolution
  b=$("txRes"); b.innerHTML=""; txHd(b,"Resolution");
  txSub(b,"Export size").style.marginTop="0";
  txChips(b,"resolution",TX_RES,function(){ txBuildPanel(); });
  if(TX.S.resolution==="custom"){
    var cr=txEl("div","txrow"); cr.innerHTML="<label>Custom size (64–8192 px)</label>";
    var ci2=txEl("input","txnum"); ci2.type="number"; ci2.min=64; ci2.max=8192; ci2.step=1; ci2.value=TX.S.customResolution;
    ci2.addEventListener("change",function(){ TX.S.customResolution=txExportSize(Object.assign({},TX.S,{resolution:"custom",customResolution:ci2.value})); ci2.value=TX.S.customResolution; txResNote(); txChanged(); });
    cr.appendChild(ci2); b.appendChild(cr);
  }
  txSub(b,"Live preview limit");
  txChips(b,"previewLimit",[["512","512 · fast"],["1024","1024 · balanced"],["1536","1536 · detailed"]],function(){ txResNote(); });
  txSub(b,"Calculation limit");
  txChips(b,"masterLimit",[["1024","1024"],["2048","2048"],["4096","4096"],["8192","8192 · full 8K"]],function(){ txResNote(); });
  var note=txEl("div","txnote"); note.id="txResNote"; b.appendChild(note);
  txResNote();

  if(typeof txBuildSend==="function") txBuildSend();
  if(typeof txBuildExport==="function") txBuildExport();
  if(typeof txBuildLibrary==="function") txBuildLibrary();
}
/* ---------- v2.9.1 · 🌊 water section ---------- */
function txBuildWater(){
  var b=$("txWater"); b.innerHTML=""; txHd(b,"🌊 Water");
  txSub(b,"Waves").style.marginTop="0";
  txSlider(b,"waterLayers","Wave layers (each heads its own way)");
  txSlider(b,"waveHeight","Wave height");
  txSlider(b,"waveLength","Wavelength",function(v){ return Math.max(1,Math.round(100/Math.max(1,v)))+" across"; });
  var dir=txSlider(b,"waveDirection","Direction",function(v){ return Math.round(v)+"°"; });
  txSlider(b,"waveSpread","Spread between layers",function(v){ return Math.round(v)+"°"; });
  txSlider(b,"waveCrest","Crest sharpness");
  txSlider(b,"waveWarp","Natural variation (bends the crests)");
  var ang=txEl("div","txnote"); ang.id="txWaterAngles"; b.appendChild(ang); txWaterNote();
  txSub(b,"Ripples & flow");
  txSlider(b,"rippleDensity","Ripple density"); txSlider(b,"rippleStrength","Ripple strength");
  txSlider(b,"flowSpeed","Flow speed (in Animate)");
  txSlider(b,"loopSeconds","Loop length (in Animate)",function(v){ return v+" s"; });
  txSub(b,"Look");
  txSlider(b,"waterClear","Transparency (in Animate)",function(v){ return v+"%"; });
  txSlider(b,"foamAmount","Foam on crests");
  txSlider(b,"waterNet","🏊 Light net (pool caustics)",function(v){ return v+"%"; });
  txSlider(b,"netScale","Light net size (cells across)");
  var cs=txEl("div","txcolors"); b.appendChild(cs);
  [["waterDeep","Deep"],["waterShallow","Shallow"],["waterFoam","Foam"]].forEach(function(c){
    var l=txEl("label"); l.textContent=c[1]; var ci=txEl("input"); ci.type="color"; ci.value=TX.S[c[0]];
    ci.addEventListener("input",function(){ TX.S[c[0]]=ci.value; txChanged(); }); l.appendChild(ci); cs.appendChild(l);
  });
  txSub(b,"Extras in Animate (cost more on phones)");
  var ex=txEl("div","pillrow"); b.appendChild(ex);
  txToggle(ex,"waterReflect","✨ Reflections"); txToggle(ex,"waterRefract","🔍 Refraction"); txToggle(ex,"waterCaustics","☀️ Caustics");
  txHint(b,"Surface roughness and normal map strength are under PBR maps. Every map tiles; each wave direction snaps to the nearest angle that tiles exactly, and moving water loops perfectly in exports.");
}
function txWaterNote(){
  var n=$("txWaterAngles"); if(!n || TX.S.materialPattern!=="water") return;
  var W=TexEngine.waterSpec(TX.S);
  n.textContent="Tiling directions: "+W.layers.map(function(L){ return ((L.angle%360)+360)%360+"°"; }).join(" · ")+(W.moving?" · loops every "+W.loop+" s":" · still (flow speed 0)");
}
// the resolution explanation (sizes, memory, what this device can do)
function txResNote(){
  var n=$("txResNote"); if(!n) return;
  var S=TX.S, size=txExportSize(S), work=txMasterSize(S,size), prev=txPreviewSize(S);
  var mem=(size*size*4/1048576).toFixed(1);
  var t="Preview "+prev+"² · calculated "+work+"² · export "+size+"². One map ≈ "+mem+" MB while saving."+(work<size?" Calculated at "+work+"² and scaled up to "+size+"².":"");
  if(TX.mode==="create" && S.materialPattern!=="classic"){
    var fine=Math.max(Number(S.grainDensity),Number(S.detailScale),Number(S.rockScale));
    if(fine>prev/2) t+=" Note: the preview can only show grain up to "+(prev/2)+" (half the preview size); the export at "+work+"² shows up to "+(work/2)+", so it will look finer.";
  }
  var warn=false;
  if(Math.max(size,work)>=4096){
    var big=Math.max(size,work);
    if(TxCaps.canvas(big)) t+=" ✓ This browser can make "+big+"×"+big+" images. Large maps take a while; keep the app open.";
    else { warn=true; var mx=TxCaps.maxCanvas(big); t+=" ⚠ This browser can't make a "+big+"×"+big+" image (its limit here is about "+mx+"×"+mx+"). You can export at "+mx+", or open Living Scene in a desktop browser for full "+big+"."; }
  }
  n.textContent=t; n.classList.toggle("warn",warn);
}

/* ---------- settings flow ---------- */
function txCurrentName(){ return TX.mode==="sky"?txStem((typeof TXK!=="undefined"&&TXK.S.name)||"sky"):TX.mode==="create"?txStem(TX.S.procName):(TX.srcName||"texture"); }
function txCaptureConvert(){ var o={}; TX_CONVERT_KEYS.forEach(function(k){ o[k]=TX.S[k]; }); return o; }
function txApplyConvert(v){ Object.keys(v||{}).forEach(function(k){ if(TX_CONVERT_KEYS.indexOf(k)>=0) TX.S[k]=v[k]; }); TX.S=txClean(TX.S); }
function txApplyPreset(name){
  var p=Object.assign({},TX_PRESET_DEFAULTS,TX_PRESETS[name]);
  Object.keys(p).forEach(function(k){ TX.S[k]=p[k]; });
  TX.S=txClean(TX.S); TX.preset=name; txBuildPanel(); txSchedule();
}
function txChanged(){
  if(TX.mode==="convert" && !TX.S.syncBatch && TX.batch[TX.active]) TX.batch[TX.active].settings=txCaptureConvert();
  if(TX.mode==="create") TX.preset=TX.preset;   // (preset stays highlighted until you pick another)
  txResNote(); txWaterNote(); txSchedule();
}
var txTimer=null;
function txSchedule(){ clearTimeout(txTimer); txTimer=setTimeout(txRender,120); txSaveSoon(); }

/* ---------- rendering (worker) ---------- */
function txStatus(t){ $("txStatus").textContent=t; }
function txReleaseMaps(m){ if(!m) return; Object.keys(m).forEach(function(k){ if(m[k] && m[k].getContext) txRelease(m[k]); }); }
async function txRender(){
  if(TX.mode==="sky") return;                     // 🌅 the sky draws itself live (tex-sky.js)
  if(TX.busy){ TX.dirty=true; return; }          // newest settings get rendered when this one finishes
  TX.busy=true; TX.dirty=false;
  var token=++TX.token, S=Object.assign({},TX.S), size=txPreviewSize(S), mode=TX.mode;
  $("txBusy").classList.add("show");
  try{
    var job, baseCanvas=null;
    if(mode==="convert"){
      var it=TX.batch[TX.active];
      if(!it){ txReleaseMaps(TX.maps); TX.maps=null; txDraw(); txStatus("Choose a photo to convert into a material."); return; }
      baseCanvas=txMaterialBase(it.img,size,S);
      job={mode:"convert",size:size,S:S,rgba:new Uint8ClampedArray(txRGBA(baseCanvas)),maps:["height","normal","rough","ao","relief"]};
    } else job={mode:"create",size:size,S:S,maps:["height","normal","rough","ao","relief"]};
    txStatus("Rendering "+size+"²…");
    var out=await TxWork.run(job);
    if(token!==TX.token) return;
    var maps={
      base:baseCanvas||txFromRGBA(out.base,size), height:txFromRGBA(out.height,size), normal:txFromRGBA(out.normal,size),
      rough:txFromRGBA(out.rough,size), ao:txFromRGBA(out.ao,size), relief:txFromRGBA(out.relief,size)
    };
    txReleaseMaps(TX.maps); TX.maps=maps; TX.mapsMode=mode; TX.mapsSize=size;
    txDraw();
    var ex=txExportSize(S);
    txStatus(size+"² preview · "+ex+"² export · "+(mode==="create"?"created textures tile perfectly":"check 3×3 Tiles for seams"));
  }catch(err){
    if(!/cancel/.test(err.message)){ console.error(err); txStatus("Render error: "+err.message); }
  }finally{
    TX.busy=false; $("txBusy").classList.remove("show");
    if(TX.dirty) txRender();
  }
}

/* ---------- preview: map views, pinch-zoom + pan ---------- */
var TXV={z:1,x:0,y:0};
function txDraw(){
  var c=$("txView"), r=$("txStage").getBoundingClientRect(); if(r.width<2) return;
  var dpr=Math.min(window.devicePixelRatio||1,2), W=Math.round(r.width*dpr), H=Math.round(r.height*dpr);
  if(c.width!==W||c.height!==H){ c.width=W; c.height=H; }
  var x=c.getContext("2d"); x.setTransform(1,0,0,1,0,0); x.fillStyle="#0e0f12"; x.fillRect(0,0,W,H);
  var m=TX.maps, src=null;
  if(m) src=(TX.view==="tiles"||TX.view==="relief")?(TX.view==="tiles"?m.base:m.relief):m[TX.view];
  if(!src){
    x.fillStyle="#8a8f99"; x.textAlign="center"; x.font=(15*dpr)+"px -apple-system,system-ui,sans-serif";
    x.fillText(TX.mode==="convert"?"Choose a photo to convert":"Pick a preset to start",W/2,H/2); return;
  }
  var side=Math.min(W,H-46*dpr)*0.9*TXV.z, cx=W/2+TXV.x*dpr, cy=H/2+12*dpr+TXV.y*dpr;
  x.imageSmoothingEnabled=TXV.z<=1.01; x.imageSmoothingQuality="high";
  if(TX.view==="tiles"){
    var s=side/3; for(var j=0;j<3;j++) for(var i=0;i<3;i++) x.drawImage(src,cx-side/2+i*s,cy-side/2+j*s,s+0.5,s+0.5);
  } else x.drawImage(src,cx-side/2,cy-side/2,side,side);
  x.strokeStyle="rgba(255,255,255,.08)"; x.lineWidth=1; x.strokeRect(cx-side/2,cy-side/2,side,side);
  $("txReset").classList.toggle("show",TXV.z!==1||TXV.x!==0||TXV.y!==0);
}
function txBuildViews(){
  buildChips($("txViews"),TX_VIEWS.map(function(v){return v[1];}),(TX_VIEWS.filter(function(v){return v[0]===TX.view;})[0])[1],function(l){
    TX_VIEWS.forEach(function(v){ if(v[1]===l) TX.view=v[0]; }); txBuildViews(); txDraw(); txSaveSoon();
  });
}
(function(){
  var P={}, start=null, moved=false;
  var snap=function(){ var k=Object.keys(P), a=P[k[0]], b=P[k[1]];
    return {n:k.length,cx:b?(a.x+b.x)/2:a.x,cy:b?(a.y+b.y)/2:a.y,d:b?Math.hypot(a.x-b.x,a.y-b.y):0,z:TXV.z,x:TXV.x,y:TXV.y}; };
  var v=$("txView");
  v.addEventListener("pointerdown",function(e){ P[e.pointerId]={x:e.clientX,y:e.clientY}; start=snap(); moved=false; try{ v.setPointerCapture(e.pointerId); }catch(_){} });
  v.addEventListener("pointermove",function(e){
    if(!P[e.pointerId]) return; P[e.pointerId]={x:e.clientX,y:e.clientY};
    var g=snap(); if(g.n!==start.n){ start=g; return; }
    if(Math.abs(g.cx-start.cx)+Math.abs(g.cy-start.cy)>4||g.n>1) moved=true;
    var z=start.z; if(g.n>1&&start.d>0) z=Math.max(0.3,Math.min(24,start.z*g.d/start.d));
    var r=$("txStage").getBoundingClientRect(), ox=start.cx-r.left-r.width/2, oy=start.cy-r.top-r.height/2;
    TXV.z=z; TXV.x=(g.cx-start.cx)+ox-(ox-start.x)*(z/start.z); TXV.y=(g.cy-start.cy)+oy-(oy-start.y)*(z/start.z);
    txDraw();
  });
  var up=function(e){ delete P[e.pointerId]; if(Object.keys(P).length) start=snap(); };
  v.addEventListener("pointerup",up); v.addEventListener("pointercancel",up);
  v.addEventListener("dblclick",function(){ TXV={z:1,x:0,y:0}; txDraw(); });
  v.addEventListener("wheel",function(e){ e.preventDefault(); TXV.z=Math.max(0.3,Math.min(24,TXV.z*(e.deltaY<0?1.12:1/1.12))); txDraw(); },{passive:false});
  $("txReset").addEventListener("click",function(){ TXV={z:1,x:0,y:0}; txDraw(); });
  if(window.ResizeObserver) new ResizeObserver(function(){ if(window.RS_ws==="tex") txDraw(); }).observe($("txStage"));
})();

/* ---------- photos (batch of up to 10, originals kept) ---------- */
async function txAddFiles(files){
  files=files.filter(function(f){ return /^image\//.test(f.type); });
  if(!files.length) return;
  var take=files.slice(0,10);
  txStatus("Loading "+take.length+" photo"+(take.length===1?"":"s")+"…");
  var items=[];
  for(var i=0;i<take.length;i++){
    try{ var img=await txImageFromBlob(take[i]);
      items.push({img:img,blob:take[i],fileName:take[i].name,name:txStem(take[i].name),thumb:txThumb(img),settings:txCaptureConvert()}); }
    catch(e){ txStatus(e.message); }
  }
  if(!items.length) return;
  TX.batch=items; TX.active=0; TX.srcName=items[0].name; TX.mode="convert";
  txBuildPanel(); txSchedule();
  if(files.length>10) txStatus("Only the first 10 photos were added.");
}
function txSelectItem(i){
  if(!TX.batch.length) return;
  if(!TX.S.syncBatch && TX.batch[TX.active]) TX.batch[TX.active].settings=txCaptureConvert();
  TX.active=(i+TX.batch.length)%TX.batch.length;
  var it=TX.batch[TX.active];
  if(!TX.S.syncBatch) txApplyConvert(it.settings);
  TX.srcName=it.name; txBuildPanel(); txSchedule();
}
function txRemoveItem(){
  if(!TX.batch.length) return;
  TX.batch.splice(TX.active,1);
  if(!TX.batch.length){ txClearBatch(); return; }
  TX.active=Math.min(TX.active,TX.batch.length-1);
  var it=TX.batch[TX.active]; if(!TX.S.syncBatch) txApplyConvert(it.settings);
  TX.srcName=it.name; txBuildPanel(); txSchedule();
}
function txClearBatch(){ TX.batch=[]; TX.active=0; TX.srcName="texture"; txBuildPanel(); txSchedule(); }

/* ---------- automatic saving (this device) ---------- */
var txSaveT=null;
function txSaveSoon(){ clearTimeout(txSaveT); txSaveT=setTimeout(txSaveSession,700); }
function txSaveSession(){
  if(!TX.opened) return;
  var sess={v:1,mode:TX.mode,S:TX.S,preset:TX.preset,view:TX.view,srcName:TX.srcName,active:TX.active,
    sky:(typeof TXK!=="undefined")?{S:TXK.S,preset:TXK.preset}:null,
    batch:TX.batch.map(function(it){ return {blob:it.blob,fileName:it.fileName,name:it.name,settings:it.settings}; })};
  TxDB.put("session",sess).catch(function(e){ console.warn("Texture session not saved",e); });
}
async function txRestoreSession(){
  var s=null; try{ s=await TxDB.get("session"); }catch(e){}
  if(!s){ txApplyPreset("rocky"); return; }
  TX.mode=(s.mode==="convert"||s.mode==="sky")?s.mode:"create"; TX.S=txClean(s.S);
  if(s.sky && typeof TXK!=="undefined"){ TXK.S=RSSky.clean(s.sky.S); TXK.preset=s.sky.preset||null; } TX.preset=s.preset||null; TX.view=s.view||"base"; TX.srcName=s.srcName||"texture";
  TX.batch=[];
  for(var i=0;i<(s.batch||[]).length;i++){
    var b=s.batch[i];
    try{ var img=await txImageFromBlob(b.blob); TX.batch.push({img:img,blob:b.blob,fileName:b.fileName,name:b.name,thumb:txThumb(img),settings:b.settings||txCaptureConvert()}); }catch(e){}
  }
  TX.active=Math.min(s.active||0,Math.max(0,TX.batch.length-1));
}

/* ---------- workspace switch (🎬 Animate | 🪨 Textures) ---------- */
async function txOpen(){
  if(TX.opened) return;
  TX.opened=true;
  await txRestoreSession();
  txBuildPanel(); txBuildViews(); txSchedule();
}
function setWorkspace(ws){
  window.RS_ws=ws;
  document.body.classList.toggle("ws-tex",ws==="tex");
  $("wsAnim").setAttribute("aria-pressed",ws==="anim"?"true":"false");
  $("wsTex").setAttribute("aria-pressed",ws==="tex"?"true":"false");
  try{ localStorage.setItem("rs_ws",ws); }catch(e){}
  if(ws==="tex"){ if(presenting) setPresent(false); txOpen(); setTimeout(txDraw,30); }
  else { setTimeout(function(){ resizeGL(); },30); }
}
$("wsAnim").addEventListener("click",function(){ setWorkspace("anim"); });
$("wsTex").addEventListener("click",function(){ setWorkspace("tex"); });
window.RS_ws="anim";
