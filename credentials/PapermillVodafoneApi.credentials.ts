import type { ICredentialType, INodeProperties } from 'n8n-workflow';
export class PapermillVodafoneApi implements ICredentialType {
 name='papermillVodafoneApi';displayName='Papermill Vodafone Account';
 properties:INodeProperties[]=[
 {displayName:'Username',name:'username',type:'string',default:'',required:true},
 {displayName:'Password',name:'password',type:'string',typeOptions:{password:true},default:'',required:true},
 {displayName:'Portal Client API Key',name:'apiKey',type:'string',typeOptions:{password:true},default:'',required:true,description:'Use an authorized client key; no embedded key is distributed.'}
 ];
}
