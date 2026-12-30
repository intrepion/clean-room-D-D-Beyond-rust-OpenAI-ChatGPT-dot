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

# Independently written, attributed reference summaries. The raw canonical JSON
# is bundled into the offline web client; automated effects live in Rust.
traits=json.loads((root/'web/reference/srd-feats-species.json').read_text())
assert traits['source']=='SRD 5.2.1'
assert [s['id'] for s in traits['species']]==['dragonborn','dwarf','elf','gnome','goliath','halfling','human','orc','tiefling']
expected_feats={
    'Origin':{'Alert','Magic Initiate','Savage Attacker','Skilled'},
    'General':{'Ability Score Improvement','Grappler'},
    'Fighting Style':{'Archery','Defense','Great Weapon Fighting','Two-Weapon Fighting'},
    'Epic Boon':{'Boon of Combat Prowess','Boon of Dimensional Travel','Boon of Fate','Boon of Irresistible Offense','Boon of Spell Recall','Boon of the Night Spirit','Boon of Truesight'}
}
assert len(traits['feats'])==17
for cat,names in expected_feats.items():
    assert {f['name'] for f in traits['feats'] if f['category']==cat}==names
assert all(f['page'] in [87,88] and f['summary'] and f['prerequisite'] and f['support'] and isinstance(f['repeatable'],bool) for f in traits['feats'])
assert {f['name'] for f in traits['feats'] if f['support']!='Manual'}=={'Alert','Ability Score Improvement','Grappler','Savage Attacker','Skilled'}
for s in traits['species']:
    assert s['traits'] and len({t['name'] for t in s['traits']})==len(s['traits'])
    assert all(84<=t['page']<=86 and t['summary'] and t['support'] for t in s['traits'])
assert {(s['id'],t['name']) for s in traits['species'] for t in s['traits'] if t['support']!='Manual'}=={
 ('dragonborn','Darkvision'),('dwarf','Darkvision'),('dwarf','Dwarven Toughness'),('elf','Darkvision'),('elf','Elven Lineage'),('gnome','Darkvision'),('human','Resourceful'),('orc','Darkvision'),('tiefling','Darkvision')
}
print(f"{len(traits['feats'])} licensed feats and {len(traits['species'])} species references verified")

# Equipment table pp. 92–97; sample magic items have source-specific
# attunement requirements and unlisted weights/prices remain unknown.
equipment=json.loads((root/'web/reference/srd-equipment.json').read_text())
items=equipment['items']
assert equipment['source']=='SRD 5.2.1' and len(items)==len({i['name'] for i in items})==164
assert sum(i['page']==95 for i in items)==82
assert sum(i['category']=='Armor' for i in items)==13
assert sum(i['category']=='Tool' for i in items)==39
assert sum(i['category']=='Ammunition lot' for i in items)==5
assert sum(i['category']=='Focus' for i in items)==11
assert all(i['cost'] and i['weight_label'] and (i['weight_hundredths'] is None or 0<=i['weight_hundredths']<=10_000_000) for i in items)
gear={i['name']:i for i in items}
assert (gear['Rope']['weight_hundredths'],gear['Rope']['cost'],gear['Rope']['page'])==(500,'1 GP',95)
assert gear['Entertainer’s Pack']['weight_hundredths']==5850
assert gear['Potion of Healing']['weight_hundredths']==50
assert gear['Ammunition']['weight_hundredths'] is None
assert gear['Arrows (20)']['weight_hundredths']==100
assert gear['Ink']['weight_hundredths']==0 and gear['Ink']['weight_label']=='—'
assert gear['Plate Armor']['weight_hundredths']==6500 and gear['Plate Armor']['cost']=='1,500 GP'
assert {i['name'] for i in items if i['requires_attunement']}=={'Cloak of Protection','Ring of Protection','Pearl of Power','Periapt of Health','Pipes of the Sewers','Staff of Healing','Wand of Web'}
assert gear['Bag of Holding']['weight_hundredths']==500 and gear['Ring of Protection']['weight_hundredths'] is None
magic={i['name']:i for i in items if i['category']=='Magic item'}
assert len(magic)==14 and all(i['rarity'] and i['properties'] and bool(i['attunement_note'])==i['requires_attunement'] for i in magic.values())
assert {n:(i['charge_maximum'],i['page']) for n,i in magic.items() if 'charge_maximum' in i}=={
 'Pearl of Power':(1,234),'Periapt of Health':(1,234),'Pipes of the Sewers':(3,234),
 'Ring of Three Wishes':(3,239),'Staff of Healing':(10,245),
 'Wand of Magic Detection':(3,251),'Wand of Magic Missiles':(7,251),
 'Wand of Secrets':(3,251),'Wand of Web':(7,251)}
assert all(i.get('charge_recovery') for i in magic.values() if 'charge_maximum' in i)
assert gear['Decanter of Endless Water']['weight_hundredths']==200 and gear['Decanter of Endless Water']['page']==217
assert gear['Wand of Web']['attunement_note']=='Spellcaster' and gear['Staff of Healing']['attunement_note']=='Bard, Cleric or Druid'
print(f"{len(items)} licensed equipment records verified (plus the existing 38-weapon catalog)")
spell_text=json.loads((root/'web/reference/srd-spells.json').read_text())['spells']
spell_names=set(re.findall(r'name: "([^"]+)"',(root/'crates/rules/src/spellcasting/catalog.rs').read_text()))
assert set(spell_text)==spell_names and len(spell_names)==337
assert all('Casting Time:' in body and 'Range:' in body and 'Duration:' in body and ('Components:' in body or 'Component:' in body) for body in spell_text.values())
assert 'Otherworldly Steed' not in spell_text['Fireball']
assert 'Otherworldly Steed\nLarge Celestial' in spell_text['Find Steed']
assert 'face a choice of paths' not in spell_text['Find Steed']
assert spell_text['Find the Path'].endswith('which path is the most direct.')
glossary=json.loads((root/'web/reference/srd-glossary-index.json').read_text())
assert len(glossary)==155 and len({r['key'] for r in glossary})==155
assert glossary[0]['term']=='Ability Check' and glossary[-1]['term']=='Weapon Attack'
assert all(176<=r['page']<=r['end_page']<=191 for r in glossary)
assert {r['category'] for r in glossary}=={'Rule','Action','Area of Effect','Attitude','Condition','Hazard'}
quick=json.loads((root/'scripts/srd-rule-summaries.json').read_text())
assert len(quick)==21 and {r['key'] for r in quick}<={r['key'] for r in glossary}
print('155 licensed glossary entries with printed source pages; all 21 legacy bookmark keys retained')
