import type { IExecuteFunctions, INodeExecutionData, INodeType, INodeTypeDescription } from 'n8n-workflow';
// n8n types are compile-time only. The host supplies the execution context.
import type { NodeConnectionTypes } from 'n8n-workflow';
const MAIN = 'main' as typeof NodeConnectionTypes.Main;
import { fail,pdfInfo,safeError,select,syntheticPdf,type Provider } from '../src/core';
import { O2 } from '../src/o2';
import { Vodafone } from '../src/vodafone';
export class Papermill implements INodeType {
 description:INodeTypeDescription={
 displayName:'Papermill',name:'papermill',group:['input'],version:1,description:'Retrieve original invoices from supported customer portals',defaults:{name:'Papermill'},inputs:[MAIN],outputs:[MAIN],
 credentials:[
 {name:'papermillO2Api',required:true,displayOptions:{show:{provider:['o2'],operation:['connection','list','download']}}},
 {name:'papermillVodafoneApi',required:true,displayOptions:{show:{provider:['vodafone'],operation:['connection','list','download']}}}
 ],
 properties:[
 {displayName:'Operation',name:'operation',type:'options',noDataExpression:true,options:[{name:'Test Connection',value:'connection',action:'Test portal connection'},{name:'List Invoices',value:'list',action:'List invoices'},{name:'Download Invoices',value:'download',action:'Download invoices'},{name:'Test Processing (Offline)',value:'fixture',action:'Generate synthetic test invoice'},{name:'Validate Input PDF (Offline)',value:'validate',action:'Validate input PDF'}],default:'connection'},
 {displayName:'Provider',name:'provider',type:'options',noDataExpression:true,options:[{name:'o2 Germany (Mobile)',value:'o2'},{name:'Vodafone Germany',value:'vodafone'}],default:'o2',displayOptions:{show:{operation:['connection','list','download']}}},
 {displayName:'Since (YYYY-MM-DD)',name:'since',type:'string',default:'',displayOptions:{show:{operation:['list','download']}}},
 {displayName:'Limit',name:'limit',type:'number',default:1,typeOptions:{minValue:1,maxValue:100},displayOptions:{show:{operation:['list','download']}}},
 {displayName:'Invoice ID (Optional)',name:'invoiceId',type:'string',default:'',displayOptions:{show:{operation:['download']}}},
 {displayName:'Input Binary Field',name:'binaryField',type:'string',default:'data',displayOptions:{show:{operation:['validate']}}}
 ]};
 async execute(this:IExecuteFunctions):Promise<INodeExecutionData[][]>{
 const results:INodeExecutionData[]=[];
 // One execution item per invocation to avoid repeated portal logins and downloads.
 if(this.getInputData().length!==1)throw new Error('Exactly one input item is required.');
 try{
 const op=String(this.getNodeParameter('operation',0));
 if(op==='fixture'||op==='validate'){
 const bytes=op==='fixture'?syntheticPdf():await this.helpers.getBinaryDataBuffer(0,String(this.getNodeParameter('binaryField',0)));
 const info=pdfInfo(bytes,'test','synthetic');
 results.push({json:{...info,test:true,source:op},binary:{data:await this.helpers.prepareBinaryData(bytes,info.filename,info.mimeType)},pairedItem:{item:0}});
 return [results];
 }
 const provider=String(this.getNodeParameter('provider',0));
 if(provider!=='o2'&&provider!=='vodafone')fail('INPUT','Unknown provider.');
 const c=await this.getCredentials(provider==='o2'?'papermillO2Api':'papermillVodafoneApi');
 const username=String(c.username??'');const password=String(c.password??'');
 if(!username||!password)fail('INPUT','Credentials incomplete.');
 const p:Provider=provider==='o2'?new O2({username,password,deviceToken:String(c.deviceToken??'')}):new Vodafone({username,password,apiKey:String(c.apiKey??'')});
 await p.connect();
 if(op==='connection')return [[{json:{provider,connected:true},pairedItem:{item:0}}]];
 if(op!=='list'&&op!=='download')fail('INPUT','Unknown operation.');
 const selected=select(await p.list(),String(this.getNodeParameter('since',0)),Number(this.getNodeParameter('limit',0)),op==='download'?String(this.getNodeParameter('invoiceId',0)):'');
 for(const invoice of selected){
 const meta={provider,invoiceId:invoice.id,invoiceNumber:invoice.number,issuedOn:invoice.date,test:false};
 if(op==='list'){results.push({json:meta,pairedItem:{item:0}});continue;}
 const bytes=await p.download(invoice);const info=pdfInfo(bytes,provider,invoice.number);
 results.push({json:{...meta,...info},binary:{data:await this.helpers.prepareBinaryData(bytes,info.filename,info.mimeType)},pairedItem:{item:0}});
 }
 return [results];
 }catch(e){const error=safeError(e);if(this.continueOnFail())return [[{json:{success:false,errorCode:error.code,message:error.message},pairedItem:{item:0}}]];throw new Error(error.code+': '+error.message);}
 }
}
