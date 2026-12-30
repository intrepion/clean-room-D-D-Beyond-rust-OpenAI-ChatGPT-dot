import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PANEL_KEYS,defaultSheetLayout,sanitizeSheetLayout,moveSheetPanel,setSheetCollapsed} from '../src/lib/sheet-layout.mjs';
test('invalid or future preference schema falls back; valid partial layouts reconcile known keys',()=>{
 const def=defaultSheetLayout();
 for(const value of [null,{}, {version:2,order:[],collapsed:[]},{version:1,order:'bad',collapsed:[]},{version:1,order:[],collapsed:null}])assert.deepEqual(sanitizeSheetLayout(value),def);
 const custom=sanitizeSheetLayout({version:1,order:['spells-panel','junk','spells-panel','sheet-panel'],collapsed:['sheet-panel','junk','sheet-panel']});
 assert.deepEqual(custom.order,['spells-panel','sheet-panel',...PANEL_KEYS.filter(k=>!['spells-panel','sheet-panel'].includes(k))]);
 assert.deepEqual(custom.collapsed,['sheet-panel']);
 assert.deepEqual(sanitizeSheetLayout(custom),custom);
 assert.notEqual(defaultSheetLayout().order,def.order);
});
test('moves are bounded, immutable, and unknown keys cannot be injected',()=>{
 const initial=defaultSheetLayout();
 const moved=moveSheetPanel(initial,'spells-panel',true);assert.notEqual(moved,initial);
 assert.equal(moved.order.indexOf('spells-panel'),initial.order.indexOf('spells-panel')-1);
 assert.deepEqual(moveSheetPanel(moved,'spells-panel',false),initial);
 assert.equal(moveSheetPanel(initial,'sheet-panel',true),initial);
 assert.equal(moveSheetPanel(initial,'dice-panel',false),initial);
 assert.equal(moveSheetPanel(initial,'unknown',true),initial);
 assert.deepEqual(initial.order,PANEL_KEYS);
});
test('explicit collapsed state is stable and can be reversed without touching order',()=>{
 const initial=defaultSheetLayout();const a=setSheetCollapsed(initial,'equipment-panel',true);
 assert.deepEqual(a.collapsed,['equipment-panel']);assert.deepEqual(initial.collapsed,[]);
 assert.deepEqual(setSheetCollapsed(a,'equipment-panel',true),a);
 assert.deepEqual(setSheetCollapsed(a,'equipment-panel',false),initial);
 assert.equal(setSheetCollapsed(a,'invalid',true),a);
 assert.deepEqual(a.order,initial.order);
});
