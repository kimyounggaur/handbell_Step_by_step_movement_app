import { POSES, samplePose } from "./motion.js";
import { createBasicModel } from "./model.js";
import { loadProps } from "./props.js";
import { createHumanDriver } from "./human.js";

const SIDES = ["L", "R"];
const COLORS = {L:0x087f7d, R:0xa23c57};
const NAMES = {L:"연주자 왼손", R:"연주자 오른손"};
const VIEWS = {
  front:[0,.06,1], side:[1,.06,.12], diag:[.58,.1,.82]
};
let libraryPromise;
function loadScript(file) {
  return new Promise((resolve,reject) => {
    const script = document.createElement("script");
    // Works under a subdirectory and keeps classroom sessions independent of CDN availability.
    const vendorRoot = "../vendor/three/";
    script.src = new URL(vendorRoot+file,import.meta.url);
    script.onload=resolve;
    script.onerror=()=>reject(new Error("3D 파일을 읽지 못했습니다: "+file));
    document.head.append(script);
  });
}
function loadLibrary() {
  if (!libraryPromise) {
    libraryPromise=(async()=>{
      if (!globalThis.THREE) await loadScript("three.min.js");
      if (!globalThis.THREE.OrbitControls) await loadScript("OrbitControls.js");
      if (!globalThis.THREE.RoomEnvironment) await loadScript("RoomEnvironment.js");
      if (!globalThis.THREE.GLTFLoader) await loadScript("GLTFLoader.js");
      return globalThis.THREE;
    })().catch(error=>{libraryPromise=null;throw error;});
  }
  return libraryPromise;
}

function seededRandom() {
  let seed=129;
  return ()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
}
function createRoom(THREE, world) {
  const linearColor = color => new THREE.Color(color).convertSRGBToLinear();
  world.background=linearColor(0xe6ded2);
  world.fog=new THREE.Fog(world.background,6.8,15);
  const rand=seededRandom();
  const floorCanvas=document.createElement("canvas");
  floorCanvas.width=floorCanvas.height=512;
  const ctx=floorCanvas.getContext("2d");
  for(let i=0;i<8;i++){
    ctx.fillStyle=`hsl(${29+i%3*2},${33+i%2*5}%,${63+i%3*3}%)`;
    ctx.fillRect(0,i*64,512,64);
    ctx.strokeStyle="rgba(76,45,22,.11)";
    for(let k=0;k<12;k++){
      const y=i*64+4+rand()*56;
      ctx.beginPath();ctx.moveTo(0,y);
      ctx.bezierCurveTo(170,y+rand()*5-2,340,y+rand()*5-2,512,y);ctx.stroke();
    }
    ctx.fillStyle="rgba(70,43,20,.22)";
    ctx.fillRect(0,i*64,512,1);
    ctx.fillRect((i*173)%512,i*64,1,64);
  }
  const tex=new THREE.CanvasTexture(floorCanvas);
  tex.encoding=THREE.sRGBEncoding;
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.repeat.set(5,5);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(14,14),new THREE.MeshStandardMaterial({map:tex,roughness:.63,envMapIntensity:.16}));
  floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;world.add(floor);
  const wall=new THREE.Mesh(new THREE.PlaneGeometry(16,7),new THREE.MeshStandardMaterial({color:linearColor(0xe1d9cd),roughness:.9,envMapIntensity:.12}));
  wall.position.set(0,3.5,-2);wall.receiveShadow=true;world.add(wall);
  const baseboard=new THREE.Mesh(new THREE.BoxGeometry(16,.085,.025),new THREE.MeshStandardMaterial({color:linearColor(0xc1b4a5),roughness:.8,envMapIntensity:.12}));
  baseboard.position.set(0,.042,-1.98);world.add(baseboard);
  world.add(new THREE.HemisphereLight(0xffffff,linearColor(0x93816e),.62));
  const sun=new THREE.DirectionalLight(linearColor(0xfff2df),1.4);
  sun.position.set(2.5,4.2,3.2);sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);
  sun.shadow.bias=-.0004;sun.shadow.normalBias=.015;
  Object.assign(sun.shadow.camera,{left:-1.8,right:1.8,top:2.3,bottom:-1,near:.5,far:10});
  world.add(sun);
  const rim=new THREE.DirectionalLight(linearColor(0xdfe8ff),.65);
  rim.position.set(-2.2,2.4,-1.1);
  world.add(rim);
}
function createRenderer(THREE,canvas,quality) {
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false});
  renderer.outputEncoding=THREE.sRGBEncoding;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=.88;
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,quality));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  return renderer;
}

