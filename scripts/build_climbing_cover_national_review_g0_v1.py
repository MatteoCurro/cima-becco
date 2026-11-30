#!/usr/bin/env python3
"""Build a standalone HTML review board for a national cover candidate shard."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

SCHEMA = "cimabecco.climbing-cover-national-candidates-g0.v1"


def safe_json(payload: object) -> str:
    return (json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
            .replace("&", "\\u0026").replace("<", "\\u003c")
            .replace(">", "\\u003e").replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029"))


def render_report(report: dict) -> str:
    if (report.get("schema") != SCHEMA or report.get("qualityGate") != "G0"
            or report.get("approvedForPublic") is not False
            or report.get("publicationAllowed") is not False):
        raise ValueError("This review is strictly G0 nonpublishing")
    selected = []
    for site in report.get("sites", []):
        photos = []
        for image in site.get("candidates", []):
            if (not image.get("sourceUrl", "").startswith("https://")
                    or image.get("publicationAllowed") is not False):
                continue
            photos.append({
                "provider": image["provider"], "id": image["providerId"],
                "name": image.get("title"), "sourceUrl": image["sourceUrl"],
                "thumbnailUrl": image.get("thumbnailUrl"),
                "license": image.get("license"), "author": image.get("author"),
                "signal": image.get("signal"), "rank": image.get("rank"),
            })
        if photos:
            selected.append({"id": site["siteId"], "name": site["name"], "photos": photos})
    # The full set of scanned sites is represented in the audit counts, while
    # only sites with images appear in the selector.
    return TEMPLATE.replace("__G0_DATA__", safe_json({
        "schema": "cimabecco.national-cover-review-g0.v1",
        "audit": report["audit"], "sites": selected,
    }))


TEMPLATE = r'''<!doctype html><html lang="it"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cima Becco · Revisione copertine falesie · G0</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f3f5ef;color:#173c2b;font:14px/1.5 system-ui,-apple-system,sans-serif}
header{background:#1d4431;color:#fff;padding:26px max(16px,calc((100vw - 1200px)/2))}
h1{font-size:clamp(23px,3vw,34px);line-height:1.13;margin:0 0 7px}
header p{max-width:980px;color:#dbe8dd;margin:0}
main{max-width:1200px;padding:18px 14px 80px;margin:auto}
.tools{position:sticky;top:0;display:flex;align-items:center;flex-wrap:wrap;gap:12px;
background:#f3f5eff2;padding:12px 0;z-index:5;border-bottom:1px solid #d5dfd3}
select,button,textarea{font:inherit;border:1px solid #b1c8b7;border-radius:8px;
padding:9px;color:#224c33;background:#fff}
select{max-width:min(100%,390px)}button{cursor:pointer}
button[aria-pressed=true],#export{background:#1b5037;border-color:#1b5037;color:#fff}
#export{margin-left:auto}
#summary{padding:10px 0;color:#6b796b;font-size:12px}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr));gap:15px}
.card{background:#fff;border:1px solid #d9e3da;border-radius:12px;min-width:0;overflow:hidden}
.picture{height:215px;background:#dfeadf;display:grid;place-items:center}
.picture img{width:100%;height:100%;object-fit:cover}
.picture .fallback{padding:10px;text-align:center;color:#648069;font-size:13px}
.inner{padding:12px;display:grid;gap:10px}
.inner strong{overflow-wrap:anywhere;line-height:1.3}
.meta{display:flex;gap:5px;flex-wrap:wrap}
.meta span{padding:4px 7px;background:#eef3ed;border-radius:6px;color:#536755;font-size:11px}
a{color:#246644;font-size:12px;overflow-wrap:anywhere}
.choices{display:flex;gap:5px;flex-wrap:wrap}.choices button{flex:1;min-width:74px;padding:9px 5px}
textarea{width:100%;height:53px;resize:vertical;font-size:12px}
footer{padding-top:18px;font-size:12px;color:#576c59}
</style></head><body>
<header><h1>Cima Becco · Copertine nazionali G0</h1>
<p>Falesie e pareti vicine, NON foto delle vie. La ricerca nominale può trovare fotografie non pertinenti,
soggetti sbagliati o licenze incompatibili. Queste immagini sono CANDIDATE da verificare: giudizio
visuale ≠ diritto al riuso ≠ conferma della parete precisa. Nessuna decisione pubblica qualcosa.</p>
</header><main><div class="tools">
<label>Falesia <select id="site"></select></label>
<label>Fonte <select id="provider"><option value="">Tutte le fonti</option>
<option>commons</option><option>openverse</option></select></label>
<button id="export" type="button">Esporta valutazioni JSON</button>
</div><div id="summary"></div><div id="cards" class="cards"></div>
<footer>Priorità della revisione: 1) parete della falesia, 2) roccia/parete del contesto territoriale,
3) scarto per strade, edifici, soggetti non pertinenti. Licenze e attribuzione sempre da controllare sulla fonte.</footer></main>
<script id="data" type="application/json">__G0_DATA__</script>
<script>
'use strict';
const data=JSON.parse(document.getElementById('data').textContent), $=id=>document.getElementById(id);
const decisions=new Map();
const tag=(name,className,value)=>{let e=document.createElement(name);if(className)e.className=className;
 if(value!==undefined)e.textContent=String(value);return e;};
const https=s=>typeof s==='string'&&s.startsWith('https://')?s:null;
const key=(site,p)=>site.id+'|'+p.provider+'|'+p.id;
for(const site of data.sites){let opt=tag('option','',site.name+' ('+site.photos.length+')');
 opt.value=site.id;$('site').append(opt);}
function paint(){
 const selected=data.sites.find(s=>s.id===$('site').value);
 const cards=$('cards');cards.replaceChildren();
 if(!selected){$('summary').textContent='Nessun candidato trovato in questo lotto';return;}
 const photos=selected.photos.filter(x=>!$('provider').value||x.provider===$('provider').value);
 const status=()=>{$('summary').textContent=selected.name+' · '+photos.length+' foto candidate · '+
 photos.filter(p=>decisions.has(key(selected,p))).length+' valutate · Lotto '+(data.audit.shard+1)+'/2';};
 status();
 for(const p of photos){
   const box=tag('article','card'),frame=tag('div','picture'),placeholder=tag('span','fallback','Caricamento immagine…');
   let img=tag('img');img.loading='lazy';img.decoding='async';img.alt='Foto candidata: '+p.name;
   img.addEventListener('load',()=>placeholder.remove());
   img.addEventListener('error',()=>{img.remove();placeholder.textContent='Anteprima non disponibile: apri la fonte';});
   frame.append(placeholder,img);
   const preview=https(p.thumbnailUrl)||
     (p.provider==='commons'?'https://commons.wikimedia.org/wiki/Special:FilePath/'+encodeURIComponent(p.id.replaceAll(' ','_'))+'?width=520':null);
   if(preview)img.src=preview;
   else {img.remove();placeholder.textContent='Nessuna anteprima: apri la fonte';}
   const inner=tag('div','inner');inner.append(tag('strong','',p.name||p.id));
   const meta=tag('div','meta');
   for(const item of [p.provider,p.signal,p.license,'rango '+p.rank])meta.append(tag('span','',item||'n.d.'));
   inner.append(meta);
   const link=tag('a','','Apri fotografia e controlla licenza');
   link.href=https(p.sourceUrl)||'#';link.target='_blank';link.rel='noopener noreferrer';inner.append(link);
   const controls=tag('div','choices');
   for(const [code,label] of [['exact','Parete esatta'],['context','Parete vicina'],['reject','Scarta'],['uncertain','Non so']]){
     const b=tag('button','',label);b.type='button';
     b.setAttribute('aria-pressed',String(decisions.get(key(selected,p))?.visualVerdict===code));
     b.onclick=()=>{const old=decisions.get(key(selected,p))||{};
       decisions.set(key(selected,p),{
         siteId:selected.id,provider:p.provider,providerId:p.id,sourceUrl:p.sourceUrl,
         visualVerdict:code,note:old.note||'',rightsVerified:false,publicationAllowed:false});
       for(const control of controls.children)control.setAttribute('aria-pressed',String(control===b));
       status();
     };
     controls.append(b);
   }inner.append(controls);
   const note=tag('textarea');note.placeholder='Note sulla parete o sulla zona';note.value=decisions.get(key(selected,p))?.note||'';
   note.oninput=()=>{const item=decisions.get(key(selected,p));if(item)item.note=note.value;};
   inner.append(note);box.append(frame,inner);cards.append(box);
 }
}
$('site').addEventListener('change',paint);$('provider').addEventListener('change',paint);
$('export').onclick=()=>{
 const output={schema:'cimabecco.national-cover-visual-review-g0.v1',qualityGate:'G0',
  publicationAllowed:false,rightsVerified:false,decisions:[...decisions.values()]};
 const blob=new Blob([JSON.stringify(output,null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob),a=tag('a');
 a.href=url;a.download='cimabecco-national-cover-review-lot-'+(data.audit.shard+1)+'.json';
 a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
};
paint();
</script></body></html>'''


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    report = json.loads(args.source.read_text(encoding="utf-8"))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(render_report(report), encoding="utf-8")
    print("COVER_NATIONAL_REVIEW_G0_OK", args.output)


if __name__ == "__main__":
    main()
