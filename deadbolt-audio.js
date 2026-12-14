/* Local soundtrack, radio playback and short interactive cues. */
const DeadboltAudio=(()=>{
  const key='deadbolt-muted';
  let muted=localStorage.getItem(key)==='1';
  let context,master,noiseBuffer,radio,music,ambience,cameraNoise;
  let scene='intro';
  let alarm,alarmStage=0,alarmPriming=false,alarmPrimed=false,backgrounded=false;
  let radioResumable=false;
  const voices={
    storyOpen:[{from:112,to:44,duration:1.39,gain:.24,type:'triangle'},{noise:true,frequency:450,duration:.61,gain:.16,low:true}],
    storyKey:[{noise:true,frequency:2100,duration:.042,gain:.13},{from:420,to:190,duration:.025,gain:.041,type:'triangle'}],
    storyReveal:[{from:108,to:45,duration:.7,gain:.22,type:'triangle'},{noise:true,frequency:325,duration:.2,gain:.09,low:true}],
    connect:[{from:340,to:540,duration:.12,gain:.13},{from:760,to:910,duration:.13,gain:.11,delay:.10}],
    inspect:[{from:510,to:370,duration:.075,gain:.06}],
    grab:[{from:170,to:260,duration:.12,gain:.12},{noise:true,frequency:1800,duration:.075,gain:.06,delay:.04}],
    wheel:[{noise:true,frequency:2100,duration:.032,gain:.052}],
    click:[{from:320,to:215,duration:.064,gain:.10},{noise:true,frequency:1200,duration:.045,gain:.065}],
    save:[{from:560,to:680,duration:.086,gain:.09},{from:810,to:980,duration:.13,gain:.075,delay:.07}],
    success:[{from:493,to:530,duration:.13,gain:.11},{from:659,to:710,duration:.18,gain:.10,delay:.08},{from:880,to:930,duration:.22,gain:.08,delay:.17}],
    error:[{from:232,to:145,duration:.19,gain:.13,type:'triangle'}],
    shift:[{from:430,to:720,duration:.085,gain:.10},{from:540,to:810,duration:.10,gain:.07,delay:.052}],
    fire:[{from:1240,to:185,duration:.13,gain:.17,type:'sawtooth'},{noise:true,frequency:2800,duration:.065,gain:.13}],
    hostile:[{from:515,to:205,duration:.18,gain:.075,type:'triangle'}],
    explosion:[{from:105,to:24,duration:.54,gain:.23},{noise:true,frequency:610,duration:.51,gain:.27,low:true}],
    selfDestructBlast:[
      {from:96,to:32,duration:.91,gain:.28,type:'triangle'},
      {noise:true,frequency:630,duration:.9,gain:.26,low:true}
    ],
    impact:[{from:98,to:39,duration:.21,gain:.20},{noise:true,frequency:350,duration:.18,gain:.23,low:true}],
    dodge:[{from:205,to:920,duration:.22,gain:.13,type:'triangle'},{noise:true,frequency:1300,duration:.22,gain:.11}],
    pickup:[{from:660,to:1050,duration:.12,gain:.12},{from:1040,to:1550,duration:.16,gain:.10,delay:.09}]
  };
  function unlock(){
    if(muted)return;
    primeAlarm();
    playAmbience();
    const AudioContext=globalThis.AudioContext||globalThis.webkitAudioContext;
    if(!AudioContext)return;
    if(!context){
      context=new AudioContext();
      master=context.createGain();
      master.gain.value=.65;
      const limiter=context.createDynamicsCompressor();
      limiter.threshold.value=-15;
      master.connect(limiter).connect(context.destination);
      noiseBuffer=context.createBuffer(1,context.sampleRate,context.sampleRate);
      const buffer=noiseBuffer.getChannelData(0);
      for(let i=0;i<buffer.length;i++)buffer[i]=Math.random()*2-1;
    }
    if(context.state!=='running'&&context.state!=='closed')return context.resume().catch(()=>{});
  }
  function cue(name){
    if(muted||!context||context.state!=='running'||!voices[name])return;
    for(const sound of voices[name]){
      const start=context.currentTime+.008+(sound.delay||0);
      const end=start+sound.duration;
      const gain=context.createGain();
      gain.gain.setValueAtTime(.0001,start);
      gain.gain.exponentialRampToValueAtTime(sound.gain,start+.008);
      gain.gain.exponentialRampToValueAtTime(.0001,end);
      gain.connect(master);
      let source;
      if(sound.noise){
        source=context.createBufferSource();
        source.buffer=noiseBuffer;
        const filter=context.createBiquadFilter();
        filter.type=sound.low?'lowpass':'bandpass';
        filter.frequency.value=sound.frequency;
        source.connect(filter).connect(gain);
      }else{
        source=context.createOscillator();
        source.type=sound.type||'sine';
        source.frequency.setValueAtTime(sound.from,start);
        source.frequency.exponentialRampToValueAtTime(sound.to,end);
        source.connect(gain);
      }
      if(sound.noise)source.start(start,Math.random()*.25);
      else source.start(start);
      source.stop(end+.015);
    }
  }
  function cameraStatic(active){
    if(cameraNoise){
      const {source,gain}=cameraNoise;
      const now=context.currentTime;
      gain.gain.setValueAtTime(1,now);
      gain.gain.linearRampToValueAtTime(0,now+.035);
      source.stop(now+.04);
      cameraNoise=null;
    }
    if(!active||muted||document.hidden||context?.state!=='running')return;
    const now=context.currentTime;
    const source=context.createBufferSource();
    source.buffer=noiseBuffer;
    source.loop=true;
    const highpass=context.createBiquadFilter();
    highpass.type='highpass';
    highpass.frequency.value=560;
    const lowpass=context.createBiquadFilter();
    lowpass.type='lowpass';
    lowpass.frequency.setValueAtTime(7200,now);
    lowpass.frequency.exponentialRampToValueAtTime(4300,now+.24);
    const gain=context.createGain();
    gain.gain.setValueAtTime(0,now);
    gain.gain.linearRampToValueAtTime(.27,now+.014);
    gain.gain.exponentialRampToValueAtTime(.07,now+.18);
    gain.gain.linearRampToValueAtTime(.13,now+.23);
    gain.gain.exponentialRampToValueAtTime(.062,now+.42);
    const release=context.createGain();
    source.connect(highpass).connect(lowpass).connect(gain).connect(release).connect(master);
    source.start(now,Math.random()*.75);
    cameraNoise={source,gain:release};
  }
  function track(file,volume,loop=false){
    const media=new Audio('assets/audio/'+file);
    media.preload='auto';
    media.muted=muted;
    media.volume=volume;
    media.loop=loop;
    return media;
  }
  const alarmMix=[null,[.18,1],[.23,1.18],[.28,1.42]];
  function alarmTrack(){
    return alarm??=track('deadbolt-evacuation-alarm.mp3',.18,true);
  }
  function primeAlarm(){
    if(alarmPrimed||alarmPriming||!globalThis.navigator?.userActivation?.isActive)return;
    const media=alarmTrack();
    alarmPriming=true;
    media.muted=true;
    media.play().then(()=>{alarmPrimed=true;}).catch(()=>{}).finally(()=>{
      stop(media);
      media.muted=muted;
      alarmPriming=false;
      syncAlarm();
    });
  }
  function syncAlarm(){
    if(alarmPriming)return;
    const mix=alarmMix[alarmStage];
    if(!mix||muted||backgrounded||document.hidden){
      stop(alarm,!mix);
      return;
    }
    const media=alarmTrack();
    media.muted=false;
    [media.volume,media.playbackRate]=mix;
    if(media.paused)media.play().then(()=>{alarmPrimed=true;}).catch(()=>{});
  }
  function emergency(left){
    const stage=left<=0?0:left<=15_000?3:left<=60_000?2:1;
    if(stage===alarmStage)return;
    alarmStage=stage;
    syncAlarm();
  }
  function briefing(){
    unlock();
    if(muted||scene!=='briefing')return;
    radio??=track('central-command-crew.mp3?v=crew-take-1',.85);
    radio.muted=muted;
    radio.currentTime=0;
    radioResumable=true;
    radio.onended=()=>{radioResumable=false;};
    radio.play().catch(()=>{
      if(scene!=='briefing')return;
      radioResumable=false;
      radio.dispatchEvent(new Event('error'));
    });
    return radio;
  }
  function resumeBriefing(){
    if(scene==='briefing'&&radioResumable&&radio.paused&&!radio.ended)radio.play().catch(()=>{});
  }
  function primeBriefing(){
    if(muted)return;
    radio??=track('central-command-crew.mp3?v=crew-take-1',.85);
    radio.muted=true;
    radio.play().then(()=>{
      if(!radioResumable)stop(radio);
    }).catch(()=>{}).finally(()=>{radio.muted=muted;});
  }
  function prepareBattle(){if(!muted)music??=track('attack-score.wav',.37,true);}
  function prepareMission(){
    if(muted)return [];
    prepareBattle();
    ambience??=track('station-ambience.ogg',.18,true);
    return [ambience,music];
  }
  function playAmbience(){
    if((scene!=='game'&&scene!=='preamble')||muted||document.hidden)return;
    ambience??=track('station-ambience.ogg',.18,true);
    ambience.volume=scene==='preamble'?.30:.18;
    if(ambience.paused)ambience.play().catch(()=>{});
  }
  function battlefield(){
    unlock();
    prepareBattle();
    if(!muted&&!document.hidden&&music?.paused)music.play().catch(()=>{});
  }
  function stop(media,reset=true){
    if(!media)return;
    media.pause();
    if(reset)media.currentTime=0;
  }
  function screen(next){
    scene=next;
    if(next!=='game'&&next!=='battle')alarmStage=0;
    syncAlarm();
    if(next!=='briefing'){
      radioResumable=false;
      stop(radio);
    }
    if(next!=='battle')stop(music);
    if(next==='game'||next==='preamble')playAmbience();
    else stop(ambience,next==='intro'||next==='ending'||next==='briefing');
  }
  function battleEnded(){stop(music);}
  function toggle(battleActive){
    muted=!muted;
    localStorage.setItem(key,muted?'1':'0');
    if(radio)radio.muted=muted;
    if(music)music.muted=muted;
    if(ambience)ambience.muted=muted;
    if(master)master.gain.setValueAtTime(muted?0:.65,context.currentTime);
    if(muted){
      cameraStatic(false);
      stop(radio,false);
      stop(music,false);
      stop(ambience,false);
    }else{
      unlock();
      resumeBriefing();
      if(scene==='battle'&&battleActive)battlefield();
      cue('connect');
    }
    syncAlarm();
    return muted;
  }
  function background(hidden,battleActive){
    backgrounded=hidden;
    syncAlarm();
    if(hidden){
      cameraStatic(false);
      stop(music,false);
      stop(radio,false);
      stop(ambience,false);
    }else if(!muted){
      playAmbience();
      if(scene==='battle'&&battleActive)battlefield();
      resumeBriefing();
    }
  }
  return {unlock,cue,cameraStatic,screen,briefing,primeBriefing,prepareBattle,prepareMission,battlefield,battleEnded,toggle,background,emergency,isMuted:()=>muted};
})();