function createMarker(THREE,text,color) {
  const cv=document.createElement("canvas");cv.width=384;cv.height=100;
  const g=cv.getContext("2d");
  g.fillStyle="#fffdf8";
  g.beginPath();
  const x=5,y=5,w=374,h=90,r=22;
  g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);
  g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);
  g.arcTo(x,y,x+w,y,r);g.closePath();g.fill();
  g.strokeStyle="#"+color.toString(16).padStart(6,"0");g.lineWidth=5;g.stroke();
  g.font="600 42px sans-serif";g.fillStyle=g.strokeStyle;g.textAlign="center";g.textBaseline="middle";
  g.fillText(text,192,50);
  const map=new THREE.CanvasTexture(cv);map.encoding=THREE.sRGBEncoding;
  const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map,depthTest:false,depthWrite:false,toneMapped:false}));
  sprite.scale.set(.35,.091,1);
  sprite.renderOrder=20;
  return sprite;
}
function createTrajectory(THREE,side,model) {
  const color=new THREE.Color(COLORS[side]).convertSRGBToLinear();
  // Samples are the true bell mouth positions from the same FK transforms as the live arm.
  const points=Array.from({length:81},(_,i)=>model.sampleMouth(side,samplePose(7,i/80*1400)));
  const geometry=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),80,.0045,5,false);
  const line=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color,transparent:true,opacity:.86,depthTest:true,toneMapped:false}));
  const dotGeometry=new THREE.SphereGeometry(.018,16,10);
  const createDot=(size=1)=>{
    const m=new THREE.Mesh(dotGeometry,new THREE.MeshBasicMaterial({color,transparent:true,opacity:.95,depthTest:true,toneMapped:false}));
    m.scale.setScalar(size);
    return m;
  };
  const start=new THREE.Mesh(new THREE.SphereGeometry(.023,16,12),new THREE.MeshBasicMaterial({color,wireframe:true,toneMapped:false}));
  const end=new THREE.Mesh(new THREE.BoxGeometry(.033,.033,.033),new THREE.MeshBasicMaterial({color,toneMapped:false}));
  const current=createDot(1.25);
  start.position.copy(points[0]);end.position.copy(points.at(-1));
  const group=new THREE.Group();
  group.add(line,start,end,current);
  group.visible=false;
  return {group,line,start,end,current,points};
}
function disposeObject(root) {
  const geometries=new Set(), materials=new Set(), textures=new Set();
  root.traverse(o=>{
    if(o.geometry)geometries.add(o.geometry);
    for(const mat of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){
      materials.add(mat);
      for(const val of Object.values(mat)) if(val?.isTexture)textures.add(val);
    }
  });
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());
}

