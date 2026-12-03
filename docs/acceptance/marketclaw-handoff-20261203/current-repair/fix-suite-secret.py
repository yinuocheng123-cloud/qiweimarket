import os,sys,json,re,shlex,socket,http.client,subprocess,time,getpass,warnings
import pathlib,stat,fcntl,signal,copy,urllib.request
ROOT=pathlib.Path('/opt/marketclaw')
OUT=pathlib.Path(__file__).resolve().parent
KEY='WECOM_SUITE_SECRET'
SHA='5e21061809d6fa3991da13aae4f3cab24c148a9f'
IMAGE='sha256:cc73c1af6db1dfb04a79dc1916cdb8f5cc0a041ff056d773bf586044ea84dd0d'
phase='PREFLIGHT'; version=''; original=None; new_id=None; dirty=False
saved={}; changed=[]; temp_name=''; old_name=''
class LocalDocker(http.client.HTTPConnection):
 def connect(self):
  self.sock=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM)
  self.sock.settimeout(60);self.sock.connect('/var/run/docker.sock')
def api(method,url,data=None,missing=False):
 c=LocalDocker('localhost',timeout=60)
 try:
  c.request(method,version+url,None if data is None else json.dumps(data),{'Content-Type':'application/json'})
  r=c.getresponse();b=r.read()
  if missing and r.status==404:return None
  if not 200<=r.status<300:raise RuntimeError('DOCKER_OPERATION_FAILED')
  return json.loads(b) if b else None
 finally:c.close()
def need(ok):
 if not ok:raise RuntimeError('CHECK_FAILED')
def tell(s):
 try:print(s,flush=True)
 except OSError:pass
def inspect(ref):return api('GET','/containers/'+ref+'/json',missing=True)
def post(cid,action):return api('POST','/containers/'+cid+'/'+action)
def path(s):
 p=pathlib.Path(s).resolve();need(p.is_relative_to(ROOT));return p
def read(p):
 s=p.stat();need(stat.S_ISREG(s.st_mode) and s.st_uid==0 and s.st_nlink==1 and s.st_size<2097152)
 return p.read_bytes()
def value(b,k):
 rows=re.findall(rb'(?m)^[ \t]*(?:export[ \t]+)?'+k.encode()+rb'[ \t]*=(.*)$',b)
 need(len(rows)==1);v=shlex.split(rows[0].decode(),comments=True);need(len(v)==1);return v[0]
def env(a):return dict(x.split('=',1) for x in a['Config']['Env'])
def save(name,b):
 with open(OUT/name,'xb') as f:f.write(b);f.flush();os.fsync(f.fileno())
 os.chmod(OUT/name,0o600)
def atomic(p,b):
 t=p.with_name(p.name+'.'+OUT.name+'.tmp');t.unlink(missing_ok=True)
 with open(t,'xb') as f:
  os.fchmod(f.fileno(),stat.S_IMODE(p.stat().st_mode));os.fchown(f.fileno(),p.stat().st_uid,p.stat().st_gid)
  f.write(b);f.flush();os.fsync(f.fileno())
 os.replace(t,p)
 fd=os.open(p.parent,os.O_DIRECTORY)
 try:os.fsync(fd)
 finally:os.close(fd)
def cli(args):
 r=subprocess.run(args,capture_output=True,check=True,timeout=45,env={'PATH':os.environ['PATH'],'HOME':'/root'})
 need('compose' in args and 'config' in args and '--no-interpolate' not in args)
 need(all(len(m[0])%2==0 for m in re.finditer(rb'\$+',r.stdout)))
 return json.loads(r.stdout.replace(b'$$',b'$'))
def mounts(a):
 return sorted((m['Type'],m.get('Name',''),m['Source'],m['Destination'],m['RW'],m.get('Propagation','')) for m in a['Mounts'])
def netshape(a):
 return {k:(v['NetworkID'],sorted(v.get('Aliases') or [])) for k,v in a['NetworkSettings']['Networks'].items()}
