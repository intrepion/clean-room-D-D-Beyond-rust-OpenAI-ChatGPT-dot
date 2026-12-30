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
  'Chill Touch': {level:0, page:115, kind:'attack', count:1, sides:10, type:'Necrotic', note:'On a hit, the target cannot regain HP until the end of your next turn.'},
  'Eldritch Blast': {level:0, page:127, kind:'attack', count:1, sides:10, beams:1, type:'Force', note:'Roll a separate attack and effect for each beam; choose each target manually.'},
  'Poison Spray': {level:0, page:153, kind:'attack', count:1, sides:12, type:'Poison'},
  'Produce Flame': {level:0, page:156, kind:'attack', count:1, sides:8, type:'Fire', note:'Hurl the existing flame with a Magic action.'},
  'Vicious Mockery': {level:0, page:171, kind:'save', ability:'Wisdom', count:1, sides:6, type:'Psychic', success:'none', note:'On a failed save, the next attack before the end of its next turn has Disadvantage.'},
  'Burning Hands': {level:1, page:114, kind:'save', ability:'Dexterity', count:3, sides:6, increment:1, type:'Fire', success:'half'},
  'Dissonant Whispers': {level:1, page:124, kind:'save', ability:'Wisdom', count:3, sides:6, increment:1, type:'Psychic', success:'half', note:'On failure, spend the target’s available Reaction to move away by a safe route.'},
  'Hellish Rebuke': {level:1, page:140, kind:'save', ability:'Dexterity', count:2, sides:10, increment:1, type:'Fire', success:'half', note:'Reaction to damage from a visible creature within 60 feet.'},
  'Inflict Wounds': {level:1, page:143, kind:'save', ability:'Constitution', count:2, sides:10, increment:1, type:'Necrotic', success:'half'},
  'Thunderwave': {level:1, page:169, kind:'save', ability:'Constitution', count:2, sides:8, increment:1, type:'Thunder', success:'half', note:'On failure, push the target 10 feet away.'},
  'Shatter': {level:2, page:161, kind:'save', ability:'Constitution', count:3, sides:8, increment:1, type:'Thunder', success:'half', note:'Constructs have Disadvantage on the save.'},
  'Scorching Ray': {level:2, page:159, kind:'attack', count:2, sides:6, beams:3, type:'Fire', note:'Roll a separate attack and effect for each ray; choose each target manually.'},
  'Lightning Bolt': {level:3, page:144, kind:'save', ability:'Dexterity', count:8, sides:6, increment:1, type:'Lightning', success:'half'},
  'Mass Healing Word': {level:3, page:148, kind:'heal', count:2, sides:4, increment:1, type:'healing', note:'Apply the rolled healing to the chosen targets (up to six) manually.'},
  'Cone of Cold': {level:5, page:117, kind:'save', ability:'Constitution', count:8, sides:8, increment:1, type:'Cold', success:'half'},
  'Mass Cure Wounds': {level:5, page:147, kind:'heal', count:5, sides:8, increment:1, type:'healing', note:'Apply the rolled healing to the chosen targets (up to six) manually.'},

});

export function effectExpression(name, level, slot, abilityModifier, outcome) {
  const hint=Object.hasOwn(resolutionHints,name)?resolutionHints[name]:null;
  if(!hint || !Number.isInteger(level) || level<1 || level>20 || !Number.isInteger(slot) ||
     (hint.level===0?slot!==0:slot<hint.level||slot>9) ||
     !Number.isInteger(abilityModifier)||abilityModifier< -5||abilityModifier>5) throw Error('Invalid spell resolution');
  const choices=hint.kind==='attack'?['hit','critical','miss']:hint.kind==='save'?['failed','succeeded']:['heal'];
  if(!choices.includes(outcome))throw Error('Choose a valid target outcome');
  const tier=1+Number(level>=5)+Number(level>=11)+Number(level>=17);
  // Multi-ray spells add independent attacks, never dice to a single hit.
  const count=hint.beams?hint.count:hint.level===0?hint.count*tier:hint.count+(slot-hint.level)*hint.increment;
  const beams=hint.beams?(hint.level===0?tier:hint.beams+(slot-hint.level)):null;
  return {count:count*(outcome==='critical'?2:1),sides:hint.sides,bonus:hint.kind==='heal'?abilityModifier:0,
    reduction:outcome==='miss'||(outcome==='succeeded'&&hint.success==='none')?'none':outcome==='succeeded'&&hint.success==='half'?'half':'full',
    ...(beams!==null?{beams}:{})};
}
export function effectTotal(total,reduction){
  const safe=Math.max(0,total);
  return reduction==='none'?0:reduction==='half'?Math.floor(safe/2):safe;
}
