/* UFN Attack Drone flight simulation and canvas renderer. */
const DeadboltAttack=(()=>{
  const width=960, height=480, perimeter=42;
  const craft={
    scout:{size:54,speed:155,hp:1,damage:1,weave:22,fire:0},
    raider:{size:62,speed:125,hp:2,damage:2,weave:43,fire:2.4},
    bomber:{size:82,speed:92,hp:3,damage:3,weave:13,fire:3.0},
    decoy:{size:59,speed:138,hp:1,damage:0,weave:4,fire:0}
  };
  const bounds=(value,min,max)=>Math.min(max,Math.max(min,value));
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  function create(){
    return {
      version:2,status:'ready',powerMode:'balanced',timeSinceImpact:0,
      wave:0,elapsed:-1.8,time:0,spawnIndex:0,nextId:0,shields:6,energy:6,
      kills:0,score:0,chain:0,cooldown:0,dashCooldown:0,invulnerable:0,
      drone:{x:150,y:height/2},enemies:[],shots:[],bolts:[],drops:[],effects:[],
      message:'Launch the UFN Attack Drone to defend UFN Deadbolt.'
    };
  }
  function hit(b,damage,message,cue){
    cue('impact');
    b.shields=Math.max(0,b.shields-damage);
    b.chain=0;
    b.timeSinceImpact=0;
    b.invulnerable=.7;
    b.message=message;
  }
  function fire(b,cue,assisted){
    if(b.energy<.55||b.cooldown>0)return;
    cue('fire');
    b.energy-=.55;
    b.cooldown=.18;
    const drone=b.drone;
    const closest=b.enemies
      .filter(enemy=>enemy.type!=='decoy'&&enemy.x>drone.x&&Math.abs(enemy.y-drone.y)<(assisted?116:44))
      .sort((a,c)=>distance(drone,a)-distance(drone,c))[0];
    let vy=0;
    if(closest){
      const offset=closest.y-drone.y;
      vy=assisted?bounds(offset*640/Math.max(95,closest.x-drone.x-33),-250,250):bounds(offset*3,-105,105);
      if(assisted&&b.enemies.some(enemy=>enemy.type==='decoy'&&enemy.x>drone.x&&enemy.x<closest.x&&Math.abs(enemy.y-drone.y-vy*(enemy.x-drone.x)/640)<30))vy=0;
    }
    b.shots.push({x:drone.x+33,y:drone.y,vx:640,vy});
  }
  function step(b,dt,input,plan,power,cue=()=>{}){
    if(b.status!=='active')return;
    b.elapsed+=dt;
    b.time+=dt;
    b.timeSinceImpact+=dt;
    b.energy=Math.min(6,b.energy+dt*power.recharge);
    if(b.timeSinceImpact>=2)b.shields=Math.min(6,b.shields+dt*power.repair);
    b.cooldown=Math.max(0,b.cooldown-dt);
    b.dashCooldown=Math.max(0,b.dashCooldown-dt);
    b.invulnerable=Math.max(0,b.invulnerable-dt);
    const drone=b.drone;
    const dx=input.target?input.target.x-drone.x:(input.right?1:0)-(input.left?1:0);
    const dy=input.target?input.target.y-drone.y:(input.down?1:0)-(input.up?1:0);
    const norm=Math.hypot(dx,dy);
    if(norm){
      const travel=input.target?Math.min(norm,355*dt):355*dt;
      drone.x=bounds(drone.x+dx/norm*travel,82,520);
      drone.y=bounds(drone.y+dy/norm*travel,34,height-34);
    }
    if(input.dash&&b.dashCooldown===0){
      const direction=norm?dy/norm:drone.y>height/2?-1:1;
      const lateral=norm?dx/norm:0;
      b.effects.push({x:drone.x,y:drone.y,life:.38,color:'#69e3ff',size:62});
      drone.x=bounds(drone.x+lateral*100,82,520);
      drone.y=bounds(drone.y+direction*100,34,height-34);
      cue('dodge');
      b.dashCooldown=2.2;
      b.invulnerable=.55;
    }
    if(input.fire)fire(b,cue,input.aimAssist);
    while(b.spawnIndex<plan.length&&plan[b.spawnIndex].at<=b.elapsed){
      const spec=plan[b.spawnIndex++];
      const y=55+spec.lane*(height-110)/4;
      const stats=craft[spec.type];
      b.enemies.push({id:++b.nextId,type:spec.type,x:width+35,y,baseY:y,age:0,hp:stats.hp,shot:stats.fire,flash:0});
    }
    for(const enemy of b.enemies){
      const stats=craft[enemy.type];
      enemy.age+=dt;
      enemy.x-=stats.speed*dt;
      enemy.y=enemy.baseY+Math.sin(enemy.age*(enemy.type==='scout'?3.3:2.1)+enemy.id)*stats.weave;
      enemy.flash=Math.max(0,enemy.flash-dt);
      if(stats.fire&&enemy.x<width-50&&enemy.x>drone.x+55){
        enemy.shot-=dt;
        if(enemy.shot<=0){
          enemy.shot=stats.fire;
          cue('hostile');
          const angle=Math.atan2(drone.y-enemy.y,enemy.x-drone.x);
          for(const spread of enemy.type==='bomber'?[-.22,0,.22]:[0]){
            b.bolts.push({x:enemy.x-25,y:enemy.y,vx:-235*Math.cos(angle+spread),vy:235*Math.sin(angle+spread)});
          }
        }
      }
    }
    for(const shot of b.shots){
      shot.x+=shot.vx*dt;shot.y+=shot.vy*dt;
      const enemy=b.enemies.find(contact=>contact.hp>0&&Math.abs(contact.x-shot.x)<craft[contact.type].size*.42&&Math.abs(contact.y-shot.y)<craft[contact.type].size*.29);
      if(!enemy)continue;
      shot.spent=true;
      enemy.hp--;
      enemy.flash=.12;
      if(enemy.hp>0)continue;
      cue('explosion');
      const friendly=enemy.type==='decoy';
      b.effects.push({x:enemy.x,y:enemy.y,life:.52,color:friendly?'#73bafa':'#ffaf52',size:craft[enemy.type].size});
      if(friendly){hit(b,2,'Friendly fire. Spare the shuttles marked UFN.',cue);continue;}
      b.kills++;
      b.chain++;
      b.score+=100*craft[enemy.type].hp+Math.min(b.chain,8)*20;
      if(enemy.type==='bomber'||b.kills%4===0)b.drops.push({x:enemy.x,y:enemy.y,kind:enemy.type==='bomber'?'shield':'charge'});
    }
    for(const bolt of b.bolts){
      bolt.x+=bolt.vx*dt;bolt.y+=bolt.vy*dt;
      if(distance(drone,bolt)<25&&!b.invulnerable){
        bolt.spent=true;
        hit(b,1,'Attack Drone hit. Dodge incoming fire.',cue);
      }
    }
    for(const enemy of b.enemies){
      if(enemy.hp<=0||enemy.type==='decoy')continue;
      if(distance(drone,enemy)<38&&!b.invulnerable){
        enemy.hp=0;
        b.effects.push({x:enemy.x,y:enemy.y,life:.45,color:'#ff9562',size:62});
        hit(b,1.5,'Collision. Keep clear of incoming craft.',cue);
      }else if(enemy.x<perimeter){
        enemy.hp=0;
        hit(b,craft[enemy.type].damage,'A Ghost reached the station perimeter.',cue);
      }
    }
    for(const drop of b.drops){
      drop.x-=125*dt;
      if(distance(drone,drop)<68){
        drop.spent=true;
        cue('pickup');
        if(drop.kind==='charge')b.energy=Math.min(6,b.energy+2);
        else b.shields=Math.min(6,b.shields+1);
        b.score+=50;
        b.message=drop.kind==='charge'?'Charge cell recovered.':'Shield cell recovered.';
      }
    }
    b.enemies=b.enemies.filter(enemy=>enemy.hp>0&&enemy.x>-45);
    b.shots=b.shots.filter(shot=>!shot.spent&&shot.x<width+20);
    b.bolts=b.bolts.filter(bolt=>!bolt.spent&&bolt.x>-25&&bolt.y>-30&&bolt.y<height+30);
    b.drops=b.drops.filter(drop=>!drop.spent&&drop.x>0);
    for(const effect of b.effects)effect.life-=dt;
    b.effects=b.effects.filter(effect=>effect.life>0);
  }
  const images={};
  function sprite(ctx,key,x,y,scale,flip=false,flash=false){
    if(!images[key]){
      images[key]=new Image();
      images[key].src='assets/ships/'+(key==='drone'?'ufn-attack-drone':key+'-fleet')+'.webp';
    }
    const image=images[key];
    ctx.save();
    ctx.translate(x,y);
    if(flip)ctx.scale(-1,1);
    if(flash)ctx.filter='brightness(1.9)';
    if(image.complete&&image.naturalWidth){
      const h=scale*image.naturalHeight/image.naturalWidth;
      ctx.drawImage(image,-scale/2,-h/2,scale,h);
    }else{
      ctx.fillStyle=key==='drone'||key==='decoy'?'#e4c174':'#88c879';
      ctx.beginPath();ctx.moveTo(scale*.5,0);ctx.lineTo(-scale*.5,-scale*.22);ctx.lineTo(-scale*.3,0);ctx.lineTo(-scale*.5,scale*.22);ctx.closePath();ctx.fill();
    }
    ctx.restore();
  }
  function line(ctx,x,y,length,color,thickness){
    ctx.strokeStyle=color;ctx.lineWidth=thickness;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+length,y);ctx.stroke();
  }
  function paint(canvas,b){
    const ctx=canvas.getContext?.('2d');
    if(!ctx)return;
    if(!images.perimeter){
      images.perimeter=new Image();
      images.perimeter.src='assets/deadbolt-perimeter.webp';
    }
    const backdrop=images.perimeter;
    if(backdrop.complete&&backdrop.naturalWidth)ctx.drawImage(backdrop,0,0,width,height);
    else{ctx.fillStyle='#061326';ctx.fillRect(0,0,width,height);}
    for(let i=0;i<98;i++){
      const layer=i%3;
      const x=((i*137.53-b.time*(14+layer*23))%width+width)%width;
      const y=(i*71.71)%height;
      line(ctx,x,y,layer===2?5:2,layer===2?'#a0d9ee9e':'#8ab6ca65',layer===2?1.1:.7);
    }
    ctx.fillStyle='#628fac21';ctx.fillRect(0,0,perimeter,height);
    ctx.strokeStyle='#ccbd7688';ctx.setLineDash([8,11]);ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(perimeter,0);ctx.lineTo(perimeter,height);ctx.stroke();ctx.setLineDash([]);
    for(const drop of b.drops){
      ctx.save();ctx.translate(drop.x,drop.y);ctx.rotate(Math.PI/4);
      ctx.fillStyle=drop.kind==='charge'?'#7cdfff':'#8becac';ctx.fillRect(-7,-7,14,14);
      ctx.strokeStyle='#f4ffff';ctx.strokeRect(-10,-10,20,20);ctx.restore();
    }
    for(const enemy of b.enemies){
      sprite(ctx,enemy.type,enemy.x,enemy.y,craft[enemy.type].size,true,enemy.flash>0);
      if(craft[enemy.type].fire&&enemy.shot<.55){
        const radius=5+7*enemy.shot/.55;
        ctx.strokeStyle='#ffca70';ctx.lineWidth=2;
        ctx.beginPath();ctx.arc(enemy.x-25,enemy.y,radius,0,Math.PI*2);ctx.stroke();
      }
      if(enemy.type==='decoy'){
        ctx.font='700 13px monospace';ctx.textAlign='center';ctx.fillStyle='#a8dfff';ctx.fillText('UFN',enemy.x,enemy.y-22);
      }else if(enemy.hp>1){
        for(let i=0;i<enemy.hp;i++)line(ctx,enemy.x-10+i*8,enemy.y-24,5,'#afdb83',2.5);
      }
    }
    for(const shot of b.shots){line(ctx,shot.x-13,shot.y,20,'#68defd',6);line(ctx,shot.x-7,shot.y,15,'#f0ffff',2);}
    for(const bolt of b.bolts){
      ctx.fillStyle='#ffad59';ctx.beginPath();ctx.arc(bolt.x,bolt.y,5,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#fff3ce';ctx.beginPath();ctx.arc(bolt.x,bolt.y,2,0,Math.PI*2);ctx.fill();
    }
    for(const effect of b.effects){
      const progress=1-effect.life/.53;
      ctx.globalAlpha=Math.min(.9,effect.life*2);
      ctx.strokeStyle=effect.color;ctx.lineWidth=2;
      ctx.beginPath();ctx.arc(effect.x,effect.y,8+effect.size*progress*.55,0,Math.PI*2);ctx.stroke();
      for(let i=0;i<8;i++){
        const angle=i*Math.PI/4;
        const offset=effect.size*progress;
        line(ctx,effect.x+Math.cos(angle)*offset,effect.y+Math.sin(angle)*offset,5,effect.color,2);
      }
      ctx.globalAlpha=1;
    }
    const drone=b.drone;
    line(ctx,drone.x-44,drone.y,23,'#5cd7f8',5);
    sprite(ctx,'drone',drone.x,drone.y,74);
    if(b.invulnerable>0){
      ctx.strokeStyle='#75eaff';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(drone.x,drone.y,43,30,0,0,Math.PI*2);ctx.stroke();
    }
    if(b.elapsed<0&&b.status==='active'){
      ctx.textAlign='center';ctx.font='700 31px monospace';ctx.fillStyle='#ffe5a0';
      ctx.fillText('WAVE '+(b.wave+1),width/2,height/2);
    }
  }
  return {width,height,create,step,paint};
})();
