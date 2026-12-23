/* Living Scene · texture/tex-look.js  (v2.9.3)
   📋 Look files: one JSON file that describes any look made in 🪨 Textures (a ground texture, 🌊 water,
   or a 🌅 sky) so it can be shared with other agents (ChatGPT, Claude, Replit…) and used in other games.

   A look file holds:
     · summary   — the look in plain words
     · settings  — exactly what Living Scene needs to recreate it (Open look file loads it back)
     · forAgents — what every setting means and its range, the worked-out colours/directions,
                   how the look is made, and the real source code (shader + maths), so an agent can
                   rebuild it in Three.js, Godot, Unity… and change it
   Copy look → the clipboard (paste into any agent). Save look file → Share / Save as name.look.json.
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

var LOOK_FORMAT="living-scene-look", LOOK_FORMAT_VERSION=1;

/* ---------- what each setting means (for people and agents) ---------- */
var LOOK_MEANING={
  // ground textures (Texture Lab v0.4 settings)
  seed:"random seed: same seed + same settings = the same pixels",
  materialPattern:"structure: granular (soil/sand), pebbles (gravel), cracked (dry plates), stone (ridged rock), bark, wood, veins (leaves), classic (v0.3 noise), water",
  patternDirection:"grain direction for bark/wood/veins",
  patternStretch:"how stretched bark/wood/veins are", shapeSharpness:"edge sharpness of the structure",
  reliefDepth:"how deep the height/relief is (%)", baseScale:"layer 1 large shapes: frequency", baseStrength:"layer 1 strength (%)",
  rockScale:"layer 2 surface shapes: frequency", rockStrength:"layer 2 strength (%)", detailScale:"layer 3 fine detail: frequency",
  detailStrength:"layer 3 strength (%)", grainDensity:"layer 4 micro grain: frequency", grainAmount:"layer 4 strength (%)",
  microSharpness:"micro grain sharpness", colorContrast:"colour contrast (%)", colorVariation:"colour variation (%)",
  colorDetail:"micro colour detail (%)", lowColor:"colour of the low parts", midColor:"colour of the middle", highColor:"colour of the high parts / rock",
  heightLow:"height levels: black point (%)", heightHigh:"height levels: white point (%)",
  normalStrength:"normal-map strength (%)", normalY:"true = OpenGL/Godot normals (+Y up); false = DirectX",
  roughness:"average roughness (%, 0 = mirror, 100 = matte)", roughVariation:"roughness variation with height (%)",
  aoStrength:"ambient-occlusion darkness in crevices (%)", aoRadius:"AO radius (px)",
  resolution:"export size in px (64–8192, or custom)", procName:"the texture's name",
  // water
  waterLayers:"how many wave layers (1–4), each heading its own way",
  waveHeight:"wave height (%)", waveLength:"wavelength as % of the tile (25 = 4 crests across one tile)",
  waveDirection:"main wave direction (degrees; 0 = +X across the tile)", waveSpread:"degrees between the layers' directions",
  waveCrest:"crest sharpness (0 = round sine, 100 = peaked)", waveWarp:"natural variation: bends crest lines so they don't form a grid",
  rippleDensity:"ripple noise frequency", rippleStrength:"ripple strength (%)",
  flowSpeed:"how fast it moves in animation (0 = still)", loopSeconds:"loop length in seconds (everything repeats exactly)",
  waterClear:"transparency (%)", foamAmount:"foam on crests (%)",
  waterDeep:"deep water colour", waterShallow:"shallow water colour", waterFoam:"foam colour",
  waterReflect:"extra: sky reflection (fresnel sheen)", waterRefract:"extra: sandy bottom seen through the water",
  waterCaustics:"extra: dancing light (caustics)",
  waterNet:"light net strength (%): the bright wobbly lines of sunlight on a pool floor, baked into the maps and moving in animation",
  netScale:"light net size: how many cells across one tile",
  // skies
  hour:"time of day, 0–24 (13.25 = 1:15 pm). The sun rises due east, peaks 59° up in the south at noon, sets due west",
  dayCycle:"true = time runs through the whole day", cycleSeconds:"seconds for one whole day when the day cycle is on",
  event:"clear, storm (dark clouds + lightning), aurora (night curtains), bands (alien glowing arcs)",
  clouds:"cloud cover (%)", cloudSpeed:"cloud drift speed", stars:"star brightness at night (%)",
  sunTurn:"turns the whole sky round the vertical axis (degrees)", sunSize:"sun disc size (%)",
  customMix:"how much of your own colours are blended in (%)", zenith:"your colour for the top of the sky",
  horizon:"your colour for the horizon", glow:"your colour for the sun's glow",
  lightModel:"in 3D, the sky's sun/moon light the model", name:"the sky's name"
};

