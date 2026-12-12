/* Living Scene · motion2d.js
   2D point motions (presets, Custom, recorded Path, range channels) and whole-figure Actions.
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

/* ---------- behaviors ---------- */
/* v2: each point now returns a small transform, not just a nudge:
   out = [dx, dy, rotation(rad), scaleX, scaleY]  (dx/dy in image pixels)
   Rotation/scale happen around the point itself, so "Rock" tilts a head, "Pulse" puffs a belly, etc. */
function behavior(h,t,out){
  out[0]=0; out[1]=0; out[2]=0; out[3]=1; out[4]=1;
  if(h.type==="anchor") return out;                         // ⚓ anchors never move
  if(h.motion==="pinned") return addChannels2D(h,t,out);   // Pin = no preset motion, ranges still run
  var A=h.amp*G.intensity, a=A*(imgH*0.028);
  var tt=t*(h.freq||1)+(h.phase||0), s=Math.sin(tt), ph=h.phase||0;
  switch(h.motion){
    case "breathe": out[1]=-Math.max(0,s)*a; break;
    case "bob":     out[1]=s*a; break;
    case "sway":    out[0]=s*a; break;
    case "nod":     out[0]=s*a*0.3; out[1]=Math.abs(s)*a*0.5; break;
    case "turn":    out[0]=s*a; break;
    case "swell":   out[1]=(0.5+0.5*s)*a; break;
    case "wave":    out[0]=s*a; out[1]=-Math.abs(s)*a*0.6; break;
    case "drift":   var f=h.freq||1;
                    out[0]=(Math.sin(t*0.7*f+ph)+Math.sin(t*1.3*f+ph))*a*0.35;
                    out[1]=(Math.sin(t*0.9*f+ph)+Math.sin(t*1.7*f+ph))*a*0.35; break;
    case "rock":    out[2]=s*A*0.21; break;                          // ~12° each way
    case "spin":    out[2]=tt*A*0.8; break;                          // keeps turning (wheels, fans)
    case "pulse":   out[3]=out[4]=1+s*0.07*A; break;
    case "squash":  out[3]=1-s*0.06*A; out[4]=1+s*0.08*A; break;
    case "jump":    out[1]=-Math.abs(s)*a*1.6; break;
    case "shake":   out[0]=(Math.sin(tt*13)+Math.sin(tt*29.7))*a*0.22; out[1]=Math.sin(tt*17.3)*a*0.12; break;
    case "circle":  out[0]=Math.cos(tt)*a; out[1]=s*a; break;
    case "figure8": out[0]=s*a; out[1]=Math.sin(tt*2)*a*0.5; break;
    case "step":    out[0]=Math.cos(tt)*a*0.6; out[1]=-Math.max(0,s)*a; break;  // foot lift, use opposite phase per foot
    case "custom":
      // travel matches the on-stage arrow: back-and-forth ±arrow, or one way (Ramp) from home to the arrow tip
      var v=waveFn(h.wave||"sine",tt), ang=(h.angle==null?-90:h.angle)*Math.PI/180;
      var L=A*imgH*ARROW_K, d=(h.wave==="saw")?(v+1)/2:v;
      out[0]=Math.cos(ang)*d*L; out[1]=Math.sin(ang)*d*L;
      out[2]=v*(h.rotDeg||0)*Math.PI/180*G.intensity;
      out[3]=out[4]=1+v*(h.scl||0)*G.intensity;
      break;
    case "path":
      if(h.path&&h.path.pts&&h.path.pts.length>1){
        var P=h.path.pts, n=P.length;
        var u=(t/1.7)*(h.freq||1)/Math.max(0.2,h.path.dur)+ph/(2*Math.PI);   // t/1.7 ≈ real seconds at 1× speed
        if(h.pathMode==="loop"){ u=((u%1)+1)%1; }
        else { u=((u%2)+2)%2; if(u>1) u=2-u; }                               // ping-pong: no jump at the end
        var fi=u*(n-1), i0=Math.floor(fi), i1=Math.min(n-1,i0+1), fr=fi-i0;
        var k=h.amp*G.intensity;
        out[0]=(P[i0][0]+(P[i1][0]-P[i0][0])*fr)*k;
        out[1]=(P[i0][1]+(P[i1][1]-P[i0][1])*fr)*k;
      }
      break;
  }
  return addChannels2D(h,t,out);
}

/* v2.2: stacked range channels for a 2D point. Each one swings between its min and max
   around the point's home, and they all add together (no limit on how many). */
function addChannels2D(h,t,out){
  var C=h.ch; if(!C||!C.length) return out;
  var I=G.intensity;
  for(var i=0;i<C.length;i++){
    var c=C[i], val=chanValue(c,t)*I;
    if(c.t==="move"){ var ang=(c.ang||0)*Math.PI/180, d=val/100*imgH; out[0]+=Math.cos(ang)*d; out[1]+=Math.sin(ang)*d; }
    else if(c.t==="twist"){ out[2]+=val*Math.PI/180; }
    else if(c.t==="scale"){ out[3]*=1+val/100; out[4]*=1+val/100; }
  }
  return out;
}

