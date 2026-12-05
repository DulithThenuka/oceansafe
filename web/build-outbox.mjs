import {readFileSync,writeFileSync,copyFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const assets=readdirSync('dist/assets').map(name=>'/assets/'+name);
copyFileSync('dist/index.html','dist/offline.html');
const files=['/offline.html',...assets];
const template=readFileSync('outbox-worker.template.js','utf8');
const version=createHash('sha256').update(JSON.stringify(files)+template+readFileSync('dist/index.html')).digest('hex').slice(0,16);
writeFileSync('dist/outbox-worker.js',template.replace('__VERSION__',version).replace('__FILES__',JSON.stringify(files)));
