// The animated light strands adapt anvaka/atree (MIT).
// Copyright (c) 2013-2026 Andrei Kashcha. See licenses/atree.txt.
(() => {
  const $ = id => document.getElementById(id);
  const scene = $('scene'), pine = $('pine'), tree = $('lights'), sky = $('weather');
  const ctx = tree.getContext('2d'), flakes = sky.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const people = [...document.querySelectorAll('.person')];
  const tau = 2 * Math.PI;
  const clamp = x => Math.min(1, Math.max(0, x));
  const random = (min, max) => Math.random() * (max - min) + min;
  let start = 0, last = 0, running = false, done = false, raf = 0, snow = [], sparks = [];
  let width, height, size;
  function resize() {
    const d = Math.min(devicePixelRatio || 1, 2);
    for (const canvas of [tree,sky]) {
      const {width:w, height:h} = canvas.getBoundingClientRect();
      canvas.width = Math.round(w*d);
      canvas.height = Math.round(h*d);
      canvas.getContext('2d').setTransform(d,0,0,d,0,0);
    }
    size = pine.getBoundingClientRect().height;
    width = sky.clientWidth;
    height = sky.clientHeight;
    snow = Array.from({length:Math.min(230, Math.round(width*height/6600)+26)}, () => ({
      x:random(0,width),y:random(-20,height),r:random(.8,3.6),
      wave:random(0,tau),speed:random(8,24),a:random(.25,.9)
    }));
    if(running) queue();
  }

  function weather(time,dt) {
    flakes.clearRect(0,0,width,height);
    flakes.fillStyle='#fffffa';
    for(const p of snow) {
      p.y += dt*(p.speed+6*p.r);
      p.x += dt*(7*Math.sin(p.wave+time*.85)+p.r*2);
      if(p.y>height){p.y=-5;p.x=random(0,width)}
      if(p.x>width) p.x=0;
      flakes.globalAlpha=p.a*(.82+.18*Math.sin(p.wave+time));
      const r=Math.round(p.r),x=Math.floor(p.x),y=Math.floor(p.y);
      flakes.fillRect(x,y,r,r);
      if(p.r>3.44) {
        flakes.globalAlpha*=.6;
        flakes.fillRect(x-2,y+1,r+4,2);
        flakes.fillRect(x+1,y-2,2,r+4);
      }
    }
    flakes.globalAlpha=1;
  }

  // Project a pair of helices and space the bulbs at constant arc length.
  const maxAngle=3*tau, rate=1/tau, factor=rate/3;
  function getPointByAngle(theta, angleOffset) {
    const x = theta * factor * Math.cos(theta + angleOffset);
    const z = -theta * factor * Math.sin(theta + angleOffset);
    const y = rate * theta;
    return {
      x:.365 * x * 6/(z+6),
      y:.075+.754*(y/3-.52)*6/(z+6)+.754*.52,
      alpha:Math.atan((y * factor / rate * .1 + .02 - z) * 40) * .35 + .65
    };
  }
  function getThetaChangeRate(theta, lineLength) {
    return lineLength / Math.sqrt(rate * rate + factor * factor * theta * theta);
  }
  const angles=[];
  for(let theta=0;theta<=maxAngle;theta+=getThetaChangeRate(theta,.05)) angles.push(theta);

  function glow(x,y,r,color,a=1){
    const gradient=ctx.createRadialGradient(x,y,0,x,y,r);
    gradient.addColorStop(0,color+'ef');
    gradient.addColorStop(.27,color+'87');
    gradient.addColorStop(1,color+'00');
    ctx.fillStyle=gradient;ctx.globalAlpha=clamp(a);
    ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  function shine(x,y,r,a=1,color='#fff7c2'){
    ctx.globalAlpha=clamp(a);ctx.fillStyle=color;
    for(let i=-2;i<=2;i++) {
      const w= i===0 ? 5 : Math.abs(i)===1 ? 3 : 1;
      ctx.fillRect(x-r*w/2,y+r*(i-.5),r*w,r);
    }
    ctx.fillStyle='#fff';
    ctx.fillRect(x-r*.55,y-r*.55,r*1.1,r*1.1);
  }
  function helix(t) {
    const fade=clamp((3.2-t)/.83);
    if(!fade) return;
    const edge=clamp((t+.4)/2.27);
    for(const k of [0,1]) {
      const tone=k?'#ffc235':'#ff6f87';
      const phase=k*Math.PI-t*2.1;
      for(const theta of angles) {
        const h=theta/maxAngle;
        if(h<1-edge || h>1.4-t*.42) continue;
        const p=getPointByAngle(theta,phase);
        const alpha=p.alpha*fade*clamp((1.4-t*.42-h)*4);
        const r=.00225*(1+p.alpha);
        glow(p.x,p.y,r*7,tone,alpha*.32);
        ctx.globalAlpha=clamp(alpha);
        ctx.fillStyle=k?'#fff39c':'#ffcad3';
        ctx.fillRect(p.x-r,p.y-r,r*2,r*2);
        if(Math.sin(8*theta+7*t)>.96) shine(p.x,p.y,r,alpha);
      }
      const head=getPointByAngle(maxAngle*(1-edge),phase);
      glow(head.x,head.y,.085,tone,fade);
      shine(head.x,head.y,.013,fade);
    }
    ctx.globalAlpha=1;
  }

  // Positions of the large light bulbs on the illustrated tree.
  const bulbs=[[.404,.208],[.59,.236],[.496,.332],[.453,.346],[.408,.372],
    [.576,.45],[.708,.494],[.519,.499],[.25,.508],[.334,.554],[.585,.588],
    [.68,.635],[.35,.646],[.147,.722],[.26,.764],[.65,.749],[.832,.741]];
  function illuminate(time,t,reveal){
    ctx.clearRect(0,0,tree.clientWidth+1,tree.clientHeight+1);
    ctx.save();
    ctx.translate(tree.clientWidth/2,(tree.clientHeight-size)/2);
    ctx.scale(size,size);
    ctx.globalCompositeOperation='lighter';
    const lit=clamp((t-2.14)*2.4);
    if(lit) {
      glow(0,.067,.189,'#ffc248',lit*(.55+.13*Math.sin(time*2.6)));
      glow(0,.067,.068,'#fff3a3',lit*.7);
      shine(0,.064,.008,lit*(.74+.24*Math.sin(time*3)));
    }
    bulbs.forEach(([x,y],i) => {
      if(y<1.12-1.25*reveal) return;
      const pulse=(1+Math.sin(time*(2+i%3*.6)+i*9))*.5;
      glow((x-.5)*.751,y,.046,'#ffb72f',.18+pulse*.75);
      if(pulse>.83) shine((x-.5)*.751,y,.006,(pulse-.83)*5);
    });
    helix(t);
    for(let i=0;i<21;i++){
      const y=(i*.187+1-(time*.033)%1)%1;
      const x=(i%2?1:-1)*(.091+y*.336+.046*Math.sin(i*7+time));
      const bright=Math.sin(i*8.4+time*2);
      if(bright>0 && y>1-reveal) shine(x,y,.003+(i%4)*.0014,bright*.87);
    }
    for(const p of sparks) {
      const age=time-p.time;
      if(age<0) continue;
      const x=p.x+Math.cos(p.a)*p.v*age;
      const y=p.y+Math.sin(p.a)*p.v*age+.32*age*age;
      const a=clamp(1-age/p.life);
      glow(x,y,.029,p.color,a*.92);
      shine(x,y,.004+p.r*a,a,p.color);
    }
    sparks=sparks.filter(p=>time-p.time<p.life);
    ctx.restore();
  }
  function burst(x=0,y=.07) {
    if(reduced.matches) return;
    for(let i=0;i<42;i++) sparks.push({
      x,y,time:performance.now()/1000+random(0,.11),a:random(0,tau),
      life:random(.4,1.05),r:random(.0005,.004),v:random(.12,.54),
      color:['#ffb741','#ffe365','#ff789e','#6bfff0'][i%4]
    });
    sparks=sparks.slice(-220);
  }
  function finish() {
    done=true;
    people.forEach(p=>p.disabled=false);
    scene.classList.add('arrived');
    scene.dispatchEvent(new Event('arrival'));
  }
  function queue(){if(!raf && !document.hidden) raf=requestAnimationFrame(frame)}
  function frame(now) {
    raf=0;
    const time=now/1000;
    if(time-last<1/32 && !reduced.matches){queue();return}
    const dt=Math.min(.06,time-last);
    last=time;
    const t=reduced.matches ? 10 : time-start;
    weather(time,dt);
    const reveal=clamp((t-.18)/2.35);
    if(!done){
      pine.style.opacity=.14+.86*clamp(t/.8);
      const edge=100-125*reveal;
      pine.style.maskImage=reveal>=1?'none':'linear-gradient(transparent '+edge+'%, black '+(edge+25)+'%)';
      pine.style.webkitMaskImage=pine.style.maskImage;
      if(t>=2.68) {burst();finish()}
    }
    illuminate(time,t,reveal);
    if(!reduced.matches) queue();
  }
  function replay(){
    if(!running) return;
    done=false;start=performance.now()/1000;sparks=[];
    scene.classList.remove('arrived');
    people.forEach(p=>{p.disabled=true;quiet(p)});
    queue();
  }
  const words=[
    ['第一场雪，和你。','手给我，我帮你暖。','明年也陪你看雪。','圣诞快乐呀！'],
    ['礼物是你就好。','想和你白头到老。','那就拉钩啦！','抱一下，好吗？']
  ];
  function quiet(p){
    clearTimeout(p.timer);
    p.classList.remove('talk');
    p.querySelector('.speech').textContent='';
  }
  people.forEach((p,i)=>{
    let line=0;
    p.addEventListener('click',()=>{
      if(!done) return;
      quiet(p);
      p.classList.add('talk');
      p.querySelector('.speech').textContent=words[i][line++%words[i].length];
      p.timer=setTimeout(()=>quiet(p),2900);
    });
  });
  $('wish').addEventListener('click',()=>{
    if(!done){start-=5;return}
    if(reduced.matches) {
      people[Math.floor(Math.random()*2)].click();
    } else {
      burst();burst(-.25,.36);burst(.25,.36);
    }
  });
  $('replay').addEventListener('click',replay);
  new ResizeObserver(resize).observe(scene);
  reduced.addEventListener('change',replay);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden && running) queue()});
  resize();
  pine.decode().catch(()=>{}).then(()=>{running=true;replay()});

  // A soft, opt-in music box arrangement of the traditional Christmas carol.
  let audio,master,timer,playing=false;
  const tune=[[67,2],[72,2],[72,1],[74,1],[72,1],[71,1],[69,2],[69,2],[69,2],
    [74,2],[74,1],[76,1],[74,1],[72,1],[71,2],[67,2],[67,2],
    [76,2],[76,1],[77,1],[76,1],[74,1],[72,2],[69,2],[67,1],[67,1],
    [69,2],[74,2],[71,2],[72,6],
    [67,2],[72,2],[72,2],[72,2],[71,4],[71,2],[72,2],[71,2],[69,2],
    [67,4],[74,2],[76,2],[74,2],[72,2],[79,2],[67,2],[67,1],[67,1],
    [69,2],[74,2],[71,2],[72,8],[null,4]];
  function bell(note,when) {
    const hz=440*2**((note-69)/12);
    for(const [overtone,volume] of [[1,.095],[2,.022],[3.01,.009]]){
      const oscillator=audio.createOscillator(),gain=audio.createGain();
      oscillator.frequency.value=hz*overtone;
      gain.gain.setValueAtTime(.0001,when);
      gain.gain.exponentialRampToValueAtTime(volume,when+.018);
      gain.gain.exponentialRampToValueAtTime(.0001,when+1.75);
      oscillator.connect(gain).connect(master);
      oscillator.start(when);
      oscillator.stop(when+1.8);
    }
  }
  const button=$('music');
  button.addEventListener('click',async()=>{
    try {
      if(playing){
        clearInterval(timer);
        master.gain.setTargetAtTime(0,audio.currentTime,.03);
        playing=false;
      } else {
        audio ||= new (window.AudioContext||window.webkitAudioContext)();
        await audio.resume();
        master=audio.createGain();master.connect(audio.destination);
        let next=audio.currentTime+.02, n=0;
        const schedule=()=>{
          while(next<audio.currentTime+.15){
            const [note,length]=tune[n++%tune.length];
            if(note) bell(note,next);
            next+=length*.24;
          }
        };
        timer=setInterval(schedule,80);schedule();
        playing=true;
      }
      button.setAttribute('aria-pressed',String(playing));
      button.title=playing?'关闭音乐':'播放音乐';
      button.setAttribute('aria-label',button.title);
      button.firstElementChild.src=playing?'assets/music.svg':'assets/mute.svg';
    } catch{
      $('notice').textContent='当前浏览器无法播放音乐';
      setTimeout(()=>$('notice').textContent='',2800);
    }
  });
})();
