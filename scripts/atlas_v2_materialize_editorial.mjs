import {readFileSync} from 'node:fs';
import {projectEditorialSupplements} from './atlas_v2_editorial_supplements.mjs';
const root='build/atlas-v2-shadow';
const pack=JSON.parse(readFileSync(root+'/approved-delta.json','utf8'));
if(pack.plan?.complete!==true||pack.plan?.published!==false||process.env.ATLAS_V2_RELEASE_MODE!=='shadow')throw Error('Explicit isolated release required');
const records=readFileSync(root+'/published.ndjson','utf8').trim().split('\n').map(l=>JSON.parse(l));
console.log(JSON.stringify({editorialSupplements:projectEditorialSupplements(pack.plan,records,pack.media??{},'dist')}));
