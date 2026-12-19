const LIMIT_MS = 60 * 60 * 1000;
const EMERGENCY_MS = 120_000;
const HINT_COST_MS = 60_000;
const $ = id => document.getElementById(id);
const panel = $('panel');

const rooms = [
  {id:'bay',name:'Shuttle Bay',deck:'DECK 03 / SHUTTLE BAY',description:'R-7 “Bucket” is in the bay outside your shuttle. The cabin doors are locked and the launch cradle is clamped shut.',art:'assets/shuttle-bay-model-locked.webp',objects:['grate','locker','engineeringReader','habLog','shuttle']},
  {id:'engineering',name:'Engineering Bay',deck:'DECK 02 / ENGINEERING',description:'Trace the wiring, reroute coolant, and restart the atmosphere plant.',art:'assets/engineering-route-sealed.webp',objects:['schematic','reactor','coolant','life','sweep','operationsHatch','bayReturn']},
  {id:'operations',name:'Operations Hub',deck:'DECK 01 / OPERATIONS',description:'Align the sensor array, tune the relay, and decode its warning.',art:'assets/operations-route-sealed.webp',objects:['chart','sensors','beacon','comms','relay','decoder','cipherWheel','defenseHatch','engineeringReturn']},
  {id:'defense',name:'Defense Gallery',deck:'DECK 01 / DEFENSE GALLERY',description:'Verify contact identities and defend the departure corridor.',art:'assets/defense-route-alert.webp',objects:['iffManual','iff','defense','launchProtocol','returnHatch']}
];
const names = {
  grate:'Floor grate',locker:'Supply locker',engineeringReader:'Engineering badge reader',habLog:'Habitation log',shuttle:'Shuttle launch controls',
  schematic:'Wiring schematic',reactor:'Power junction',coolant:'Coolant manifold',life:'Life support',
  chart:'Sector chart',sensors:'Sensor array',beacon:'Beacon plate',comms:'Communications',relay:'Packet router',decoder:'Signal decoder',cipherWheel:'Cipher wheel',
  sweep:'Sweep record',iffManual:'IFF manual',iff:'Contact verifier',defense:'Defense grid',launchProtocol:'Launch protocol',
  operationsHatch:'Operations hatch',defenseHatch:'Security bulkhead',
  bayReturn:'Return to Shuttle Bay',engineeringReturn:'Return to Engineering',returnHatch:'Return to Operations'
};
const icons = {grate:'⌕',locker:'▤',engineeringReader:'▣',habLog:'≡',shuttle:'➤',schematic:'⌁',reactor:'ϟ',coolant:'⊕',life:'◌',chart:'✧',sensors:'◎',beacon:'⌖',comms:'≋',relay:'⤨',decoder:'⌘',cipherWheel:'◉',sweep:'⌁',iffManual:'▤',iff:'⊙',defense:'✦',launchProtocol:'≡'};
const checklist = [['power','Main power'],['coolant','Coolant loop'],['life','Life support'],['sensors','Sensor array'],['comms','Communications'],['iff','Contact verification'],['defense','Defense grid']];
const pipeTypes = ['elbow','elbow','elbow','elbow','straight','elbow','elbow','elbow','elbow'];
const initialPipes = [2,1,0,0,1,3,1,2,0];
const enemyWaves = [
  [{at:0,lane:1,type:'scout'},{at:2.7,lane:3,type:'scout'},{at:5.4,lane:0,type:'scout'},{at:8.1,lane:4,type:'scout'}],
  [{at:0,lane:2,type:'raider'},{at:2.8,lane:0,type:'scout'},{at:5.6,lane:4,type:'scout'},{at:8.4,lane:1,type:'raider'},{at:11.2,lane:3,type:'scout'}],
  [{at:0,lane:4,type:'scout'},{at:2.8,lane:2,type:'raider'},{at:5.6,lane:1,type:'scout'},{at:8.4,lane:3,type:'raider'},{at:11.2,lane:0,type:'scout'},{at:14,lane:2,type:'bomber'}],
  [{at:0,lane:0,type:'decoy'},{at:1.8,lane:3,type:'scout'},{at:4,lane:1,type:'raider'},{at:6.5,lane:4,type:'scout'},{at:9,lane:2,type:'bomber'},{at:12,lane:0,type:'raider'}],
  [{at:0,lane:2,type:'raider'},{at:2,lane:4,type:'scout'},{at:4,lane:0,type:'decoy'},{at:6,lane:1,type:'bomber'},{at:8,lane:3,type:'raider'},{at:10,lane:4,type:'scout'},{at:12,lane:2,type:'bomber'}]
];
const practiceWave=[{at:0,lane:2,type:'scout'},{at:2.5,lane:1,type:'raider'},{at:4.8,lane:3,type:'scout'}];


