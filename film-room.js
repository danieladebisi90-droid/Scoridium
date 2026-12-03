(()=>{
'use strict';
const $=id=>document.getElementById(id);
const gameId=new URLSearchParams(location.search).get('gameId');
const teamId=sessionStorage.getItem('selectedTeamId'),seasonId=sessionStorage.getItem('selectedSeasonId');
const activities=['stat','shot','combined']; // New combined mode retains its own review status.
const names={not_started:'Not Started',in_progress:'In Progress',completed:'Completed'};
const destinations={stat:'postgame-track.html?mode=stat',shot:'postgame-track.html?mode=shot',combined:'postgame-track.html?mode=combined'};
const records=new Map();let user=null,ready=false;
const liveScore=$('room-scores');
async function updateMiniScore(game){
 const scores={us:0,opponent:0};
 const result=await supabaseClient.from('game_events').select('team,type,points,made').eq('game_id',gameId).limit(10000);
 if(result.error)return;
 for(const e of result.data||[])if(e.made===true&&['shot','free_throw'].includes(e.type))scores[e.team]=(scores[e.team]||0)+Number(e.points||0);
 $('room-us-points').textContent=scores.us;$('room-opp-points').textContent=scores.opponent;
 $('room-final-score').textContent='OFFICIAL '+(game.team_score??'—')+'–'+(game.opponent_score??'—');
 $('room-us-label').textContent=game.teamName||'TRACKED TEAM';$('room-opp-label').textContent=game.opponent||'OPPONENT';
 liveScore.hidden=false;
}
const message=s=>{$('room-message').textContent=s;};
function dateLabel(value){
 if(!value)return 'Not reviewed yet';
 const date=new Date(value);return Number.isNaN(+date)?'Not reviewed yet':new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'long',day:'numeric'}).format(date);
}
function display(){
 for(const activity of activities){
  const card=document.querySelector('[data-activity="'+activity+'"]');
  const record=records.get(activity),status=record?.status||'not_started';
  card.dataset.status=status;
  card.querySelector('.room-status').textContent=names[status]||names.not_started;
  card.querySelector('.room-reviewed').textContent='Last Reviewed: '+dateLabel(record?.last_reviewed_at);
  card.querySelector('[data-open]').textContent=status==='not_started'?'Start':status==='completed'?'Review':'Continue';
  const complete=card.querySelector('[data-complete]');
  complete.hidden=status==='not_started';
  complete.textContent=status==='completed'?'Reopen':'Mark Completed';
 }
}
async function update(activity,nextStatus,{reviewed=false}={}){
 if(!ready||!user)return false;
 const previous=records.get(activity);
 const now=new Date().toISOString();
 const payload={game_id:gameId,activity,status:nextStatus,updated_by:user.id,updated_at:now,
  last_reviewed_at:reviewed?now:previous?.last_reviewed_at||null,
  last_reviewed_by:reviewed?user.id:previous?.last_reviewed_by||null};
 const {error}=await supabaseClient.from('apexvision_film_room_status').upsert(payload,{onConflict:'game_id,activity'});
 if(error){message('Could not save review: '+error.message);return false;}
 records.set(activity,payload);display();message('');return true;
}

 async function openManualStats(){
  const game=await supabaseClient.from('games').select('id,status,team_id').eq('id',gameId).single();
  if(game.error||!['completed','pending'].includes(game.data?.status)){message('Manual entry is only available for played games.');return;}
  const [roster,saved,events]=await Promise.all([
   supabaseClient.from('players').select('id,number,first_name,last_name').eq('team_id',teamId),
   supabaseClient.from('apexvision_manual_player_stats').select('*').eq('game_id',gameId),
   supabaseClient.from('game_events').select('id').eq('game_id',gameId).limit(1)
  ]);
  if(roster.error||saved.error||events.error){message('Manual stats could not load: '+(roster.error||saved.error||events.error).message);return;}
  const existing=new Map(saved.data.map(p=>[p.player_id,p]));
  const dlg=document.createElement('dialog');dlg.style.cssText='width:min(95vw,800px);max-height:85vh;overflow:auto;padding:20px;border:1px solid #789;border-radius:12px;color:inherit;background:Canvas';
  const h=document.createElement('h2');h.textContent='Manual Stat Entry';dlg.append(h);
  const note=document.createElement('p');note.textContent='Enter made baskets and personal fouls from your score sheet. Blank fields are not recorded; do not enter guessed attempts or other stats. '+(events.data.length?'Tracked events already exist. Manual values are retained separately for comparison.':'');dlg.append(note);
  const form=document.createElement('form');const wrap=document.createElement('div');wrap.style.overflowX='auto';const table=document.createElement('table');table.style.cssText='width:100%;border-collapse:collapse';wrap.append(table);form.append(wrap);
  const header=table.insertRow();for(const v of ['Player','2PM','3PM','FTM','PTS','PF']){const th=document.createElement('th');th.textContent=v;header.append(th);}
  const inputs=[];const fields=['two_made','three_made','ft_made','personal_fouls'];
  for(const p of [...roster.data].sort((a,b)=>Number(a.number)-Number(b.number))){const tr=table.insertRow();tr.insertCell().textContent='#'+p.number+' '+p.first_name+' '+p.last_name;const vals={};let points;for(const k of fields){if(k==='personal_fouls'){points=tr.insertCell();}const cell=tr.insertCell(),input=document.createElement('input');input.type='number';input.min='0';input.step='1';input.max=k==='personal_fouls'?'99':'999';input.style.width='64px';input.setAttribute('aria-label',p.number+' '+k);input.value=existing.get(p.id)?.[k]??'';cell.append(input);vals[k]=input;}const refresh=()=>{points.textContent=fields.slice(0,3).every(k=>vals[k].value!=='')?2*Number(vals.two_made.value)+3*Number(vals.three_made.value)+Number(vals.ft_made.value):'—';};Object.values(vals).forEach(el=>el.addEventListener('input',refresh));refresh();inputs.push({p,vals});}
  const status=document.createElement('p');status.setAttribute('role','status');form.append(status);
  const save=document.createElement('button');save.type='submit';save.textContent='Save Manual Stats';const close=document.createElement('button');close.type='button';close.textContent='Close';close.onclick=()=>dlg.close();form.append(save,close);
  form.onsubmit=async ev=>{ev.preventDefault();const rows=[];for(const {p,vals} of inputs){const values=fields.map(k=>vals[k].value);if(values.every(v=>v===''))continue;if(values.some(v=>v==='')){status.textContent='Enter all four values for player #'+p.number+', or leave the row blank.';return;}rows.push({game_id:gameId,player_id:p.id,...Object.fromEntries(fields.map(k=>[k,Number(vals[k].value)])),updated_at:new Date().toISOString()});}if(!rows.length){status.textContent='No stats entered.';return;}save.disabled=true;const result=await supabaseClient.from('apexvision_manual_player_stats').upsert(rows,{onConflict:'game_id,player_id'});save.disabled=false;status.textContent=result.error?'Save failed: '+result.error.message:'Saved '+rows.length+' player rows. Tracked events were not modified.';};
  dlg.append(form);document.body.append(dlg);dlg.addEventListener('close',()=>dlg.remove(),{once:true});dlg.showModal();
 }

