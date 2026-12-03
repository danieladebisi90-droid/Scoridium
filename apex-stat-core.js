/* Shared event statistics; no database writes. */
window.ApexStatCore = (function buildStats(){
 const types=['shot','free_throw','assist','offensive_rebound','defensive_rebound','steal','block','turnover','foul'];
 const isOurs=e=>['us','our','ours'].includes(String(e.team??'').toLowerCase());
 const hasRecordedStats=events=>events.some(e=>types.includes(e.type));
 function addEvent(p,e){const points=Number(e.points)||0;switch(e.type){
 case 'shot':p.fga++;if(points===3)p.threeAtt++;if(e.made===true){p.fgm++;p.pts+=points;if(points===3)p.threeMade++;}break;
 case 'free_throw':p.fta++;if(e.made===true){p.ftm++;p.pts++;}break;
 case 'offensive_rebound':p.oreb++;p.reb++;break;
 case 'defensive_rebound':p.dreb++;p.reb++;break;
 case 'assist':p.ast++;break;case 'steal':p.stl++;break;case 'block':p.blk++;break;case 'turnover':p.tov++;break;case 'foul':p.pf++;break;
 }return p;}
 const empty=()=>Object.fromEntries(['pts','reb','oreb','dreb','ast','stl','blk','tov','pf','fgm','fga','threeMade','threeAtt','ftm','fta'].map(k=>[k,0]));
 const summarize=events=>events.reduce(addEvent,empty());
 function score(e){if(e.type==='shot')return e.made===true?(Number(e.points)||0):0;if(e.type==='free_throw')return e.made===true?1:0;if(e.type==='opponent_score')return e.made===false?0:(Number(e.points)||0);return 0;}
 async function loadEvents(client,ids){const events=[];for(let i=0;i<ids.length;i+=50){for(let offset=0;;offset+=500){const {data,error}=await client.from('game_events').select('*').in('game_id',ids.slice(i,i+50)).order('created_at',{ascending:true}).order('id',{ascending:true}).range(offset,offset+499);if(error)throw error;events.push(...(data||[]));if(!data||data.length<500)break;}}return events;}
 return Object.freeze({isOurs,hasRecordedStats,addEvent,summarize,score,loadEvents});
})();
