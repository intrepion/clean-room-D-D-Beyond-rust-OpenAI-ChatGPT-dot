import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolutionHints,effectExpression,effectTotal} from '../src/lib/spell-resolution.mjs';
test('cantrip scaling at exact character levels and critical attack dice',()=>{
 for(const name of ['Fire Bolt','Ray of Frost','Shocking Grasp','Sacred Flame','Acid Splash']){
  const hint=resolutionHints[name];
  for(const [level,count] of [[1,1],[4,1],[5,2],[10,2],[11,3],[16,3],[17,4],[20,4]]){
   const outcome=hint.kind==='attack'?'hit':'failed';
   assert.deepEqual(effectExpression(name,level,0,3,outcome),{count,sides:hint.sides,bonus:0,reduction:'full'});
   if(hint.kind==='attack'){
    assert.equal(effectExpression(name,level,0,3,'critical').count,2*count);
    assert.equal(effectExpression(name,level,0,3,'miss').reduction,'none');
   }else assert.equal(effectExpression(name,level,0,3,'succeeded').reduction,'none');
  }
 }
});
test('upcasting: attack, save half rounded down, healing only adds ability once',()=>{
 for(let slot=1;slot<=9;slot++){
  assert.equal(effectExpression('Guiding Bolt',20,slot,4,'critical').count,2*(slot+3));
  for(const name of ['Cure Wounds','Healing Word']){
   assert.deepEqual(effectExpression(name,20,slot,-2,'heal'),{count:2*slot,sides:resolutionHints[name].sides,bonus:-2,reduction:'full'});
  }
 }
 assert.equal(effectExpression('Fireball',5,3,2,'failed').count,8);
 assert.deepEqual(effectExpression('Fireball',20,9,2,'succeeded'),{count:14,sides:6,bonus:0,reduction:'half'});
 assert.equal(effectTotal(35,'half'),17);
 assert.equal(effectTotal(35,'none'),0);
 assert.equal(effectTotal(35,'full'),35);
 assert.equal(effectTotal(-3,'full'),0);
});
test('invalid spells, slots, levels, modifiers and outcomes are rejected',()=>{
 for(const args of [['bogus',1,0,0,'hit'],['constructor',1,0,0,'hit'],['Fire Bolt',0,0,0,'hit'],['Fire Bolt',21,0,0,'hit'],['Fire Bolt',1.5,0,0,'hit'],['Fire Bolt',1,1,0,'hit'],['Guiding Bolt',1,0,0,'hit'],['Fireball',5,2,0,'failed'],['Fireball',5,10,0,'succeeded'],['Fireball',5,3.5,0,'failed'],['Fireball',5,3,0.5,'failed'],['Fireball',5,3,-6,'failed'],['Fireball',5,3,6,'failed'],['Fireball',5,3,0,'critical'],['Cure Wounds',1,1,0,'hit']])assert.throws(()=>effectExpression(...args));
});

test('expanded licensed saving throws and healing have independent expected dice and slot increments',()=>{
 const fixtures=[
 ['Burning Hands',1,3,6,1],['Dissonant Whispers',1,3,6,1],['Hellish Rebuke',1,2,10,1],
 ['Inflict Wounds',1,2,10,1],['Thunderwave',1,2,8,1],['Shatter',2,3,8,1],
 ['Lightning Bolt',3,8,6,1],['Cone of Cold',5,8,8,1]
 ];
 for(const [name,base,count,sides,increment] of fixtures){
  for(let slot=base;slot<=9;slot++){
   assert.deepEqual(effectExpression(name,20,slot,3,'failed'),{count:count+(slot-base)*increment,sides,bonus:0,reduction:'full'});
   assert.equal(effectExpression(name,20,slot,3,'succeeded').reduction,'half');
  }
  assert.throws(()=>effectExpression(name,20,base-1,3,'failed'));
 }
 for(const [name,base,count,sides] of [['Mass Healing Word',3,2,4],['Mass Cure Wounds',5,5,8]]){
  for(let slot=base;slot<=9;slot++)assert.deepEqual(effectExpression(name,20,slot,-2,'heal'),{count:count+slot-base,sides,bonus:-2,reduction:'full'});
 }
 for(const [name,sides,outcome] of [['Chill Touch',10,'hit'],['Poison Spray',12,'hit'],['Produce Flame',8,'hit'],['Vicious Mockery',6,'failed']]){
  for(const [level,count] of [[1,1],[4,1],[5,2],[10,2],[11,3],[16,3],[17,4],[20,4]])assert.deepEqual(effectExpression(name,level,0,3,outcome),{count,sides,bonus:0,reduction:'full'});
 }
});
test('separate rays scale count of attacks, not damage of a single hit',()=>{
 for(const [level,beams] of [[1,1],[4,1],[5,2],[10,2],[11,3],[16,3],[17,4],[20,4]]){
  assert.deepEqual(effectExpression('Eldritch Blast',level,0,5,'hit'),{count:1,sides:10,bonus:0,reduction:'full',beams});
  assert.deepEqual(effectExpression('Eldritch Blast',level,0,5,'critical'),{count:2,sides:10,bonus:0,reduction:'full',beams});
  assert.equal(effectExpression('Eldritch Blast',level,0,5,'miss').reduction,'none');
 }
 for(let slot=2;slot<=9;slot++){
  assert.deepEqual(effectExpression('Scorching Ray',20,slot,5,'hit'),{count:2,sides:6,bonus:0,reduction:'full',beams:slot+1});
  assert.equal(effectExpression('Scorching Ray',20,slot,5,'critical').count,4);
 }
});