function blankState(){return {
  started:false,ended:null,operator:'UFN-OPERATOR',deadline:0,room:'bay',startedAt:0,checkpoints:{},
  badge:false,engineeringOpen:false,operationsOpen:false,defenseOpen:false,lockerUnlocked:false,cell:false,cellInstalled:false,tag:false,strip:false,lens:false,chartRevealed:false,cartridge:false,relayKey:false,overrideKey:false,overrideApplied:false,heldItem:null,
  power:false,coolant:false,life:false,sensors:false,comms:false,relay:false,decoded:false,iff:false,armed:false,defense:false,
  pipes:[...initialPipes],sequence:[],selectedHostiles:[],shuttleCode:false,shuttleStep:0,
  sensorDial:0,sensorRoute:[],launchDials:[0,0,0,0],aimAssist:false,
  found:[],relayPatch:[],relayLead:'',wheelShift:0,
  hintsUsed:0,hintLog:{},battle:null,retries:0,message:'R-7 “Bucket” uplink established. Station systems offline.'
};}
let state=blankState();
let latestRecovery='';
const roomGates={
  engineering:{object:'engineeringReader',flag:'engineeringOpen',art:'assets/shuttle-bay-model-open.webp'},
  operations:{object:'operationsHatch',flag:'operationsOpen',requires:'power',art:'assets/engineering-route-open.webp',
    detail:'The door motor needs main power from the junction in Engineering.'},
  defense:{object:'defenseHatch',flag:'defenseOpen',requires:'decoded',art:'assets/operations-route-open.webp',
    detail:'The security panel is waiting for the emergency warning. Route and decode the intercepted packet in Operations.'}
};
const exitGates=Object.fromEntries(Object.values(roomGates).map(gate=>[gate.object,gate]));
// Offsets in the mission route, as seen from each room's fixed camera angle.
const cameraExits={
  bay:{left:1},
  engineering:{left:1,right:-1},
  operations:{left:1,right:-1},
  defense:{right:-1}
};
const returnExits=new Set(['bayReturn','engineeringReturn','returnHatch']);
const roomAvailable=room=>!roomGates[room.id]||state[roomGates[room.id].flag];
const timingStages=[['engineeringOpen','Engineering opened'],['power','Main power'],['operationsOpen','Operations opened'],['sensors','Sensors aligned'],['defenseOpen','Defense opened'],['defense','Perimeter clear']];
const recordCheckpoints = () => {
  if(state.startedAt){
    for(const [flag] of timingStages){
      if(state[flag]&&state.checkpoints[flag]===undefined)state.checkpoints[flag]=Date.now()-state.startedAt;
    }
  }
};
const restored = () => checklist.every(([key])=>state[key]);
function show(screen){
  if(screen!=='game')resetCameraTransfer();
  if(screen==='intro')displayedCamera=null;
  if(screen!=='game'&&screen!=='battle'){
    $('emergencyLights').hidden=true;
    $('panelCountdown').hidden=true;
  }
  for(const id of ['intro','preamble','briefing','game','battle','timeoutScene','ending'])$(id).classList.toggle('hidden',id!==screen);
  $('restartBtn').hidden=screen!=='game'&&screen!=='battle';
  $('topBar').inert=screen==='briefing'||screen==='timeoutScene';
  if(screen!=='briefing')DeadboltBriefing.reveal();
  DeadboltAudio.screen(screen);
}
function renderSoundButton(){
  const muted=DeadboltAudio.isMuted();
  const label=muted?'Unmute sound':'Mute sound';
  for(const button of [$('soundToggle'),$('panelSoundToggle'),$('briefingSoundToggle')]){
    button.setAttribute('aria-pressed',String(muted));
    button.setAttribute('aria-label',label);
    button.title=label;
  }
  $('soundLabel').textContent=muted?'Muted':'Sound on';
  $('soundIcon').textContent=muted?'◖×':'◖))';
  $('panelSoundToggle').textContent=muted?'◖×':'◖))';
  $('briefingSoundToggle').textContent=muted?'◖×':'◖))';
  $('replayBriefing').disabled=muted;
  $('replayBriefing').textContent=muted?'Unmute to replay':'Replay transmission';
}
function status(message){state.message=message;$('eventLine').textContent=message;recordCheckpoints();}
function feedback(message,type=''){
  const line=$('panelFeedback');
  if(type==='error'||type==='success')DeadboltAudio.cue(type);
  line.textContent=message;
  line.className=`feedback ${type}`;
  if(type==='error'&&panel.open)line.scrollIntoView?.({block:'nearest'});
}
let inventoryKind='cargo';
const librarySelection={clue:null,cargo:null};
function updateItemScrollCue(){
  const body=$('panelBody');
  const cue=$('itemScrollCue');
  const overflow=body.scrollHeight-body.clientHeight;
  const show=panel.open&&panel.dataset.view==='item'&&body.clientHeight>0&&overflow>2;
  cue.hidden=!show;
  if(show)cue.textContent=overflow-body.scrollTop>2?'↓ More details below':'↑ Back to top';
}
function setPanel(kicker,title,body,view='object'){
  if(!panel.open||panel.dataset.view!==view||$('panelTitle').textContent!==title){$('evidenceDrawer').open=false;$('evidencePicker').value='';}
  panel.dataset.view=view;
  const library=view==='inventory'||view==='item';
  $('inventoryPane').hidden=!library;
  $('hintPane').hidden=view!=='hint';
  const tab=inventoryKind==='clue'?'clueTab':'cargoTab';
  $('libraryTabs').hidden=!library;
  if(library){
    $('panelWorkspace').setAttribute('role','tabpanel');
    $('panelWorkspace').setAttribute('aria-labelledby',tab);
  }else{
    $('panelWorkspace').removeAttribute?.('role');
    $('panelWorkspace').removeAttribute?.('aria-labelledby');
  }
  for(const id of ['clueTab','cargoTab']){
    $(id).setAttribute('aria-selected',String(id===tab));
    $(id).tabIndex=id===tab?0:-1;
  }
  $('panelKicker').textContent=kicker;
  $('panelTitle').textContent=title;
  $('panelBody').innerHTML=body;
  if(library||view==='hint')$('panelBody').scrollTop=0;
  feedback('');
  renderEvidence();
  if(!panel.open)panel.showModal();
  $('panelSaved').textContent=view==='hint'||view==='debrief'?'':latestRecovery;
  updateItemScrollCue();
}
function openInventory(kind='cargo',focusTab=false){
  if(!state.started||state.ended||state.battle?.status==='active')return;
  inventoryKind=kind;
  $('inventoryPane').scrollTop=0;
  const available=state.found.filter(key=>itemInfo[key]?.kind===kind&&!itemUsed(key));
  const selected=available.includes(librarySelection[kind])?librarySelection[kind]:available[0];
  if(selected)examineItem(selected);
  else{
    renderInventory();
    setPanel('R-7 “BUCKET” / FIELD LOG',kind==='clue'?'Clues':'Inventory',
      kind==='clue'?'<p>No active clues recorded yet.</p>':'<p>Bucket is carrying no active items.</p>','inventory');
  }
  $(focusTab?(kind==='clue'?'clueTab':'cargoTab'):'panelTitle').focus?.();
}
function start(){const name=$('callsign').value.trim().slice(0,18)||'UFN-OPERATOR';state=blankState();latestRecovery='';clearPickup();state.operator=name;state.started=true;state.startedAt=Date.now();state.deadline=state.startedAt+LIMIT_MS;recordCheckpoints();show('game');DeadboltAudio.cue('connect');render();}
const restartDialog = document.createElement('dialog');
restartDialog.id = 'restartConfirm';
restartDialog.setAttribute('aria-labelledby','restartConfirmTitle');
restartDialog.setAttribute('aria-describedby','restartConfirmCopy');
restartDialog.innerHTML = '<div class="panel-head"><div><span class="eyebrow gold">MISSION CONTROL</span><h2 id="restartConfirmTitle">Restart mission?</h2></div></div><div class="panel-body"><p id="restartConfirmCopy">Your current mission progress will be cleared.</p><button type="button" id="keepMission" class="small-action" autofocus>Keep playing</button><button type="button" id="confirmRestart">Restart mission</button></div>';
document.body.append(restartDialog);
$('restartBtn').setAttribute('aria-haspopup','dialog');
$('restartBtn').setAttribute('aria-controls','restartConfirm');
$('keepMission').addEventListener('click',()=>restartDialog.close());
$('confirmRestart').addEventListener('click',resetMission);
function restart(){
  if(state.started&&!state.ended){
    if(!restartDialog.open)restartDialog.showModal();
    return;
  }
  resetMission();
}
function resetMission(){
  if(restartDialog.open)restartDialog.close();
  state=blankState();latestRecovery='';clearPickup();recordCheckpoints();
  if(panel.open)panel.close();
  show('intro');
  $('openBriefing').focus();
}
function elapsedLabel(ms){
  const seconds=Math.max(0,Math.floor(ms/1000));
  return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
}
function missionTimeLabels(mission){
  const elapsed=mission.finishedAt-mission.startedAt;
  return {actualTime:elapsedLabel(elapsed),adjustedTime:elapsedLabel(elapsed+mission.hintsUsed*HINT_COST_MS)};
}
const missionEndings={
  won:{
    status:'SHUTTLE CLEAR',title:'YOU ESCAPED UFN DEADBOLT.',body:'Bucket fired the manual launch relay and your shuttle cleared the station.',
    image:'assets/ufn-shuttle-escape.webp',alt:'The navy and gold UFN shuttle burns away from UFN Deadbolt over the planet’s blue horizon.',
    frame:'DEPARTURE CONFIRMED',sender:'CENTRAL COMMAND',message:'UFN Deadbolt shuttle, we have your beacon. You’re clear of the station.',retry:'Play again'
  },
  lost:{
    status:'SIGNAL LOST',title:'UFN DEADBOLT SELF-DESTRUCTED.',body:'The countdown reached zero before your shuttle could launch.',
    image:'assets/ending-signal-lost.webp',alt:'The derelict UFN Deadbolt station breaks apart in orbit.',
    frame:'FINAL EXTERIOR FRAME',sender:'EMERGENCY RECORD',message:'Scuttle triggered. Shuttle departure unconfirmed. R-7 “Bucket” uplink lost.',retry:'Retry mission'
  }
};
function shareNotice(text=''){
  $('shareCardFeedback').textContent=text;
}
let preparedShareCard;
function prepareShareCard(){
  const mission=state;
  const card={mission,file:null};
  preparedShareCard=card;
  const button=$('shareMyResult');
  const save=$('saveShareCard');
  button.disabled=true;
  save.disabled=true;
  shareNotice();
  // Have the PNG ready before a click so the native share call keeps user activation.
  DeadboltShare.createCard({
    won:mission.ended==='won',callsign:mission.operator,
    ...missionTimeLabels(mission),hintsUsed:mission.hintsUsed,
    artwork:missionEndings[mission.ended].image
  }).then(file=>{card.file=file;}).catch(()=>{
    if(state===mission)shareNotice('Couldn’t prepare the share card. Try again.');
  }).finally(()=>{
    if(state===mission){
      button.disabled=false;
      save.disabled=!card.file;
    }
  });
}
function finish(win,afterTimeout=false){
  if(win&&state.started&&!state.ended&&Date.now()>=state.deadline){tick();return;}
  const freshDeparture=win&&!state.ended;
  if(!state.ended){
    state.ended=win?'won':'lost';
    state.finishedAt=Date.now();
    recordCheckpoints();
    if(win)DeadboltAudio.cue('connect');
  }
  if(panel.open)panel.close();
  const report=state.ended==='won'?missionEndings.won:missionEndings.lost;
  $('ending').classList.toggle('ending--timeout',afterTimeout);
  $('ending').dataset.outcome=state.ended;
  const art=$('endingArtwork');
  art.alt=report.alt;
  art.src=report.image;
  const departure=$('departureArtwork');
  if(departure){
    departure.hidden=!freshDeparture;
    if(freshDeparture)departure.src='assets/ufn-shuttle-departure.webp';
  }
  $('endingKicker').textContent=report.status;
  $('endingTitle').textContent=report.title;
  $('endingBody').textContent=report.body;
  $('endingFrame').textContent=report.frame;
  $('endingSender').textContent=report.sender;
  $('commandReceipt').textContent=report.message;
  $('endingRestart').textContent=report.retry;
  const {actualTime,adjustedTime}=missionTimeLabels(state);
  $('endingTimeLabel').textContent=state.ended==='won'?'ESCAPE TIME':'TIME PLAYED';
  $('endingTime').textContent=actualTime;
  $('endingAdjustedTime').textContent=adjustedTime;
  $('endingSystems').textContent=`${checklist.filter(([flag])=>state[flag]).length} / ${checklist.length}`;
  $('endingHints').textContent=String(state.hintsUsed);
  $('missionTiming').open=false;
  $('missionTiming').hidden=!state.startedAt;
  $('missionSplits').innerHTML=timingStages
    .filter(([flag])=>state.checkpoints[flag]!==undefined)
    .map(([flag,label])=>`<dt>${label}</dt><dd>${elapsedLabel(state.checkpoints[flag])}</dd>`).join('');
  show('ending');
  $('endingTitle').focus?.({preventScroll:true});
  if(typeof DeadboltShare!=='undefined'&&preparedShareCard?.mission!==state)prepareShareCard();
}
function tick(){
  if(!state.started||state.ended||orientationBlocked())return;
  const now=Date.now();
  const left=Math.max(0,state.deadline-now);
  const seconds=Math.ceil(left/1000);
  const time=`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
  $('timer').textContent=time;
  $('battleTimer').textContent=time;
  $('compactTimer').textContent=time;
  $('panelTimer').textContent=time;
  if(left===0){expireMission();return;}
  $('emergencyLights').hidden=left>EMERGENCY_MS;
  $('panelCountdown').hidden=left>EMERGENCY_MS;
  DeadboltAudio.emergency(left<=EMERGENCY_MS?left:0);
}

function expireMission(){
  const mission=state;
  mission.ended='lost';
  mission.finishedAt=Date.now();
  recordCheckpoints();
  if(panel.open)panel.close();
  const scene=$('timeoutScene');
  scene.dataset.phase='blast';
  $('timeoutReadout').textContent='00:00 · SELF-DESTRUCT';
  show('timeoutScene');
  scene.focus({preventScroll:true});
  DeadboltAudio.cue('selfDestructBlast');
  window.setTimeout(()=>{
    if(state!==mission)return;
    scene.dataset.phase='static';
    $('timeoutReadout').textContent='SIGNAL LOST';
    startCameraSnow(window.matchMedia('(prefers-reduced-motion: reduce)').matches,'timeoutSnow');
    window.setTimeout(()=>{
      if(state===mission)finish(false,true);
    },4_000);
  },950);
}

const itemInfo = {
  badge:{label:'UFN access badge',kind:'cargo',body:'The badge belonged to a station technician. Its portrait is abraded beyond recognition, but the magnetic strip survived the fire. The locker and the engineering hatch carry the same old UFN crest.',usable:true},
  cell:{label:'Spare power cell',kind:'cargo',body:'Heavy for its size, warm at the contacts, and still charged. The empty socket in the engineering power junction appears to have been built for this exact casing.',usable:true},
  lens:{label:'Polarising lens',kind:'cargo',body:'A smoky optical filter stored in a protective sleeve. Through it, the drone camera loses the glare that has washed out several scorched instrument faces.',usable:true},
  overrideKey:{label:'Shuttle override key',kind:'cargo',body:'The defense grid ejected this brass mechanical key when the Ghost attack ended. A matching keyway is visible on the sealed shuttle cradle.',usable:true},
  tag:{label:'Service tag',kind:'cargo',body:'Rotate the tag to inspect both faces.'},
  strip:{label:'Service-tag note',kind:'clue',body:'Cold-start instructions engraved by station maintenance.'},
  habLog:{label:'Habitation log',kind:'clue',body:'The last safe atmosphere entry survived beside the boarding tunnel.'},
  schematic:{label:'Wiring schematic',kind:'clue',body:'A revised engineering drawing records where the coloured leads end.'},
  chart:{label:'Revealed sector chart',kind:'clue',body:'The filtered drone image recovered four sector markings.'},
  beacon:{label:'Beacon plate',kind:'clue',body:'The brass transmitter plate remembers the previous watch.'},
  sweep:{label:'Sweep record',kind:'clue',body:'The duty officer recorded one clear sweep before the static.'},
  cipherWheel:{label:'Cipher wheel',kind:'clue',body:'The physical wheel still shows its signal-team setting.'},
  cartridge:{label:'Signal cartridge',kind:'cargo',body:'A cracked cartridge recovered from the communications array. The casing hides a second layer of data contacts.',action:'open-cartridge',actionLabel:'Pry open casing'},
  relayKey:{label:'Relay key',kind:'clue',body:'A paper routing slip records the coloured router leads.'},
  packet:{label:'Intercepted packet',kind:'clue',body:'A damaged data strip repeats six encoded letters.'},
  decodedPacket:{label:'Decoded Ghost warning',kind:'clue',body:'A late warning survived the signal fire.'},
  iffManual:{label:'IFF manual',kind:'clue',body:'A training addendum explains copied headers and emergency authorization.'},
  hostileProfiles:{label:'Verified hostile contacts',kind:'clue',body:'Drone R-7 separated genuine craft from copied UFN headers.'},
  cradlePlate:{label:'Cradle plate',kind:'clue'},
  launchProtocol:{label:'Launch protocol',kind:'clue',body:'A defense-gallery copy records the emergency shuttle release order.'},
  powerSeal:{label:'Grid acceptance receipt',kind:'clue',body:'The main bus printed a narrow validation slip.'},
  lifeSeal:{label:'Air acceptance receipt',kind:'clue',body:'The atmosphere plant printed a validation strip.'},
  sensorSeal:{label:'Scan acceptance receipt',kind:'clue',body:'The restored dish pressed a fresh scan receipt into the drone log.'},
  commsSeal:{label:'Signal acceptance receipt',kind:'clue',body:'The tuned array printed a signal validation receipt.'}
};
const artifacts={
  strip:{type:'sticky',file:'MNT / 03-41',title:'Cold start / shift note',body:'<p>AMBER → BLUE → WHITE → RED</p><p>COLD RELAY READS 5 LOW</p>',footer:'Reverse of the Engineering service tag · R. Kell, 03:17'},
  habLog:{type:'paper',file:'HAB / NIGHT WATCH',title:'The last safe atmosphere entry',body:'<p>The crew kept this log beside the locked shuttle doors. The last certified gauges showed oxygen at 20, cabin temperature at 22, and pressure at 98. Someone had pencilled corrections around the worn dials: the oxygen display reads one below the true set point, the thermal dial reads four above it, and the pressure gauge reads three below it.</p><p>“If engineering loses the air plant again, restore the corrected values. The old numbers nearly put us to sleep.”</p>',footer:'Signed by Dr Sorrell · Habitation watch'},
  schematic:{type:'blueprint',file:'ENG / BUS 4',title:'Cable chase repair drawing',body:'<p>The draughtsman drew four breaker boxes, A through D, but a later repair crew replaced the numbered cable sleeves with colours. A blue lead terminates at A; a white lead at B; the amber lead loops behind the panel to C; and the red emergency lead ends at D. Grease marks cover the original start order, which must have been written elsewhere.</p>',footer:'Revision 6 · Engineering bay wall copy'},
  chart:{type:'scan',file:'OPS / SECTOR OVERLAY',title:'Recovered marks beneath the burn',body:'<p>The polarising filter cuts the surface glare. Four small plates now show their old sector values: north carries 2, east 7, south 4, and west 9. The chart records positions, not the order in which the dish should sweep them.</p>',footer:'Drone R-7 filtered camera capture'},
  beacon:{type:'plate',file:'OPS / BEACON 1',title:'A channel from the previous watch',body:'<p>A brass plate remains bolted to the transmitter housing. Its service engraving says that the clear relay watch ended on channel 279. Beneath the plate, fresh scratches around the tuning wheel suggest someone had to reset it after the station went dark.</p>',footer:'Transmitter faceplate · Last clear watch'},
  sweep:{type:'paper',file:'DEF / 02-16',title:'Three bearings before the static',body:'<p>The duty officer caught one clean pass before the tracking glass filled with noise. The pen line begins at the western arc, climbs to north, then crosses to the eastern sector. No figures were written here; the sector chart in operations was meant to supply them.</p>',footer:'Defense duty copy · Pinned beside the engineering junction'},
  cipherWheel:{type:'maintenance',file:'OPS / CIPHER WHEEL',title:'Wheel setting left by the signal team',body:'<p>The outer ring was loosened during the evacuation, but the first three alignment marks survived: A faces D, B faces E, and C faces F. The signal team always advanced ordinary letters into the transmitted message. A reader on this side of the station would have to turn the relationship backwards.</p>',footer:'Etched on the decoder console'},
  relayKey:{type:'blueprint',file:'SIG / ROUTE KEY',title:'Four coloured leads, five possible nodes',body:'<p>A folded routing slip fell out of the cartridge. It carries the router technician’s shorthand: the amber lead was pinned to E, the blue to C, the white to A, and the red to D. The key says nothing about which colour to send first; that order belonged to the cold-start crew.</p>',footer:'Recovered from the open signal cartridge'},
  packet:{type:'transmission',file:'INBOUND / PARTIAL',title:'The message trapped inside the cartridge',body:'<p>Most of the packet was burned away as the array failed. Between broken sync marks, six letters repeat without variation: <span class="artifact-code">JKRVWV</span>. The envelope is marked “local wheel encoding”; the physical wheel still hangs beside the decoder.</p>',footer:'Recovered data strip · Source transponder unreliable'},
  decodedPacket:{type:'transmission',file:'INBOUND / DECODED',title:'A warning sent too late',body:'<p>The six letters resolve to GHOSTS. The rest of the strip is badly damaged, but one full sentence survives: “They are wearing our transponder headers. Do not clear a craft by its callsign. The handshake will betray the copy.”</p><p>A final burst of static swallowed the sender’s name.</p>',footer:'Decoder output · Identity unverified'},
  iffManual:{type:'manual',file:'DEF / IFF 8',title:'Copied headers and genuine handshakes',body:'<p>Training example: when a handshake begins 4 and 3, its final check digit should be 7. Add the first two digits and keep only the ones place; the third must match. A mismatch means the header has been copied, however familiar the callsign looks.</p><p>For emergency battery release, write the two hostile contact suffixes in order of increasing bearing. The grid reads that four-digit line as one authorization.</p>',footer:'UFN recognition manual · Emergency addendum'},
  hostileProfiles:{type:'scan',file:'DEF / VERIFIED TRACKS',title:'Two headers that failed the test',body:'<p>UFN-34 at bearing 120° presented 6-2-1; its last digit should have been 8. UFN-31 at bearing 300° presented 3-4-0; its last digit should have been 7. Both were copied UFN headers on Ghost craft. The other contacts passed their handshakes and remain protected.</p>',footer:'Drone R-7 contact analysis'},
  cradlePlate:{type:'plate',file:'SHUTTLE / CRADLE PLATE',title:'Local release port order',body:'<p>Four stamped pictograms run left to right along the edge of the cradle: <strong>horn · lungs · eye · shield</strong>. The paint is worn away where the port numbers used to be.</p>',footer:'Cradle manufacturer plate · Deck 03'},
  launchProtocol:{type:'manual',file:'SHUTTLE / RED ROUTE',title:'Emergency release order',body:'<p>The shuttle cradle will accept a release only after every station service reports green and the perimeter is secure. Four acceptance receipts are produced during restoration. Each port takes one receipt digit. The horn denotes Signal, the lungs denote Air, the eye denotes Scan, and the shield denotes Grid. The order varies by cradle. Use the marks on your local cradle plate.</p>',footer:'Emergency launch protocol · Copy held in defense gallery'},
  powerSeal:{type:'receipt',file:'GRID / ACCEPTED',title:'Main bus restored',body:'<p>The junction printer coughed out a narrow acceptance slip when the breakers held. Beside the word GRID, its punch wheel left a single clear stamp: 7. The rest of the paper is blackened by the start surge.</p>',footer:'Engineering power junction · Auto-logged'},
  lifeSeal:{type:'receipt',file:'AIR / ACCEPTED',title:'Breathing loop stable',body:'<p>The atmosphere plant’s old receipt printer still works. The narrow strip records a stable AIR loop and bears the digit 2 in its validation box. Someone had written “keep this for the shuttle” across the margin.</p>',footer:'Life-support plant · Auto-logged'},
  sensorSeal:{type:'receipt',file:'SCAN / ACCEPTED',title:'Dish tracking restored',body:'<p>The sensor array registered a clear sweep and pressed a fresh SCAN receipt into the drone’s log. Its validation stamp is 9; the contact list attached below includes two UFN callsigns, one civilian call, and one more UFN header.</p>',footer:'Long-range sensor array · Auto-logged'},
  commsSeal:{type:'receipt',file:'SIGNAL / ACCEPTED',title:'Relay channel locked',body:'<p>A short printout confirms that the communications array can speak beyond the station again. The SIGNAL validation box contains 4. The cartridge ejected at the same instant, its cracked shell still warm from the transmitter.</p>',footer:'Communications array · Auto-logged'}
};
function artifact(key){
  const entry=artifacts[key];
  if(!entry)return '';
  const official=entry.type==='manual';
  const mark=official?'<img class="document-emblem" src="ufn-logo.webp" alt="">':'';
  return `<article class="artifact-card document-original ${entry.type}"><header>${mark}<span>${official?'UNITED FEDERATED NAVY':entry.file}</span>${official?`<strong>${entry.file}</strong>`:''}</header><h3>${entry.title}</h3><div class="artifact-copy">${entry.body}</div><footer>${entry.footer}</footer></article>`;
}
function transcript(key){
  const entry=artifacts[key];
  if(!entry)return '';
  return `<article class="evidence-transcript"><p class="transcript-source">${entry.file}</p><h3>${entry.title}</h3>${entry.body}<p class="transcript-source">${entry.footer}</p></article>`;
}
function renderEvidence(){
  const evidence=state.found.filter(key=>artifacts[key]&&!itemUsed(key));
  const picker=$('evidencePicker');
  const selected=evidence.includes(picker.value)?picker.value:'';
  $('evidenceDrawer').hidden=panel.dataset.view!=='object'||!evidence.length;
  picker.innerHTML='<option value="">Choose a clue</option>'+evidence.map(key=>`<option value="${key}">${itemLabel(key)}</option>`).join('');
  picker.value=selected;
  $('evidenceText').innerHTML=selected?transcript(selected):'';
}
function record(...keys){
  const added=[...new Set(keys)].filter(key=>itemInfo[key]&&!state.found.includes(key));
  if(!added.length)return;
  state.found.push(...added);
  DeadboltAudio.cue('save');
  recordCheckpoints();
  latestRecovery='Collected: '+added.map(key=>itemLabel(key)+' → '+(itemInfo[key].kind==='cargo'?'Inventory':'Clues')).join(' · ');
  renderInventory();
  pulseRecovery(added);
  showPickup(added.filter(key=>itemInfo[key].kind==='cargo'));
}
const recoveryPulses=new Map();
let pickupTimer=0;
function pulseRecovery(added){
  if(typeof window==='undefined')return;
  const targets=new Set(['panelPickupHeader']);
  for(const key of added){
    const clue=itemInfo[key].kind==='clue';
    targets.add(clue?'openEvidence':'openInventory');
    targets.add(clue?'clueTab':'cargoTab');
  }
  for(const id of targets){
    const element=$(id);
    window.clearTimeout(recoveryPulses.get(id));
    element.classList.remove('recovery-pulse');
    void element.offsetWidth;
    element.classList.add('recovery-pulse');
    recoveryPulses.set(id,window.setTimeout(()=>{
      element.classList.remove('recovery-pulse');
      recoveryPulses.delete(id);
    },1900));
  }
}
function clearPickup(){
  if(typeof window!=='undefined')window.clearTimeout(pickupTimer);
  for(const id of ['cameraPickup','panelPickup']){
    $(id).hidden=true;
    $(id).innerHTML='';
  }
}
function showPickup(keys){
  if(!keys.length||typeof window==='undefined')return;
  clearPickup();
  const items=keys.map(key=>`<div class="pickup-item">${itemThumb(key)}<span>${itemLabel(key)}</span></div>`).join('');
  for(const id of ['cameraPickup','panelPickup']){
    $(id).innerHTML=`<span class="pickup-heading">Added to inventory</span><div class="pickup-items">${items}</div>`;
    $(id).hidden=false;
  }
  pickupTimer=window.setTimeout(clearPickup,4200);
}
function itemLabel(key){
  if(key==='tag')return 'Service tag';
  if(key==='cartridge')return state.relayKey?'Opened signal cartridge':'Damaged signal cartridge';
  if(key==='cell'&&state.cellInstalled)return 'Power cell · installed';
  if(key==='lens'&&state.chartRevealed)return 'Polarising lens · fitted';
  if(key==='overrideKey'&&state.overrideApplied)return 'Shuttle key · inserted';
  return itemInfo[key]?.label||key;
}
function itemImage(key){
  if(key!=='chart')return '';
  return `<figure class="inspection-art"><img src="assets/items/chart-revealed.webp" alt="${itemLabel(key)} close-up"><span class="sector-mark north">N 2</span><span class="sector-mark east">E 7</span><span class="sector-mark south">S 4</span><span class="sector-mark west">W 9</span><figcaption>DRONE R-7 / MAGNIFIED OBJECT FEED</figcaption></figure>`;
}
let tagViewerModule;
function tagPreview(){
  const reverse=state.strip;
  return `<div class="tag-inspection" data-reverse="${reverse}">
    <div class="tag-fallback" aria-hidden="true">${reverse?'<b>COLD START / SHIFT NOTE</b><span>AMBER → BLUE → WHITE → RED</span><span>COLD RELAY READS 5 LOW</span>':'<b>UFN DEADBOLT</b><strong>SERVICE TAG</strong><span>ENGINEERING / DB-E-03</span>'}</div>
    <model-viewer id="serviceTagModel" src="assets/items/service-tag.glb" alt="UFN Deadbolt Engineering service tag"
      camera-controls disable-pan disable-zoom touch-action="pan-y" interaction-prompt="none"
      camera-orbit="${reverse?'180':'18'}deg 88deg 6.7m" min-camera-orbit="auto 58deg 6.7m" max-camera-orbit="auto 122deg 6.7m"
      field-of-view="28deg" environment-image="neutral"></model-viewer>
    </div>${reverse?'<button type="button" data-act="read-service-tag">Read saved clue</button>':'<p>Drag to rotate, or use the button to turn it over.</p><button type="button" data-act="turn-service-tag">Turn tag over</button>'}`;
}
function bindInventoryViewer(key){
  const viewer=document.querySelector?.('#panelBody model-viewer');
  if(!viewer)return;
  viewer.addEventListener('load',()=>{
    viewer.parentElement.classList.add('loaded');
    updateItemScrollCue();
  },{once:true});
  if(key==='tag')viewer.addEventListener('camera-change',()=>{
    if(!viewer.loaded||!panel.open||!viewer.isConnected||state.strip)return;
    const {theta,phi}=viewer.getCameraOrbit();
    const angle=Math.abs(Math.atan2(Math.sin(theta),Math.cos(theta)));
    if(angle>2.6&&Math.abs(phi-Math.PI/2)<.49)act('turn-service-tag');
  });
  tagViewerModule??=import(new URL('vendor/model-viewer.min.js',document.baseURI)).catch(()=>{tagViewerModule=null;});
}
function inventoryModel(key){
  if(key==='cartridge')return state.relayKey?'cartridge-open-model':'cartridge-closed-model';
  return {badge:'badge',cell:'power-cell',lens:'polarising-lens',overrideKey:'override-key'}[key];
}
function inventoryPreview(key){
  const model=inventoryModel(key);
  return `<figure class="tag-inspection inventory-model" aria-label="Inspect ${itemLabel(key)}">
    <img class="inventory-model-still" src="assets/items/${model}.webp" alt="${itemLabel(key)}">
    <model-viewer src="assets/items/${model}.glb" alt="${itemLabel(key)}" camera-controls disable-pan
      touch-action="pan-y" interaction-prompt="none" camera-orbit="22deg 67deg auto" environment-image="neutral"></model-viewer>
    </figure><p class="inventory-model-help">Drag to rotate the item.</p>`;
}
const finalUse={
  badge:()=>state.lockerUnlocked&&state.engineeringOpen,
  cell:()=>state.cellInstalled, tag:()=>state.strip, lens:()=>state.chartRevealed,
  cartridge:()=>state.relayKey, overrideKey:()=>state.overrideApplied,
  habLog:()=>state.life, schematic:()=>state.power,
  strip:()=>state.power&&state.comms&&state.relay,
  sweep:()=>state.sensors, chart:()=>state.sensors, beacon:()=>state.comms,
  relayKey:()=>state.relay, packet:()=>state.decoded, cipherWheel:()=>state.decoded,
  decodedPacket:()=>state.iff, iffManual:()=>state.armed, hostileProfiles:()=>state.armed,
  cradlePlate:()=>state.shuttleCode, launchProtocol:()=>state.shuttleCode,
  powerSeal:()=>state.shuttleCode, lifeSeal:()=>state.shuttleCode,
  sensorSeal:()=>state.shuttleCode, commsSeal:()=>state.shuttleCode
};
function itemUsed(key){return Boolean(finalUse[key]?.());}
function itemThumb(key){
  const file=key==='tag'?'service-tag-sealed':key==='chart'?'chart-revealed':inventoryModel(key);
  return file?`<img class="item-thumb" src="assets/items/${file}.webp" alt="">`:'';
}
function renderInventory(){
  const visible=state.found.filter(key=>!itemUsed(key));
  const clues=visible.filter(key=>itemInfo[key]?.kind==='clue');
  const cargo=visible.filter(key=>itemInfo[key]?.kind==='cargo');
  $('clueCount').textContent=String(clues.length);
  $('inventoryCount').textContent=String(cargo.length);
  $('gripperStatus').textContent=state.heldItem?'Gripper loaded: '+itemLabel(state.heldItem)+'. Select a room object.':'Gripper empty';
  const cursor=state.heldItem||'inspect';
  $('room').dataset.cursor=cursor;
  if($('savedNotice').textContent!==latestRecovery)$('savedNotice').textContent=latestRecovery;
  const showingClues=inventoryKind==='clue';
  const shown=showingClues?clues:cargo;
  $('inventory').innerHTML=shown.length?shown.map(key=>`<button class="${state.heldItem===key?'held':''}" type="button" data-item="${key}" aria-pressed="${key===librarySelection[inventoryKind]}">${itemThumb(key)}<span>${itemLabel(key)}${state.heldItem===key?' · IN GRIPPER':''}</span></button>`).join(''):'';
}
function examineItem(key,recovered=[],focusSelection=false){
  const item=itemInfo[key];if(!item||!state.found.includes(key)||(itemUsed(key)&&!recovered.length))return;
  const opened=key==='tag'&&state.strip||key==='cartridge'&&state.relayKey;
  const action=item.action&&!opened?`<button data-act="${item.action}">${item.actionLabel}</button>`:'';
  const used=itemUsed(key);
  const use=item.usable&&!used?`<button type="button" class="item-use-action" data-act="equip-item" data-value="${key}">${state.heldItem===key?'Remove from gripper':'Use item with drone gripper'}</button>`:'';
  const body=key==='cartridge'&&state.relayKey?'The casing is open. Two paper slips were recovered and saved to Clues.':key==='lens'&&state.chartRevealed?'The polarising lens is fitted to the drone camera. It exposed the sector chart markings.':key==='cell'&&state.cellInstalled?'The cell is installed at the engineering power junction.':key==='overrideKey'&&state.overrideApplied?'The key is inserted in the shuttle cradle.':item.body;
  const evidence=item.kind==='clue';
  inventoryKind=item.kind;
  librarySelection[inventoryKind]=key;
  renderInventory();
  const slips=key==='cartridge'&&recovered.length?
    '<div class="cartridge-recovery"><strong>Two paper slips recovered · Saved to Clues</strong><div><button type="button" class="small-action" data-item="relayKey">Read Relay key</button><button type="button" class="small-action" data-item="packet">Read Intercepted packet</button></div></div>':'';
  const contents=key==='tag'?tagPreview():evidence?transcript(key)||`<p>${body}</p>`:`${slips}${inventoryPreview(key)}<p>${body}</p>`;
  setPanel('R-7 “BUCKET” / FIELD LOG',evidence?'Clues':'Inventory',
    `<div class="library-item-heading"><h3 class="library-item-title" id="libraryItemTitle" tabindex="-1">${itemLabel(key)}</h3>${use}</div>${contents}${recovered.filter(clue=>key!=='tag'||clue!=='strip').map(artifact).join('')}${action}${use?'<p class="gripper-help">Load the item, then select an object in the room to try it there.</p>':''}`,'item');
  if(!evidence)bindInventoryViewer(key);
  if(focusSelection)document.querySelector?.('#inventory [data-item="'+key+'"]')?.focus();
  if(recovered.length)$('libraryItemTitle').focus?.();
}

const sceneProps=['habLog','shuttle','schematic','sweep','chart','beacon','relay','cipherWheel','iffManual','launchProtocol','sensors','decoder'];
function renderHotspot(key){
  const gate=exitGates[key];
  const open=gate&&state[gate.flag];
  const ready=gate?.requires&&state[gate.requires]&&!open;
  const label=open?'Enter '+rooms[rooms.findIndex(room=>room.id===state.room)+1].name:names[key];
  const doorStatus=ready?' · READY':'';
  const classNames=['hotspot',key];
  const prop=sceneProps.indexOf(key);
  if(prop>=0)classNames.push('has-prop');
  if(gate||returnExits.has(key))classNames.push('exit-marker');
  if(open||state[key])classNames.push('complete');
  if(ready)classNames.push('hatch-ready');
  if(key==='defense'&&state.armed&&!state.defense)classNames.push('alert');
  const acceptsBadge=state.heldItem==='badge'&&(
    key==='engineeringReader'&&!state.engineeringOpen||key==='locker'&&!state.lockerUnlocked
  );
  if(acceptsBadge)classNames.push('gripper-match');
  const stateLabel=acceptsBadge?'Badge reader ready':doorStatus.replace(' · ','');
  return `<button class="${classNames.join(' ')}" data-object="${key}" type="button" aria-label="${label}"${stateLabel?` aria-description="${stateLabel}"`:''}>
    ${prop>=0?`<span class="scene-prop" style="--prop-x:${prop%4*100/3}%;--prop-y:${Math.floor(prop/4)*50}%" aria-hidden="true"></span>`:
    `<span class="hotspot-icon" aria-hidden="true">${gate?'←':returnExits.has(key)?'→':icons[key]}</span>`}
    <span class="hotspot-label" aria-hidden="true"><span class="hotspot-label-text">${label}${stateLabel?`<small>${stateLabel}</small>`:''}</span></span>
  </button>`;
}

function renderThreat(){
  const threat=$('threatStatus');
  const active=state.armed&&!state.defense;
  threat.dataset.active=String(active);
  const engaged=state.battle?.status==='active'&&!state.battle.practice;
  threat.textContent=active?(engaged?'ENGAGED':'GHOST CONTACTS'):'NONE';
}
function renderChecklist(){
  const entries=checklist.map(([key,label])=>`<li class="${state[key]?'done':''}" aria-label="${label}: ${state[key]?'Complete':'Pending'}">${label}</li>`).join('');
  $('checklist').innerHTML=entries;
  if(panel.open&&panel.dataset.view==='status'){
    $('statusChecklist').innerHTML=entries;
    $('statusPower').textContent=$('stationStatus').textContent;
    $('statusThreat').textContent=$('threatStatus').textContent;
    $('statusOperator').textContent=state.operator;
  }
}
function render(){tick();if(!state.started||state.ended)return;const index=Math.max(0,rooms.findIndex(room=>room.id===state.room&&roomAvailable(room)));const current=rooms[index];state.room=current.id;$('defenseQuickAccess').hidden=current.id!=='defense';$('roomDeck').textContent=current.deck.split(' / ')[0];$('roomName').textContent=current.name;$('roomDescription').textContent=current.description;$('roomIndex').textContent=`${String(index+1).padStart(2,'0')} / ${String(rooms.length).padStart(2,'0')}`;$('room').className=`room room-${current.id}`;$('room').setAttribute('aria-label',current.name);renderCamera(current);renderRoute(index);$('hotspots').innerHTML=current.objects.map(renderHotspot).join('');$('stationStatus').textContent=restored()?'RESTORED':state.power?'PARTIAL POWER':'OFFLINE';renderThreat();$('operatorName').textContent=state.operator;$('eventLine').textContent=state.message;$('objectiveText').textContent=restored()?state.overrideApplied?'Set the four launch ports and use the manual launch relay.':'Return to the shuttle bay and fit the mechanical override key to the shuttle cradle.':state.armed?'Run the defense encounter to protect the shuttle corridor.':state.iff?'Arm the defense grid.':state.sensors?'Verify the sensor contacts and prepare the defense grid.':!state.badge?'Select a marker in the camera feed to inspect it with Bucket.':'Search station records and restore the drone-accessible systems.';renderChecklist();renderInventory();}
function renderRoute(index){
  const exits=cameraExits[rooms[index].id];
  for(const side of ['left','right']){
    const offset=exits[side];
    const destination=offset?rooms[index+offset]:null;
    const locked=destination&&!roomAvailable(destination);
    if(locked)prepareCameraArt(roomGates[destination.id].art);
    else if(destination)prepareCameraArt(cameraArt(destination));
    const button=$(side+'Room');
    button.disabled=!destination||locked;
    button.title=locked?'Operate the '+names[roomGates[destination.id].object]+' in the camera feed.':destination?.name||'';
    button.setAttribute('aria-label',locked?'Locked exit on the '+side:destination?'Go to '+destination.name:'No exit on the '+side);
    $(side+'RoomLabel').textContent=locked?'LOCKED':offset===1?'ENTER':offset===-1?'RETURN':'';
  }
  $('roomRoute').innerHTML=rooms.map((room,i)=>{
    if(!roomAvailable(room))return '<span class="route-node sealed" aria-label="Undiscovered area">Sealed</span>';
    const current=i===index;
    return '<span class="route-node '+(current?'current':'')+'"'+(current?' aria-current="location"':'')+'>'+room.name+'</span>';
  }).join('');
}
function cameraArt(room){
  if(room.id==='defense'&&state.defense)return 'assets/defense-route-clear.webp';
  if(room.id==='operations'&&state.defense&&state.defenseOpen)return 'assets/operations-route-clear.webp';
  if(room.id==='bay'&&state.shuttleStep===2)return 'assets/shuttle-bay-model-launch-ready.webp';
  if(room.id==='bay'&&state.shuttleStep===1)return 'assets/shuttle-bay-model-clamps-free.webp';
  const next=rooms[rooms.indexOf(room)+1];
  const gate=next&&roomGates[next.id];
  return gate&&state[gate.flag]?gate.art:room.art;
}
function cameraLayers(room){
  const layers=[];
  if(room.id==='bay'){
    if(!state.badge)layers.push('assets/camera-bay-grate-closed.webp');
    if(state.lockerUnlocked)layers.push(`assets/camera-bay-locker-${state.cell?'empty':'open'}.webp`);
  }
  if(room.id==='operations'){
    if(state.sensors)layers.push('assets/operations-sensors.webp');
    if(state.comms)layers.push('assets/operations-comms.webp');
  }
  if(room.id==='defense'&&state.armed&&!state.defense)layers.push('assets/defense-armed.webp');
  return layers;
}
const cameraArtReady=new Map();
let displayedCamera,pendingCamera;
let cameraChange=0,cameraSnowFrame=0;
function stopCameraSnow(){
  if(cameraSnowFrame)window.cancelAnimationFrame(cameraSnowFrame);
  cameraSnowFrame=0;
  DeadboltAudio.cameraStatic(false);
}
function startCameraSnow(reducedMotion,canvasId='cameraSnow'){
  stopCameraSnow();
  DeadboltAudio.cameraStatic(true);
  const canvas=$(canvasId);
  const green=canvas.dataset.tint==='green';
  const soft=canvas.dataset.tint==='soft';
  const context=canvas.getContext('2d',{alpha:false});
  if(!context)return;
  const {width,height}=canvas;
  const frame=context.createImageData(width,height);
  const pixels=frame.data;
  const start=performance.now();
  let lastDraw=start-50;
  function paint(now){
    if(now-lastDraw>=45){
      const elapsed=now-start;
      const band=reducedMotion?-20:(elapsed*.16)%height;
      for(let y=0,i=0;y<height;y++){
        const tracking=Math.abs(y-band);
        const bias=tracking<2?58:tracking<7?-38:(Math.random()-.5)*38;
        for(let x=0;x<width;x++,i+=4){
          const noise=Math.random()*255;
          const value=soft?57+noise*.22+bias*.12:reducedMotion?31+noise*.36:noise+bias;
          pixels[i]=green?value*.42:value;
          pixels[i+1]=green?value:value+3;
          pixels[i+2]=green?value*.57:value;
          pixels[i+3]=255;
        }
      }
      context.putImageData(frame,0,0);
      lastDraw=now;
    }
    if(!reducedMotion)cameraSnowFrame=window.requestAnimationFrame(paint);
  }
  paint(start);
}
function resetCameraTransfer(){
  cameraChange++;
  pendingCamera=null;
  stopCameraSnow();
  $('cameraTransition').dataset.phase='';
  $('cameraLink').textContent='LIVE';
  $('cameraFeedStatus').textContent='';
  $('cameraRoomTitle').textContent='';
}
function prepareCameraArt(path){
  if(typeof Image==='undefined')return Promise.resolve(true);
  if(!cameraArtReady.has(path)){
    const image=new Image();
    const ready=new Promise(resolve=>{
      image.addEventListener('load',()=>{
        if(!image.decode){resolve(true);return;}
        image.decode().then(()=>resolve(true),()=>resolve(true));
      },{once:true});
      image.addEventListener('error',()=>{cameraArtReady.delete(path);resolve(false);},{once:true});
    });
    cameraArtReady.set(path,ready);
    image.src=path;
  }
  return cameraArtReady.get(path);
}
function applyCamera(snapshot){
  const art=$('roomArt');
  art.style.backgroundImage=[...snapshot.layers,snapshot.path].map(path=>`url("${path}")`).join(', ');
  art.dataset.power=snapshot.powered?'online':'offline';
  displayedCamera=snapshot;
}
function renderCamera(room){
  const path=cameraArt(room);
  const powered=room.id==='engineering'&&state.power;
  const layers=cameraLayers(room);
  if(room.id==='bay'&&state.shuttleStep===2)prepareCameraArt('assets/ufn-shuttle-departure.webp');
  const snapshot={room:room.id,path,powered,layers};
  const matches=camera=>camera?.room===room.id&&camera.path===path&&camera.powered===powered&&camera.layers.join()===layers.join();
  if(!displayedCamera||typeof Image==='undefined'){applyCamera(snapshot);return;}
  if(matches(pendingCamera))return;
  if(matches(displayedCamera)){
    if(pendingCamera)resetCameraTransfer();
    return;
  }
  const prepare=()=>Promise.all([path,...layers].map(prepareCameraArt)).then(results=>results.every(Boolean));
  if(panel.open&&room.id===displayedCamera.room){prepare();return;}
  const moved=displayedCamera.room!==room.id;
  const openedRoom=!moved&&rooms.find(next=>roomGates[next.id]?.art===path&&displayedCamera.path!==path);
  pendingCamera=snapshot;
  const change=++cameraChange;
  const transition=$('cameraTransition');
  transition.dataset.phase='';
  transition.dataset.announce=moved||openedRoom?'room':'';
  void transition.offsetWidth;
  transition.dataset.phase='linking';
  $('cameraLink').textContent='NO SIGNAL';
  $('cameraFeedStatus').textContent='';
  $('cameraRoomTitle').textContent='';
  const delay=1500;
  startCameraSnow(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  Promise.all([prepare(),new Promise(resolve=>window.setTimeout(resolve,delay))]).then(([loaded])=>{
    if(change!==cameraChange||state.room!==room.id||state.ended)return;
    stopCameraSnow();
    applyCamera(snapshot);
    pendingCamera=null;
    $('cameraLink').textContent=loaded?'LIVE':'SIGNAL LOST';
    $('cameraFeedStatus').textContent=!loaded?'FEED UNAVAILABLE':moved?'FEED ONLINE':openedRoom?'ACCESS OPEN':'';
    $('cameraRoomTitle').textContent=moved?room.name:openedRoom?.name||'';
    if(!loaded)transition.dataset.announce='room';
    transition.dataset.phase='linked';
  });
}
function moveRoom(offset){
  const index=rooms.findIndex(room=>room.id===state.room);
  const next=rooms[index+offset];
  if(!next||!state.started||state.ended||state.battle?.status==='active')return;
  if(!roomAvailable(next))return;
  if(panel.open)panel.close();
  state.room=next.id;
  state.sequence=[];
  recordCheckpoints();
  render();
}
function moveFromCamera(side){
  const offset=cameraExits[state.room]?.[side];
  if(offset)moveRoom(offset);
}

function pipePorts(index){const rot=state.pipes[index]%4;const base=pipeTypes[index]==='straight'?[0,2]:[0,1];return base.map(port=>(port+rot)%4);}
function pipeSymbol(index){const rot=state.pipes[index]%4;return pipeTypes[index]==='straight'?(rot%2?'─':'│'):['└','┌','┐','┘'][rot];}
function renderPipes(){return `<p>Rotate the pipe pieces to carry coolant from <strong>IN</strong> on the left to <strong>OUT</strong> on the right. The flow must pass through the central filter.</p><div class="pipe-board"><span class="pipe-end">IN</span><div class="pipe-grid">${state.pipes.map((_,i)=>`<button type="button" class="pipe-tile ${i===4?'filter':''}" data-act="rotate-pipe" data-index="${i}" aria-label="Rotate pipe row ${Math.floor(i/3)+1} column ${i%3+1}">${pipeSymbol(i)}</button>`).join('')}</div><span class="pipe-end">OUT</span></div><p class="dim">The marked centre tile is the filter. Select any tile to rotate it 90°.</p><button data-act="test-pipes">Test coolant flow</button>`;}
function coolantConnected(){const opposite=[2,3,0,1],delta=[-3,1,3,-1],seen=new Set();function walk(index,entered,filter){const key=`${index}:${entered}:${filter}`;if(seen.has(key))return false;seen.add(key);const ports=pipePorts(index);if(!ports.includes(entered))return false;const crossed=filter||index===4;for(const port of ports){if(port===entered)continue;if(index===5&&port===1&&crossed)return true;const next=index+delta[port];if(next<0||next>8)continue;if(port===1&&index%3===2||port===3&&index%3===0)continue;if(pipePorts(next).includes(opposite[port])&&walk(next,opposite[port],crossed))return true;}return false;}return walk(3,3,false);}

function applyHeldItem(key){
  if(state.heldItem==='badge'&&key==='engineeringReader'&&!state.engineeringOpen){
    state.engineeringOpen=true;
    state.heldItem=null;
    status('Badge accepted. Select the open hatch or the left arrow to enter Engineering.');
    render();
    return 'Engineering hatch unlocked.';
  }
  if(state.heldItem==='badge'&&key==='locker'&&!state.lockerUnlocked){state.lockerUnlocked=true;state.heldItem=null;status('The UFN badge opened the supply locker.');render();return 'Badge accepted. Locker unlocked.';}
  if(state.heldItem==='cell'&&key==='reactor'&&!state.cellInstalled){state.cellInstalled=true;state.heldItem=null;status('The drone installed the power cell.');render();return 'Power cell installed.';}
  if(state.heldItem==='lens'&&key==='chart'&&!state.chartRevealed){state.chartRevealed=true;state.heldItem=null;record('chart');status('The polarising lens revealed hidden sector digits.');render();return 'Hidden chart markings revealed and logged.';}
  if(state.heldItem==='overrideKey'&&key==='shuttle'&&restored()&&!state.overrideApplied){state.overrideApplied=true;state.heldItem=null;status('Mechanical override key inserted in the shuttle cradle.');render();return 'Override key accepted.';}
  return '';
}
function itemMismatch(key){
  const item=itemInfo[state.heldItem]?.label;
  const contexts={
    engineeringReader:state.engineeringOpen?'The hatch is already unlocked.':'The hatch reader takes a UFN access badge.',
    operationsHatch:'Operate the door control with the drone manipulator.',
    defenseHatch:'Operate the security panel with the drone manipulator.',
    locker:state.lockerUnlocked?'The locker is already unlocked.':'The locker reader takes a UFN access badge.',
    reactor:state.cellInstalled?'The junction already has a cell.':'The junction needs a compatible power cell.',
    chart:state.chartRevealed?'The chart markings are already visible.':'The chart needs a way to cut through the glare.',
    shuttle:!restored()?'The cradle is interlocked until the station is restored.':state.overrideApplied?'The override is already fitted.':'The cradle needs its mechanical override key.',
    grate:'The drone can lift the grate with its manipulator.',
    relay:'The router is operated from its node controls.',
    coolant:'Use the pipe controls to change the flow.'
  };
  const context=contexts[key]||'This object has no place to use that item.';
  return 'Cannot use '+item+' here. '+context+' The item is still in the gripper.';
}
function operateHatch(key,room,gate){
  if(state[gate.flag]){moveRoom(1);return;}
  if(!state[gate.requires]){
    DeadboltAudio.cue('inspect');
    setPanel(room.deck,names[key],'<p>'+gate.detail+'</p>');
    if(state.heldItem)feedback(itemMismatch(key),'error');
    return;
  }
  state[gate.flag]=true;
  DeadboltAudio.cue('success');
  const side=cameraExits[room.id].left===1?'left':'right';
  status(names[key]+' open. Select the doorway or the '+side+' arrow to enter.');
  render();
  document.querySelector?.('#hotspots [data-object="'+key+'"]')?.focus();
}

function openObject(key){
  const room=rooms.find(candidate=>candidate.objects.includes(key));
  if(!state.started||state.ended||!room||room.id!==state.room||!roomAvailable(room)||state.battle?.status==='active')return;
  const gate=exitGates[key];
  if(returnExits.has(key)){moveFromCamera('right');return;}
  if(gate?.requires){operateHatch(key,room,gate);return;}
  if(key==='engineeringReader'&&state.engineeringOpen){moveRoom(1);return;}
  const clue={shuttle:'cradlePlate',habLog:'habLog',schematic:'schematic',beacon:'beacon',sweep:'sweep',cipherWheel:'cipherWheel',iffManual:'iffManual',launchProtocol:'launchProtocol'}[key];
  if(clue)record(clue);
  const applied=applyHeldItem(key);
  DeadboltAudio.cue(applied?'grab':'inspect');
  if(key==='engineeringReader'&&applied){$('leftRoom').focus?.();return;}
  setPanel(room.deck,names[key],views[key]()+ (key==='shuttle'?artifact('cradlePlate'):''));
  if(key==='sensors')updateSensorInstrument();
  if(applied)feedback(applied,'success');
  else if(state.heldItem)feedback(itemMismatch(key),'error');
}
const done='<span class="status-chip">SYSTEM ONLINE</span>';
const sectorSignal=[48,56,76,59,65,42,71,68,51,62];
function sensorInstrument(){
  const reading=state.sensorDial;
  return `<p>Turn the dish to a sector and capture its echo. Record the three sectors in the order of the last clean sweep.</p>
  <div class="instrument-plate sensor-instrument">
    <div id="sensorRadar" class="sensor-radar" style="--bearing:${reading*36}deg" aria-hidden="true"><i></i></div>
    <div class="instrument-actions"><button data-act="turn-sensor" data-value="-1" aria-label="Turn dish left">◀</button>
    <output id="sensorReading" aria-label="Current sector" aria-live="polite">${reading}</output>
    <button data-act="turn-sensor" data-value="1" aria-label="Turn dish right">▶</button></div>
    <div class="signal-meter"><span>Echo strength</span><meter id="sensorStrength" min="0" max="100" aria-label="Echo strength" value="${sectorSignal[reading]}"></meter></div>
    <p id="sensorTrace" aria-live="polite"></p>
    <div class="instrument-actions"><button data-act="capture-sector">Capture echo</button>
    <button data-act="clear-sector">Clear trace</button><button data-act="commit-sector">Lock sweep</button></div>
  </div>`;
}
function updateSensorInstrument(){
  const reading=$('sensorReading');
  if(!reading)return;
  reading.textContent=state.sensorDial;
  $('sensorStrength').value=sectorSignal[state.sensorDial];
  $('sensorRadar').style.setProperty?.('--bearing',state.sensorDial*36+'deg');
  $('sensorTrace').textContent='Sweep trace '+Array.from({length:3},(_,i)=>state.sensorRoute[i]??'·').join(' / ');
  panel.querySelector('[data-act=capture-sector]')?.toggleAttribute('disabled',state.sensorRoute.length===3);
  panel.querySelector('[data-act=commit-sector]')?.toggleAttribute('disabled',state.sensorRoute.length!==3);
  panel.querySelector('[data-act=clear-sector]')?.toggleAttribute('disabled',state.sensorRoute.length===0);
}
function launchInstrument(){
  const wheels=state.launchDials.map((digit,index)=>{
    const port=index+1;
    return `<div class="launch-wheel"><span>PORT ${port}</span>
      <button data-act="turn-launch" data-index="${index}" data-value="1" aria-label="Increase port ${port}">▲</button>
      <output id="launchPort${index}" aria-label="Port ${port} setting" aria-live="polite">${digit}</output>
      <button data-act="turn-launch" data-index="${index}" data-value="-1" aria-label="Decrease port ${port}">▼</button></div>`;
  }).join('');
  return `<p>Match the cradle plate to the launch protocol. Turn each port’s wheel to the stamp on the corresponding acceptance receipt.</p>
    <div class="instrument-plate launch-instrument"><div class="launch-wheels">${wheels}</div>
    <button type="button" data-act="test-launch">Test interlocks</button></div>`;
}
function shuttleView(){
  if(!restored())return `${mechanismFigure('shuttle','locked','Shuttle held in the cradle with the launch doors closed')}
    <p>Bucket needs all seven systems online before the shuttle can launch.</p>
    <div class="readout">SHUTTLE INTERLOCK\n${checklist.map(([key,label])=>`${state[key]?'✓':'×'} ${label}`).join('\n')}</div>`;
  if(!state.overrideApplied)return `${mechanismFigure('shuttle','key-waiting','Restored cradle awaiting its mechanical override key')}
    <p>Apply the mechanical override key recovered in Defense with Bucket’s gripper.</p>`;
  if(!state.shuttleCode)return launchInstrument();
  const phases=[
    ['authorized','Clamps engaged','Release clamps','release-clamps'],
    ['clamps-free','Outer doors sealed','Open launch doors','open-tunnel'],
    ['tunnel-open','Launch path clear','Launch shuttle manually','depart']
  ];
  const [art,condition,label,action]=phases[state.shuttleStep];
  return `<div class="instrument-plate launch-interlocks">
    <ol aria-label="Shuttle interlocks">
      <li>Seal circuit <strong>Authorized</strong></li><li>Docking clamps <strong>${state.shuttleStep>=1?'Released':'Engaged'}</strong></li>
      <li>Outer doors <strong>${state.shuttleStep>=2?'Open':'Sealed'}</strong></li>
    </ol><button class="launch-lever" type="button" data-act="${action}">${label}</button></div>
    ${mechanismFigure('shuttle',art,condition)}`;
}
function operateInstrument(name,value,index){
  if(['turn-sensor','capture-sector','clear-sector','commit-sector'].includes(name)){
    if(state.room!=='operations'||!state.power||!state.chartRevealed||state.sensors)return true;
    if(name==='turn-sensor'&&(value==='1'||value==='-1'))state.sensorDial=(state.sensorDial+Number(value)+10)%10;
    if(name==='capture-sector'&&state.sensorRoute.length<3)state.sensorRoute.push(state.sensorDial);
    if(name==='clear-sector')state.sensorRoute=[];
    if(name==='commit-sector'){solve('sensors',state.sensorRoute.join(''));return true;}
    DeadboltAudio.cue('wheel');
    feedback('');
    updateSensorInstrument();
    recordCheckpoints();
    return true;
  }
  if(name!=='turn-launch'&&name!=='test-launch')return false;
  if(state.room!=='bay'||!restored()||!state.overrideApplied||state.shuttleCode)return true;
  if(name==='test-launch'){solve('shuttle',state.launchDials.join(''));return true;}
  const port=Number(index);
  if(!Number.isInteger(port)||port<0||port>=4||!['1','-1'].includes(value))return true;
  state.launchDials[port]=(state.launchDials[port]+Number(value)+10)%10;
  $('launchPort'+port).textContent=state.launchDials[port];
  DeadboltAudio.cue('wheel');
  feedback('');
  recordCheckpoints();
  return true;
}
const relayLeads=['amber','blue','white','red'];
const relayJacks=['A','B','C','D','E'];
const relayAnswer=['E','C','A','D'];
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const intercept='JKRVWV';
function relayConsole(){
  const usedLeads=state.relayPatch.map(link=>link.lead);
  const usedJacks=state.relayPatch.map(link=>link.jack);
  const ports=(values,side,used)=>values.map(value=>{
    const lead=side==='lead';
    const label=lead?value[0].toUpperCase()+value.slice(1)+' lead':'Jack '+value;
    const selected=lead&&value===state.relayLead;
    return `<button type="button" class="relay-port ${lead?value:''}" data-act="relay-${side}" data-value="${value}" ${lead?`aria-pressed="${selected}"`:''} ${used.includes(value)?'disabled':''}><i aria-hidden="true"></i>${label}</button>`;
  }).join('');
  const paths=state.relayPatch.map(({lead,jack})=>{
    const from=10+relayLeads.indexOf(lead)*20;
    const to=10+relayJacks.indexOf(jack)*20;
    return `<path class="${lead}" d="M 0 ${from} C 43 ${from},57 ${to},100 ${to}"/>`;
  }).join('');
  const order=state.relayPatch.map(({lead,jack},index)=>`<li class="${lead}">${index+1}. ${lead} → ${jack}</li>`).join('');
  return `<div class="instrument relay-console"><div class="instrument-label">PACKET ROUTER <span>${state.relayPatch.length} / 4 PATCHED</span></div>
    <div class="relay-field"><div class="relay-ports">${ports(relayLeads,'lead',usedLeads)}</div><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${paths}</svg><div class="relay-ports">${ports(relayJacks,'jack',usedJacks)}</div></div>
    <p class="instrument-status" role="status">${state.relayLead?`${state.relayLead.toUpperCase()} selected. Choose a jack.`:'Select a loose lead, then a jack.'}</p>
    <ol class="patch-order" aria-label="Patch order">${order}</ol>
    <div class="instrument-actions"><button type="button" data-act="relay-undo" ${!state.relayPatch.length&&!state.relayLead?'disabled':''}>Undo</button><button type="button" data-act="relay-test" ${state.relayPatch.length!==4?'disabled':''}>Send test packet</button></div></div>`;
}
function updateRelay(action,value){
  const controls=$('relayControls');
  controls.innerHTML=relayConsole();
  const next=action==='relay-lead'&&state.relayLead?'[data-act="relay-jack"]:enabled'
    :state.relayPatch.length===4?'[data-act="relay-test"]'
    :action==='relay-jack'?'[data-act="relay-lead"]:enabled'
    :`[data-act="${action}"][data-value="${value}"]:enabled`;
  controls.querySelector(next)?.focus();
}
function handleRelay(action,value){
  if(action==='relay-lead'&&relayLeads.includes(value)&&!state.relayPatch.some(link=>link.lead===value)){
    state.relayLead=state.relayLead===value?'':value;
  }else if(action==='relay-jack'&&relayJacks.includes(value)&&!state.relayPatch.some(link=>link.jack===value)){
    if(!state.relayLead){feedback('Select a loose lead before choosing a jack.','error');return;}
    state.relayPatch.push({lead:state.relayLead,jack:value});
    state.relayLead='';
  }else if(action==='relay-undo'){
    if(state.relayLead)state.relayLead='';
    else state.relayPatch.pop();
  }else if(action==='relay-test'&&state.relayPatch.length===4){
    const order=state.relayPatch.every(({lead},i)=>lead===relayLeads[i]);
    if(!order){feedback('The router rejected the lead order. Check the cold-start note and undo the connections you need to change.','error');return;}
    if(!state.relayPatch.every(({jack},i)=>jack===relayAnswer[i])){feedback('The lead order passed, but one or more jacks failed continuity. Check the contact key.','error');return;}
    state.relay=true;
    updateAfter('relay','The encrypted packet reached the decoder.');
    return;
  }else return;
  recordCheckpoints();
  feedback('');
  DeadboltAudio.cue('click');
  updateRelay(action,value);
}
function decodedPreview(){
  return Array.from(intercept,letter=>alphabet[(alphabet.indexOf(letter)-state.wheelShift+26)%26]).join('');
}
function dialMarkup(){
  let rings='';
  for(let i=0;i<26;i++){
    const angle=i*Math.PI*2/26;
    for(const [radius,letter,ring] of [[99,alphabet[(i+state.wheelShift)%26],'outer'],[76,alphabet[i],'inner']]){
      rings+=`<text class="${ring} ${i===0?'index':''}" x="${120+Math.sin(angle)*radius}" y="${120-Math.cos(angle)*radius}">${letter}</text>`;
    }
  }
  return `<svg viewBox="0 0 240 240" aria-hidden="true"><circle class="bezel" cx="120" cy="120" r="116"/><circle class="signal-ring" cx="120" cy="120" r="89"/><circle class="plain-ring" cx="120" cy="120" r="63"/><path class="dial-index" d="M 120 4 L 114 12 L 126 12 Z"/>${rings}<text class="dial-center" x="120" y="116">SIGNAL</text><text class="dial-center" x="120" y="132">TO PLAIN</text></svg>`;
}
function wheelConsole(decoder){
  return `<div class="instrument cipher-console"><div class="instrument-label">SIGNAL RINGS <span>OUTER: SIGNAL / INNER: PLAIN</span></div>
    <div id="wheelDial" class="wheel-dial">${dialMarkup()}</div>
    <p id="wheelAlignment" class="instrument-status" role="status">Plain A aligns with signal ${alphabet[state.wheelShift]}.</p>
    <div class="instrument-actions"><button type="button" data-act="turn-wheel" data-value="-1">← Turn left</button><button type="button" data-act="turn-wheel" data-value="1">Turn right →</button></div>
    ${decoder?`<div class="cipher-output"><div><span>Intercept</span><strong>${intercept}</strong></div><div><span>Decoded preview</span><strong id="wheelPreview" aria-live="polite">${decodedPreview()}</strong></div></div>`:''}</div>`;
}
function turnWheel(step,clearFeedback=true){
  if(state.room!=='operations'||state.decoded||![1,-1].includes(step))return;
  state.wheelShift=(state.wheelShift+step+26)%26;
  DeadboltAudio.cue('wheel');
  recordCheckpoints();
  $('wheelDial').innerHTML=dialMarkup();
  $('wheelAlignment').textContent=`Plain A aligns with signal ${alphabet[state.wheelShift]}.`;
  const preview=$('wheelPreview');
  if(preview)preview.textContent=decodedPreview();
  if(clearFeedback)feedback('');
}
let wheelDrag=null;
function dialAngle(event,dial){
  const {left,top,width,height}=dial.getBoundingClientRect();
  return Math.atan2(event.clientY-top-height/2,event.clientX-left-width/2);
}
panel.addEventListener('pointerdown',event=>{
  const dial=event.target.closest('#wheelDial');
  if(!dial||state.decoded||event.button!==0)return;
  wheelDrag={pointer:event.pointerId,angle:dialAngle(event,dial),remainder:0};
  dial.setPointerCapture(event.pointerId);
});
panel.addEventListener('pointermove',event=>{
  if(wheelDrag?.pointer!==event.pointerId)return;
  const dial=$('wheelDial');
  if(!dial)return;
  const angle=dialAngle(event,dial);
  const delta=angle-wheelDrag.angle;
  wheelDrag.angle=angle;
  wheelDrag.remainder+=Math.atan2(Math.sin(delta),Math.cos(delta));
  const click=Math.PI*2/26;
  while(Math.abs(wheelDrag.remainder)>=click){
    const direction=Math.sign(wheelDrag.remainder);
    turnWheel(-direction,false);
    wheelDrag.turned=true;
    wheelDrag.remainder-=direction*click;
  }
});
for(const event of ['pointerup','pointercancel','lostpointercapture']){
  panel.addEventListener(event,()=>{
    if(wheelDrag?.turned)feedback('');
    wheelDrag=null;
  });
}
function mechanismFigure(kind,stage,description){
  const shuttleStages={'locked':'shuttle-locked','key-waiting':'shuttle-locked','key-inserted':'shuttle-keyed','authorized':'shuttle-keyed','clamps-free':'shuttle-clamps-free','tunnel-open':'shuttle-tunnel-open'};
  const file=kind==='shuttle'?shuttleStages[stage]:`${kind}-${stage}`;
  return `<figure class="inspection-art mechanism-art"><img src="assets/mechanisms/${file}.webp" alt="${description}"><figcaption>DRONE R-7 / MECHANISM VIEW · ${stage.toUpperCase()}</figcaption></figure>`;
}
const views={
  grate:()=>state.badge?'<p>The grate is empty. Drone R-7 recovered an access badge from beneath it.</p>':'<p>A loose grate covers a cable chase. The drone camera catches a metallic glint below it.</p><button data-act="take-badge">Lift grate with manipulator</button>',
  locker:()=>!state.lockerUnlocked?`${mechanismFigure('locker','locked','Closed supply locker with amber badge reader')}<p>The locker reader requires a physical UFN badge. Examine the badge in drone cargo, select Use item, then return to this reader.</p>`:!state.cell?`${mechanismFigure('locker','open','Open supply locker containing three recoverable objects')}<p>The badge releases the latch. Inside are a spare power cell, a service tag, and a polarising lens.</p><button data-act="take-locker">Recover locker contents</button>`:`${mechanismFigure('locker','empty','Open and empty supply locker')}<p>The locker is empty. Its recovered contents are in the drone cargo log.</p>`,
  engineeringReader:()=>state.engineeringOpen?'<p>The reader is green and the Engineering hatch is open. Use the left arrow to enter.</p>':'<p>The Engineering hatch is sealed. A small keycard reader beside the door still has power.</p>',
  habLog:()=>artifact('habLog'),
  shuttle:shuttleView,
  schematic:()=>artifact('schematic'),
  reactor:()=>state.power?`${mechanismFigure('reactor','online','Power junction with installed cell and active green indicator')}${done}<p>The bus holds steady. A narrow printer slip has been saved in the evidence log.</p>${artifact('powerSeal')}`:!state.cellInstalled?`${mechanismFigure('reactor','empty','Power junction with empty cell socket')}<p>The junction has an empty cell socket. Recover the spare power cell, select Use item in drone cargo, then open this junction.</p>`:!state.strip?`${mechanismFigure('reactor','installed','Power junction with replacement cell installed')}<p>The cell has warmed the bus, but the four breakers still wait for the cold-start order. A service tag and the wall drawing survived nearby.</p>`:`${mechanismFigure('reactor','installed','Power junction with replacement cell installed')}<p>The breaker labels are intact. The last crew left its colour order in one place and its cable mapping in another.</p><div class="sequence">${state.sequence.map(x=>`<span>${x}</span>`).join('')||'<span>—</span>'}</div>${['A','B','C','D'].map(x=>`<button class="small-action" data-act="breaker" data-value="${x}">${x}</button>`).join('')}<button class="small-action" data-act="clear-sequence">Clear</button>`,
  coolant:()=>state.coolant?`${done}<p>Coolant is flowing through the filter and back to the reactor jacket.</p>`:!state.power?'<p>The coolant pumps have no power. Restart the main bus first.</p>':renderPipes(),
  life:()=>state.life?`${done}<p>The air plant sounds steady again. Its acceptance receipt has been copied to the evidence log.</p>${artifact('lifeSeal')}`:!state.coolant?'<p>The air plant cannot operate without coolant. Repair the manifold first.</p>':'<p>The three controls share the load. Test their settings against the corrected safe readings in the habitation log.</p><div class="readout">OXYGEN = 16 + 2×INTAKE − SCRUB\nTEMPERATURE = 12 + INTAKE + VENT\nPRESSURE = 93 + 2×SCRUB + VENT</div><form data-form="life" class="triple-form"><label>Intake (0–9)<input name="intake" inputmode="numeric" pattern="[0-9]" maxlength="1" required></label><label>Scrub (0–9)<input name="scrub" inputmode="numeric" pattern="[0-9]" maxlength="1" required></label><label>Vent (0–9)<input name="vent" inputmode="numeric" pattern="[0-9]" maxlength="1" required></label><button type="submit">Test air balance</button></form>',
  chart:()=>state.chartRevealed?`<p>The polarising lens has stripped the glare from the chart.</p>${itemImage('chart')}${artifact('chart')}`:'<p>The sector chart is scorched. Its directional numbers are invisible under the standard drone camera. A polarising lens might recover them.</p><figure class="inspection-art sector-art"><img src="assets/items/chart-obscured.webp" alt="Scorched sector chart with unreadable directional markings"><figcaption>DRONE R-7 / STANDARD CAMERA FEED</figcaption></figure>',
  sensors:()=>state.sensors?`${done}<p>Four transponder headers detected. The acceptance receipt is in the evidence log.</p>${artifact('sensorSeal')}<div class="readout">CONTACTS: UFN-12 / UFN-34 / C-20 / UFN-31</div>`:!state.power?'<p>The sensor dish is unpowered.</p>':!state.chartRevealed?'<p>The dish has power. The burned sector chart needs a readable calibration before Bucket can align the sweep.</p>':sensorInstrument(),
  beacon:()=>artifact('beacon'),
  comms:()=>state.comms?`${done}<p>The array is speaking again. It printed a receipt and ejected a cracked signal cartridge.</p>${artifact('commsSeal')}`:!state.power||!state.sensors?'<p>The array needs power and sensor alignment before it can find the old relay channel.</p>':'<p>The tuner is waiting on a three-digit channel. The faceplate remembers yesterday’s setting; Jory’s cold-start note remembers what changed.</p><form data-form="comms"><label for="commsCode">Three-digit channel</label><input id="commsCode" inputmode="numeric" pattern="[0-9]{3}" maxlength="3" required><button type="submit">Retune array</button></form>',
  relay:()=>state.relay?`${done}<p>Continuity verified. The decoder has the intercepted signal.</p>${artifact('packet')}`:!state.comms?'<p>The packet router is inactive until communications are restored.</p>':!state.relayKey?'<p>The router is missing its contact key. Check the cracked cartridge.</p>':`<p>Patch the four leads in cold-start order. Select a lead, then its lettered jack. The contact key records which jack each lead needs.</p><div id="relayControls">${relayConsole()}</div>`,
  decoder:()=>state.decoded?`${done}<p>The printer has stopped chattering. The recovered warning is in the evidence log.</p>${artifact('decodedPacket')}`:!state.relay?'<p>The decoder has no packet yet. Route the recovered signal through the station first.</p>':`<p>Set the rings using the wheel’s surviving alignment marks. Drag the ring or use the turn buttons, then send the preview to the decoder.</p>${wheelConsole(true)}<button class="primary" type="button" data-act="commit-wheel">Decode packet</button>`,
  cipherWheel:()=>`${artifact('cipherWheel')}${state.decoded?'':wheelConsole(false)}<figure class="inspection-art"><img src="assets/mechanisms/cipher-wheel.webp" alt="Engraved brass cipher wheel mounted at the decoder"><figcaption>DRONE R-7 / CIPHER WHEEL</figcaption></figure>`,
  sweep:()=>artifact('sweep'),
  iffManual:()=>artifact('iffManual'),
  iff:()=>state.iff?`${done}<p>The accepted contacts have been separated from the copied headers.</p>${artifact('hostileProfiles')}`:!state.sensors||!state.decoded?'<p>Contact verification needs sensor tracks and the decoded warning.</p>':`<p>Four callsigns answer the dish. Select the headers whose handshake fails the recognition test.</p>${contacts.map(c=>`<div class="contact"><span>${c.name}<small> Bearing ${c.bearing}° · Handshake ${c.handshake}</small></span><button type="button" class="small-action ${state.selectedHostiles.includes(c.name)?'selected':''}" data-act="toggle-hostile" data-value="${c.name}">${state.selectedHostiles.includes(c.name)?'Marked':'Mark hostile'}</button></div>`).join('')}<button data-act="verify-iff">Verify selected contacts</button>`,
  defense:()=>state.defense?`${done}<p>The Ghost assault was repelled. The station's departure corridor is secure.</p>`:!state.iff||!state.life?'<p>The defense grid needs verified targets and stable life support before it can arm.</p>':!state.armed?'<p>The grid wants a four-digit authorization from the two hostile contact suffixes. The recognition manual records the order it expects.</p><form data-form="defense"><label for="defenseCode">Four-digit defense authorization</label><input id="defenseCode" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required><button type="submit">Arm grid</button></form>':`<p>The grid is armed. Ghost craft are entering range. Switch to the UFN Attack Drone and intercept them.</p><button data-act="start-battle">Engage Ghost attack</button>`,
  launchProtocol:()=>artifact('launchProtocol')
};
const contacts=[{name:'UFN-12',bearing:45,handshake:'4-3-7'},{name:'UFN-34',bearing:120,handshake:'6-2-1'},{name:'C-20',bearing:240,handshake:'2-5-7'},{name:'UFN-31',bearing:300,handshake:'3-4-0'}];

