import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { clothWeights } from '../src/human.js';
import { MOVEMENTS, POSES, samplePose } from '../src/motion.js';

const bytes = await readFile(new URL('../public/models/Handbell_Ringer.glb', import.meta.url));
const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
const rig = gltf.scenes[0].extras.handbellRig;
const joints = new Set(gltf.skins[0].joints.map(i => gltf.nodes[i].name));

test('앱이 찾는 팔·손 뼈대가 있고 메시와 이름이 겹치지 않는다', () => {
  for (const side of ['Left', 'Right']) {
    for (const name of ['Arm', 'ForeArm', 'Hand', 'HandMiddle1']) assert.ok(joints.has(side + name), side + name);
  }
  for (const node of gltf.nodes) if (node.mesh !== undefined) assert.ok(!joints.has(node.name), node.name);
});

test('손가락 자세 데이터의 뼈가 모두 있다', () => {
  for (const side of ['Left', 'Right']) {
    assert.equal(rig.fingers[side].length, 15);
    for (const finger of rig.fingers[side]) assert.ok(joints.has(finger.bone), finger.bone);
  }
});

test('기준 자세에서는 그 자세의 옷 주름이 거의 전부다', () => {
  for (const name of Object.keys(rig.cloth.keys).filter(k => k !== 'bind')) {
    assert.ok(clothWeights(POSES[name], rig.cloth.keys, rig.cloth.scale)[name] > .93, name);
  }
});

test('일곱 동작 내내 옷 주름이 끊기지 않고 이어진다', () => {
  let before = null;
  for (const movement of MOVEMENTS) {
    for (let t = 0; t <= movement.duration; t += 5) {
      const weights = clothWeights(samplePose(movement.id, t), rig.cloth.keys, rig.cloth.scale);
      const values = Object.values(weights);
      assert.ok(values.reduce((a, b) => a + b, 0) <= 1 + 1e-9);
      assert.ok(values.filter(v => v > 1e-9).length <= 2);
      if (before) for (const key of Object.keys(weights)) assert.ok(Math.abs(weights[key] - before[key]) < .12, `${movement.id}번 ${t}ms ${key}`);
      before = weights;
    }
  }
});
