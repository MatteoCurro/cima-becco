const file = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.(?:webp|jpe?g|png)$/;
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function selectGymIndexThumb(entries:ReadonlyMap<string,string>|undefined, original:string, gym:string):string|null {
  if(!entries||!slug.test(gym))return null;
  const prefix='/media/gyms/'+gym+'/';
  if(!original.startsWith(prefix))return null;
  const name=file.exec(original.slice(prefix.length));
  if(!name||name[1]==='logo')return null;
  const derived=entries.get(original);
  const target='/media/gyms-thumbs/'+gym+'/'+name[1]+'-';
  return derived?.startsWith(target)&&/^[a-f0-9]{12}-560\.webp$/.test(derived.slice(target.length)) ? derived : null;
}

export function readGymIndexThumbs(raw:unknown):ReadonlyMap<string,string> {
  const result=new Map<string,string>();
  if(!raw||typeof raw!=='object'||!('version' in raw)||raw.version!==1||!('entries' in raw)||!raw.entries||typeof raw.entries!=='object'||Array.isArray(raw.entries))return result;
  const pairs=Object.entries(raw.entries);
  if(pairs.length>4000)return result;
  for(const [key,val] of pairs)if(typeof val==='string')result.set(key,val);
  return result;
}