function updateAfter(key,message){if(message)status(message);recordCheckpoints();render();if(key)openObject(key);}
function act(name,value,index){
  if(panel.open&&panel.dataset.view==='hint'){
    if(name==='reveal-hint')revealHint();
    if(name==='view-hint')hint(value);
    return;
  }
  if(state.ended)return;
  if(operateInstrument(name,value,index))return;
  if(['rotate-pipe','breaker','toggle-hostile','release-clamps','open-tunnel'].includes(name))DeadboltAudio.cue('click');
  if(['equip-item','take-badge','take-locker','turn-service-tag','open-cartridge'].includes(name))DeadboltAudio.cue('grab');
  if(name==='power-mode'){setBattlePower(value);return;}
  if(name==='equip-item'&&itemInfo[value]?.usable&&state.found.includes(value)){
    if(itemUsed(value))return;
    state.heldItem=state.heldItem===value?null:value;status(state.heldItem?`${itemLabel(value)} selected in the drone gripper.`:'Drone gripper cleared.');render();if(panel.open)panel.close();return;
  }
  if(name==='take-badge'&&!state.badge){state.badge=true;record('badge');updateAfter('grate','Drone R-7 recovered a UFN access badge.');return;}
  if(name==='take-locker'&&state.lockerUnlocked&&!state.cell){state.cell=true;state.tag=true;state.lens=true;record('cell','tag','lens');updateAfter('locker','Drone cargo: power cell, sealed tag, and polarising lens.');return;}
  if(name==='turn-service-tag'&&state.tag&&!state.strip){state.strip=true;record('strip');status('Bucket copied the writing on the back of the service tag.');render();examineItem('tag',['strip']);return;}
  if(name==='read-service-tag'&&state.strip){examineItem('strip',[],true);return;}
  if(name==='open-cartridge'&&state.cartridge&&!state.relayKey){state.relayKey=true;record('relayKey','packet');status('Two slips recovered and saved to Clues: Relay key and Intercepted packet.');render();examineItem('cartridge',['relayKey','packet']);return;}
  if(name==='clear-sequence'){state.sequence=[];recordCheckpoints();openObject(state.room==='engineering'?'reactor':'relay');return;}
  if(name==='breaker'&&state.cellInstalled&&state.strip&&!state.power){const answer=['C','A','B','D'];state.sequence.push(value);if(state.sequence[state.sequence.length-1]!==answer[state.sequence.length-1]){state.sequence=[];recordCheckpoints();openObject('reactor');feedback('Cold-start breakers reset. Recheck the colour order and schematic.','error');return;}if(state.sequence.length===answer.length){state.sequence=[];state.power=true;record('powerSeal');updateAfter('reactor','Main power restored. The Operations hatch control is ready.');return;}recordCheckpoints();openObject('reactor');return;}
  if(name==='rotate-pipe'&&state.power&&!state.coolant){const tile=Number(index);if(Number.isInteger(tile)&&tile>=0&&tile<9){state.pipes[tile]=(state.pipes[tile]+1)%4;recordCheckpoints();openObject('coolant');}return;}
  if(name==='test-pipes'&&state.power&&!state.coolant){if(coolantConnected()){state.coolant=true;updateAfter('coolant','Coolant flow restored through the central filter.');feedback('Coolant flow stable.','success');}else feedback('Flow does not reach OUT through the central filter. Rotate the pipe pieces.','error');return;}
  if(name.startsWith('relay-')&&state.room==='operations'&&state.relayKey&&state.comms&&!state.relay){handleRelay(name,value);return;}
  if(name==='turn-wheel'&&state.room==='operations'&&!state.decoded&&['-1','1'].includes(value)){turnWheel(Number(value));return;}
  if(name==='commit-wheel'&&state.room==='operations'&&state.relay&&!state.decoded){solve('decoder',decodedPreview());return;}
  if(name==='toggle-hostile'&&state.sensors&&state.decoded&&!state.iff){const at=state.selectedHostiles.indexOf(value);if(at>=0)state.selectedHostiles.splice(at,1);else state.selectedHostiles.push(value);recordCheckpoints();openObject('iff');return;}
  if(name==='verify-iff'&&state.sensors&&state.decoded&&!state.iff){const selected=[...state.selectedHostiles].sort().join(',');if(selected==='UFN-31,UFN-34'){state.iff=true;record('hostileProfiles');updateAfter('iff','Two spoofed Ghost contacts isolated. Friendly tracks protected.');feedback('IFF verification complete.','success');}else feedback('The selected handshakes do not match the spoofed contacts.','error');return;}
  if(name==='start-battle'&&state.armed&&!state.defense){startBattle();return;}
  if(name==='release-clamps'&&restored()&&state.overrideApplied&&state.shuttleCode&&state.shuttleStep===0){
    state.shuttleStep=1;
    updateAfter('shuttle','Drone R-7 released the docking clamps.');
    panel.querySelector('.launch-lever')?.focus();
    return;
  }
  if(name==='open-tunnel'&&restored()&&state.overrideApplied&&state.shuttleCode&&state.shuttleStep===1){
    state.shuttleStep=2;
    if(panel.open)panel.close();
    updateAfter(null,'Outer launch doors open. Select the shuttle controls to fire the manual launch relay.');
    document.querySelector?.('#hotspots [data-object=shuttle]')?.focus();
    return;
  }
  if(name==='depart'&&restored()&&state.overrideApplied&&state.shuttleCode&&state.shuttleStep===2){finish(true);return;}
}

