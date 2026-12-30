"""Exercise the real release listener and SQLite restart on loopback only."""
import json, os, pathlib, queue, re, secrets, subprocess, tempfile, threading, urllib.error, urllib.request

root = pathlib.Path(__file__).resolve().parents[1]
binary = root / 'target' / 'release' / ('wayfarer-server.exe' if os.name == 'nt' else 'wayfarer-server')
token = secrets.token_urlsafe(32)

def boot(db):
    process = subprocess.Popen([str(binary)], env={**os.environ, 'WAYFARER_TOKEN': token, 'WAYFARER_DB': str(db), 'WAYFARER_PORT': '0'}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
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

def rpc(url, method, body, auth=True):
    headers={'Content-Type':'application/json','Connect-Protocol-Version':'1'}
    if auth:
        headers['Authorization']='Bearer '+token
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
        data['campaigns']['campaigns'].append({'id':1,'name':'Smoke fixture','notes':'Private test','encounters':[]})
        data['campaigns']['next_id']=2
        request={'expectedRevision':'0','collectionJson':json.dumps(data)}
        status,saved=rpc(url,'WriteLedger',request)
        assert status==200 and saved['revision']=='1'
        assert rpc(url,'WriteLedger',request)[1]['code']=='aborted'
    finally:
        close(process)
    process,url=boot(db)
    try:
        assert rpc(url,'ReadLedger',{})==(200,saved)
    finally:
        close(process)
print('Real loopback ConnectRPC listener, auth, stale revision and restart verified')