def wait_health(cid):
 for n in range(90):
  a=inspect(cid)
  if a and a['State'].get('Health',{}).get('Status')=='healthy':return a
  if not a or a['State']['Status'] in ('exited','dead'):raise RuntimeError('APP_STOPPED')
  time.sleep(2)
 raise RuntimeError('HEALTH_TIMEOUT')
def edge_health():
 req=urllib.request.Request('http://127.0.0.1:'+str(port)+'/api/health',headers={'Host':'market.zhengmu.cn'})
 with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req,timeout=8) as r:
  need(r.status==200 and json.load(r).get('status')=='ok')
def others():
 return {c['Id']:c['State'] for c in api('GET','/containers/json?all=1') if c['Id']!=original['Id'] and c['Id']!=new_id}
def body(a):
 b=copy.deepcopy(a['Config']);b['Image']=a['Image'];b['HostConfig']=copy.deepcopy(a['HostConfig'])
 b['NetworkingConfig']={'EndpointsConfig':{k:{q:v[q] for q in ('Aliases','IPAMConfig','Links','DriverOpts') if v.get(q) is not None} for k,v in a['NetworkSettings']['Networks'].items()}}
 return b
def same(x,y):return json.dumps(x,sort_keys=True)==json.dumps(y,sort_keys=True)
def oom_ok(h):return 'OomKillDisable' in h and (h['OomKillDisable'] is None or h['OomKillDisable'] is False)
def verified(a,running=True):
 need(env(a)==expected and a['Image']==IMAGE and same(mounts(a),mounts(original)))
 actual=copy.deepcopy(a['HostConfig'])
 need(oom_ok(actual) and oom_ok(hc))
 if actual['OomKillDisable'] is not hc['OomKillDisable']:
  info=api('GET','/info')
  need(isinstance(info,dict) and 'OomKillDisable' in info and info['OomKillDisable'] is False)
  if actual['OomKillDisable'] is False:
   st=a.get('State')
   need(running is False and isinstance(st,dict) and st.get('Status')=='created' and st.get('Running') is False)
   need(type(info.get('CgroupVersion')) is str and info['CgroupVersion']=='2')
  tell('OOM_GUARD=ENABLED; '+('UNSUPPORTED_DISABLE_NULL_EQUALS_FALSE' if actual['OomKillDisable'] is None else 'UNSET_NULL_STORED_AS_FALSE'))
  actual['OomKillDisable']=hc['OomKillDisable']
 need(same(actual,hc) and same(a['Config'],oldconf))
 need(netshape(a)==netshape(original) if running else set(a['NetworkSettings']['Networks'])==set(nets))
def rollback():
 a=inspect(original['Id']);need(a is not None)
 u=inspect(temp_name) if new_id is None and temp_name else None
 x=None
 if new_id:
  need(new_id!=original['Id']);x=inspect(new_id)
  if x:
   need(x['Id']==new_id and x['Name'] in ('/'+name,'/'+temp_name))
   if x['Name']=='/'+name:need(inspect(temp_name) is None)
 for p in reversed(changed):atomic(p,saved[p])
 if x:
  if x['State']['Running']:post(new_id,'stop?t=20')
  if x['Name']=='/'+name:post(new_id,'rename?name='+temp_name)
 if a['Name']!='/'+name:post(a['Id'],'rename?name='+name)
 if not a['State']['Running']:post(a['Id'],'start')
 a=wait_health(a['Id']);need(env(a)==env(original) and mounts(a)==mounts(original) and netshape(a)==netshape(original))
 now=others();before=dict(other_before)
 if u:now.pop(u['Id'],None);before.pop(u['Id'],None)
 edge_health();need(now==before)
 need(all(read(p)==b for p,b in files.items()))
 if x:
  try:api('DELETE','/containers/'+new_id+'?v=0&force=0')
  except Exception:pass
  try:left=inspect(new_id)
  except Exception:left={}
  if left is not None:return 'CLEANUP_PENDING='+temp_name+'; CANDIDATE_ID='+new_id+'; RUNNING='+str(left.get('State',{}).get('Running','unknown')).lower()
 return 'UNVERIFIED_CONTAINER='+temp_name+'; OWNERSHIP_UNKNOWN; NOT_TOUCHED' if u else ''