function solve(kind,value){
  if(state.ended)return;
  const entered=String(value).trim().toUpperCase();
  if(kind==='life'&&state.coolant&&!state.life){const parts=entered.split(',').map(Number);if(parts.length===3&&parts.every(n=>Number.isInteger(n)&&n>=0&&n<=9)){const [intake,scrub,vent]=parts;const output=[16+2*intake-scrub,12+intake+vent,93+2*scrub+vent];if(output.join(',')==='21,18,101'){state.life=true;record('lifeSeal');updateAfter('life','Life support restored. Air acceptance receipt filed.');feedback('Atmosphere stable.','success');return;}feedback(`Readings: oxygen ${output[0]}, temperature ${output[1]}, pressure ${output[2]}. Compare the habitation log.`, 'error');return;}}
  if(kind==='sensors'&&state.power&&state.chartRevealed&&!state.sensors&&entered==='927'){state.sensors=true;record('sensorSeal');updateAfter('sensors','Sensors online. Four contacts detected. Scan acceptance receipt filed.');feedback('Sensor alignment accepted.','success');return;}
  if(kind==='comms'&&state.power&&state.sensors&&!state.comms&&entered==='284'){state.comms=true;state.cartridge=true;record('commsSeal','cartridge');updateAfter('comms','Communications restored. Damaged cartridge and signal receipt recovered.');feedback('Relay channel locked.','success');return;}
  if(kind==='decoder'&&state.relay&&!state.decoded&&state.wheelShift===3&&entered===decodedPreview()){state.decoded=true;record('decodedPacket');updateAfter('decoder','Warning decoded. The security bulkhead can now be released.');feedback('Intercept decrypted.','success');return;}
  if(kind==='defense'&&state.iff&&state.life&&!state.armed&&entered==='3431'){state.armed=true;updateAfter('defense','Defense grid armed. Ghost craft entering range.');feedback('Authorization accepted. Prepare to fight.','success');return;}
  if(kind==='shuttle'&&restored()&&state.overrideApplied&&!state.shuttleCode&&entered==='4297'){
    state.shuttleCode=true;
    updateAfter('shuttle','Seal circuit authorized. Release the docking clamps.');
    feedback('Interlocks authorized.','success');
    panel.querySelector('.launch-lever')?.focus();
    return;
  }
  const rejection={
    sensors:'The dish could not track those sectors. Match the sweep bearings to the filtered chart.',
    comms:'No relay answered on that channel. Compare the beacon plate with the cold-start note.',
    decoder:'The decoder rejected that reading. Check which direction the cipher wheel shifts the letters.',
    defense:'The grid rejected those contact digits. Check the verified contacts and the bearing order in the IFF manual.',
    shuttle:'The cradle rejected that seal sequence. Match the cradle plate to the launch protocol, then check the receipt stamps.'
  };
  feedback(rejection[kind]||'The console could not accept that entry. Check the system status and try again.','error');
}

