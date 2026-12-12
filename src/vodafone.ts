// Adapted from Papermill (BSD-2-Clause), upstream a6ef8f04df88a0ab6b74adc659991aa3390baf8d.
import { createHash, randomBytes } from 'node:crypto';
import { arr,obj,str,date,fail,MAX_PDF,type Invoice,type Provider } from './core';
import { Http,json,ok,endpoint,type Transport } from './http';
const WEB='https://www.vodafone.de';
const API='https://api.vodafone.de/meinvodafone/v2';
const CLIENT='b0595a44-0726-11ec-9011-9457a55a403c';
const REDIRECT=WEB+'/meinvodafone/services/';
const SCOPE='openid profile webseal user-groups user-accounts validate-token update-email-username account user-data user-subscriptions';
type Credentials={username:string;password:string;apiKey:string};
export function parseAccounts(raw:unknown):string[]{
 const ids=new Set<string>();for(const entry of arr(raw))for(const asset of arr(obj(entry).userAssets??[]))for(const ref of arr(obj(asset).relatedAsset??[])){const r=obj(ref);if(r.entityType==='billingAccount')ids.add(str(r.id).replace('urn:vf-de-dxl-tmf:um:','urn:vf-de:'));}
 if(!ids.size)fail('NO_ACCOUNT','No billing account found.');return [...ids];
}
export function parseVodafone(raw:unknown,account:string):Invoice[]{
 const out:Invoice[]=[];for(const e of arr(obj(raw).invoices)){const x=obj(e);const number=str(x.number);const issued=date(x.date);const docs=arr(x.documents??[]).map(obj).filter(d=>d.category==='invoice');if(!docs.length)continue;if(docs.length!==1)fail('SCHEMA','Ambiguous invoice document.');out.push({id:JSON.stringify(['vodafone',account,number]),number,date:issued,account,document:str(docs[0].documentId),kind:'invoice'});}return out;
}
export class Vodafone implements Provider{
 private accounts:string[]=[];private token='';
 constructor(private credentials:Credentials,private http:Transport=new Http(['www.vodafone.de','api.vodafone.de'])){}
 private async api(path:string){return json(await this.http.request(API+path,{headers:{authorization:'Bearer '+this.token,'x-api-key':this.credentials.apiKey,'x-vf-clientid':'MyVFWeb',accept:'application/json'}}));}
 async connect(){
  if(!this.credentials.apiKey)fail('INPUT','Vodafone portal client API key required.');
  const verifier=randomBytes(32).toString('base64url');const challenge=createHash('sha256').update(verifier).digest('base64url');const state=randomBytes(24).toString('base64url');
  ok(await this.http.request(WEB+'/mint/rest/v60/session/start',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({authnIdentifier:this.credentials.username,credential:this.credentials.password})}));
  const r=await this.http.request(endpoint(WEB+'/mint/oidc/authorize',{response_type:'code',client_id:CLIENT,scope:SCOPE,redirect_uri:REDIRECT,code_challenge:challenge,code_challenge_method:'S256',prompt:'none',state}));
  if(r.status<300||r.status>=400){ok(r);fail('AUTH','Vodafone did not return authorization redirect.');}
  const location=new URL(str(r.headers.get('location')));
  if(location.origin!==WEB||location.pathname!==new URL(REDIRECT).pathname||location.searchParams.get('state')!==state)fail('AUTH','Invalid OAuth redirect or state.');
  if(location.searchParams.has('error'))fail('AUTH','Vodafone requires login or interactive verification.');
  const code=str(location.searchParams.get('code'));
  this.token=str(obj(json(await this.http.request(endpoint(WEB+'/mint/oidc/token',{client_id:CLIENT,grant_type:'authorization_code',redirect_uri:REDIRECT,code,code_verifier:verifier}),{method:'POST'}))).access_token);
  this.accounts=parseAccounts(await this.api('/tmf-api/openid/v4/userinfo'));
 }
 async list(){const out:Invoice[]=[];for(const a of this.accounts)out.push(...parseVodafone(await this.api('/customer/'+encodeURIComponent(a)+'/invoice'),a));return out;}
 async download(i:Invoice){const d=obj(await this.api('/customer/'+encodeURIComponent(i.account)+'/invoiceDocument/'+encodeURIComponent(i.document)));if(str(d.mime).toLowerCase()!=='application/pdf')fail('INVALID_PDF','Unexpected Vodafone MIME type.');const data=d.data;if(typeof data!=='string'||data.length>Math.ceil(MAX_PDF/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(data)||data.length%4!==0)fail('INVALID_PDF','Invalid base64 invoice data.');return Buffer.from(data,'base64');}
}
