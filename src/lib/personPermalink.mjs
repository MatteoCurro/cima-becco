/** A single canonical URL for a public mountaineer; old QID hash still works. */
export function personPermalink(name,id){
 if(typeof id!=='string'||!/^Q[1-9]\d*$/.test(id))return null;
 const slug=String(name??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
   .replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,90).replace(/-+$/,'');
 return slug?'/alpinisti/'+slug+'-'+id.toLowerCase()+'/':null;
}
