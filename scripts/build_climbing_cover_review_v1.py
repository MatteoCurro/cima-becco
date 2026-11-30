#!/usr/bin/env python3
"""Build a standalone offline-review sheet for G0 crag cover candidates.

No image ingestion, public manifest or automatic approvals. The reviewer
exports visual judgments only; license and identity checks remain separate.
"""
from __future__ import annotations

import argparse
import html
import json
from pathlib import Path

SCHEMA = "cimabecco.climbing-photo-engine-pilot-g0.v1"


def safe_json_for_html(value: object) -> str:
    return (json.dumps(value, ensure_ascii=False, separators=(",", ":"))
            .replace("&", "\\u0026").replace("<", "\\u003c")
            .replace(">", "\\u003e").replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029"))


def build_review(pilot: dict) -> str:
    if (pilot.get("schema") != SCHEMA or pilot.get("qualityGate") != "G0"
            or pilot.get("approvedForPublic") is not False
            or not isinstance(pilot.get("sites"), list)):
        raise ValueError("Only non-public G0 climbing cover pilots can be reviewed")
    sites = []
    for site in pilot["sites"]:
        if not isinstance(site, dict) or not isinstance(site.get("siteId"), str):
            continue
        proposals = []
        for candidate in site.get("candidatePhotos") or []:
            photo = candidate.get("photo") or {}
            provider = photo.get("provider")
            identity = photo.get("providerId")
            source = photo.get("sourceUrl")
            if (provider not in ("commons", "panoramax", "mapillary")
                    or not isinstance(identity, str) or not identity
                    or not isinstance(source, str) or not source.startswith("https://")
                    or candidate.get("publicationAllowed") is not False):
                continue
            proposals.append({
                "provider": provider, "id": identity, "sourceUrl": source,
                "license": photo.get("licenseReview") or "da verificare",
                "status": candidate.get("status", "candidate_no_heading"),
                "distanceKm": candidate.get("distanceKm"),
                "headingErrorDeg": candidate.get("headingErrorDeg"),
            })
        if proposals:
            sites.append({"id": site["siteId"], "name": site.get("name") or site["siteId"],
                          "candidates": proposals})
    payload = safe_json_for_html({"schema": "cimabecco.cover-photo-review-g0.v1",
                                   "sites": sites})
    return HTML.replace("__EMBEDDED_DATA__", payload)


HTML = r'''<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cima Becco · Revisione fotografica G0</title>
<style>
:root{font:15px/1.5 system-ui,-apple-system,sans-serif;color:#183d2d;background:#f4f6f1}
*{box-sizing:border-box}body{margin:0}header{background:#173f2f;color:#fff;padding:19px max(16px,calc((100vw - 1200px)/2));}
h1{font-size:clamp(23px,3vw,34px);line-height:1.16;margin:0 0 7px}header p{max-width:890px;margin:0;color:#d2e6d5}
main{max-width:1200px;padding:20px 16px 70px;margin:auto}
.toolbar{position:sticky;top:0;z-index:10;display:flex;flex-wrap:wrap;gap:8px;
 align-items:center;background:#f4f6f1ed;padding:12px 0;border-bottom:1px solid #d5e0d4}
select,input[type=search],input[type=text],textarea{font:inherit;border:1px solid #afc8b7;border-radius:8px;padding:10px;max-width:100%;background:#fff;color:#143f2c}
select{max-width:min(100%,500px)}button{cursor:pointer;border:1px solid #b6cbbb;border-radius:8px;padding:9px 11px;background:#fff;color:#1c523a;font:750 13px system-ui}
button[aria-pressed=true]{background:#194b36;color:#fff;border-color:#194b36}
button:focus-visible,a:focus-visible{outline:3px solid #61a780;outline-offset:3px}
#download{background:#1b5338;color:#fff;margin-left:auto}
.summary{font-size:13px;color:#57705c;margin:12px 0 17px}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:15px}
.card{background:#fff;border:1px solid #d8e3d8;box-shadow:0 3px 16px #12432a0b;border-radius:12px;overflow:hidden;min-width:0}
.picture{height:210px;background:linear-gradient(130deg,#d9e7d4,#aec6b1);display:grid;place-items:center;position:relative}
.picture img{display:block;width:100%;height:100%;object-fit:cover}
.picture .fallback{padding:18px;color:#446954;text-align:center}
.inner{padding:13px;display:grid;gap:10px}
.meta{display:flex;flex-wrap:wrap;gap:5px}
.meta span{padding:4px 7px;background:#eef4eb;border-radius:6px;color:#42634b;font-size:11px}
.label{font-weight:750;overflow-wrap:anywhere;line-height:1.32}
.source{font-size:12px;color:#22674a;text-underline-offset:2px;overflow-wrap:anywhere}
.choices{display:flex;flex-wrap:wrap;gap:5px}
.choices button{flex:1 1 auto;padding:9px 6px}
.notes{width:100%;height:55px;resize:vertical;font-size:12px}
.warning{margin-top:20px;color:#6b6b58;font-size:12px}
</style></head>
<body><header><h1>Cima Becco · Foto di copertina</h1>
<p>Revisione VISIVA dei candidati G0 per singola falesia, da Wikimedia Commons e Panoramax.
La vicinanza geografica o la direzione della fotocamera non dimostrano che l'immagine raffiguri la falesia.
Le decisioni scaricate non costituiscono autorizzazione alla pubblicazione e non verificano le licenze.</p>
</header><main>
<div class="toolbar">
<label for="site">Falesia</label><select id="site"></select>
<label for="provider">Fonte</label><select id="provider"><option value="">Tutte</option>
<option>commons</option><option>panoramax</option><option>mapillary</option></select>
<button type="button" id="download">Esporta valutazioni JSON</button>
</div><p class="summary" id="summary"></p><div id="cards" class="cards"></div>
<p class="warning">I dati del pilota sono conservati per analisi, non nel catalogo pubblico. Le licenze delle
singole foto, il luogo rappresentato e l'identità della parete richiedono un secondo controllo editoriale.</p>
</main><script id="candidate-json" type="application/json">__EMBEDDED_DATA__</script>
<script>
'use strict';
const data=JSON.parse(document.getElementById('candidate-json').textContent);
const $=id=>document.getElementById(id);
const siteSel=$('site'),providerSel=$('provider'),summary=$('summary'),cards=$('cards');
const decisions=new Map();
const el=(tag,cls,txt)=>{const a=document.createElement(tag);if(cls)a.className=cls;
 if(txt!==undefined)a.textContent=String(txt);return a;};
const https=url=>{try{const u=new URL(url);return u.protocol==='https:'?u.href:null;}catch{return null;}};
const key=(site,p)=>site.id+'|'+p.provider+'|'+p.id;
for(const s of data.sites){const o=el('option','',s.name+' ('+s.candidates.length+')');o.value=s.id;siteSel.append(o);}
const showImage=async(p,img,fallback)=>{
 if(p.provider==='commons'){
   // Special:FilePath resolves each filename to its own Commons media.
   img.src='https://commons.wikimedia.org/wiki/Special:FilePath/'+encodeURIComponent(p.id.replaceAll(' ','_'))+'?width=640';
 }else if(p.provider==='panoramax'){
   // The archived STAC metadata has a self URL but deliberately no photo bytes.
   try{const response=await fetch(p.sourceUrl,{mode:'cors'});
     if(!response.ok)throw Error('HTTP '+response.status);
     const item=await response.json();
     const assets=Object.values(item.assets||{});
     const ranked=assets.filter(x=>x&&typeof x==='object'&&typeof x.href==='string')
       .sort((a,b)=>((b.roles||[]).includes('thumbnail')?2:0)-((a.roles||[]).includes('thumbnail')?2:0));
     const thumb=ranked.find(x=>(x.type||'').startsWith('image/')&&https(x.href));
     if(thumb)img.src=https(thumb.href);else throw Error('Preview non disponibile');
   }catch{fallback.textContent='Anteprima Panoramax non disponibile. Apri la scheda originale.';}
 }else{fallback.textContent='Anteprima disponibile dal visualizzatore della fonte.';}
};
let generation=0;
function render(){
 const token=++generation;
 const site=data.sites.find(s=>s.id===siteSel.value)||data.sites[0];
 cards.replaceChildren();if(!site){summary.textContent='Nessun candidato';return;}
 const filtered=site.candidates.filter(p=>!providerSel.value||p.provider===providerSel.value);
 summary.textContent=site.name+' · '+filtered.length+' candidate · '+
  filtered.filter(p=>decisions.has(key(site,p))).length+' valutate. Le foto ripetute in più falesie devono essere giudicate separatamente.';
 for(const p of filtered){
   const k=key(site,p),box=el('article','card'),frame=el('div','picture'),img=el('img');
   img.loading='lazy';img.decoding='async';img.alt='Foto candidata '+p.provider+': '+p.id;
   const fallback=el('span','fallback','Caricamento anteprima…');
   img.addEventListener('load',()=>fallback.remove());
   img.addEventListener('error',()=>{img.remove();fallback.textContent='Anteprima non disponibile. Apri la fonte.';});
   frame.append(fallback,img);const inner=el('div','inner');
   inner.append(el('div','label',p.id));
   const meta=el('div','meta');
   for(const t of [p.provider,p.status,p.distanceKm==null?'distanza n.d.':p.distanceKm+' km',p.license])
     meta.append(el('span','',t));
   inner.append(meta);
   const link=el('a','source','Apri la fotografia originale');link.href=https(p.sourceUrl)||'#';
   link.target='_blank';link.rel='noopener noreferrer';inner.append(link);
   const controls=el('div','choices');
   for(const [value,title] of [['looks_like_crag','È la falesia'],['not_crag','Da scartare'],['uncertain','Non so']]){
     const b=el('button','',title);b.type='button';b.setAttribute('aria-pressed',String(decisions.get(k)?.visualVerdict===value));
     b.onclick=()=>{const prev=decisions.get(k);
       decisions.set(k,{siteId:site.id,provider:p.provider,providerId:p.id,sourceUrl:p.sourceUrl,
         visualVerdict:value,note:prev?.note||'',rightsVerified:false,publicationAllowed:false});
       for(const btn of controls.children)btn.setAttribute('aria-pressed',String(btn===b));
       summary.textContent=site.name+' · '+filtered.length+' candidate · '+filtered.filter(x=>decisions.has(key(site,x))).length+' valutate.';
     };controls.append(b);
   }inner.append(controls);
   const note=el('textarea','notes');note.placeholder='Note: parete/settore, punto di vista, dubbi…';
   note.value=decisions.get(k)?.note||'';
   note.addEventListener('input',()=>{const d=decisions.get(k);if(d){d.note=note.value;}});
   inner.append(note);box.append(frame,inner);cards.append(box);
   if(token===generation)void showImage(p,img,fallback);
 }
}
siteSel.addEventListener('change',render);providerSel.addEventListener('change',render);
$('download').onclick=()=>{
 const output={schema:'cimabecco.cover-photo-visual-decisions-g0.v1',
   publicationAllowed:false,rightsVerified:false,decisions:[...decisions.values()]};
 const blob=new Blob([JSON.stringify(output,null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob);
 const a=document.createElement('a');a.href=url;a.download='cimabecco-cover-review-g0.json';
 a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
};
render();
</script></body></html>''';


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pilot", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    pilot = json.loads(args.pilot.read_text(encoding="utf-8"))
    result = build_review(pilot)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(result, encoding="utf-8")
    print("COVER_REVIEW_G0_OK", len(pilot.get("sites", [])), args.output)


if __name__ == "__main__":
    main()
