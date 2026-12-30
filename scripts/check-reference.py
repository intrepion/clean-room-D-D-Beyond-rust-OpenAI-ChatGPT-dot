"""Check the exact creature names, full stat blocks and bounded roll hints."""
import json,pathlib,re
root=pathlib.Path(__file__).resolve().parents[1]
rows=json.loads((root/'web/reference/srd-creatures.json').read_text())
source=(root/'crates/rules/src/creature_names.rs').read_text()
names=[json.loads(line.strip().rstrip(',')) for line in source.splitlines() if line.strip().startswith('"')]
assert names==sorted({row['name'] for row in rows}) and len(names)==len(rows)==330
assert all(1<=r['ac']<=40 and 1<=r['hp']<=10000 and -30<=r['initiative']<=30 and r['xp']>=0 and r['stats'].startswith('AC ') and '\nCR ' in r['stats'] and re.search(r'\n(Traits|Actions|Reactions|Bonus Actions)\n',r['stats']) for r in rows)
for row in rows:
    # Any printed attack roll has at least one available attack hint; complex
    # actions remain readable in the source text even without a shortcut.
    features=row['features']
    if 'Attack Roll:' in row['stats']:
        assert any('attack' in f for f in features),row['name']
    limited=[f['name'] for f in features if 'limit' in f]
    assert len(limited)==len(set(limited))<=12
    for f in features:
        assert 1<=len(f['name'])<=100
        if 'attack' in f: assert -100<=f['attack']<=100
        if 'limit' in f: assert 1<=f['limit']<=20
        if 'recharge' in f: assert f['limit']==1 and 4<=f['recharge']<=6
        for count,sides,bonus in f.get('dice',[]):
            assert 1<=count<=20 and sides in [4,6,8,10,12,20,100] and abs(bonus)<=100
byname={r['name']:r for r in rows}
assert {'name':'Slam','attack':3,'dice':[[1,8,1]]} in byname['Zombie']['features']
assert {'name':'Bite','attack':4,'dice':[[1,6,2]]} in byname['Wolf']['features']
assert {'name':'Acid Spray (Recharge 6)','dice':[[4,6,0]],'limit':1,'recharge':6} in byname['Ankheg']['features']
assert {'name':'Legendary action uses (base)','limit':3} in byname['Aboleth']['features']
assert {'name':'Petrifying Gaze (Recharge 5–6)','limit':1,'recharge':5} in byname['Medusa']['features']
assert 'Dominate Mind (2/Day)' in byname['Aboleth']['stats']
assert 'Legendary Actions' in byname['Aboleth']['stats']
print(f"{len(rows)} complete core/action records; {sum(len(r['features']) for r in rows)} bounded roll/resource hints")
