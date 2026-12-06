import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const origin='http://127.0.0.1:5498';
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const style={version:8,sources:{},layers:[{id:'base',type:'background',paint:{'background-color':'#f2ede5'}}]};
const cases=[
  {path:'/trekking/sentiero-italia/tappa-si-p11/',heading:/Pietracamela/,tag:'STRATTONA',scope:'tappa completa',metric:'13 km · +183 m'},
  {path:'/ferrate/colodri-colt/',heading:/Colodri/,tag:'MERENDEROS',scope:'giro completo',metric:'4 km · +280 m',technical:'A/B'},
];
try{
  const outputs=[];
  for(const [i,c] of cases.entries()){
    const width=i===0?390:1440;
    const page=await browser.newPage({viewport:{width,height:900},...(width===390?{isMobile:true,hasTouch:true,deviceScaleFactor:2}:{})});
    page.setDefaultTimeout(9000);
    const errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    await page.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.origin===origin)return r.continue();
      if(u.pathname.startsWith('/styles/'))return r.fulfill({json:style,headers:{'access-control-allow-origin':'*'}});
      return r.abort();
    });
    const badge=page.getByRole('group',{name:'Impegno fisico Cima Becco'});
    const heading=page.getByRole('heading',{name:c.heading,level:1}).first();
    await page.goto(origin+c.path+'?impegno=1');
    await heading.waitFor();
    await badge.waitFor();
    const label=await badge.innerText();
    for(const wanted of [c.tag,c.scope,c.metric,'Non è un grado tecnico.'])assert(label.includes(wanted),label);
    if(c.technical){
      const metricLabel=page.getByText('Difficoltà tecnica · fonte',{exact:true}).first();
      await metricLabel.waitFor();
      assert((await metricLabel.locator('..').innerText()).includes(c.technical));
    }
    assert(await page.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth));
    await page.goto(origin+c.path);
    await heading.waitFor();
    assert.equal(await badge.count(),0);
    assert.deepEqual(errors,[]);
    outputs.push({width,path:c.path,label,off:true});
    await page.close();
  }
  console.log(JSON.stringify(outputs));
}finally{await browser.close()}