/* ---------- small helpers ---------- */
function lookHex(rgbLin){   // linear light → sRGB hex
  var s=function(v){ v=Math.max(0,Math.min(1,v)); v=v<=0.0031308?v*12.92:1.055*Math.pow(v,1/2.4)-0.055; return ("0"+Math.round(v*255).toString(16)).slice(-2); };
  return "#"+s(rgbLin[0])+s(rgbLin[1])+s(rgbLin[2]);
}
function lookRound(v,n){ var k=Math.pow(10,n||3); return Math.round(v*k)/k; }
function lookParams(S,keys){
  var out={};
  keys.forEach(function(k){
    if(!(k in S)) return;
    var p={value:S[k]};
    if(LOOK_MEANING[k]) p.meaning=LOOK_MEANING[k];
    var r=(TX_RANGES[k])||(RSSky.RANGES[k]);
    if(r && typeof S[k]==="number") p.range=[r[0],r[1]];
    out[k]=p;
  });
  return out;
}
async function lookSource(paths){
  var out={};
  for(var i=0;i<paths.length;i++){
    try{ out[paths[i]]=await (await fetch(paths[i])).text(); }catch(e){ out[paths[i]]="(couldn't read "+paths[i]+" here)"; }
  }
  return out;
}
var TX_TEX_KEYS=["materialPattern","patternDirection","patternStretch","shapeSharpness","reliefDepth","baseScale","baseStrength","rockScale","rockStrength",
  "detailScale","detailStrength","grainDensity","grainAmount","microSharpness","colorContrast","colorVariation","colorDetail","lowColor","midColor","highColor",
  "heightLow","heightHigh","normalStrength","normalY","roughness","roughVariation","aoStrength","aoRadius","seed","resolution"];
var TX_WATER_KEYS=["waterLayers","waveHeight","waveLength","waveDirection","waveSpread","waveCrest","waveWarp","rippleDensity","rippleStrength",
  "flowSpeed","loopSeconds","waterClear","foamAmount","waterNet","netScale","waterDeep","waterShallow","waterFoam","waterReflect","waterRefract","waterCaustics",
  "normalStrength","normalY","roughness","roughVariation","aoStrength","seed","resolution"];
var SKY_KEYS=["hour","dayCycle","cycleSeconds","event","clouds","cloudSpeed","stars","sunTurn","sunSize","loopSeconds","seed","customMix","zenith","horizon","glow","lightModel"];

