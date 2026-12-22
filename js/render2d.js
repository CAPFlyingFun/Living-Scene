/* Living Scene · render2d.js
   The animation loop: warps the 2D mesh each frame (areas, anchors, actions) and draws it.
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

/* ---------- render loop ---------- */
var tAcc=0, last=0, breeze=0;
function frame(now){
  var dt=Math.min((now-last)/1000,0.05); last=now;
  if(window.RS_exporting || window.RS_ws==="tex"){ requestAnimationFrame(frame); return; }   // exporter draws itself; 🪨 Textures open = pause   // v2.8: the exporter draws frames itself
  var animate=(mode==="play");
  if(animate) tAcc+=dt*G.speed*1.7;
  renderScene(now,dt,tAcc,animate);
  requestAnimationFrame(frame);
}

/* v2.8: draws one moment of the scene. Used by the live loop and by the exporter
   (which steps t forward exactly one frame at a time). */
function renderScene(now,dt,t,animate){
  var realT=now/1000;
  var testT=realT*1.7*G.speed;      // "Test wiggle" runs on real time so it works while paused in Rig mode

  // whole-figure Actions (also read by the 3D module through RSBridge)
  computeActions(now,t);

  if(kind==="2d" && gl && texReady && posArr){
    // per-point transform for this frame: translate + rotate/scale around the point
    var H=handles.length;
    if(!frame._b || frame._b.length<H*6) frame._b=new Float32Array(Math.max(8,H)*6);
    var B=frame._b, tmp=frame._tmp||(frame._tmp=[0,0,0,1,1]);
    var anyRotScale=false;
    for(var h=0;h<H;h++){
      var hh=handles[h], tst=(hh._testUntil && hh._testUntil>now) || (live2d && h===selected);   // Live preview = keep testing
      if(rec && rec.idx===h && rec.cur){ tmp[0]=rec.cur[0];tmp[1]=rec.cur[1];tmp[2]=0;tmp[3]=1;tmp[4]=1; } // live record preview
      else if(animate||tst){ behavior(hh, tst&&!animate?testT:t, tmp); }
      else { tmp[0]=0;tmp[1]=0;tmp[2]=0;tmp[3]=1;tmp[4]=1; }
      B[h*6]=tmp[0]; B[h*6+1]=tmp[1]; B[h*6+2]=Math.cos(tmp[2]); B[h*6+3]=Math.sin(tmp[2]); B[h*6+4]=tmp[3]; B[h*6+5]=tmp[4];
      if(tmp[2]!==0||tmp[3]!==1||tmp[4]!==1) anyRotScale=true;
    }
    // whole-figure action: scale about the feet, roll about the middle, yaw shows as a card-flip in 2D
    var acy=Math.cos(AX.yaw), aSX=AX.sx*(Math.abs(acy)<0.02?(acy<0?-0.02:0.02):acy), aSY=AX.sy;
    var aC=Math.cos(AX.rot), aS=Math.sin(AX.rot), aTX=AX.x*imgH, aTY=AX.y*imgH;
    var hasAct=(AX.x||AX.y||AX.rot||aSX!==1||aSY!==1);
    // v2.7: each point's area weights (circle / oval / drawn shape) are cached per vertex,
    // and ⚓ anchors build a "freeze" mask that holds their part of the image still
    // v2.7.2: LOCAL points (default) only move inside their own area; "Move whole image" points
    // blend across the whole picture like before. Everything else stays still.
    var WL=[], MOV=[], ANC=[];
    for(var q=0;q<H;q++){ WL[q]=handleWeights(handles[q]); if(handles[q].type==="anchor") ANC.push(WL[q]); else MOV.push(q); }
    var vx=cols+1, vy=rows+1, k=0;
    for(var iy=0;iy<vy;iy++){
      for(var ix=0;ix<vx;ix++){
        var px=(ix/cols)*imgW, py=(iy/rows)*imgH;
        var gdx=0, gdy=0, gsw=0, grx=0, gry=0;   // whole-image points
        var ldx=0, ldy=0, lsw=0, lrx=0, lry=0;   // local points
        for(var mj=0;mj<MOV.length;mj++){
          var j=MOV[mj], hj=handles[j];
          var w=WL[j][k];
          if(hj.whole) w=Math.max(w,1e-9);         // whole-image points reach every corner
          else if(w<=0) continue;
          var ddx=px-hj.x, ddy=py-hj.y, rx=0, ry=0;
          if(anyRotScale && w>0.002){
            // rotation/scale around the point; weighted by falloff so it fades out smoothly
            var lx=ddx*B[j*6+4], ly=ddy*B[j*6+5];
            rx=w*((lx*B[j*6+2]-ly*B[j*6+3])-ddx);
            ry=w*((lx*B[j*6+3]+ly*B[j*6+2])-ddy);
          }
          if(hj.whole){ gdx+=w*B[j*6]; gdy+=w*B[j*6+1]; gsw+=w; grx+=rx; gry+=ry; }
          else        { ldx+=w*B[j*6]; ldy+=w*B[j*6+1]; lsw+=w; lrx+=rx; lry+=ry; }
        }
        var ginv=gsw>0?1/gsw:0;                    // whole-image: normalised blend, so one point moves it all
        var lnorm=1/Math.max(1,lsw);              // local: overlapping areas share, never over-stretch
        var mdx=gdx*ginv+grx+(ldx+lrx)*lnorm, mdy=gdy*ginv+gry+(ldy+lry)*lnorm;
        var fz=0; for(var a=0;a<ANC.length;a++){ if(ANC[a][k]>fz) fz=ANC[a][k]; }   // strongest anchor wins
        var keep=1-fz;
        var fx=px+mdx*keep, fy=py+mdy*keep;
        if(hasAct){
          var qx=(fx-imgW/2)*aSX, qy=(fy-imgH)*aSY+imgH/2;   // scale about bottom-centre, then centre for roll
          fx=imgW/2+(qx*aC-qy*aS)+aTX; fy=imgH/2+(qx*aS+qy*aC)+aTY;
        }
        var sc=toScreen(fx,fy);
        posArr[k*2]  = sc[0]/stageW*2-1;
        posArr[k*2+1]= 1-sc[1]/stageH*2;
        k++;
      }
    }
    drawGL();
  }

  // atmosphere
  breeze=(hasWind()?0.5:0.12)*Math.sin(realT*0.4+0.5);
  if(curTint && curTint.flicker){
    var f=0.72+0.14*Math.sin(realT*11)+0.1*Math.sin(realT*23.3)+(Math.random()-0.5)*0.06;
    $("tintGlow").style.opacity=Math.max(0.3,Math.min(1,f)).toFixed(3);
  }
  drawParticles(dt,realT);
}
function hasWind(){ for(var i=0;i<handles.length;i++){ if(handles[i].motion==="wave"||handles[i].motion==="drift") return true; } return false; }

function drawGL(){
  gl.viewport(0,0,canvas.width,canvas.height);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER,posBuf); gl.bufferData(gl.ARRAY_BUFFER,posArr,gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos,2,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ARRAY_BUFFER,uvBuf); gl.enableVertexAttribArray(aUV); gl.vertexAttribPointer(aUV,2,gl.FLOAT,false,0,0);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,tex); gl.uniform1i(uTex,0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,idxBuf);
  gl.drawElements(gl.TRIANGLES,idxCount,gl.UNSIGNED_SHORT,0);
}

function resizeGL(){
  var r=$("stage").getBoundingClientRect();
  var dpr=Math.min(window.devicePixelRatio||1,2);
  canvas.width=Math.floor(r.width*dpr); canvas.height=Math.floor(r.height*dpr);
  canvas.style.width=r.width+"px"; canvas.style.height=r.height+"px";
  sizeFX();
  recomputeFit();
  positionHandles();
}