const hintSteps=[
  ['badge','Floor grate',['The drone camera saw something metallic near the shuttle tunnel.','Lift the loose Floor grate in Shuttle Bay.']],
  ['lockerUnlocked','Supply locker',['The UFN access badge can open another reader in Shuttle Bay.','Load the badge in Inventory, then select the Supply locker.']],
  ['cell','Locker contents',['The open Supply locker still has useful cargo.','Choose Recover locker contents to collect the power cell, service tag and lens.']],
  ['engineeringOpen','Engineering hatch',['The forward passage has a working badge reader.','Load the badge, then select the Engineering badge reader in Shuttle Bay.']],
  ['cellInstalled','Power junction',['The Power junction in Engineering has an empty socket.','Load the spare power cell in Inventory, then select the Power junction.']],
  ['strip','Service tag',['The Service tag has two sides.','Open the tag in Inventory and turn it over to save the Service-tag note.']],
  ['power','Main breakers',['Use the Service-tag note for the colour order and the Wiring schematic in Engineering to map colours to breakers.','Amber, blue, white, red maps to C, A, B, D. Press the breakers in that order.']],
  ['coolant','Coolant manifold',['Rotate the pipes to link IN and OUT through the central filter.','From middle-left, go up, right, down through the filter, down, right, then up to middle-right and OUT.']],
  ['life','Life support',['The Habitation log in Shuttle Bay gives the corrected target readings. The three controls in Engineering affect more than one reading.','Target 21 / 18 / 101. Set Intake 4, Scrub 3, Vent 2.']],
  ['operationsOpen','Operations hatch',['Main power now runs the Operations hatch in Engineering.','Select the hatch to release it, then enter.']],
  ['chartRevealed','Sector chart',['The Sector chart in Operations is washed out by glare.','Load the polarising lens in Inventory and use it on the Sector chart.']],
  ['sensors','Sensor sweep',['Combine the Sweep record in Engineering with the Revealed sector chart in Operations.','West, North, East gives 9, 2, 7. Capture each echo in order, then lock the sweep.']],
  ['comms','Communications channel',['The Beacon plate gives the old channel and the Service-tag note gives the adjustment.','279 plus 5 is channel 284. Enter it at Communications.']],
  ['relayKey','Signal cartridge',['The cartridge that Communications ejected can be taken apart.','Open the damaged Signal cartridge in Inventory and choose Pry open casing.']],
  ['relay','Packet router',['Use the Service-tag note for the lead order and the Relay key for the sockets.','Connect Amber to E, Blue to C, White to A, Red to D, then send the test packet.']],
  ['decoded','Signal decoder',['Compare the Intercepted packet to the alignment marks on the Cipher wheel.','Align signal D above plain A, then choose Decode packet.']],
  ['defenseOpen','Security bulkhead',['The decoded warning clears the Security bulkhead in Operations for release.','Select the bulkhead, then enter Defense.']],
  ['iff','Contact verifier',['The IFF manual says to add the first two digits. The last digit must match the ones digit of that sum.','UFN-34 and UFN-31 have invalid handshakes. Mark and verify those two.']],
  ['armed','Defense grid',['Use the IFF manual to order hostile callsign suffixes by ascending bearing.','UFN-34 is at 120°, UFN-31 at 300°. Enter 3431.']],
  ['defense','Ghost attack',['The armed Defense grid can now deploy the UFN Attack Drone.','Choose Engage Ghost attack and deploy. Dodge incoming shots and protect the friendly shuttles.']],
  ['overrideApplied','Shuttle override key',['The Defense grid yielded a key for the cradle in Shuttle Bay. Return there via the right exits.','Load the Shuttle override key in Inventory and select Shuttle launch controls.']],
  ['shuttleCode','Shuttle interlocks',['Use the Cradle plate in Shuttle Bay and the Launch protocol from Defense to order the four receipt stamps.','Set the ports to Signal 4, Air 2, Scan 9 and Grid 7, then test the interlocks.']],
  ['releaseClamps','Docking clamps',['The interlocks are authorized. Select Release clamps at Shuttle launch controls.'],()=>state.shuttleStep>=1],
  ['openDoors','Launch doors',['The clamps are released. Select Open launch doors at Shuttle launch controls.'],()=>state.shuttleStep>=2],
  ['depart','Manual launch',['The flight path is clear. Reopen Shuttle launch controls and select Launch shuttle manually.'],()=>state.ended],
];
function nextHintStep(){
  return hintSteps.find(([key,,,complete])=>!(complete?complete():state[key]));
}
function hint(selection='',revealed=false){
  if(!state.started||state.ended||state.battle?.status==='active')return;
  const current=nextHintStep();
  const saved=Object.keys(state.hintLog).map(key=>hintSteps.find(([id])=>id===key));
  const selected=saved.find(([id])=>id===selection);
  const activeCount=state.hintLog[current[0]]||0;
  const button=activeCount<current[2].length?`<p class="hint-history-label" id="hintCost">Each new hint adds 1 minute to your final time.</p><button type="button" data-act="reveal-hint" aria-describedby="hintCost">${activeCount?'Reveal a more direct hint':'Reveal hint'}</button>`:'';
  const logButton=(id,label)=>`<button type="button" data-act="view-hint" data-value="${id}" aria-pressed="${(selected?.[0]||'')===id}">${label}</button>`;
  const body=selected?
    `<h3 class="library-item-title" id="hintMessage" tabindex="-1">${selected[1]}</h3><p class="hint-history-label">Saved in Hints</p><ol class="hint-messages">${selected[2].slice(0,state.hintLog[selected[0]]).map(line=>`<li>${line}</li>`).join('')}</ol>${selected===current?button:''}`:
    `<h3 class="library-item-title" id="hintMessage" tabindex="-1">Next unfinished step</h3><p>${button?'Reveal help for your next unfinished step? Any hint you reveal is saved here for this run.':'You’ve revealed all available hints for this step. Select it in the saved list to read them again.'}</p>${button}`;
  $('hintList').innerHTML=logButton('','Next step')+'<p class="hint-history-label">Saved hints</p>'+(saved.length?saved.map(([id,label])=>logButton(id,label)).join(''):'<span class="empty">No hints revealed</span>');
  setPanel('R-7 “BUCKET” / MISSION ASSIST','Hints',body,'hint');
  if(revealed)feedback('Hint saved. Final time penalty: +1 minute.','success');
  $('hintMessage').focus?.();
}
function revealHint(){
  const [key,,lines]=nextHintStep();
  const count=state.hintLog[key]||0;
  if(count<lines.length){
    state.hintLog[key]=count+1;
    state.hintsUsed++;
    DeadboltAudio.cue('save');
    recordCheckpoints();
  }
  hint(key,count<lines.length);
}

