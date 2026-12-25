import { POSES } from "./motion.js";

// Original HTML model geometry, organized as a reusable scene with two independent bell anchors.
export function createBasicModel(THREE, scene) {
  const radians = Math.PI / 180;
  const linearColor = color => new THREE.Color(color).convertSRGBToLinear();
  const standard = (color, roughness = .7, options = {}) =>
    new THREE.MeshStandardMaterial({ color:linearColor(color), roughness, envMapIntensity:.42, ...options });
  const physical = (color, options) => new THREE.MeshPhysicalMaterial({ color:linearColor(color), envMapIntensity:.65, ...options });
  const skin = physical(0xd2a18a, { roughness: .62 });
  const knit = standard(0xe3e4df, .88);
  const pants = standard(0x334151, .8);
  const shoe = standard(0x25272b, .45);
  const hair = standard(0x33231c, .65, { side: THREE.DoubleSide });
  const lip = standard(0xc17a73, .5);
  const iris = standard(0x493729, .3);
  const eyeWhite = standard(0xf7f4f0, .25);
  const brass = physical(0xdab05b, { metalness: .9, roughness: .22, clearcoat: .3, clearcoatRoughness: .24 });
  const brassIn = standard(0xb18a40, .34, { metalness: .8 });
  const grip = standard(0x222125, .55);
  const felt = standard(0x252529, .95);
  const velvet = standard(0x631d35, .92);
  velvet.side = THREE.DoubleSide;
  const foam = standard(0x322f34, .95);
  const materials = [skin, knit, pants, shoe, hair, lip, iris, eyeWhite, brass, brassIn, grip, felt, velvet, foam];
  const add = (parent, geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const cyl = (r1, r2, h, n = 28) => new THREE.CylinderGeometry(r1, r2, h, n);
  const sph = (r, w = 28, h = 20) => new THREE.SphereGeometry(r, w, h);
  const up = new THREE.Vector3(0, 1, 0);
  function segment(parent, start, end, r1, r2, material) {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const direction = b.clone().sub(a);
    const cylinder = add(parent, cyl(r2, r1, direction.length(), 16), material);
    cylinder.position.copy(a).addScaledVector(direction, .5);
    cylinder.quaternion.setFromUnitVectors(up, direction.normalize());
    add(parent, sph(r2, 16, 12), material, ...end);
  }

  const table = new THREE.Group();
  let tableProp = null;
  let tablePropHeight = 1;
  let tableSurfaceY = 0;
  const body = new THREE.Group();
  scene.add(table, body);
  const skirtGeometry = (w, h, folds) => {
    const g = new THREE.PlaneGeometry(w, h, Math.round(w * 64), 8);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), t = (h / 2 - y) / h;
      p.setZ(i, Math.sin(x / w * Math.PI * folds) * .012 * (.3 + t));
    }
    g.computeVertexNormals();
    return g;
  };
  function buildTable(top) {
    for (const child of [...table.children]) {
      if (child === tableProp) continue;
      table.remove(child);
      child.geometry.dispose();
    }
    tableSurfaceY = top + .01;
    add(table, new THREE.BoxGeometry(1.5, .05, .62), foam, 0, top - .025, 0);
    add(table, new THREE.BoxGeometry(1.52, .012, .64), velvet, 0, top + .004, 0);
    add(table, skirtGeometry(1.52, top, 9), velvet, 0, top / 2, .322);
    add(table, skirtGeometry(1.52, top, 9), velvet, 0, top / 2, -.322).rotation.y = Math.PI;
    for (const s of [-1, 1]) {
      add(table, skirtGeometry(.64, top, 4), velvet, .762 * s, top / 2, 0).rotation.y = s * Math.PI / 2;
    }
    add(table, new THREE.BoxGeometry(1.53, .012, .65), velvet, 0, .006, 0);
    if (tableProp) {
      tableProp.scale.y = tableSurfaceY / tablePropHeight;
      for (const child of table.children) if (child !== tableProp) child.visible = false;
    }
  }

  function useTable(root) {
    root.updateMatrixWorld(true);
    const height = new THREE.Box3().setFromObject(root).max.y;
    if (!Number.isFinite(height) || height <= 0) throw new Error('Invalid table dimensions');
    tableProp = root;
    tablePropHeight = height;
    tableProp.scale.y = tableSurfaceY / height;
    table.add(tableProp);
    for (const child of table.children) if (child !== tableProp) child.visible = false;
  }

  function useBells(root) {
    for (const side of ['L','R']) {
      const bell = arms[side].bell;
      for (const child of bell.children) child.visible = false;
      bell.add(root.clone(true));
    }
  }

  // Same normalized body proportions as the prototype.
  const torsoProfile = [[.001,.9],[.14,.91],[.165,.98],[.158,1.06],[.138,1.15],[.145,1.24],[.165,1.33],[.172,1.41],[.168,1.46],[.14,1.5],[.09,1.535],[.05,1.55],[.001,1.552]];
  const lathe = (profile, detail = 48) => new THREE.LatheGeometry(profile.map(v => new THREE.Vector2(...v)), detail);
  add(body, lathe(torsoProfile), knit).scale.set(1,1,.62);
  add(body, lathe([[.001,.84],[.12,.85],[.158,.9],[.166,.97],[.16,1.03],[.001,1.04]]), pants).scale.set(1,1,.66);
  add(body, new THREE.TorusGeometry(.052,.012,10,32), knit, 0,1.548,0).rotation.x = Math.PI / 2;
  add(body, cyl(.044,.05,.12), skin, 0,1.6,.005);
  for (const x of [-.085,.085]) {
    segment(body, [x,.9,0], [x*1.05,.5,.01], .078,.056,pants);
    segment(body, [x*1.05,.5,.01], [x*1.08,.09,-.005], .055,.04,pants);
    add(body,sph(.05),shoe,x*1.08,.04,.04).scale.set(.95,.7,2);
  }
  add(body,sph(.105,48,36),skin,0,1.73,.012).scale.set(.9,1.16,1);
  for (const s of [-1,1]) {
    add(body,sph(.022),skin,.095*s,1.725,0).scale.set(.5,1,.8);
    add(body,sph(.016),eyeWhite,.034*s,1.737,.1).scale.set(1,.78,.55);
    add(body,sph(.0098),iris,.034*s,1.737,.1055).scale.set(1,1,.5);
    add(body,cyl(.0035,.0035,.032,8),hair,.035*s,1.765,.107).rotation.z = Math.PI/2+.12*s;
  }
  add(body,sph(.014),skin,0,1.712,.11).scale.set(.8,1.25,.9);
  add(body,sph(.012),lip,0,1.676,.107).scale.set(1.5,.42,.6);
  add(body,new THREE.SphereGeometry(.118,48,24,0,Math.PI*2,0,1.25),hair,0,1.748,.005).scale.set(.95,1.08,1.04);
  add(body,new THREE.SphereGeometry(.124,48,24,130*radians,280*radians,.6,1.35),hair,0,1.735,0).scale.set(.98,1.12,1.02);
  add(body,new THREE.SphereGeometry(.121,32,16,52*radians,76*radians,.45,.72),hair,0,1.744,.012).scale.set(.96,1.1,1.02);

  // The open mouth is at local z = 0.074 + 0.131.
  function makeBell() {
    const group = new THREE.Group();
    add(group,cyl(.0125,.0125,.1),grip).rotation.x = Math.PI/2;
    add(group,sph(.0125),grip,0,0,-.05);
    add(group,cyl(.032,.034,.006,48),grip,0,0,.056).rotation.x = Math.PI/2;
    add(group,cyl(.006,.006,.016,12),grip,0,0,.066).rotation.x = Math.PI/2;
    const outer = [[.004,0],[.016,.002],[.026,.007],[.034,.016],[.038,.034],[.041,.055],[.046,.077],[.054,.095],[.064,.109],[.073,.12],[.078,.127],[.076,.131]];
    const inner = [[.072,.131],[.068,.124],[.059,.112],[.049,.097],[.041,.078],[.036,.056],[.033,.034],[.029,.018],[.02,.01],[.004,.008]];
    const outerGeometry = lathe(outer,64).rotateX(Math.PI/2);
    const innerGeometry = lathe(inner,64).rotateX(Math.PI/2);
    add(group,outerGeometry,brass,0,0,.074);
    add(group,innerGeometry,brassIn,0,0,.074);
    add(group,cyl(.0025,.0025,.08,8),grip,0,0,.12).rotation.x = Math.PI/2;
    add(group,sph(.012),felt,0,0,.165);
    return group;
  }
  function makeHand(wrist, s) {
    const center = [-s*.014,-.068,0], rr = .021;
    add(wrist,sph(.05),skin,s*.006,-.042,0).scale.set(.42,.95,.86);
    const fingers = new THREE.Group();
    wrist.add(fingers);
    for (const [z,r] of [[.028,.0094],[.0095,.0098],[-.0095,.0092],[-.027,.0082]]) {
      const points = [0,60,118,168].map(d => {
        const a = d*radians;
        return [center[0]-s*Math.sin(a)*(rr+r),center[1]-Math.cos(a)*(rr+r),z];
      });
      add(fingers,sph(r),skin,...points[0]);
      for (let i=0;i<3;i++) segment(fingers,points[i],points[i+1],r,r*.93,skin);
    }
    segment(wrist,[s*.012,-.03,.03],[-s*.006,-.05,.046],.012,.0105,skin);
    segment(wrist,[-s*.006,-.05,.046],[-s*.03,-.062,.042],.0105,.0095,skin);
    return {center, fingers};
  }
  function makeArm(side) {
    const s = side === "L" ? 1 : -1;
    const shoulder = new THREE.Group();
    shoulder.position.set(.19*s,1.47,0);
    body.add(shoulder);
    add(shoulder,sph(.056),knit).scale.set(1,.95,.9);
    add(shoulder,cyl(.05,.043,.3),knit,0,-.15,0);
    const elbow = new THREE.Group();
    elbow.position.y = -.3;
    shoulder.add(elbow);
    add(elbow,sph(.044),knit);
    add(elbow,cyl(.042,.033,.25),knit,0,-.125,0);
    add(elbow,new THREE.TorusGeometry(.033,.007,8,24),knit,0,-.25,0).rotation.x = Math.PI/2;
    const wrist = new THREE.Group();
    wrist.position.y = -.27;
    elbow.add(wrist);
    add(elbow,cyl(.026,.024,.04,20),skin,0,-.262,0);
    const {center,fingers} = makeHand(wrist,s);
    return {s,shoulder,elbow,wrist,bell:makeBell(), fingers, holdPos:new THREE.Vector3(...center), held:false};
  }
  const arms = { L:makeArm("L"), R:makeArm("R") };
  const bodyMeshes = [];
  body.traverse(o => { if (o.isMesh) bodyMeshes.push(o); });
  function apply(arm, pose) {
    arm.shoulder.rotation.set(pose.sx*radians, pose.sy*radians*-arm.s, pose.out*radians*arm.s, "YXZ");
    arm.elbow.rotation.set(pose.e*radians,0,0);
    arm.wrist.rotation.set(pose.wx*radians,pose.wy*radians*arm.s,(pose.wz||0)*radians*arm.s);
  }
  function attach(arm) {
    if (arm.bell.parent !== arm.wrist) arm.wrist.add(arm.bell);
    arm.bell.position.copy(arm.holdPos);
    arm.bell.rotation.set(0,0,0);
    arm.held=true;
  }
  const tableTransforms = {};
  function setTable() {
    const bounds = new THREE.Box3();
    for (const side of ["L","R"]) {
      const arm=arms[side];
      apply(arm, POSES.grab);
      attach(arm);
      scene.updateMatrixWorld(true);
      tableTransforms[side]=arm.bell.matrixWorld.clone();
      bounds.union(new THREE.Box3().setFromObject(arm.bell));
    }
    // Surface is tangent to the lowest visible portion of the laid bells.
    const top = bounds.min.y-.011;
    buildTable(top);
    table.position.z=(bounds.min.z+bounds.max.z)/2;
    for (const side of ["L", "R"]) {
      apply(arms[side],POSES.stand);
      putOnTable(side);
    }
  }
  function putOnTable(side) {
    const arm=arms[side];
    if (arm.bell.parent !== scene) scene.add(arm.bell);
    tableTransforms[side].decompose(arm.bell.position,arm.bell.quaternion,arm.bell.scale);
    arm.held=false;
  }
  function setPose(side, pose, held) {
    const arm=arms[side];
    apply(arm,pose);
    if (held && !arm.held) attach(arm);
    if (!held && arm.held) putOnTable(side);
  }
  function mouth(side) {
    return arms[side].bell.localToWorld(new THREE.Vector3(0,0,.205));
  }
  function sampleMouth(side, pose) {
    // Compute an exact forward-kinematics point without touching the live pose.
    const a=arms[side], shoulder=new THREE.Matrix4(), elbow=new THREE.Matrix4(), wrist=new THREE.Matrix4();
    const q=new THREE.Quaternion(), v=new THREE.Vector3(1,1,1);
    q.setFromEuler(new THREE.Euler(pose.sx*radians,pose.sy*radians*-a.s,pose.out*radians*a.s,"YXZ"));
    shoulder.compose(a.shoulder.position,q,v);
    q.setFromEuler(new THREE.Euler(pose.e*radians,0,0));
    elbow.compose(a.elbow.position,q,v);
    q.setFromEuler(new THREE.Euler(pose.wx*radians,pose.wy*radians*a.s,(pose.wz||0)*radians*a.s));
    wrist.compose(a.wrist.position,q,v);
    return new THREE.Vector3(0,0,.205).add(a.holdPos).applyMatrix4(wrist).applyMatrix4(elbow).applyMatrix4(shoulder).applyMatrix4(body.matrixWorld);
  }
  setTable();
  return {body, arms, bodyMeshes, table, materials, apply, attach, putOnTable, setPose, setTable, mouth, sampleMouth, useTable, useBells};
}
