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
