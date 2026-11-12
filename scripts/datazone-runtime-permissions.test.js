const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {loadTypescriptModule}=require('./typescript-module-loader');
const api=loadTypescriptModule(path.resolve(__dirname,'../lib/wecom/datazone-runtime.ts'),{'@/lib/prisma':{prisma:{}},'@/lib/wecom/provider-client':{}});
test('official expiring permission metadata cannot revive expired or malformed grants',()=>{
 const chat='datazone:data:chat',knowledge='datazone:data:knowledge_base',now=1794440000;
 assert.deepEqual(api.effectivePermissionNames({app_permissions:[chat],app_permissions_ext:[{permission_name:knowledge,expire_time:now+10}]},now),[chat,knowledge]);
 for(const expiry of [now,now-1,-1,'0',null,undefined])assert.deepEqual(api.effectivePermissionNames({app_permissions:[chat],app_permissions_ext:[{permission_name:chat,expire_time:expiry}]},now),[]);
 assert.deepEqual(api.effectivePermissionNames({app_permissions_ext:[{permission_name:chat,expire_time:0}]},now),[chat]);
 assert.deepEqual(api.effectivePermissionNames({app_permissions:'forged'},now),[]);
});
