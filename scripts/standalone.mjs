import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const output = process.argv[2] || 'Handbell_Movement_Learning.html';
const temporary = await mkdtemp(path.join(tmpdir(), 'handbell-build-'));
try {
  const esbuild = process.env.ESBUILD_PATH || 'esbuild';
  const mainScriptPath = path.join(temporary, 'main.js');
  const rollbookScriptPath = path.join(temporary, 'rollbook.js');
  execFileSync(esbuild, ['src/main.js','--bundle','--format=esm','--target=es2020','--outfile='+mainScriptPath],{stdio:'inherit'});
  execFileSync(esbuild, ['src/rollbook.js','--bundle','--format=esm','--target=es2020','--outfile='+rollbookScriptPath],{stdio:'inherit'});
  const escScript = text => text.replace(/<\/script/gi, '<\\/script');
  const escStyle = text => text.replace(/<\/style/gi, '<\\/style');
  const source = await readFile('index.html','utf8');
  const [css, rollbookCss, mainBundle, rollbookBundle, license, ...vendor] = await Promise.all([
    readFile('src/styles.css','utf8'),
    readFile('src/rollbook.css','utf8'),
    readFile(mainScriptPath,'utf8'),
    readFile(rollbookScriptPath,'utf8'),
    readFile('public/vendor/three/LICENSE','utf8'),
    ...['three.min.js','OrbitControls.js','RoomEnvironment.js','GLTFLoader.js'].map(f=>readFile('public/vendor/three/'+f,'utf8')),
  ]);
  const scripts = vendor.map(js=>'<script>'+escScript(js)+'</script>').join('\n');
  const html = source.replace('<html lang="ko">','<html lang="ko" data-standalone>')
    .replace('<link rel="stylesheet" href="./src/styles.css">', () => '<style>'+escStyle(css)+'</style>')
    .replace('<link rel="stylesheet" href="./src/rollbook.css">', () => '<style>'+escStyle(rollbookCss)+'</style>')
    .replace('<script type="module" src="./src/main.js"></script>', () => '<!-- Three.js MIT license\n'+license+'\n-->\n'+scripts+'\n<script type="module">'+escScript(mainBundle)+'</script>')
    .replace('<script type="module" src="./src/rollbook.js"></script>', () => '<script type="module">'+escScript(rollbookBundle)+'</script>');
  await writeFile(output,html);
  console.log('Standalone:',output);
} finally {
  await rm(temporary,{recursive:true,force:true});
}