// Validate the optional model and construct detached rig corrections before any live mesh changes.
function prepareRig(THREE,gl) {
  const root=new THREE.Group();
  root.add(gl.scene);
  root.updateMatrixWorld(true);
  const bones={};
  let meshes=0;
  root.traverse(o=>{if(o.isBone)bones[o.name]=o;if(o.isMesh)meshes++;});
  const required=["Arm","ForeArm","Hand","HandMiddle1"];
  if(!meshes||SIDES.some(s=>required.some(n=>!bones[(s==="L"?"Left":"Right")+n]))) {
    throw new Error("필수 팔/손 뼈대 또는 인체 메시가 없습니다.");
  }
  const firstBox=new THREE.Box3().setFromObject(root);
  const height=firstBox.max.y-firstBox.min.y;
  if(!Number.isFinite(height)||height<.001)throw new Error("모델 크기를 확인할 수 없습니다.");
  root.scale.setScalar(1.86/height);
  root.updateMatrixWorld(true);
  const center=new THREE.Box3().setFromObject(root);
  root.position.set(-(center.min.x+center.max.x)/2,-center.min.y,-(center.min.z+center.max.z)/2);
  root.updateMatrixWorld(true);
  const wp=o=>o.getWorldPosition(new THREE.Vector3());
  if(wp(bones.LeftArm).x<wp(bones.RightArm).x){root.rotateY(Math.PI);root.updateMatrixWorld(true);}
  const mapping={};
  for(const side of SIDES){
    const s=side==="L"?1:-1;
    const name=side==="L"?"Left":"Right";
    const arm=bones[name+"Arm"], fore=bones[name+"ForeArm"], hand=bones[name+"Hand"], middle=bones[name+"HandMiddle1"];
    const pa=wp(arm),pf=wp(fore),ph=wp(hand),pm=wp(middle);
    const upper=pa.distanceTo(pf),lower=pf.distanceTo(ph);
    if(upper<.12||upper>.65||lower<.1||lower>.6)throw new Error("팔 관절 길이가 기준 범위와 맞지 않습니다.");
    const p=new THREE.Group(),e=new THREE.Group(),w=new THREE.Group();
    p.position.copy(pa);p.add(e);e.position.y=-upper;e.add(w);w.position.y=-lower;
    const d=pf.clone().sub(pa).normalize();
    const out=Math.asin(Math.max(-1,Math.min(1,s*d.x)));
    const sx=Math.abs(d.y)<.2&&Math.abs(d.z)<.2?0:Math.atan2(-d.z,-d.y);
    p.rotation.set(sx,0,out*s,"YXZ");p.updateMatrixWorld(true);
    const correction=[[p,arm],[e,fore],[w,hand]].map(([g,b])=>g.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(b.getWorldQuaternion(new THREE.Quaternion())));
    const holdPos=w.worldToLocal(ph.clone().lerp(pm,.75).add(new THREE.Vector3(0,-.03,0)));
    if(![holdPos.x,holdPos.y,holdPos.z].every(Number.isFinite)||holdPos.length()>.25)throw new Error("손잡이 기준점이 올바르지 않습니다.");
    // Additional named finger chains are optional. Their closing rotations are prepared
    // against the model's rest skeleton, never inferred from the current lesson state.
    const fingers=[];
    const curlAngles={Thumb:[8,22,30],Index:[62,72,48],Middle:[66,74,48],Ring:[70,74,46],Pinky:[74,72,44]};
    const down=new THREE.Vector3(0,-1,0);
    for(const [finger,angles] of Object.entries(curlAngles)){
      const chain=[1,2,3].map(i=>bones[name+"Hand"+finger+i]);
      if(chain.some(b=>!b))continue;
      const worldRest=chain.map(b=>b.getWorldQuaternion(new THREE.Quaternion()));
      let accumulated=new THREE.Quaternion();
      const curled=[];
      for(const [i,b] of chain.entries()){
        const next=bones[name+"Hand"+finger+(i+2)];
        const direction=next?wp(next).sub(wp(b)):wp(b).sub(wp(b.parent));
        const targetDown=finger==="Thumb"?down.clone().add(new THREE.Vector3(-s*.6,0,0)).normalize():down;
        const axis=direction.normalize().cross(targetDown);
        if(axis.lengthSq()>1e-8){
          axis.normalize().applyQuaternion(accumulated);
          accumulated.premultiply(new THREE.Quaternion().setFromAxisAngle(axis,angles[i]*Math.PI/180));
        }
        curled.push(accumulated.clone().multiply(worldRest[i]));
      }
      for(const [i,b] of chain.entries()){
        const parentWorld=i===0?b.parent.getWorldQuaternion(new THREE.Quaternion()):curled[i-1].clone();
        fingers.push({bone:b,open:b.quaternion.clone(),close:parentWorld.invert().multiply(curled[i])});
      }
    }
    mapping[side]={arm,fore,hand,pa,upper,lower,correction,holdPos,fingers};
  }
  root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;}});
  const human=createHumanDriver(THREE,gl,root);
  human?.finishMeshes();
  return {root,mapping,human};
}

