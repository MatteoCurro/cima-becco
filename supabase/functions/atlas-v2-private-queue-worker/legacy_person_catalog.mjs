/** Existing public identities verified against the pinned people-v1 release and
 * the public activity projection (01 Jan 2027). This is an allowlist of public
 * dossiers, NOT permission to publish the underlying private source documents.
 * Extend only after exact QID and permalink reconciliation. */
export const legacyPersonIdentities=Object.freeze({
  "wikidata:Q1136462": {
    "name": "Costanzo Picco",
    "path": "/alpinisti/costanzo-picco-q1136462/"
  },
  "wikidata:Q1261346": {
    "name": "Hanspeter Eisendle",
    "path": "/alpinisti/hanspeter-eisendle-q1261346/"
  },
  "wikidata:Q129652084": {
    "name": "Renata Rossi",
    "path": "/alpinisti/renata-rossi-q129652084/"
  },
  "wikidata:Q130281908": {
    "name": "Adamello Collini",
    "path": "/alpinisti/adamello-collini-q130281908/"
  },
  "wikidata:Q1447419": {
    "name": "Franz Innerkofler",
    "path": "/alpinisti/franz-innerkofler-q1447419/"
  },
  "wikidata:Q16556836": {
    "name": "Agostino Da Polenza",
    "path": "/alpinisti/agostino-da-polenza-q16556836/"
  },
  "wikidata:Q16572033": {
    "name": "Leone Pellicioli",
    "path": "/alpinisti/leone-pellicioli-q16572033/"
  },
  "wikidata:Q1694891": {
    "name": "Johann Jakob Innerkofler",
    "path": "/alpinisti/johann-jakob-innerkofler-q1694891/"
  },
  "wikidata:Q2303470": {
    "name": "Soro Dorotei",
    "path": "/alpinisti/soro-dorotei-q2303470/"
  },
  "wikidata:Q2512055": {
    "name": "Veit Innerkofler",
    "path": "/alpinisti/veit-innerkofler-q2512055/"
  },
  "wikidata:Q2527302": {
    "name": "Vinzenz Peristi",
    "path": "/alpinisti/vinzenz-peristi-q2527302/"
  },
  "wikidata:Q2545648": {
    "name": "Walter Nones",
    "path": "/alpinisti/walter-nones-q2545648/"
  },
  "wikidata:Q338186": {
    "name": "Sepp Larch",
    "path": "/alpinisti/sepp-larch-q338186/"
  },
  "wikidata:Q3731598": {
    "name": "Erich Abram",
    "path": "/alpinisti/erich-abram-q3731598/"
  },
  "wikidata:Q3839876": {
    "name": "Luigi Menardi",
    "path": "/alpinisti/luigi-menardi-q3839876/"
  },
  "wikidata:Q3845864": {
    "name": "Marco Alberti",
    "path": "/alpinisti/marco-alberti-q3845864/"
  },
  "wikidata:Q3848806": {
    "name": "Mario Merelli",
    "path": "/alpinisti/mario-merelli-q3848806/"
  },
  "wikidata:Q3893761": {
    "name": "Paolo Bellodis",
    "path": "/alpinisti/paolo-bellodis-q3893761/"
  },
  "wikidata:Q3904266": {
    "name": "Pietro Siorpaes",
    "path": "/alpinisti/pietro-siorpaes-q3904266/"
  },
  "wikidata:Q3962053": {
    "name": "Siro Dandrea",
    "path": "/alpinisti/siro-dandrea-q3962053/"
  },
  "wikidata:Q4713924": {
    "name": "Aldo Stella",
    "path": "/alpinisti/aldo-stella-q4713924/"
  },
  "wikidata:Q4762887": {
    "name": "Angelo Genuin",
    "path": "/alpinisti/angelo-genuin-q4762887/"
  },
  "wikidata:Q5219294": {
    "name": "Daniele Pedrini",
    "path": "/alpinisti/daniele-pedrini-q5219294/"
  },
  "wikidata:Q5484587": {
    "name": "Franco Nicolini",
    "path": "/alpinisti/franco-nicolini-q5484587/"
  },
  "wikidata:Q55281827": {
    "name": "Carlo Nembrini",
    "path": "/alpinisti/carlo-nembrini-q55281827/"
  },
  "wikidata:Q55906506": {
    "name": "Josef Innerkofler",
    "path": "/alpinisti/josef-innerkofler-q55906506/"
  },
  "wikidata:Q60814974": {
    "name": "Christian Innerkofler",
    "path": "/alpinisti/christian-innerkofler-q60814974/"
  },
  "wikidata:Q61197790": {
    "name": "Michael II. Innerkofler",
    "path": "/alpinisti/michael-ii-innerkofler-q61197790/"
  },
  "wikidata:Q6498792": {
    "name": "Laura Chiara Besseghini",
    "path": "/alpinisti/laura-chiara-besseghini-q6498792/"
  },
  "wikidata:Q6680737": {
    "name": "Lorenzo Holzknecht",
    "path": "/alpinisti/lorenzo-holzknecht-q6680737/"
  },
  "wikidata:Q6777058": {
    "name": "Martina Valmassoi",
    "path": "/alpinisti/martina-valmassoi-q6777058/"
  },
  "wikidata:Q81753555": {
    "name": "Luca Tomasoni",
    "path": "/alpinisti/luca-tomasoni-q81753555/"
  },
  "wikidata:Q916220": {
    "name": "Hansjörg Lunger",
    "path": "/alpinisti/hansjorg-lunger-q916220/"
  },
  "wikidata:Q94801190": {
    "name": "Leo Demetz",
    "path": "/alpinisti/leo-demetz-q94801190/"
  },
  "wikidata:Q973665": {
    "name": "Cristina Castagna",
    "path": "/alpinisti/cristina-castagna-q973665/"
  },
  "wikidata:Q98923683": {
    "name": "Josef Innerkofler",
    "path": "/alpinisti/josef-innerkofler-q98923683/"
  }
});
export const legacyPersonIdentity=id=>typeof id==='string'&&Object.hasOwn(legacyPersonIdentities,id)?legacyPersonIdentities[id]:null;
export function isPersonDescriptionOnly(content,fields,snapshot){
 return content&&typeof content==='object'&&!Array.isArray(content)&&
 Object.keys(content).every(k=>['description','description_v1'].includes(k))&&
 fields&&typeof fields==='object'&&!Array.isArray(fields)&&Object.keys(fields).length===0&&
 (!snapshot||((snapshot.track??null)===null&&Array.isArray(snapshot.photos)&&snapshot.photos.length===0&&Array.isArray(snapshot.relations)&&snapshot.relations.length===0));
}
export function isIndependentPersonDescription(content,payload){
 // Accidentally resaving a source document is not a new editorial text.
 // The published legacy biography remains in its existing licensed slot.
 const desc=typeof content?.description==='string'?content.description.trim():'';
 if(!desc)return true;
 const originals=[payload?.description,payload?.biography,payload?.facts?.biography?.value,
 ...(Array.isArray(payload?.textSources)?payload.textSources.map(t=>t?.text):[])];
 return !originals.some(text=>typeof text==='string'&&text.trim()===desc);
}
export function isLegacyPersonRequest(q){
 const p=q?.kind==='person'?legacyPersonIdentity(q.atlas_id):null;
 if(!p||q.payload?.id!=='person:'+q.atlas_id.split(':')[1]||q.payload.name!==p.name)return false;
 return (!q.historical_public_path||q.historical_public_path===p.path)&&Object.keys(q.external_fields??{}).length===0&&
 isPersonDescriptionOnly(q.queued_content,q.queued_fields,q.editorial_snapshot)&&isIndependentPersonDescription(q.queued_content,q.payload);
}
