import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const output = process.argv[2] || 'Handbell_Movement_Learning.html';
const temporary = await mkdtemp(path.join(tmpdir(), 'handbell-build-'));
try {
  const scriptPath = path.join(temporary, 'bundle.js');
  execFileSync(process.env.ESBUILD_PATH || 'esbuild', ['src/main.js','--bundle','--format=esm','--target=es2020','--outfile='+scriptPath],{stdio:'inherit'});
  const esc = text => text.replace(/<\/script/gi, '<\\/script');
  const source = await readFile('index.html','utf8');
  const css = await readFile('src/styles.css','utf8');
  const vendor = await Promise.all(['three.min.js','OrbitControls.js','RoomEnvironment.js','GLTFLoader.js'].map(f=>readFile('public/vendor/three/'+f,'utf8')));
  const license = await readFile('public/vendor/three/LICENSE','utf8');
  const scripts = vendor.map(js=>'<script>'+esc(js)+'</script>').join('\n');
  const bundled = await readFile(scriptPath,'utf8');
  const html = source.replace('<html lang="ko">','<html lang="ko" data-standalone>')
    .replace('<link rel="stylesheet" href="./src/styles.css">','<style>'+css+'</style>')
    .replace('<script type="module" src="./src/main.js"></script>',()=> '<!-- Three.js MIT license\n'+license+'\n-->\n'+scripts+'\n<script type="module">'+esc(bundled)+'</script>');
  await writeFile(output,html);
  console.log('Standalone:',output);
} finally {
  await rm(temporary,{recursive:true,force:true});
}
