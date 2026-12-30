// A new controller or a late reply may race a page reload. Only the current
// probe and controller can declare the exact requested assets offline-ready.
export function createOfflineProbe({getController,query,expected,expectedVersion,report,wait}){
 let generation=0;
 return async function check(){
  const run=++generation;report('checking');
  for(let attempt=0;attempt<6;attempt++){
   const worker=getController();
   if(worker){
    let response;
    try{response=await query(worker)}catch{response=null}
    if(run!==generation)return;
    if(worker===getController()&&response?.complete===true&&response.version===expectedVersion&&Array.isArray(response?.assets)&&expected.every(asset=>response.assets.includes(asset))){
     report('ready');return;
    }
   }
   if(attempt<5)await wait();
   if(run!==generation)return;
  }
  report('unavailable');
 };
}
