/* Living Scene · areas2d.js
   Area shapes for points/anchors: circle, oval, drawn polygon + weight caching.
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

/* ---------- v2.7: area shapes ----------
   circle: soft round falloff, size = rad (fraction of image height)
   oval  : same but squashed (ry = height ratio) and turned (rot°)
   poly  : a drawn shape (pts relative to the point, image px). Full strength inside, soft edge outside.
   Anchors use a flatter falloff so the frozen area holds firmly, then fades. */
function pointInPoly(x,y,P){
  var inside=false;
  for(var i=0,j=P.length-1;i<P.length;j=i++){
    var xi=P[i][0],yi=P[i][1],xj=P[j][0],yj=P[j][1];
    if(((yi>y)!==(yj>y)) && (x<(xj-xi)*(y-yi)/((yj-yi)||1e-9)+xi)) inside=!inside;
  }
  return inside;
}
function distToPoly(x,y,P){
  var best=1e18;
  for(var i=0,j=P.length-1;i<P.length;j=i++){
    var ax=P[j][0],ay=P[j][1],bx=P[i][0],by=P[i][1],vx=bx-ax,vy=by-ay;
    var t=((x-ax)*vx+(y-ay)*vy)/((vx*vx+vy*vy)||1e-9); t=t<0?0:t>1?1:t;
    var ex=ax+vx*t-x, ey=ay+vy*t-y, d=ex*ex+ey*ey; if(d<best) best=d;
  }
  return Math.sqrt(best);
}
/* v2.7.2: by default a point is LOCAL — full strength in the middle, easing to exactly 0
   just past its dashed outline, so the rest of the image stays still.
   "Move whole image" points (h.whole) and anchors keep the wide soft falloff. */
function smooth01(a,b,x){ var t=Math.max(0,Math.min(1,(x-a)/(b-a))); return t*t*(3-2*t); }
function areaWeight(h,ddx,ddy){
  var A=h.area||{shape:"circle"}, anchor=(h.type==="anchor"), sig=Math.max(1,h.rad*imgH), d2;
  var local=(!anchor && !h.whole);
  if(A.shape==="poly" && A.pts && A.pts.length>2){
    if(pointInPoly(ddx,ddy,A.pts)) return 1;
    var d=distToPoly(ddx,ddy,A.pts), f=Math.max(1,(A.feather==null?0.03:A.feather)*imgH);
    if(local) return 1-smooth01(0,f*1.5,d);              // soft edge, then nothing
    return Math.exp(-(d*d)/(f*f));
  }
  if(A.shape==="oval"){
    var r=(A.rot||0)*Math.PI/180, c=Math.cos(r), sn=Math.sin(r);
    var lx=ddx*c+ddy*sn, ly=-ddx*sn+ddy*c, ry=Math.max(1,sig*(A.ry||1));
    d2=lx*lx/(sig*sig)+ly*ly/(ry*ry);
  } else d2=(ddx*ddx+ddy*ddy)/(sig*sig);
  if(local) return 1-smooth01(0.35,1.12,Math.sqrt(d2));   // 1 inside, 0 just past the outline
  return anchor ? Math.exp(-d2*d2) : Math.exp(-d2);
}
function areaKey(h){
  var A=h.area||{}; return (h.type||"")+"|"+(h.whole?"W":"L")+"|"+h.rad+"|"+(A.shape||"c")+"|"+(A.ry||"")+"|"+(A.rot||"")+"|"+(A.feather==null?"":A.feather)+"|"+(A._v||0)+"|"+(A.pts?A.pts.length:0);
}
// weights of one point/anchor for every mesh vertex, recomputed only when something changed
function handleWeights(h){
  var nV=(cols+1)*(rows+1);
  var key=h.x+"|"+h.y+"|"+areaKey(h)+"|"+cols+"|"+rows+"|"+imgW+"|"+imgH;
  if(h._wk===key && h._w && h._w.length===nV) return h._w;
  var W=(h._w&&h._w.length===nV)?h._w:new Float32Array(nV), k=0;
  for(var iy=0;iy<=rows;iy++) for(var ix=0;ix<=cols;ix++){ W[k++]=areaWeight(h,(ix/cols)*imgW-h.x,(iy/rows)*imgH-h.y); }
  h._wk=key; h._w=W; return W;
}
// outline of an area in image space (for the dashed line)
function areaOutline(h){
  var A=h.area||{shape:"circle"}, sig=Math.max(1,h.rad*imgH), out=[];
  if(A.shape==="poly" && A.pts) return A.pts.map(function(p){ return [h.x+p[0],h.y+p[1]]; });
  var ov=(A.shape==="oval"), ry=ov?sig*(A.ry||1):sig, r=ov?(A.rot||0)*Math.PI/180:0, c=Math.cos(r), sn=Math.sin(r);
  for(var i=0;i<56;i++){ var t=i/56*Math.PI*2, lx=Math.cos(t)*sig, ly=Math.sin(t)*ry; out.push([h.x+lx*c-ly*sn, h.y+lx*sn+ly*c]); }
  return out;
}
// keep drawn shapes light: resample to ~1 point per 2.5% of image height, max 48
function simplifyPoly(P){
  if(P.length<4) return P;
  var minD=imgH*0.025, out=[P[0]];
  for(var i=1;i<P.length;i++){ var L=out[out.length-1]; if(Math.hypot(P[i][0]-L[0],P[i][1]-L[1])>=minD) out.push(P[i]); }
  while(out.length>48){ out=out.filter(function(_,i){ return i%2===0; }); }
  return out.length>=3?out:P.slice(0,Math.min(P.length,48));
}

