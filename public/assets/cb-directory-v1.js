(()=>{const norm=s=>String(s??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();for(const root of document.querySelectorAll('[data-cb-directory]')){
 const query=root.querySelector('[data-cb-query]'),sort=root.querySelector('[data-cb-sort]'),list=root.querySelector('[data-cb-list]'),count=root.querySelector('[data-cb-count]'),empty=root.querySelector('[data-cb-empty]');
 if(!query||!list||!count||!empty)continue;
 const rows=Array.from(list.querySelectorAll('[data-cb-row]'));
 const metric=(row,key)=>row.dataset[key]!==undefined&&row.dataset[key]!==''?Number(row.dataset[key]):Infinity;
 const update=()=>{const q=norm(query.value);let n=0;for(const row of rows){row.hidden=!(norm(row.dataset.name).includes(q));if(!row.hidden)n++;}
 if(sort){const key=sort.value;rows.sort((a,b)=>key==='name'?a.dataset.name.localeCompare(b.dataset.name,'it'):(metric(a,key)-metric(b,key)||a.dataset.name.localeCompare(b.dataset.name,'it')));for(const row of rows)list.append(row);}
 count.textContent=n+' risultati';empty.hidden=n!==0;};
 query.addEventListener('input',update);sort?.addEventListener('change',update);
}})();