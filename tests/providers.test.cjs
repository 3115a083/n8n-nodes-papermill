const test=require('node:test');const assert=require('node:assert/strict');
const {O2}=require('../dist/src/o2');const {Vodafone}=require('../dist/src/vodafone');const {syntheticPdf,pdfInfo}=require('../dist/src/core');
const reply=(body,status=200,headers={})=>({status,headers:new Headers(headers),bytes:Buffer.isBuffer(body)?body:Buffer.from(JSON.stringify(body))});
const cb=(type,options)=>({type,input:[{name:'value',value:''}],output:options?[{name:'options',value:options}]:[]});
test('o2 mocked authentication, listing and original download',async()=>{
 const pdf=syntheticPdf();let step=0;const seeds=[];
 const http={seed:async(u,c)=>seeds.push([u,c]),request:async(u,init)=>{
  const url=new URL(u);switch(step++){
  case 0:assert.equal(url.hostname,'login.o2online.de');return reply({authId:'fixture',stage:'stage-loginLegacy',callbacks:[cb('NameCallback'),cb('ConfirmationCallback',['custom.o2.common.continue'])]});
  case 1:assert.equal(JSON.parse(init.body).callbacks[0].input[0].value,'fixture-user');return reply({authId:'fixture',stage:'stage-passwordInput',callbacks:[cb('PasswordCallback'),cb('ConfirmationCallback',['custom.o2.loginuserbasic.loginbtn'])]});
  case 2:assert.equal(JSON.parse(init.body).callbacks[0].input[0].value,'fixture-password');return reply({tokenId:'fixture-token'});
  case 3:assert.equal(url.pathname,'/vt-login/authenticate/');return reply({},302,{location:'https://www.o2online.de/mein-o2/'});
  case 4:return reply({});
  case 5:assert.equal(url.pathname,'/ecareng/api/startupinfo');return reply({customerData:{customerInfo:{accountInfos:[{subscriptionInfos:[{subscriptionId:42,subscriptionType:'MOBILE',active:true}]}]}}});
  case 6:assert.equal(init.headers['ecareng-selected-subscription'],'42');return reply({invoices:[{date:[2026,12,1],billDocuments:[{billNumber:'TEST1',documentType:'BILL'}]}]});
  case 7:assert.equal(url.searchParams.get('billNumber'),'TEST1');return reply(pdf);
  default:throw Error('Unexpected request');
 }}};
 const p=new O2({username:'fixture-user',password:'fixture-password'},http);await p.connect();const list=await p.list();assert.equal(list.length,1);assert.deepEqual(await p.download(list[0]),pdf);assert.equal(seeds.length,1);assert.equal(step,8);
});
test('Vodafone mocked PKCE authentication, listing and original download',async()=>{
 const pdf=syntheticPdf();let step=0;let challenge;
 const http={seed:async()=>{},request:async(u,init)=>{const url=new URL(u);switch(step++){
 case 0:assert.equal(JSON.parse(init.body).authnIdentifier,'fixture-user');return reply({});
 case 1:challenge=url.searchParams.get('code_challenge');return reply({},302,{location:'https://www.vodafone.de/meinvodafone/services/?code=fixture&state='+encodeURIComponent(url.searchParams.get('state'))});
 case 2:assert.equal(require('node:crypto').createHash('sha256').update(url.searchParams.get('code_verifier')).digest('base64url'),challenge);return reply({access_token:'fixture-token'});
 case 3:assert.equal(init.headers.authorization,'Bearer fixture-token');return reply([{userAssets:[{relatedAsset:[{entityType:'billingAccount',id:'urn:vf-de-dxl-tmf:um:123'}]}]}]);
 case 4:return reply({invoices:[{number:'TEST2',date:'2026-12-01',documents:[{documentId:'D',category:'invoice'}]}]});
 case 5:return reply({mime:'application/pdf',data:pdf.toString('base64')});
 default:throw Error('Unexpected request');
 }}};
 const p=new Vodafone({username:'fixture-user',password:'fixture-password',apiKey:'fixture-key'},http);await p.connect();const list=await p.list();assert.equal(list.length,1);assert.deepEqual(await p.download(list[0]),pdf);assert.equal(step,6);assert.equal(pdfInfo(pdf,'vodafone','TEST2').sha256.length,64);
});
test('o2 challenge stops without further authentication calls',async()=>{let calls=0;const p=new O2({username:'fixture',password:'fixture'},{seed:async()=>{},request:async()=>{calls++;return reply({authId:'fixture',stage:'stage-selectMSISDN1',callbacks:[]})}});await assert.rejects(p.connect(),/SMS/);assert.equal(calls,1);});
test('Vodafone wrong OAuth state stops before token exchange',async()=>{let calls=0;const p=new Vodafone({username:'fixture',password:'fixture',apiKey:'fixture'},{seed:async()=>{},request:async()=>++calls===1?reply({}):reply({},302,{location:'https://www.vodafone.de/meinvodafone/services/?code=fixture&state=wrong'})});await assert.rejects(p.connect(),/state/);assert.equal(calls,2);});