const battlePower={
  shields:{recharge:.25,repair:.5,help:'Repairs shields after 2 seconds without a hit. Battery charges slowly.'},
  balanced:{recharge:.68,repair:.16,help:'Steady battery recharge and slow shield repair after 2 seconds without a hit.'},
  battery:{recharge:1.45,repair:0,help:'Fast battery recharge. Shields hold their current strength.'}
};
function setBattlePower(value){
  const battle=state.battle;
  if(!battle||battle.status!=='active'||!Object.hasOwn(battlePower,value))return;
  if(battle.powerMode!==value)DeadboltAudio.cue('shift');
  battle.powerMode=value;
  recordCheckpoints();
  renderBattle();
}
const flightInput={keys:new Set(),target:null,heldFire:false,autoFire:false,dash:false};
let lastBattleSave=0;
let lastFlightFrame=0;
let lastBattleHud=0;
function resetFlightInput(){
  flightInput.keys.clear();
  flightInput.target=null;
  flightInput.heldFire=false;
  flightInput.autoFire=false;
  flightInput.dash=false;
  $('autoFire').setAttribute('aria-pressed','false');
}
function startBattle(){
  if(!state.armed||state.defense||state.ended)return;
  if(panel.open)panel.close();
  state.battle=DeadboltAttack.create();
  DeadboltAudio.prepareBattle();
  resetFlightInput();
  recordCheckpoints();
  show('battle');
  $('battle').scrollIntoView?.({block:'start'});
  renderBattle();
}
function deployAttackDrone(){
  if(state.battle?.status!=='ready'||state.ended)return;
  state.battle.status='active';
  renderThreat();
  DeadboltAudio.battlefield();
  DeadboltAudio.cue('connect');
  state.battle.message='UFN Attack Drone launched. Intercept hostile craft before they reach UFN Deadbolt.';
  lastFlightFrame=0;
  recordCheckpoints();
  renderBattle();
  $('attackCanvas').focus?.({preventScroll:true});
}
function startPractice(){
  if(state.battle?.status!=='ready'||state.ended)return;
  state.battle.practice=true;
  deployAttackDrone();
  state.battle.message='Training feed. Practise dodging and try both reactor power settings.';
  renderBattle();
}
function stopPractice(){
  if(!state.battle?.practice)return;
  DeadboltAudio.battleEnded();
  state.battle=DeadboltAttack.create();
  state.battle.message='Practice complete. Live defense is ready.';
  resetFlightInput();
  recordCheckpoints();
  renderBattle();
  $('deployAttack').focus?.();
}
function retryBattle(){
  if(state.battle?.status!=='failed'||state.ended)return;
  state.retries++;
  state.deadline-=2*60*1000;
  if(state.deadline<=Date.now()){tick();return;}
  startBattle();
}
function returnFromBattle(){
  if(!['won','failed'].includes(state.battle?.status))return;
  resetFlightInput();
  state.room='defense';
  show('game');
  $('game').scrollIntoView?.({block:'start'});
  render();
}
function advanceBattle(seconds,input={}){
  const battle=state.battle;
  if(!battle||battle.status!=='active')return;
  const plan=battle.practice?practiceWave:enemyWaves[battle.wave];
  const mode=battlePower[battle.powerMode]||battlePower.balanced;
  input.aimAssist=state.aimAssist;
  DeadboltAttack.step(battle,seconds,input,plan,mode,DeadboltAudio.cue);
  if(battle.practice){
    if(battle.time>=12||battle.shields<=0)stopPractice();
    return;
  }
  if(battle.shields<=0){
    battle.status='failed';
    DeadboltAudio.battleEnded();
    DeadboltAudio.cue('error');
    status('Ghost assault breached the station. Defense retry required.');
  }else if(battle.spawnIndex===plan.length&&!battle.enemies.length){
    if(battle.wave===enemyWaves.length-1){
      battle.status='won';
      DeadboltAudio.battleEnded();
      DeadboltAudio.cue('success');
      state.defense=true;
      state.overrideKey=true;
      record('overrideKey');
      status('Ghost assault repelled. Shuttle override key saved to drone cargo.');
    }else{
      battle.wave++;
      DeadboltAudio.cue('shift');
      battle.elapsed=-2;
      battle.spawnIndex=0;
      battle.bolts=[];
      battle.message=`Wave ${battle.wave+1} approaching. Review reactor power.`;
    }
  }
  if(battle.status!=='active'||Date.now()-lastBattleSave>1000){
    recordCheckpoints();
    lastBattleSave=Date.now();
  }
}
function battleFrame(now){
  const battle=state.battle;
  if(battle?.status==='active'&&!state.ended&&!document.hidden&&!orientationBlocked()){
    const seconds=lastFlightFrame?Math.min(.04,(now-lastFlightFrame)/1000):0;
    lastFlightFrame=now;
    if(seconds>0){
      const keys=flightInput.keys;
      advanceBattle(seconds,{
        target:flightInput.target,
        up:keys.has('arrowup')||keys.has('w'),down:keys.has('arrowdown')||keys.has('s'),
        left:keys.has('arrowleft')||keys.has('a'),right:keys.has('arrowright')||keys.has('d'),
        fire:flightInput.heldFire||flightInput.autoFire||keys.has(' ')||keys.has('f'),
        dash:flightInput.dash
      });
      flightInput.dash=false;
    }
    DeadboltAttack.paint($('attackCanvas'),battle);
    if(now-lastBattleHud>90||battle.status!=='active'){
      renderBattle(false);
      lastBattleHud=now;
    }
  }else lastFlightFrame=0;
  requestAnimationFrame(battleFrame);
}
function renderBattle(paint=true){
  const b=state.battle;if(!b)return;
  const active=b.status==='active';
  const ready=b.status==='ready';
  $('battle').classList.toggle('battle-live',active);
  $('attackReady').classList.toggle('hidden',!ready);
  $('battleWave').textContent=b.practice?`DRILL ${Math.max(0,Math.ceil(12-b.time))}s`:`${Math.min(b.wave+1,enemyWaves.length)} / ${enemyWaves.length}`;
  $('endPractice').classList.toggle('hidden',!b.practice);
  $('aimAssist').checked=state.aimAssist;
  $('battleShields').textContent=`${b.shields.toFixed(1)} / 6`;
  $('battleEnergy').textContent=`${Math.floor(b.energy)} / 6`;
  $('battleKills').textContent=b.chain>1?`${b.score} · ×${b.chain}`:String(b.score);
  if($('battleLog').textContent!==b.message)$('battleLog').textContent=b.message;
  $('fireBtn').disabled=!active;
  $('autoFire').disabled=!active;
  $('dashBtn').disabled=!active||b.dashCooldown>0;
  $('dashBtn').textContent=b.dashCooldown>0?`Dodge ${b.dashCooldown.toFixed(1)}s`:'Dodge';
  const powerMode=Object.hasOwn(battlePower,b.powerMode)?b.powerMode:'balanced';
  if($('powerHelp').textContent!==battlePower[powerMode].help)$('powerHelp').textContent=battlePower[powerMode].help;
  for(const mode of Object.keys(battlePower)){
    const control=$('mode-'+mode);
    const pressed=String(powerMode===mode);
    if(control.getAttribute?.('aria-pressed')!==pressed)control.setAttribute('aria-pressed',pressed);
    control.disabled=!active;
  }
  $('shieldMeter').value=b.shields;
  $('batteryMeter').value=b.energy;
  if(paint)DeadboltAttack.paint($('attackCanvas'),b);
  const done=!active&&!ready;
  $('battleResult').classList.toggle('hidden',!done);
  $('battleRetry').classList.toggle('hidden',b.status!=='failed');
  $('battleReturn').classList.toggle('hidden',!done);
  $('battleResultTitle').textContent=b.status==='won'?'GHOST ATTACK REPELLED':'STATION SHIELDS DOWN';
  $('battleResultBody').textContent=b.status==='won'?`The UFN Attack Drone stopped ${b.kills} contacts. Shuttle override key saved to Bucket’s cargo.`:'The Ghost attack breached the perimeter. A retry costs two mission minutes.';
}
function pointAttackDrone(event){
  const box=$('attackCanvas').getBoundingClientRect();
  flightInput.target={
    x:(event.clientX-box.left)*DeadboltAttack.width/box.width,
    y:(event.clientY-box.top)*DeadboltAttack.height/box.height
  };
}
$('attackCanvas').addEventListener('pointerdown',event=>{
  if(state.battle?.status!=='active')return;
  pointAttackDrone(event);
  $('attackCanvas').setPointerCapture(event.pointerId);
});
$('attackCanvas').addEventListener('pointermove',event=>{
  if(state.battle?.status!=='active'||(event.pointerType==='touch'&&!$('attackCanvas').hasPointerCapture(event.pointerId)))return;
  pointAttackDrone(event);
});
$('fireBtn').addEventListener('pointerdown',event=>{
  if(state.battle?.status!=='active')return;
  flightInput.heldFire=true;
  $('fireBtn').setPointerCapture(event.pointerId);
});
for(const event of ['pointerup','pointercancel','lostpointercapture']){
  $('fireBtn').addEventListener(event,()=>{flightInput.heldFire=false;});
}
$('fireBtn').addEventListener('click',event=>{
  if(event.detail===0&&state.battle?.status==='active')advanceBattle(.001,{fire:true});
});
$('dashBtn').addEventListener('click',()=>{flightInput.dash=true;});
$('autoFire').addEventListener('click',()=>{
  flightInput.autoFire=!flightInput.autoFire;
  $('autoFire').setAttribute('aria-pressed',String(flightInput.autoFire));
});
$('deployAttack').addEventListener('click',deployAttackDrone);
$('practiceAttack').addEventListener('click',startPractice);
$('endPractice').addEventListener('click',stopPractice);
$('aimAssist').addEventListener('change',event=>{
  state.aimAssist=event.target.checked;
  recordCheckpoints();
});
document.addEventListener('click',event=>{const item=event.target.closest('[data-item]');if(item){examineItem(item.dataset.item,[],true);return;}const object=event.target.closest('[data-object]');if(object){openObject(object.dataset.object);return;}const action=event.target.closest('[data-act]');if(action){act(action.dataset.act,action.dataset.value,action.dataset.index);return;}});
$('panelBody').addEventListener('scroll',updateItemScrollCue);
$('panelBody').addEventListener('load',updateItemScrollCue,true);
if(typeof ResizeObserver==='function')new ResizeObserver(updateItemScrollCue).observe($('panelBody'));
$('itemScrollCue').addEventListener('click',()=>{
  const body=$('panelBody');
  if(body.scrollHeight-body.clientHeight-body.scrollTop<=2)body.scrollTop=0;
  else body.scrollTop+=Math.max(40,body.clientHeight*.85);
  updateItemScrollCue();
});
panel.addEventListener('close',()=>{
  if(state.started&&!state.ended&&state.battle?.status!=='active'&&!panel.open&&!$('game').classList.contains('hidden')){
    renderCamera(rooms.find(room=>room.id===state.room));
  }
});
panel.addEventListener('submit',event=>{const form=event.target.closest('[data-form]');if(!form)return;event.preventDefault();const kind=form.dataset.form;if(kind==='life'){const values=['intake','scrub','vent'].map(name=>form.querySelector(`[name="${name}"]`).value.trim());solve(kind,values.join(','));}else solve(kind,form.querySelector('input').value);});
$('evidencePicker').addEventListener('change',event=>{const key=event.target.value;$('evidenceText').innerHTML=key&&state.found.includes(key)&&!itemUsed(key)?transcript(key):'';});
let missionLoad={completed:0,total:1,failed:0};
let briefingReceived=false, beginRequested=false, radioListeners;
function updateMissionLoad(){
  const {completed,total,failed}=missionLoad;
  const pending=completed<total;
  if(beginRequested&&!pending&&!orientationBlocked()){
    beginRequested=false;
    $('beginMission').disabled=false;
    start();
    return;
  }
  const percent=Math.floor(completed*100/total);
  $('missionLoading').hidden=!(briefingReceived&&(pending||failed));
  $('missionLoadingProgress').hidden=!pending;
  $('missionLoadingProgress').value=percent;
  $('missionLoadingStatus').textContent=pending?`Loading mission assets · ${percent}%`:'Some media will load during the mission.';
}
function receiveBriefing(){
  radioListeners?.abort();
  const track=DeadboltAudio.briefing();
  DeadboltBriefing.start(track);
  briefingReceived=!track;
  if(track){
    radioListeners=new AbortController();
    const received=()=>{briefingReceived=true;updateMissionLoad();};
    const replay=$('replayBriefing');
    track.addEventListener('ended',received,{once:true,signal:radioListeners.signal});
    track.addEventListener('playing',()=>{replay.textContent='Replay transmission';},{once:true,signal:radioListeners.signal});
    track.addEventListener('error',()=>{
      replay.textContent='Play transmission';
      received();
    },{once:true,signal:radioListeners.signal});
  }else $('replayBriefing').textContent='Play transmission';
  updateMissionLoad();
}
function openCommandBriefing(){
  show('briefing');
  $('briefingTitle').focus?.({preventScroll:true});
  receiveBriefing();
  const cameraImages=[rooms[0].art,...rooms.slice(1).map(room=>room.art),...Object.values(roomGates).map(gate=>gate.art)];
  if(rooms[1].art.includes('engineering-baked'))cameraImages.push('assets/engineering-baked-powered.webp','assets/engineering-baked-opening.webp');
  DeadboltPreload.start(cameraImages,progress=>{missionLoad=progress;updateMissionLoad();});
}
$('openBriefing').addEventListener('click',()=>{
  if(!$('preamble').classList.contains('hidden'))return;
  show('preamble');
  DeadboltAudio.unlock();
  DeadboltAudio.primeBriefing();
  DeadboltPreamble.play($('preamble'),reduced=>startCameraSnow(reduced,'preambleSnow'),openCommandBriefing);
});

