/** Same bounded path shard in browser and static publisher. */
export function editorialShard(path){let n=2166136261;for(let i=0;i<path.length;i++)n=Math.imul(n^path.charCodeAt(i),16777619);return (n>>>0).toString(16).padStart(8,'0').slice(0,2);}
