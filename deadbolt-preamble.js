/* Play the story intertitle before opening Central Command. */
const DeadboltPreamble=(()=>{
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

  async function play(screen,staticBurst,complete){
    const paragraphs=[...screen.querySelectorAll('[data-story]')];
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    screen.dataset.phase='entering';
    for(const paragraph of paragraphs)paragraph.textContent='';
    screen.focus({preventScroll:true});
    DeadboltAudio.cue('storyOpen');
    await wait(reduced?80:540);
    screen.dataset.phase='typing';
    for(const paragraph of paragraphs){
      const words=paragraph.dataset.story.split(' ');
      paragraph.classList.add('typing');
      for(const word of words){
        paragraph.textContent+=(paragraph.textContent?' ':'')+word;
        DeadboltAudio.cue('storyKey');
        await wait(155);
      }
      paragraph.classList.remove('typing');
      const finalLine=paragraph===paragraphs.at(-1);
      if(finalLine){
        screen.dataset.phase='reveal';
        DeadboltAudio.cue('storyReveal');
      }
      await wait(finalLine?2000:1350);
    }
    screen.dataset.phase='static';
    staticBurst(reduced);
    await wait(reduced?380:620);
    complete();
  }

  return {play};
})();
