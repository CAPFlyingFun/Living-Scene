/* Living Scene · texture/tex-store.js
   Textures saved on this device (IndexedDB — big enough for photos and 8K maps):
   - "session": the texture you're working on, saved automatically (settings + the ORIGINAL photos,
     so edits stay non-destructive)
   - "lib": the Texture Library — named textures you can reopen, edit again or send to Animate
   Plain script (no build step). Files share one global scope and load in order — see index.html. */
"use strict";

var TxDB={
  db:null,
  open:function(){
    if(this.db) return this.db;
    this.db=new Promise(function(res,rej){
      var r=indexedDB.open("living-scene-textures",1);
      r.onupgradeneeded=function(){
        var d=r.result;
        if(!d.objectStoreNames.contains("kv")) d.createObjectStore("kv");
        if(!d.objectStoreNames.contains("lib")) d.createObjectStore("lib",{keyPath:"id"});
      };
      r.onsuccess=function(){ res(r.result); }; r.onerror=function(){ rej(r.error); };
    });
    return this.db;
  },
  tx:function(store,mode,fn){
    return this.open().then(function(d){ return new Promise(function(res,rej){
      var t=d.transaction(store,mode), s=t.objectStore(store), out=fn(s);
      t.oncomplete=function(){ res(out&&out.result!==undefined?out.result:out); };
      t.onerror=function(){ rej(t.error); }; t.onabort=function(){ rej(t.error); };
    }); });
  },
  get:function(k){ return this.tx("kv","readonly",function(s){ return s.get(k); }); },
  put:function(k,v){ return this.tx("kv","readwrite",function(s){ s.put(v,k); }); },
  libAll:function(){ return this.tx("lib","readonly",function(s){ return s.getAll(); }); },
  libPut:function(item){ return this.tx("lib","readwrite",function(s){ s.put(item); }); },
  libDel:function(id){ return this.tx("lib","readwrite",function(s){ s.delete(id); }); }
};

/* blob → <img> (kept alive for the session) */
function txImageFromBlob(blob){
  return new Promise(function(res,rej){
    var url=URL.createObjectURL(blob), img=new Image();
    img.onload=function(){ res(img); };            // url stays valid while the texture is open
    img.onerror=function(){ URL.revokeObjectURL(url); rej(new Error("Couldn't read that image")); };
    img.src=url;
  });
}
// small JPEG thumbnail (cover crop)
function txThumb(src,n){
  n=n||96;
  var c=document.createElement("canvas"); c.width=c.height=n;
  var x=c.getContext("2d"), sw=src.naturalWidth||src.width, sh=src.naturalHeight||src.height;
  var s=Math.max(n/sw,n/sh), dw=sw*s, dh=sh*s;
  x.drawImage(src,(n-dw)/2,(n-dh)/2,dw,dh);
  return c.toDataURL("image/jpeg",.75);
}