$('replayBriefing').addEventListener('click',()=>{
  if(DeadboltAudio.isMuted())toggleSound();
  receiveBriefing();
});
$('revealBriefing').addEventListener('click',()=>DeadboltBriefing.showText());
function toggleSound(){
  if(DeadboltAudio.toggle(state.battle?.status==='active')){
    DeadboltBriefing.reveal();
    if(!$('briefing').classList.contains('hidden')){briefingReceived=true;updateMissionLoad();}
  }
  renderSoundButton();
}
$('soundToggle').addEventListener('click',toggleSound);
$('briefingSoundToggle').addEventListener('click',toggleSound);
$('panelSoundToggle').addEventListener('click',toggleSound);
document.addEventListener('pointerdown',()=>{
  if(orientationBlocked())return;
  DeadboltAudio.unlock();
  if(state.battle?.status==='active')DeadboltAudio.battlefield();
},{capture:true});
document.addEventListener('visibilitychange',()=>DeadboltAudio.background(document.hidden||orientationBlocked(),state.battle?.status==='active'&&!state.ended));
renderSoundButton();
$('loginForm').addEventListener('submit',event=>{
  event.preventDefault();
  if(missionLoad.completed>=missionLoad.total){start();return;}
  beginRequested=true;
  briefingReceived=true;
  $('beginMission').disabled=true;
  DeadboltBriefing.reveal();
  DeadboltAudio.screen('loading');
  updateMissionLoad();
});
$('openInventory').addEventListener('click',()=>openInventory());
$('openEvidence').addEventListener('click',()=>openInventory('clue'));
$('missionStatusBtn').addEventListener('click',()=>{
  if(!state.started||state.ended)return;
  setPanel('R-7 “BUCKET” / FIELD LOG','Mission status',
    '<dl class="compact-status-summary"><div><dt>Station status</dt><dd id="statusPower"></dd></div><div><dt>External threat</dt><dd id="statusThreat"></dd></div><div><dt>Drone operator</dt><dd id="statusOperator"></dd></div></dl><div class="checklist status-checklist"><ul id="statusChecklist" aria-label="Restoration checklist"></ul></div>','status');
  renderChecklist();
  $('panelTitle').focus?.();
});
$('clueTab').addEventListener('click',()=>openInventory('clue',true));
$('cargoTab').addEventListener('click',()=>openInventory('cargo',true));
$('libraryTabs').addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  event.preventDefault();
  openInventory(event.key==='Home'||(event.key!=='End'&&inventoryKind==='cargo')?'clue':'cargo',true);
});
$('defenseQuickAccess').addEventListener('click',()=>openObject('defense'));
$('toggleLabels').addEventListener('click',()=>{
  const enabled=$('room').dataset.labels!=='all';
  $('room').dataset.labels=enabled?'all':'';
  $('toggleLabels').setAttribute('aria-pressed',String(enabled));
});
$('endingReportDetails').addEventListener('click',()=>{
  if(!state.ended)return;
  const notes=[$('endingBody'),$('commandReceipt').parentElement,$('missionTiming')];
  const positions=notes.map(node=>[node,node.parentNode,node.nextSibling]);
  setPanel('UFN CENTRAL COMMAND','Mission report','','debrief');
  $('panelBody').append(...notes);
  $('panelTitle').focus?.();
  panel.addEventListener('close',()=>{
    for(const [node,parent,next] of positions)parent.insertBefore(node,next);
  },{once:true});
});
$('saveShareCard').addEventListener('click',()=>{
  if(preparedShareCard?.mission!==state||!preparedShareCard.file)return;
  shareNotice();
  DeadboltShare.saveCard(preparedShareCard.file.full);
});
$('shareMyResult').addEventListener('click',async()=>{
  const mission=state;
  if(!mission.ended)return;
  if(preparedShareCard?.mission!==mission||!preparedShareCard.file){prepareShareCard();return;}
  const button=$('shareMyResult');
  button.disabled=true;
  shareNotice();
  try{
    await DeadboltShare.shareCard(preparedShareCard.file);
  }catch{
    if(state===mission)shareNotice('Couldn’t share the result. Try Save PNG.');
  }finally{
    if(state===mission)button.disabled=false;
  }
});
$('restartBtn').addEventListener('click',restart);$('endingRestart').addEventListener('click',restart);$('closePanel').addEventListener('click',()=>panel.close());$('hintBtn').addEventListener('click',()=>hint());
$('leftRoom').addEventListener('click',()=>moveFromCamera('left'));$('rightRoom').addEventListener('click',()=>moveFromCamera('right'));$('battleRetry').addEventListener('click',retryBattle);$('battleReturn').addEventListener('click',returnFromBattle);
document.addEventListener('keydown',event=>{
  if(orientationBlocked()||panel.open||restartDialog.open||event.altKey||event.ctrlKey||event.metaKey)return;
  DeadboltAudio.unlock();
  const key=event.key.toLowerCase();
  if(state.battle?.status==='active'){
    const powerKey={1:'shields',2:'balanced',3:'battery'}[key];
    if(powerKey){event.preventDefault();setBattlePower(powerKey);return;}
    if(key==='shift'){if(!event.repeat)flightInput.dash=true;return;}
    if(key===' '&&event.target?.tagName==='BUTTON')return;
    if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright',' ','f'].includes(key)){
      event.preventDefault();
      if(key!==' '&&key!=='f')flightInput.target=null;
      flightInput.keys.add(key);
    }
    return;
  }
  if(key==='arrowleft'&&!$('game').classList.contains('hidden')){event.preventDefault();moveFromCamera('left');}
  if(key==='arrowright'&&!$('game').classList.contains('hidden')){event.preventDefault();moveFromCamera('right');}
});
document.addEventListener('keyup',event=>flightInput.keys.delete(event.key.toLowerCase()));
if(typeof window!=='undefined')window.addEventListener('blur',()=>{
  flightInput.keys.clear();
  flightInput.heldFire=false;
});
const portraitViewport=typeof matchMedia==='function'?matchMedia('(orientation: portrait)'):null;
let portraitSince=null;
function orientationBlocked(){return portraitViewport?.matches===true;}
function updateOrientation(){
  const notice=$('orientationNotice');
  if(orientationBlocked()){
    portraitSince??=Date.now();
    resetFlightInput();
    DeadboltAudio.background(true,false);
    if(!notice.open)notice.showModal();
  }else if(portraitSince!==null){
    if(state.started&&!state.ended){
      const paused=Date.now()-Math.max(state.startedAt,portraitSince);
      state.startedAt+=paused;
      state.deadline+=paused;
    }
    portraitSince=null;
    if(notice.open)notice.close();
    if(!document.hidden)DeadboltAudio.background(false,state.battle?.status==='active'&&!state.ended);
    updateMissionLoad();
    tick();
  }
}
portraitViewport?.addEventListener('change',updateOrientation);
$('orientationNotice').addEventListener('cancel',event=>event.preventDefault());
show('intro');
updateOrientation();
setInterval(tick,180);
if(typeof requestAnimationFrame==='function')requestAnimationFrame(battleFrame);
