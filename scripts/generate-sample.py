"""Generate the original Reedwater campaign via the shared Rust API.

Build the CLI with cargo build --locked -p wayfarer-cli, then run this
script --write to intentionally update the fixture; default verifies bytes.
"""
import json
import os
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
TARGET = ROOT / os.environ.get("CARGO_TARGET_DIR", "target")
CLI = TARGET / "debug" / ("wayfarer-cli.exe" if os.name == "nt" else "wayfarer-cli")
DEST = ROOT / "crates/rules/tests/fixtures/reedwater-campaign.json"

def call(action, **fields):
    result = json.loads(subprocess.check_output(
        [str(CLI)], input=json.dumps({"action": action, **fields}).encode()
    ))
    if result["kind"] == "error":
        raise ValueError(result)
    return result

collection = call("collection", collection={"version": 1, "next_id": 1,
                  "active": None, "characters": []}, change={"operation": "inspect"})["view"]["collection"]

def change(operation, **fields):
    global collection
    collection = call("collection", collection=collection,
                      change={"operation": operation, **fields})["view"]["collection"]
    return collection

def campaign(operation, **fields):
    previous = collection["campaigns"]["next_id"]
    change("campaign", change={"operation": operation, **fields})
    return previous

def create(name, cls, scores, armor, shield, weapon, gear, spells=()):
    sheet = call("create", name=name, **{"class": cls}, ancestry="Human",
                 background="River traveler", scores=scores)["sheet"]
    sheet = call("equipment", character=sheet["character"], armor=armor, shield=shield)["sheet"]
    weapons = call("weapon_catalog")["weapons"]
    index = next(i for i, w in enumerate(weapons) if w["name"] == weapon)
    sheet = call("combat", character=sheet["character"], change={"operation": "add_attack",
                 "attack": {"weapon": index, "dexterity": False, "versatile": False,
                            "training_override": None, "magic_bonus": 0, "resource": None}})["sheet"]
    for item in gear:
        sheet = call("add_item", character=sheet["character"], item={"name": item, "quantity": 1})["sheet"]
    for spell in spells:
        sheet = call("spellbook", character=sheet["character"], change={"operation": "add", "name": spell})["sheet"]
    if spells:
        sheet = call("spellbook", character=sheet["character"], change={"operation": "set_prepared", "names": list(spells)})["sheet"]
    identifier = collection["next_id"]
    change("add", character=sheet["character"])
    return identifier, sheet

sable, fighter = create("Sable Reed", "fighter", [15,14,13,10,12,8], "chain_mail", True,
                        "Longsword", ["Rope (50 ft)", "Lantern", "Rations"])
neri, cleric = create("Neri Vale", "cleric", [12,10,14,8,15,13], "chain_shirt", True,
                     "Mace", ["Holy symbol", "Healer's kit", "Rations"], ["Sacred Flame", "Cure Wounds", "Bless"])
change("select", id=sable)
cid = campaign("add_campaign", name="The Ferry at Reedwater")
campaign("edit_campaign", id=cid, name="The Ferry at Reedwater", notes=
         "Original short adventure for two level-1 adventurers. The notes and NPC secrets are DM-only. "
         "The journal dates are sample planning slots, not a record of completed play.")
for identifier, sheet in [(sable, fighter), (neri, cleric)]:
    campaign("add_party_member", campaign=cid, name=sheet["character"]["name"], character_id=identifier)
campaign("set_prep", campaign=cid,
         agenda=("DM ONLY: Last night Tovin opened the sluice to clear floating timber without warning Nella. "
                 "The surge tore the ferry loose. Nella sheltered in the bell house across the river; she is alive. "
                 "Tovin is frightened of losing his livelihood, not a villain. Bera saw the lantern go out. "
                 "Start by letting the players talk to Bera and inspect the broken rope. "
                 "Offer a choice: repair the crossing, borrow a skiff, or wait for the water to fall. "
                 "A frightened wolf is cornered at the gate; calming it or finding another route works just as well as fighting. "
                 "Suggested DC 10 Perception to spot the spare rope, DC 12 Athletics to secure it, DC 12 Persuasion to earn Tovin's help. "
                 "On a failure, add a delay or a lost supply, not an automatic death. "
                 "Session 2: rescue Nella, decide whether Tovin admits his mistake, and help restore the ferry. "
                 "Award 50 XP total for resolving the gate and 12 gp total from the village for returning Nella. "
                 "Award only once through the reward panel; do not award twice for talking and fighting. "
                 "The map and encounter are manual aids; update character-sheet HP separately from encounter snapshots."),
         brief=("The village ferry at Reedwater has broken loose overnight. Nella, the ferry keeper, has not returned. "
                "Bera is waiting at Lantern Dock with a coil of rope and a worried look. "
                "Find a way across the swollen river, look for Nella, and bring everyone home before the evening rain."))
