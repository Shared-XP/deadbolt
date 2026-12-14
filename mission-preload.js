/* Warm the same assets the mission actually requests, without delaying the radio. */
const DeadboltPreload=(()=>{
  const models=['service-tag','badge','power-cell','polarising-lens','override-key','cartridge-closed-model','cartridge-open-model'];
  const images=[
    'camera-bay-grate-closed.webp','camera-bay-locker-open.webp','camera-bay-locker-empty.webp',
    'shuttle-bay-model-clamps-free.webp','shuttle-bay-model-launch-ready.webp',
    'station-props.webp','operations-sensors.webp','operations-comms.webp','operations-route-clear.webp',
    'defense-armed.webp','defense-route-clear.webp','ufn-shuttle-departure.webp',
    'ufn-shuttle-escape.webp','ending-signal-lost.webp','deadbolt-perimeter.webp','deadbolt-orbital-wide.webp',
    ...['ufn-attack-drone','scout-fleet','raider-fleet','bomber-fleet','decoy-fleet'].map(name=>`ships/${name}.webp`),
    ...['paper','sticky','official','metal'].map(name=>`documents/${name}.webp`),
    ...['inspect','badge','cell','lens','key'].map(name=>`cursors/${name}.png`),
    ...['service-tag-sealed','chart-obscured','chart-revealed',...models.slice(1)].map(name=>`items/${name}.webp`),
    ...['locker-locked','locker-open','locker-empty','reactor-empty','reactor-installed','reactor-online',
      'shuttle-locked','shuttle-keyed','shuttle-clamps-free','shuttle-tunnel-open','cipher-wheel'].map(name=>`mechanisms/${name}.webp`)
  ].map(file=>`assets/${file}`);
  let ready;
  function loadImage(url){
    return new Promise((resolve,reject)=>{
      const image=new Image();
      image.onload=resolve;
      image.onerror=reject;
      image.src=url;
    });
  }
  function loadAudio(media){
    return new Promise((resolve,reject)=>{
      if(media.readyState>=4){resolve();return;}
      if(media.error){reject(media.error);return;}
      media.addEventListener('canplaythrough',resolve,{once:true});
      media.addEventListener('error',reject,{once:true});
    });
  }
  async function download(url){
    const response=await fetch(url,{signal:AbortSignal.timeout(18000)});
    if(!response.ok)throw new Error(`Could not load ${url}`);
    await response.arrayBuffer();
  }
  async function withTimeout(load){
    let timer;
    try{
      await Promise.race([Promise.resolve().then(load),new Promise((_,reject)=>{
        timer=setTimeout(reject,18000);
      })]);
      return true;
    }catch{return false;}
    finally{clearTimeout(timer);}
  }
  function start(cameraImages,onProgress){
    if(ready)return ready;
    const queue=[...new Set([...cameraImages,...images])].map(url=>()=>loadImage(url));
    queue.splice(cameraImages.length,0,...DeadboltAudio.prepareMission().map(media=>()=>loadAudio(media)));
    if(location.protocol!=='file:')queue.push(()=>download('vendor/model-viewer.min.js'),...models.map(name=>()=>download(`assets/items/${name}.glb`)));
    const total=queue.length;
    let completed=0,failed=0;
    onProgress({completed,total,failed});
    const deadline=Date.now()+75000;
    async function worker(){
      while(queue.length){
        const load=queue.shift();
        if(Date.now()>=deadline||!await withTimeout(load))failed++;
        onProgress({completed:++completed,total,failed});
      }
    }
    ready=Promise.all(Array.from({length:5},worker));
    return ready;
  }
  return {start};
})();
