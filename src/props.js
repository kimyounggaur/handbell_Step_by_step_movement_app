// Load decorative models independently: each procedural prop remains usable if
// its replacement cannot be loaded, including offline or damaged-file cases.
export function loadProps(THREE, model, { isDisposed, disposeObject, onChange }) {
  if (typeof document !== 'undefined' && document.documentElement?.hasAttribute('data-standalone')) {
    return Promise.resolve([]);
  }
  const loader = new THREE.GLTFLoader();
  const assets = [
    ['../models/Handbell_Brass.glb', root => model.useBells(root)],
    ['../models/Handbell_Table.glb', root => model.useTable(root)],
  ];
  return Promise.allSettled(assets.map(async ([path, install]) => {
    const gltf = await loader.loadAsync(new URL(path, import.meta.url).href);
    if (isDisposed()) { disposeObject(gltf.scene); return; }
    gltf.scene.traverse(node => {
      if (node.isMesh) { node.castShadow = true; node.receiveShadow = true; }
    });
    try { install(gltf.scene); onChange(); }
    catch (error) { disposeObject(gltf.scene); throw error; }
  }));
}
