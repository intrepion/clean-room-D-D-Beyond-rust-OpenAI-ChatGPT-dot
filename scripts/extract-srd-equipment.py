"""Extract the licensed SRD 5.2.1 equipment table plus audited companion rows.
Run with the official PDF path. Output is canonical JSON in web/reference.
Weapons are already supplied by the shared Rust catalog (printed page 91).
"""
import json,re,subprocess,sys
from fractions import Fraction
from pathlib import Path
pdf=Path(sys.argv[1])
rows=[]
def row(name,category,weight,cost,page,attunement=False):
    # Dashes are no listed weight (not a claim about physical weight).
    number=weight.replace(' lb.','').replace(' (full)','')
    if weight=='—': value=0
    elif weight in ('Varies','Unknown'): value=None
    elif '½' in number: value=int((Fraction(number.replace('½','') or '0')+Fraction(1,2))*100)
    else: value=int(Fraction(number)*100)
    rows.append(dict(name=name,category=category,weight_hundredths=value,weight_label=weight,cost=cost,page=page,requires_attunement=attunement))
text=subprocess.check_output(['pdftotext','-f','95','-l','95','-layout',str(pdf),'-'],text=True)
for line in text.splitlines():
    for col in (line[:55],line[55:]):
        if not col.strip() or col.strip().startswith(('Adventuring Gear','Item','95 ')):continue
        fields=re.split(r'\s{2,}',col.strip())
        if len(fields)!=3:raise ValueError((line,fields))
        name,weight,cost=fields
        row(name,'Pack' if name.endswith('Pack') else 'Gear',weight,cost,95)
for name,w,c in [
 ('Padded Armor',8,'5 GP'),('Leather Armor',10,'10 GP'),('Studded Leather Armor',13,'45 GP'),
 ('Hide Armor',12,'10 GP'),('Chain Shirt',20,'50 GP'),('Scale Mail',45,'50 GP'),('Breastplate',20,'400 GP'),
 ('Half Plate Armor',40,'750 GP'),('Ring Mail',40,'30 GP'),('Chain Mail',55,'75 GP'),
 ('Splint Armor',60,'200 GP'),('Plate Armor',65,'1,500 GP'),('Shield',6,'10 GP')]:
    row(name,'Armor',f'{w} lb.',c,92)
for page,tools in [
 (93,[('Alchemist’s Supplies',8,50),('Brewer’s Supplies',9,20),('Calligrapher’s Supplies',5,10),
      ('Carpenter’s Tools',6,8),('Cartographer’s Tools',6,15),('Cobbler’s Tools',5,5),('Cook’s Utensils',8,1),
      ('Glassblower’s Tools',5,30),('Jeweler’s Tools',2,25),('Leatherworker’s Tools',5,5),('Mason’s Tools',8,10),
      ('Painter’s Supplies',5,10),('Potter’s Tools',3,10),('Smith’s Tools',8,20)]),
 (94,[('Tinker’s Tools',10,50),('Weaver’s Tools',5,1),('Woodcarver’s Tools',5,1),('Disguise Kit',3,25),
      ('Forgery Kit',5,15),('Herbalism Kit',3,5),('Navigator’s Tools',2,25),('Poisoner’s Kit',2,50),('Thieves’ Tools',1,25)])
]:
    for name,w,c in tools:row(name,'Tool',f'{w} lb.',f'{c} GP',page)
row('Gaming Set','Tool','—','Varies',94)
row('Musical Instrument','Tool','Varies','Varies',94)
for name,cost in [('Dice','1 SP'),('Dragonchess','1 GP'),('Playing Cards','5 SP'),('Three-Dragon Ante','1 GP')]:row('Gaming Set: '+name,'Tool','—',cost,94)
for name,w,c in [('Bagpipes',6,30),('Drum',3,6),('Dulcimer',10,25),('Flute',1,2),('Horn',2,3),('Lute',2,35),('Lyre',2,30),('Pan Flute',2,12),('Shawm',1,2),('Viol',1,30)]:
    row('Instrument: '+name,'Tool',f'{w} lb.',f'{c} GP',94)
for name,w,c in [('Arrows (20)','1 lb.','1 GP'),('Bolts (20)','1½ lb.','1 GP'),('Firearm Bullets (10)','2 lb.','3 GP'),('Sling Bullets (20)','1½ lb.','4 CP'),('Needles (50)','1 lb.','1 GP')]:
    row(name,'Ammunition lot',w,c,96)
