import {readFileSync,writeFileSync,copyFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const assets=readdirSync('dist/assets').map(name=>'/assets/'+name);
copyFileSync('dist/index.html','dist/offline.html');
const files=['/offline.html',...assets];
const template=readFileSync('outbox-worker.template.js','utf8');
const version=createHash('sha256').update(JSON.stringify(files)+template+readFileSync('dist/index.html')).digest('hex').slice(0,16);
writeFileSync('dist/outbox-worker.js',template.replace('__VERSION__',version).replace('__FILES__',JSON.stringify(files)));

// The public login page uses the same local assets. Keep it outside the offline shell.
const coast=assets.find(name=>name.includes('/coast-')&&name.endsWith('.webp'));
const font=assets.find(name=>name.includes('dm-sans-latin-wght-normal')&&name.endsWith('.woff2'));
if(!coast||!font)throw Error('Missing Night Deck login artwork or font');
writeFileSync('dist/assets/signin.css',readFileSync('signin.css','utf8')
  .replace('__COAST__',coast).replace('__FONT__',font));

copyFileSync('signin.js','dist/assets/signin.js');
