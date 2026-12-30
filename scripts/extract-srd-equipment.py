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
# Representative licensed magic items; actual prices and unlisted weights are GM decisions.
row('Bag of Holding','Magic item','5 lb.','GM pricing',212)
row('Boots of Elvenkind','Magic item','Unknown','GM pricing',213)
row('Cloak of Protection','Magic item','Unknown','GM pricing',216,True)
row('Ring of Protection','Magic item','Unknown','GM pricing',238,True)
assert len(rows)==len({r['name'] for r in rows})
output=Path(__file__).resolve().parents[1]/'web/reference/srd-equipment.json'
output.write_text(json.dumps({'source':'SRD 5.2.1','items':rows},ensure_ascii=False,indent=2)+'\n')
print(len(rows),'equipment records')
