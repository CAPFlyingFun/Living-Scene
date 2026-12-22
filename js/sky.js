/* Living Scene · sky.js  (v2.9.2)
   🌅 Procedural skies, brought over from Galaxy Defenders: Motherlands (Game/src/world/island/proceduralSky.ts):
   the same day (night → dawn → sunrise → morning → day stops, blended by the sun's height), the sun and moon,
   seeded twinkling stars, drifting clouds, and the sky events: ⛈ storm (with lightning), 🌌 aurora, 🪐 alien bands.
   Drawn entirely by code: no pictures, nothing downloaded.

   Living Scene additions:
     · your own colours (top of the sky, horizon, sun glow) blended over the time of day, so you can make your own skies
     · sun direction (turn the whole sky), sun size, star amount, cloud speed
     · LOOPS: everything that moves (clouds, stars, aurora, bands, lightning, the day cycle) repeats exactly every
       loop, so GIF/MP4 exports of that length join up with no jump
   Used by: 🪨 Textures → 🌅 Sky (preview + panorama PNG), Animate 3D (sky around the model, lights the model),
   Animate 2D (live sky background).
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

var RSSky=(function(){
  /* ---------- the day, stop by stop (from GDM, unchanged) ---------- */
  var STOPS=[
    {sunY:-0.3, zenith:0x050a20, horizon:0x16224a, glow:0x000000, glowAmount:0, sun:0xffffff,
      keyColour:0xa9b8ff, keyIntensity:0.32, hemiSky:0x3e4c88, hemiGround:0x0a0e1c, hemiIntensity:0.55,
      fog:0x121a33, cloudLit:0x3a4466, cloudShade:0x151b30, stars:1, seaSky:0x1a2650},
    {sunY:-0.08, zenith:0x1c2260, horizon:0x7a4a86, glow:0xc06a8a, glowAmount:0.5, sun:0xff8a5a,
      keyColour:0x9fb0ff, keyIntensity:0.22, hemiSky:0x6a6ab0, hemiGround:0x120e22, hemiIntensity:0.65,
      fog:0x3a3060, cloudLit:0x8a6a9a, cloudShade:0x2a2440, stars:0.45, seaSky:0x4a3a70},
    {sunY:0.04, zenith:0x4a4aa5, horizon:0xff8a4c, glow:0xff6a3a, glowAmount:1, sun:0xffa060,
      keyColour:0xff9a5a, keyIntensity:0.8, hemiSky:0xe0a8b8, hemiGround:0x2a1e30, hemiIntensity:1.0,
      fog:0xd9927a, cloudLit:0xff9a6a, cloudShade:0x6a4a7a, stars:0, seaSky:0xe09a8a},
    {sunY:0.2, zenith:0x2f5fb8, horizon:0xf3c99a, glow:0xffb070, glowAmount:0.6, sun:0xffe0b0,
      keyColour:0xffd6a8, keyIntensity:1.35, hemiSky:0xd9d6f0, hemiGround:0x1a2236, hemiIntensity:1.5,
      fog:0xd8c8b4, cloudLit:0xffe2c2, cloudShade:0xa8a4c0, stars:0, seaSky:0xc4c6d8},
    {sunY:0.45, zenith:0x1e63c8, horizon:0xa8d6ee, glow:0xfff4d6, glowAmount:0.25, sun:0xfff8e8,
      keyColour:0xffffff, keyIntensity:1.5, hemiSky:0xcfe0ff, hemiGround:0x1a2740, hemiIntensity:1.7,
      fog:0xbcc6cc, cloudLit:0xffffff, cloudShade:0xb8c4d6, stars:0, seaSky:0x9fc6df}
  ];
  var STORM={sky:0x4a5568, horizon:0x7d8796, hemi:0x7d8aa0, fog:0x6b7686, cloudLit:0x9aa4b4, cloudShade:0x3a4250};
  var NOON=59.04*Math.PI/180;

  // colours: sRGB hex → linear light (what the sky's maths works in)
  function lin(c){ return c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4); }
  function hex(h){ if(typeof h==="string") h=parseInt(h.slice(1),16); return [lin(((h>>16)&255)/255),lin(((h>>8)&255)/255),lin((h&255)/255)]; }
  function mix(a,b,t){ return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]; }
  function scale(a,k){ return [a[0]*k,a[1]*k,a[2]*k]; }
  var smooth=function(t){ return t*t*(3-2*t); }, clamp01=function(v){ return Math.max(0,Math.min(1,v)); };
  function norm(v){ var l=Math.hypot(v[0],v[1],v[2])||1; return [v[0]/l,v[1]/l,v[2]/l]; }
  function turnY(v,a){ var c=Math.cos(a), s=Math.sin(a); return [v[0]*c+v[2]*s, v[1], -v[0]*s+v[2]*c]; }

  // where the sun is at an hour (0..24): rises east, highest in the south at 59° at noon, sets west (GDM)
  function sunDir(hour){
    var turn=((hour-6)/24)*Math.PI*2, east=Math.cos(turn), up=Math.sin(turn);
    return norm([east, up*Math.sin(NOON), up*Math.cos(NOON)]);
  }

  /* ---------- settings ---------- */
  var DEFAULTS={
    hour:13.25, dayCycle:false, cycleSeconds:24, event:"clear", clouds:35, cloudSpeed:40, stars:100,
    sunTurn:0, sunSize:100, loopSeconds:12, seed:7,
    customMix:0, zenith:"#1e63c8", horizon:"#a8d6ee", glow:"#ffb070",
    lightModel:true, name:"clear-day"
  };
  var RANGES={hour:[0,24,0.25], cycleSeconds:[4,120,1], clouds:[0,100,1], cloudSpeed:[0,100,1], stars:[0,200,1],
    sunTurn:[0,359,1], sunSize:[30,400,1], loopSeconds:[2,60,1], seed:[1,9999,1], customMix:[0,100,1]};
  var BOOL=["dayCycle","lightModel"];
  function clean(src){
    var S={};
    Object.keys(DEFAULTS).forEach(function(k){
      var v=(src&&src[k]!==undefined)?src[k]:DEFAULTS[k];
      if(BOOL.indexOf(k)>=0) v=(v===true||v==="true"); else if(RANGES[k]) v=Number(v); else v=String(v);
      S[k]=v;
    });
    if(["clear","storm","aurora","bands"].indexOf(S.event)<0) S.event="clear";
    return S;
  }
  var PRESETS={
    clearday:{name:"clear-day",hour:13.25,event:"clear",clouds:35,customMix:0},
    morning:{name:"morning",hour:8.5,event:"clear",clouds:45,customMix:0},
    sunrise:{name:"sunrise",hour:6.35,event:"clear",clouds:40,customMix:0},
    sunset:{name:"sunset",hour:17.7,event:"clear",clouds:50,customMix:0,sunTurn:0},
    goldenhour:{name:"golden-hour",hour:16.9,event:"clear",clouds:25,customMix:0},
    night:{name:"starry-night",hour:0.5,event:"clear",clouds:10,stars:140,customMix:0},
    storm:{name:"tropical-storm",hour:14,event:"storm",clouds:100,customMix:0},
    aurora:{name:"aurora-night",hour:1,event:"aurora",clouds:0,stars:120,customMix:0},
    alien:{name:"alien-sky",hour:21,event:"bands",clouds:20,stars:150,customMix:55,zenith:"#1a0b3a",horizon:"#3b8f86",glow:"#c05aff"},
    overcast:{name:"overcast",hour:12,event:"clear",clouds:92,cloudSpeed:25,customMix:35,zenith:"#7d8796",horizon:"#b9c1c9",glow:"#d9dde0"}
  };
  var PRESET_LABELS=[["clearday","☀️ Clear Day"],["morning","🌤 Morning"],["sunrise","🌅 Sunrise"],["goldenhour","✨ Golden Hour"],["sunset","🌇 Sunset"],
    ["night","🌙 Starry Night"],["overcast","☁️ Overcast"],["storm","⛈ Storm"],["aurora","🌌 Aurora"],["alien","🪐 Alien Sky"]];

  /* ---------- the sky at a moment: everything the shader + lights need ----------
     tSec = clock seconds (for the day cycle and lightning; the shader gets the loop phase) */
  function env(S,tSec){
    var L=S.dayCycle?S.cycleSeconds:S.loopSeconds;
    var ph=((tSec%L)+L)%L/L;
    var hour=S.dayCycle?((S.hour+ph*24)%24):S.hour;
    var turn=S.sunTurn*Math.PI/180;
    var sd=sunDir(hour);
    var md=norm([-sd[0]+0.25,-sd[1]+0.15,-sd[2]-0.2]);
    var y=sd[1], i=0;
    while(i<STOPS.length-2 && y>STOPS[i+1].sunY) i++;
    var a=STOPS[i], b=STOPS[i+1], t=smooth(clamp01((y-a.sunY)/(b.sunY-a.sunY)));
    var col=function(k){ return mix(hex(a[k]),hex(b[k]),t); }, num=function(k){ return a[k]+(b[k]-a[k])*t; };
    var E={hour:hour, phase:ph, loop:L, sunDir:turnY(sd,turn), moonDir:turnY(md,turn),
      zenith:col("zenith"), horizon:col("horizon"), glow:col("glow"), glowAmount:num("glowAmount"), sunColour:col("sun"),
      hemiSky:col("hemiSky"), hemiGround:col("hemiGround"), hemiIntensity:num("hemiIntensity"),
      cloudLit:col("cloudLit"), cloudShade:col("cloudShade"), stars:num("stars"), seaSky:col("seaSky"),
      storm:0, aurora:0, bands:0, flash:0};
    E.night=1-smooth(clamp01((y+0.1)/0.22)); E.moon=E.night;
    var sunPart=Math.max(0,num("keyIntensity"))*smooth(clamp01((y+0.02)/0.06));
    var moonPart=0.3*(1-smooth(clamp01((y+0.12)/0.1)));
    if(sunPart>=moonPart){ E.keyDir=E.sunDir.slice(); E.keyColour=col("keyColour"); E.keyIntensity=sunPart; }
    else { E.keyDir=E.moonDir.slice(); E.keyColour=hex(0xa9b8ff); E.keyIntensity=moonPart; }
    if(E.keyDir[1]<0.08){ E.keyDir[1]=0.08; E.keyDir=norm(E.keyDir); }
    E.cloudCover=S.clouds/100;
    if(S.event==="storm"){
      E.storm=1; E.cloudCover=Math.max(E.cloudCover,0.95);
      var dk=function(c,to,k){ return mix(c,scale(hex(to),0.25+0.75*(1-E.night)),k); };
      E.zenith=dk(E.zenith,STORM.sky,0.75); E.horizon=dk(E.horizon,STORM.horizon,0.75); E.hemiSky=dk(E.hemiSky,STORM.hemi,0.6);
      E.cloudLit=dk(E.cloudLit,STORM.cloudLit,0.8); E.cloudShade=dk(E.cloudShade,STORM.cloudShade,0.8); E.seaSky=dk(E.seaSky,STORM.horizon,0.6);
      E.keyIntensity*=0.35; E.hemiIntensity*=0.6; E.glowAmount*=0.2; E.stars*=0.1; E.moon*=0.15;
      // lightning: a few strikes at seeded moments in the loop (same every loop)
      var f=0;
      for(var k=0;k<3;k++){
        var at=((Math.sin((S.seed+1)*12.9898+k*78.233)*43758.5453)%1+1)%1;
        var dt=(ph-at)*L; if(dt<0) dt+=L;
        if(dt<0.35) f=Math.max(f,dt<0.08?1:Math.max(0,1-(dt-0.08)/0.27)*(0.5+0.5*Math.sin(dt*60)));
      }
      E.flash=f; E.hemiIntensity+=f*2.5;
    } else if(S.event==="aurora") E.aurora=E.night;
    else if(S.event==="bands") E.bands=0.35+0.65*E.night;
    E.stars*=S.stars/100;
    // your own colours, blended over the time of day
    var cm=S.customMix/100;
    if(cm>0){
      E.zenith=mix(E.zenith,hex(S.zenith),cm); E.horizon=mix(E.horizon,hex(S.horizon),cm);
      E.glow=mix(E.glow,hex(S.glow),cm); E.glowAmount=Math.max(E.glowAmount,0.6*cm);
      E.hemiSky=mix(E.hemiSky,mix(hex(S.horizon),hex(S.zenith),0.4),cm*0.6); E.seaSky=mix(E.seaSky,hex(S.horizon),cm);
    }
    return E;
  }

  /* ---------- the sky's shader (GDM's, made loop-safe). skyColor(d) = linear colour looking along d ---------- */
  var GLSL=[
    "uniform vec3 uZenith, uHorizon, uGlow, uSun, uSunDir, uMoonDir, uCloudLit, uCloudShade;",
    "uniform float uGlowAmount, uStars, uMoon, uCloud, uStorm, uAurora, uBands, uFlash, uPh, uLoop, uCloudSpeed, uSunSize, uSeed;",
    "float h3(vec3 p){ p=fract(p*0.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }",
    "float h2(vec2 p){ vec3 p3=fract(vec3(p.xyx)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }",
    "float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);",
    "  return mix(mix(h2(i),h2(i+vec2(1.0,0.0)),f.x),mix(h2(i+vec2(0.0,1.0)),h2(i+vec2(1.0,1.0)),f.x),f.y); }",
    "float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){ s+=a*n2(p); p=p*2.02+13.1; a*=0.5; } return s/0.9375; }",
    // a point that goes once round a circle per loop (moving noise along it makes motion that repeats exactly)
    "vec2 circ(float speed){ float a=6.2831853*uPh, r=speed*uLoop/6.2831853; return vec2(cos(a),sin(a))*r; }",
    "vec3 skyColor(vec3 d){",
    "  d=normalize(d); float y=d.y;",
    "  vec3 col=mix(uHorizon,uZenith,pow(clamp(y,0.0,1.0),0.55));",
    "  col=mix(col,uHorizon*0.55,smoothstep(0.0,-0.3,y));",
    "  float toSun=dot(d,uSunDir), near=max(toSun,0.0);",
    "  col+=uGlow*(pow(near,5.0)*0.5+pow(near,40.0)*0.6)*uGlowAmount;",
    "  vec2 flatD=normalize(d.xz+1e-5), flatSun=normalize(uSunDir.xz+1e-5);",
    "  col+=uGlow*pow(max(dot(flatD,flatSun),0.0),3.0)*exp(-max(y,0.0)*6.0)*smoothstep(-0.15,0.0,y)*uGlowAmount*0.55;",
    "  col*=1.0-0.25*uStorm;",
    // stars: each twinkles a whole number of times per loop
    "  if(uStars>0.01 && y>0.0){",
    "    vec3 p=d*260.0+uSeed; vec3 cell=floor(p); float r=h3(cell);",
    "    if(r>0.975){",
    "      vec3 at=vec3(h3(cell+1.7),h3(cell+5.3),h3(cell+9.1))*0.6+0.2;",
    "      float dist=length(fract(p)-at);",
    "      float tw=0.65+0.35*sin(6.2831853*floor(1.0+uLoop*(0.2+r*0.4))*uPh+r*80.0);",
    "      col+=vec3(0.85,0.9,1.0)*smoothstep(0.3,0.0,dist)*(0.6+1.2*(r-0.975)/0.025)*tw*uStars*smoothstep(0.0,0.2,y);",
    "    }",
    "  }",
    "  if(uBands>0.01 && y>-0.05){",
    "    vec3 tilt=normalize(vec3(0.35,0.62,-0.7)); float g=dot(d,tilt), b=0.0;",
    "    for(int i=0;i<4;i++){",
    "      float off=-0.16+float(i)*0.055, w=0.01+0.007*float(i-(i/2)*2);",
    "      b+=exp(-pow((g-off)/w,2.0))*(0.55+0.45*n2(vec2(d.x*18.0+float(i)*7.0,0.0)+circ(0.05)));",
    "    }",
    "    col+=mix(vec3(0.85,0.3,1.0),vec3(0.45,0.45,1.0),smoothstep(-0.2,0.0,g))*b*uBands*0.5*smoothstep(-0.05,0.25,y);",
    "  }",
    "  if(uAurora>0.01 && y>0.04){",
    "    float baseY=0.2+0.14*n2(flatD*2.5+circ(0.045));",
    "    float rise=y-baseY;",
    "    float curtain=smoothstep(0.0,0.03,rise)*exp(-max(rise,0.0)*4.5);",
    "    float rays=0.55+0.45*n2(flatD*45.0+circ(0.25));",
    "    float patches=smoothstep(0.25,0.75,n2(flatD*1.6+vec2(0.0,4.2)+circ(0.03)));",
    "    vec3 ac=mix(vec3(0.1,1.0,0.65),vec3(0.5,0.35,1.0),smoothstep(0.0,0.3,rise));",
    "    col+=ac*curtain*rays*patches*uAurora*0.95;",
    "  }",
    "  if(uMoon>0.01){",
    "    float m=dot(d,uMoonDir);",
    "    float disc=smoothstep(0.99955,0.99968,m);",
    "    vec3 side=normalize(cross(uMoonDir,vec3(0.0,1.0,0.0))+1e-5), upOn=cross(side,uMoonDir);",
    "    vec2 onMoon=vec2(dot(d,side),dot(d,upOn))*2200.0;",
    "    vec3 face=vec3(0.86,0.88,0.94)*(0.72+0.28*n2(onMoon*0.08+3.0));",
    "    col=mix(col,face,disc*uMoon);",
    "    col+=vec3(0.45,0.55,0.85)*pow(max(m,0.0),600.0)*0.22*uMoon;",
    "  }",
    // the sun's disc (size adjustable)
    "  float sr=0.00038*uSunSize;",
    "  float disc=smoothstep(1.0-sr,1.0-sr*0.58,toSun);",
    "  col=mix(col,uSun*1.6,disc*smoothstep(-0.03,0.02,uSunDir.y)*(1.0-0.85*uStorm));",
    // clouds: drift, and loop by blending two drifting copies a loop apart (contrast kept even)
    "  if(uCloud>0.01 && y>0.0){",
    "    vec2 uv=d.xz/(y+0.12)*0.9+uSeed*0.01;",
    "    vec2 drift=vec2(0.006,0.002)*uCloudSpeed*uLoop;",
    "    float n1=fbm((uv+drift*uPh)*1.2), n2b=fbm((uv+drift*(uPh-1.0))*1.2);",
    "    float wgt=uPh, n=mix(n1,n2b,wgt);",
    "    n=(n-0.5)/sqrt(wgt*wgt+(1.0-wgt)*(1.0-wgt))*0.78+0.5;",
    "    float edge=mix(0.66,0.18,uCloud);",
    "    float c=smoothstep(edge,edge+0.22,n)*smoothstep(0.0,0.1,y);",
    "    float lit=clamp(0.5+0.5*pow(near,2.0)-(n-edge)*0.9,0.0,1.0);",
    "    col=mix(col,mix(uCloudShade,uCloudLit,lit),c*0.92);",
    "  }",
    "  col+=vec3(0.55,0.6,0.75)*uFlash;",
    "  return col;",
    "}"
  ].join("\n");

  // the uniform values for a moment
  function uniforms(S,E){
    return {uZenith:E.zenith, uHorizon:E.horizon, uGlow:E.glow, uSun:E.sunColour, uSunDir:E.sunDir, uMoonDir:E.moonDir,
      uCloudLit:E.cloudLit, uCloudShade:E.cloudShade, uGlowAmount:E.glowAmount, uStars:E.stars, uMoon:E.moon, uCloud:E.cloudCover,
      uStorm:E.storm, uAurora:E.aurora, uBands:E.bands, uFlash:E.flash, uPh:E.phase, uLoop:E.loop,
      uCloudSpeed:S.cloudSpeed/40, uSunSize:S.sunSize/100, uSeed:S.seed%997};
  }

  /* ---------- a small WebGL sky painter (2D canvases: preview, panorama export, 2D background) ----------
     view: {mode:"look"|"pano", yaw, pitch, fov}  ·  pano can be drawn in horizontal strips (big exports) */
  function makePainter(canvas){
    var gl=canvas.getContext("webgl",{preserveDrawingBuffer:true,alpha:false,antialias:false});
    if(!gl) return null;
    var VS="attribute vec2 p; void main(){ gl_Position=vec4(p,0.0,1.0); }";
    var FS="precision highp float;\n"+GLSL+"\n"+
      "uniform vec2 uRes; uniform float uMode, uYaw, uPitch, uFov; uniform vec4 uStrip;\n"+
      // linear → sRGB (with ACES-like soft shoulder so bright suns don't clip harshly)
      "vec3 toS(vec3 c){ c=c*1.25; c=(c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); return pow(clamp(c,0.0,1.0),vec3(1.0/2.2)); }\n"+
      "void main(){\n"+
      "  vec2 fc=vec2(gl_FragCoord.x, uRes.y-gl_FragCoord.y);\n"+
      "  vec3 d;\n"+
      "  if(uMode>0.5){\n"+                                     // equirectangular panorama
      "    vec2 uv=vec2(fc.x/uStrip.z, (fc.y+uStrip.y)/uStrip.w);\n"+
      "    float lon=(uv.x-0.5)*6.2831853, lat=(0.5-uv.y)*3.1415927;\n"+
      "    d=vec3(cos(lat)*sin(lon), sin(lat), -cos(lat)*cos(lon));\n"+
      "  } else {\n"+                                           // looking out at the horizon
      "    vec2 q=(fc-uRes*0.5)/uRes.y*2.0*tan(uFov*0.5);\n"+
      "    vec3 f=vec3(sin(uYaw)*cos(uPitch), sin(uPitch), -cos(uYaw)*cos(uPitch));\n"+
      "    vec3 r=normalize(cross(f,vec3(0.0,1.0,0.0))), u=cross(r,f);\n"+
      "    d=normalize(f+r*q.x-u*q.y);\n"+
      "  }\n"+
      "  gl_FragColor=vec4(toS(skyColor(d)),1.0);\n"+
      "}";
    var sh=function(t,s){ var o=gl.createShader(t); gl.shaderSource(o,s); gl.compileShader(o); if(!gl.getShaderParameter(o,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    var prog=gl.createProgram(); gl.attachShader(prog,sh(gl.VERTEX_SHADER,VS)); gl.attachShader(prog,sh(gl.FRAGMENT_SHADER,FS)); gl.linkProgram(prog);
    if(!gl.getProgramParameter(prog,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    var b=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,b); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    var loc=gl.getAttribLocation(prog,"p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
    var cache={}, U=function(n){ return n in cache?cache[n]:(cache[n]=gl.getUniformLocation(prog,n)); };
    function draw(S,tSec,w,h,view,strip){
      if(canvas.width!==w||canvas.height!==h){ canvas.width=w; canvas.height=h; }
      gl.viewport(0,0,w,h); gl.useProgram(prog);
      var E=env(S,tSec), u=uniforms(S,E);
      Object.keys(u).forEach(function(k){ var v=u[k], l=U(k); if(!l) return; if(v.length===3) gl.uniform3f(l,v[0],v[1],v[2]); else gl.uniform1f(l,v); });
      gl.uniform2f(U("uRes"),w,h);
      gl.uniform1f(U("uMode"),view.mode==="pano"?1:0);
      gl.uniform1f(U("uYaw"),(view.yaw||0)*Math.PI/180); gl.uniform1f(U("uPitch"),(view.pitch||0)*Math.PI/180); gl.uniform1f(U("uFov"),(view.fov||70)*Math.PI/180);
      var st=strip||[0,0,w,h]; gl.uniform4f(U("uStrip"),st[0],st[1],st[2],st[3]);
      gl.drawArrays(gl.TRIANGLES,0,3);
      return E;
    }
    return {draw:draw, gl:gl, maxSize:gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)};
  }

  return {DEFAULTS:DEFAULTS, RANGES:RANGES, clean:clean, PRESETS:PRESETS, PRESET_LABELS:PRESET_LABELS,
    env:env, uniforms:uniforms, GLSL:GLSL, makePainter:makePainter, hex:hex};
})();

/* ================= 2D: a live sky background =================
   Looks out at the horizon (turn it with "View direction"); draws while Animate (2D) shows, and for exports. */
var RSSkyBG=(function(){
  var cv=null, P=null, on=false, S=null, view={mode:"look",yaw:0,pitch:12,fov:70};
  function init(){
    if(P) return true;
    cv=document.createElement("canvas"); cv.id="skyBg"; cv.style.cssText="position:absolute;inset:0;width:100%;height:100%;display:none;";
    $("bg").appendChild(cv);
    try{ P=RSSky.makePainter(cv); }catch(e){ console.warn("sky background",e); P=null; }
    return !!P;
  }
  var raf=0;
  function loop(now){
    raf=requestAnimationFrame(loop);
    if(!on || window.RS_exporting || window.RS_ws==="tex" || kind!=="2d") return;
    var dpr=Math.min(window.devicePixelRatio||1,2), r=$("bg").getBoundingClientRect(), q=0.5;
    P.draw(S,now/1000,Math.max(2,Math.round(r.width*dpr*q)),Math.max(2,Math.round(r.height*dpr*q)),view);
  }
  function start(sky,v){
    if(!init()) return;
    if(window.RSWaterBG) RSWaterBG.stop();
    S=RSSky.clean(sky); if(v) view=Object.assign(view,v);
    on=true; cv.style.display="block";
    if(!raf) raf=requestAnimationFrame(loop);
    try{ localStorage.setItem("rs_bgsky",JSON.stringify({S:S,view:view})); }catch(e){}
  }
  function stop(){ on=false; if(cv) cv.style.display="none"; try{ localStorage.removeItem("rs_bgsky"); }catch(e){} }
  function renderAt(tSec,cssW,cssH,scale){
    if(!on) return null;
    P.draw(S,tSec,Math.max(2,Math.round(cssW*scale)),Math.max(2,Math.round(cssH*scale)),view);
    return cv;
  }
  try{
    var saved=JSON.parse(localStorage.getItem("rs_bgsky")||"null");
    if(saved) setTimeout(function(){ start(saved.S,saved.view); },0);
  }catch(e){}
  return {start:start, stop:stop, renderAt:renderAt, active:function(){ return on; },
    period:function(){ return on&&S?(S.dayCycle?S.cycleSeconds:S.loopSeconds):0; }};
})();
