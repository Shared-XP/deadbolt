/* Draw the downloadable mission report using the game's own artwork. */
const DeadboltShare=(()=>{
  const size=1080;
  const shareSize=810;
  const heading='"UFN Orbitron", Arial, sans-serif';
  const data='"UFN Rajdhani", Arial, sans-serif';
  const mono='"UFN Roboto Mono", Consolas, monospace';

  function loadImage(url){
    return new Promise((resolve,reject)=>{
      const image=new Image();
      image.onload=()=>resolve(image);
      image.onerror=()=>reject(new Error('Share card artwork unavailable'));
      image.src=url;
    });
  }

  function cover(context,image,x,y,width,height){
    const scale=Math.max(width/image.naturalWidth,height/image.naturalHeight);
    const sourceWidth=width/scale;
    const sourceHeight=height/scale;
    context.drawImage(image,(image.naturalWidth-sourceWidth)/2,(image.naturalHeight-sourceHeight)*.44,
      sourceWidth,sourceHeight,x,y,width,height);
  }

  async function pngFile(canvas,name){
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob)throw new Error('Share card export failed');
    return new File([blob],name,{type:'image/png'});
  }

  async function createCard({won,callsign,actualTime,adjustedTime,hintsUsed,artwork}){
    const fonts=document.fonts?Promise.allSettled([
      document.fonts.load(`800 46px ${heading}`),
      document.fonts.load(`600 37px ${data}`),
      document.fonts.load(`600 20px ${mono}`)
    ]):undefined;
    const [art,logo]=await Promise.all([loadImage(artwork),loadImage('ufn-logo.webp'),fonts]);
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    const context=canvas.getContext('2d');
    if(!context)throw new Error('Share card canvas unavailable');

    const accent=won?'#b4f4a6':'#ffad94';
    const cream='#e7f2e6';
    const dim='#abc4af';
    const line='#66836d';
    const text=(value,x,y,color,font,maxWidth)=>{
      context.fillStyle=color;
      context.font=font;
      if(maxWidth)context.fillText(value,x,y,maxWidth);
      else context.fillText(value,x,y);
    };
    const divider=y=>{
      context.fillStyle='#75967c73';
      context.fillRect(54,y,972,2);
    };

    const base=context.createRadialGradient(945,57,25,945,57,1120);
    base.addColorStop(0,won?'#1d382b':'#3b2820');
    base.addColorStop(1,'#081411');
    context.fillStyle=base;
    context.fillRect(0,0,size,size);
    context.strokeStyle=line;
    context.strokeRect(22.5,22.5,1035,1035);
    context.fillStyle='#07150e';
    context.fillRect(54,48,86,86);
    context.strokeRect(54.5,48.5,85,85);
    context.drawImage(logo,62,56,70,70);
    text('UNITED FEDERATED NAVY / MISSION REPORT',164,79,dim,`600 20px ${mono}`);
    text('OPERATION DEADBOLT',164,127,cream,`800 43px ${heading}`,862);
    divider(155);

    cover(context,art,54,175,972,495);
    const shade=context.createLinearGradient(0,550,0,670);
    shade.addColorStop(0,'#020a0800');
    shade.addColorStop(1,'#020a08cf');
    context.fillStyle=shade;
    context.fillRect(54,550,972,120);
    context.fillStyle='#0207052b';
    for(let y=176;y<670;y+=5)context.fillRect(54,y,972,1);
    context.strokeStyle=line;
    context.strokeRect(54.5,175.5,971,494);
    text(won?'EXTERIOR CAMERA / SHUTTLE CLEAR':'EXTERIOR CAMERA / FINAL FRAME',72,647,cream,`600 16px ${mono}`);

    text('MISSION OUTCOME',54,710,dim,`600 18px ${mono}`);
    text(won?'ESCAPED':'SHUTTLE LOST',54,794,accent,`800 67px ${heading}`,695);
    const classification=won?'EXTRACTION CONFIRMED':'EXTRACTION FAILED';
    context.font=`600 19px ${mono}`;
    const tagWidth=Math.ceil(context.measureText(classification).width)+28;
    context.strokeStyle=accent;
    context.strokeRect(1026-tagWidth+.5,750.5,tagWidth-1,39);
    text(classification,1026-tagWidth+14,777,accent,`600 19px ${mono}`);
    divider(826);

    const stats=[['OPERATOR CALLSIGN',callsign],[won?'ESCAPE TIME':'TIME PLAYED',actualTime],
      ['ADJUSTED TIME',adjustedTime],['HINTS USED',String(hintsUsed)]];
    const statWidth=972/stats.length;
    for(const [index,[label,value]] of stats.entries()){
      const left=54+index*statWidth;
      if(index){
        context.fillStyle='#75967c73';
        context.fillRect(left,850,2,75);
      }
      const x=left+(index?22:0);
      text(label,x,870,dim,`600 18px ${mono}`);
      text(value,x,917,index?accent:cream,`600 43px ${data}`,statWidth-40);
    }
    divider(950);
    text('UFN DEADBOLT / SECURITY STATION N-7',54,995,dim,`600 19px ${mono}`);
    context.textAlign='right';
    text('A UFN SPACE ADVENTURE',1026,995,dim,`600 19px ${mono}`);

    const filenameCallsign=callsign.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
    const name=`operation-deadbolt${filenameCallsign?`-${filenameCallsign}`:''}-${won?'escaped':'shuttle-lost'}.png`;
    const shareCanvas=document.createElement('canvas');
    shareCanvas.width=shareCanvas.height=shareSize;
    const shareContext=shareCanvas.getContext('2d');
    shareContext.imageSmoothingQuality='high';
    shareContext.drawImage(canvas,0,0,shareSize,shareSize);
    const [full,medium]=await Promise.all([pngFile(canvas,name),pngFile(shareCanvas,name)]);
    return {full,medium};
  }

  function saveCard(file){
    const url=URL.createObjectURL(file);
    const link=document.createElement('a');
    link.href=url;
    link.download=file.name;
    link.hidden=true;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }

  async function shareCard({full,medium}){
    const files=[medium];
    if(typeof navigator.share==='function'&&navigator.canShare?.({files})){
      try{
        await navigator.share({title:'Operation Deadbolt',files});
        return 'shared';
      }catch(error){
        if(error.name==='AbortError')return 'cancelled';
      }
    }
    saveCard(full);
    return 'saved';
  }

  return {createCard,shareCard,saveCard};
})();