export async function createScene({canvas,insetCanvas,onFailure=()=>{},onViewChange=()=>{},onModelStatus=()=>{},onNeedRender=()=>{},modelUrl=null}) {
  const THREE=await loadLibrary();
  const world=new THREE.Scene();
  const renderer=createRenderer(THREE,canvas,1.5);
  let insetContext=null, environmentTarget=null, disposed=false, contextLost=false;
  const camera=new THREE.PerspectiveCamera(34,1,.05,40);
  const closeCamera=new THREE.PerspectiveCamera(31,1,.01,12);
  createRoom(THREE,world);
  function buildEnvironment() {
    if (environmentTarget) {
      try { environmentTarget.dispose(); } catch {}
    }
    environmentTarget=null;
    world.environment=null;
    try {
      const generator=new THREE.PMREMGenerator(renderer);
      const environment=new THREE.RoomEnvironment();
      try {
        environmentTarget=generator.fromScene(environment,.04);
        world.environment=environmentTarget.texture;
      } finally {
        generator.dispose();
        disposeObject(environment);
      }
    } catch(error) { console.warn("환경 조명 사용 불가",error); }
  }
  buildEnvironment();
  const model=createBasicModel(THREE,world);
  const controls=new THREE.OrbitControls(camera,canvas);
  controls.enableDamping=true;controls.dampingFactor=.15;
  controls.enablePan=false;controls.minDistance=1.5;controls.maxDistance=9;
  controls.maxPolarAngle=Math.PI*.52;
  let view="diag", settingView=false, lastWidth=0,lastHeight=0, insetWidth=0,insetHeight=0;
  let renderDirty=true,lastDrawKey="";
  void loadProps(THREE,model,{isDisposed:()=>disposed,disposeObject,onChange:()=>{renderDirty=true;onNeedRender();}});
  let ratio=Math.min(devicePixelRatio||1,1.5),lastFrameTime=0,slowFrames=0,lowQuality=false;
  const marker={};
  let trajectories={};
  for(const side of SIDES) {
    marker[side]=createMarker(THREE,NAMES[side],COLORS[side]);world.add(marker[side]);
    trajectories[side]=createTrajectory(THREE,side,model);world.add(trajectories[side].group);
  }
  let activeRig=null,pendingRig=null,loadingSerial=0;
  const originalArm={};
  for(const side of SIDES) {
    const a=model.arms[side];
    originalArm[side]={pa:a.shoulder.position.clone(),upper:-a.elbow.position.y,lower:-a.wrist.position.y,holdPos:a.holdPos.clone()};
  }
  let status={kind:"basic",message:"기본 3D 모델"};
  function modelStatus(kind,message){status={kind,message};onModelStatus(status);}
  onModelStatus(status);
  function resetPaths() {
    for(const side of SIDES) {
      world.remove(trajectories[side].group);disposeObject(trajectories[side].group);
      trajectories[side]=createTrajectory(THREE,side,model);world.add(trajectories[side].group);
    }
  }
  function applyMapping(mapping) {
    for(const side of SIDES){
      const a=model.arms[side],m=mapping[side];
      model.putOnTable(side);
      a.shoulder.position.copy(m.pa);a.elbow.position.y=-m.upper;
      a.wrist.position.y=-m.lower;a.holdPos.copy(m.holdPos);
    }
    model.setTable();resetPaths();
  }
  function activateRig(rig) {
    const previous=activeRig;
    try{
      applyMapping(rig.mapping);
      world.add(rig.root);activeRig=rig;
      model.bodyMeshes.forEach(o=>o.visible=false);
      if(previous){world.remove(previous.root);disposeObject(previous.root);}
      renderDirty=true;
      onNeedRender();
      modelStatus("real","3D 연주자 모델");
    }catch(error){
      world.remove(rig.root);disposeObject(rig.root);
      activeRig=previous;
      applyMapping(previous?previous.mapping:originalArm);
      model.bodyMeshes.forEach(o=>o.visible=!previous);
      modelStatus("error","인체 정렬을 완료하지 못해 기존 모델을 유지합니다.");
    }
  }
  function retarget(state) {
    if(!activeRig)return;
    world.updateMatrixWorld(true);
    const q=new THREE.Quaternion(),parent=new THREE.Quaternion();
    for(const side of SIDES){
      const a=model.arms[side],r=activeRig.mapping[side],pose=state.arms[side].pose;
      activeRig.human?.lift(side,pose);
      for(const [i,g,b] of [[0,a.shoulder,r.arm],[1,a.elbow,r.fore],[2,a.wrist,r.hand]]){
        g.getWorldQuaternion(q).multiply(r.correction[i]);
        b.parent.getWorldQuaternion(parent);
        b.quaternion.copy(parent.invert().multiply(q));b.updateMatrixWorld(true);
      }
      if(activeRig.human)activeRig.human.pose(side,pose,a.held);
      else for(const f of r.fingers)f.bone.quaternion.copy(a.held?f.close:f.open);
    }
  }
  async function loadModel(url) {
    const serial=++loadingSerial;
    modelStatus("loading","추가 인체 모델을 확인하는 중");
    try{
      const gl=await new THREE.GLTFLoader().loadAsync(url);
      if(disposed||serial!==loadingSerial){disposeObject(gl.scene);return false;}
      let candidate;
      try {candidate=prepareRig(THREE,gl);} catch(error){disposeObject(gl.scene);throw error;}
      if(pendingRig)disposeObject(pendingRig.root);
      pendingRig=candidate;
      onNeedRender();
      modelStatus("pending","수업 준비 상태에서 인체 모델 변경");
      return true;
    }catch(error){
      if(!disposed&&serial===loadingSerial)modelStatus("error",activeRig?"추가 모델을 사용할 수 없어 현재 모델을 유지합니다.":"추가 모델을 사용할 수 없어 기본 모델로 수업을 계속합니다.");
      return false;
    }
  }

  function frameCamera(selected=view) {
    if(selected==="free")return;
    const direction=new THREE.Vector3(...VIEWS[selected]).normalize();
    controls.target.set(0,1.45,.30);
    const radians=camera.fov*Math.PI/180;
    const desiredHeight=Math.max(1.70,1.60/Math.max(.4,camera.aspect));
    const distance=desiredHeight/(2*Math.tan(radians/2));
    camera.position.copy(controls.target).addScaledVector(direction,distance);
    settingView=true;controls.update();settingView=false;
  }
  function setView(selected) {
    if(selected==="free"){view="free";onViewChange(view);return;}
    if(!Object.hasOwn(VIEWS,selected))return;
    view=selected;renderDirty=true;frameCamera(view);onViewChange(view);onNeedRender();
  }
  let interacting=false;
  controls.addEventListener("start",()=>{interacting=true;onNeedRender();});
  controls.addEventListener("end",()=>{interacting=false;onNeedRender();});
  controls.addEventListener("change",()=>{
    renderDirty=true;
    if(!settingView)onNeedRender();
    if(interacting&&!settingView&&view!=="free"){view="free";onViewChange(view);}
  });

  function resize() {
    if(disposed)return;
    const width=Math.max(1,Math.round(canvas.clientWidth||canvas.width||800));
    const height=Math.max(1,Math.round(canvas.clientHeight||canvas.height||480));
    if(width!==lastWidth||height!==lastHeight){
      lastWidth=width;lastHeight=height;renderDirty=true;
      renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();
      if(view!=="free")frameCamera(view);
    }
  }
  function closeView(side){
    if(!insetCanvas||insetCanvas.clientWidth===0||insetCanvas.clientHeight===0||lastWidth<=0||lastHeight<=0)return false;
    const ctx=insetContext||(insetContext=insetCanvas.getContext("2d"));
    if(!ctx)return false;
    const w=insetCanvas.clientWidth,h=insetCanvas.clientHeight;
    const fit=Math.min(1,lastWidth/w,lastHeight/h);
    const vw=Math.max(1,w*fit),vh=Math.max(1,h*fit);
    const currentRatio=renderer.getPixelRatio();
    const rw=Math.max(1,Math.min(canvas.width,Math.floor(vw*currentRatio)));
    const rh=Math.max(1,Math.min(canvas.height,Math.floor(vh*currentRatio)));
    if(insetWidth!==rw||insetHeight!==rh){
      insetWidth=rw;insetHeight=rh;
      insetCanvas.width=rw;insetCanvas.height=rh;
    }
    closeCamera.aspect=w/h;closeCamera.updateProjectionMatrix();
    const wrist=model.arms[side].wrist.getWorldPosition(new THREE.Vector3());
    const mouth=model.mouth(side);
    const target=wrist.clone().lerp(mouth,.5);
    const distance=Math.max(.66, .36/Math.max(.4,w/h));
    closeCamera.position.copy(target).add(new THREE.Vector3(side==="L"?1:-1,.26,.4).normalize().multiplyScalar(distance));
    closeCamera.lookAt(target);
    const oldVisibility=SIDES.map(s=>marker[s].visible);
    for(const s of SIDES)marker[s].visible=false;
    try {
      renderer.setScissorTest(true);
      renderer.setScissor(0,0,vw,vh);
      renderer.setViewport(0,0,vw,vh);
      renderer.render(world,closeCamera);
      ctx.drawImage(canvas,0,Math.max(0,canvas.height-rh),rw,rh,0,0,rw,rh);
    } finally {
      renderer.setScissorTest(false);
      renderer.setViewport(0,0,lastWidth,lastHeight);
      SIDES.forEach((s,i)=>marker[s].visible=oldVisibility[i]);
    }
    return true;
  }
  function showHand(state,side){return state.hand==="both"||state.hand===side;}
  function poseKey(arm) {
    const p=arm.pose;
    return `${arm.held?1:0},${p.sx},${p.out},${p.sy},${p.e},${p.wx},${p.wy},${p.wz||0}`;
  }
  function render(state,settings={}) {
    if(disposed||contextLost)return false;
    try{
      if(state.status==="ready"&&pendingRig){
        const candidate=pendingRig;pendingRig=null;activateRig(candidate);renderDirty=true;
      }
      resize();
      const controlsMoved=controls.update();
      const drawKey=`${state.current}|${state.hand}|${settings.trajectory?1:0}|${settings.wristFocus?1:0}|${poseKey(state.arms.L)}|${poseKey(state.arms.R)}|${insetCanvas?.clientWidth||0}|${insetCanvas?.clientHeight||0}|${ratio}`;
      if(!renderDirty&&drawKey===lastDrawKey)return Boolean(controlsMoved||interacting);
      renderDirty=false;lastDrawKey=drawKey;
      for(const side of SIDES){
        const a=state.arms[side];
        model.setPose(side,a.pose,a.held);
      }
      retarget(state);
      world.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      const cameraRight=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);
      const mouthCenters=Object.fromEntries(SIDES.map(s=>[s,model.mouth(s)]));
      const overlap=Math.abs(mouthCenters.L.clone().project(camera).x-mouthCenters.R.clone().project(camera).x)<.24;
      for(const side of SIDES){
        const selected=showHand(state,side);
        const mouth=mouthCenters[side];
        marker[side].visible=selected;
        marker[side].position.copy(mouth).addScaledVector(cameraRight,(side==="L"?1:-1)*(overlap?.20:.065));
        marker[side].position.y+=mouth.y>1.94?-.15:.13;
        const trajectory=trajectories[side];
        trajectory.group.visible=state.current===7&&selected&&settings.trajectory!==false;
        trajectory.current.position.copy(mouth);
      }
      const wantInset=state.current===5&&settings.wristFocus!==false;
      const renderedInset=wantInset?closeView(state.hand==="L"?"L":"R"):false;
      if(renderedInset){
        const prevAutoUpdate=renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate=false;
        try { renderer.render(world,camera); }
        finally { renderer.shadowMap.autoUpdate=prevAutoUpdate; }
      } else {
        renderer.render(world,camera);
      }
      const now=performance.now(),gap=lastFrameTime?now-lastFrameTime:0;
      lastFrameTime=now;
      if(state.status==="playing"&&gap>45&&gap<2000)slowFrames++;else slowFrames=Math.max(0,slowFrames-1);
      if(!lowQuality&&slowFrames>5){
        lowQuality=true;ratio=.65;renderer.setPixelRatio(ratio);renderDirty=true;
        renderer.shadowMap.enabled=false;renderer.setSize(lastWidth,lastHeight,false);
        insetWidth=insetHeight=0;
        if(status.kind==="basic"||status.kind==="real")onModelStatus({...status,message:status.message+" · 저사양 그래픽 모드"});
      }
      return Boolean(controlsMoved||interacting||renderDirty);
    }catch(error){
      contextLost=true;onFailure("rendererror",error);
      return false;
    }
  }
  function onLost(event){
    event.preventDefault();contextLost=true;environmentTarget=null;world.environment=null;onFailure("contextlost");
  }
  function onRestored(){
    contextLost=false;lastWidth=lastHeight=insetWidth=insetHeight=0;lastDrawKey="";lastFrameTime=0;renderDirty=true;
    buildEnvironment();
    onFailure("contextrestored");
  }
  canvas.addEventListener("webglcontextlost",onLost);
  canvas.addEventListener("webglcontextrestored",onRestored);
  resize();frameCamera("diag");
  if(modelUrl)void loadModel(modelUrl);
  return {
    render,setView,resize,loadModel,
    get modelStatus(){return status;},
    get view(){return view;},
    capture(){if(!disposed&&!contextLost)renderer.render(world,camera);return canvas.toDataURL("image/png");},
    diagnostics(){return {view,status,lowQuality,pixelRatio:ratio,model:activeRig?"real":"basic",attached:Object.fromEntries(SIDES.map(s=>[s,model.arms[s].held&&model.arms[s].bell.parent===model.arms[s].wrist])),bellMouth:Object.fromEntries(SIDES.map(s=>[s,model.mouth(s).toArray()]))};},
    dispose(){
      disposed=true;loadingSerial++;controls.dispose();
      canvas.removeEventListener("webglcontextlost",onLost);
      canvas.removeEventListener("webglcontextrestored",onRestored);
      if(pendingRig)disposeObject(pendingRig.root);
      disposeObject(world);environmentTarget?.dispose();
      renderer.dispose();
    }
  };
}