for name,w,c in [('Crystal','1 lb.','10 GP'),('Orb','3 lb.','20 GP'),('Rod','2 lb.','10 GP'),('Staff','4 lb.','5 GP'),('Wand','1 lb.','10 GP')]:
    row('Arcane Focus: '+name,'Focus',w,c,96)
for name,w,c in [('Sprig of Mistletoe','—','1 GP'),('Wooden Staff','4 lb.','5 GP'),('Yew Wand','1 lb.','10 GP')]:
    row('Druidic Focus: '+name,'Focus',w,c,97)
for name,w in [('Amulet','1 lb.'),('Emblem','—'),('Reliquary','2 lb.')]:row('Holy Symbol: '+name,'Focus',w,'5 GP',97)
# SRD 5.2.1 printed pages. Short original descriptions; no automated magic effects.
def magic(name,weight,page,rarity,attunement,summary,maximum=None,recovery=None):
    row(name,'Magic item',weight,'GM pricing',page,bool(attunement))
    rows[-1].update(rarity=rarity,attunement_note=attunement,properties=summary)
    if maximum is not None: rows[-1].update(charge_maximum=maximum,charge_recovery=recovery)

magic('Bag of Holding','5 lb.',212,'Uncommon',None,'Holds up to 500 lb without exceeding 64 cubic feet; weighs 5 lb regardless of contents. Special retrieval and rupture rules; the ledger does not automate magical weight.')
magic('Boots of Elvenkind','Unknown',213,'Uncommon',None,'Silent steps on any surface and advantage on Dexterity (Stealth) checks while worn.')
magic('Cloak of Protection','Unknown',216,'Uncommon','No special prerequisite','While worn and attuned, +1 to AC and saving throws. Apply appropriate modifiers explicitly.')
magic('Ring of Protection','Unknown',238,'Rare','No special prerequisite','While worn and attuned, +1 to AC and saving throws. Apply appropriate modifiers explicitly.')
magic('Decanter of Endless Water','2 lb.',217,'Uncommon',None,'Magic action releases 1, 5 or 30 gallons; geyser effects require GM adjudication.')
magic('Pearl of Power','Unknown',234,'Uncommon','Spellcaster','Magic action restores one expended spell slot of level 3 or lower.',1,'Regains use at dawn.')
magic('Periapt of Health','Unknown',234,'Uncommon','No special prerequisite','Magic action heals 2d4 + 2 HP; advantage on saves to avoid or end Poisoned.',1,'Regains use at dawn.')
magic('Pipes of the Sewers','Unknown',234,'Uncommon','No special prerequisite','Play as a Magic action; spend 1–3 charges as a Bonus Action to call nearby rat swarms if available.',3,'Regain 1d3 at dawn.')
magic('Ring of Three Wishes','Unknown',239,'Legendary',None,'Spend one charge to cast Wish; after the last charge the ring becomes nonmagical.',3,'No recharge.')
magic('Staff of Healing','Unknown',245,'Rare','Bard, Cleric or Druid','Cure Wounds costs 1 per spell level (maximum 4); Lesser Restoration 2; Mass Cure Wounds 5.',10,'Regain 1d6 + 4 at dawn; last charge risks destruction on a d20 roll of 1.')
magic('Wand of Magic Detection','Unknown',251,'Uncommon',None,'Spend one charge to cast Detect Magic.',3,'Regain 1d3 at dawn.')
magic('Wand of Magic Missiles','Unknown',251,'Uncommon',None,'Cast Magic Missile with 1–3 charges; spell level equals the charges spent.',7,'Regain 1d6 + 1 at dawn; last charge risks destruction on a d20 roll of 1.')
magic('Wand of Secrets','Unknown',251,'Uncommon',None,'Magic action spends one charge to locate the nearest secret door or trap within 60 feet.',3,'Regain 1d3 at dawn.')
magic('Wand of Web','Unknown',251,'Uncommon','Spellcaster','Spend one charge to cast Web (save DC 13).',7,'Regain 1d6 + 1 at dawn; last charge risks destruction on a d20 roll of 1.')
assert len(rows)==len({r['name'] for r in rows})
output=Path(__file__).resolve().parents[1]/'web/reference/srd-equipment.json'
output.write_text(json.dumps({'source':'SRD 5.2.1','items':rows},ensure_ascii=False,indent=2)+'\n')
print(len(rows),'equipment records')
