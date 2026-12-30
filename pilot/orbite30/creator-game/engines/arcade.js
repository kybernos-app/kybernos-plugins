// An endless flight through a canyon, simulated in fixed 10 ms ticks.
function makeGame({ctx:c,seed,level,update,finish}) {
  let x=300, target=x, score=0, ticks=0, carry=0, over=false, drift=0, streak=0;
  const gaps=[245,205,172], gap=gaps[level-1], walls=[];
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  function add(y){const last=walls.at(-1)?.x??300;walls.push({x:Math.max(145,Math.min(455,last+Math.round((rand()-.5)*410))),y,hit:false})}
  add(165);add(-95);add(-355);
  function tap(a){target=Math.max(36,Math.min(564,a))}
  function key(k){if(k==='ArrowLeft'||k==='ArrowRight')tap(target+(k==='ArrowRight'?65:-65))}
  function step(ms){
    if(over)return;
    carry+=ms;
    while(carry>=10&&!over){
      carry-=10;ticks++;
      const dy=1.03+.25*level+Math.min(2.45,ticks/4000);
      drift+=dy;x+=Math.max(-5,Math.min(5,target-x));
      for(const w of walls){
        w.y+=dy;
        if(w.hit||w.y<468)continue;
        w.hit=true;
        if(Math.abs(w.x-x)>gap/2-12){over=true;finish(score,'Vol terminé');break}
        const bull=Math.abs(w.x-x)<29;
        streak=bull?streak+1:0;score+=bull?3:1;
        update(score,bull?(streak>1?'Série de '+streak+' · +3':'Plein centre ! +3'):'Porte franchie · +1');
      }
      if(walls[0].y>670){walls.shift();add(walls.at(-1).y-260)}
    }
  }
  function poly(color,...p){c.fillStyle=color;c.beginPath();for(let i=0;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.closePath();c.fill()}
  function circle(a,b,r,color){c.beginPath();c.arc(a,b,r,0,Math.PI*2);c.fillStyle=color;c.fill()}
  function line(color,width,...p){c.strokeStyle=color;c.lineWidth=width;c.beginPath();for(let i=0;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.stroke()}
  function draw(){
    const sky=c.createLinearGradient(0,0,0,600);
    ['#67439a','#f47979','#ffbe7b','#f08072','#653474'].forEach((v,i)=>sky.addColorStop(i/4,v));c.fillStyle=sky;c.fillRect(0,0,600,600);
    circle(330,206,131,'#ffd9a322');circle(330,206,104,'#ffd9a342');circle(330,206,81,'#ffe8ae');
    for(let i=0;i<6;i++)line('#ff9a79',3+i,241,222+i*11,420,222+i*11);
    for(let i=0;i<18;i++){
      const y=(i*127+drift*.07)%330, a=(i*449)%600;
      line('#ffe4ba66',2+i%4,a,y,a+32+(i%6)*14,y);
    }
    poly('#df7077',0,172,78,246,123,200,234,300,284,261,380,291,480,206,600,286,600,600,0,600);
    poly('#a34c79',0,207,93,268,157,256,266,344,369,361,515,244,600,221,600,600,0,600);
    poly('#ffaf7c',240,327,374,327,516,600,60,600);
    for(let i=0;i<17;i++){const y=332+((i*71+drift*.42)%270);line('#ffe6ab88',2,252,y,320+i%5*12,y)}
    for(let side=0;side<2;side++){
      c.save();if(side){c.translate(600,0);c.scale(-1,1)}
      poly('#713873',0,130,48,189,76,290,145,339,224,370,78,600,0,600);
      poly('#472966',0,245,48,334,82,370,171,426,93,600,0,600);
      poly('#f88673',48,334,82,370,171,426,143,424,90,398);
      poly('#2a214e',0,350,55,414,106,457,48,600,0,600);c.restore();
    }
    c.lineCap='round';
    for(const w of walls){if(w.y< -40||w.y>650)continue;
      const a=w.x-gap/2,b=w.x+gap/2,y=w.y;
      line('#ffe7aeaa',3,a,y,b,y);
      for(const [edge,dir] of [[a,-1],[b,1]]){
        line('#392150',21,edge,y,edge+dir*600,y);line('#ff6053',9,edge,y-2,edge+dir*600,y-2);
        for(let i=18;i<500;i+=35)line('#ffb473',4,edge+i*dir,y-6,edge+(i+6)*dir,y+2);
        line('#38234f',15,edge,y-21,edge,y+21);line('#fff2b0',7,edge,y-20,edge,y+20);
      }
      if(!w.hit){circle(w.x,y,21,'#5d3150aa');circle(w.x,y,16,'#ffe57b');poly('#d46043',w.x,y-12,w.x+8,y,w.x,y+12,w.x-8,y)}
    }
    c.save();c.translate(x,468);c.rotate(Math.max(-.35,Math.min(.35,(target-x)/200)));
    for(const s of [-1,1])line('#ffead48a',3,s*12,12,s*19,80);
    poly('#542d69',-40,19,0,-18,40,19,8,15,12,32,0,28,-12,32,-8,15);
    poly('#fff7d4',-41,13,0,-20,41,13,8,8,13,27,0,22,-13,27,-8,8);
    poly('#ffd167',0,-35,9,1,0,24,-9,1);circle(0,-5,6,'#392355');c.restore();
  }
  update(0,'Cap sur les médaillons');return {draw,step,tap,key};
}
