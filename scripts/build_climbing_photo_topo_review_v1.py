#!/usr/bin/env python3
"""Generate a self-contained LOCAL review page for G0 photo-topo candidates.

The HTML is a private Actions artifact only (never under public/ or dist/).
It loads original Commons images on the reviewing user's browser and DOES NOT
grant approval, store photographs, write to OSM, or automatically publish.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

SCHEMA = "cimabecco.climbing-photo-topos-source.v1"

HTML = """<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cima Becco — Revisione foto topo OpenClimbing</title>
<style>
:root{font-family:system-ui,-apple-system,sans-serif;color:#183a2c;background:#f2f4ed}
*{box-sizing:border-box}body{margin:0}
header{padding:17px 24px;background:#133f2b;color:white}header h1{font-size:22px;margin:0 0 5px}
header p{font-size:12px;margin:0;color:#d3e1d9}
main{display:grid;grid-template-columns:minmax(260px,330px) minmax(0,1fr);gap:18px;padding:16px;max-width:1650px;margin:auto}
aside,article{background:white;border:1px solid #d9e3d9;border-radius:14px;overflow:hidden}
aside{align-self:start;position:sticky;top:16px;max-height:calc(100vh - 32px);display:flex;flex-direction:column}
aside>label{display:block;padding:13px 14px;font-weight:700;font-size:12px}
aside input{display:block;width:100%;font-size:14px;padding:10px;margin-top:6px;border:1px solid #c7d7cb;border-radius:9px}
#items{overflow:auto}#items button{padding:12px 14px;border:0;border-bottom:1px solid #e8ece8;background:white;text-align:left;width:100%;cursor:pointer}
#items button[aria-pressed=true]{background:#e8f2e8}#items strong{display:block;font-size:13px}#items small{display:block;color:#63766b;margin-top:5px;font-size:11px}
article{padding:17px;min-width:0}
h2{font-size:21px;overflow-wrap:anywhere;margin:0 0 6px}small{color:#60756a}
#image-wrap{display:inline-block;max-width:100%;position:relative;vertical-align:top;background:#d7ddd4}
#photo{max-width:100%;display:block;max-height:77vh;object-fit:contain}
#topos{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
#route-list{display:flex;flex-wrap:wrap;gap:7px;margin:12px 0}
#route-list button{border:1px solid #bfcfc0;border-radius:9px;padding:9px 10px;background:white;cursor:pointer;font-size:12px}
#route-list button[aria-pressed=true]{background:#1d5038;color:white}
#media-links{margin:9px 0 14px;font-size:12px}#media-links a{color:#207146}
.note{padding:10px;border-radius:8px;background:#f3f6ef;color:#54675b;font-size:12px;line-height:1.6}
#selected-id{overflow-wrap:anywhere;font-family:monospace}
@media(max-width:800px){main{grid-template-columns:1fr;padding:10px}aside{position:static;max-height:340px}article{padding:10px}#photo{max-height:60vh}}
</style></head><body>
<header><h1>Cima Becco / Foto topo da riconciliare</h1>
<p>Anteprima privata G0 · Nessuna foto o via è automaticamente pubblicabile. Verificare falesia, settore, nome e licenza Wikimedia.</p></header>
<main>
<aside><label>Cerca una fotografia o una via<input id="search" type="search" placeholder="Nome / file / identificativo…"></label><div id="items"></div></aside>
<article><h2 id="name"></h2><div id="media-links"></div>
<div id="image-wrap"><img id="photo" alt="Fotografia Wikimedia da verificare">
<svg id="topos" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true"></svg></div>
<div id="route-list"></div><p id="selected" class="note"></p>
<p class="note">Le linee sono coordinate 2D sull'immagine originale, non tracce GPS. B = spit, A = sosta, P = chiodo, S = cordino, U = incompleta; non verificano sicurezza, protezioni o numero di rinvii. La fotografia deve essere verificata su Wikimedia prima del riuso.</p></article>
</main>
<script>
'use strict';
const dataset=__DATA__;
const photos=Array.isArray(dataset.photos)?dataset.photos:[];
const image=document.getElementById('photo');
const svg=document.getElementById('topos');
const selectedInfo=document.getElementById('selected');
const photoItems=document.getElementById('items');
let currentPhoto=0;
let currentRoute=null;
function fileUrl(file){
  return 'https://commons.wikimedia.org/wiki/Special:FilePath/'+encodeURIComponent(file.replaceAll(' ','_'))+'?width=1400';
}
function originalUrl(file){
  return 'https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(file.replaceAll(' ','_'));
}
function elem(tag,txt,props={}){
  const el=document.createElement(tag);if(txt!==null)el.textContent=txt;
  for(const [key,val] of Object.entries(props))el.setAttribute(key,String(val));
  return el;
}
function drawLine(parent,a,b,stroke,width,opacity,dotted){
  const line=document.createElementNS('http://www.w3.org/2000/svg','line');
  for(const [k,v] of Object.entries({x1:a.x*1000,y1:a.y*1000,x2:b.x*1000,y2:b.y*1000,
    stroke:stroke,'stroke-width':width,'stroke-linecap':'round',opacity:opacity}))
    line.setAttribute(k,String(v));
  if(dotted)line.setAttribute('stroke-dasharray','12 12');
  parent.append(line);
}
function draw(){
  svg.replaceChildren();
  const photo=photos[currentPhoto];
  if(!photo)return;
  const routes=photo.routes.slice().sort((a,b)=>
    Number(a.sourceRouteId===currentRoute)-Number(b.sourceRouteId===currentRoute));
  for(const r of routes){
    const active=r.sourceRouteId===currentRoute;
    for(let i=1;i<r.points.length;i++){
      const a=r.points[i-1],b=r.points[i];
      drawLine(svg,a,b,'#101d18',active?9:6,active?0.9:0.45,a.dottedNext);
      drawLine(svg,a,b,active?'#f9d55a':'#f3f1e6',active?5:3,active?1:0.5,a.dottedNext);
    }
    if(active){
      for(const p of r.points.filter(p=>p.marker)){
        const circle=document.createElementNS('http://www.w3.org/2000/svg','circle');
        circle.setAttribute('cx',String(p.x*1000));circle.setAttribute('cy',String(p.y*1000));
        circle.setAttribute('r','12');circle.setAttribute('stroke','#fff');
        circle.setAttribute('stroke-width','3');circle.setAttribute('fill','#235640');svg.append(circle);
        const label=document.createElementNS('http://www.w3.org/2000/svg','text');
        label.setAttribute('x',String(p.x*1000));label.setAttribute('y',String(p.y*1000+5));
        label.setAttribute('fill','#fff');label.setAttribute('text-anchor','middle');
        label.setAttribute('font-size','14');label.textContent=p.marker;svg.append(label);
      }
    }
  }
}
function renderPhoto(){
  const item=photos[currentPhoto];if(!item)return;
  currentRoute=item.routes.find(r=>r.sourceRouteId===currentRoute)?.sourceRouteId||item.routes[0]?.sourceRouteId;
  document.getElementById('name').textContent=item.commonsFile;
  image.src=fileUrl(item.commonsFile);
  image.onerror=()=>{image.alt='Fotografia non disponibile sul server Wikimedia Commons'};
  const links=document.getElementById('media-links');links.replaceChildren();
  const original=elem('a','Apri su Wikimedia Commons',{href:originalUrl(item.commonsFile),target:'_blank',rel:'noopener noreferrer'});
  links.append(original,document.createTextNode(' · '+item.routes.length+' vie associate · immagine e diritti da verificare'));
  const buttons=document.getElementById('route-list');buttons.replaceChildren();
  for(const route of item.routes){
    const button=elem('button',(route.name||'Via senza nome')+
      (route.gradeReported?' · '+route.gradeReported:'')+
      ' · '+route.sourceRouteId,{'type':'button','aria-pressed':route.sourceRouteId===currentRoute});
    button.onclick=()=>{currentRoute=route.sourceRouteId;renderPhoto()};
    buttons.append(button);
  }
  const chosen=item.routes.find(r=>r.sourceRouteId===currentRoute);
  selectedInfo.replaceChildren();
  if(chosen){
    selectedInfo.append(document.createTextNode('Via sorgente: '+chosen.sourceRouteId+' · '));
    const match=/^osm:(node|way|relation):([0-9]+)$/.exec(chosen.sourceRouteId);
    if(match)selectedInfo.append(elem('a','Vedi record OpenStreetMap',
      {href:'https://www.openstreetmap.org/'+match[1]+'/'+match[2],target:'_blank',rel:'noopener noreferrer'}));
    selectedInfo.append(document.createTextNode(' · Genitore fonte: '+
      (chosen.sourceParentRelationOsmId??'non risolto')+
      ' · Solo candidata; nessuna corrispondenza G1 approvata'));
  }
  for(const button of buttons.querySelectorAll('button')){
    const match=button.textContent.endsWith(currentRoute);
    button.setAttribute('aria-pressed',String(match));
  }
  for(const button of photoItems.querySelectorAll('button'))
    button.setAttribute('aria-pressed',String(Number(button.dataset.index)===currentPhoto));
  draw();
}
function renderList(){
  const needle=document.getElementById('search').value.trim().toLocaleLowerCase('it');
  photoItems.replaceChildren();
  for(const [index,item] of photos.entries()){
    if(needle&&!([item.commonsFile,...item.routes.flatMap(r=>[r.name||'',r.sourceRouteId])]
      .join(' ').toLocaleLowerCase('it').includes(needle)))continue;
    const button=elem('button',null,{type:'button','data-index':index,
      'aria-pressed':index===currentPhoto});
    button.append(elem('strong',item.commonsFile),
      elem('small',item.routes.length+' vie con tracciato'));
    button.onclick=()=>{currentPhoto=index;currentRoute=null;renderList();renderPhoto()};
    photoItems.append(button);
  }
}
document.getElementById('search').addEventListener('input',renderList);
renderList();renderPhoto();
</script></body></html>
"""


def make_review_html(dataset):
    if not isinstance(dataset, dict) or dataset.get("schema") != SCHEMA or dataset.get("approvedForPublic") is not False:
        raise ValueError("Expect private G0 topo candidates")
    if not isinstance(dataset.get("photos"), list):
        raise ValueError("Missing source photos")
    serial = json.dumps(dataset, ensure_ascii=False, separators=(",", ":"))
    serial = serial.replace("<", r"\u003c").replace(">", r"\u003e").replace("&", r"\u0026")
    return HTML.replace("__DATA__", serial)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--candidates", type=Path, required=True)
    cli.add_argument("--output", type=Path,
                     default=Path("build/climbing-topos/review.html"))
    args = cli.parse_args()
    source = json.loads(args.candidates.read_text(encoding="utf-8"))
    html = make_review_html(source)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(html, encoding="utf-8")
    print("CLIMBING_PHOTO_TOPO_REVIEW_HTML", args.output, len(html))


if __name__ == "__main__":
    main()