/* ---------- build a look file for whatever 🪨 Textures is showing ---------- */
async function txLookBuild(){
  var look={format:LOOK_FORMAT, formatVersion:LOOK_FORMAT_VERSION, app:"Living Scene · Rig Studio", appVersion:APP_VERSION,
    created:new Date().toISOString(), madeAt:"https://capflyingfun.github.io/Living-Scene/"};
  if(TX.mode==="sky"){
    var S=Object.assign({},TXK.S), E=RSSky.env(S,0);
    look.kind="sky"; look.name=S.name;
    var hh=Math.floor(S.hour), mm=Math.round((S.hour-hh)*60);
    look.summary=(S.dayCycle?"A procedural sky that cycles through a whole day every "+S.cycleSeconds+" s":"A procedural sky at "+(hh<10?"0":"")+hh+":"+(mm<10?"0":"")+mm)+
      ", "+S.clouds+"% clouds"+(S.event!=="clear"?", with "+({storm:"a storm and lightning",aurora:"an aurora",bands:"alien glowing bands"}[S.event]):"")+
      (S.customMix>0?", your own colours blended in at "+S.customMix+"%":"")+". Drawn entirely by code (no images); loops every "+(S.dayCycle?S.cycleSeconds:S.loopSeconds)+" s.";
    look.settings=S;
    look.forAgents={
      howToUse:"Recreate this sky in any engine: draw a box or sphere around the camera, and in its fragment shader call skyColor(direction) from the GLSL below (it returns LINEAR colour; tone-map and convert to sRGB after). Feed it the uniforms in 'uniformsAtStart' (or recompute them each frame with env() from the source, which also gives sun/moon light colours for lighting a scene). uPh is the loop phase 0..1 (time / uLoop). To change the look, edit 'settings' and recompute, or tweak the uniforms directly.",
      howItWorks:"From Galaxy Defenders: Motherlands' procedural sky. The time of day picks the sun's height, which blends five colour stops (night, dawn, sunrise, morning, day) for the sky, the haze and the light. On top: the sun disc and glow, a moon, seeded twinkling stars, fbm clouds drifting on a ceiling, and the events (storm darkening + lightning, aurora curtains, alien bands). Everything that moves is made periodic in the loop length, so animations loop exactly.",
      parameters:lookParams(S,SKY_KEYS),
      atStart:{hour:lookRound(E.hour,2), sunDirection:E.sunDir.map(function(v){ return lookRound(v,4); }), moonDirection:E.moonDir.map(function(v){ return lookRound(v,4); }),
        night:lookRound(E.night,3), colours:{zenith:lookHex(E.zenith), horizon:lookHex(E.horizon), sunGlow:lookHex(E.glow), sun:lookHex(E.sunColour),
          cloudLit:lookHex(E.cloudLit), cloudShade:lookHex(E.cloudShade), waterReflection:lookHex(E.seaSky)},
        lighting:{keyLightDirection:E.keyDir.map(function(v){ return lookRound(v,4); }), keyLightColour:lookHex(E.keyColour), keyLightIntensity:lookRound(E.keyIntensity,3),
          skyLight:lookHex(E.hemiSky), groundLight:lookHex(E.hemiGround), skyLightIntensity:lookRound(E.hemiIntensity,3),
          note:"key light = the sun by day, the moon by night; intensities are on a scale where full daylight is key 1.5, sky light 1.7"}},
      uniformsAtStart:(function(){ var u=RSSky.uniforms(S,E), o={}; Object.keys(u).forEach(function(k){ o[k]=Array.isArray(u[k])?u[k].map(function(v){ return lookRound(v,5); }):lookRound(u[k],5); }); return o; })(),
      shaderGLSL:RSSky.GLSL,
      source:await lookSource(["js/sky.js"])
    };
  } else {
    var T=Object.assign({},TX.S), water=TX.mode==="create" && T.materialPattern==="water";
    if(TX.mode==="convert"){
      look.kind="texture-from-photo"; look.name=TX.srcName;
      look.summary="A seamless PBR material converted from a photo ("+TX.srcName+"). The photo itself isn't in this file; these are the conversion settings.";
      look.settings=T;
      look.forAgents={howToUse:"These settings turn a photo into a tiling PBR material (Base, Height, Normal, Roughness, AO). Open this file in Living Scene → 🪨 Textures and choose the photo again, or use heightFromImage() in the source on your own photo.",
        parameters:lookParams(T,TX_CONVERT_KEYS), source:await lookSource(["js/texture/tex-engine.js"])};
    } else if(water){
      var W=TexEngine.waterSpec(T);
      look.kind="water"; look.name=T.procName;
      look.summary="Procedural "+T.procName.replace(/-/g," ")+": "+W.layers.length+" wave layer"+(W.layers.length>1?"s":"")+" heading "+W.layers.map(function(l){ return ((l.angle%360)+360)%360+"°"; }).join(", ")+
        ", ripples on top, "+Math.round(W.clear*100)+"% transparent"+(W.foam>0?", foam on the crests":"")+". Every map tiles seamlessly"+(W.moving?" and the motion loops exactly every "+W.loop+" s":"")+".";
      look.settings=T;
      look.forAgents={
        howToUse:"Still maps: run generateWater() (tex-engine.js) for a tiling Base/Height/Normal/Roughness/AO. Moving water: use the GLSL in water.js — waterSurface(uv) gives colour, alpha and a tangent-space normal for a tiling uv, at time uWT (seconds, loops every uWLoop). Feed it the layer list below as uniforms uWL[i] = (kx, ky, amplitude, phase) and uWM[i] = whole wavelengths moved per loop, plus a ripple-only normal map (generateWater with part 'ripple') and the 'natural variation' warp field (waterWarpField). On a flat floor, also raise vertices by (waterWaves(uv).x - 0.5) * height for real waves.",
        howItWorks:"Sum of up to 4 sine wave layers with sharpened crests. Each layer has a whole number of crests across the tile in x and y (kx, ky), so it tiles; its direction is snapped to the nearest angle that allows that. A slow periodic noise field bends the crest lines (natural variation). Periodic fbm noise adds ripples. Moving: each layer moves a whole number of wavelengths per loop and the two ripple layers scroll a whole number of tiles per loop, so the motion loops exactly.",
        parameters:lookParams(T,TX_WATER_KEYS),
        waveLayers:W.layers.map(function(l){ return {kx:l.kx, ky:l.ky, amplitude:l.amp, phase:lookRound(l.phase,5), wavelengthsPerLoop:l.m, directionDegrees:l.angle}; }),
        rippleScrollTilesPerLoop:[W.scroll1,W.scroll2], loopSeconds:W.loop,
        colours:{deep:T.waterDeep, shallow:T.waterShallow, foam:T.waterFoam},
        source:await lookSource(["js/water.js","js/texture/tex-engine.js"])
      };
    } else {
      look.kind="texture"; look.name=T.procName;
      var pl=(TX_PATTERNS.filter(function(p){ return p[0]===T.materialPattern; })[0]||[0,T.materialPattern])[1];
      look.summary="Procedural "+T.procName.replace(/-/g," ")+" material ("+pl+"), colours "+T.lowColor+" → "+T.midColor+" → "+T.highColor+
        ", seed "+T.seed+". Tiles seamlessly; makes Base, Height, Normal ("+(T.normalY?"OpenGL":"DirectX")+"), Roughness and AO maps.";
      look.settings=T;
      look.forAgents={
        howToUse:"Run generateProcedural(size, settings) from tex-engine.js (no DOM; works in a page, a worker or Node) to get the base colour (RGBA bytes) and a height field, then normalData/roughData/aoData for the other maps. Same seed + same settings = the same pixels. Change any setting below to adjust the look.",
        howItWorks:"Four layers of periodic noise (large shapes, surface structure, fine detail, micro grain) plus a structure pattern (cellular pebbles/plates, ridges for bark/wood, veins for leaves). Every layer repeats on its own grid, so it tiles. Height drives the colour ramp (low → mid → high), and the normal, roughness and AO maps are worked out from the height.",
        parameters:lookParams(T,TX_TEX_KEYS),
        compatibility:"These settings use the same names as Local Texture Lab v0.4 (Living Scene's Textures loads its project files).",
        source:await lookSource(["js/texture/tex-engine.js"])
      };
    }
  }
  return look;
}
function txLookFileName(look){ return txStem(look.name||"look")+".look.json"; }

