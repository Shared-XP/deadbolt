/* Play the story intertitle before opening Central Command. */
const DeadboltPreamble=(()=>{
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

  async function play(screen,staticBurst,complete){
    const paragraphs=[...screen.querySelectorAll('[data-story]')];
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    screen.dataset.phase='entering';
    for(const paragraph of paragraphs){
      const text=document.createElement('span');
      text.className='story-text';
      paragraph.replaceChildren(text);
    }
    screen.focus({preventScroll:true});
    Promise.resolve(DeadboltAudio.unlock()).then(()=>{
      if(screen.dataset.phase==='entering')DeadboltAudio.cue('storyOpen');
    });
    await wait(reduced?350:1350);
    screen.dataset.phase='booting';
    DeadboltAudio.cue('connect');
    await wait(reduced?300:760);
    screen.dataset.phase='typing';
    for(const paragraph of paragraphs){
      const finalLine=paragraph===paragraphs.at(-1);
      const text=paragraph.firstElementChild;
      paragraph.classList.add('typing');
      const characters=[...paragraph.dataset.story];
      for(const [index,character] of characters.entries()){
        const closingDot=character==='.'&&index===characters.length-1;
        if(closingDot){
          const beat=document.createElement('span');
          beat.className='story-beat';
          beat.textContent=character;
          text.append(beat);
        }else text.textContent+=character;
        DeadboltAudio.cue('storyKey');
        if(!closingDot)await wait(character==='.'?165:finalLine?120:64);
      }
      paragraph.classList.remove('typing');
      if(finalLine){
        screen.dataset.phase='reveal';
        DeadboltAudio.cue('storyReveal');
      }
      await wait(3000);
    }
    screen.dataset.phase='static';
    staticBurst(reduced);
    await wait(reduced?380:620);
    complete();
  }

  return {play};
})();
