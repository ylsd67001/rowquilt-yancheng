'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const c=require('./core.cjs');
const {launch,settings,scrub,requestModel}=require('./serve.cjs');
const t=k=>c.parse(c.samples[k]);
function local(){
 const stats=c.benchmark(),known=new Set(c.classifier.corpus.map(v=>c.normalize(v.name)));
 const alerts=table=>c.unusualDiscounts(table,c.autoMap(table.header));
 const batch=t('outlier'),risk=alerts(batch);
 assert.equal(c.inspect(batch,c.autoMap(batch.header)).errors.length,0);
 assert.equal(risk.length,1);assert.equal(risk[0].ref,'D6');assert.equal(risk[0].percent,'8%');assert.equal(risk[0].usual,'80%');
 assert.equal(alerts(c.parse(c.samples.outlier.replace(',2.80,',',28.00,'))).length,0);
 assert.equal(alerts({...batch,rows:batch.rows.slice(0,6)}).length,0);
 assert.equal(stats.count,48);assert.equal(stats.raw,42);assert.equal(stats.assisted,9);assert.equal(stats.mistakes,0);assert.equal(stats.intercepted,8);
 const rows=stats.all.flatMap(o=>o.fields);
 assert.equal(new Set(rows.map(row=>c.normalize(row[0]))).size,48);
 for(const [h,truth,base,assisted] of rows){
  if(!base)assert(!known.has(c.normalize(h)),'evaluation overlap '+h);
  if(assisted)assert.equal(assisted,truth);
 }
 for(const [i,o] of stats.all.entries()){
  const {input,expected}=c.exam(i);
  const p=c.parse(input),base=c.autoMap(p.header);
  assert.equal(c.inspect(p,expected).errors.length,0);
  const predicted=c.mergeAdvice(base,c.recommend(p,base),new Set(base.keys()));
  assert.equal(predicted.filter((v,j)=>v!==expected[j]).length,o.assisted);
  assert.deepEqual(c.mergeAdvice(base,c.recommend(p,base,expected),new Set()),base);
 }
 const amb=t('dual'), map=c.autoMap(amb.header);
 for(const k of c.targets){
  const possible=c.recommend(amb,map,['SKU','Title',null,k,'Price','Price',null]);
  assert.equal(possible[4].key,'');assert.equal(possible[5].key,'');assert.equal(possible[0].key,'Title');
  assert(c.inspect(amb,c.mergeAdvice(map,possible,new Set(map.keys()))).errors.length>0);
 }
 const dup=c.parse('unknown,unknown2\n纸序,纸序');
 assert(c.recommend(dup,['',''],['Vendor','Vendor']).every(r=>!r.key));
 const reversed=c.parse('商品现售价,吊牌价\n22.00,8.00');
 assert(c.recommend(reversed,['',''],['Price','Compare-at price']).every(r=>!r.key));
 const masked=c.outbound(c.parse('用户电话,ab@c.com,收件地址,订单13812345678\n1,2,3,4'));
 assert(masked.every(v=>v.name==='已隐藏'));
 assert.throws(()=>scrub({columns:masked,rows:[]}));
 assert.throws(()=>scrub({columns:[{...masked[0],name:'abc@x.com'},...masked.slice(1)]}));
 assert.throws(()=>scrub({columns:[{...masked[0],other:1},...masked.slice(1)]}));
 assert.throws(()=>c.validateReply([['B','Title']],1));
 assert.throws(()=>c.validateReply([['A','Title',1]],1));
 assert.throws(()=>c.validateReply([['A','Unknown']],1));
 assert.throws(()=>settings({RQ_API_BASE:'http://example.invalid/v1'}));
 console.log('Offline test | exact: %d correct | assisted: %d correct, %d abstained, %d wrong | held: %d/%d',48-stats.raw,48-stats.assisted,stats.assisted-stats.mistakes,stats.mistakes,stats.intercepted,c.traps.length);
 if(process.argv.includes('--report')){
  const report={scope:'RowQuilt 自拟样表，本地规则与近邻分类对照。非平台记录。',method:'表头字符 TF-IDF 近邻加类型与冲突检查。保留明确对应，假定采纳所有允许项。人工待修正列包括未选和错选。',labels:['表头','预设答案','精确匹配','加本地近邻后'],...stats,additional:c.traps};
  fs.writeFileSync(path.join(__dirname,'本地对照.json'),JSON.stringify({...report,risk},null,2)+'\n');
 }
}
async function integration(){
 const temp=path.join(__dirname,'.work');
 fs.mkdirSync(temp,{recursive:true});
 for(const k of ['TMP','TEMP','TMPDIR'])process.env[k]=temp;
 const {chromium}=require('playwright');
 const conf=settings({RQ_API_BASE:'https://example.invalid/v1',RQ_MODEL:'fixture',RQ_API_KEY:'test-only-placeholder',RQ_IN_RATE:'1.1',RQ_OUT_RATE:'2.2'});
 const fail=async()=>new Response('private-error',{status:401});
 const parts=c.outbound(t('smart'));
 const r=await requestModel(conf,parts,fail);assert.match(r.message,/401/);assert(!r.message.includes('private-error'));
 await assert.rejects(requestModel(conf,parts,async()=>Response.json({choices:[{message:{content:'not JSON'}}]})));
 let count=0;const seen=[];
 const fake=async(url,init)=>{
  assert.equal(url,'https://example.invalid/v1/chat/completions');assert.equal(init.headers.Authorization,'Bearer '+conf.key);
  assert.equal(init.redirect,'error');assert.equal(JSON.parse(init.body).model,'fixture');
  const names=JSON.parse(JSON.parse(init.body).messages[1].content);
  assert(!/00781|28\.00|纸序|brass-mark|亚麻手帐/.test(init.body));seen.push(names);
  const answer=count++?['Title','URL handle','SKU','Price','Price','Price','Vendor']:c.evalKeys;
  return Response.json({id:'id-redacted-test-123456',usage:{prompt_tokens:200,completion_tokens:40,total_tokens:240},choices:[{message:{content:JSON.stringify(answer.map((v,i)=>[names[i].id,v]))}}]});
 };
 const {server,url}=await launch(conf,fake);
 let b;
 try{
  const doc=await (await fetch(url)).text();
  assert(!doc.includes(conf.key));assert(!doc.includes('bridge-config'));const session=JSON.parse(doc.match(/const localBridge=({[^\n]+});/)[1]).session;
  const post=(columns,origin=url,key=session)=>fetch(url+'/api/review',{method:'POST',headers:{'Content-Type':'application/json',origin,'x-rq-session':key},body:JSON.stringify({columns})});
  assert.equal((await post(parts,url,'invalid')).status,403);assert.equal((await post(parts,'https://example.org')).status,403);
  assert.equal((await post([...parts,{...parts[0],rows:[]}])).status,400);assert.equal(count,0);
  b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--disable-component-update','--no-first-run']});
  const p=await b.newPage({acceptDownloads:true});
  const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('request',r=>{if(!r.url().startsWith(url+'/')&&!r.url().startsWith('blob:'))errs.push(r.url())});
  p.setDefaultTimeout(4500);
  await p.goto(url);await p.click('#plan');await p.click('#trialOne');
  assert.equal(count,0);assert(await p.isDisabled('#askCloud'));
  await p.check('#allowSend');const field=p.locator('#safeHeaders input').last();await field.fill('label');assert(await p.isDisabled('#askCloud'));await field.fill('Trademark owner');
  const request=async()=>{
   await p.check('#allowSend');await p.click('#askCloud');
   await p.waitForFunction(()=>document.querySelector('#netStatus').textContent.includes('240 tokens'));
   assert(await p.isDisabled('#askCloud'));
  };
  await request();
  assert.equal(count,1);assert.equal(seen[0].length,6);
  assert.match(await p.innerText('#aiStatus'),/剩 0 列/);
  await p.click('#acceptAI');assert(await p.isDisabled('#save'));assert.equal(await p.inputValue('#select-5'),'Vendor');
  await p.click('#plan');await p.click('#trialTwo');await request();
  assert.equal(count,2);assert(await p.isDisabled('#acceptAI'));assert.match(await p.innerText('#aiRows'),/未采纳 Price/);
  const [download]=await Promise.all([p.waitForEvent('download'),p.click('#evidence')]);
  const text=fs.readFileSync(await download.path(),'utf8');assert(!text.includes(conf.key));assert(!/00781|28\.00|纸序|brass-mark|亚麻手帐|Trademark/.test(text));
  const data=JSON.parse(text).records;
  const [md]=await Promise.all([p.waitForEvent('download'),p.click('#humanLog')]);
  const summary=fs.readFileSync(await md.path(),'utf8');
  assert(summary.includes('跨境混表、两列售价两种标准测试')&&summary.includes('Trademark owner')&&summary.includes('0.000308'));
  assert(!summary.includes(conf.key)&&!summary.includes('00781')&&!summary.includes('亚麻手帐'));
  assert.equal(data.length,2);assert(data.every(x=>x.standard&&x.estimatedCNY===.000308&&x.paidCNY===null&&x.totalTokens===240&&x.differencesFromExpected===0));
  assert(data[0].localDifferences>=1);assert(!data[0].blockedAfterSuggestions);assert(data[1].blockedAfterSuggestions);
  assert.equal((await post(parts)).status,429);assert.equal(count,2);assert.deepEqual(errs,[]);
  console.log('Loopback fixture only | consent, content minimization, errors, refusal, 2-call limit, redacted export and rate math passed. No platform calls.');
 }finally{if(b)await b.close();server.closeAllConnections();server.close()}
}
local();
if(process.argv.includes('--browser'))integration().catch(e=>{console.error(e);process.exitCode=1});
