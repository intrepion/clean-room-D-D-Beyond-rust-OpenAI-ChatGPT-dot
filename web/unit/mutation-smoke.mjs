// Small bounded mutation checks for client arithmetic and command transport.
import {mkdtemp, mkdir, readFile, writeFile, copyFile, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const groups=[['advancement-draft',[
 ['advancement binds full collection','JSON.stringify([scope,progression])','JSON.stringify([scope.active,progression])'],
 ['advancement binds active exact sheet','JSON.stringify(entry.character)!==JSON.stringify(sheet.character)','false'],
 ['advancement binds intended level and XP','JSON.stringify([scope,progression])','JSON.stringify([scope])'],
 ['advancement validates native response kind',"result.kind!=='sheet'","false"],
 ['advancement validates native exact progression','JSON.stringify(result.sheet.character.progression)!==JSON.stringify(progression)','false'],
 ['advancement fails without current signature','signature&&review&&','review&&'],
 ['advancement requires exact fresh signature','review.signature===signature','true'],
]],['combat-advancement',[
 ['combat preview only changed fields','if(a!==b)lines.push','if(true)lines.push'],
 ['combat preview exact attack position','const b=next.attacks[i]','const b=next.attacks[0]'],
 ['combat preview config guard','JSON.stringify(before.character.combat.attacks)!==JSON.stringify(after.character.combat.attacks)','false'],
 ['combat preview count guard','old.attacks.length!==next.attacks.length','false'],
 ['combat preview actual skill totals','next.skills[i]','old.skills[i]'],
 ['combat preview actual damage bonus','damageText(b)','damageText(a)'],
 ['combat preview actual critical threshold','b.critical_threshold','a.critical_threshold'],
]],['spell-advancement',[
 ['spell preview capacity vs spending','pool(old?.remaining??[]),pool(next?.remaining??[])','pool(old?.casting.slots??[]),pool(next?.casting.slots??[])'],
 ['spell preview capacity not remaining','pool(old?.casting.slots??[]),pool(next?.casting.slots??[])','pool(old?.remaining??[]),pool(next?.remaining??[])'],
 ['spell preview only changed fields','if(a!==b)lines.push','if(true)lines.push'],
 ['spell preview real prepared limits','next.prepared_limit','old.prepared_limit'],
 ['spell preview separate combined Pact capacity','pool(nextPlan?.pact??[])','pool(nextPlan?.regular??[])'],
 ['spell preview manual pool notice','if(lines.length)lines.push','if(false)lines.push'],
]],['saved-character-draft',[
 ['saved draft validates schema version','v.version!==1','false'],
 ['saved draft validates format',"v.format!=='wayfarer-character-draft'","false"],
 ['saved draft preserves known root fields only','Object.keys(v).length===keys.length','true'],
 ['saved draft validates mode',"!['manual','standard_array','point_buy'].includes(mode)","false"],
 ['saved draft enforces output size','new TextEncoder().encode(JSON.stringify(document)).length>32768','false'],
 ['saved draft rejects invalid raw type',"typeof raw!=='string'",'false'],
 ['saved draft replays origin','previewDraftOrigin(base,d.identity,d.mode,scope,d.origin,request)','null'],
 ['saved draft replays training','previewDraftTraining(o?.sheet??base.sheet,d.training,request)','null'],
 ['saved draft replays gear','previewDraftGear(t?.sheet??o?.sheet??base.sheet,d.gear,request)','null'],
 ['saved draft replays spell preparation','previewDraftSpells(g?.sheet??t?.sheet??o?.sheet??base.sheet,d.spells,request)','null'],
]],['new-character-commit',[
 ['commit exact new active ID','next.active!==id','false'],
 ['commit exact next ID','next.next_id!==id+1','false'],
 ['commit collection version unchanged','next.version!==old.version','false'],
 ['commit preserves previous sheet order and data','JSON.stringify(next.characters.slice(0,-1))!==JSON.stringify(old.characters)','false'],
 ['commit preserves campaigns','JSON.stringify(next.campaigns)!==JSON.stringify(old.campaigns)','false'],
 ['commit preserves library','JSON.stringify(next.library)!==JSON.stringify(old.library)','false'],
 ['commit exact created identity','added.id!==id','false'],
 ['commit exact reviewed character','JSON.stringify(added.character)!==JSON.stringify(candidate.character)','false'],
 ['commit view matches new sheet','JSON.stringify(view.sheet.character)!==JSON.stringify(added.character)','false'],
 ['commit receipt distinguishes unsaved',"saved?'Saved on this device.'","true?'Saved on this device.'"],
]],['new-character-spells',[
 ['draft spell selection bounded','names.length>profile.cantrip_limit+profile.prepared_limit','false'],
 ['draft spell choices distinct','new Set(names).size!==names.length','false'],
 ['draft adds every spell on exact previous sheet',"character:sheet.character,change:{operation:'add',name}","character:candidate.character,change:{operation:'add',name}"],
 ['draft validates native spell result',"if(result.kind!=='sheet')throw Error('Unable to review spell')","if(false)throw Error('Unable to review spell')"],
 ['draft validates native preparation',"if(result.kind!=='sheet')throw Error('Unable to review spell preparation')","if(false)throw Error('Unable to review spell preparation')"],
 ['draft spells bind selected names','JSON.stringify([candidate,names])','JSON.stringify([candidate])'],
 ['draft spells bind exact prerequisite','JSON.stringify([candidate,names])','JSON.stringify([names])'],
]],['new-character-gear',[
 ['gear requires bounded lines','selection.items.length>3','false'],
 ['gear uses exact selected shield','shield:selection.shield','shield:false'],
 ['gear uses exact native previous candidate','character:result.sheet.character,item','character:candidate.character,item'],
 ['gear validates armor result',"if(result.kind!=='sheet')throw Error('Unable to review armor')","if(false)throw Error('Unable to review armor')"],
 ['gear validates item result',"if(result.kind!=='sheet')throw Error('Unable to review gear')","if(false)throw Error('Unable to review gear')"],
 ['gear binds complete selection','JSON.stringify([candidate,selection])','JSON.stringify([candidate])'],
 ['gear binds exact prerequisite','JSON.stringify([candidate,selection])','JSON.stringify([selection])'],
]],['new-character-training',[
 ['training requires exact number','skills.length!==d.class_skill_count','false'],
 ['training rejects duplicate skills','new Set(skills).size!==skills.length','false'],
 ['training excludes invalid background options','!skills.every(i=>d.class_skill_options.includes(i))','false'],
 ['training requires native sheet',"result.kind!=='sheet'","false"],
 ['training binds candidate and choices','JSON.stringify([candidate,skills])','JSON.stringify([candidate])'],
 ['training binds prerequisite sheet','JSON.stringify([candidate,skills])','JSON.stringify([skills])'],
]],['new-character-origin',[
 ['origin uses exact reviewed base','if(JSON.stringify(origin.base_scores)!==JSON.stringify(data.scores))','if(false)'],
 ['origin native response validated',"result.kind!=='sheet'","false"],
 ['origin binds base signature','review.baseSignature===base.signature','true'],
 ['origin binds exact origin choices','review.originSignature===JSON.stringify(origin)','true'],
 ['origin rechecks identity and collection','reviewedNewCharacter(base,data,mode,scope)&&','true&&'],
]],['new-character-review',[
 ['draft binds exact identity and scope','JSON.stringify([data,mode,scope])','JSON.stringify([data,mode])'],
 ['draft binds exact selected method','JSON.stringify([data,mode,scope])','JSON.stringify([data,scope])'],
 ['draft binds identity scores','JSON.stringify([data,mode,scope])','JSON.stringify([mode,scope])'],
 ['draft requires native budget',"if(mode!=='manual')",'if(false)'],
 ['draft validates budget kind',"budget.kind!=='budget'",'false'],
 ['draft validates sheet kind',"result.kind!=='sheet'",'false'],
 ['draft requires fresh review','review.signature===signature(data,mode,scope)','true'],
]],['character-readiness',[
 ['readiness respects manual origin',"d.origin?'recorded':'manual'","'recorded'"],
 ['readiness compares guided knowledge count','training===d.class_skill_count','training>0'],
 ['readiness distinguishes manual skills',"manual?'manual':'review'","'review'"],
 ['readiness does not assume gear',"equipment?'recorded':'review'","'recorded'"],
 ['readiness distinguishes noncasters',"!spells?'not-applicable'","!spells?'review'"],
 ['readiness accounts for cantrips','spells.prepared||spells.cantrips','spells.prepared'],
]],['encounter-summary',[
 ['status marks exact current turn',"(p.id===e.turn&&!e.completion?'▶ ':'• ')","('• ')"],
 ['completed status marks no active turn',"(p.id===e.turn&&!e.completion?'▶ ':'• ')", "(p.id===e.turn?'▶ ':'• ')"],
 ['status uses current vitality',"p.vitality??{}","{}"],
 ['status excludes expired effects','filter(x=>x.profile.active)','filter(x=>true)'],
 ['status export rejects stale selection','review.signature===JSON.stringify([campaign,e])','true'],
 ['status report explicit zero duration',"n===0?'until removed'","false?'until removed'"],
]],['encounter-health',[
 ['HP undo exact actual receipt','receipt.signature!==current.signature','false'],
 ['HP undo receipt retains prior HP','prior:before.character.health.hp','prior:after.character.health.hp'],
 ['HP undo requires positive restore','restore<=0','false'],
 ['HP undo bounds restored maximum','restore>s.max','false'],
 ['HP undo only changes actual correction','restore===s.hp','false'],
 ['HP undo exact reconciled snapshot','p.hp!==s.hp','false'],

 ['HP correction exact current comparison','previous.signature!==current.signature','false'],
 ['HP correction equal maximum','s.hp<=0||p.max!==s.max||p.hp===s.hp','s.hp<=0||p.hp===s.hp'],
 ['HP correction ordinary positive snapshot','if(p.hp<=0||s.hp<=0','if(s.hp<=0'],
 ['HP correction ordinary positive sheet','if(p.hp<=0||s.hp<=0','if(p.hp<=0'],
 ['HP correction temporary snapshot refused','p.hp===s.hp||\n p.temporary||s.temporary||','p.hp===s.hp||\n s.temporary||'],
 ['HP correction temporary sheet refused','p.hp===s.hp||\n p.temporary||s.temporary||','p.hp===s.hp||\n p.temporary||'],

 ['health comparison only character snapshots',"p.source==='Character snapshot'","true"],
 ['health comparison exact live character',"c.id===member?.character_id","true"],
 ['health comparison native max bound','max<entry.character.hp','max<0'],
 ['health comparison detects differences','snapshot[key]!==sheet[key]','false'],
 ['health comparison signature pins live sheet','JSON.stringify([campaign.id,encounter,member,entry])','JSON.stringify([campaign.id,encounter,member])'],
]],['group-attack',[
 ['private attack record requires timeline capacity','(session.events??[]).length>=20','(session.events??[]).length>=21'],
 ['private attack record preserves byte limit','new TextEncoder().encode(notes).length>2048','new TextEncoder().encode(notes).length>4096'],
 ['private attack record uses explicit session identity','session:session.id','session:0'],

 ['attack handoff exact current review','review.signature!==JSON.stringify([campaign,e,targets])','false'],
 ['attack handoff excludes misses',"r.outcome==='hit'||r.outcome==='critical'","true"],
 ['attack handoff critical flag',"critical:r.outcome==='critical'","critical:false"],
 ['attack handoff rejects all misses','return rows.length?rows:null','return rows'],

 ['group attacks require a selection','targets.length===0||',''],
 ['group attack bound','targets.length>10','targets.length>11'],
 ['group attack distinct identities','new Set(targets.map(t=>t.id)).size!==targets.length','false'],
 ['group attack modifier bound','bonus>100','bonus>101'],
 ['group attack explicit AC bound','ac>40','ac>41'],
 ['attack natural 1 always misses',"natural===1?'miss'","natural===1?'hit'"],
 ['attack natural 20 always critical',"natural===20?'critical'","natural===20?'miss'"],
 ['attack meets AC exactly',"result.total>=p.ac","result.total>p.ac"],
 ['attack kept die respects advantage','Math.max(...result.dice)','Math.min(...result.dice)'],
 ['attack validates native total','result.total!==natural+p.bonus','false'],
 ['group attack exact encounter signature','return {signature:JSON.stringify([campaign,e,targets]),rows};','return {signature:JSON.stringify([campaign,e.id,targets]),rows};'],
]],['group-save',[
 ['private save record requires timeline capacity','(session.events??[]).length>=20','(session.events??[]).length>=21'],
 ['private save record preserves byte limit','new TextEncoder().encode(notes).length>2048','new TextEncoder().encode(notes).length>4096'],
 ['private save record uses explicit session identity','session:session.id','session:0'],

 ['condition handoff uses only failing saves','filter(row=>!row.succeeded)','filter(row=>row.succeeded)'],
 ['condition handoff rejects all-success selection','return ids.length?ids:null','return ids'],

 ['save handoff must match exact reviewed state','review.signature!==JSON.stringify([campaign,e,targets,ability,Number(dcText)])','false'],
 ['save handoff success outcome must be explicit',"['half','none'].includes(successOutcome)","['half','none','full'].includes(successOutcome)"],
 ['save handoff preserves full damage on failures',"row.succeeded?successOutcome:'full'","row.succeeded?'full':successOutcome"],

 ['group saves require a selection','targets.length===0||',''],
 ['group save bound','targets.length>10','targets.length>11'],
 ['group saves reject duplicates','new Set(targets.map(t=>t.id)).size!==targets.length','false'],
 ['group save exact DC succeeds','result.total>=dc','result.total>dc'],
 ['group save modifier bound','bonus>100','bonus>101'],
 ['group save validates dice','result.dice.some(d=>!Number.isInteger(d)||d<1||d>20)','false'],
 ['group save full encounter signature','JSON.stringify([campaign,e,targets,ability,dc])','JSON.stringify([campaign,e.id,targets,ability,dc])'],
]],['group-damage',[
 ['target override replaces shared base','rolled=Number(t.rolled);','rolled=base;'],
 ['target override bound','rolled>10000','rolled>10001'],
 ['target override accepts explicit zero',"t.rolled!==undefined&&t.rolled!==''","t.rolled!==undefined&&t.rolled!==''&&t.rolled!=='0'"],

 ['paired reversal restores exact prior HP','hp:t.expected.hp','hp:expected.hp'],
 ['paired reversal checks full snapshot','JSON.stringify(healthSnapshot(p))===JSON.stringify(t.expected)','true'],
 ['reviewed damage disallows manual targets','preview.rows.some(row=>row.manual)||',''],
 ['reviewed damage rejects stale preview',"preview.signature!==JSON.stringify([campaign,e,targets,type,baseText===''?null:Number(baseText)])",'false'],
 ['group damage requires a selection','targets.length===0||',''],
 ['group damage bound','targets.length>10','targets.length>11'],
 ['group damage unique identities','new Set(targets.map(t=>t.id)).size!==targets.length','false'],
 ['group damage respects explicit outcome','effectTotal(base,t.outcome)',"effectTotal(base,'full')"],
 ['group damage manual cap','amount>10000||',''],
 ['group damage dead targets manual','Boolean(p.vitality?.dead)','false'],
 ['group damage full snapshot signature','JSON.stringify([campaign,e,targets,type,base])','JSON.stringify([campaign,e.id,targets,type,base])'],
 ['group damage native result cap','amount>20000','amount>20001'],
]],['group-condition',[
 ['condition group cannot be empty','ids.length===0||',''],
 ['condition group rejects duplicate identities','new Set(ids).size!==ids.length','false'],
 ['condition duration bounded','rounds>99','rounds>100'],
 ['condition preview exact encounter state','JSON.stringify([campaign,e,ids,condition,rounds])','JSON.stringify([campaign,e.id,ids,condition,rounds])'],
 ['condition removal is explicit','remove?null:Number(roundsText)','Number(roundsText)'],
]],['turn-review',[
 ['finished encounter not reviewable','e.completion||',''],
 ['round wraps and saturates','wrap?Math.min(4294967295,e.round+1):e.round','e.round'],
 ['only active effects','p.active&&',''],
 ['include effects that current participant casts','p.source===current.id||p.targets.includes(current.id)','p.targets.includes(current.id)'],
 ['movement remaining subtracts used','economy.movement_limit-economy.movement_used','economy.movement_limit'],
 ['full encounter signature invalidates reviewed turn','JSON.stringify([campaign,e])','JSON.stringify([campaign,e.id,e.turn])'],
]],['tracked-route',[
 ['explicit cost fits remaining','cost>expected.movement_limit-expected.movement_used','cost>=expected.movement_limit-expected.movement_used'],
 ['move requires exact round','move.round===encounter.round&&',''],
 ['move requires exact turn','move.turn===encounter.turn&&',''],
 ['reversal checks all economy flags','Object.keys(move.expected).every(key=>move.expected[key]===tracker.expected[key])','true'],
 ['paired reversal restores used amount','movement_used:move.expected.movement_used','movement_used:move.movement_used'],
]],['movement-route',[
 ['distance excludes origin','(cells.length-1)*map.feet','cells.length*map.feet'],
 ['limit waypoints','waypoints.length>12','waypoints.length>13'],
 ['footprint must fit','p.x+token.size<=map.width','p.x<=map.width'],
 ['difficult terrain per footprint','difficult+=Number(terrain.has(3))','difficult+=0'],
 ['obstacle per footprint','obstacles+=Number(obstacle)','obstacles+=0'],
 ['skip selected token','t.id!==id&&',''],
 ['elevation minimum','minElevation=Math.min','minElevation=Math.max'],
]],['map-export',[
 ['missing snapshot rejected','if(!snapshot)','if(false)'],
 ['empty PNG rejected','||image.size===0',''],
 ['non-PNG rejected',"||image.type!=='image/png'",''],
 ['stale projection rejected','current()!==snapshot','false'],
]],['map-navigation',[
 ['footprint horizontal exclusive edge','x<t.x+t.size','x<=t.x+t.size'],
 ['footprint vertical exclusive edge','y<t.y+t.size','y<=t.y+t.size'],
 ['footprint includes horizontal start','x>=t.x','x>t.x'],
 ['footprint includes vertical start','y>=t.y','y>t.y'],
 ['scroll backward to cell start','start<current||','false||'],
 ['scroll forward only enough','return end-viewport','return end'],
 ['oversized cell aligns leading edge','||end-start>viewport',''],
]],['tactical-area',[
 ['radius includes boundary','<=length*length','<length*length'],
 ['cone width equals distance','2*cross<=dot','cross<=dot'],
 ['line width uses scale','2*cross*feet<=lineWidth*norm','cross*feet<=lineWidth*norm'],
 ['directed area excludes origin','dot<=0','dot<0'],
 ['area length clips forward cells','dot*feet>length*norm','dot*feet>length*norm*2'],
 ['whole footprint intersection','highlighted.has(y*width+x)','highlighted.has(token.y*width+token.x)'],
]],['monster-tactics',[
 ['target rolls bounded','targets.length>10','targets.length>11'],
 ['target identity distinct','seen.has(target.id)','false'],
 ['target cannot be source','target.id===sourceId','false'],
 ['roll each target individually','roll:roll()','roll:{total:1,dice:[1]}'],
 ['lair requires matching documented base','Number(match[1])!==base','false'],
 ['lair variant greater than base','lair>base','lair>=base'],
]],['error-catalog',[
 ['diagnostic collision rejection','messages[id]!==message','false'],
 ['unknown diagnostic fallback','Object.hasOwn(messages,id)?messages[id]','false?messages[id]'],
]],['sheet-layout',[
 ['reconcile omitted panels','if(!order.includes(key))order.push(key)','if(false)order.push(key)'],
 ['bound panel movement','other>=layout.order.length','other>layout.order.length'],
 ['respect explicit collapsed state','if(collapsed)values.add(key);else values.delete(key)','if(!collapsed)values.add(key);else values.delete(key)'],
]],['handout-image',[
 ['bound PNG width','width>1024','width>1025'],
 ['reject incomplete image data','!hasData||size!==0','size!==0'],
 ['reject trailing bytes','||end!==bytes.length',''],
]],['campaign-search',[
 ['normalize Unicode search',"text.normalize('NFC').toLowerCase()","text.toLowerCase()"],
 ['bounded campaign search results','results.length<50','results.length<51'],
 ['search excludes unmatched records',".includes(query))return;",".includes(query)&&false)return;"],
 ['report archived campaign identity','archived:Boolean(c.archived)','archived:false'],
 ['resolve linked NPC location','worldNames.get(p.location_id)','undefined'],
 ['resolve linked session quest','questNames.get(e.profile.quest)','undefined'],
 ['find planned scene title','scene.profile.title','undefined'],
]],['spell-resolution',[
 ['cantrip threshold','level>=5','level>=6'],
 ['independent beam dice stay per hit','hint.beams?hint.count:','hint.beams?hint.count*tier:'],
 ['upcast adds rays rather than extra damage dice','hint.beams+(slot-hint.level)','hint.beams'],
 ['critical dice multiplier',"outcome==='critical'?2:1","outcome==='critical'?1:1"],
 ['half damage rounds down','Math.floor(safe/2)','Math.ceil(safe/2)'],
]],['command-transport',[
 ['v10 collection codec enabled','version===10?collection10:','false?collection10:'],
 ['v10 encounter economy conversion','encounter5(v,undo10,participant10,effect10)','encounter5(v,undo9)'],
 ['v10 homebrew library conversion','library9(v,homebrew10)','library9(v)'],
 ['v10 reviewed restore tuple converted',"'restore',healthRestore10","'restore',v=>v"],
 ['v10 adapter invoked','version===9||version===10||version===11||version===12||version===13||version===14||version===15||version===16||version===17||version===18?adapt','version===9||version===11||version===12||version===13||version===14||version===15||version===16||version===17||version===18?adapt'],
 ['v11 collection codec enabled','version===11?collection11:','false?collection11:'],
 ['v11 direct profile codec enabled','Object.hasOwn(profiles11,name)','false'],
 ['v11 session records converted',"records11(v,'handouts',handout11)","records11(v,'handouts',e=>e)"],
 ['v11 adapter invoked','version===10||version===11||version===12||version===13||version===14||version===15||version===16||version===17||version===18?adapt','version===10||version===12||version===13||version===14||version===15||version===16||version===17||version===18?adapt'],
 ['v12 collection codec enabled','version===12?collection12:','false?collection12:'],
 ['v12 prep codec enabled',"field(v,'prep',prep12)","field(v,'prep',x=>x)"],
 ['v12 quest objective codec',"quest11(records11(v,'objectives',task12))","quest11(v)"],
 ['v12 adapter invoked','version===11||version===12||version===13||version===14||version===15||version===16||version===17||version===18?adapt','version===11||version===13||version===14||version===15||version===16||version===17||version===18?adapt'],
 ['v13 collection codec enabled','version===13?collection13:','false?collection13:'],
 ['v13 participant vitality conversion','participant5(v,economy10,vitality13)','participant5(v,economy10)'],
 ['v13 undo vitality conversion','undo9(v,economy10,vitality13)','undo9(v,economy10)'],
 ['v13 map overlay conversion',"records11(field(v,'undo_cell',cellUndo13),'overlays',overlay13)","field(v,'undo_cell',cellUndo13)"],
 ['v13 direct damage restoration conversion',"'restore',restore13","'restore',healthRestore10"],
 ['v13 history conversion',"records11(field(v,'completion',completion12),'history',event13)","field(v,'completion',completion12)"],
 ['v13 adapter invoked','version===12||version===13||version===14||version===15||version===16||version===17||version===18?adapt','version===12||version===14||version===15||version===16||version===17||version===18?adapt'],
 ['v14 adapter invoked','version===13||version===14||version===15||version===16||version===17||version===18?adapt','version===13||version===15||version===16||version===17||version===18?adapt'],
 ['v18 adapter invoked','version===17||version===18?adapt','version===17?adapt'],
 ['v18 campaign tuple enabled',"domain==='campaign'&&version===18&&Object.hasOwn(CAMPAIGN_FIELDS18,name)","false"],
 ['v18 participant default quantity',"name==='add_participant'&&key==='quantity'&&fields[key]===undefined?1:fields[key]","fields[key]"],
 ['v18 unknown campaign fields refused','Object.keys(fields).some(key=>!keys.includes(key))?fields:keys.map(key=>name','false?fields:keys.map(key=>name'],
 ['v17 adapter invoked','version===16||version===17||version===18?adapt','version===16||version===18?adapt'],
 ['v17 root tuple enabled',"domain==='root'&&(version===17||version===18)&&Object.hasOwn(ROOT_FIELDS17,name)","false"],
 ['v17 only root tuple conversion',"domain==='root'&&(version===17||version===18)&&Object.hasOwn(ROOT_FIELDS17,name)","(version===17||version===18)&&Object.hasOwn(ROOT_FIELDS17,name)"],
 ['v17 preserves root field order','keys.map(key=>fields[key])','keys.slice().reverse().map(key=>fields[key])'],
 ['v16 adapter invoked','version===15||version===16||version===17||version===18?adapt','version===15||version===17||version===18?adapt'],
 ['v16 journey converted',"field(fields,'journey',journey16)","fields"],
 ['v16 reward converted',"field(fields,'grant',grantReward16)","fields"],
 ['v16 health review converted',"field(fields,'review',snapshotHp16)","fields"],
 ['v16 review nullable restore',"['restore_hp',null]","['restore_hp',0]"],
 ['v15 adapter invoked','version===14||version===15||version===16||version===17||version===18?adapt','version===14||version===16||version===17||version===18?adapt'],
 ['v15 collection codec enabled','version>=15?collection15:','false?collection15:'],
 ['v15 library details actually converted',"field(v,'data',data15)","field(v,'data',data)"],
 ['v15 creature actions convert',"records11(v,'actions',creatureAction15)","v"],
 ['v15 creature save prompts convert',"field(v,'save',savePrompt15)","v"],
 ['v15 snapshot details convert',"tuple(field(v,'details',creatureDetails15),[['name'],['description'],['details',null]])","tuple(v,[['name'],['description'],['details',null]])"],
 ['v15 import bundle convert','version>=15?bundle15:','false?bundle15:'],
 ['v15 direct library edit convert','version>=15?data15:data','data'],
 ['v15 snapshot participant convert','participant5(v,economy10,vitality13,snapshot15)','participant5(v,economy10,vitality13)'],
 ['v15 direct snapshot convert',"field(fields,'homebrew_snapshot',snapshot15)","fields"],

 ['v14 collection leaves nested character wire','collection7(v,character14,campaigns13','collection7(v,character8,campaigns13'],
 ['v14 character adapter invoked','version>=14?character14:','false?character14:'],
 ['v14 item charges preserved',"field(v,'charges',charges14)","v"],
 ['v14 feat choices tagged',"field(v,'choice',data),[['level'],['choice']]","v,[['level'],['choice']]"],
 ['v14 direct class level conversion',"fields=records11(fields,'secondary',classLevel14)","fields=fields"],
 ['v14 direct attack conversion',"field(fields,'attack',attack14)","fields"],
 ['v14 direct item conversion',"field(fields,'item',item14)","fields"],
 ['v14 spell choices conversion',"records11(v,'entries',spellChoice14)","v"],




 ['v9 nested combat undo conversion','encounter5(v,undo9)','encounter5(v)'],
 ['v9 reviewed damage tuple conversion','many(ts,t=>version>=13?damageTarget13(t):version>=10?damageTarget10(t):damageTarget9(t))','ts'],

 ['v9 collection adapter enabled','version===9?collection9:','false?collection9:'],
 ['v9 session tuple conversion','campaign5(v,session9,encounter9)','campaign5(v,null,encounter9)'],
 ['v9 library tuple default','collection7(v,character8,campaigns9,library9,[1,1,[],[]])','collection7(v,character8,campaigns9,library9,[1,2,[],[]])'],
 ['v9 adapter invoked','version===8||version===9||version===10||version===11||version===12||version===13||version===14||version===15||version===16||version===17||version===18?adapt','version===8||version===10||version===11||version===12||version===13||version===14||version===15||version===16||version===17||version===18?adapt'],
 ['v8 nested character codec enabled','version===8?character8:','false?character8:'],
 ['v8 collection codec enabled','version===8?collection8:','false?collection8:'],
 ['v8 combat tuple converted',"field(v,'combat',combat8)","v"],
 ['v8 spellbook tuple converted',"'spellbook',spellbook8","'spellbook',x=>x"],
 ['v8 native coin default',"['coins',[0,0,0,0,0]]","['coins',[0,0,0,0,1]]"],
 ['v8 adapter invoked','version===7||version===8||version===9||version===10||version===11||version===12||version===13||version===14||version===15||version===16||version===17||version===18?adapt','version===7||version===9||version===10||version===11||version===12||version===13||version===14||version===15||version===16||version===17||version===18?adapt'],
 ['v7 only converts character record commands','version<7||CHARACTER_ACTIONS.includes(name)','true'],
 ['v7 direct character tuple enabled','version===7?character7:character','false?character7:character'],
 ['v7 collection tuple enabled','version===7?collection7:','false?collection7:'],
 ['v7 adapter invoked','version===6||version===7||version===8||version===9||version===10||version===11||version===12||version===13||version===14||version===15||version===16||version===17||version===18?adapt','version===6||version===8||version===9||version===10||version===11||version===12||version===13||version===14||version===15||version===16||version===17||version===18?adapt'],
 ['v7 native next container default',"['next_container_id',1]","['next_container_id',0]"],
 ['v6 tuple wrapper conversion is enabled','version===6?collection6:','false?collection6:'],
 ['v5 tuple conversion is enabled','version===5?collection5:collection','false?collection5:collection'],
 ['reject unknown tuple fields','if(Object.keys(value).some(key=>!fields.some(f=>f[0]===key)))return value;','if(false)return value;'],
 ['preserve tuple native defaults','Object.hasOwn(value,k)?value[k]:d','value[k]'],

 ['v4 actually adapts data','version===4||version===5||version===6||version===7||version===8||version===9||version===10||version===11||version===12||version===13||version===14||version===15||version===16||version===17||version===18?adapt(raw,domain,name,version)','version===5||version===6||version===7||version===8||version===9||version===10||version===11||version===12||version===13||version===14||version===15||version===16||version===17||version===18?adapt(raw,domain,name,version)'],
 ['v4 bookmarks are tagged',"field(fields,'key',data)","fields"],
 ['nested vitality command',"domain==='campaign'&&name==='vitality'","domain==='campaign'&&name==='wrong'",],
 ['unit command fields cannot disappear','Object.keys(fields).length?','false?'],
 ['only known actions transform nested operations',"['collection','combat','spellbook','subclass','advancement'].includes(name)","true"]
]],['offline-probe',[
 ['offline readiness requires every asset','expected.every(asset=>response.assets.includes(asset))','expected.some(asset=>response.assets.includes(asset))'],
 ['stale controller cannot confirm assets','worker===getController()&&','true&&'],
 ['offline retry is bounded and useful','attempt<6','attempt<1'],
]]];
const dir=await mkdtemp(join(tmpdir(),'wayfarer-spell-mutants-'));
try{
 await mkdir(join(dir,'src/lib'),{recursive:true});await mkdir(join(dir,'unit'));
 for(const name of await readdir(new URL('../src/lib/',import.meta.url)))if(name.endsWith('.mjs'))await copyFile(new URL('../src/lib/'+name,import.meta.url),join(dir,'src/lib',name));
 for(const [module,cases] of groups){
 const source=await readFile(new URL('../src/lib/'+module+'.mjs',import.meta.url),'utf8');
 const testPath=join(dir,'unit',module+'.test.mjs');
 await copyFile(new URL('./'+module+'.test.mjs',import.meta.url),testPath);
 for(const [name,old,replacement] of cases){
  assert.equal(source.split(old).length,2,'Stale mutation target: '+name);
  await writeFile(join(dir,'src/lib',module+'.mjs'),source.replace(old,replacement));
  const run=spawnSync(process.execPath,['--test',testPath],{encoding:'utf8',timeout:15000});
  assert.equal(run.status,1,'Mutation survived or test execution failed: '+name);
  assert.match(run.stdout,/AssertionError/,'Mutation did not fail a rule assertion: '+name);
  console.log('Killed:',name);
 }
 await writeFile(join(dir,'src/lib',module+'.mjs'),source);
 }
}finally{await rm(dir,{recursive:true,force:true})}