for title in ["Read the brief aloud and ask what the adventurers do first",
              "Offer repair, skiff or waiting; keep failure costs proportionate",
              "Resolve the frightened wolf without requiring combat",
              "Let the adventurers choose how to settle Tovin's mistake",
              "Record the actual outcome, XP and reward once"]:
    campaign("add_prep_task", campaign=cid, title=title)
def world(name, kind, notes, related=None, relationship=""):
    return campaign("set_world_entry", campaign=cid, id=None, profile={
        "name":name,"kind":kind,"notes":notes,"related":related,"relationship":relationship})
dock = world("Lantern Dock","location","Starting location. A sheltered rope rack holds a spare line; Bera waits beneath it.")
gate = world("Silt Gate","location","A narrow stone crossing with a rushing sluice. Water is hazardous; adjudicate movement manually.",dock,"East of the dock")
bell = world("Bell House","location","Nella sheltered here above the water. The shutter sticks but the side door opens.",gate,"Across the crossing")
watch = world("Reedwater Watch","faction","Villagers organizing repairs, food and a rescue. They prefer cooperation to punishment.",dock,"Meet at the dock")
for name, role, place, attitude, notes, location, faction in [
    ("Bera Knot","Dockhand","Lantern Dock","friendly","Saw the lantern go out. Offers a spare rope if asked.",dock,watch),
    ("Tovin Vail","Salvage worker","Silt Gate","neutral","SECRET: opened the sluice without warning; can be persuaded to admit it and help.",gate,watch),
    ("Nella Moor","Ferry keeper","Bell House","friendly","Alive and cold, sheltered upstairs; wants help repairing the ferry rather than revenge.",bell,watch),
]:
    campaign("set_npc", campaign=cid, id=None, profile={"name":name,"role":role,"location":place,
             "attitude":attitude,"notes":notes,"party_member":None,"location_id":location,"faction_id":faction})
quest = campaign("set_quest",campaign=cid,id=None,profile={"name":"Bring the ferry keeper home",
    "notes":"Follow the clues and decide how to cross. Nella is alive in the bell house; Tovin can help if approached without accusation.",
    "reward":"Village offers 12 gp total for rescue; award only after the group chooses the outcome.","status":"open"})
for title in ["Speak with Bera","Investigate the broken mooring","Reach the bell house","Bring Nella home"]:
    campaign("set_objective",campaign=cid,quest=quest,id=None,title=title,done=False)
gate_quest = campaign("set_quest",campaign=cid,id=None,profile={"name":"Pass Silt Gate safely",
    "notes":"The wolf is scared and cornered. Offer a nonviolent route, calming it with food, or combat. Any successful resolution counts.",
    "reward":"50 XP total, split once among participating adventurers.","status":"open"})
campaign("set_objective",campaign=cid,quest=gate_quest,id=None,title="Choose and resolve a safe passage",done=False)
enc = campaign("add_encounter",campaign=cid,name="Silt Gate watch")
def hero(sheet, initiative):
    c,d=sheet["character"],sheet["derived"]
    return campaign("add_participant",campaign=cid,encounter=enc,name=c["name"],ac=d["ac"],max_hp=d["max_hp"],
                    hp=c["hp"],initiative=initiative,source="Character snapshot",xp=0,creature=None)
p1,p2=hero(fighter,16),hero(cleric,12)
wolf=next(x for x in json.loads((ROOT/"web/reference/srd-creatures.json").read_text(encoding="utf-8")) if x["name"]=="Wolf")
p3=campaign("add_participant",campaign=cid,encounter=enc,name="Cornered wolf",ac=wolf["ac"],max_hp=wolf["hp"],
            hp=wolf["hp"],initiative=14,source="SRD creature",xp=wolf["xp"],creature=wolf["name"])
grid=campaign("add_map",campaign=cid,name="Silt Gate crossing",width=8,height=6,feet=5,
              layout="..~~....\n..~~....\n........\n..~~.##.\n..~~.##.\n..~~....")
