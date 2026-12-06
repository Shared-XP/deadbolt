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
    await wait(reduced?650:1800);
    screen.dataset.phase='typing';
    for(const paragraph of paragraphs){
      const finalLine=paragraph===paragraphs.at(-1);
      const text=paragraph.firstElementChild;
      paragraph.classList.add('typing');
      for(const character of paragraph.dataset.story){
        text.textContent+=character;
        DeadboltAudio.cue('storyKey');
        await wait(character==='.'?165:finalLine?88:64);
      }
      paragraph.classList.remove('typing');
      if(finalLine){
        screen.dataset.phase='reveal';
        DeadboltAudio.cue('storyReveal');
      }
      await wait(finalLine?2850:2050);
    }
    screen.dataset.phase='static';
    staticBurst(reduced);
    await wait(reduced?380:620);
    complete();
  }

  return {play};
})();
