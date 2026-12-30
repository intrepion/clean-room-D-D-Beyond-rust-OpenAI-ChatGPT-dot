// Explicit GM comparison only: an encounter snapshot has no durable sheet link.
function health(hp,max,vitality={},tracking=true){
 return {hp,max,temporary:vitality.temporary_hp??0,successes:vitality.successes??0,failures:vitality.failures??0,stable:vitality.stable??false,dead:vitality.dead??false,tracking};
}
export function encounterHealthReview(collection,campaignId,encounterId,participantId,memberId,deriveMax){
 const campaign=collection.campaigns.campaigns.find(c=>c.id===campaignId),encounter=campaign?.encounters.find(e=>e.id===encounterId);
 const participant=encounter?.participants.find(p=>p.id===participantId&&p.source==='Character snapshot');
 const member=campaign?.party?.find(m=>m.id===memberId),entry=collection.characters.find(c=>c.id===member?.character_id);
 if(!campaign||!encounter||!participant||!member||!entry) return null;
 const max=deriveMax(entry.character);
 if(!Number.isInteger(max)||max<1||max<entry.character.hp)throw Error('Native character maximum HP unavailable.');
 const snapshot=health(participant.hp,participant.max_hp,participant.vitality,participant.death_saves===true);
 const sheet=health(entry.character.hp,max,entry.character.combat);
 return {signature:JSON.stringify([campaign.id,encounter,member,entry]),participant:{id:participant.id,name:participant.name,health:snapshot},character:{member:member.id,id:entry.id,name:entry.character.name,health:sheet},different:Object.keys(snapshot).some(key=>snapshot[key]!==sheet[key])};
}


// Native command is separately validated. The browser can only prepare this
// correction from an exact current reviewed comparison; all other states
// remain manual. No name matching, no temp/death state synchronization.
export function snapshotHpPlan(previous,current,campaignId,encounter){
 if(!previous||!current||!encounter||previous.signature!==current.signature)return null;
 const p=current.participant.health,s=current.character.health;
 if(p.hp<=0||s.hp<=0||p.max!==s.max||p.hp===s.hp||
 p.temporary||s.temporary||p.successes||s.successes||p.failures||s.failures||p.stable||s.stable||p.dead||s.dead)return null;
 return {campaign:campaignId,encounter:encounter.id,participant:current.participant.id,member:current.character.member,character:current.character.id,round:encounter.round,turn:encounter.turn,snapshot_hp:p.hp,sheet_hp:s.hp,maximum:p.max};
}


// Receipt from an actual successful local HP correction; no durable history.
// Only the exact post-correction sheet and unchanged snapshot can be reversed.
export function snapshotHpReceipt(before,after){
 if(!before||!after||before.participant.id!==after.participant.id||before.character.member!==after.character.member||before.character.id!==after.character.id||
 before.character.health.hp===after.character.health.hp||after.participant.health.hp!==after.character.health.hp||
 before.participant.health.hp!==after.participant.health.hp||before.character.health.max!==after.character.health.max)return null;
 return {signature:after.signature,prior:before.character.health.hp};
}
export function snapshotHpUndoPlan(receipt,current,campaignId,encounter){
 if(!receipt||!current||!encounter||receipt.signature!==current.signature)return null;
 const p=current.participant.health,s=current.character.health,restore=receipt.prior;
 if(!Number.isInteger(restore)||restore<=0||restore>s.max||restore===s.hp||p.hp<=0||p.hp!==s.hp||p.max!==s.max||
 p.temporary||s.temporary||p.successes||s.successes||p.failures||s.failures||p.stable||s.stable||p.dead||s.dead)return null;
 return {campaign:campaignId,encounter:encounter.id,participant:current.participant.id,member:current.character.member,character:current.character.id,round:encounter.round,turn:encounter.turn,snapshot_hp:p.hp,sheet_hp:s.hp,maximum:p.max,restore_hp:restore};
}
