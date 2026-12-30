// The host provides a validated native map/encounter. This adapter constructs
// an explicit compare-and-set command; the native transaction is authoritative.
function linkedTracker(map,token,encounter){
 if(!token||!encounter||encounter.completion||map.encounter!==encounter.id)return null;
 const p=encounter.participants.find(p=>p.id===token.participant);
 return p?.economy?{participant:p.id,expected:{...p.economy}}:null;
}
export function trackedMove(campaign,map,token,encounter,waypoints,costText){
 const tracker=linkedTracker(map,token,encounter),target=waypoints.at(-1);
 if(!tracker||!target||costText==='')return null;
 const cost=Number(costText),{expected}=tracker;
 if(!Number.isInteger(cost)||cost<0||cost>expected.movement_limit-expected.movement_used)return null;
 if(target.x===token.x&&target.y===token.y&&cost===0)return null;
 return {operation:'set_tracked_map_position',campaign,map:map.id,id:token.id,encounter:encounter.id,participant:tracker.participant,
  from:[token.x,token.y],to:[target.x,target.y],expected,movement_used:expected.movement_used+cost,round:encounter.round,turn:encounter.turn};
}
export function reverseMove(move){
 return {...move,from:move.to,to:move.from,expected:{...move.expected,movement_used:move.movement_used},movement_used:move.expected.movement_used};
}
export function matchesTrackedMove(move,campaign,map,token,encounter){
 const tracker=linkedTracker(map,token,encounter);
 if(!tracker||!move)return false;
 return move.campaign===campaign&&move.map===map.id&&move.id===token.id&&move.encounter===encounter.id&&move.participant===tracker.participant&&move.round===encounter.round&&move.turn===encounter.turn&&
  move.from[0]===token.x&&move.from[1]===token.y&&Object.keys(move.expected).every(key=>move.expected[key]===tracker.expected[key]);
}
