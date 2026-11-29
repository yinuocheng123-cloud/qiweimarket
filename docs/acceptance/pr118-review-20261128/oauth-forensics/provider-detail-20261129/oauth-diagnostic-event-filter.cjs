'use strict';
// One-time proposed SERVER-LOCAL log filter. Not executed on production.
// stdin -> allowlisted JSON lines on stdout; no network, filesystem or subprocess access.
const iso = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value));
const code = value => typeof value === 'string' && /^(?:WECOM_-?\d{1,7}|HTTP_[1-5]\d{2}|P\d{4}|INVALID_RESPONSE|SUITE_TICKET_MISSING|SUITE_TICKET_EXPIRED|SUITE_TOKEN_MISSING|OAUTH_CODE_MISSING|EMPLOYEE_IDENTITY_INCOMPLETE|UNCLASSIFIED)$/.test(value);
function sanitize(x) {
  if(!x || x.scope!=='wecom_oauth' || x.event!=='WECOM_OAUTH_CALLBACK_FAILED' || !iso(x.at) || !/^[a-f0-9]{16}$/.test(x.correlation)) return null;
  return {
    scope:'wecom_oauth',event:'WECOM_OAUTH_CALLBACK_FAILED',at:x.at,correlation:x.correlation,
    errorType:['WecomProviderError','WecomAuthorizationOperationError','Error','TypeError','PrismaClientKnownRequestError'].includes(x.errorType)?x.errorType:'UnknownError',
    errorCode:code(x.errorCode)?x.errorCode:'UNCLASSIFIED',
    operation:['suite_access_token','oauth_employee_identity'].includes(x.operation)?x.operation:'unknown',
    httpStatus:Number.isInteger(x.httpStatus)&&x.httpStatus>=100&&x.httpStatus<=599?x.httpStatus:null,
    providerErrorCode:Number.isSafeInteger(x.providerErrorCode)&&Math.abs(x.providerErrorCode)<=9999999?x.providerErrorCode:null,
    requestStartedAt:iso(x.requestStartedAt)?x.requestStartedAt:null,
    responseReceivedAt:iso(x.responseReceivedAt)?x.responseReceivedAt:null
  };
}
module.exports={sanitize};
if(require.main===module) {
  if(process.argv.length!==3||process.argv[2]!=='--filter') throw Error('EXPLICIT_FILTER_ARGUMENT_REQUIRED');
  const lines=require('node:readline').createInterface({input:process.stdin,crlfDelay:Infinity});
  lines.on('line',line=>{
    // Support docker logs --timestamps; never output unparsed original text.
    const body=line.startsWith('{')?line:line.slice(line.indexOf(' ')+1);
    if(!body.startsWith('{')) return;
    let value;try{value=JSON.parse(body);}catch{return;}
    const safe=sanitize(value);if(safe)process.stdout.write(JSON.stringify(safe)+'\n');
  });
}
