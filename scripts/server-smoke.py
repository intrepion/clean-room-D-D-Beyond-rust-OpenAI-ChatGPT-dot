"""Exercise the real release listener and SQLite restart on loopback only."""
import json, os, pathlib, queue, re, secrets, subprocess, tempfile, threading, urllib.error, urllib.request

root = pathlib.Path(__file__).resolve().parents[1]
binary = root / 'target' / 'release' / ('wayfarer-server.exe' if os.name == 'nt' else 'wayfarer-server')
token = secrets.token_urlsafe(32)
player_token = secrets.token_urlsafe(32)

def boot(db, player=False):
    env={k:v for k,v in os.environ.items() if not k.startswith('WAYFARER_PLAYER_')}
    env.update(WAYFARER_TOKEN=token,WAYFARER_DB=str(db),WAYFARER_PORT='0')
    if player:
        env.update(WAYFARER_PLAYER_TOKEN=player_token,WAYFARER_PLAYER_CAMPAIGN='1',WAYFARER_PLAYER_CHARACTER='1',WAYFARER_PLAYER_MAP='3')
    process = subprocess.Popen([str(binary)], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    lines = queue.Queue()
    threading.Thread(target=lambda: lines.put(process.stdout.readline()), daemon=True).start()
    try:
        line = lines.get(timeout=15)
        url = re.fullmatch(r'Wayfarer local snapshot service: (http://127\.0\.0\.1:\d+)\s*', line)[1]
        return process, url
    except BaseException:
        process.kill()
        process.wait()
        raise

def rpc(url, method, body, auth=True, credential=None):
    headers={'Content-Type':'application/json','Connect-Protocol-Version':'1'}
    if auth:
        headers['Authorization']='Bearer '+(credential or token)
    req=urllib.request.Request(url+'/wayfarer.v1.LedgerService/'+method, data=json.dumps(body).encode(),headers=headers)
    try:
        with urllib.request.urlopen(req,timeout=5) as response:
            return response.status,json.load(response)
    except urllib.error.HTTPError as error:
        return error.code,json.load(error)

def close(process):
    process.terminate()
    process.wait(timeout=15)
    process.stdout.close()

with tempfile.TemporaryDirectory() as temp:
    db=pathlib.Path(temp)/'ledger.sqlite3'
    process,url=boot(db)
    try:
        assert rpc(url,'ReadLedger',{},False)[0]==401
        status,original=rpc(url,'ReadLedger',{})
        assert status==200
        data=json.loads(original['collectionJson'])
        data['characters'].append({'id':1,'character':{'version':1,'name':'Smoke hero','class':'fighter','ancestry':'Human','background':'Sage','scores':[10]*6,'proficient':[False]*18,'armor':'none','shield':False,'hp':10,'inventory':[]}})
        data['active']=1
        data['next_id']=2
        data['campaigns']['campaigns'].append({'id':1,'name':'Smoke fixture','notes':'PRIVATE test','encounters':[],
            'party':[{'id':2,'name':'Smoke hero','character_id':1}],
            'prep':{'agenda':'PRIVATE agenda','brief':'Meet at dawn','tasks':[]},
            'maps':[{'id':3,'name':'PRIVATE cave','width':4,'height':4,'feet':5,'terrain':[0]*16,'tokens':[],'fog':[True]*16}]})
        data['campaigns']['next_id']=4
        request={'expectedRevision':'0','collectionJson':json.dumps(data)}
        status,saved=rpc(url,'WriteLedger',request)
        assert status==200 and saved['revision']=='1'
        assert rpc(url,'WriteLedger',request)[1]['code']=='aborted'
    finally:
        close(process)
    process,url=boot(db)
    try:
        assert rpc(url,'ReadLedger',{})==(200,saved)
        assert rpc(url,'ReadPlayer',{},credential=player_token)[0]==401
    finally:
        close(process)
    process,url=boot(db,player=True)
    try:
        assert rpc(url,'ReadPlayer',{})[0]==401
        assert rpc(url,'ReadLedger',{},credential=player_token)[0]==401
        assert rpc(url,'WriteLedger',request,credential=player_token)[0]==401
        status,view=rpc(url,'ReadPlayer',{},credential=player_token)
        assert status==200 and set(view)=={'playerJson','mapJson'}
        assert json.loads(view['playerJson'])['character']['name']=='Smoke hero'
        assert json.loads(view['mapJson'])['terrain']==[4]*16
        assert 'PRIVATE' not in json.dumps(view)
        assert rpc(url,'ReadLedger',{})==(200,saved)
        status,invite=rpc(url,'CreateInvite',{'campaign':1,'character':1,'map':3})
        assert status==200 and len(invite['code'])==64
        assert rpc(url,'ReadPlayer',{},credential=invite['code'])[0]==401
        status,joined=rpc(url,'JoinPlayer',{'code':invite['code']},False)
        assert status==200 and joined['token']!=invite['code']
        assert rpc(url,'JoinPlayer',{'code':invite['code']},False)[0]==401
        credential=joined['token']
        assert rpc(url,'ReadLedger',{},credential=credential)[0]==401
        status,adjusted=rpc(url,'AdjustPlayerHp',{'expectedHp':10,'delta':-1},credential=credential)
        assert status==200 and json.loads(adjusted['playerJson'])['character']['hp']==9
        assert rpc(url,'AdjustPlayerHp',{'expectedHp':10,'delta':-1},credential=credential)[1]['code']=='aborted'
        assert rpc(url,'ReadPlayer',{},credential=credential)==(200,adjusted)
        assert rpc(url,'RevokePlayer',{'grantId':joined['grantId']})[0]==200
        assert rpc(url,'ReadPlayer',{},credential=credential)[0]==401
        status,after=rpc(url,'ReadLedger',{})
        assert status==200 and after['revision']=='2' and credential not in after['collectionJson']
        assert rpc(url,'ListRevisions',{},credential=player_token)[0]==401
        assert rpc(url,'ListRevisions',{})[1]['revisions']==['2','1','0']
        assert rpc(url,'ReadRevision',{'revision':'1'})==(200,saved)
        assert rpc(url,'RestoreRevision',{'revision':'1','expectedRevision':'3'})[1]['code']=='aborted'
        status,restored=rpc(url,'RestoreRevision',{'revision':'1','expectedRevision':'2'})
        assert status==200 and restored['revision']=='3' and restored['collectionJson']==saved['collectionJson']
        assert rpc(url,'ReadPlayer',{},credential=player_token)[0]==401
        assert rpc(url,'ReadRevision',{'revision':'2'})==(200,after)


    finally:
        close(process)
    process,url=boot(db)
    try:
        assert rpc(url,'ReadLedger',{})==(200,restored)
        assert rpc(url,'ListRevisions',{})[1]['revisions']==['3','2','1','0']
    finally:
        close(process)
print('Real loopback ConnectRPC listener: roles, collaboration, atomic history/restore, stale edits and restart verified')
