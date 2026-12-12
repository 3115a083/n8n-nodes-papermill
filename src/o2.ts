// Adapted from Papermill (BSD-2-Clause), upstream a6ef8f04df88a0ab6b74adc659991aa3390baf8d.
import { arr, obj, str, date, fail, type Invoice, type Provider } from './core';
import { Http, json, ok, endpoint, type Transport } from './http';
const LOGIN='https://login.o2online.de';
const PORTAL='https://www.o2online.de';
const AUTH=endpoint(LOGIN+'/signin/json/realms/root/realms/o2/authenticate',{goto:PORTAL+'/mein-o2/'});
type Credentials={username:string;password:string;deviceToken?:string};
export function parseSubscriptions(raw:unknown):string[] {
  const accounts=arr(obj(obj(obj(raw).customerData).customerInfo).accountInfos??[]);
  const ids=new Set<string>();
  for(const a of accounts) for(const s of arr(obj(a).subscriptionInfos??[])) {
    const x=obj(s);
    if(x.subscriptionType==='MOBILE' && x.active===true) {
      if(!Number.isSafeInteger(x.subscriptionId) || Number(x.subscriptionId)<=0)fail('SCHEMA','Invalid subscription ID.');
      ids.add(String(x.subscriptionId));
    }
  }
  if(!ids.size)fail('NO_ACCOUNT','No active mobile subscription found.');
  return [...ids];
}
export function parseO2(raw:unknown, account:string):Invoice[] {
  const result:Invoice[]=[];
  for(const entry of arr(obj(raw).invoices)) {
    const x=obj(entry); const issued=date(x.date); const docs=arr(x.billDocuments??[]);
    if(!docs.length)continue;
    const d=obj(docs[0]);const number=str(d.billNumber);const kind=str(d.documentType);
    result.push({id:JSON.stringify(['o2',account,number]),number,date:issued,account,document:number,kind});
  } return result;
}
type Callback={type:unknown;output:unknown;input:unknown};
function output(c:Callback,key:string):unknown {return arr(c.output??[]).map(obj).find(x=>x.name===key)?.value;}
function set(c:Callback,value:unknown){const inputs=arr(c.input);if(inputs.length!==1)fail('SCHEMA','Unexpected authentication callback input.');obj(inputs[0]).value=value;}
export function fillStage(raw:unknown,credentials:Credentials):unknown {
  const x=obj(raw);const stage=str(x.stage);
  const callbacks=arr(x.callbacks).map(v=>obj(v) as Callback);
  if(stage.startsWith('stage-smsLoginPage') || stage==='stage-selectMSISDN1') fail('MFA_REQUIRED','o2 requires interactive SMS verification. Complete the provider login manually.');
  if(callbacks.some(c=>typeof output(c,'message')==='string' && String(output(c,'message')).includes('startProofOfWork')))
    fail('CHALLENGE_REQUIRED','o2 returned an interactive verification challenge; no automated challenge handling.');
  const byType=(t:string)=>{const cs=callbacks.filter(c=>c.type===t);if(cs.length!==1)fail('SCHEMA','Missing or ambiguous authentication callback.');return cs[0];};
  const remember=callbacks.find(c=>output(c,'id')==='_remember_od');if(remember)set(remember,'checked');
  let label:string;
  if(stage==='stage-loginLegacy'){set(byType('NameCallback'),credentials.username);label='custom.o2.common.continue';}
  else if(stage==='stage-passwordInput'){set(byType('PasswordCallback'),credentials.password);label='custom.o2.loginuserbasic.loginbtn';}
  else return fail('AUTH_STAGE','Unsupported o2 authentication stage.');
  const confirm=byType('ConfirmationCallback');const index=arr(output(confirm,'options')).indexOf(label);
  if(index<0)fail('SCHEMA','Authentication confirmation option missing.');
  set(confirm,index);
  return {authId:str(x.authId),stage,callbacks};
}
export class O2 implements Provider {
  private accounts:string[]=[];
  constructor(private credentials:Credentials,private http:Transport=new Http(['login.o2online.de','www.o2online.de'])){}
  private api(path:string,account?:string){return this.http.request(PORTAL+path,{headers:{accept:'application/json',referer:PORTAL+'/mein-o2/ecare/',...(account?{'ecareng-selected-subscription':account}:{})}});}
  async connect(){
    if(this.credentials.deviceToken){if(!/^[A-Za-z0-9._~-]+$/.test(this.credentials.deviceToken))fail('INPUT','Invalid device token format.');await this.http.seed(LOGIN+'/', 'device-jwt-c='+this.credentials.deviceToken+'; Path=/; Secure');}
    let body:unknown=undefined;let token='';
    for(let i=0;i<12;i++){
      const r=obj(json(await this.http.request(AUTH,{method:'POST',headers:{accept:'application/json','accept-language':'en-US','accept-api-version':'protocol=1.0,resource=2.1','x-requested-with':'XMLHttpRequest','x-username':'anonymous','x-password':'anonymous','x-nosession':'true','content-type':'application/json'},body:body===undefined?'':JSON.stringify(body)})));
      if(typeof r.tokenId==='string' && r.tokenId){token=r.tokenId;break;}
      body=fillStage(r,this.credentials);
    }
    if(!token || !/^[^\s;\r\n]+$/.test(token))fail('AUTH','o2 authentication not completed.');
    await this.http.seed(LOGIN+'/', 'ciamsessionid='+token+'; Path=/; Secure');
    let url=endpoint(PORTAL+'/vt-login/authenticate/',{clientId:'U-469-b2c_portal_care','target-app':''});
    for(let i=0;i<8;i++){const r=await this.http.request(url,{headers:{accept:'text/html,application/xhtml+xml'}});if(r.status>=300&&r.status<400){url=new URL(str(r.headers.get('location')),url).href;continue;}ok(r);this.accounts=parseSubscriptions(json(await this.api('/ecareng/api/startupinfo')));return;}
    fail('REDIRECT','o2 redirect limit reached.');
  }
  async list(){const out:Invoice[]=[];for(const account of this.accounts)out.push(...parseO2(json(await this.api('/vt-billing/api/invoiceinfo',account)),account));return out;}
  async download(i:Invoice){return ok(await this.http.request(endpoint(PORTAL+'/vt-billing/api/billdocument',{billNumber:i.document,documentType:i.kind}),{headers:{accept:'application/pdf','ecareng-selected-subscription':i.account}})).bytes;}
}
