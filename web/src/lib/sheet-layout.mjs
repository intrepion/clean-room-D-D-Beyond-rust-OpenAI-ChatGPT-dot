// Device-local presentation preference; never contains character data.
export const PANEL_KEYS=Object.freeze(['sheet-panel','equipment-panel','attacks-panel','spells-panel','coins-panel','dice-panel']);
export function defaultSheetLayout(){return {version:1,order:[...PANEL_KEYS],collapsed:[]};}
export function sanitizeSheetLayout(value){
 if(!value||value.version!==1||!Array.isArray(value.order)||!Array.isArray(value.collapsed))return defaultSheetLayout();
 const known=keys=>[...new Set(keys.filter(k=>PANEL_KEYS.includes(k)))];
 const order=known(value.order);for(const key of PANEL_KEYS)if(!order.includes(key))order.push(key);
 return {version:1,order,collapsed:known(value.collapsed)};
}
export function moveSheetPanel(layout,key,earlier){
 const index=layout.order.indexOf(key),other=index+(earlier?-1:1);
 if(index<0||other<0||other>=layout.order.length)return layout;
 const order=[...layout.order];[order[index],order[other]]=[order[other],order[index]];
 return {...layout,order};
}
export function setSheetCollapsed(layout,key,collapsed){
 if(!PANEL_KEYS.includes(key))return layout;
 const values=new Set(layout.collapsed);if(collapsed)values.add(key);else values.delete(key);
 return {...layout,collapsed:[...values]};
}