campaign("link_map_encounter",campaign=cid,map=grid,encounter=enc)
for label,x,y,color,participant,shared in [("Sable",0,2,"ally",p1,True),("Neri",1,2,"ally",p2,True),
                                         ("Wolf",6,3,"enemy",p3,False)]:
    token=campaign("add_map_token",campaign=cid,map=grid,name=label,x=x,y=y,size=1,color=color)
    campaign("link_map_token",campaign=cid,map=grid,id=token,participant=participant)
    if shared: campaign("share_map_token",campaign=cid,map=grid,id=token,shared=True)
for y in range(6):
    for x in range(4,8):
        campaign("set_map_fog",campaign=cid,map=grid,cell=[x,y],hidden=True)
s1=campaign("add_session",campaign=cid,date="2027-01-03",title="Plan · The broken mooring",
            notes="Begin at Lantern Dock. Let the party question Bera, then choose a route to Silt Gate. Record what actually happens in the timeline; this entry is a plan, not a played session.")
s2=campaign("add_session",campaign=cid,date="2027-01-10",title="Plan · The evening bell",
            notes="Pick up at the gate or the bell house depending on session 1. Rescue Nella and decide together what Tovin should do next. Record the actual outcome and grant rewards once.")
for session, title, time, notes, q, e in [
    (s1,"Planned opening: Lantern Dock","Morning","Ask each adventurer what they noticed when they arrived.",quest,None),
    (s1,"Planned obstacle: Silt Gate","Midday","Use the tactical map. The wolf can be avoided, calmed or fought.",gate_quest,enc),
    (s2,"Planned finale: Bell House","Before dusk","Adapt to the party's choices; Nella asks for help fixing the ferry.",quest,None),
]:
    campaign("set_event",campaign=cid,session=session,id=None,profile={"title":title,"world_time":time,"notes":notes,
                                                                    "quest":q,"encounter":e})
# Route cards are private preparation, not completed events.
for session, title, minutes, notes, linked in [
    (s1,"Route A · Repair the rope",15,"Ask who secures each end. DC 12 Athletics; failure loses a supply or time. Bera can help; leave the wolf room to retreat.",enc),
    (s1,"Route B · Borrow the skiff",15,"Ask Tovin for help (DC 12 Persuasion). Failure means he asks for a witness or repayment, not a dead end. Land downstream and bypass the wolf.",None),
    (s1,"Route C · Wait on high ground",15,"Shelter with Bera; offer food or conversation. Let the current ease; cost daylight, not an automatic fight. Nella is still safe.",None),
    (s2,"Finale · The village decides",20,"Rescue Nella by the side door or window. Let her decide whether to accept Tovin's apology. Choose repair, mediation or wait until morning; grant only the agreed reward.",None),
]:
    campaign("set_scene",campaign=cid,session=session,id=None,profile={"title":title,"minutes":minutes,"notes":notes,"encounter":linked})
for session,title,body,notes in [
    (s1,"Dock notice","Ferry closed. Spare rope at the rack. Ask Bera before borrowing the skiff.","DM ONLY: Tovin caused the surge; reveal through conversation, never this note."),
    (s2,"Bell-house signal","Two short bell strokes mean someone is waiting safely upstairs.","DM ONLY: Nella is alive; share when the party reaches or sights the bell house."),
]:
    campaign("set_handout",campaign=cid,session=session,id=None,profile={"title":title,"body":body,"private_notes":notes})
# Existing standalone import validation is the portability authority.
bundle={"format":"wayfarer-campaign","version":1,"collection":collection}
empty=call("collection",collection={"version":1,"next_id":1,"active":None,"characters":[]},change={"operation":"inspect"})["view"]["collection"]
copy=call("collection",collection=empty,change={"operation":"import_campaign","bundle":collection})["view"]["collection"]
assert len(copy["characters"])==2 and len(copy["campaigns"]["campaigns"])==1
data=json.dumps(bundle,ensure_ascii=False,sort_keys=True,indent=2)+"\n"
if "--write" in sys.argv[1:]:
    DEST.write_bytes(data.encode("utf-8"))
else:
    assert DEST.read_bytes()==data.encode("utf-8"),"regenerate intentional sample changes with --write"
print(f"Validated original sample campaign ({len(data.encode())} bytes)")
