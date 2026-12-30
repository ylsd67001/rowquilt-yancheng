'use strict';
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
const work=path.join(__dirname,'.work');
fs.mkdirSync(work,{recursive:true});
for(const key of ['TMP','TEMP','TMPDIR'])process.env[key]=work;
const {chromium}=require('playwright');
const route=file=>pathToFileURL(path.resolve(__dirname,file)).href;
const browsers={chrome:'C:/Program Files/Google/Chrome/Application/chrome.exe',edge:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'};
const product=process.env.ROWQUILT_HTML;
const artifact=x=>path.join(work,x);
async function run(name,executablePath){
 const b=await chromium.launch({headless:true,executablePath,downloadsPath:work,args:['--disable-background-networking','--disable-component-update','--no-first-run']});
 try{
  const width=1440,height=960;
  const ctx=await b.newContext({offline:true,locale:'zh-CN',acceptDownloads:true,viewport:{width,height}});
  const net=[],errors=[];
  await ctx.route(/^https?:\/\//,r=>{net.push(r.request().url());return r.abort()});
  ctx.on('request',r=>{if(/^(http|ws)/.test(r.url()))net.push(r.url())});
  ctx.on('page',p=>{p.on('pageerror',e=>errors.push(String(e)));p.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,240))})});
  const p=await ctx.newPage();
  p.setDefaultTimeout(5000);
  let n=0;
  const check=(what,v)=>{assert.ok(v,what);n++};
  const loc=id=>p.locator('#'+id),text=id=>loc(id).innerText(),click=id=>loc(id).click(),disabled=id=>loc(id).isDisabled();
  const csvPath=artifact('RowQuilt-update.csv');
  async function download(){
   const [d]=await Promise.all([p.waitForEvent('download'),click('save')]);
   check('file name',d.suggestedFilename()==='RowQuilt-update.csv');await d.saveAs(csvPath);await d.delete();return fs.readFileSync(csvPath,'utf8');
  }
  await p.goto(route('index.html'));
  await click('good');
  check('4 rows and 9 columns',/4 行 × 9 列/.test(await text('details')));
  check('good data',/3 款商品/.test(await text('banner')));
  check('manual gate',await disabled('save'));
  await click('bad');
  console.log(name,await text('banner'),await text('findings'));
  await click('good');await click('model');
  await p.keyboard.press('Escape');await click('out');
  await loc('confirm').check();const downloaded=await download();
  console.log(downloaded);
  check('BOM and canonical fields',downloaded.startsWith('\uFEFFTitle,URL handle,Vendor,Option1 name,Option1 value,SKU,Price,Compare-at price,Status\r\n'));
  check('exact rows',downloaded.includes('"Brass Clip, S",brass-clip,窗台文具,规格,小号,00781,12.50,18.00,draft\r\n'));
  check('trailing blank preserved',downloaded.includes(',grid-notes,,,卡其,PD-002,28.00,35.00,\r\n'));
  if(product){
   const rq=await ctx.newPage();
   rq.setDefaultTimeout(6500);
   await rq.goto(route(product));
   const a=id=>rq.locator('[data-action="'+id+'"]').first();
   const [chooser]=await Promise.all([rq.waitForEvent('filechooser'),a('pick:0').click()]);
   await chooser.setFiles(csvPath);await rq.locator('.z0 .loaded').waitFor();await a('start').click();
   if(await a('run-confirm').count())await a('run-confirm').click();
   await rq.locator('#processing').waitFor({state:'hidden'});await rq.locator('#summary').waitFor();
   console.log('RowQuilt', (await rq.locator('body').innerText()).slice(0,800));
   check('original RowQuilt error count',Number(await rq.locator('#summary .error strong').textContent())===0);
   check('RowQuilt actual item counts',/3 件商品\s*·\s*4 个变体\s*·\s*4 行数据/.test(await rq.locator('body').innerText()));
   check('no warnings or notes',/待核对\s*0\s*提示\s*0/.test(await rq.locator('body').innerText()));
   await rq.close();
  }
  async function paste(input,reason){
   await click('edit');await loc('paste').fill(input);await click('load');
   if(reason){
    check('paste rejected '+reason,reason.test(await text('parseError')));
    await p.keyboard.press('Escape');
   }else check('paste accepted',!await loc('sourceDialog').isVisible());
  }
  async function blocked(input,reason){
   await paste(input);
   check('error shown '+reason,reason.test(await text('findings')));
   check('blocked '+reason,await disabled('save')&&await disabled('out')&&await disabled('confirm'));
  }
  async function widths(label,ws){
   for(const w of ws){
    await p.setViewportSize({width:w,height:880});
    const clipping=await p.evaluate(()=>[document.documentElement.scrollWidth>innerWidth,
      ...Array.from(document.querySelectorAll('button,.intro,.panel>.phead,.mapfoot,dialog[open],.export')).filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>n.id||n.className)]);
    check(label+' '+w+' '+JSON.stringify(clipping),JSON.stringify(clipping)==='[false]');
   }
   await p.setViewportSize({width,height});
  }
  const sizes=[320,360,390,520,720,840,841,980,1200,1440];
  await click('good');
  await click('smart');await click('analyze');
  await widths('ai',sizes);
  const aiTicks=p.locator('#aiRows input');
  check('six inferred fields',await aiTicks.count()===6&&/剩 0 列/.test(await text('aiStatus')));
  check('offline mode',!await loc('wire').isVisible());
  await aiTicks.first().uncheck();await click('acceptAI');
  check('partial apply keeps export locked',await disabled('save')&&await loc('select-0').inputValue()==='');
  await click('analyze');await click('acceptAI');
  check('AI preserves strings and requires consent',/00781/.test(await text('sheet'))&&await disabled('save')&&!await disabled('confirm'));
  await loc('confirm').check();await click('undoAI');
  check('undo restores latest state',await disabled('save')&&await loc('select-0').inputValue()==='');
  await click('smart');await loc('select-5').selectOption('-');await click('analyze');await click('acceptAI');
  check('manual exclusion respected',await loc('select-5').inputValue()==='-'&&!await disabled('confirm'));
  await click('dual');await click('analyze');
  check('conflicting prices, costs withheld',await disabled('acceptAI')&&/6\.00/.test(await text('priceRisk'))&&/成本/.test(await text('aiRows')));
  await p.keyboard.press('Escape');await click('outlier');
  check('D6 discount anomaly',/D6.*8%.*80%/.test(await text('outliers'))&&await disabled('confirm'));
  check('source unchanged',await p.locator('td.unusual').innerText()==='2.80');
  await p.locator('#outliers input').check();check('must also confirm export',!await disabled('confirm')&&await disabled('save'));
  await loc('confirm').check();check('both required',!await disabled('save'));
  await p.locator('#outliers input').uncheck();check('uncheck revokes both',await disabled('confirm')&&await disabled('save'));
  await click('edit');await loc('paste').fill((await loc('paste').inputValue()).replace(',2.80,',',28.00,'));await click('load');
  check('verified input resolved',!(await loc('outliers').isVisible())&&!await disabled('confirm')&&await disabled('save'));
  await click('runBench');
  await widths('bench',[320,390,720,1440]);
  check('local benchmark actual totals',/42 降至 9/.test(await text('score'))&&/错选 0/.test(await text('score')));
  await p.locator('#breakdown button').last().click();
  check('inspect evaluation case',await loc('review').isVisible()&&/对照表 8/.test(await text('details')));
  await p.keyboard.press('Escape');await click('plan');await click('trialOne');
  check('semantic sample has room for model help',/跨境混表/.test(await text('details'))&&await aiTicks.count()<6);
  await p.keyboard.press('Escape');await click('good');
  await widths('good',sizes);
  await loc('confirm').check();
  await loc('select-3').selectOption('SKU');
  check('fresh consent after changing mapping',await disabled('save')&&!await loc('confirm').isChecked());
  check('missing and duplicate target',/缺少 Price/.test(await text('findings'))&&/都指向 SKU/.test(await text('findings')));
  await click('reset');
  check('reset is not approval',!await disabled('confirm')&&await disabled('save'));
  await click('bad');await widths('blocked',sizes);
  check('all six blocked',/6 项问题/.test(await text('banner'))&&await disabled('confirm')&&await disabled('save'));
  for(const ref of ['E1','E2','G3','F3','C3','A4'])check('location '+ref,await p.locator('.issue button').filter({hasText:ref}).count()===1);
  await p.locator('.issue button').filter({hasText:'E2'}).click();
  check('source cell focus',(await p.evaluate(()=>document.activeElement.dataset.ref))==='E2');
  await loc('select-4').selectOption('-');
  check('ignored column excludes both type and collision',/4 项问题/.test(await text('banner'))&&/Price/.test(await text('headsUp')));
  await click('reset');
  await click('model');
  check('JSON cannot repair values automatically',await disabled('apply')&&/拦截/.test(await text('jsonReport')));
  await p.keyboard.press('Escape');
  await click('good');await click('model');
  await widths('model',[320,390,768,1440]);
  const prompt=await loc('prompt').inputValue();
  check('no item values in prompt',prompt.includes('货号')&&!/00781|carry-pouch|PD-001|35\.00|石绿|窗台文具|brass-clip|随行笔袋/.test(prompt));
  const sample=JSON.parse(await loc('candidate').inputValue());
  async function invalidJSON(s,reason){
   await loc('candidate').fill(s);
   check('editing invalidates approval',await disabled('apply'));
   await click('checkJSON');
   check('invalid candidate '+reason,await disabled('apply')&&reason.test(await text('jsonReport')));
  }
  await invalidJSON('markdown '+JSON.stringify(sample),/完整 JSON/);
  await invalidJSON('{}',/版本或列数/);
  await invalidJSON(JSON.stringify(sample.slice(0,-1)),/版本或列数/);
  await invalidJSON('x'.repeat(12001),/超过/);
  for(const [i,change,reason] of [
   [0,'v2',/版本或列数/],[1,['未知','Title'],/列名称/],[2,['Handle','Title'],/重复/],
   [1,['商品名称','Vendor'],/冲突/],[2,['Handle','System'],/白名单/],[3,['货号',null],/缺少 SKU/],
   [4,['售价','Price','9.00'],/结构/],[3,['货号',123],/白名单/],[1,{'商品名称':'Title'},/结构/]
  ]){
   const candidate=sample.slice();candidate[i]=change;
   await invalidJSON(JSON.stringify(candidate),reason);
  }
  await click('example');check('example recovered',!await disabled('apply'));await p.keyboard.press('Escape');
  const base='Title,Handle,SKU,Price\n',row='Notebook,note,00008,28.50';
  await paste('产品名称,URL handle,货号,售价,厂牌注记\n书签,bookmark,00054,9.80,纸序');
  check('unmapped source blocks by default',await disabled('save')&&/请指定目标/.test(await text('findings')));
  await click('model');
  const proposal=JSON.parse(await loc('candidate').inputValue());proposal[5][1]='Vendor';
  await loc('candidate').fill(JSON.stringify(proposal));await click('checkJSON');
  check('preview changes',/1 处变化/.test(await text('jsonReport'))&&/厂牌注记 → Vendor/.test(await text('matrix')));
  await click('apply');check('JSON changes mapping, not approval',await loc('select-4').inputValue()==='Vendor'&&await disabled('save'));
  await click('out');check('unknown column name resolved',/Vendor/.test(await text('sheet'))&&/纸序/.test(await text('sheet')));
  await loc('confirm').check();await loc('select-4').selectOption('-');
  check('ignore is explicit and clears consent',/不导出 1 列/.test(await text('headsUp'))&&!await loc('confirm').isChecked());
  await loc('confirm').check();
  const [updated]=await Promise.all([p.waitForEvent('download'),click('save')]);
  const second=fs.readFileSync(await updated.path(),'utf8');await updated.delete();
  check('ignored source absent',second==='\uFEFFTitle,URL handle,SKU,Price\r\n书签,bookmark,00054,9.80\r\n');
  await paste('\uFEFFTitle,Handle,SKU,Price\r\n"墨水, ""深蓝""\n试用",ink,0001,4.00\r\n');
  check('escaped quotes and line breaks',!await disabled('confirm'));
  await loc('confirm').check();
  const [complex]=await Promise.all([p.waitForEvent('download'),click('save')]);
  check('roundtrip preserves quoted string',fs.readFileSync(await complex.path(),'utf8').includes('"墨水, ""深蓝""\n试用",ink,0001,4.00\r\n'));
  await complex.delete();
  const invalid=[
   ['',/粘贴/],['Title;Handle;SKU;Price\nfoo;foo;001;23',/分隔符/],
   ['Title,SKU\tPrice\nfoo,x,23',/混用/],['Title,SKU\nx',/2 行/],
   [base,/至少/],[base+'"foo,x,2,2',/未闭合/],[base+'"foo"j,x,2,2',/多余字符/],
   [base+'fo"o,x,2,2',/引号位置/],[base+'fo\u200bo,x,2,2',/隐藏/],
   ['Title,title,Handle,SKU,Price\nfoo,foo,x,002,2',/重复/],
   ['Title,,SKU,Price\nfoo,x,002,2',/列名/],
   ['Title,Handle,SKU,Price,Option 2 Name\nfoo,x,002,2,test',/仅支持/],
   ['=x,Handle,SKU,Price\nfoo,x,002,2',/疑似公式/],
   ['x'.repeat(262145),/256 KiB/],[base+'x'.repeat(2049)+',x,2,2',/2,048/],
   [Array.from({length:21},(_,i)=>'Col'+i).join(',')+'\n',/20 列/],
   [base+Array.from({length:201},(_,i)=>'item,slug-'+i+',S'+i+',1').join('\n'),/200 行/]
  ];
  for(const [s,msg] of invalid)await paste(s,msg);
  check('failed paste preserves previous table',/墨水/.test(await text('sheet')));
  for(const [s,msg] of [
   ['Title,SKU,Price\nA,S,1',/缺少 URL handle/],[base+'=1+1,h,1,2',/疑似公式/],
   [base+'＠x,h,1,2',/疑似公式/],[base+'A,HANDLE Bad,1,2',/标识限/],
   [base+'A,abc,1E6,2',/科学计数/],[base+'A,abc,01 ,2',/空白/],
   [base+'A,abc,01,2.123',/金额/],[base+'A,abc,01,',/Price 不能为空/],
   [base+row+'\nB,note,00009,20',/重复标识/],
   [base+row+'\nB,b,00009,20\n,notE,00010,20',/标识限/],
   [base+row+'\nB,b,00009,20\n,note,00010,20',/连续排列/],
   ['Title,Handle,SKU,Price,Status\n'+row+',上架',/只接受/],
   ['Title,Handle,SKU,Price,Option1 name\n'+row+',Size',/成对/],
   ['Title,Handle,SKU,Price,规格名,规格值\n'+row+',Size,S\n,note,09,9,,s',/同款规格值/],
   ['Title,Handle,SKU,Price,规格名,规格值\n'+row+',Size,S\n,note,09,9,Color,L',/规格名称与首行/],
   ['Title,Handle,SKU,Price,规格名,规格值\n'+row+',,S',/需要规格名称/],
   ['Title,Handle,SKU,Price,图片网址\n'+row+',not-a-url',/完整的 HTTP/],
   ['Title,Handle,SKU,Price,图片说明\n'+row+',sample',/对应的图片网址/]
  ])await blocked(s,msg);
  await paste('名称\tHandle\tSKU\tPrice\t图片链接\t图片说明\n<em>夹子</em>\tclip\t0078\t0\thttps://example.invalid/test.png\t图片');
  check('image URL never fetched, HTML handled as text',await p.locator('#sheet em,#sheet img').count()===0&&/夹子/.test(await text('sheet'))&&!await disabled('confirm'));
  check('zero price advisory',/免费/.test(await text('headsUp')));
  await paste(base+Array.from({length:200},(_,i)=>'item,slug-'+i+',S'+i+',1').join('\n'));
  check('200 records',!await disabled('confirm')&&await p.locator('#sheet tbody tr').count()===200);
  check('no app storage',await p.evaluate(()=>localStorage.length===0&&sessionStorage.length===0));
  await ctx.close();assert.deepEqual(errors,[]);assert.deepEqual(net,[]);
  console.log(name,b.version(),n,'assertions passed. No network requests, console errors or page errors.');
 }finally{await b.close()}
}
(async()=>{for(const name of process.argv.length>2?process.argv.slice(2):Object.keys(browsers))await run(name,process.env.BROWSER_EXE||browsers[name])})().catch(e=>{console.error(e);process.exitCode=1});
