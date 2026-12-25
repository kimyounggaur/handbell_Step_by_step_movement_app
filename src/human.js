// 실사 인체 모델(Handbell_Ringer.glb) 전용 보정.
// 모델 안에 들어 있는 handbellRig 데이터를 읽어 자세에 따라
//  1) 손가락을 벌림 → 쥐기로 접고  2) 니트 주름을 바꾸고  3) 팔을 들 때 쇄골을 올립니다.
// 데이터가 없는 모델에서는 null을 돌려주므로 기존 모델도 그대로 동작합니다.
const RAD = Math.PI / 180;
const SIDE_NAME = { L: 'Left', R: 'Right' };
const smooth = v => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };

// 가장 가까운 두 기준 자세만 섞습니다. 순위가 바뀌는 순간에도 값이 이어집니다.
export function clothWeights(pose, keys, scale) {
  const names = Object.keys(keys);
  const raw = names.map(name => {
    const key = keys[name];
    const d = ((pose.sx - key.sx) / scale.sx) ** 2 + ((pose.out - key.out) / scale.out) ** 2 + ((pose.e - key.e) / scale.e) ** 2;
    return 1 / Math.sqrt(d + .004);
  });
  const third = [...raw].sort((a, b) => b - a)[2] ?? 0;
  const cut = raw.map(v => Math.max(0, v - third));
  const sum = cut.reduce((a, b) => a + b, 0) + third * .5 || 1; // 세 자세의 가운데에서는 보정을 줄여 튀지 않게 합니다
  return Object.fromEntries(names.map((name, i) => [name, cut[i] / sum]));
}

export function createHumanDriver(THREE, gl, root) {
  const rig = gl.scene.userData?.handbellRig;
  if (!rig || rig.version !== 1) return null;
  const nodes = {};
  const meshes = [];
  root.traverse(o => {
    if (o.isBone) nodes[o.name] = o;
    if (o.isMesh) meshes.push(o);
  });
  const cloth = meshes.filter(m => rig.cloth.meshes.includes(m.name) && m.morphTargetDictionary);
  const quaternion = values => new THREE.Quaternion(...values);
  const sides = {};
  for (const side of ['L', 'R']) {
    const name = SIDE_NAME[side];
    const shoulder = nodes[name + 'Shoulder'], arm = nodes[name + 'Arm'];
    if (!shoulder || !arm) return null;
    const fingers = rig.fingers[name].map(f => ({ bone: nodes[f.bone], relaxed: quaternion(f.relaxed), grip: quaternion(f.grip) }));
    if (fingers.some(f => !f.bone)) return null;
    sides[side] = {
      s: side === 'L' ? 1 : -1, shoulder, arm, fingers,
      shoulderRest: shoulder.quaternion.clone(), armRest: arm.position.clone(),
      hand: meshes.find(m => m.morphTargetDictionary && rig.openMorph[side] in m.morphTargetDictionary),
    };
  }
  // 앱의 강한 주변광에서 피부와 니트의 입체감이 사라지지 않도록 반사광을 낮춥니다.
  const seenMaterials = new Set();
  for (const mesh of meshes) {
    const list = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const material of list) {
      if (seenMaterials.has(material)) continue;
      seenMaterials.add(material);
      material.envMapIntensity = material.name === 'Eye' ? .8 : .5;
      for (const map of [material.map, material.normalMap, material.roughnessMap]) if (map) map.anisotropy = 8;
      if (material.name === 'Hair') { material.alphaToCoverage = true; material.alphaTest = .3; }
      material.needsUpdate = true;
    }
  }
  const axis = new THREE.Vector3(), turn = new THREE.Quaternion(), parent = new THREE.Quaternion(), point = new THREE.Vector3();

  return {
    // 팔 뼈를 정렬하기 전에 호출합니다. 어깨 관절의 위치는 그대로 두고 쇄골만 올립니다.
    lift(side, pose) {
      const a = sides[side], c = rig.clavicle;
      a.shoulder.quaternion.copy(a.shoulderRest); a.arm.position.copy(a.armRest);
      a.shoulder.updateMatrixWorld(true);
      const degrees = c.liftDeg * Math.min(1, Math.max(0, (-pose.sx - c.fromDeg) / (c.toDeg - c.fromDeg)));
      if (degrees <= 0) return;
      a.arm.getWorldPosition(point);
      a.shoulder.parent.getWorldQuaternion(parent);
      axis.set(0, 0, 1).applyQuaternion(parent.invert());
      a.shoulder.quaternion.premultiply(turn.setFromAxisAngle(axis, a.s * degrees * RAD));
      a.shoulder.updateMatrixWorld(true);
      a.arm.position.copy(a.shoulder.worldToLocal(point));
    },
    // 손가락과 옷. 벨을 잡기 전에는 손이 벨에 가까워질수록 손가락이 반쯤 접힙니다.
    pose(side, pose, held) {
      const a = sides[side];
      const grip = held ? 1 : .55 * smooth(-pose.sx / 34);
      for (const f of a.fingers) f.bone.quaternion.copy(f.relaxed).slerp(f.grip, grip);
      if (a.hand) a.hand.morphTargetInfluences[a.hand.morphTargetDictionary[rig.openMorph[side]]] = 1 - grip;
      const weights = clothWeights(pose, rig.cloth.keys, rig.cloth.scale);
      for (const mesh of cloth) {
        for (const [key, value] of Object.entries(weights)) {
          const index = mesh.morphTargetDictionary[side + '_' + key];
          if (index !== undefined) mesh.morphTargetInfluences[index] = value;
        }
      }
    },
    finishMeshes() { for (const mesh of meshes) if (rig.noShadow.includes(mesh.name)) mesh.castShadow = false; },
  };
}