/* ---------- copy / save / open ---------- */
async function txLookCopy(){
  try{
    var look=await txLookBuild(), text=JSON.stringify(look,null,2);
    await navigator.clipboard.writeText(text);
    txLookNote("📋 Copied “"+look.name+"” ("+Math.round(text.length/1024)+" KB). Paste it into any agent.");
  }catch(e){ txLookNote("Couldn't copy here ("+e.message+"). Use Save look file instead.",true); }
}
async function txLookSave(){
  var look=await txLookBuild();
  var f=new File([JSON.stringify(look,null,2)],txLookFileName(look),{type:"application/json"});
  TXE.result=[f]; TXK.result=[f];
  txLookNote("Ready: "+f.name+" ("+Math.round(f.size/1024)+" KB).");
  try{ if(navigator.canShare && navigator.canShare({files:[f]})){ await navigator.share({files:[f],title:look.name}); return; } }
  catch(e){ if(e && e.name==="AbortError") return; }
  txDownload([f]);
}
async function txLookOpen(file){
  try{
    var look=JSON.parse(await file.text());
    if(look.format!==LOOK_FORMAT || !look.settings) throw new Error("this isn't a Living Scene look file");
    if(look.kind==="sky"){
      TX.mode="sky"; TXK.S=RSSky.clean(look.settings); TXK.preset=null;
    } else {
      TX.mode=(look.kind==="texture-from-photo")?"convert":"create";
      TX.S=txClean(Object.assign({},TX.S,look.settings)); TX.preset=null;
    }
    txBuildPanel(); txSchedule();
    txLookNote("Opened “"+(look.name||"look")+"” ("+look.kind+")"+(look.kind==="texture-from-photo"?". Choose the photo again to see it.":"."));
  }catch(e){ txLookNote("Couldn't open that look file: "+e.message,true); }
}
function txLookNote(t,warn){ var n=$("txLookNote"); if(n){ n.textContent=t; n.classList.toggle("warn",!!warn); } txStatus(t); }

// the 📋 section (inside the Texture Library group)
function txLookSection(b){
  txSub(b,"📋 Look file · share with other agents");
  var r=txEl("div","row2");
  var c=txEl("button","btn primary","📋 Copy look"), s=txEl("button","btn","Save look file");
  c.addEventListener("click",txLookCopy); s.addEventListener("click",txLookSave);
  r.appendChild(c); r.appendChild(s); b.appendChild(r);
  var o=txEl("button","btn wide","Open look file"); o.style.marginTop="8px";
  o.addEventListener("click",function(){ $("txLookFile").click(); }); b.appendChild(o);
  if(!$("txLookFile")){ var fi=txEl("input"); fi.type="file"; fi.id="txLookFile"; fi.accept=".json,application/json"; fi.style.display="none"; document.body.appendChild(fi);
    fi.addEventListener("change",function(){ var f=this.files&&this.files[0]; this.value=""; if(f) txLookOpen(f); }); }
  var n=txEl("div","txnote"); n.id="txLookNote";
  n.textContent="One JSON with the look in plain words, every setting (what it does and its range), the worked-out colours, and the real shader/maths code, so another agent can rebuild it in Three.js, Godot or any engine and change it. Open look file loads one back in.";
  b.appendChild(n);
}