/* ---------- v2: whole-figure Actions (shared by 2D and 3D) ---------- */
var ACT_LOOPS=[{v:"none",l:"None"},{v:"float",l:"Float"},{v:"rock",l:"Rock"},{v:"breathe",l:"Breathe"},{v:"bounce",l:"Bounce"},
               {v:"sway",l:"Sway"},{v:"walk",l:"Walk bob"},{v:"turntable",l:"Turntable"}];
var ACT_SHOTS=[{v:"hop",l:"Hop",d:0.6},{v:"bigjump",l:"Big jump",d:1.1},{v:"shake",l:"Shake",d:0.7},{v:"squash",l:"Squash",d:0.5},
               {v:"wobble",l:"Wobble",d:1.2},{v:"spin",l:"Spin 360",d:1.0},{v:"cartwheel",l:"Cartwheel",d:1.1},
               {v:"turnaround",l:"Turn around",d:0.7},{v:"popin",l:"Pop in",d:0.6},{v:"slidein",l:"Slide in",d:0.9}];
var actLoop="none", shot=null, baseYaw=0;
// AX = the current whole-figure transform. x/y are fractions of figure height (y negative = up),
// rot = in-screen roll (rad), sx/sy = squash, yaw = turn around the vertical axis (3D turn, 2D card-flip)
var AX={x:0,y:0,rot:0,sx:1,sy:1,yaw:0};
function easeIO(u){ return u<0.5?2*u*u:1-Math.pow(-2*u+2,2)/2; }
function backOut(u){ var c=1.9; return 1+(c+1)*Math.pow(u-1,3)+c*Math.pow(u-1,2); }
function computeActions(now,t){
  var I=G.intensity, o=AX; o.x=0;o.y=0;o.rot=0;o.sx=1;o.sy=1;o.yaw=baseYaw;
  if(mode==="play"){
    var s;
    switch(actLoop){
      case "float":     o.y=-(0.5+0.5*Math.sin(t*0.6))*0.04*I; break;
      case "rock":      o.rot=Math.sin(t*0.8)*0.08*I; break;
      case "breathe":   s=(0.5+0.5*Math.sin(t*0.7))*0.03*I; o.sy=1+s; o.sx=1-s*0.3; break;
      case "bounce":    s=Math.abs(Math.sin(t*1.2)); o.y=-s*0.08*I; o.sy=1-Math.max(0,0.25-s)*0.25*I; o.sx=2-o.sy; break;
      case "sway":      o.x=Math.sin(t*0.7)*0.04*I; o.rot=Math.sin(t*0.7)*0.03*I; break;
      case "walk":      o.y=-Math.abs(Math.sin(t*1.6))*0.025*I; o.rot=Math.sin(t*1.6)*0.03*I; break;
      case "turntable": o.yaw+=t*0.6; break;
    }
  }
  if(shot){
    var u=(now-shot.start)/(shot.d*1000/Math.max(0.2,G.speed));
    if(u>=1){ if(shot.v==="turnaround") baseYaw+=Math.PI; o.yaw=baseYaw; shot=null; }
    else{
      var p=Math.sin(Math.PI*u);
      switch(shot.v){
        case "hop":        o.y+=-p*0.18*I; o.sy*=1+0.06*p; o.sx*=1-0.04*p; break;
        case "bigjump":    o.y+=-p*0.45*I; o.sy*=1+0.08*p; break;
        case "shake":      o.x+=Math.sin(u*44)*0.03*(1-u)*I; break;
        case "squash":     o.sy*=1-0.25*p*I; o.sx*=1+0.18*p*I; break;
        case "wobble":     o.rot+=Math.sin(u*6*Math.PI)*0.14*(1-u)*I; break;
        case "spin":       o.yaw+=easeIO(u)*Math.PI*2; break;
        case "cartwheel":  o.rot+=easeIO(u)*Math.PI*2; o.y+=-p*0.08; break;
        case "turnaround": o.yaw+=easeIO(u)*Math.PI; break;
        case "popin":      var b=Math.max(0.001,backOut(u)); o.sx*=b; o.sy*=b; break;
        case "slidein":    o.x+=-(1-(1-Math.pow(1-u,3)))*1.6; break;
      }
    }
  }
  return o;
}
function triggerShot(v){
  for(var i=0;i<ACT_SHOTS.length;i++) if(ACT_SHOTS[i].v===v){ shot={v:v,d:ACT_SHOTS[i].d,start:performance.now()}; $("actVal").textContent=ACT_SHOTS[i].l; }
}

