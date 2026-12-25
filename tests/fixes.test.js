import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import vm from 'node:vm';
import { readFile, access } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createEngine } from '../src/engine.js';
import { createBasicModel } from '../src/model.js';
import { createHumanDriver } from '../src/human.js';
import { createBellAudio } from '../src/audio.js';

async function loadThree() {
  const code = await readFile(new URL('../public/vendor/three/three.min.js', import.meta.url), 'utf8');
  const context = vm.createContext({
    console,
    Math,
    Float32Array,
    Uint16Array,
    Uint32Array,
    Int32Array,
    ArrayBuffer,
    DataView,
    performance: { now: () => 0 },
  });
  context.globalThis = context;
  context.self = context;
  vm.runInContext(code, context);
  assert.ok(context.THREE, 'THREE should be initialized');
  return context.THREE;
}

function httpRequest(port, method, rawPath) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: rawPath }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks),
      }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('engine.active tracks playing, paused, auxiliary parking, and complete states', () => {
  const engine = createEngine();
  assert.equal(engine.active, false);
  assert.equal('active' in engine.state, false);

  engine.dispatch({ type: 'select', id: 6, hand: 'both' });
  assert.equal(engine.active, true);
  engine.tick(6000);
  assert.equal(engine.state.status, 'teacherWait');
  assert.equal(engine.active, false);

  // Switching to single hand parks the held opposite arm for 800 ms.
  engine.dispatch({ type: 'select', id: 5, hand: 'L' });
  assert.equal(engine.active, true);
  engine.dispatch({ type: 'pause' });
  assert.equal(engine.state.status, 'paused');
  assert.equal(engine.active, false);

  engine.dispatch({ type: 'resume' });
  assert.equal(engine.active, true);
  engine.tick(390);
  assert.equal(engine.state.status, 'teacherWait');
  // Auxiliary arm still has 410 ms left to park.
  assert.equal(engine.active, true);
  engine.tick(409);
  assert.equal(engine.active, true);
  engine.tick(1);
  assert.equal(engine.active, false);

  engine.dispatch({ type: 'select', id: 7, hand: 'L' });
  engine.tick(1400);
  assert.equal(engine.state.status, 'complete');
  assert.equal(engine.active, false);
});

test('model.useTable matches procedural surface height before and after setTable', async () => {
  const THREE = await loadThree();
  const scene = new THREE.Scene();
  const model = createBasicModel(THREE, scene);

  const expectedSurfaceY = new THREE.Box3().setFromObject(model.table).max.y;
  const rawHeight = 0.85;
  const tableProp = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, rawHeight, 0.6),
    new THREE.MeshBasicMaterial(),
  );
  mesh.position.y = rawHeight / 2;
  tableProp.add(mesh);

  model.useTable(tableProp);
  const scaleBefore = tableProp.scale.y;
  assert.ok(Math.abs(scaleBefore - expectedSurfaceY / rawHeight) < 1e-6);

  // Rebuilding the table (as activateRig() -> setTable() does) must preserve exact scale.
  model.setTable();
  const scaleAfter = tableProp.scale.y;
  assert.ok(Math.abs(scaleAfter - scaleBefore) < 1e-6, `scale drift: ${scaleBefore} vs ${scaleAfter}`);
  assert.ok(Math.abs(new THREE.Box3().setFromObject(tableProp).max.y - expectedSurfaceY) < 1e-5);
});

test('createHumanDriver safely handles array mesh.material without throwing', async () => {
  const THREE = await loadThree();
  const bytes = await readFile(new URL('../public/models/Handbell_Ringer.glb', import.meta.url));
  const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
  const rig = gltf.scenes[0].extras.handbellRig;

  const root = new THREE.Group();
  for (const side of ['Left', 'Right']) {
    const shoulder = new THREE.Bone();
    shoulder.name = side + 'Shoulder';
    const arm = new THREE.Bone();
    arm.name = side + 'Arm';
    shoulder.add(arm);
    for (const f of rig.fingers[side]) {
      const bone = new THREE.Bone();
      bone.name = f.bone;
      arm.add(bone);
    }
    root.add(shoulder);
  }
  const sharedHairMat = { name: 'Hair', envMapIntensity: 1, needsUpdate: false };
  const eyeMat = { name: 'Eye', envMapIntensity: 1, map: { anisotropy: 1 }, needsUpdate: false };
  const multiMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), [sharedHairMat, eyeMat, sharedHairMat]);
  multiMesh.name = 'MultiMatMesh';
  root.add(multiMesh);

  const driver = createHumanDriver(THREE, { scene: { userData: { handbellRig: rig } } }, root);
  assert.ok(driver);
  assert.equal(sharedHairMat.envMapIntensity, 0.5);
  assert.equal(sharedHairMat.alphaToCoverage, true);
  assert.equal(sharedHairMat.alphaTest, 0.3);
  assert.equal(sharedHairMat.needsUpdate, true);
  assert.equal(eyeMat.envMapIntensity, 0.8);
  assert.equal(eyeMat.map.anisotropy, 8);
  assert.equal(eyeMat.needsUpdate, true);
});

test('createBellAudio.enable short-circuits when AudioContext is already running', async () => {
  const originalWindow = globalThis.window;
  let resumeCalls = 0;
  class FakeAudioContext {
    constructor() { this.state = 'suspended'; }
    async resume() { resumeCalls++; this.state = 'running'; }
  }
  globalThis.window = { AudioContext: FakeAudioContext };
  try {
    const statuses = [];
    const audio = createBellAudio(status => statuses.push(status));
    assert.equal(await audio.enable(), true);
    assert.equal(await audio.enable(), true);
    assert.equal(resumeCalls, 1);
    assert.deepEqual(statuses, ['ready']);
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});

test('serve.mjs supports GET, HEAD, .txt MIME, 405, and 403 traversal protection', async t => {
  try {
    await access(new URL('../dist/index.html', import.meta.url));
  } catch {
    t.skip('dist/ not built yet');
    return;
  }
  const port = 4387;
  const server = spawn(process.execPath, ['scripts/serve.mjs'], {
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('serve.mjs startup timeout')), 5000);
      server.stdout.once('data', () => { clearTimeout(timer); resolve(); });
      server.once('exit', code => { clearTimeout(timer); reject(new Error(`serve.mjs exited ${code}`)); });
    });

    const getRes = await httpRequest(port, 'GET', '/');
    assert.equal(getRes.status, 200);
    assert.match(getRes.headers['content-type'], /text\/html/);
    assert.equal(Number(getRes.headers['content-length']), getRes.body.length);

    const headRes = await httpRequest(port, 'HEAD', '/');
    assert.equal(headRes.status, 200);
    assert.equal(Number(headRes.headers['content-length']), getRes.body.length);
    assert.equal(headRes.body.length, 0);

    const txtRes = await httpRequest(port, 'GET', '/models/LICENSE-Handbell_Ringer.txt');
    assert.equal(txtRes.status, 200);
    assert.match(txtRes.headers['content-type'], /^text\/plain;/);

    const postRes = await httpRequest(port, 'POST', '/');
    assert.equal(postRes.status, 405);
    assert.equal(postRes.headers.allow, 'GET, HEAD');

    const traversalRes = await httpRequest(port, 'GET', '/%2e%2e%2fpackage.json');
    assert.equal(traversalRes.status, 403);
  } finally {
    server.kill();
  }
});
