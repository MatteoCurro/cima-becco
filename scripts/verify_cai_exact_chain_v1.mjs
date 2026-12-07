/** Review only: reconstruct a CAI route's exact OSM relation without adding a connector. */
export function proveCaiOsmChain(elements, relationId) {
  const fail = reason => ({ok:false,reason});
  if(!Array.isArray(elements)||!Number.isSafeInteger(relationId)||relationId<1)return fail('invalid-input');
  const relation = elements.find(e => e.type==='relation' && e.id===relationId);
  if (!relation || !Array.isArray(relation.members) || relation.tags?.type!=='route' || !['hiking','foot'].includes(relation.tags.route)) return fail('not-hiking-relation');
  if (relation.members.some(m=>m.type==='relation')) return fail('nested-relation');
  const members=relation.members.filter(m=>m.type==='way');
  const ways=new Map(elements.filter(e=>e.type==='way').map(e=>[e.id,e.nodes]));
  const nodes=new Map(elements.filter(e=>e.type==='node').map(e=>[e.id,[e.lon,e.lat]]));
  if(!members.length||new Set(members.map(m=>m.ref)).size!==members.length) return fail('missing-or-repeated-way');
  if(members.some(m=>!['','forward','backward'].includes(m.role??''))) return fail('unhandled-member-role');
  const candidates=m=> {
    const n=ways.get(m.ref);
    if(!Array.isArray(n)||n.length<2||new Set(n).size!==n.length||n.some(id=>!nodes.get(id)?.every(Number.isFinite))) return [];
    return [m.role==='backward'?null:n,m.role==='forward'?null:[...n].reverse()].filter(Boolean);
  };
  let sequences=candidates(members[0]);
  for(const member of members.slice(1)) {
    const next=candidates(member);
    if(!next.length)return fail('missing-or-non-simple-way');
    sequences=sequences.flatMap(chain=>next.filter(way=>chain.at(-1)===way[0]).map(way=>[...chain,...way.slice(1)]));
    if(!sequences.length)return fail('unjoined-member');
  }
  sequences=sequences.filter(chain=>chain.length>=2&&new Set(chain.slice(0,-1)).size===chain.length-1&&
    (chain.at(-1)===chain[0]||!chain.slice(1,-1).includes(chain.at(-1))));
  if(sequences.length===2 && sequences[0].join(',')===sequences[1].slice().reverse().join(','))sequences.pop();
  if(sequences.length!==1)return fail('non-simple-or-ambiguous-relation');
  const nodeIds=sequences[0], coordinates=nodeIds.map(id=>nodes.get(id));
  return {ok:true,relationId,nodeIds,coordinates,loop:nodeIds[0]===nodeIds.at(-1)};
}

/** Compare the official parts and proved OSM chain edge-for-edge, not just endpoint or length. */
export function sameCaiAndOsmEdges(parts, chain) {
  function count(lines) {
    if(!Array.isArray(lines)||lines.length===0)return null;
    const bag=new Map();
    for(const line of lines){
      if(!Array.isArray(line)||line.length<2||line.some(p=>!Array.isArray(p)||p.length<2||!p.slice(0,2).every(Number.isFinite)))return null;
      for(let i=1;i<line.length;i++){
        const a=line[i-1].slice(0,2).join(','),b=line[i].slice(0,2).join(',');
        if(a===b)continue;
        const key=a<b?a+';'+b:b+';'+a;
        bag.set(key,(bag.get(key)??0)+1);
      }
    }
    return bag;
  }
  const a=count(parts), b=count([chain]);
  return Boolean(a?.size&&b?.size===a.size&&[...a.entries()].every(([edge,n])=>b.get(edge)===n));
}

