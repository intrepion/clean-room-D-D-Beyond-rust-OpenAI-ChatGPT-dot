// Original compact resolution hints for verified SRD 5.2.1 spell entries.
// Printed page numbers; full text and attribution in the compendium/NOTICE.
// No interpretation of arbitrary prose, targeting, slots or HP changes.
export const resolutionHints = Object.freeze({
  'Acid Splash': {level:0, page:107, kind:'save', ability:'Dexterity', count:1, sides:6, type:'Acid', success:'none'},
  'Fire Bolt': {level:0, page:132, kind:'attack', count:1, sides:10, type:'Fire'},
  'Ray of Frost': {level:0, page:157, kind:'attack', count:1, sides:8, type:'Cold', note:'On a hit, reduce Speed by 10 feet until the start of your next turn.'},
  'Sacred Flame': {level:0, page:159, kind:'save', ability:'Dexterity', count:1, sides:8, type:'Radiant', success:'none', note:'Half and Three-Quarters Cover do not benefit this save.'},
  'Shocking Grasp': {level:0, page:162, kind:'attack', count:1, sides:8, type:'Lightning', note:'On a hit, no Opportunity Attacks until the start of the target’s next turn.'},
  'Guiding Bolt': {level:1, page:138, kind:'attack', count:4, sides:6, increment:1, type:'Radiant', note:'On a hit, the next attack against the target before the end of your next turn has Advantage.'},
  'Fireball': {level:3, page:131, kind:'save', ability:'Dexterity', count:8, sides:6, increment:1, type:'Fire', success:'half'},
  'Cure Wounds': {level:1, page:121, kind:'heal', count:2, sides:8, increment:2, type:'healing'},
  'Healing Word': {level:1, page:139, kind:'heal', count:2, sides:4, increment:2, type:'healing'},
});

export function effectExpression(name, level, slot, abilityModifier, outcome) {
  const hint=Object.hasOwn(resolutionHints,name)?resolutionHints[name]:null;
  if(!hint || !Number.isInteger(level) || level<1 || level>20 || !Number.isInteger(slot) ||
     (hint.level===0?slot!==0:slot<hint.level||slot>9) ||
     !Number.isInteger(abilityModifier)||abilityModifier< -5||abilityModifier>5) throw Error('Invalid spell resolution');
  const choices=hint.kind==='attack'?['hit','critical','miss']:hint.kind==='save'?['failed','succeeded']:['heal'];
  if(!choices.includes(outcome))throw Error('Choose a valid target outcome');
  const count=hint.level===0?hint.count*(1+Number(level>=5)+Number(level>=11)+Number(level>=17)):hint.count+(slot-hint.level)*hint.increment;
  return {count:count*(outcome==='critical'?2:1),sides:hint.sides,bonus:hint.kind==='heal'?abilityModifier:0,
    reduction:outcome==='miss'||(outcome==='succeeded'&&hint.success==='none')?'none':outcome==='succeeded'&&hint.success==='half'?'half':'full'};
}
export function effectTotal(total,reduction){
  const safe=Math.max(0,total);
  return reduction==='none'?0:reduction==='half'?Math.floor(safe/2):safe;
}
