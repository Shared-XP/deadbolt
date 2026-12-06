/* Play the story intertitle before opening Central Command. */
const DeadboltPreamble=(()=>{
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

  async function play(screen,staticBurst,complete){
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    screen.dataset.phase='entering';
    const lines=[...screen.querySelectorAll('[data-story]')].map(paragraph=>{
      const text=document.createElement('span');
      text.className='story-text';
      // Lay out the complete text before revealing letters so its line breaks stay fixed.
      const glyphs=[...paragraph.dataset.story].map(character=>{
        const glyph=document.createElement('span');
        glyph.className='story-glyph';
        glyph.textContent=character;
        return glyph;
      });
      text.append(...glyphs);
      paragraph.replaceChildren(text);
      return {paragraph,glyphs};
    });
    const fontReady=document.fonts.load('900 24px "UFN Orbitron"').catch(()=>{});
    screen.focus({preventScroll:true});
    Promise.resolve(DeadboltAudio.unlock()).then(()=>{
      if(screen.dataset.phase==='entering')DeadboltAudio.cue('storyOpen');
    });
    await wait(reduced?350:1350);
    screen.dataset.phase='booting';
    DeadboltAudio.cue('connect');
    await Promise.all([wait(reduced?300:760),fontReady]);
    screen.dataset.phase='typing';
    for(const [lineIndex,{paragraph,glyphs}] of lines.entries()){
      const finalLine=lineIndex===lines.length-1;
      paragraph.classList.add('typing');
      for(const [index,glyph] of glyphs.entries()){
        const character=glyph.textContent;
        const closingDot=character==='.'&&index===glyphs.length-1;
        glyphs[index-1]?.classList.remove('story-current');
        glyph.classList.add('revealed','story-current');
        if(closingDot)glyph.classList.add('story-beat');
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
    await wait(1000);
    complete();
  }

  return {play};
})();
