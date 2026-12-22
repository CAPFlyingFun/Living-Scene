/* Living Scene · texture/tex-engine.js
   The material math from Local Texture Lab v0.4, unchanged in behaviour.
   Every function takes a plain settings object S (keys = the Lab's control ids)
   instead of reading the page, so it runs the same in the page and in a background
   worker (tex-worker.js). No DOM, no canvas: inputs/outputs are typed arrays.

   Same seed + same settings = the same pixels as Texture Lab v0.4 (checked by test).
   Works as a plain script in both places: it defines self.TexEngine. */
"use strict";
(function(root){

var clamp=function(v,a,b){ if(a===undefined)a=0; if(b===undefined)b=1; return Math.max(a,Math.min(b,v)); };
var lerp=function(a,b,t){ return a+(b-a)*t; };
var smooth=function(t){ return t*t*(3-2*t); };
function num(S,k){ return Number(S[k]); }

/* ---------- classic v0.3 noise (periodic, so it tiles) ---------- */
function hash2(x,y,seed){
  var n=(x*374761393 + y*668265263 + seed*69069)>>>0;
  n=(n^(n>>13))*1274126177>>>0;
  return ((n^(n>>16))>>>0)/4294967295;
}
function periodicValueNoise(x,y,period,seed){
  var p=Math.max(2,Math.floor(period));
  var x0=Math.floor(x), y0=Math.floor(y);
  var fx=x-x0, fy=y-y0, sx=smooth(fx), sy=smooth(fy);
  var wrap=function(v){ return ((v%p)+p)%p; };
  var a=hash2(wrap(x0),wrap(y0),seed);
  var b=hash2(wrap(x0+1),wrap(y0),seed);
  var c=hash2(wrap(x0),wrap(y0+1),seed);
  var d=hash2(wrap(x0+1),wrap(y0+1),seed);
  return lerp(lerp(a,b,sx),lerp(c,d,sx),sy);
}
function fbm(u,v,scale,seed,octaves){
  if(octaves===undefined) octaves=5;
  var value=0, amp=.55, sum=0;
  for(var o=0;o<octaves;o++){
    var period=Math.max(2,Math.round(scale*Math.pow(2,o)));
    value += periodicValueNoise(u*period,v*period,period,seed+o*131)*amp;
    sum+=amp; amp*=.5;
  }
  return value/sum;
}
function ridged(u,v,scale,seed){ var n=fbm(u,v,scale,seed,4); return 1-Math.abs(n*2-1); }
function hexToRgb(hex){ var n=parseInt(String(hex).slice(1),16); return [(n>>16)&255,(n>>8)&255,n&255]; }
function mixColor(a,b,t){ return [lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)]; }

/* ---------- helpers on grey arrays ---------- */
function boxBlurGray(gray,w,h,radius){
  if(radius<=0) return new Float32Array(gray);
  var tmp=new Float32Array(w*h), out=new Float32Array(w*h), r=Math.max(1,Math.floor(radius)), x, y, k, sum;
  for(y=0;y<h;y++){
    sum=0;
    for(k=-r;k<=r;k++) sum+=gray[y*w+((k+w)%w)];
    for(x=0;x<w;x++){
      tmp[y*w+x]=sum/(r*2+1);
      sum-=gray[y*w+((x-r+w)%w)];
      sum+=gray[y*w+((x+r+1)%w)];
    }
  }
  for(x=0;x<w;x++){
    sum=0;
    for(k=-r;k<=r;k++) sum+=tmp[((k+h)%h)*w+x];
    for(y=0;y<h;y++){
      out[y*w+x]=sum/(r*2+1);
      sum-=tmp[((y-r+h)%h)*w+x];
      sum+=tmp[((y+r+1)%h)*w+x];
    }
  }
  return out;
}
function normalizeLevels(arr,lowPct,highPct){
  var low=lowPct/100, high=Math.max(low+.001,highPct/100);
  var out=new Float32Array(arr.length);
  for(var i=0;i<arr.length;i++) out[i]=clamp((arr[i]-low)/(high-low));
  return out;
}

/* ---------- Convert / Edit: height from a photo's pixels ---------- */
function heightFromImage(rgba,w,h,S){
  var d=rgba, lum=new Float32Array(w*h), i, j;
  for(i=0,j=0;i<d.length;i+=4,j++) lum[j]=(d[i]*.2126+d[i+1]*.7152+d[i+2]*.0722)/255;
  var blurRadius=Math.max(2,Math.round(w/128));
  var broad=boxBlurGray(lum,w,h,blurRadius);
  var lf=num(S,"largeForm")/100, det=num(S,"imageDetail")/100;
  var contrast=num(S,"heightContrast")/100, inv=!!S.invertHeight;
  var out=new Float32Array(w*h);
  for(i=0;i<out.length;i++){
    var high=lum[i]-broad[i];
    var v=lerp(lum[i],broad[i],lf*.72)+high*det*1.3;
    v=(v-.5)*contrast+.5;
    if(inv) v=1-v;
    out[i]=clamp(v);
  }
  return normalizeLevels(out,num(S,"heightLow"),num(S,"heightHigh"));
}

/* ---------- Create: classic v0.3 procedural ---------- */
function generateClassicProcedural(size,S){
  var seed=num(S,"seed"), bs=num(S,"baseScale"), bstr=num(S,"baseStrength")/100;
  var rs=num(S,"rockScale"), rstr=num(S,"rockStrength")/100;
  var ds=num(S,"detailScale"), dstr=num(S,"detailStrength")/100;
  var height=new Float32Array(size*size), x, y;
  for(y=0;y<size;y++){
    var v=y/size;
    for(x=0;x<size;x++){
      var u=x/size;
      var base=fbm(u,v,bs,seed,5);
      var rock=Math.pow(ridged(u,v,rs,seed+500),2.15);
      var detail=fbm(u,v,ds,seed+1200,3);
      var h=.5 + (base-.5)*bstr*.95 + (rock-.5)*rstr*.55 + (detail-.5)*dstr*.28;
      height[y*size+x]=clamp(h);
    }
  }
  var leveled=normalizeLevels(height,num(S,"heightLow"),num(S,"heightHigh"));
  var low=hexToRgb(S.lowColor),mid=hexToRgb(S.midColor),high=hexToRgb(S.highColor);
  var rgba=new Uint8ClampedArray(size*size*4);
  for(var i=0;i<leveled.length;i++){
    var hh=leveled[i], c;
    if(hh<.55) c=mixColor(low,mid,hh/.55); else c=mixColor(mid,high,(hh-.55)/.45);
    var micro=(height[i]-.5)*18;
    var j=i*4; rgba[j]=clamp(c[0]+micro,0,255); rgba[j+1]=clamp(c[1]+micro,0,255); rgba[j+2]=clamp(c[2]+micro,0,255); rgba[j+3]=255;
  }
  return {height:leveled, rgba:rgba};
}

/* ---------- Create: material patterns (periodic, deterministic) ---------- */
function detailHash(x,y,seed){
  var h=(Math.imul(x+17,0x27d4eb2d)^Math.imul(y+29,0x165667b1)^Math.imul(seed+101,0x85ebca6b))>>>0;
  h=Math.imul(h^(h>>>15),0x2c1b3c6d); h=Math.imul(h^(h>>>12),0x297a2d39);
  return ((h^(h>>>15))>>>0)/4294967295;
}
function latticeSampler(px,py,seed,crisp){
  if(crisp===undefined) crisp=0;
  px=Math.max(2,Math.round(px)); py=Math.max(2,Math.round(py));
  var grid=new Float32Array(px*py);
  for(var y=0;y<py;y++) for(var x=0;x<px;x++) grid[y*px+x]=detailHash(x,y,seed);
  return function(u,v){
    var x=u*px, y=v*py, i=Math.floor(x), j=Math.floor(y);
    var fx=x-i, fy=y-j, tx=lerp(smooth(fx),fx,crisp), ty=lerp(smooth(fy),fy,crisp);
    var x0=((i%px)+px)%px, y0=((j%py)+py)%py, x1=(x0+1)%px, y1=(y0+1)%py;
    return lerp(lerp(grid[y0*px+x0],grid[y0*px+x1],tx),lerp(grid[y1*px+x0],grid[y1*px+x1],tx),ty);
  };
}
function fractalSampler(px,py,seed,octaves,limit,crisp){
  if(crisp===undefined) crisp=0;
  var samplers=[], weights=[], total=0, amp=1;
  for(var i=0;i<octaves;i++){
    var x=Math.max(2,Math.min(limit,Math.round(px*Math.pow(2,i)))), y=Math.max(2,Math.min(limit,Math.round(py*Math.pow(2,i))));
    samplers.push(latticeSampler(x,y,seed+i*131,crisp)); weights.push(amp); total+=amp; amp*=.48;
    if(x===limit||y===limit) break;
  }
  return function(u,v){ var n=0; for(var i=0;i<samplers.length;i++) n+=samplers[i](u,v)*weights[i]; return n/total; };
}
function cellularSampler(px,py,seed){
  px=Math.max(2,Math.round(px)); py=Math.max(2,Math.round(py));
  var cx=new Float32Array(px*py), cy=new Float32Array(px*py), variation=new Float32Array(px*py);
  for(var y=0;y<py;y++) for(var x=0;x<px;x++){
    var i=y*px+x; cx[i]=.13+.74*detailHash(x,y,seed); cy[i]=.13+.74*detailHash(x,y,seed+47);
    variation[i]=detailHash(x,y,seed+113);
  }
  var result={f1:0,f2:0,tone:0};
  return function(u,v){
    var x=u*px, y=v*py, ix=Math.floor(x), iy=Math.floor(y);
    var f=Infinity, g=Infinity, tone=0;
    for(var oy=-1;oy<=1;oy++) for(var ox=-1;ox<=1;ox++){
      var xx=ix+ox, yy=iy+oy, i=((yy%py+py)%py)*px+((xx%px+px)%px);
      var dx=xx+cx[i]-x, dy=yy+cy[i]-y, d=dx*dx+dy*dy;
      if(d<f){ g=f; f=d; tone=variation[i]; } else if(d<g) g=d;
    }
    result.f1=Math.sqrt(f); result.f2=Math.sqrt(g); result.tone=tone; return result;
  };
}
function smoothstep(lo,hi,x){ return smooth(clamp((x-lo)/Math.max(.00001,hi-lo))); }

/* ---------- v2.9.1 · 🌊 water (Living Scene addition, not in the Lab) ----------
   One description of the water (waterSpec) is used by BOTH the still maps here and the moving
   water in Animate (stage3d.js / water2d.js), so they always match.
   Seamless: every wave layer has a whole number of crests across the tile in x and y
   (its direction snaps to the nearest angle that allows that), and the ripples are periodic noise.
   Looping: each layer moves a whole number of wavelengths per loop, and the ripple layers scroll
   a whole number of tiles per loop, so the end of the loop is exactly the start. */
var WATER_RATIO=[1,1.618,2.414,3.732], WATER_AMP=[1,.56,.34,.21], WATER_OFF=[0,.62,-.47,1];
function waterSpec(S){
  var n=function(k){ return num(S,k); };
  var count=Math.max(1,Math.min(4,Math.round(n("waterLayers")))), dir=n("waveDirection"), spread=n("waveSpread");
  var base=Math.max(1,Math.round(100/Math.max(1,n("waveLength")))), flow=n("flowSpeed")/100, seed=n("seed");
  var layers=[], ampSum=0;
  for(var i=0;i<count;i++){
    var a=(dir+spread*WATER_OFF[i])*Math.PI/180, c=base*WATER_RATIO[i];
    var kx=Math.round(c*Math.cos(a)), ky=Math.round(c*Math.sin(a));
    if(!kx && !ky) kx=1;
    var k=Math.hypot(kx,ky);
    // speed: whole wavelengths per loop; longer waves travel slower, like real deep water (speed ~ sqrt k)
    var m=flow>0?Math.max(1,Math.round(flow*2.2*Math.sqrt(k))):0;
    layers.push({kx:kx,ky:ky,amp:WATER_AMP[i],phase:hash2(i+3,17,seed)*Math.PI*2,m:m,angle:Math.round(Math.atan2(ky,kx)*180/Math.PI)});
    ampSum+=WATER_AMP[i];
  }
  var d=dir*Math.PI/180, d2=(dir+55)*Math.PI/180, R=flow*3;
  var sc=function(ang,r){ var x=Math.round(Math.cos(ang)*r), y=Math.round(Math.sin(ang)*r); return [x,y]; };
  var s1=sc(d,R), s2=sc(d2,-R*1.5);
  if(flow>0 && !s1[0] && !s1[1]) s1=[1,0];
  return {
    layers:layers, ampSum:ampSum,
    height:n("waveHeight")/100, crest:n("waveCrest")/100, warp:n("waveWarp")/100,
    rippleFreq:Math.max(2,Math.round(n("rippleDensity"))), ripple:n("rippleStrength")/100,
    scroll1:s1, scroll2:s2, loop:Math.max(1,n("loopSeconds")), moving:flow>0,
    clear:n("waterClear")/100, foam:n("foamAmount")/100,
    deep:S.waterDeep, shallow:S.waterShallow, foamColor:S.waterFoam,
    reflect:!!S.waterReflect, refract:!!S.waterRefract, caustics:!!S.waterCaustics
  };
}
// one layer's shape: a sine with sharper crests as "crest" rises (0..1 out)
function waterShape(x,crest){ var s=.5+.5*Math.sin(x); return Math.pow(s,1+crest*2.2); }
// natural variation: two slow, periodic noise fields that bend each wave's crest line
// (still tiles, still loops: it only shifts where along the wave you are, and never moves)
function waterWarpField(S,size){
  var seed=num(S,"seed"), a=fractalSampler(3,3,seed+71,3,64,0), b=fractalSampler(4,4,seed+97,3,64,0);
  var out=new Float32Array(size*size*2);
  for(var y=0;y<size;y++) for(var x=0;x<size;x++){ var u=(x+.5)/size, v=(y+.5)/size, i=(y*size+x)*2; out[i]=a(u,v)-.5; out[i+1]=b(u,v)-.5; }
  return out;
}
// the waves alone at (u,v) and time t seconds; wa/wb = the warp fields there (-.5..+.5)
function waterWaves(W,u,v,t,wa,wb){
  var h=0, tau=Math.PI*2, bend=W.warp*16;
  for(var i=0;i<W.layers.length;i++){
    var L=W.layers[i];
    h+=L.amp*waterShape(tau*(L.kx*u+L.ky*v)+L.phase-tau*L.m*t/W.loop+bend*((i&1)?wb:wa),W.crest);
  }
  return h/W.ampSum;
}
// part: "all" (default) or "ripple" (ripples only: the moving water adds its own live waves on top)
function generateWater(size,S,part){
  var W=waterSpec(S), seed=num(S,"seed"), limit=Math.max(2,Math.floor(size/2));
  var rip=fractalSampler(W.rippleFreq,W.rippleFreq,seed+331,4,limit,.18);
  var rip2=latticeSampler(Math.min(limit,W.rippleFreq*3),Math.min(limit,W.rippleFreq*3),seed+557,.1);
  var wa=fractalSampler(3,3,seed+71,3,64,0), wb=fractalSampler(4,4,seed+97,3,64,0);
  var deep=hexToRgb(W.deep), shallow=hexToRgb(W.shallow), foamC=hexToRgb(W.foamColor);
  var height=new Float32Array(size*size), rgba=new Uint8ClampedArray(size*size*4);
  var onlyRipple=(part==="ripple");
  for(var y=0;y<size;y++) for(var x=0;x<size;x++){
    var u=(x+.5)/size, v=(y+.5)/size, i=y*size+x, j=i*4;
    var w=onlyRipple?.5:waterWaves(W,u,v,0,wa(u,v)-.5,wb(u,v)-.5);
    var r=rip(u,v)*.75+rip2(u,v)*.25;
    var h=clamp(.5+(w-.5)*(onlyRipple?0:W.height)*1.6+(r-.5)*W.ripple*.9);
    height[i]=h;
    var c=mixColor(deep,shallow,smoothstep(.2,.9,h));
    // foam: on the highest crests, broken up by the ripples so it streaks instead of making dots
    var crestF=onlyRipple?0:smoothstep(.86-W.foam*.42,1.0-W.foam*.12,w+(r-.5)*.25);
    var foam=W.foam>0?clamp(crestF*(.45+.55*smoothstep(.3,.62,r))*Math.min(1,W.foam*2.2)):0;
    c=mixColor(c,foamC,foam);
    rgba[j]=c[0]; rgba[j+1]=c[1]; rgba[j+2]=c[2]; rgba[j+3]=255;
  }
  return {height:height, rgba:rgba};
}

function generateProcedural(size,S){
  var pattern=S.materialPattern;
  if(pattern==="classic") return generateClassicProcedural(size,S);
  if(pattern==="water") return generateWater(size,S,S._part);
  var n=function(k){ return num(S,k); };
  var seed=n("seed"), sharp=n("shapeSharpness")/100, ms=n("microSharpness")/100,
    bs=n("baseStrength")/100, rs=n("rockStrength")/100, ds=n("detailStrength")/100, gs=n("grainAmount")/100,
    depth=n("reliefDepth")/100, contrast=n("colorContrast")/100, variation=n("colorVariation")/100, cd=n("colorDetail")/100,
    limit=Math.max(2,Math.floor(size/2)), stretch=n("patternStretch");
  var dirs=S.patternDirection==="horizontal", axis=function(x,y){ return dirs?[y,x]:[x,y]; };
  var shapeFreq=Math.min(limit,n("rockScale")), fineFreq=Math.min(limit,n("detailScale")), grainFreq=Math.min(limit,n("grainDensity"));
  var base=fractalSampler(n("baseScale"),n("baseScale"),seed,4,limit,.12);
  var fine=fractalSampler(fineFreq,fineFreq,seed+127,2,limit,.25+ms*.65);
  var micro=latticeSampler(grainFreq,grainFreq,seed+311,.2+ms*.8);
  var cellArgs=pattern==="veins"?axis(shapeFreq,Math.max(2,shapeFreq/stretch)):[shapeFreq,shapeFreq];
  var mainCells=["granular","pebbles","cracked","stone","veins"].indexOf(pattern)>=0?cellularSampler(cellArgs[0],cellArgs[1],seed+713):null;
  var granular=["pebbles","granular"].indexOf(pattern)>=0?cellularSampler(grainFreq,grainFreq,seed+1187):null;
  var anis=axis(Math.min(limit,Math.max(2,shapeFreq*stretch)),Math.min(limit,Math.max(2,shapeFreq/stretch)));
  var ridges=fractalSampler(anis[0],anis[1],seed+509,3,limit,.12+sharp*.72);
  var warp=latticeSampler(Math.min(limit,Math.max(2,n("baseScale")*2)),Math.min(limit,Math.max(2,n("baseScale")*2)),seed+883,.1);
  var distortion=mainCells?latticeSampler(Math.min(limit,shapeFreq*2),Math.min(limit,shapeFreq*2),seed+941,.1):null;
  var low=hexToRgb(S.lowColor), mid=hexToRgb(S.midColor), high=hexToRgb(S.highColor);
  var height=new Float32Array(size*size), rgba=new Uint8ClampedArray(size*size*4);
  var levelLow=n("heightLow")/100, levelHigh=Math.max(levelLow+.001,n("heightHigh")/100);
  for(var y=0;y<size;y++) for(var x=0;x<size;x++){
    var u=(x+.5)/size, v=(y+.5)/size, i=y*size+x, j=i*4;
    var broad=base(u,v), detail=fine(u,v), grain=micro(u,v);
    var p=.5, tone=detail, edge=0, g=grain, c, gap;
    if(granular){
      c=granular(u,v);
      var ball=1-smoothstep(lerp(.15,.37,ms),lerp(.82,.61,ms),c.f1);
      g=lerp(grain,ball,.60); tone=lerp(grain,c.tone,ball*.7);
    }
    var sx=mainCells?u+(distortion(u,v)-.5)*.6/shapeFreq:u;
    var sy=mainCells?v+(distortion(v,u)-.5)*.6/shapeFreq:v;
    if(pattern==="granular"){
      c=mainCells(sx,sy);
      var clod=1-smoothstep(.18,lerp(.75,.54,sharp),c.f1);
      p=lerp(detail,clod*(.6+.4*c.tone),.52); tone=lerp(detail,tone,.48);
    }else if(pattern==="pebbles"){
      c=mainCells(sx,sy); gap=c.f2-c.f1;
      var radius=.36+.36*c.tone;
      var form=1-smoothstep(radius*lerp(.22,.70,sharp),radius,c.f1);
      var separation=smoothstep(0,.03,gap);
      var core=form*separation;
      p=core*(.48+.52*c.tone); tone=lerp(detail,c.tone,core*.75); edge=1-core;
    }else if(pattern==="cracked"||pattern==="stone"){
      c=mainCells(sx,sy); gap=c.f2-c.f1;
      var width=pattern==="cracked"?.12:.20;
      var plate=smoothstep(width*.16,width*lerp(1.9,.65,sharp),gap);
      edge=1-plate; p=pattern==="cracked"?plate*(.63+.29*c.tone):plate*(.36+.30*c.tone+.34*(1-clamp(c.f1)));
      tone=c.tone;
    }else if(pattern==="bark"||pattern==="wood"){
      var w=(warp(u,v)-.5)*.032;
      var q=dirs?ridges(u,v+w):ridges(u+w,v);
      var rib=1-Math.abs(q*2-1);
      p=Math.pow(clamp(rib),lerp(.8,3.6,sharp));
      if(pattern==="wood"){
        var axisCoord=dirs?v:u;
        var freq=Math.max(2,Math.round(shapeFreq));
        var rings=.5+.5*Math.sin(2*Math.PI*(axisCoord*freq+(broad-.5)*2.8));
        p=lerp(p,Math.pow(rings,lerp(.9,3.0,sharp)),.66);
      }
      edge=1-p; tone=q;
    }else if(pattern==="veins"){
      c=mainCells(sx,sy); gap=c.f2-c.f1;
      var vein=1-smoothstep(.012,lerp(.14,.05,sharp),gap);
      var axisCoord2=dirs?v:u;
      var secondary=.5+.5*Math.sin(2*Math.PI*(axisCoord2*3+(broad-.5)*.6));
      p=clamp(.35+vein*.58+secondary*.10);
      tone=lerp(detail,c.tone,.5); edge=vein;
    }
    var structure=(broad-.5)*bs*.62+(p-.5)*rs*.86+(detail-.5)*ds*.44+(g-.5)*gs*.40;
    // relief and colour are independent, so colour sharpness doesn't fake bump strength
    height[i]=clamp((clamp(.5+structure*depth)-levelLow)/(levelHigh-levelLow));
    var microColor=(g-.5)*gs*cd*.75;
    var colorWeight=clamp(.5+(structure+microColor+(tone-.5)*variation*.38)*contrast);
    var rgb=colorWeight<.5?mixColor(low,mid,colorWeight*2):mixColor(mid,high,(colorWeight-.5)*2);
    var subtle=(tone-.5)*variation*23;
    rgba[j]=clamp(rgb[0]+subtle,0,255); rgba[j+1]=clamp(rgb[1]+subtle*.92,0,255); rgba[j+2]=clamp(rgb[2]+subtle*.86,0,255); rgba[j+3]=255;
  }
  return {height:height, rgba:rgba};
}

/* ---------- the PBR maps (all RGBA byte arrays, same size as height) ---------- */
function grayData(arr,size){
  var out=new Uint8ClampedArray(size*size*4);
  for(var i=0;i<arr.length;i++){ var v=Math.round(clamp(arr[i])*255), j=i*4; out[j]=out[j+1]=out[j+2]=v; out[j+3]=255; }
  return out;
}
// mode: "create" or "convert" (create scales bump strength with resolution, like the Lab)
function normalData(height,size,S,mode){
  var out=new Uint8ClampedArray(size*size*4);
  var strength=num(S,"normalStrength")/100*(mode==="create"&&S.materialPattern!=="classic"?size/512:1);
  var openGL=!!S.normalY;
  var at=function(x,y){ return height[((y+size)%size)*size+((x+size)%size)]; };
  for(var y=0;y<size;y++) for(var x=0;x<size;x++){
    var dx=(at(x+1,y)-at(x-1,y))*strength*2.2;
    var dy=(at(x,y+1)-at(x,y-1))*strength*2.2;
    var nx=-dx, ny=openGL?-dy:dy, nz=1;
    var len=Math.hypot(nx,ny,nz)||1; nx/=len; ny/=len; nz/=len;
    var j=(y*size+x)*4;
    out[j]=(nx*.5+.5)*255; out[j+1]=(ny*.5+.5)*255; out[j+2]=(nz*.5+.5)*255; out[j+3]=255;
  }
  return out;
}
function roughData(height,size,S){
  var avg=num(S,"roughness")/100, variation=num(S,"roughVariation")/100;
  var out=new Uint8ClampedArray(size*size*4);
  for(var i=0;i<height.length;i++){
    var v=clamp(avg+(height[i]-.5)*variation*.55);
    var b=Math.round(v*255), j=i*4; out[j]=out[j+1]=out[j+2]=b; out[j+3]=255;
  }
  return out;
}
function aoData(height,size,S){
  var radius=num(S,"aoRadius"), strength=num(S,"aoStrength")/100;
  var blur=boxBlurGray(height,size,size,radius);
  var out=new Uint8ClampedArray(size*size*4);
  for(var i=0;i<height.length;i++){
    var cavity=Math.max(0,blur[i]-height[i]);
    var ao=clamp(1-cavity*strength*5.5);
    var b=Math.round(ao*255), j=i*4; out[j]=out[j+1]=out[j+2]=b; out[j+3]=255;
  }
  return out;
}
// a quick lit look at the surface (preview only)
function reliefData(baseRGBA,height,size){
  var out=new Uint8ClampedArray(size*size*4), bd=baseRGBA;
  var at=function(x,y){ return height[((y+size)%size)*size+((x+size)%size)]; };
  var lx=-.45, ly=-.55, lz=.7;
  for(var y=0;y<size;y++) for(var x=0;x<size;x++){
    var dx=(at(x+1,y)-at(x-1,y))*3, dy=(at(x,y+1)-at(x,y-1))*3;
    var nx=-dx, ny=-dy, nz=1, l=Math.hypot(nx,ny,nz); nx/=l; ny/=l; nz/=l;
    var light=clamp((nx*lx+ny*ly+nz*lz)*.72+.42,.18,1.2);
    var j=(y*size+x)*4;
    out[j]=clamp(bd[j]*light,0,255); out[j+1]=clamp(bd[j+1]*light,0,255); out[j+2]=clamp(bd[j+2]*light,0,255); out[j+3]=255;
  }
  return out;
}

/* ---------- one call that makes everything a job asks for ----------
   job: {mode:"create"|"convert", size, S, rgba? (convert: the prepared base), maps:[...]} */
function build(job){
  var size=job.size, S=job.S, out={size:size}, height, rgba;
  if(job.mode==="convert"){ rgba=job.rgba; height=heightFromImage(rgba,size,size,S); }
  else { var g=generateProcedural(size,S); rgba=g.rgba; height=g.height; out.base=rgba; }
  var want=job.maps||["height","normal","rough","ao","relief"];
  if(want.indexOf("heightArray")>=0) out.heightArray=height;
  if(want.indexOf("height")>=0) out.height=grayData(height,size);
  if(want.indexOf("normal")>=0) out.normal=normalData(height,size,S,job.mode);
  if(want.indexOf("rough")>=0) out.rough=roughData(height,size,S);
  if(want.indexOf("ao")>=0) out.ao=aoData(height,size,S);
  if(want.indexOf("relief")>=0) out.relief=reliefData(rgba,height,size);
  return out;
}

/* ---------- exports: keep one full-size "master" and make one map at a time ----------
   (like the Lab: big sizes never hold all five maps in memory at once)
   job.kind: "master" → calculate + keep height (and base); "map" → one map from the kept master; "free" → drop it */
function handle(job,store){
  if(job.kind==="master"){
    var size=job.size, S=job.S, h, rgba, base=null;
    if(job.mode==="convert"){ rgba=job.rgba; h=heightFromImage(rgba,size,size,S); }
    else { var g=generateProcedural(size,S); rgba=g.rgba; h=g.height; base=rgba.slice(); }
    store.keep={h:h, size:size, S:S, mode:job.mode};
    return {size:size, base:base};
  }
  if(job.kind==="map"){
    var k=store.keep; if(!k) throw new Error("No calculated texture to export from.");
    var m=job.map, data=null;
    if(m==="height") data=grayData(k.h,k.size);
    else if(m==="normal") data=normalData(k.h,k.size,k.S,k.mode);
    else if(m==="rough") data=roughData(k.h,k.size,k.S);
    else if(m==="ao") data=aoData(k.h,k.size,k.S);
    else throw new Error("Unknown map "+m);
    return {data:data, size:k.size};
  }
  if(job.kind==="free"){ store.keep=null; return {}; }
  return build(job);
}

root.TexEngine={
  build:build, handle:handle, generateProcedural:generateProcedural, heightFromImage:heightFromImage,
  grayData:grayData, normalData:normalData, roughData:roughData, aoData:aoData, reliefData:reliefData,
  hexToRgb:hexToRgb, waterSpec:waterSpec, waterWaves:waterWaves, waterWarpField:waterWarpField
};
})(typeof self!=="undefined"?self:this);