async function init(){
 if(!gameId||!teamId||!seasonId){message('Open Film Room from Game Hub.');return;}
 if(typeof supabaseClient==='undefined'){message('Supabase unavailable.');return;}
 const auth=await supabaseClient.auth.getUser();user=auth.data?.user;
 if(!user){message('Sign in to access Film Room.');return;}
 const game=await supabaseClient.from('games').select('id,opponent,date,status,team_score,opponent_score').eq('id',gameId).eq('team_id',teamId).eq('seasons_id',seasonId).maybeSingle();
 if(game.error||!game.data){message('Game not available for the selected team and season.');return;}
 if(game.data.status!=='completed'){message('Post-game Film Room requires a completed game.');return;}
 $('room-matchup').textContent='vs '+(game.data.opponent||'Opponent')+' · '+game.data.date+' · Final';
 const cached=sessionStorage.getItem('scoridium:team-preview:'+teamId);
 if(cached){try{const theme=JSON.parse(cached);if(/^#[a-f0-9]{6}$/i.test(theme.primary_color||''))document.documentElement.style.setProperty('--review-primary',theme.primary_color);if(/^#[a-f0-9]{6}$/i.test(theme.secondary_color||''))document.documentElement.style.setProperty('--review-secondary',theme.secondary_color);game.data.teamName=[theme.school_name||theme.club_name,theme.mascot].filter(Boolean).join(' ')||'Tracked Team';}catch{}}
 void updateMiniScore(game.data);
 // The workflows are available for any authorized completed game. Review metadata
 // is supplementary and must never be a prerequisite for displaying the cards.
 ready=true;display();$('room-cards').hidden=false;
 const manual=document.createElement('button');manual.type='button';manual.textContent='Manual Stat Entry';manual.style.cssText='display:block;margin:16px auto;padding:12px 20px';manual.addEventListener('click',openManualStats);$('room-cards').after(manual);
 const result=await supabaseClient.from('apexvision_film_room_status').select('activity,status,last_reviewed_at,last_reviewed_by,updated_at').eq('game_id',gameId);
 if(result.error){
  message('Review status could not load ('+result.error.message+'). Tracking options are shown, but saving review status may be unavailable.');
  console.error('ApexVision Film Room status load:',result.error);
 }else{
  for(const row of result.data||[])if(activities.includes(row.activity))records.set(row.activity,row);
  display();message('');
 }
 for(const activity of activities){
  const card=document.querySelector('[data-activity="'+activity+'"]');
  card.querySelector('[data-open]').addEventListener('click',async()=>{
   const previous=records.get(activity),status=previous?.status||'in_progress';
   // Failed status writes must not block a tracking workflow: its RPCs
   // independently enforce team membership and post-game permissions.
   await update(activity,status,{reviewed:false});
   const destination=destinations[activity]+'&gameId='+encodeURIComponent(gameId);
   if(window.parent!==window)window.top.location.assign(destination);
   else location.href=destination;
  });
  card.querySelector('[data-complete]').addEventListener('click',async()=>{
   const next=records.get(activity)?.status==='completed'?'in_progress':'completed';
   await update(activity,next,{reviewed:true});
  });
 }
}
void init();
})();