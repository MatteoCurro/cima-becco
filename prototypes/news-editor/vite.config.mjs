import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
const here=createRequire(import.meta.url);
export default defineConfig({
 esbuild:{jsx:'automatic'},
 resolve:{alias:['react/jsx-dev-runtime','react/jsx-runtime','react','react-dom/client','react-dom']
   .map(name=>({find:name,replacement:here.resolve(name)})),dedupe:['react','react-dom']},
 server:{fs:{allow:[fileURLToPath(new URL('../..',import.meta.url))]}},
});
