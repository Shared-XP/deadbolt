/* The visual terminal uses the recording's playhead as its only clock. */
const DeadboltBriefing=(()=>{
  let animation=0, active=null;
  const id=name=>document.getElementById(name);
  let page=0,pages=[];
  function displayPage(index){
    if(!pages.length)return;
    page=Math.max(0,Math.min(index,pages.length-1));
    const present=pages[page];
    for(const transcript of [id('briefingMessage'),active?.copy]){
      transcript?.querySelectorAll('p').forEach((paragraph,i)=>{paragraph.hidden=!present.includes(i);});
    }
    id('briefingPageNumber').textContent=`${page+1} / ${pages.length}`;
    id('briefingPrev').disabled=page===0;
    id('briefingNext').disabled=page===pages.length-1;
  }
  function fitTranscript(){
    const pager=id('briefingPages');
    if(!pager)return;
    const original=id('briefingMessage');
    const surface=original.parentElement;
    if(!surface.clientHeight)return;
    const paragraphs=[...original.querySelectorAll('p')];
    const anchor=pages[page]?.[0]||0;
    for(const paragraph of paragraphs)paragraph.hidden=false;
    pager.hidden=true;
    const heights=paragraphs.map(paragraph=>{
      const style=getComputedStyle(paragraph);
      return Math.ceil(paragraph.getBoundingClientRect().height+parseFloat(style.marginTop)+parseFloat(style.marginBottom));
    });
    if(heights.reduce((total,height)=>total+height,0)<=surface.clientHeight-2){
      pages=[heights.map((_,i)=>i)];
    }else{
      pager.hidden=false;
      const capacity=surface.clientHeight-2;
      pages=[[]];
      let used=0;
      heights.forEach((height,i)=>{
        if(used+height>capacity&&pages.at(-1).length){pages.push([]);used=0;}
        pages.at(-1).push(i);
        used+=height;
      });
    }
    displayPage(pages.findIndex(group=>group.includes(anchor)));
  }
  function changePage(direction){
    showText();
    displayPage(page+direction);
  }
  function showText(){
    if(!active?.copy)return;
    active.copy.remove();
    active.copy=null;
    active.original.classList.remove('typing-source');
    id('revealBriefing').hidden=true;
  }
  function reveal(){
    if(animation){cancelAnimationFrame(animation);animation=0;}
    if(!active)return;
    showText();
    active.track.removeEventListener('ended',reveal);
    active.track.removeEventListener('error',reveal);
    for(const bar of active.bars)bar.style.transform='scaleY(.07)';
    id('briefingStatus').textContent='TRANSMISSION RECEIVED';
    active=null;
  }
  function countAt(seconds){
    if(seconds<briefingCues[0][0])return 0;
    for(let i=1;i<briefingCues.length;i++){
      const [end,last]=briefingCues[i];
      if(seconds>end)continue;
      const [start,first]=briefingCues[i-1];
      return Math.floor(first+(last-first)*(seconds-start)/Math.max(.001,end-start));
    }
    return briefingCues.at(-1)[1];
  }
  function frame(){
    if(!active)return;
    const {track,nodes,caret}=active;
    if(track.ended||track.error){reveal();return;}
    const sample=Math.floor(track.currentTime*24);
    if(sample!==active.sample){
      active.sample=sample;
      active.bars.forEach((bar,i)=>{
        const history=briefingEnvelope[Math.max(0,sample-(23-i)*2)]||0;
        bar.style.transform=`scaleY(${Math.max(.07,history/100)})`;
      });
    }
    const count=countAt(track.currentTime);
    if(active.copy&&count!==active.last){
      active.last=count;
      let cursor=null;
      let paragraphIndex=0;
      for(const {node,offset,text,index} of nodes){
        const len=Math.max(0,Math.min(text.length,count-offset));
        node.data=text.slice(0,len);
        if(count>=offset){cursor=node;paragraphIndex=index;}
      }
      if(cursor)cursor.after(caret);
      else nodes[0].node.before(caret);
      const spokenPage=pages.findIndex(group=>group.includes(paragraphIndex));
      if(spokenPage>=0&&spokenPage!==page)displayPage(spokenPage);
    }
    animation=requestAnimationFrame(frame);
  }
  function start(track){
    reveal();
    id('briefing').dataset.pane='';
    const toggle=id('briefingView');
    if(toggle){toggle.textContent='Radar';toggle.setAttribute('aria-expanded','false');}
    page=0;
    pages=[];
    fitTranscript();
    const signal=id('briefingSignal');
    signal.innerHTML='<i></i>'.repeat(24);
    if(!track||window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)return;
    const original=id('briefingMessage');
    const copy=original.cloneNode(true);
    copy.removeAttribute('id');
    copy.setAttribute('aria-hidden','true');
    copy.classList.add('typing-copy');
    const nodes=[];
    let offset=0;
    for(const [index,paragraph] of [...copy.querySelectorAll('p')].entries()){
      const walker=document.createTreeWalker(paragraph,NodeFilter.SHOW_TEXT);
      while(walker.nextNode()){
        const node=walker.currentNode;
        nodes.push({node,offset,text:node.data,index});
        offset+=node.data.length;
        node.data='';
      }
      offset++;
    }
    const caret=document.createElement('span');
    caret.className='terminal-caret';
    caret.textContent='▌';
    nodes[0].node.before(caret);
    original.after(copy);
    original.classList.add('typing-source');
    id('revealBriefing').hidden=false;
    id('briefingStatus').textContent='RECEIVING TRANSMISSION';
    active={track,original,copy,nodes,caret,last:-1,sample:-1,bars:[...signal.children]};
    track.addEventListener('ended',reveal);
    track.addEventListener('error',reveal);
    frame();
  }
  if(typeof ResizeObserver==='function'&&id('briefingPages')){
    const original=id('briefingMessage');
    new ResizeObserver(fitTranscript).observe(original.parentElement);
    id('briefingPrev').addEventListener('click',()=>changePage(-1));
    id('briefingNext').addEventListener('click',()=>changePage(1));
    id('briefingView').addEventListener('click',()=>{
      const root=id('briefing');
      const radar=root.dataset.pane!=='radar';
      root.dataset.pane=radar?'radar':'';
      id('briefingView').textContent=radar?'Message':'Radar';
      id('briefingView').setAttribute('aria-expanded',String(radar));
    });
  }
  return {start,reveal,showText};
})();
