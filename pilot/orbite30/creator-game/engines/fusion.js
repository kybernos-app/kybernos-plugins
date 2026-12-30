function makeGame({ctx,seed,level,update,finish}) {
  const CS=86,GP=8,ST=94,X0=69,Y0=124,TIERS=7,DIRS=[[1,0],[-1,0],[0,1],[0,-1]];
  const NAMES=['','Pousse','Pâquerette','Tulipe','Pivoine','Lotus','Fleur de lune',"Lune d'or"];
  const COL=['','#8ff0be','#ffc59a','#c9a4ff','#ffa6b0','#86f0d4','#bfa8ff','#ffd36b'];
  const pools=[null,[1,1,1,1,1,2],[1,1,1,2,2,3],[1,1,2,2,3,4]];
  const pool=pools[Math.max(1,Math.min(3,level|0))]||pools[1];
  let s=seed>>>0;
  const rnd=()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};
  const pick=()=>pool[Math.floor(rnd()*pool.length)];
  const grid=new Int8Array(25);
  let next=pick(),score=0,over=false,cursor={c:2,r:2};
  function rr(x,y,w,h,r){
    ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();
  }
  function petal(x,y,a,len,w,cols,edge){
    ctx.save();ctx.translate(x,y);ctx.rotate(a);
    const g=ctx.createLinearGradient(0,0,0,-len);for(let i=0;i<cols.length;i++)g.addColorStop(i/(cols.length-1),cols[i]);
    ctx.beginPath();ctx.moveTo(0,0);ctx.bezierCurveTo(w,-len*.25,w*.9,-len*.8,0,-len);ctx.bezierCurveTo(-w*.9,-len*.8,-w,-len*.25,0,0);
    ctx.fillStyle=g;ctx.fill();if(edge){ctx.strokeStyle=edge;ctx.lineWidth=Math.max(.8,len*.03);ctx.stroke();}ctx.restore();
  }
  function leaf(x,y,a,len,w,c1,c2,edge){
    ctx.save();ctx.translate(x,y);ctx.rotate(a);
    const g=ctx.createLinearGradient(0,0,0,-len);g.addColorStop(0,c2);g.addColorStop(1,c1);
    ctx.beginPath();ctx.moveTo(0,0);ctx.bezierCurveTo(w,-len*.3,w*.72,-len*.78,0,-len);ctx.bezierCurveTo(-w*.68,-len*.7,-w*.35,-len*.3,0,0);
    ctx.fillStyle=g;ctx.fill();ctx.strokeStyle=edge||'rgba(3,28,22,.55)';ctx.lineWidth=1.1;ctx.stroke();
    ctx.beginPath();ctx.moveTo(0,-len*.08);ctx.quadraticCurveTo(w*.12,-len*.5,0,-len*.9);ctx.strokeStyle='rgba(235,255,240,.28)';ctx.lineWidth=1;ctx.stroke();ctx.restore();
  }
  function badge(t,cx,cy,r){
    const bx=cx+r*.78,by=cy+r*.8,br=Math.max(9.5,r*.29);
    ctx.save();ctx.beginPath();ctx.arc(bx,by,br,0,6.283);ctx.fillStyle='rgba(5,24,19,.96)';ctx.fill();ctx.strokeStyle=COL[t];ctx.lineWidth=1.6;ctx.stroke();
    ctx.fillStyle='#fff6e4';ctx.font='700 '+Math.round(br*1.22)+'px system-ui, -apple-system, "Segoe UI", sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(t),bx,by+br*.05);ctx.restore();
  }
  function flower(t,cx,cy,r){
    ctx.save();ctx.fillStyle='rgba(0,0,0,.3)';ctx.beginPath();ctx.ellipse(cx,cy+r*.9,r*.7,r*.14,0,0,6.283);ctx.fill();ctx.restore();
    if(t===1){
      leaf(cx,cy+r*.82,-1.0,r*.98,r*.42,'#9af2c2','#2b9d70');leaf(cx,cy+r*.82,1.0,r*.98,r*.42,'#aff7cf','#35a97a');
      leaf(cx,cy+r*.4,-.62,r*.72,r*.34,'#c8f9dc','#58c494');leaf(cx,cy+r*.4,.62,r*.72,r*.34,'#dcffe8','#6fd8a6');
      ctx.strokeStyle='#7fe3b1';ctx.lineWidth=r*.11;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(cx,cy+r*.84);ctx.quadraticCurveTo(cx-r*.1,cy+r*.3,cx,cy-r*.05);ctx.stroke();
      ctx.save();ctx.translate(cx,cy-r*.03);ctx.rotate(.12);
      const bg=ctx.createLinearGradient(0,-r*.45,0,r*.18);bg.addColorStop(0,'#f4fff6');bg.addColorStop(1,'#6ddba4');
      ctx.beginPath();ctx.moveTo(0,r*.16);ctx.bezierCurveTo(r*.36,r*.02,r*.3,-r*.38,0,-r*.5);ctx.bezierCurveTo(-r*.3,-r*.38,-r*.36,r*.02,0,r*.16);ctx.fillStyle=bg;ctx.fill();ctx.strokeStyle='rgba(6,70,50,.55)';ctx.stroke();
      ctx.beginPath();ctx.moveTo(0,r*.1);ctx.quadraticCurveTo(r*.06,-r*.18,0,-r*.38);ctx.strokeStyle='rgba(20,120,85,.45)';ctx.stroke();ctx.restore();
      ctx.fillStyle='rgba(235,255,245,.85)';ctx.beginPath();ctx.arc(cx-r*.3,cy+r*.34,r*.055,0,6.283);ctx.fill();
    }else if(t===2){
      leaf(cx,cy+r*.82,-1.15,r*.85,r*.36,'#9be7c0','#2f9c76');leaf(cx,cy+r*.82,1.15,r*.85,r*.36,'#b8f3d3','#3aab82');
      ctx.strokeStyle='#79dcae';ctx.lineWidth=r*.1;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(cx,cy+r*.84);ctx.quadraticCurveTo(cx+r*.07,cy+r*.45,cx,cy+r*.1);ctx.stroke();
      for(let i=0;i<11;i++)petal(cx,cy,i*6.283/11+.12,r*(i%2?.64:.7),r*.24,['#fff2dd','#ffd0a0','#ffab7c'],'rgba(150,70,30,.25)');
      const cg=ctx.createRadialGradient(cx-r*.08,cy-r*.09,r*.03,cx,cy,r*.31);cg.addColorStop(0,'#fff7c7');cg.addColorStop(.6,'#ffd266');cg.addColorStop(1,'#e8962f');
      ctx.fillStyle=cg;ctx.beginPath();ctx.arc(cx,cy,r*.31,0,6.283);ctx.fill();ctx.strokeStyle='rgba(140,75,20,.65)';ctx.lineWidth=1.2;ctx.stroke();
      ctx.fillStyle='rgba(155,88,24,.55)';for(let i=0;i<6;i++){const a=i*1.047;ctx.beginPath();ctx.arc(cx+Math.cos(a)*r*.16,cy+Math.sin(a)*r*.16,r*.032,0,6.283);ctx.fill();}
      ctx.fillStyle='rgba(255,255,255,.75)';ctx.beginPath();ctx.arc(cx-r*.1,cy-r*.11,r*.06,0,6.283);ctx.fill();
    }else if(t===3){
      leaf(cx-r*.08,cy+r*.86,-.36,r*1.22,r*.27,'#8fe6bd','#1f8a6c');leaf(cx+r*.08,cy+r*.86,.36,r*1.22,r*.27,'#a9f2cf','#289b78');
      ctx.strokeStyle='#63d49e';ctx.lineWidth=r*.1;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(cx,cy+r*.86);ctx.lineTo(cx,cy+r*.05);ctx.stroke();
      petal(cx,cy+r*.06,-.5,r*.98,r*.44,['#7f53dc','#b78cff','#e7d2ff'],'rgba(55,25,120,.45)');petal(cx,cy+r*.06,.5,r*.98,r*.44,['#7449d0','#a87df5','#dcc4ff'],'rgba(55,25,120,.45)');
      petal(cx,cy+r*.06,0,r*1.06,r*.46,['#8b5fe8','#c09cff','#f1e2ff'],'rgba(55,25,120,.4)');petal(cx,cy+r*.12,-.22,r*.76,r*.45,['#6b41c4','#a67bf2','#d7bdff'],'rgba(55,25,120,.35)');
      petal(cx,cy+r*.12,.22,r*.76,r*.45,['#6b41c4','#a67bf2','#d7bdff'],'rgba(55,25,120,.35)');
      ctx.strokeStyle='rgba(255,231,170,.85)';ctx.lineWidth=r*.055;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(cx,cy-r*.4);ctx.lineTo(cx,cy-r*.64);ctx.stroke();
      ctx.fillStyle='#ffe7a6';ctx.beginPath();ctx.arc(cx,cy-r*.68,r*.06,0,6.283);ctx.fill();
    }else if(t===4){
      leaf(cx,cy+r*.84,-1.35,r*.86,r*.5,'#73dcb3','#176f5b');leaf(cx,cy+r*.84,1.35,r*.86,r*.5,'#93ecc8','#1e8068');
      leaf(cx,cy+r*.84,-.92,r*.8,r*.44,'#54c79f','#125e4e');leaf(cx,cy+r*.84,.92,r*.8,r*.44,'#6cd8b1','#166d59');
      const hx=cx,hy=cy-r*.06;
      for(let i=0;i<9;i++)petal(hx,hy,i*6.283/9+.3,r*.82,r*.56,['#d95f86','#ff9d9f','#ffd2b8'],'rgba(130,35,70,.38)');
      for(let i=0;i<7;i++)petal(hx,hy,i*6.283/7+.1,r*.58,r*.46,['#ef7f91','#ffc0ac','#ffe8d2'],'rgba(130,35,70,.28)');
      for(let i=0;i<5;i++)petal(hx,hy,i*6.283/5-.2,r*.36,r*.34,['#ffb09e','#ffe0c6','#fff5e6'],'rgba(130,35,70,.2)');
      const cg=ctx.createRadialGradient(hx-r*.05,hy-r*.06,r*.02,hx,hy,r*.17);cg.addColorStop(0,'#fff8cc');cg.addColorStop(1,'#f3a53a');
      ctx.fillStyle=cg;ctx.beginPath();ctx.arc(hx,hy,r*.17,0,6.283);ctx.fill();
      ctx.fillStyle='rgba(170,90,20,.6)';for(let i=0;i<5;i++){const a=i*1.257+.3;ctx.beginPath();ctx.arc(hx+Math.cos(a)*r*.09,hy+Math.sin(a)*r*.09,r*.028,0,6.283);ctx.fill();}
    }else if(t===5){
      leaf(cx-r*.12,cy+r*.78,-1.5,r*.82,r*.48,'#4ecdb0','#0f6b5e');leaf(cx+r*.12,cy+r*.78,1.5,r*.82,r*.48,'#63dcc0','#137a69');
      const hx=cx,hy=cy+r*.4;
      for(const a of [-1,-.5,0,.5,1])petal(hx,hy,a,r*1.06,r*.34,['#158d76','#59d9b8','#c9ffea'],'rgba(8,80,70,.4)');
      for(const a of [-.76,-.26,.26,.76])petal(hx,hy,a,r*.84,r*.3,['#27ab90','#8aefd2','#edfffa'],'rgba(8,80,70,.32)');
      ctx.fillStyle='rgba(255,225,140,.9)';for(const [ox,oy] of [[-.25,-.3],[.25,-.3],[-.11,-.4],[.11,-.4]]){ctx.beginPath();ctx.arc(cx+ox*r,hy+oy*r,r*.045,0,6.283);ctx.fill();}
      const py=hy-r*.46,cg=ctx.createRadialGradient(cx-r*.06,py-r*.07,r*.02,cx,py,r*.25);cg.addColorStop(0,'#fff6c9');cg.addColorStop(.55,'#ffd467');cg.addColorStop(1,'#dd8e2c');
      ctx.fillStyle=cg;ctx.beginPath();ctx.arc(cx,py,r*.25,0,6.283);ctx.fill();ctx.strokeStyle='rgba(140,80,25,.55)';ctx.lineWidth=1.1;ctx.stroke();
      ctx.fillStyle='rgba(255,255,255,.7)';ctx.beginPath();ctx.arc(cx-r*.08,py-r*.08,r*.055,0,6.283);ctx.fill();
    }else if(t===6){
      const hy=cy-r*.1,hg=ctx.createRadialGradient(cx,hy,r*.1,cx,hy,r*1.3);hg.addColorStop(0,'rgba(180,155,255,.38)');hg.addColorStop(1,'rgba(180,155,255,0)');
      ctx.fillStyle=hg;ctx.beginPath();ctx.arc(cx,hy,r*1.3,0,6.283);ctx.fill();
      leaf(cx,cy+r*.84,-1.22,r*.88,r*.4,'#5ac9ad','#124d56');leaf(cx,cy+r*.84,1.22,r*.88,r*.4,'#74dcbe','#175c63');
      ctx.strokeStyle='#4bb89c';ctx.lineWidth=r*.095;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(cx,cy+r*.84);ctx.quadraticCurveTo(cx+r*.09,cy+r*.4,cx,hy);ctx.stroke();
      for(let i=0;i<6;i++)petal(cx,hy,i*Math.PI/3,r*1.0,r*.33,['#4e36c4','#8f6ff2','#d8c8ff'],'rgba(30,15,90,.5)');
      for(let i=0;i<6;i++)petal(cx,hy,i*Math.PI/3+Math.PI/6,r*.64,r*.23,['#bfa8ff','#e8dcff','#ffffff'],'rgba(60,40,140,.35)');
      const cg=ctx.createRadialGradient(cx-r*.06,hy-r*.07,r*.02,cx,hy,r*.28);cg.addColorStop(0,'#fff9d8');cg.addColorStop(.55,'#ffd873');cg.addColorStop(1,'#d99136');
      ctx.fillStyle=cg;ctx.beginPath();ctx.arc(cx,hy,r*.27,0,6.283);ctx.fill();ctx.strokeStyle='rgba(70,40,120,.6)';ctx.lineWidth=1.2;ctx.stroke();
      ctx.fillStyle='#8a5ce0';ctx.beginPath();ctx.arc(cx+r*.08,hy-r*.02,r*.17,0,6.283);ctx.fill();
      ctx.fillStyle='rgba(255,255,255,.88)';for(const [ox,oy,sz] of [[-.64,-.68,.045],[.7,-.5,.04],[-.74,.22,.03]]){ctx.beginPath();ctx.arc(cx+ox*r,cy+oy*r,r*sz,0,6.283);ctx.fill();}
    }else{
      const hg=ctx.createRadialGradient(cx,cy,r*.1,cx,cy,r*1.35);hg.addColorStop(0,'rgba(255,214,110,.42)');hg.addColorStop(1,'rgba(255,214,110,0)');
      ctx.fillStyle=hg;ctx.beginPath();ctx.arc(cx,cy,r*1.35,0,6.283);ctx.fill();
      leaf(cx,cy+r*.86,-1.28,r*.86,r*.42,'#7fe0b0','#145e4d','rgba(255,214,120,.35)');leaf(cx,cy+r*.86,1.28,r*.86,r*.42,'#95ecc4','#1c6c58','rgba(255,214,120,.35)');
      for(let i=0;i<10;i++)petal(cx,cy-r*.04,i*6.283/10+.15,r*.95,r*.29,['#e58a2e','#ffc85c','#fff0b0'],'rgba(120,60,10,.4)');
      for(let i=0;i<8;i++)petal(cx,cy-r*.04,i*6.283/8+.55,r*.63,r*.31,['#f2a93b','#ffe08a','#fffbe0'],'rgba(120,60,10,.3)');
      const cg=ctx.createRadialGradient(cx-r*.07,cy-r*.11,r*.02,cx,cy-r*.04,r*.31);cg.addColorStop(0,'#fffbe2');cg.addColorStop(.55,'#ffe08a');cg.addColorStop(1,'#e89a32');
      ctx.fillStyle=cg;ctx.beginPath();ctx.arc(cx,cy-r*.04,r*.31,0,6.283);ctx.fill();ctx.strokeStyle='rgba(120,60,10,.55)';ctx.lineWidth=1.2;ctx.stroke();
      ctx.fillStyle='rgba(164,88,24,.9)';ctx.beginPath();ctx.arc(cx+r*.1,cy-r*.11,r*.2,0,6.283);ctx.fill();
      ctx.fillStyle='rgba(255,250,220,.9)';ctx.beginPath();ctx.arc(cx+r*.16,cy-r*.12,r*.035,0,6.283);ctx.fill();
    }
  }
  function cluster(c,r,t){
    const start=r*5+c,seen=new Uint8Array(25),stack=[start],out=[];seen[start]=1;
    while(stack.length){
      const i=stack.pop(),x=i%5,y=(i/5)|0;out.push(i);
      for(const [dx,dy] of DIRS){const nx=x+dx,ny=y+dy;if(nx<0||nx>4||ny<0||ny>4)continue;const j=ny*5+nx;if(!seen[j]&&grid[j]===t){seen[j]=1;stack.push(j);}}
    }
    return out;
  }
  function hit(x,y){
    const c=Math.round((x-(X0+CS/2))/ST),r=Math.round((y-(Y0+CS/2))/ST);
    if(c<0||c>4||r<0||r>4)return null;
    return Math.abs(x-(X0+CS/2+c*ST))<=CS/2+GP/2&&Math.abs(y-(Y0+CS/2+r*ST))<=CS/2+GP/2?[c,r]:null;
  }
  function plant(c,r){
    let t=next;next=pick();grid[r*5+c]=t;
    let chain=0,gained=0;
    while(true){
      const cells=cluster(c,r,t);
      if(cells.length<3)break;
      if(t>=TIERS){for(const i of cells)grid[i]=0;gained+=cells.length*350;chain++;t=0;break;}
      for(const i of cells)if(i!==r*5+c)grid[i]=0;
      t++;grid[r*5+c]=t;gained+=cells.length*t*10;chain++;
    }
    score+=gained;
    if(!grid.includes(0)){over=true;update(score,'Jardin complet');finish(score,'Jardin complet · '+score+' pts');return;}
    let msg='Pousse plantée';
    if(chain===1&&t>0)msg='Éclosion : '+NAMES[t]+' +'+gained;
    else if(chain===1)msg='Grande lune ! +'+gained;
    else if(chain>1)msg=t>0?'Cascade ×'+chain+' ! +'+gained:'Grande lune ! +'+gained;
    update(score,msg);
  }
  function draw(){
    ctx.save();
    ctx.save();ctx.beginPath();ctx.arc(82,46,15,0,6.283);ctx.moveTo(96.1,43.9);ctx.arc(84.1,43.9,12,0,6.283);
    const mg=ctx.createLinearGradient(68,32,94,60);mg.addColorStop(0,'#fff3c4');mg.addColorStop(1,'#ffc857');ctx.fillStyle=mg;ctx.fill('evenodd');ctx.restore();
    ctx.fillStyle='rgba(255,240,190,.85)';ctx.beginPath();ctx.arc(99,36,1.7,0,6.283);ctx.fill();
    ctx.save();ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.shadowColor='rgba(0,0,0,.45)';ctx.shadowBlur=8;ctx.shadowOffsetY=2;
    ctx.fillStyle='#fff4da';ctx.font='700 28px Georgia, "Times New Roman", serif';ctx.fillText('Jardin lunaire',104,58);ctx.restore();
    ctx.save();ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.fillStyle='rgba(215,240,224,.64)';ctx.font='600 11px system-ui, -apple-system, "Segoe UI", sans-serif';ctx.fillText('5 × 5 · Fleurs de lune',104,81);ctx.restore();
    rr(320,12,211,100,24);const cg=ctx.createLinearGradient(320,12,531,112);cg.addColorStop(0,'rgba(17,54,43,.96)');cg.addColorStop(1,'rgba(7,27,22,.96)');ctx.fillStyle=cg;ctx.fill();
    ctx.strokeStyle='rgba(255,214,140,.55)';ctx.lineWidth=1.4;ctx.stroke();rr(322.5,14.5,206,95,21.5);ctx.strokeStyle='rgba(255,255,255,.06)';ctx.lineWidth=1;ctx.stroke();
    ctx.save();ctx.translate(357,62);flower(next,0,0,29);badge(next,0,0,29);ctx.restore();
    ctx.save();ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.font='700 10px system-ui, -apple-system, "Segoe UI", sans-serif';ctx.fillStyle='#ffd88c';ctx.fillText('PROCHAINE',398,40);
    let fs=21;ctx.font='700 '+fs+'px Georgia, "Times New Roman", serif';while(fs>15&&ctx.measureText(NAMES[next]).width>122){fs--;ctx.font='700 '+fs+'px Georgia, "Times New Roman", serif';}
    ctx.fillStyle='#fff3de';ctx.fillText(NAMES[next],398,66);ctx.font='600 11px system-ui, -apple-system, "Segoe UI", sans-serif';ctx.fillStyle='rgba(210,240,224,.75)';ctx.fillText('Rang '+next,398,88);ctx.restore();
    for(let r=0;r<5;r++)for(let c=0;c<5;c++){
      const x=X0+c*ST,y=Y0+r*ST,i=r*5+c;
      ctx.save();ctx.shadowColor='rgba(0,0,0,.45)';ctx.shadowBlur=10;ctx.shadowOffsetY=4;rr(x,y,CS,CS,20);
      const g=ctx.createLinearGradient(x,y,x,y+CS);g.addColorStop(0,'#123b30');g.addColorStop(.55,'#0a2921');g.addColorStop(1,'#051712');ctx.fillStyle=g;ctx.fill();ctx.restore();
      rr(x,y,CS,CS,20);ctx.strokeStyle='rgba(150,220,190,.22)';ctx.lineWidth=1.2;ctx.stroke();rr(x+1.6,y+1.6,CS-3.2,CS-3.2,18.4);ctx.strokeStyle='rgba(220,255,235,.06)';ctx.lineWidth=1;ctx.stroke();
      ctx.fillStyle='rgba(200,245,220,.16)';ctx.beginPath();ctx.arc(x+17+((c*5+r*3)%9),y+15+((c*3+r*7)%8),1.1,0,6.283);ctx.fill();ctx.beginPath();ctx.arc(x+CS-17-((c*7+r*2)%10),y+CS-20-((c*2+r*5)%9),.9,0,6.283);ctx.fill();
      if(grid[i]){const cx=x+CS/2,cy=y+CS/2;ctx.save();rr(x,y,CS,CS,20);ctx.clip();flower(grid[i],cx,cy,35);ctx.restore();badge(grid[i],cx,cy,35);}
    }
    if(!over){
      const x=X0+cursor.c*ST,y=Y0+cursor.r*ST;
      ctx.save();ctx.shadowColor='rgba(255,214,130,.6)';ctx.shadowBlur=9;rr(x-1,y-1,CS+2,CS+2,21);ctx.strokeStyle='rgba(255,229,168,.92)';ctx.lineWidth=2;ctx.stroke();ctx.restore();
      ctx.fillStyle='rgba(255,240,196,.95)';for(const [px,py] of [[x+8,y+8],[x+CS-8,y+8],[x+8,y+CS-8],[x+CS-8,y+CS-8]]){ctx.beginPath();ctx.arc(px,py,1.6,0,6.283);ctx.fill();}
    }
    ctx.restore();
  }
  function tap(x,y){
    if(over)return;
    const p=hit(x,y);if(!p)return;
    cursor={c:p[0],r:p[1]};
    if(grid[p[1]*5+p[0]]){update(score,'Case déjà occupée');return;}
    plant(p[0],p[1]);
  }
  function key(k){
    if(over)return;
    if(k==='ArrowLeft'||k==='ArrowRight'||k==='ArrowUp'||k==='ArrowDown'){
      if(k==='ArrowLeft')cursor.c=Math.max(0,cursor.c-1);else if(k==='ArrowRight')cursor.c=Math.min(4,cursor.c+1);else if(k==='ArrowUp')cursor.r=Math.max(0,cursor.r-1);else cursor.r=Math.min(4,cursor.r+1);
      update(score,'Curseur : ligne '+(cursor.r+1)+', colonne '+(cursor.c+1));return;
    }
    if(k==='Enter'||k===' '){const i=cursor.r*5+cursor.c;if(grid[i]){update(score,'Case déjà occupée');return;}plant(cursor.c,cursor.r);}
  }
  function empty(){
    const out=[];for(let r=0;r<5;r++)for(let c=0;c<5;c++)if(!grid[r*5+c])out.push([X0+CS/2+c*ST,Y0+CS/2+r*ST]);return out;
  }
  update(score,'Plantez une fleur');
  return {draw,tap,key,empty};
}
