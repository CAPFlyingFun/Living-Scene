/* Living Scene · texture/tex-worker.js
   Background worker: runs the heavy texture math (tex-engine.js) off the main thread,
   so the app stays smooth while a material is calculated. Results come back as
   transferable typed arrays (no copying). For exports it keeps one full-size master
   between calls so each map can be made one at a time. */
"use strict";
importScripts("tex-engine.js");
var store={};
self.onmessage=function(e){
  var job=e.data, id=job.id;
  // (v2.9.4: big exports answer asynchronously: their PNGs are written through a stream)
  Promise.resolve().then(function(){ return TexEngine.handle(job,store); }).then(function(out){
    var transfer=[];
    Object.keys(out).forEach(function(k){ if(out[k] && out[k].buffer && transfer.indexOf(out[k].buffer)<0) transfer.push(out[k].buffer); });
    self.postMessage({id:id, ok:true, out:out}, transfer);
  }).catch(function(err){
    self.postMessage({id:id, ok:false, error:String(err && err.message || err)});
  });
};