def interrupted(*args):raise KeyboardInterrupt()
VALIDATE=r'''
const {PrismaClient}=require('@prisma/client'),crypto=require('node:crypto');
const secret=require('node:fs').readFileSync(0,'utf8'),suite=process.env.WECOM_SUITE_ID.trim();
const u=new URL(process.env.DATABASE_URL);u.searchParams.set('connection_limit','1');u.searchParams.set('pool_timeout','5');
const p=new PrismaClient({datasourceUrl:u.href,log:[]});
const timer=setTimeout(()=>process.exit(1),25000);
(async()=>{
if(process.env.NODE_TLS_REJECT_UNAUTHORIZED==='0')throw 0;
const c=await p.$transaction(async t=>{await t.$executeRawUnsafe('SET TRANSACTION READ ONLY');return t.wecomSuiteCredential.findUnique({where:{suiteId:suite},select:{suiteTicketCiphertext:true,ticketUpdatedAt:true}})});
const age=Date.now()-c.ticketUpdatedAt.getTime();if(age< -60000||age>=1800000)throw 0;
const [v,iv,b,tag,extra]=c.suiteTicketCiphertext.split('.'),key=Buffer.from(process.env.WECOM_CREDENTIAL_ENCRYPTION_KEY.trim(),'base64');
if(v!=='v1'||!iv||!b||!tag||extra||key.length!==32)throw 0;
const d=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(iv,'base64url'));d.setAuthTag(Buffer.from(tag,'base64url'));
const ticket=Buffer.concat([d.update(Buffer.from(b,'base64url')),d.final()]).toString('utf8');
const r=await fetch('https://qyapi.weixin.qq.com/cgi-bin/service/get_suite_token',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({suite_id:suite,suite_secret:secret,suite_ticket:ticket}),signal:AbortSignal.timeout(15000)});
const x=await r.json();console.log(JSON.stringify({http:r.status,errcodePresent:Object.prototype.hasOwnProperty.call(x,'errcode'),errcode:Number.isSafeInteger(x.errcode)?x.errcode:null,expiresIn:Number.isSafeInteger(x.expires_in)?x.expires_in:null,tokenObtained:typeof x.suite_access_token==='string'&&x.suite_access_token.trim().length>0,ticketAgeSeconds:Math.floor(age/1000)}));
})().catch(()=>{process.exitCode=1}).finally(async()=>{await p.$disconnect();clearTimeout(timer)});
'''
try:
 os.umask(0o077)
 need(os.geteuid()==0 and socket.gethostname().split('.')[0]=='ecs-197424')
 need(OUT.parent==ROOT/'release-runner' and OUT.name.startswith('secret-fix.'))
 need(OUT.stat().st_uid==0 and stat.S_IMODE(OUT.stat().st_mode)==0o700)
 lock=open(ROOT/'release-runner/suite-secret-repair.lock','a')
 os.fchmod(lock.fileno(),0o600);fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
 need(not (OUT/'original.json').exists() and not list(OUT.glob('backup-*')))
 version='/v'+api('GET','/version')['ApiVersion']
 profile=path('/opt/marketclaw/release-runner/production.env');pb=read(profile)
 name=value(pb,'MC_ACTIVE_APP');need(name=='marketclaw-v145-7dd942a-app-1')
 original=inspect(name);need(original is not None)
 need(original['Id']=='a9a8baf23164afcc6c431cb38a4bcf6b517360ea28e2eaa90677bfc107e05daf')
 labels=original['Config']['Labels'];live=env(original);need(len(live)==len(original['Config']['Env']))
 need(original['Image']==IMAGE and labels['org.opencontainers.image.revision']==SHA)
 need(labels['org.opencontainers.image.version']=='v1.4.40')
 need(original['State']['Running'] and original['State']['Health']['Status']=='healthy')
 hc=original['HostConfig'];need(not hc['AutoRemove'] and not hc.get('ContainerIDFile') and not hc.get('Links'))
 need(oom_ok(hc))
 need(not hc['Privileged'] and hc['NetworkMode'] not in ('host','none'))
 need(hc['RestartPolicy']['Name']=='unless-stopped')
 im=api('GET','/images/'+IMAGE+'/json');need(im['Id']==IMAGE)
 need(im['Config']['Labels']['org.opencontainers.image.revision']==SHA)
 ms=original['Mounts'];need(len(ms)==1 and ms[0]['Type']=='volume')
 need(ms[0]['Destination']=='/opt/marketclaw/storage' and ms[0]['Name']==value(pb,'MC_STORAGE_VOLUME'))
 volume=api('GET','/volumes/'+ms[0]['Name']);need(volume['Mountpoint']==ms[0]['Source'])
 nets=original['NetworkSettings']['Networks'];need(nets)
 for d in (ROOT,api('GET','/info')['DockerRootDir']):
  s=os.statvfs(d);need(s.f_bavail*s.f_frsize>=4*1024**3 and s.f_favail>=1000)
 mem=int(re.search(r'MemAvailable:\s+(\d+)',pathlib.Path('/proc/meminfo').read_text())[1])*1024
 need(mem>=416*1024**2)
 port=int(value(pb,'MC_ACTIVE_PORT'));need(port==3254);edge_health()
 sources=[];files={profile:pb}
 for key in ('MC_ACTIVE_ENV','MC_CANDIDATE_ENV'):
  f=path(value(pb,key));files[f]=read(f)
  r=path(value(files[f],'MARKETCLAW_ENV_FILE'))
  need('1.4.40-5e210618' in r.parts);sources.append(r)
 ptr=path('/opt/marketclaw/release-runner/current-active.env');files[ptr]=read(ptr)
 need(path(value(files[ptr],'MARKETCLAW_ENV_FILE'))==sources[0])
 ar=path(value(pb,'MC_ACTIVE_ROOT'))
 cf=[ar/'compose.yml',ar/'compose.network.yml']
 need([str(path(x)) for x in labels['com.docker.compose.project.config_files'].split(',')]==list(map(str,cf)))
 files.update({p:read(p) for p in cf})
 dc=['docker','--host','unix:///var/run/docker.sock','compose']
 base=dc+['-p',labels['com.docker.compose.project'],'--env-file',str(path(value(pb,'MC_ACTIVE_ENV'))),'-f',str(cf[0]),'-f',str(cf[1])]
 model=cli(base+['config','--format','json']);resolved=model['services']['app']
 declared={model['networks'][k]['name']:k for k in resolved['networks']}
 need(len(declared)==len(resolved['networks']) and set(declared)==set(nets))
 for n,k in declared.items():
  net=api('GET','/networks/'+n);need(net['Id']==nets[n]['NetworkID'] and net['Name']==n)
  if not model['networks'][k].get('external'):
   need(net['Labels'].get('com.docker.compose.project')==model['name'] and net['Labels'].get('com.docker.compose.network')==k)
 tell('NETWORK_GUARD=PASS')
 cr=path(value(pb,'MC_CANDIDATE_ROOT'));ce=path(value(pb,'MC_CANDIDATE_ENV'))
 for p in (cr/'compose.yml',cr/'compose.network.yml'):files[p]=read(p)
 cb=dc+['--env-file',str(ce),'-f',str(cr/'compose.yml'),'-f',str(cr/'compose.network.yml')]
 for cmd,source in zip((base,cb),sources):
  cfg=cli(cmd+['config','--no-env-resolution','--format','json'])['services']['app']
  if cmd==base:explicit=cfg.get('environment',{})
  need(KEY not in cfg.get('environment',{}))
  ef=cfg['env_file'];need(len(ef)==1)
  need(path(ef[0] if isinstance(ef[0],str) else ef[0]['path'])==source)
 wanted=dict(x.split('=',1) for x in im['Config']['Env'])
 for k,v in resolved['environment'].items():
  if v is None:wanted.pop(k,None)
  else:need(isinstance(v,str));wanted[k]=v
 diffs=sorted(k for k in set(wanted)|set(live) if wanted.get(k)!=live.get(k))
 efkeys=sorted(set(resolved['environment'])-set(explicit))
 need(all(re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*',k) for k in diffs+efkeys))
 tell('ENV_FILE_FIELDS='+json.dumps(efkeys))
 print('ENV_DIFF_FIELDS='+json.dumps(diffs),flush=True)
 need(not diffs)
 need(value(read(sources[0]),KEY)==live[KEY])
 sources=list(dict.fromkeys(sources))
 for p in sources:
  saved[p]=read(p);need(stat.S_IMODE(p.stat().st_mode)==0o600)
  need(value(saved[p],'WECOM_SUITE_ID')==live['WECOM_SUITE_ID']);value(saved[p],KEY)
  files[p]=saved[p]
 other_before=others()
 phase='HIDDEN_INPUT'
 try:
  with open('/dev/tty','w') as prompt:
   if not os.isatty(prompt.fileno()):raise OSError()
   with warnings.catch_warnings():
    warnings.simplefilter('error',getpass.GetPassWarning)
    secret=getpass.getpass('Current official SuiteSecret (hidden, once): ',stream=prompt)
 except (OSError,EOFError,KeyboardInterrupt,getpass.GetPassWarning):
  tell('HIDDEN_INPUT_ERROR=TTY_READ_ERROR');raise RuntimeError('TTY_READ_ERROR') from None
 if not secret:
  tell('HIDDEN_INPUT_ERROR=EMPTY');raise RuntimeError('EMPTY')
 if not re.fullmatch(r'[A-Za-z0-9_+/=-]{16,128}',secret):
  tell('HIDDEN_INPUT_ERROR=FORMAT_INVALID');raise RuntimeError('FORMAT_INVALID')
 phase='SECRET_VALIDATION'
 r=subprocess.run(['docker','--host','unix:///var/run/docker.sock','exec','-i',original['Id'],'node','-e',VALIDATE],input=secret.encode(),capture_output=True,timeout=35)
 need(r.returncode==0);v=json.loads(r.stdout)
 need(set(v)=={'http','errcodePresent','errcode','expiresIn','tokenObtained','ticketAgeSeconds'})
 need(all(type(v[k]) is t for k,t in [('http',int),('errcodePresent',bool),('tokenObtained',bool),('ticketAgeSeconds',int)]));need(v['errcode'] is None or type(v['errcode']) is int)
 tell('SECRET_VALIDATION='+json.dumps(v))
 need(v['http']==200 and v['tokenObtained'] and type(v['expiresIn']) is int and v['expiresIn']>0 and (not v['errcodePresent'] or v['errcode']==0))
 for p,b in files.items():save('backup-'+str(len(list(OUT.glob('backup-*')))),b)
 save('sources.json',json.dumps([str(p) for p in files]).encode())
 save('original.json',json.dumps(original).encode())
 pattern=rb'(?m)^(WECOM_SUITE_SECRET=)[^\r\n]*'
 replacements={}
 for p,b in saved.items():
  need(len(re.findall(pattern,b))==1)
  nb=re.sub(pattern,lambda m:m[1]+secret.encode(),b)
  need(re.sub(pattern,b'WECOM_SUITE_SECRET=',b)==re.sub(pattern,b'WECOM_SUITE_SECRET=',nb))
  replacements[p]=nb
 for p,b in files.items():need(read(p)==b)
 need(inspect(name)['Id']==original['Id'] and env(inspect(name))==live)
 temp_name=name+'-'+OUT.name;old_name=name+'-rollback-'+OUT.name
 need(inspect(temp_name) is None and inspect(old_name) is None)
 spec=body(original);spec['Env']=[KEY+'='+secret if x.startswith(KEY+'=') else x for x in original['Config']['Env']]
 need(sum(x.startswith(KEY+'=') for x in original['Config']['Env'])==1)
 for sig in (signal.SIGHUP,signal.SIGTERM,signal.SIGINT):signal.signal(sig,interrupted)
 phase='CREATE_STOPPED_APP'
 cid=api('POST','/containers/create?name='+temp_name,spec)['Id']
 need(type(cid) is str and re.fullmatch(r'[0-9a-f]{64}',cid) and cid!=original['Id']);new_id=cid
 phase='VERIFY_CREATED_APP'
 n=inspect(new_id);expected=dict(live);expected[KEY]=secret
 oldconf=copy.deepcopy(original['Config']);oldconf['Image']=IMAGE;oldconf['Env']=spec['Env']
 verified(n,False)
 phase='WRITE_SECRET';dirty=True
 for p,b in replacements.items():changed.append(p);atomic(p,b);need(read(p)==b)
 for cmd in (base,cb):need(cli(cmd+['config','--format','json'])['services']['app']['environment'][KEY]==secret)
 phase='REPLACE_APP'
 post(original['Id'],'stop?t=20')
 post(original['Id'],'rename?name='+old_name)
 post(new_id,'rename?name='+name)
 post(new_id,'start')
 phase='VERIFY_APP';n=wait_health(new_id)
 verified(n)
 for attempt in range(6):
  try:edge_health();break
  except Exception:
   if attempt==5:raise
   time.sleep(5)
 for p,b in files.items():need(read(p)==replacements.get(p,b))
 need(others()==other_before)
 phase='OWNER_OAUTH_ACCEPTANCE'
 tell('SECRET_CONFIG_FIXED=true; APP_HEALTH=PASS; OLD_CONTAINER_RETAINED=true')
 tell('WAITING_FRESH_OAUTH; DO_NOT_RUN_COMPOSE')
 with open('/dev/tty','w') as prompt, open('/dev/tty','r') as tty:
  prompt.write('Fresh OAuth passed: NEW_OAUTH_PASS; otherwise Enter=rollback: ');prompt.flush()
  need(tty.readline().strip()=='NEW_OAUTH_PASS')
 verified(wait_health(new_id))
 edge_health();need(others()==other_before)
 need(not inspect(original['Id'])['State']['Running'])
 for p,b in files.items():need(read(p)==replacements.get(p,b))
 phase='COMPLETE'
 save('complete.json',json.dumps({'container':new_id,'image':IMAGE,'secretOnly':True}).encode())
except BaseException as failure:
 for sig in (signal.SIGHUP,signal.SIGTERM,signal.SIGINT):signal.signal(sig,signal.SIG_IGN)
 tb=failure.__traceback__
 while tb and tb.tb_next:tb=tb.tb_next
 tell('FIX_ERROR_TYPE='+type(failure).__name__+'; LINE='+str(tb.tb_lineno if tb else 0))
 tell('FIX_STOPPED_PHASE='+phase)
 if original and (dirty or new_id or temp_name):
  try:
   todo=rollback()
   if todo:tell('ROLLBACK=INCOMPLETE; ORIGINAL_STATE=RESTORED; '+todo+'; OAUTH_REMAINS_UNFIXED')
   else:tell('ROLLBACK=PASS; OAUTH_REMAINS_UNFIXED')
  except BaseException:tell('ROLLBACK=FAILED; BACKUP='+str(OUT))
 else:tell('PRODUCTION_CHANGED=false')
 sys.exit(1)
else:
 tell('OLD_CONTAINER_RETAINED=true; OLD_CONTAINER_NAME='+old_name+'; DO_NOT_RUN_COMPOSE_UNTIL_RESOLVED')
 tell('SECRET_CONFIG_FIXED=true; APP_HEALTH=PASS; LOGIN_RECOVERY=OWNER_CONFIRMED_FRESH_OAUTH')
 tell('BACKUP='+str(OUT))
