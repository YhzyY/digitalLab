'use strict';
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const course = require('./course-files.json');
function workerSource() {
  const sources = [...course, 'scripts/ilab-core.js', 'cloudflare/worker.mjs'];
  return sources.map(name => '// ' + name + '\n' + read(name)).join('\n;\n');
}
function buildPages(dist = path.join(root,'dist')) {
  fs.mkdirSync(dist, {recursive:true});
  // Source pages also work directly from disk. Only the HTTP build needs bundles.
  let html = read('index.html');
  const bundles = new Set();
  function bundle(pattern, ext, tag) {
    const names = Array.from(html.matchAll(pattern), match => match[1]);
    if (!names.length) throw new Error('未找到可打包的 ' + ext + ' 文件');
    const content = names.map(read).join(ext==='js' ? '\n;\n' : '\n');
    const hash = createHash('sha256').update(content).digest('hex').slice(0,12);
    const file = 'lab.'+hash+'.'+ext;
    fs.writeFileSync(path.join(dist,file), content);
    bundles.add(file);
    let first = true;
    html = html.replace(pattern, () => {
      if (!first) return '';
      first = false;
      return '  '+tag(file)+'\n';
    });
  }
  bundle(/^[ \t]*<link rel="stylesheet" href="([\w.-]+\.css)">\r?\n/gm, 'css', file=>'<link rel="stylesheet" href="'+file+'">');
  bundle(/^[ \t]*<script src="([\w.-]+\.js)" defer><\/script>\r?\n/gm, 'js', file=>'<script src="'+file+'" defer></script>');
  for (const file of fs.readdirSync(dist)) {
    if (/^lab\.[a-f0-9]{12}\.(js|css)$/.test(file) && !bundles.has(file)) fs.unlinkSync(path.join(dist,file));
  }
  fs.writeFileSync(path.join(dist,'index.html'),html);
  for (const name of ['assets', 'videos']) {
    if (fs.existsSync(path.join(root, name))) fs.cpSync(path.join(root, name), path.join(dist, name), {recursive:true, filter:file => !path.basename(file).startsWith('.') && path.basename(file)!=='survey-textures.js'});
  }
  fs.writeFileSync(path.join(dist, '_worker.js'), workerSource());
  fs.writeFileSync(path.join(dist, '_routes.json'), JSON.stringify({version:1,include:['/', '/entry', '/api/*', '/_worker.js*'], exclude:[]}));
}

if (require.main === module) {
  buildPages();
  console.log('Pages 发布目录已生成：dist/');
}
module.exports = { workerSource, buildPages };
