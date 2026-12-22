/* Living Scene · stage3d.js
   3D model stage (ES module): GLB/GLTF loading, bones, poses, ranges, gizmos, multi-select, undo, saving.
   Three.js is bundled in /vendor so it works offline. */
const B = window.RSBridge;                       // shared state from the 2D script
const $ = id => document.getElementById(id);
let booted = false, booting = false;
let matsReady = false;          // v2.9: set once saved materials are restored

window.addEventListener('rs-kind', e => { if (e.detail === '3d') boot(); });
if (B.kind() === '3d') boot();

async function boot(){
  if (booted || booting) return;
  booting = true;
  B.badge('Loading 3D engine…');
  try{
    const THREE = await import('three');
    const [{OrbitControls},{GLTFLoader},{TransformControls}] = await Promise.all([
      import('three/addons/controls/OrbitControls.js'),
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/controls/TransformControls.js')
    ]);
    booted = true; B.badge('');
    start3D(THREE, OrbitControls, GLTFLoader, TransformControls);
  }catch(err){
    console.error(err);
    B.badge('3D engine could not load.');
    B.status('Could not load Three.js ('+(err.message||err)+'). Reload the app, then tap Model (3D) again.');
  }finally{ booting = false; }
}

function start3D(THREE, OrbitControls, GLTFLoader, TransformControls){
  /* ---------- renderer / scene ---------- */
  const canvas = $('gl3'), stage = $('stage');
  const renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:true, preserveDrawingBuffer:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1, 2));
  renderer.setClearColor(0x000000, 0);           // transparent, so the Background + Atmosphere panels still show
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.25;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 1000);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x5a6a85, 1.8); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(3,5,4); scene.add(key);
  const rim = new THREE.DirectionalLight(0xc0d9ff, 1.1); rim.position.set(-3,2,-4); scene.add(rim);

  // soft contact shadow under the feet
  const shTex = (()=>{ const c=document.createElement('canvas'); c.width=c.height=128; const x=c.getContext('2d');
    const g=x.createRadialGradient(64,64,0,64,64,64); g.addColorStop(0,'rgba(0,0,0,.5)'); g.addColorStop(1,'rgba(0,0,0,0)');
    x.fillStyle=g; x.fillRect(0,0,128,128); return new THREE.CanvasTexture(c); })();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1,1), new THREE.MeshBasicMaterial({map:shTex, transparent:true, depthWrite:false}));
  shadow.rotation.x = -Math.PI/2; scene.add(shadow);

  // actionRoot (at the feet) → spinPivot (mid-height, for Cartwheel) → holder (back down) → model
  const actionRoot = new THREE.Group(), spinPivot = new THREE.Group(), holder = new THREE.Group();
  scene.add(actionRoot); actionRoot.add(spinPivot); spinPivot.add(holder);

  /* ---------- camera controls + bone gizmo ---------- */
  const controls = new OrbitControls(camera, canvas); controls.enableDamping = true;
  const tc = new TransformControls(camera, canvas);
  tc.setSpace('local'); tc.setSize(0.65); tc.setMode('rotate'); scene.add(tc);
  let gizmoMode = 'rotate', lastGizmo = 0;
  tc.addEventListener('dragging-changed', e => { controls.enabled = !e.value; lastGizmo = performance.now(); });
  tc.addEventListener('objectChange', () => { commitRest(); syncSliders(); });

  // bone dots (always drawn on top)
  const dotGeo = new THREE.BufferGeometry();
  const dotTex=(()=>{ const c=document.createElement('canvas'); c.width=c.height=64; const x=c.getContext('2d');
    x.fillStyle='#fff'; x.beginPath(); x.arc(32,32,26,0,Math.PI*2); x.fill();
    x.lineWidth=6; x.strokeStyle='rgba(0,0,0,.7)'; x.stroke(); return new THREE.CanvasTexture(c); })();
  const dots = new THREE.Points(dotGeo, new THREE.PointsMaterial({size:16, sizeAttenuation:false, vertexColors:true, map:dotTex, alphaTest:0.4, depthTest:false, transparent:true}));
  dots.renderOrder = 999; dots.frustumCulled = false; scene.add(dots);
  let skelHelper = null, showDots = true;

  /* ---------- state ----------
     bone record: {obj, name, depth, orig:{q,p,s}, rest:{q,p,s}, motion, amp, freq, phase, axis, wave, test} */
  let model=null, modelH=1.7, modelW=0.6, rigged=false, bones=[], sel=null;
  let multiOn=false, multi=new Set();       // v2.3: several bones selected at once
  let mixer=null, clips=[], clipIdx=-1;
  let poses=[], poseSel=-1, poseDur=1.2;
  const _v=new THREE.Vector3(), _e=new THREE.Euler(), _q=new THREE.Quaternion(), _m3=new THREE.Matrix3(), _m4=new THREE.Matrix4();

  const MOTIONS3=[['none','None'],['sway','Sway'],['nod','Nod'],['turn','Turn'],['wave','Wave'],['twist','Twist'],['rock','Rock'],
                  ['breathe','Breathe'],['pulse','Pulse'],['bob','Bob'],['shake','Shake'],['spin','Spin'],['custom','Custom']];
  const AXES=[['x','Bend X'],['y','Twist Y'],['z','Tilt Z'],['up','Move up/down']];

  /* ---------- loading ---------- */
  function disposeModel(){
    tc.detach(); sel=null;
    if (skelHelper){ scene.remove(skelHelper); skelHelper.dispose?.(); skelHelper=null; }
    if (mixer){ mixer.stopAllAction(); mixer=null; }
    if (model){ holder.remove(model); model.traverse(o=>{ if(o.isMesh) o.geometry?.dispose(); }); model=null; }
    bones=[]; clips=[]; clipIdx=-1; poses=[]; poseSel=-1; multi.clear();
  }

  function setModel(root, anims, name){
    disposeModel();
    root.traverse(o=>{ if(o.isMesh){ o.frustumCulled=false; } });   // skinned meshes can vanish when bones move otherwise
    // normalise size: tallest side becomes 1.7 units, feet on the floor, centred
    root.updateMatrixWorld(true);
    let box=new THREE.Box3().setFromObject(root), size=box.getSize(new THREE.Vector3());
    const s=1.7/Math.max(size.x,size.y,size.z,1e-6);
    root.scale.multiplyScalar(s); root.updateMatrixWorld(true);
    box=new THREE.Box3().setFromObject(root); size=box.getSize(new THREE.Vector3());
    const c=box.getCenter(new THREE.Vector3());
    root.position.x-=c.x; root.position.z-=c.z; root.position.y-=box.min.y;
    model=root; holder.add(root);
    modelH=size.y||1.7; modelW=Math.max(size.x,size.z)||0.6;
    spinPivot.position.y=modelH/2; holder.position.y=-modelH/2;

    // bones (or, for unrigged models, named parts you can still pose)
    const found=[]; root.traverse(o=>{ if(o.isBone) found.push(o); });
    rigged = found.length>0;
    if(!rigged) root.traverse(o=>{ if(o!==root && (o.isMesh || (o.children.length && o.name))) found.push(o); });
    const set=new Set(found);
    bones=found.slice(0,400).map(o=>{
      let d=0, p=o.parent; while(p){ if(set.has(p)) d++; p=p.parent; }
      const snap={q:o.quaternion.clone(), p:o.position.clone(), s:o.scale.clone()};
      return {obj:o, name:o.name||'(unnamed)', depth:d, orig:snap,
              rest:{q:snap.q.clone(), p:snap.p.clone(), s:snap.s.clone()},
              motion:'none', amp:1, freq:1, phase:0, axis:'z', wave:'sine', test:0, ch:[]};
    });
    if(rigged){ skelHelper=new THREE.SkeletonHelper(root); skelHelper.material.depthTest=false; skelHelper.renderOrder=998; scene.add(skelHelper); }

    clips=anims||[]; mixer=clips.length?new THREE.AnimationMixer(root):null;
    $('m3Name').textContent=name.length>18?name.slice(0,17)+'…':name;
    $('m3LoadTxt').textContent='Model loaded: replace';
    $('m3Load').classList.add('loaded');
    B.status(rigged
      ? `${name}: ${bones.length} bones, ${clips.length} built-in animation${clips.length===1?'':'s'}.`
      : `${name}: no bones found, so its ${bones.length} parts are listed instead. You can still pose and animate them.`);
    B.badge('');
    setMultiOn(false); frameCamera(); renderBoneList(); renderGroups(); renderClips(); renderPoses(); showEditor();
    if(typeof resetUndo3D==='function') resetUndo3D();
    if(matsReady) onModelChanged();                       // v2.9: keep floor / whole-model materials on the new model
  }

  /* ---------- v2.1: saving the 3D model between visits ----------
     The GLB file itself goes into IndexedDB (browser storage that can hold big files),
     and the bone settings / poses are autosaved next to it. Nothing leaves the device. */
  const IDB={
    db:null,
    open(){ return this.db||(this.db=new Promise((res,rej)=>{
      const r=indexedDB.open('rigstudio3d',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('kv');
      r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error);
    })); },
    async get(k){ const d=await this.open(); return new Promise((res,rej)=>{ const q=d.transaction('kv').objectStore('kv').get(k); q.onsuccess=()=>res(q.result); q.onerror=()=>rej(q.error); }); },
    async put(k,v){ const d=await this.open(); return new Promise((res,rej)=>{ const t=d.transaction('kv','readwrite'); t.objectStore('kv').put(v,k); t.oncomplete=()=>res(); t.onerror=()=>rej(t.error); }); }
  };

  // parse GLB/GLTF bytes (from a picked file or from storage) into the stage
  async function loadBuffer(buf, name){
    const gltf=await new GLTFLoader().parseAsync(buf,'');
    let n=0; gltf.scene.traverse(o=>{ if(o.isMesh) n++; });
    if(!n) throw new Error('file has no visible meshes');
    setModel(gltf.scene, gltf.animations, name);
  }

  async function loadFile(file){
    B.status('Loading '+file.name+'…'); B.badge('Loading model…');
    try{
      const buf=await file.arrayBuffer();
      await loadBuffer(buf, file.name);
      try{ await IDB.put('model',{name:file.name, buf}); await IDB.put('settings',null); lastSaved=''; }
      catch(e){ B.status(B.statusText()+' (Could not keep it for next time: storage is full or blocked.)'); }
    }catch(err){
      console.error(err); B.badge('');
      B.status('Load failed: '+err.message+'. A .gltf with separate .bin/texture files will not load here. Export one self-contained .glb.');
    }
  }

  // everything about the current model's setup, as plain JSON
  const arr=v=>v.toArray().map(n=>Math.round(n*1e5)/1e5);
  function snapshot(withCam=true){
    return JSON.stringify({
      model:$('m3Name').textContent, count:bones.length,
      bones:bones.map(b=>({n:b.name, q:arr(b.rest.q), p:arr(b.rest.p), s:arr(b.rest.s),
        motion:b.motion, amp:b.amp, freq:b.freq, phase:b.phase, axis:b.axis, wave:b.wave, ch:b.ch})),
      poses:poses.map(p=>({name:p.name, d:p.d.map(x=>[arr(x.q),arr(x.p)])})),
      poseDur, clipIdx, gizmoMode, showDots,
      cam:withCam?{p:arr(camera.position), t:arr(controls.target)}:undefined
    });
  }
  function applySettings(st){
    if(!st || !st.bones) return;
    const byName=new Map(); bones.forEach(b=>byName.set(b.name,b));
    st.bones.forEach((sb,i)=>{
      // same index + same name first (handles duplicate names), otherwise match by name
      const b=(bones[i]&&bones[i].name===sb.n)?bones[i]:byName.get(sb.n);
      if(!b) return;
      b.rest.q.fromArray(sb.q); b.rest.p.fromArray(sb.p); b.rest.s.fromArray(sb.s);
      Object.assign(b,{motion:sb.motion||'none', amp:sb.amp??1, freq:sb.freq??1, phase:sb.phase??0, axis:sb.axis||'z', wave:sb.wave||'sine', ch:(sb.ch||[]).map(c=>({...c}))});
    });
    if(st.count===bones.length && st.poses) poses=st.poses.map(p=>({name:p.name, d:p.d.map(x=>({q:new THREE.Quaternion().fromArray(x[0]), p:new THREE.Vector3().fromArray(x[1])}))}));
    poseDur=st.poseDur||1.2; $('m3PoseDur').value=Math.round(poseDur*10); $('m3PoseDurN').textContent=poseDur.toFixed(1)+' s';
    gizmoMode=st.gizmoMode||'rotate'; if(gizmoMode!=='off') tc.setMode(gizmoMode);
    showDots=st.showDots!==false; $('m3Markers').setAttribute('aria-pressed',showDots?'true':'false');
    if(mixer && st.clipIdx>=0 && clips[st.clipIdx]){ clipIdx=st.clipIdx; mixer.clipAction(clips[clipIdx]).play(); }
    if(st.cam){ camera.position.fromArray(st.cam.p); controls.target.fromArray(st.cam.t); controls.update(); }
    renderBoneList(); renderClips(); renderPoses(); showEditor();
  }

  // autosave: every 1.5 s, write only if something actually changed
  let lastSaved='';
  setInterval(()=>{
    if(!model) return;
    const snap=snapshot();
    if(snap===lastSaved) return;
    lastSaved=snap;
    IDB.put('settings',snap).catch(()=>{});
  },1500);

  /* ---------- v2.7: Undo / Redo (3D) ----------
     Checks the bone setup a few times a second (camera moves don't count).
     Changes within 0.7 s of each other (slider drags, gizmo drags) are one step. */
  window.RS3D=window.RS3D||{};
  let u3=[], rd3=[], u3cur=null, u3T=0, u3busy=false, u3G=-1;
  setInterval(()=>{
    if(!model || u3busy || tc.dragging || rgDrag) return;
    const snap=snapshot(false);
    if(u3cur===null){ u3cur=snap; return; }
    if(snap===u3cur) return;
    const now=performance.now();
    if(window.RS_gest!==u3G || now-u3T>1500){ u3.push(u3cur); if(u3.length>100) u3.shift(); }
    u3cur=snap; u3T=now; u3G=window.RS_gest; rd3.length=0; window.RS_updateUndoUI?.();
  },350);
  function applyUndo(str){
    u3busy=true;
    try{ applySettings(JSON.parse(str)); }catch(e){ console.error(e); }
    syncSliders(); u3cur=snapshot(false); u3T=0; u3busy=false; window.RS_updateUndoUI?.();
  }
  window.RS3D.undo=()=>{ if(!u3.length) return; rd3.push(u3cur); applyUndo(u3.pop()); };
  window.RS3D.redo=()=>{ if(!rd3.length) return; u3.push(u3cur); applyUndo(rd3.pop()); };
  window.RS3D.undoState=()=>[u3.length>0, rd3.length>0];
  function resetUndo3D(){ u3=[]; rd3=[]; u3cur=null; window.RS_updateUndoUI?.(); }

  // on first open of the 3D stage: bring back the last model + its setup, or show the demo
  async function restoreSaved(){
    let m=null, st=null;
    try{ m=await IDB.get('model'); st=await IDB.get('settings'); }catch(e){}
    try{
      if(m && m.buf){ B.badge('Restoring your model…'); await loadBuffer(m.buf, m.name); }
      else buildDemo();
    }catch(e){ console.error(e); buildDemo(); }
    try{ if(st) applySettings(JSON.parse(st)); }catch(e){ console.error(e); }
    lastSaved=snapshot();
  }

  /* demo: a simple figure built from real THREE.Bone objects with rigid body parts on them */
  function buildDemo(){
    const skin=new THREE.MeshStandardMaterial({color:0xc99981, roughness:.8});
    const cloth=new THREE.MeshStandardMaterial({color:0x2f5d73, roughness:.9});
    const root=new THREE.Group(); root.name='Demo figure';
    const bone=(name,parent,x,y,z)=>{ const b=new THREE.Bone(); b.name=name; b.position.set(x,y,z); parent.add(b); return b; };
    const part=(b,geo,mat,x,y,z,sx=1,sy=1,sz=1)=>{ const m=new THREE.Mesh(geo,mat); m.position.set(x,y,z); m.scale.set(sx,sy,sz); b.add(m); return m; };
    const hips=bone('Hips',root,0,0.95,0);
    part(hips,new THREE.SphereGeometry(.17,24,16),cloth,0,0,0,1.05,.6,.75);
    const spine=bone('Spine',hips,0,.1,0);   part(spine,new THREE.SphereGeometry(.15,24,16),skin,0,.08,0,1,1.1,.7);
    const chest=bone('Chest',spine,0,.2,0);  part(chest,new THREE.SphereGeometry(.18,24,16),skin,0,.06,0,1.05,1,.68);
    const neck=bone('Neck',chest,0,.2,0);    part(neck,new THREE.CylinderGeometry(.045,.05,.08,12),skin,0,.03,0);
    const head=bone('Head',neck,0,.08,0);    part(head,new THREE.SphereGeometry(.11,24,18),skin,0,.1,0,1,1.12,1);
    for(const [sd,sx] of [['Left',1],['Right',-1]]){
      const sh=bone(sd+'Shoulder',chest,sx*.12,.14,0);
      const ua=bone(sd+'UpperArm',sh,sx*.08,0,0); ua.rotation.z=sx*(Math.PI+0.15);   // arms hang down, slightly out
      part(ua,new THREE.CapsuleGeometry(.045,.2,6,12),skin,0,.13,0);
      const fa=bone(sd+'ForeArm',ua,0,.27,0); part(fa,new THREE.CapsuleGeometry(.04,.19,6,12),skin,0,.12,0);
      const hd=bone(sd+'Hand',fa,0,.25,0);    part(hd,new THREE.SphereGeometry(.045,12,10),skin,0,.04,0,1,1.3,.7);
      const ul=bone(sd+'UpLeg',hips,sx*.09,-.05,0); ul.rotation.z=Math.PI;
      part(ul,new THREE.CapsuleGeometry(.065,.3,6,12),cloth,0,.2,0);
      const lg=bone(sd+'Leg',ul,0,.41,0);     part(lg,new THREE.CapsuleGeometry(.05,.3,6,12),skin,0,.19,0);
      const ft=bone(sd+'Foot',lg,0,.4,0);     part(ft,new THREE.BoxGeometry(.08,.05,.2),cloth,0,.03,.05);
    }
    setModel(root, [], 'Demo figure');
    // a couple of starter motions so Play shows something right away
    const by=n=>bones.find(b=>b.name===n);
    Object.assign(by('Head'),{motion:'nod',amp:.6});
    Object.assign(by('Chest'),{motion:'breathe',amp:1});
    Object.assign(by('RightUpperArm'),{motion:'wave',amp:1.2});
  }

  /* ---------- camera ---------- */
  function frameCamera(){
    const G=B.G(), h=modelH*G.size;
    controls.target.set(0,h*0.44,0);
    camera.position.set(0,h*0.58,h*1.85+modelW*0.6);
    camera.near=Math.max(0.005,h/500); camera.far=Math.max(50,h*200); camera.updateProjectionMatrix();
    controls.update();
  }
  let lastW=0, lastH=0;
  function fitRenderer(){
    const r=stage.getBoundingClientRect();
    if(r.width<2||r.height<2) return;
    if(r.width===lastW && r.height===lastH) return;
    lastW=r.width; lastH=r.height;
    renderer.setSize(r.width, r.height, false);
    camera.aspect=r.width/r.height; camera.updateProjectionMatrix();
  }

  /* ---------- bone selection ---------- */
  const prettyName=n=>n.replace(/^mixamorig[:_]?/i,'').replace(/^Armature[_|:]/,'');
  function renderBoneList(){
    const L=$('m3BoneList'); L.innerHTML='';
    $('m3BoneCount').textContent=bones.length+(rigged?(bones.length===1?' bone':' bones'):' parts');
    if(!bones.length){ L.innerHTML='<div class="empty">Load a model to see its bones.</div>'; return; }
    for(const b of bones){
      const btn=document.createElement('button');
      btn.style.paddingLeft=(10+Math.min(b.depth,12)*10)+'px';
      btn.textContent=((b.motion!=='none'||b.ch.length)?'● ':'')+prettyName(b.name)+(b.ch.length?'  ·'+b.ch.length:'');
      if(b===sel) btn.className='sel'; else if(multi.has(b)) btn.className='sel multi';
      btn.onclick=()=>select(b);
      L.appendChild(btn); b._btn=btn;
    }
  }
  function select(b){
    if(multiOn && b){ if(multi.has(b) && b===sel) multi.delete(b); else multi.add(b); }   // tap again to remove
    sel=b;
    attachGizmo();
    for(const x of bones) if(x._btn) x._btn.className=(x===sel?'sel':(multi.has(x)?'sel multi':''));
    if(b && b._btn) b._btn.scrollIntoView({block:'nearest'});
    showEditor();
  }

  // tap a dot on the stage to pick the nearest bone (drags still orbit)
  let downX=0, downY=0;
  canvas.addEventListener('pointerdown', e=>{ downX=e.clientX; downY=e.clientY; });
  canvas.addEventListener('pointerup', e=>{
    if(picking) return;                                   // v2.9: tapping a part for a material
    if(!B.canEdit() || !model) return;
    if(Math.abs(e.clientX-downX)+Math.abs(e.clientY-downY)>8) return;
    if(tc.dragging || performance.now()-lastGizmo<350) return;
    const r=canvas.getBoundingClientRect(); let best=null, bd=42;
    for(const b of bones){
      b.obj.getWorldPosition(_v).project(camera);
      if(_v.z>1) continue;
      const d=Math.hypot((_v.x+1)/2*r.width-(e.clientX-r.left), (1-_v.y)/2*r.height-(e.clientY-r.top));
      if(d<bd){ bd=d; best=b; }
    }
    if(best) select(best);
  });

  /* ---------- editor panel ---------- */
  const deg=r=>Math.round(r*180/Math.PI);
  function syncSliders(){
    if(!sel) return;
    _e.setFromQuaternion(sel.rest.q,'XYZ');
    for(const [ax,val] of [['X',_e.x],['Y',_e.y],['Z',_e.z]]){ $('m3R'+ax).value=deg(val); $('m3R'+ax+'n').textContent=deg(val)+'°'; }
  }
  function showEditor(){
    const ed=$('m3Editor'), no=$('m3NoSel');
    if(!sel){ ed.style.display='none'; no.style.display='block'; return; }
    ed.style.display='block'; no.style.display='none';
    $('m3EdName').textContent=prettyName(sel.name);
    B.chips($('m3Gizmo'),['Rotate','Move','Off'],{rotate:'Rotate',translate:'Move',off:'Off'}[gizmoMode],lbl=>{
      gizmoMode={Rotate:'rotate',Move:'translate',Off:'off'}[lbl];
      if(gizmoMode!=='off') tc.setMode(gizmoMode); attachGizmo();
      showEditor();
    });
    syncSliders();
    B.chips($('m3Motion'),MOTIONS3.map(m=>m[1]),(MOTIONS3.find(m=>m[0]===sel.motion)||MOTIONS3[0])[1],lbl=>{
      sel.motion=MOTIONS3.find(m=>m[1]===lbl)[0]; showEditor(); renderBoneList();
    });
    $('m3Amp').value=Math.round(sel.amp*100); $('m3AmpN').textContent=sel.amp.toFixed(1)+'×';
    $('m3Frq').value=Math.round(sel.freq*100); $('m3FrqN').textContent=sel.freq.toFixed(1)+'×';
    const pd=Math.round(((deg(sel.phase))%360+360)%360); $('m3Ph').value=pd; $('m3PhN').textContent=pd+'°';
    $('m3Custom').style.display=sel.motion==='custom'?'block':'none';
    B.chips($('m3Axis'),AXES.map(a=>a[1]),(AXES.find(a=>a[0]===sel.axis)||AXES[2])[1],lbl=>{ sel.axis=AXES.find(a=>a[1]===lbl)[0]; showEditor(); });
    B.chips($('m3Wave'),B.waves.map(w=>w.l),(B.waves.find(w=>w.v===sel.wave)||B.waves[0]).l,lbl=>{ sel.wave=B.waves.find(w=>w.l===lbl).v; showEditor(); });
    renderChans3D();
  }
  function commitRest(){ if(!sel) return; sel.rest.q.copy(sel.obj.quaternion); sel.rest.p.copy(sel.obj.position); sel.rest.s.copy(sel.obj.scale); }
  for(const ax of ['X','Y','Z']){
    $('m3R'+ax).addEventListener('input',()=>{
      if(!sel) return;
      const r=['X','Y','Z'].map(a=>(+$('m3R'+a).value)*Math.PI/180);
      sel.rest.q.setFromEuler(_e.set(r[0],r[1],r[2],'XYZ'));
      $('m3R'+ax+'n').textContent=$('m3R'+ax).value+'°';
    });
  }
  $('m3Amp').addEventListener('input',function(){ if(!sel)return; sel.amp=this.value/100; $('m3AmpN').textContent=sel.amp.toFixed(1)+'×'; });
  $('m3Frq').addEventListener('input',function(){ if(!sel)return; sel.freq=this.value/100; $('m3FrqN').textContent=sel.freq.toFixed(1)+'×'; });
  $('m3Ph').addEventListener('input',function(){ if(!sel)return; sel.phase=this.value*Math.PI/180; $('m3PhN').textContent=this.value+'°'; });
  $('m3Test').onclick=()=>{ if(sel) sel.test=performance.now()+2400; };
  $('m3EdClose').onclick=()=>select(null);
  $('m3ResetBone').onclick=()=>{ if(!sel)return; sel.rest.q.copy(sel.orig.q); sel.rest.p.copy(sel.orig.p); sel.rest.s.copy(sel.orig.s); syncSliders(); };
  $('m3ResetAll').onclick=()=>{ for(const b of bones){ b.rest.q.copy(b.orig.q); b.rest.p.copy(b.orig.p); b.rest.s.copy(b.orig.s); } syncSliders(); };

  // copy this bone's pose + motion onto its Left/Right twin
  function mirrorName(n){
    const swaps=[[/Left/g,'Right'],[/Right/g,'Left'],[/left/g,'right'],[/right/g,'left'],[/([._\-])L$/,'$1R'],[/([._\-])R$/,'$1L'],[/([._\-])l$/,'$1r'],[/([._\-])r$/,'$1l'],[/^L([._\-])/,'R$1'],[/^R([._\-])/,'L$1']];
    for(const [re,to] of swaps){ if(re.test(n)){ re.lastIndex=0; return n.replace(re,to); } }
    return null;
  }
  $('m3CopyMirror').onclick=()=>{
    if(!sel) return;
    const mn=mirrorName(sel.name), tw=mn&&bones.find(b=>b.name===mn);
    if(!tw){ B.status('No mirror bone found for '+prettyName(sel.name)+'.'); return; }
    const q=sel.rest.q; tw.rest.q.set(q.x,-q.y,-q.z,q.w);       // mirror across the body's centre line
    Object.assign(tw,{motion:sel.motion, amp:sel.amp, freq:sel.freq, phase:sel.phase, axis:sel.axis, wave:sel.wave});
    tw.ch=sel.ch.map(c=>{ const m={...c};
      const flip=(c.t==='rot'&&(c.a==='y'||c.a==='z'))||(c.t==='move'&&c.a==='x');
      if(flip){ m.min=-c.max; m.max=-c.min; }
      return m; });
    renderBoneList(); B.status('Copied to '+prettyName(tw.name)+'. If it bends the wrong way, flip its sliders. Rigs differ.');
  };

  /* ---------- built-in clips ---------- */
  function renderClips(){
    const row=$('m3Clips');
    if(!clips.length){ row.innerHTML='<span class="hint" style="margin:0">None in this model.</span>'; return; }
    const labels=['None'].concat(clips.map((c,i)=>c.name||('Clip '+(i+1))));
    B.chips(row,labels,labels[clipIdx+1],lbl=>{
      clipIdx=labels.indexOf(lbl)-1;
      mixer.stopAllAction();
      if(clipIdx>=0){ mixer.clipAction(clips[clipIdx]).reset().play(); B.setMode('play'); }
      renderClips();
    });
  }

  /* ---------- poses ---------- */
  function renderPoses(){
    $('m3PoseCount').textContent=poses.length+(poses.length===1?' pose':' poses');
    const row=$('m3Poses'); row.innerHTML='';
    poses.forEach((p,i)=>{
      const b=document.createElement('button'); b.className='pill'; b.textContent=p.name;
      b.setAttribute('aria-pressed',i===poseSel?'true':'false');
      b.onclick=()=>{ poseSel=i; p.d.forEach((s,k)=>{ if(bones[k]){ bones[k].rest.q.copy(s.q); bones[k].rest.p.copy(s.p); } }); B.setMode('rig'); syncSliders(); renderPoses(); };
      row.appendChild(b);
    });
  }
  $('m3SavePose').onclick=()=>{
    if(!model) return;
    poses.push({name:'Pose '+(poses.length+1), d:bones.map(b=>({q:b.rest.q.clone(), p:b.rest.p.clone()}))});
    poseSel=poses.length-1; renderPoses();
  };
  $('m3DelPose').onclick=()=>{ if(poseSel<0) return; poses.splice(poseSel,1); poses.forEach((p,i)=>p.name='Pose '+(i+1)); poseSel=-1; renderPoses(); };
  $('m3PoseDur').addEventListener('input',function(){ poseDur=this.value/10; $('m3PoseDurN').textContent=poseDur.toFixed(1)+' s'; });
  function applyPoseLoop(t){
    const n=poses.length, f=(t/1.7)/poseDur, i0=Math.floor(f)%n, i1=(i0+1)%n;
    let u=f-Math.floor(f); u=u<0.3?0:(u-0.3)/0.7; u=u*u*(3-2*u);       // hold, then ease into the next pose
    bones.forEach((b,k)=>{
      const a=poses[i0].d[k], c=poses[i1].d[k];
      if(!a||!c){ b.obj.quaternion.copy(b.rest.q); b.obj.position.copy(b.rest.p); }
      else { b.obj.quaternion.copy(a.q).slerp(c.q,u); b.obj.position.copy(a.p).lerp(c.p,u); }
      b.obj.scale.copy(b.rest.s);
    });
  }

  /* ---------- per-bone motions (layered on top of rest pose / poses / clip) ---------- */
  function applyMotion(b,t,I){
    const A=b.amp*I, tt=t*b.freq+b.phase, s=Math.sin(tt), r=A*0.25;   // r ≈ 14° at 1×
    let x=0,y=0,z=0,sc=0,up=0;
    switch(b.motion){
      case 'sway':   z=s*r; break;
      case 'nod':    x=s*r; break;
      case 'turn':   y=s*r*1.4; break;
      case 'wave':   z=s*r*2.2; x=Math.sin(tt*2)*r*0.4; break;
      case 'twist':  y=s*r*0.8; z=Math.sin(tt+1.2)*r*0.3; break;
      case 'rock':   x=s*r*0.6; z=Math.cos(tt)*r*0.6; break;
      case 'breathe':sc=Math.max(0,s)*0.06*A; break;
      case 'pulse':  sc=s*0.06*A; break;
      case 'bob':    up=s*0.025*A; break;
      case 'shake':  x=(Math.sin(tt*13)+Math.sin(tt*29.7))*r*0.15; z=Math.sin(tt*17.3)*r*0.15; break;
      case 'spin':   y=tt*A*0.8; break;
      case 'custom': {
        const v=window.RS_waveFn(b.wave,tt);
        if(b.axis==='x') x=v*r*1.4; else if(b.axis==='y') y=v*r*1.4; else if(b.axis==='z') z=v*r*1.4; else up=v*0.03*A;
        break; }
    }
    if(x||y||z){ _q.setFromEuler(_e.set(x,y,z,'XYZ')); b.obj.quaternion.multiply(_q); }
    if(sc) b.obj.scale.multiplyScalar(1+sc);
    if(up && b.obj.parent){
      // move along world-up by a fraction of model height, converted into the bone's parent space
      b.obj.parent.updateMatrixWorld(true);
      _m4.copy(b.obj.parent.matrixWorld).invert(); _m3.setFromMatrix4(_m4);
      _v.set(0, up*modelH*actionRoot.scale.y, 0).applyMatrix3(_m3);
      b.obj.position.add(_v);
    }
  }

  /* ---------- v2.2: range channels on bones ----------
     rot  : degrees around the bone's own X/Y/Z, added on top of its normal (rest) angle
     move : % of model height along world X (right) / Y (up) / Z (toward camera)
     scale: % bigger/smaller
     All channels on a bone add together, so stacking = layering frequencies around 0. */
  const CH3D={types:[
      {v:'rot',  l:'Rotate', unit:'°', lo:-180, hi:180, step:1, axes:true, rnd:15},
      {v:'move', l:'Move',   unit:'%', lo:-50, hi:50, step:0.5, axes:true, rnd:4},
      {v:'scale',l:'Scale',  unit:'%', lo:-40, hi:40, step:1,   rnd:8}],
    axes:[['x','X'],['y','Y'],['z','Z']]};
  let live3d=false;
  const _mv=new THREE.Vector3();
  function applyChannels(b,t,I){
    let rx=0,ry=0,rz=0,sc=0; _mv.set(0,0,0);
    for(const c of b.ch){
      const v=window.RS_chanValue(c,t)*I;
      if(c.t==='rot'){ const r=v*Math.PI/180; if(c.a==='x') rx+=r; else if(c.a==='y') ry+=r; else rz+=r; }
      else if(c.t==='move'){ const d=v/100*modelH; if(c.a==='x') _mv.x+=d; else if(c.a==='y') _mv.y+=d; else _mv.z+=d; }
      else if(c.t==='scale'){ sc+=v/100; }
    }
    if(rx||ry||rz){ _q.setFromEuler(_e.set(rx,ry,rz,'XYZ')); b.obj.quaternion.multiply(_q); }
    if(sc) b.obj.scale.multiplyScalar(Math.max(0.05,1+sc));
    if((_mv.x||_mv.y||_mv.z) && b.obj.parent){
      b.obj.parent.updateMatrixWorld(true);
      _m4.copy(b.obj.parent.matrixWorld).invert(); _m3.setFromMatrix4(_m4);
      b.obj.position.add(_mv.multiplyScalar(actionRoot.scale.y).applyMatrix3(_m3));
    }
  }
  function renderChans3D(){
    if(!sel) return;
    if(sel.activeCh!=null && sel.activeCh>=sel.ch.length) sel.activeCh=-1;
    window.RS_buildChannelUI($('m3Chans'), sel.ch, CH3D, rerender=>{ if(rerender){ renderChans3D(); renderBoneList(); } },
      {active:sel.activeCh, onSelect:i=>{ sel.activeCh=i; attachGizmo(); renderChans3D(); }});
    // multi-select panel
    $('m3MultiBox').style.display=multi.size>1?'block':'none';
    $('m3MultiN').textContent=multi.size;
  }
  function addChan3D(t){
    if(!sel) return;
    const c={t, a:'x', min:t==='rot'?-20:-5, max:t==='rot'?15:5, speed:1, phase:0, wave:'sine'};
    if(t==='rot') c.speed=0.9;
    sel.ch.push(c); sel.activeCh=sel.ch.length-1; attachGizmo(); renderChans3D(); renderBoneList();   // new channel opens on stage
  }
  $('m3AddRot').onclick=()=>addChan3D('rot');
  $('m3AddMove').onclick=()=>addChan3D('move');
  $('m3AddScale').onclick=()=>addChan3D('scale');
  $('m3AddRand').onclick=()=>{
    if(!sel) return;
    const c={t:Math.random()<0.8?'rot':'move', a:['x','y','z'][Math.floor(Math.random()*3)], wave:'sine'};
    sel.ch.push(window.RS_randomizeChannel(c,CH3D)); renderChans3D(); renderBoneList();
  };
  $('m3Live').onclick=function(){ live3d=!live3d; this.setAttribute('aria-pressed',live3d?'true':'false'); };

  /* ---------- v2.2: export / import (only what you changed) ----------
     Bones are keyed by their exact name, so another game using the same skeleton can apply it directly. */
  const r3=n=>Math.round(n*1000)/1000;
  function compactChan(c){
    const o={type:c.t}; if(c.t!=='scale') o.axis=c.a;
    o.min=r3(c.min); o.max=r3(c.max); o.speed=r3(c.speed??1);
    if(c.phase) o.phase=r3(c.phase);
    if(c.wave && c.wave!=='sine') o.wave=c.wave;
    return o;
  }
  function exportJSON(){
    if(!model) return;
    const out={format:'rigstudio-bone-motion', version:1, model:$('m3Name').textContent, exported:new Date().toISOString(),
      howTo:{
        clock:'t = seconds * 1.7 * globalSpeed',
        value:'value = (min+max)/2 + (max-min)/2 * wave(t*speed + phase in radians)',
        wave:{sine:'sin(x)', tri:'u=frac(x/2π); u<0.5 ? 4u-1 : 3-4u', square:'tanh(6*sin(x))', saw:'2*frac(x/2π)-1', noise:'(sin(x)+0.6*sin(2.31x+1.3)+0.3*sin(4.7x+2.1))/1.9'},
        rot:'degrees around the bone local X/Y/Z, multiplied onto the bone rest rotation (XYZ order)',
        move:'percent of model height along world X/Y/Z, added to the bone position',
        scale:'percent, uniform',
        pose:'restRotationDeg = the bone local rotation (XYZ Euler, degrees) to use as its normal pose',
        stacking:'all ranges on a bone are summed'
      },
      bones:{}};
    let n=0;
    for(const b of bones){
      const e={};
      if(b.ch.length) e.ranges=b.ch.map(compactChan);
      if(b.motion!=='none'){ e.preset={type:b.motion, amount:r3(b.amp), speed:r3(b.freq)}; if(b.phase) e.preset.phaseDeg=Math.round(b.phase*180/Math.PI);
        if(b.motion==='custom'){ e.preset.axis=b.axis; e.preset.wave=b.wave; } }
      if(b.rest.q.angleTo(b.orig.q)>1e-3){ _e.setFromQuaternion(b.rest.q,'XYZ'); e.restRotationDeg=[_e.x,_e.y,_e.z].map(v=>r3(v*180/Math.PI)); }
      if(b.rest.p.distanceTo(b.orig.p)>1e-5) e.restPosition=b.rest.p.toArray().map(r3);
      if(Object.keys(e).length){ out.bones[b.name]=e; n++; }
    }
    if(!n){ B.status('Nothing to export yet. Change a bone (pose, motion or range) first.'); return; }
    const name=($('m3Name').textContent.replace(/\.(glb|gltf)$/i,'').replace(/[^\w\- ]+/g,'')||'model')+' bone motion.json';
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([JSON.stringify(out,null,2)],{type:'application/json'}));
    a.download=name; document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1500);
    B.status('Exported '+n+' changed bone'+(n===1?'':'s')+' to "'+name+'".');
  }
  function importJSON(data){
    if(!data || data.format!=='rigstudio-bone-motion' || !data.bones){ B.status('That JSON is not a Rig Studio bone-motion file.'); return; }
    let hit=0, miss=[];
    for(const [name,e] of Object.entries(data.bones)){
      const b=bones.find(x=>x.name===name);
      if(!b){ miss.push(name); continue; }
      hit++;
      b.ch=(e.ranges||[]).map(r=>({t:r.type, a:r.axis||'x', min:+r.min||0, max:+r.max||0, speed:r.speed??1, phase:r.phase||0, wave:r.wave||'sine'}));
      if(e.preset){ b.motion=e.preset.type; b.amp=e.preset.amount??1; b.freq=e.preset.speed??1; b.phase=(e.preset.phaseDeg||0)*Math.PI/180;
        if(e.preset.axis) b.axis=e.preset.axis; if(e.preset.wave) b.wave=e.preset.wave; } else b.motion='none';
      if(e.restRotationDeg){ const d=e.restRotationDeg.map(v=>v*Math.PI/180); b.rest.q.setFromEuler(_e.set(d[0],d[1],d[2],'XYZ')); }
      if(e.restPosition) b.rest.p.fromArray(e.restPosition);
    }
    renderBoneList(); showEditor();
    B.status('Imported '+hit+' bone'+(hit===1?'':'s')+(miss.length?'. Not in this model: '+miss.slice(0,6).join(', ')+(miss.length>6?'…':''):'.'));
  }
  $('m3Export').onclick=exportJSON;
  $('m3Import').onclick=()=>$('m3JsonFile').click();
  $('m3JsonFile').onchange=async e=>{ const f=e.target.files?.[0]; e.target.value=''; if(!f) return;
    try{ importJSON(JSON.parse(await f.text())); }catch(err){ B.status('Could not read that JSON: '+err.message); } };

  /* ---------- v2.3: Blender-style range gizmo for the active channel ----------
     Rotate: an arc around the bone's own axis from Min (blue) to Max (orange); drag either end around the ring.
     Move: a line along the world axis; drag either end along it.
     The two faint "ghost" lines show where the limb points at each end of the range. */
  const rg=new THREE.Group(); rg.renderOrder=1000; scene.add(rg);
  const rgMat=c=>new THREE.LineBasicMaterial({color:c, depthTest:false, transparent:true});
  const arcLine=new THREE.Line(new THREE.BufferGeometry(), rgMat(0xffffff)); 
  const ringLine=new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({color:0xffffff, depthTest:false, transparent:true, opacity:.25}));
  const ghostMin=new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({color:0x6ea8c4, depthTest:false, transparent:true, opacity:.8}));
  const ghostMax=new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({color:0xff8b3d, depthTest:false, transparent:true, opacity:.8}));
  const knobGeo=new THREE.SphereGeometry(1,16,12);
  const knobMin=new THREE.Mesh(knobGeo,new THREE.MeshBasicMaterial({color:0x6ea8c4, depthTest:false}));
  const knobMax=new THREE.Mesh(knobGeo,new THREE.MeshBasicMaterial({color:0xff8b3d, depthTest:false}));
  [arcLine,ringLine,ghostMin,ghostMax,knobMin,knobMax].forEach(o=>{ o.renderOrder=1000; o.frustumCulled=false; rg.add(o); });
  rg.visible=false;
  const AX3={x:new THREE.Vector3(1,0,0), y:new THREE.Vector3(0,1,0), z:new THREE.Vector3(0,0,1)};
  let rgInfo=null, rgDrag=null;
  const _wq=new THREE.Quaternion(), _c=new THREE.Vector3(), _ref=new THREE.Vector3(), _ax=new THREE.Vector3(), _t=new THREE.Vector3(), _qa=new THREE.Quaternion();

  function activeChan(){
    if(!sel || !B.canEdit() || sel.activeCh==null || sel.activeCh<0) return null;
    const c=sel.ch[sel.activeCh]; return (c && c.t!=='scale')?c:null;   // scale uses sliders only
  }
  // the bone pose gizmo and the range gizmo never show at the same time
  function attachGizmo(){
    if(sel && gizmoMode!=='off' && B.canEdit() && !activeChan()) tc.attach(sel.obj); else tc.detach();
  }
  function setLine(line,pts){ line.geometry.dispose(); line.geometry=new THREE.BufferGeometry().setFromPoints(pts); }

  function updateRangeGizmo(){
    const c=activeChan();
    rg.visible=!!c && !!model;
    if(!rg.visible){ rgInfo=null; return; }
    const o=sel.obj;
    o.getWorldPosition(_c);
    const ks=Math.max(0.01,camera.position.distanceTo(_c)*0.022);      // knobs stay finger-sized at any zoom
    knobMin.scale.setScalar(ks); knobMax.scale.setScalar(ks);
    if(c.t==='rot'){
      // world rotation of the bone in its normal (rest) pose
      if(o.parent) o.parent.getWorldQuaternion(_wq); else _wq.identity();
      _wq.multiply(sel.rest.q);
      _ax.copy(AX3[c.a]||AX3.x).applyQuaternion(_wq).normalize();
      // 0° reference = towards the first child bone (where the limb points), else the bone's own +Y
      let child=o.children.find(ch=>ch.isBone)||o.children[0];
      let R=modelH*0.12;
      if(child){ child.getWorldPosition(_t); _ref.subVectors(_t,_c); R=Math.min(modelH*0.3,Math.max(modelH*0.06,_ref.length())); }
      else _ref.copy(AX3.y).applyQuaternion(_wq);
      _ref.addScaledVector(_ax,-_ref.dot(_ax));
      if(_ref.lengthSq()<1e-8){ _ref.copy(Math.abs(_ax.y)<0.9?AX3.y:AX3.x); _ref.addScaledVector(_ax,-_ref.dot(_ax)); }
      _ref.normalize();
      const at=deg=>{ _qa.setFromAxisAngle(_ax,deg*Math.PI/180); return _ref.clone().applyQuaternion(_qa).multiplyScalar(R).add(_c); };
      const arc=[]; for(let k=0;k<=32;k++) arc.push(at(c.min+(c.max-c.min)*k/32));
      const ring=[]; for(let k=0;k<48;k++) ring.push(at(k*7.5));
      setLine(arcLine,arc); setLine(ringLine,ring);
      const pMin=at(c.min), pMax=at(c.max);
      setLine(ghostMin,[_c.clone(),pMin]); setLine(ghostMax,[_c.clone(),pMax]);
      knobMin.position.copy(pMin); knobMax.position.copy(pMax);
      ringLine.visible=true;
      rgInfo={t:'rot', c, center:_c.clone(), axis:_ax.clone(), ref:_ref.clone()};
    } else {
      const dir=(AX3[c.a]||AX3.x).clone(), S=actionRoot.scale.y;
      const p=v=>dir.clone().multiplyScalar(v/100*modelH*S).add(_c);
      const pMin=p(c.min), pMax=p(c.max);
      setLine(arcLine,[pMin,pMax]); setLine(ghostMin,[_c.clone(),pMin]); setLine(ghostMax,[_c.clone(),pMax]);
      knobMin.position.copy(pMin); knobMax.position.copy(pMax);
      ringLine.visible=false;
      rgInfo={t:'move', c, center:_c.clone(), axis:dir, scale:modelH*S};
    }
  }
  // screen-space hit test so the knobs are easy to grab with a finger
  function knobAt(e){
    if(!rgInfo) return null;
    const r=canvas.getBoundingClientRect(); let best=null, bd=30;
    for(const [k,m] of [['min',knobMin],['max',knobMax]]){
      _t.copy(m.position).project(camera);
      const d=Math.hypot((_t.x+1)/2*r.width-(e.clientX-r.left),(1-_t.y)/2*r.height-(e.clientY-r.top));
      if(d<bd){ bd=d; best=k; }
    }
    return best;
  }
  const _ray=new THREE.Raycaster(), _ndc=new THREE.Vector2(), _plane=new THREE.Plane();
  function dragKnob(e){
    const r=canvas.getBoundingClientRect(), I=rgInfo, c=I.c;
    _ndc.set((e.clientX-r.left)/r.width*2-1, -(e.clientY-r.top)/r.height*2+1);
    _ray.setFromCamera(_ndc,camera);
    const ty=CH3D.types.find(x=>x.v===c.t), clamp=v=>Math.round(Math.max(ty.lo,Math.min(ty.hi,v))*10)/10;
    if(I.t==='rot'){
      _plane.setFromNormalAndCoplanarPoint(I.axis,I.center);
      if(!_ray.ray.intersectPlane(_plane,_t)) return;
      _t.sub(I.center);
      const ang=Math.atan2(new THREE.Vector3().crossVectors(I.ref,_t).dot(I.axis), I.ref.dot(_t))*180/Math.PI;
      c[rgDrag]=clamp(Math.round(ang));
    } else {
      // closest point on the axis line to the finger's ray
      const w0=new THREE.Vector3().subVectors(I.center,_ray.ray.origin), a=I.axis, d=_ray.ray.direction;
      const b=a.dot(d), den=1-b*b; if(Math.abs(den)<1e-6) return;
      const sParam=(b*d.dot(w0)-a.dot(w0))/den;
      c[rgDrag]=clamp(sParam/I.scale*100);
    }
  }
  // capture phase: runs before the camera controls, so grabbing a knob never orbits the view
  canvas.addEventListener('pointerdown',e=>{
    const k=knobAt(e); if(!k) return;
    e.stopImmediatePropagation(); e.preventDefault();
    rgDrag=k; controls.enabled=false; lastGizmo=performance.now();
    try{ canvas.setPointerCapture(e.pointerId); }catch(_){}
  },true);
  canvas.addEventListener('pointermove',e=>{ if(rgDrag){ e.stopImmediatePropagation(); dragKnob(e); } },true);
  const knobUp=e=>{ if(!rgDrag) return; e.stopImmediatePropagation(); rgDrag=null; controls.enabled=true; lastGizmo=performance.now(); renderChans3D(); };
  canvas.addEventListener('pointerup',knobUp,true); canvas.addEventListener('pointercancel',knobUp,true);

  /* ---------- v2.3: multi-select, quick groups, stagger ---------- */
  const isL=n=>/left|(^|[._\-\s:])l([._\-\s]|$)|_l$|\.l$/i.test(n), isR=n=>/right|(^|[._\-\s:])r([._\-\s]|$)|_r$|\.r$/i.test(n);
  const GROUPS=[
    ['Head + neck', n=>/head|neck|jaw/i.test(n)],
    ['Spine', n=>/spine|chest|hips|pelvis|torso|back|root/i.test(n) && !isL(n) && !isR(n)],
    ['Left arm', n=>isL(n) && /shoulder|clav|arm|elbow|hand|wrist/i.test(n)],
    ['Right arm', n=>isR(n) && /shoulder|clav|arm|elbow|hand|wrist/i.test(n)],
    ['Left leg', n=>isL(n) && /thigh|leg|knee|foot|toe|ankle|calf|shin/i.test(n)],
    ['Right leg', n=>isR(n) && /thigh|leg|knee|foot|toe|ankle|calf|shin/i.test(n)],
    ['Fingers', n=>/finger|thumb|index|middle|ring|pinky|little/i.test(n)],
    ['Tail', n=>/tail/i.test(n)],
    ['Wings', n=>/wing/i.test(n)],
    ['Antennae', n=>/antenna/i.test(n)]
  ];
  function renderGroups(){
    const row=$('m3Groups'); row.innerHTML='';
    for(const [label,test] of GROUPS){
      const list=bones.filter(b=>test(b.name)); if(!list.length) continue;
      const btn=document.createElement('button'); btn.className='pill'; btn.textContent=label+' ('+list.length+')';
      btn.onclick=()=>{ setMultiOn(true); multi=new Set(list); sel=list[0]; afterMultiChange(); };
      row.appendChild(btn);
    }
  }
  function setMultiOn(v){ multiOn=v; $('m3MultiOn').setAttribute('aria-pressed',v?'true':'false'); if(!v){ multi.clear(); } }
  function afterMultiChange(){ if(sel && !multi.has(sel) && multi.size) sel=[...multi][0]; renderBoneList(); attachGizmo(); showEditor(); }
  $('m3MultiOn').onclick=()=>{ setMultiOn(!multiOn); if(multiOn && sel) multi.add(sel); afterMultiChange(); };
  $('m3SelAll').onclick=()=>{ setMultiOn(true); multi=new Set(bones); if(!sel) sel=bones[0]||null; afterMultiChange(); };
  $('m3SelNone').onclick=()=>{ multi.clear(); afterMultiChange(); };
  $('m3Stag').addEventListener('input',function(){ $('m3StagN').textContent=this.value+'°'; });
  // ordered by the skeleton (parent before child) so Stagger ripples down a chain
  const orderedMulti=()=>bones.filter(b=>multi.has(b));
  function copyToSelected(srcMotion, srcCh){
    const stag=+$('m3Stag').value, list=orderedMulti();
    list.forEach((b,i)=>{
      const off=i*stag;
      if(srcMotion){ Object.assign(b,{motion:srcMotion.motion, amp:srcMotion.amp, freq:srcMotion.freq, axis:srcMotion.axis, wave:srcMotion.wave,
        phase:srcMotion.phase+off*Math.PI/180}); }
      b.ch=srcCh.map(c=>({...c, phase:((c.phase||0)+off)%360}));
    });
    renderBoneList(); renderChans3D();
    B.status('Copied to '+list.length+' bones'+(stag?' with a '+stag+'° stagger.':'.'));
  }
  $('m3CopySel').onclick=()=>{ if(!sel||multi.size<2) return;
    copyToSelected({motion:sel.motion, amp:sel.amp, freq:sel.freq, axis:sel.axis, wave:sel.wave, phase:sel.phase}, sel.ch); };

  /* hooks for the shared Moves Library (lives in the 2D script) */
  Object.assign(window.RS3D,{
    capture:()=>sel?{ch:sel.ch.map(c=>({...c}))}:null,
    apply:(chs,name)=>{
      if(!sel){ return false; }
      if(multi.size>1){
        const stag=+$('m3Stag').value;
        orderedMulti().forEach((b,i)=>chs.forEach(c=>b.ch.push({...c, phase:((c.phase||0)+i*stag)%360})));
      } else chs.forEach(c=>sel.ch.push({...c}));
      renderBoneList(); renderChans3D(); return true;
    },
    selCount:()=>multi.size>1?multi.size:(sel?1:0)
  });

  /* ---------- bone dots ---------- */
  function updateDots(){
    const n=bones.length;
    if(!dotGeo.attributes.position || dotGeo.attributes.position.count!==n){
      dotGeo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(n*3),3));
      dotGeo.setAttribute('color',new THREE.BufferAttribute(new Float32Array(n*3),3));
    }
    const P=dotGeo.attributes.position, C=dotGeo.attributes.color;
    bones.forEach((b,i)=>{
      b.obj.getWorldPosition(_v); P.setXYZ(i,_v.x,_v.y,_v.z);
      if(b===sel) C.setXYZ(i,1,.55,.24); else if(multi.has(b)) C.setXYZ(i,.5,.85,.45); else if(b.motion!=='none'||b.ch.length) C.setXYZ(i,.43,.66,.77); else C.setXYZ(i,1,1,1);
    });
    P.needsUpdate=true; C.needsUpdate=true;
  }

  /* ---------- panel buttons ---------- */
  $('m3Load').onclick=()=>$('m3File').click();
  $('m3File').onchange=e=>{ const f=e.target.files?.[0]; if(f) loadFile(f); e.target.value=''; };
  $('m3Demo').onclick=()=>{ buildDemo(); IDB.put('model',{demo:true}).catch(()=>{}); IDB.put('settings',null).catch(()=>{}); };
  $('m3Frame').onclick=frameCamera;
  $('m3Markers').onclick=function(){ showDots=!showDots; this.setAttribute('aria-pressed',showDots?'true':'false'); };
  window.addEventListener('rs-mode', ()=>attachGizmo());
  window.addEventListener('rs-playedit', ()=>attachGizmo());

  /* ---------- v2.9: materials sent from 🪨 Textures ----------
     floor plane · whole model · one part (tap it). Kept on this device in IndexedDB ('materials').
     Textures are capped to what the GPU can hold (max 4096 here) so phones stay smooth. */
  const MAT_CAP=Math.min(4096, renderer.capabilities.maxTextureSize||4096);
  const mats={floor:null, model:null, parts:[]};
  let skyS=null, skyMesh=null, skyEnv=null;          // v2.9.2: 🌅 sky (see below)          // rec: {name,glY,repeat,thumb,maps:{base..ao canvases},mat}
  let floorSize=6, matSaveT=0, picking=null;
  // (160×160 squares so moving water can raise real waves on it)
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(1,1,160,160), new THREE.MeshStandardMaterial({color:0x777777}));
  floor.rotation.x=-Math.PI/2; floor.visible=false; floor.renderOrder=-1; scene.add(floor);

  const capCanvas=c=>{
    if(c.width<=MAT_CAP) return c;
    const o=document.createElement('canvas'); o.width=o.height=MAT_CAP;
    const x=o.getContext('2d'); x.imageSmoothingQuality='high'; x.drawImage(c,0,0,MAT_CAP,MAT_CAP); return o;
  };
  function makeMat(rec){
    const tex=(c,srgb)=>{ const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(rec.repeat,rec.repeat);
      t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy()); if(srgb) t.colorSpace=THREE.SRGBColorSpace; return t; };
    const m=new THREE.MeshStandardMaterial({
      map:tex(rec.maps.base,true), normalMap:tex(rec.maps.normal), roughnessMap:tex(rec.maps.rough), aoMap:tex(rec.maps.ao),
      roughness:1, metalness:0, aoMapIntensity:1
    });
    m.normalScale.set(1, rec.glY?1:-1);          // three.js reads OpenGL normals; DirectX ones get their green flipped
    // v2.9.1: 🌊 water moves live (its normal map holds only the ripples; the waves are worked out each frame)
    if(rec.water && window.RSWater){
      try{ rec.waterCtl=window.RSWater.patch(THREE, m, rec.water, m.normalMap, {displace:rec===mats.floor||rec._isFloor?waterDisp(rec):0});
        m.normalScale.set(1,1); }      // (the water shader handles the normal's direction itself)
      catch(e){ console.warn('water',e); rec.waterCtl=null; }
    }
    rec.mat=m; return m;
  }
  // how high the floor's waves rise: a share of one tile's width (metres)
  const waterDisp=rec=>0.09*floorSize/Math.max(1,rec.repeat);
  function freeMat(rec){ if(!rec||!rec.mat) return; rec.waterCtl?.dispose(); rec.waterCtl=null; ['map','normalMap','roughnessMap','aoMap'].forEach(k=>rec.mat[k]?.dispose()); rec.mat.dispose(); rec.mat=null; }
  function setRepeat(rec,r){ rec.repeat=r; if(rec.mat) ['map','normalMap','roughnessMap','aoMap'].forEach(k=>rec.mat[k]?.repeat.set(r,r));
    if(rec.waterCtl && rec===mats.floor) rec.waterCtl.uniforms.uWDisp.value=waterDisp(rec); }

  // every mesh of the model in a fixed order, so a part can be found again after a reload
  const modelMeshes=()=>{ const a=[]; model?.traverse(o=>{ if(o.isMesh) a.push(o); }); return a; };
  const partLabel=o=>{ let n=o.name, p=o.parent; while(!n && p){ n=p.name; p=p.parent; } return prettyName(n||'part'); };
  function paintModel(){
    if(!model) return;
    const meshes=modelMeshes();
    meshes.forEach((o,i)=>{
      if(!o.userData.origMat) o.userData.origMat=o.material;
      const part=mats.parts.find(p=>p.key===i);
      o.material = part?.mat || mats.model?.mat || o.userData.origMat;
    });
  }
  function refreshFloor(){
    floor.visible=!!mats.floor;
    if(mats.floor){ floor.material=mats.floor.mat; floor.scale.set(floorSize,floorSize,1); }
    $('m3FloorBox').style.display=mats.floor?'block':'none';
    if(mats.floor){ $('m3FloorRep').value=mats.floor.repeat; $('m3FloorRepN').textContent=mats.floor.repeat+'×'; }
    $('m3FloorSize').value=floorSize; $('m3FloorSizeN').textContent=floorSize+' m';
  }
  function renderMatList(){
    const list=$('m3MatList'); list.innerHTML='';
    const rows=[];
    if(mats.floor) rows.push(['Floor',mats.floor,()=>{ freeMat(mats.floor); mats.floor=null; }]);
    if(mats.model) rows.push(['Whole model',mats.model,()=>{ freeMat(mats.model); mats.model=null; }]);
    mats.parts.forEach(p=>rows.push(['Part: '+p.label,p,()=>{ freeMat(p); mats.parts=mats.parts.filter(q=>q!==p); }]));
    if(skyS) rows.push(['🌅 Sky',{name:skyS.name,thumb:''},()=>{ setSky(null); }]);
    $('m3MatCount').textContent=rows.length?rows.length+' on':'none';
    rows.forEach(([lbl,rec,del])=>{
      const r=document.createElement('div'); r.className='matrow';
      r.innerHTML='<img alt=""><span></span><button>Remove</button>';
      r.querySelector('img').src=rec.thumb||''; r.querySelector('span').textContent=(rec.water?'🌊 ':'')+lbl+' · '+rec.name;
      r.querySelector('button').onclick=()=>{ del(); paintModel(); refreshFloor(); renderMatList(); saveMatsSoon(); };
      list.appendChild(r);
    });
  }
  function addMat(target, rec, key, label){
    if(rec.maps.base.width>MAT_CAP) rec.blobs=null;
    rec.maps=Object.fromEntries(Object.entries(rec.maps).map(([k,c])=>[k,capCanvas(c)]));
    rec._isFloor=(target==='floor');
    makeMat(rec);
    if(target==='floor'){ freeMat(mats.floor); mats.floor=rec; }
    else if(target==='model'){ freeMat(mats.model); mats.model=rec; }
    else { const old=mats.parts.find(p=>p.key===key); if(old){ freeMat(old); mats.parts=mats.parts.filter(p=>p!==old); }
      rec.key=key; rec.label=label; rec.modelName=$('m3Name').textContent; mats.parts.push(rec); }
    paintModel(); refreshFloor(); renderMatList();
  }

  // tap-a-part mode (shows the bar at the bottom of the stage)
  const _pray=new THREE.Raycaster(), _pndc=new THREE.Vector2();
  function pickPart(cb){
    picking=cb; $('pickTxt').textContent='Tap the part that should get this material'; $('pickBar').classList.add('show');
  }
  function endPick(){ picking=null; $('pickBar').classList.remove('show'); }
  $('pickCancel').onclick=()=>{ endPick(); B.status('Material not applied.'); };
  canvas.addEventListener('pointerup', e=>{
    if(!picking || !model) return;
    if(Math.abs(e.clientX-downX)+Math.abs(e.clientY-downY)>8) return;      // a drag still orbits
    const r=canvas.getBoundingClientRect();
    _pndc.set((e.clientX-r.left)/r.width*2-1, -(e.clientY-r.top)/r.height*2+1);
    _pray.setFromCamera(_pndc,camera);
    const hit=_pray.intersectObjects(modelMeshes(),false)[0];
    if(!hit){ B.status('Missed — tap right on the model.'); return; }
    const cb=picking; endPick(); cb(hit.object);
  });

  // apply a material from 🪨 Textures. req: {maps, target:'floor'|'model'|'part', repeat, info:{name,glY,thumb}}
  function applyMaterial(req){
    const rec={name:req.info.name, glY:req.info.glY, thumb:req.info.thumb, repeat:req.repeat||1, maps:req.maps, water:req.info.water||null};
    if(req.target==='part'){
      if(!model){ B.status('Load a model first.'); return; }
      pickPart(o=>{
        const key=modelMeshes().indexOf(o), label=partLabel(o);
        addMat('part',rec,key,label); saveMatsSoon();
        window.RS_toast?.('“'+rec.name+'” → '+label);
      });
      return;
    }
    addMat(req.target,rec); saveMatsSoon();
  }

  // saving (PNG blobs) + restoring
  const toBlob=c=>new Promise(res=>c.toBlob(res,'image/png'));
  async function packRec(rec){
    if(!rec.blobs){                                  // encode each material's PNGs once, then reuse
      const maps={}; for(const k of ['base','normal','rough','ao']) maps[k]=await toBlob(rec.maps[k]);
      rec.blobs=maps;
    }
    return {name:rec.name, glY:rec.glY, thumb:rec.thumb, repeat:rec.repeat, key:rec.key, label:rec.label, modelName:rec.modelName, maps:rec.blobs, water:rec.water||null};
  }
  async function unpackRec(d){
    const maps={};
    for(const k of ['base','normal','rough','ao']){
      const bm=await createImageBitmap(d.maps[k]), c=document.createElement('canvas');
      c.width=bm.width; c.height=bm.height; c.getContext('2d').drawImage(bm,0,0); bm.close?.(); maps[k]=c;
    }
    return {name:d.name, glY:d.glY, thumb:d.thumb, repeat:d.repeat||1, key:d.key, label:d.label, modelName:d.modelName, maps, blobs:d.maps, water:d.water||null};
  }
  function saveMatsSoon(){
    clearTimeout(matSaveT);
    matSaveT=setTimeout(async()=>{
      try{
        await IDB.put('materials',{
          floor:mats.floor?await packRec(mats.floor):null, floorSize,
          model:mats.model?await packRec(mats.model):null,
          parts:await Promise.all(mats.parts.map(packRec))
        });
      }catch(e){ console.warn('materials not saved',e); }
    },400);
  }
  async function restoreMats(){
    try{
      const d=await IDB.get('materials'); if(!d) return;
      floorSize=d.floorSize||6;
      if(d.floor) addMat('floor',await unpackRec(d.floor));
      if(d.model) addMat('model',await unpackRec(d.model));
      for(const p of d.parts||[]){ const r=await unpackRec(p); addMat('part',r,r.key,r.label); mats.parts[mats.parts.length-1].modelName=r.modelName; }
    }catch(e){ console.warn('materials not restored',e); }
    refreshFloor(); renderMatList();
  }
  // a different model: parts belonged to the old one, so they go; floor and whole-model stay
  function onModelChanged(){
    const nm=$('m3Name').textContent;
    const keep=mats.parts.filter(p=>p.modelName===nm);
    mats.parts.filter(p=>!keep.includes(p)).forEach(freeMat);
    if(keep.length!==mats.parts.length){ mats.parts=keep; saveMatsSoon(); }
    paintModel(); renderMatList();
  }
  $('m3FloorRep').oninput=function(){ if(!mats.floor) return; setRepeat(mats.floor,+this.value); $('m3FloorRepN').textContent=this.value+'×'; };
  $('m3FloorRep').onchange=saveMatsSoon;
  $('m3FloorSize').oninput=function(){ floorSize=+this.value; refreshFloor(); if(mats.floor?.waterCtl) mats.floor.waterCtl.uniforms.uWDisp.value=waterDisp(mats.floor); };
  $('m3FloorSize').onchange=saveMatsSoon;

  /* ---------- v2.9.2: 🌅 sky around the model (from 🪨 Textures → Sky; js/sky.js) ----------
     A box round the camera whose shader paints GDM's procedural sky. With 💡 on, the sky's sun/moon and
     sky light also light the model (GDM's own light values), and moving water reflects the sky. */
  const LIGHTS0={hemiSky:hemi.color.clone(), hemiGround:hemi.groundColor.clone(), hemiI:hemi.intensity,
    keyC:key.color.clone(), keyI:key.intensity, keyP:key.position.clone(), rimI:rim.intensity};
  function makeSkyMesh(){
    const U={}; ['uZenith','uHorizon','uGlow','uSun','uSunDir','uMoonDir','uCloudLit','uCloudShade'].forEach(k=>U[k]={value:new THREE.Vector3()});
    ['uGlowAmount','uStars','uMoon','uCloud','uStorm','uAurora','uBands','uFlash','uPh','uLoop','uCloudSpeed','uSunSize','uSeed'].forEach(k=>U[k]={value:0});
    const mat=new THREE.ShaderMaterial({name:'LivingSceneSky', uniforms:U, side:THREE.BackSide, depthTest:false, depthWrite:false, toneMapped:false,
      vertexShader:'varying vec3 vDir; void main(){ vDir=position; vec4 at=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0); gl_Position=at.xyww; }',
      fragmentShader:'#include <common>\n'+window.RSSky.GLSL+'\nvarying vec3 vDir; void main(){ vec3 c=skyColor(vDir); c=c*1.25; c=(c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); gl_FragColor=vec4(clamp(c,0.0,1.0),1.0);\n#include <colorspace_fragment>\n}'});
    const m=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),mat);
    m.frustumCulled=false; m.renderOrder=-1e9; m.name='sky';
    return m;
  }
  function setSky(S){
    skyS=S?window.RSSky.clean(S):null;
    if(skyS && !skyMesh){ skyMesh=makeSkyMesh(); scene.add(skyMesh); }
    if(skyMesh) skyMesh.visible=!!skyS;
    if(!skyS || !skyS.lightModel) restoreLights();
    renderMatList(); saveSkySoon();
  }
  function restoreLights(){
    hemi.color.copy(LIGHTS0.hemiSky); hemi.groundColor.copy(LIGHTS0.hemiGround); hemi.intensity=LIGHTS0.hemiI;
    key.color.copy(LIGHTS0.keyC); key.intensity=LIGHTS0.keyI; key.position.copy(LIGHTS0.keyP); rim.intensity=LIGHTS0.rimI;
  }
  const v3=(u,a)=>u.value.set(a[0],a[1],a[2]);
  function updateSky(now){
    if(!skyS || !skyMesh) return;
    const E=skyEnv=window.RSSky.env(skyS, now/1000), u=window.RSSky.uniforms(skyS,E), U=skyMesh.material.uniforms;
    for(const k in u){ if(!U[k]) continue; if(Array.isArray(u[k])) v3(U[k],u[k]); else U[k].value=u[k]; }
    if(skyS.lightModel){
      // GDM's light values, scaled to this stage's (its daylight = this stage's normal light)
      hemi.color.setRGB(...E.hemiSky); hemi.groundColor.setRGB(...E.hemiGround); hemi.intensity=E.hemiIntensity*(LIGHTS0.hemiI/1.7);
      key.color.setRGB(...E.keyColour); key.intensity=E.keyIntensity*(LIGHTS0.keyI/1.5);
      key.position.set(E.keyDir[0]*6, E.keyDir[1]*6, E.keyDir[2]*6);
      rim.intensity=LIGHTS0.rimI*(0.3+0.7*(1-E.night));
    }
    for(const r of [mats.floor, mats.model, ...mats.parts]) if(r?.waterCtl) r.waterCtl.uniforms.uWSky.value.setRGB(...E.seaSky);
  }
  let skySaveT=0;
  function saveSkySoon(){ clearTimeout(skySaveT); skySaveT=setTimeout(()=>IDB.put('sky',skyS).catch(()=>{}),300); }

  /* ---------- render loop ---------- */
  let lastT=performance.now();
  function tick(now){
    requestAnimationFrame(tick);
    const dt=Math.min(0.05,(now-lastT)/1000); lastT=now;
    if(B.kind()!=='3d') return;                       // 2D stage active: 3D sleeps
    if(window.RS_exporting) return;                   // v2.8: the exporter renders frames itself
    if(window.RS_ws==='tex') return;                  // v2.9: 🪨 Textures is open, 3D sleeps
    fitRenderer();
    stepScene(now, dt, B.time(), B.mode()==='play', false);
  }
  /* v2.8: pose the model for one moment and draw it. exporting=true hides every editing helper. */
  function stepScene(now, dt, t, playing, exporting){
    const G=B.G(), testT=now/1000*1.7*G.speed;
    // v2.9.1: moving water runs on the clock (exports step it frame by frame, so loops line up)
    for(const r of [mats.floor, mats.model, ...mats.parts]) r?.waterCtl?.set(now/1000);
    updateSky(now);                                    // 🌅
    if(model){
      // 1) base pose: rest pose, or the saved-pose loop while playing
      if(playing && poses.length>=2) applyPoseLoop(t);
      else for(const b of bones){ b.obj.quaternion.copy(b.rest.q); b.obj.position.copy(b.rest.p); b.obj.scale.copy(b.rest.s); }
      // 2) built-in animation clip (overrides the bones it animates)
      if(playing && mixer && clipIdx>=0) mixer.update(dt*G.speed);
      // 3) per-bone motions on top
      for(const b of bones){
        const on = playing || b.test>now || (live3d && (b===sel || multi.has(b)));           // Live preview keeps the selected bone moving
        if(!on || (tc.dragging && b===sel)) continue;            // don't animate the bone you're dragging
        if(b.motion!=='none') applyMotion(b, playing?t:testT, G.intensity);
        if(b.ch.length) applyChannels(b, playing?t:testT, G.intensity);
      }
      // 4) whole-figure Actions + Global size / position / orientation / mirror
      const A=B.action(), S=G.size;
      actionRoot.position.set(A.x*modelH*S, -A.y*modelH*S - G.voffset*modelH*1.2, 0);
      actionRoot.scale.set(A.sx*S*(G.flipH?-1:1), A.sy*S, A.sx*S);
      actionRoot.rotation.y=A.yaw + G.rotation*Math.PI/180;
      spinPivot.rotation.z=-A.rot;
      shadow.position.set(actionRoot.position.x, 0.002 - G.voffset*modelH*1.2, 0);
      floor.position.set(0, -G.voffset*modelH*1.2, 0);           // v2.9: floor follows the figure's ground
      const lift=Math.max(0,-A.y*3);
      shadow.scale.setScalar(Math.max(0.2,(modelW*1.6+0.2)*S*(1-Math.min(0.6,lift))));
      shadow.material.opacity=1-Math.min(0.7,lift);
    }
    const showRig=!exporting && !!model && showDots && (!playing || B.canEdit());   // 🦴 keeps dots visible in Play
    dots.visible=showRig; if(skelHelper) skelHelper.visible=showRig;
    if(showRig) updateDots();
    if(exporting){ rg.visible=false; tc.visible=false; } else { updateRangeGizmo(); tc.visible=true; }
    controls.update();
    renderer.render(scene,camera);
  }
  /* hooks for the exporter (js/export.js) */
  Object.assign(window.RS3D,{
    canvas:()=>renderer.domElement,
    renderAt:(t,dt,now,transparent)=>{
      fitRenderer();
      shadow.visible=!transparent;                  // no floor to sit on in a see-through export
      const fv=floor.visible, sv=skyMesh?.visible; if(transparent){ floor.visible=false; if(skyMesh) skyMesh.visible=false; }
      stepScene(now, dt, t, true, true);
      shadow.visible=true; floor.visible=fv; if(skyMesh) skyMesh.visible=!!sv;
      return renderer.domElement;
    },
    // repeat lengths (seconds) of everything that moves, for the loop helper
    loopPeriods:()=>{
      const G=B.G(), sp=Math.max(0.05,G.speed), P=[], w2p=w=>w>0?2*Math.PI/w:0;
      for(const b of bones){
        if(b.motion!=='none' && b.motion!=='shake'){
          const w=1.7*sp*(b.freq||1); P.push(b.motion==='spin'?2*Math.PI/(w*Math.max(0.05,0.8*b.amp*G.intensity)):w2p(w));
        }
        for(const c of b.ch) if(c.speed) P.push(w2p(1.7*sp*c.speed));
      }
      if(poses.length>=2) P.push(poses.length*poseDur/sp);
      if(mixer && clipIdx>=0 && clips[clipIdx]) P.push(clips[clipIdx].duration/sp);
      for(const r of [mats.floor, mats.model, ...mats.parts]) if(r?.waterCtl?.loop) P.push(r.waterCtl.loop);   // 🌊
      if(skyS) P.push(skyS.dayCycle?skyS.cycleSeconds:skyS.loopSeconds);                                         // 🌅
      return P.filter(p=>p>0.05);
    },
    hasModel:()=>!!model,
    applyMaterial, pickPart, onModelChanged, setSky
  });
  requestAnimationFrame(tick);

  // last model + its setup (or the demo figure), then saved materials, then anything sent while 3D was starting
  restoreSaved().then(restoreMats).then(async()=>{
    try{ const s=await IDB.get('sky'); if(s) setSky(s); }catch(e){}
    if(window.RS3D_pendingSky){ setSky(window.RS3D_pendingSky); window.RS3D_pendingSky=null; }
    matsReady=true;
    const q=window.RS3D_pending||[]; window.RS3D_pending=[];
    q.forEach(applyMaterial);
  });
}
