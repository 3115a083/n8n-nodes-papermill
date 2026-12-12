import type { ICredentialType, INodeProperties } from 'n8n-workflow';
export class PapermillO2Api implements ICredentialType {
 name='papermillO2Api';displayName='Papermill o2 Account';
 properties:INodeProperties[]=[
 {displayName:'Username',name:'username',type:'string',default:'',required:true},
 {displayName:'Password',name:'password',type:'string',typeOptions:{password:true},default:'',required:true},
 {displayName:'Existing Trusted Device Token (Optional)',name:'deviceToken',type:'string',typeOptions:{password:true},default:'',description:'Only a token issued for your own trusted device. Interactive verification is not automated.'}
 ];
}
