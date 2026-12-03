'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const course = require('./course-files.json');
function workerSource() {
  const sources = [...course, 'scripts/ilab-core.js', 'cloudflare/worker.mjs'];
  return sources.map(name => '// ' + name + '\n' + read(name)).join('\n;\n');
}
if (require.main === module) {
  const dist = path.join(root, 'dist');
  fs.mkdirSync(dist, {recursive:true});
  const html = read('index.html');
  const files = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(match => match[1]);
  for (const name of ['index.html', ...files.filter(name => !name.startsWith('assets/'))]) {
    fs.copyFileSync(path.join(root, name), path.join(dist, name));
  }
  for (const name of ['assets', 'videos']) {
    if (fs.existsSync(path.join(root, name))) fs.cpSync(path.join(root, name), path.join(dist, name), {recursive:true, filter:file => !path.basename(file).startsWith('.')});
  }
  fs.writeFileSync(path.join(dist, '_worker.js'), workerSource());
  fs.writeFileSync(path.join(dist, '_routes.json'), JSON.stringify({version:1,include:['/', '/entry', '/api/*', '/_worker.js*'], exclude:[]}));
  console.log('Pages 发布目录已生成：dist/');
}
module.exports = { workerSource };
