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
    process = subprocess.Popen([str(binary)], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8')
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

# Rehearse the same canonical adventure as the offline browser suite. No real
# player data, external listener, network peer or persistent test DB is used.
def reedwater_view(url, credential, name, hp, visible_tokens):
    status, view = rpc(url, 'ReadPlayer', {}, credential=credential)
    assert status == 200 and set(view) == {'playerJson', 'mapJson'}
    player, board = json.loads(view['playerJson']), json.loads(view['mapJson'])
    assert set(player) == {'format', 'version', 'campaign', 'brief', 'character'}
    assert set(player['character']) == {'name', 'class', 'level', 'hp', 'max_hp', 'ac'}
    assert player['campaign'] == 'The Ferry at Reedwater'
    assert 'Bera is waiting' in player['brief']
    assert player['character']['name'] == name and player['character']['hp'] == hp
    assert set(board) == {'format', 'version', 'width', 'height', 'feet', 'terrain', 'tokens'}
    assert (board['width'], board['height'], board['feet']) == (8, 6, 5)
    assert board['terrain'][7] == 4
    assert {t['name'] for t in board['tokens']} == set(visible_tokens)
    assert all(set(t) == {'name', 'x', 'y', 'size', 'color'} for t in board['tokens'])
    assert 'Tovin opened' not in json.dumps(view)
    return view

def reedwater_join(url, character):
    status, invite = rpc(url, 'CreateInvite', {'campaign': 1, 'character': character, 'map': 27})
    assert status == 200
    status, joined = rpc(url, 'JoinPlayer', {'code': invite['code']}, False)
    assert status == 200
    assert rpc(url, 'JoinPlayer', {'code': invite['code']}, False)[0] == 401
    return joined['token']

with tempfile.TemporaryDirectory(prefix='reedwater-rehearsal-') as temp:
    db = pathlib.Path(temp) / 'ledger.sqlite3'
    fixture = json.loads((root / 'crates/rules/tests/fixtures/reedwater-campaign.json').read_text(encoding='utf-8'))
    assert fixture['format'] == 'wayfarer-campaign' and fixture['version'] == 1
    collection = fixture['collection']
    process, url = boot(db)
    try:
        status, initial = rpc(url, 'WriteLedger', {
            'expectedRevision': '0', 'collectionJson': json.dumps(collection)})
        assert status == 200 and initial['revision'] == '1'
        sable, neri = reedwater_join(url, 1), reedwater_join(url, 2)
        allies = ('Sable', 'Neri')
        reedwater_view(url, sable, 'Sable Reed', 11, allies)
        reedwater_view(url, neri, 'Neri Vale', 10, allies)
        assert rpc(url, 'ReadLedger', {}, credential=sable)[0] == 401
        assert rpc(url, 'ListRevisions', {}, credential=neri)[0] == 401
        assert rpc(url, 'AdjustPlayerHp', {'expectedHp': 11, 'delta': -1}, credential=sable)[0] == 200
        assert rpc(url, 'AdjustPlayerHp', {'expectedHp': 11, 'delta': -1}, credential=sable)[1]['code'] == 'aborted'
        assert rpc(url, 'AdjustPlayerHp', {'expectedHp': 10, 'delta': -1}, credential=neri)[0] == 200
        reedwater_view(url, sable, 'Sable Reed', 10, allies)
        reedwater_view(url, neri, 'Neri Vale', 9, allies)
        status, current = rpc(url, 'ReadLedger', {})
        assert status == 200 and current['revision'] == '3'
        changed = json.loads(current['collectionJson'])
        campaign = changed['campaigns']['campaigns'][0]
        # Sheet HP edits do not modify separate initiative snapshots.
        assert [p['hp'] for p in campaign['encounters'][0]['participants']] == [11, 11, 10]
        board = campaign['maps'][0]
        wolf = next(t for t in board['tokens'] if t['name'] == 'Wolf')
        board['fog'][wolf['y'] * board['width'] + wolf['x']] = False
        wolf['shared'] = True
        request = {'expectedRevision': '3', 'collectionJson': json.dumps(changed)}
        status, revealed = rpc(url, 'WriteLedger', request)
        assert status == 200 and revealed['revision'] == '4'
        assert rpc(url, 'WriteLedger', request)[1]['code'] == 'aborted'
        reedwater_view(url, sable, 'Sable Reed', 10, (*allies, 'Wolf'))
        reedwater_view(url, neri, 'Neri Vale', 9, (*allies, 'Wolf'))
        assert rpc(url, 'ListRevisions', {})[1]['revisions'] == ['4', '3', '2', '1', '0']
    finally:
        close(process)
    process, url = boot(db)
    try:
        assert rpc(url, 'ReadLedger', {}) == (200, revealed)
        assert rpc(url, 'ReadRevision', {'revision': '1'}) == (200, initial)
        assert rpc(url, 'ReadPlayer', {}, credential=sable)[0] == 401
        assert rpc(url, 'ReadPlayer', {}, credential=neri)[0] == 401
        neri = reedwater_join(url, 2)
        reedwater_view(url, neri, 'Neri Vale', 9, (*allies, 'Wolf'))
        assert rpc(url, 'RestoreRevision', {'revision': '1', 'expectedRevision': '3'})[1]['code'] == 'aborted'
        assert rpc(url, 'ReadLedger', {}) == (200, revealed)
        status, restored = rpc(url, 'RestoreRevision', {'revision': '1', 'expectedRevision': '4'})
        assert status == 200 and restored['revision'] == '5'
        assert restored['collectionJson'] == initial['collectionJson']
        assert rpc(url, 'ReadRevision', {'revision': '4'}) == (200, revealed)
        assert rpc(url, 'ReadPlayer', {}, credential=neri)[0] == 401
        sable, neri = reedwater_join(url, 1), reedwater_join(url, 2)
        reedwater_view(url, sable, 'Sable Reed', 11, allies)
        reedwater_view(url, neri, 'Neri Vale', 10, allies)
    finally:
        close(process)
    process, url = boot(db)
    try:
        assert rpc(url, 'ReadLedger', {}) == (200, restored)
        assert rpc(url, 'ListRevisions', {})[1]['revisions'] == ['5', '4', '3', '2', '1', '0']
        assert rpc(url, 'ReadPlayer', {}, credential=sable)[0] == 401
        assert rpc(url, 'ReadPlayer', {}, credential=neri)[0] == 401
    finally:
        close(process)
print('Reedwater loopback rehearsal: separate players, map reveal, stale edits, restart and explicit restore verified')

# Multi-role contention rehearsal: synthetic local fixture, no external peers.
from concurrent.futures import ThreadPoolExecutor
cli_binary = root / 'target' / 'release' / ('wayfarer-cli.exe' if os.name == 'nt' else 'wayfarer-cli')

def native_change(collection, change):
    result = json.loads(subprocess.check_output([str(cli_binary)], input=json.dumps({
        'action': 'collection', 'collection': collection, 'change': change
    }).encode(), timeout=5))
    assert result['kind'] == 'collection', result
    return result['view']['collection']

def concurrent_requests(*requests):
    barrier = threading.Barrier(len(requests), timeout=5)
    def run(request):
        barrier.wait()
        return request()
    with ThreadPoolExecutor(max_workers=len(requests)) as pool:
        futures = [pool.submit(run, request) for request in requests]
        return [future.result(timeout=10) for future in futures]

with tempfile.TemporaryDirectory(prefix='reedwater-contention-') as temp:
    db = pathlib.Path(temp) / 'ledger.sqlite3'
    collection = json.loads((root / 'crates/rules/tests/fixtures/reedwater-campaign.json').read_text(encoding='utf-8'))['collection']
    original = collection['campaigns']['campaigns'][0]
    original_encounters = original['encounters']
    process, url = boot(db)
    try:
        status, first = rpc(url, 'WriteLedger', {'expectedRevision': '0', 'collectionJson': json.dumps(collection)})
        assert status == 200 and first['revision'] == '1'
        sable, neri = reedwater_join(url, 1), reedwater_join(url, 2)
        def hp(credential, expected, delta):
            return rpc(url, 'AdjustPlayerHp', {'expectedHp': expected, 'delta': delta}, credential=credential)
        race = concurrent_requests(lambda: hp(sable, 11, -1), lambda: hp(sable, 11, -1))
        assert sum(status == 200 for status, _ in race) == 1
        assert [response['code'] for status,response in race if status != 200] == ['aborted']
        reedwater_view(url, sable, 'Sable Reed', 10, ('Sable','Neri'))
        reedwater_view(url, neri, 'Neri Vale', 10, ('Sable','Neri'))
        independent = concurrent_requests(lambda: hp(sable, 10, -1), lambda: hp(neri, 10, -1))
        assert all(status == 200 for status, _ in independent)
        reedwater_view(url, sable, 'Sable Reed', 9, ('Sable','Neri'))
        reedwater_view(url, neri, 'Neri Vale', 9, ('Sable','Neri'))
        status, current = rpc(url, 'ReadLedger', {})
        assert status == 200 and current['revision'] == '4'
        stale = json.loads(first['collectionJson'])
        stale['campaigns']['campaigns'][0]['notes'] = 'Stale prep should never overwrite player edits.'
        status, response = rpc(url, 'WriteLedger', {'expectedRevision':'1', 'collectionJson':json.dumps(stale)})
        assert response['code'] == 'aborted'
        assert rpc(url, 'ReadLedger', {}) == (200, current)
        played = json.loads(current['collectionJson'])
        session = played['campaigns']['campaigns'][0]['sessions'][0]
        chosen = next(s for s in session['scenes'] if s['profile']['title'] == 'Route B · Borrow the skiff')
        clue = next(h for h in session['handouts'] if h['profile']['title'] == 'Dock notice')
        def dm(operation, **fields):
            return {'operation':'campaign','change':{'operation':operation,'campaign':1,**fields}}
        played = native_change(played, dm('set_scene_done', session=session['id'], id=chosen['id'], done=True))
        played = native_change(played, dm('set_handout_shared', session=session['id'], id=clue['id'], shared=True))
        played = native_change(played, dm('set_event', session=session['id'],id=None,profile={
            'title':'Skiff borrowed','world_time':'Noon','notes':'Passed downstream; left the wolf alone.',
            'quest':None,'encounter':None}))
        rewarded_change = {'operation':'grant_reward','grant':{
            'campaign':1,'expected_id':played['campaigns']['next_id'],'title':'Safe passage',
            'loot':'','recipients':[1,2],'xp':50,'coins':[0,0,0,0,0]}}
        played = native_change(played, rewarded_change)
        duplicate = json.loads(subprocess.check_output([str(cli_binary)],input=json.dumps({
            'action':'collection','collection':played,'change':rewarded_change}).encode(),timeout=5))
        assert duplicate['kind']=='error' and 'stale' in duplicate['error']
        assert played['campaigns']['campaigns'][0]['encounters'] == original_encounters
        assert [e['character']['hp'] for e in played['characters']] == [9,9]
        assert [e['character']['progression']['experience'] for e in played['characters']] == [25,25]
        status, session_done = rpc(url, 'WriteLedger', {'expectedRevision':'4','collectionJson':json.dumps(played)})
        assert status == 200 and session_done['revision'] == '5'
        for credential, name in [(sable,'Sable Reed'),(neri,'Neri Vale')]:
            view = reedwater_view(url, credential, name, 9, ('Sable','Neri'))
            assert all(secret not in json.dumps(view) for secret in ['Passed downstream','Tovin caused','Bell-house signal','Route B'])
        assert rpc(url,'WriteLedger',{'expectedRevision':'4','collectionJson':json.dumps(played)})[1]['code']=='aborted'
    finally:
        close(process)
    process,url=boot(db)
    try:
        assert rpc(url,'ReadLedger',{})==(200,session_done)
        assert rpc(url,'ReadRevision',{'revision':'4'})==(200,current)
        assert rpc(url,'ListRevisions',{})[1]['revisions']==['5','4','3','2','1','0']
        for credential in (sable,neri):
            assert rpc(url,'ReadPlayer',{},credential=credential)[0]==401
        sable,neri=reedwater_join(url,1),reedwater_join(url,2)
        reedwater_view(url,sable,'Sable Reed',9,('Sable','Neri'))
        reedwater_view(url,neri,'Neri Vale',9,('Sable','Neri'))
        # Explicit restore; old revision contains HP changes but no route edits.
        assert rpc(url,'RestoreRevision',{'revision':'4','expectedRevision':'4'})[1]['code']=='invalid_argument'
        assert rpc(url,'RestoreRevision',{'revision':'3','expectedRevision':'4'})[1]['code']=='aborted'
        assert rpc(url,'ReadLedger',{})==(200,session_done)
        reedwater_view(url,sable,'Sable Reed',9,('Sable','Neri'))
        status, restored=rpc(url,'RestoreRevision',{'revision':'4','expectedRevision':'5'})
        assert status==200 and restored['revision']=='6' and restored['collectionJson']==current['collectionJson']
        assert rpc(url,'ReadRevision',{'revision':'5'})==(200,session_done)
        assert rpc(url,'ReadPlayer',{},credential=sable)[0]==401
        assert rpc(url,'ReadPlayer',{},credential=neri)[0]==401
    finally:
        close(process)
    process,url=boot(db)
    try:
        assert rpc(url,'ReadLedger',{})==(200,restored)
        assert rpc(url,'ListRevisions',{})[1]['revisions']==['6','5','4','3','2','1','0']
        reedwater_view(url,reedwater_join(url,1),'Sable Reed',9,('Sable','Neri'))
    finally:
        close(process)
print('Reedwater contention rehearsal: exact same-sheet stale rejection, independent updates, native DM route and reward, restart and explicit restore verified')
