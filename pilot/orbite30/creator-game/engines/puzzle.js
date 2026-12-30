function makeGame({ctx,seed,level,update,finish}){
  // Phare de nuit: rotate 5x5 optics so light travels from the left beacon to the right lighthouse.
  const SIZE=600,S=86,G=12,O=61,T=62,STEP=S+G;
  const DX=[0,1,0,-1],DY=[-1,0,1,0];
  const rot1=m=>((m<<1)|(m>>>3))&15;
  const rot=(m,k)=>{while(k-->0)m=rot1(m);return m};
  const cx=c=>O+c*STEP+S/2, cy=r=>T+r*STEP+S/2;
  update=typeof update==="function"?update:function(){};
  finish=typeof finish==="function"?finish:function(){};
  function rng(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
  const R=rng(seed>>>0);
  function findPath(sr,er,q){
    const occ=new Uint8Array(25),path=[[0,sr]];occ[sr*5]=1;
    function go(c,r,len,bends){
      if(c===4&&r===er)return len>=q.min&&len<=q.max&&bends>=q.minB;
      if(len>=q.max||len+Math.abs(4-c)+Math.abs(r-er)>q.max)return false;
      const od=[0,1,2,3];for(let i=3;i>0;i--){const j=Math.floor(R()*(i+1));const t=od[i];od[i]=od[j];od[j]=t;}
      for(const d of od){
        const nc=c+DX[d],nr=r+DY[d];if(nc<0||nc>4||nr<0||nr>4||(nc===4&&nr!==er))continue;
        const ni=nr*5+nc;if(occ[ni])continue;
        let add=0;
        if(len>=2){const [pc,pr]=path[len-2];let pd=0;for(let k=0;k<4;k++)if(c-pc===DX[k]&&r-pr===DY[k])pd=k;if(pd!==d)add=1;}
        let adj=false;for(let j=0;j<len-1;j++)if(Math.abs(path[j][0]-nc)+Math.abs(path[j][1]-nr)===1){adj=true;break;}
        if(adj)continue;
        occ[ni]=1;path.push([nc,nr]);
        if(go(nc,nr,len+1,bends+add))return true;
        path.pop();occ[ni]=0;
      }
      return false;
    }
    return go(0,sr,1,0)?path.slice():null;
  }
  const lv=Math.min(3,Math.max(1,level|0));
  const q=lv===1?{min:5,max:7,minB:0,pre:.34}:lv===2?{min:7,max:10,minB:1,pre:.1}:{min:9,max:13,minB:2,pre:0};
  let sr=2,er=2,path=lv===1?findPath(2,2,q):null;
  if(lv>1)for(let a=0;a<12&&!path;a++){sr=Math.floor(R()*5);er=Math.floor(R()*5);path=findPath(sr,er,q);}
  if(!path){sr=2;er=2;path=findPath(2,2,{min:5,max:7,minB:0});}
  const desired=new Array(25).fill(0),mask=new Array(25).fill(0),spin=new Array(25).fill(0),isPath=new Uint8Array(25);
  path.forEach(([c,r],i)=>{
    let m=0;
    if(i===0)m|=8;else{const [pc,pr]=path[i-1];for(let d=0;d<4;d++)if(pc-c===DX[d]&&pr-r===DY[d])m|=1<<d;}
    if(i===path.length-1)m|=2;else{const [nc,nr]=path[i+1];for(let d=0;d<4;d++)if(nc-c===DX[d]&&nr-r===DY[d])m|=1<<d;}
    const idx=r*5+c;desired[idx]=m;isPath[idx]=1;
  });
  const forced=Math.floor(R()*path.length);
  path.forEach(([c,r],i)=>{
    const idx=r*5+c,m=desired[idx];
    if(i===forced||R()>=q.pre){let a;do{a=rot(m,1+Math.floor(R()*3))}while(a===m);mask[idx]=a;}else mask[idx]=m;
  });
  for(let i=0;i<25;i++)spin[i]=Math.floor(R()*4);
  const stars=[];for(let i=0;i<32;i++)stars.push([R()*600,R()*560,.5+R()*1.2,R()*6.28]);
  function computeLit(){
    const seen=new Uint8Array(25),queue=[],s=sr*5;
    if(mask[s]&8){seen[s]=1;queue.push(s);}
    for(let h=0;h<queue.length;h++){
      const i=queue[h],r=(i/5)|0,c=i%5,m=mask[i];
      for(let d=0;d<4;d++)if(m&(1<<d)){
        const nr=r+DY[d],nc=c+DX[d];if(nr<0||nr>4||nc<0||nc>4)continue;
        const j=nr*5+nc;
        if((mask[j]&(1<<((d+2)&3)))&&!seen[j]){seen[j]=1;queue.push(j);}
      }
    }
    return seen;
  }
  const solTaps=[];
  for(let i=0;i<25;i++){if(!isPath[i])continue;let m=mask[i],k=0;while(m!==desired[i]&&k<4){m=rot1(m);k++;}for(let j=0;j<k;j++)solTaps.push([cx(i%5),cy((i/5)|0)]);}
  let moves=0,won=false,lit=computeLit(),sel=0,tick=0;
  for(const [c,r] of path){const i=r*5+c;if(mask[i]!==desired[i]){sel=i;break;}}
  const status=()=>moves+" coups · "+(lit[sr*5]?"lumière guidée":"cherche la lumière");
  const endI=er*5+4;
  update(0,"Fais pivoter les optiques");
  function act(i){
    if(won)return;
    moves++;sel=i;
    if(mask[i])mask[i]=rot1(mask[i]);else spin[i]=(spin[i]+1)&3;
    lit=computeLit();
    const win=!!lit[endI]&&!!(mask[endI]&2);
    if(win){won=true;const msg="Phare allumé en "+moves+" coups";update(moves,msg);finish(moves,msg);}
    else update(moves,status());
  }
  function tap(x,y){
    if(won)return;
    const c=Math.floor((x-O)/STEP),r=Math.floor((y-T)/STEP);if(c<0||c>4||r<0||r>4)return;
    const dx=x-O-c*STEP,dy=y-T-r*STEP;if(dx<0||dx>S||dy<0||dy>S)return;
    act(r*5+c);
  }
  function key(k){
    if(won)return;
    if(k==="Enter"||k===" "||k==="Spacebar"){act(sel);return;}
    let c=sel%5,r=(sel/5)|0;
    if(k==="ArrowLeft")c=Math.max(0,c-1);else if(k==="ArrowRight")c=Math.min(4,c+1);else if(k==="ArrowUp")r=Math.max(0,r-1);else if(k==="ArrowDown")r=Math.min(4,r+1);else return;
    sel=r*5+c;update(moves,status());
  }
  function rr(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
  function drawLighthouse(ly,on){
    const lx=566;
    if(on){
      const pulse=.92+.08*Math.sin(tick*.06),h=ctx.createRadialGradient(lx,ly,2,lx,ly,64*pulse);
      h.addColorStop(0,"rgba(255,232,158,.8)");h.addColorStop(.3,"rgba(255,195,86,.34)");h.addColorStop(1,"rgba(255,190,80,0)");ctx.fillStyle=h;ctx.beginPath();ctx.arc(lx,ly,68,0,6.2832);ctx.fill();
    }
    ctx.fillStyle="#111c45";ctx.strokeStyle="rgba(127,155,230,.28)";ctx.lineWidth=1.5;ctx.beginPath();ctx.ellipse(lx,ly+37,23,7,0,0,6.2832);ctx.fill();ctx.stroke();
    ctx.beginPath();ctx.moveTo(lx-7,ly+9);ctx.lineTo(lx+7,ly+9);ctx.lineTo(lx+15,ly+34);ctx.lineTo(lx-15,ly+34);ctx.closePath();
    const tg=ctx.createLinearGradient(lx-15,0,lx+15,0);tg.addColorStop(0,"#f4f1ff");tg.addColorStop(.45,"#cfd6f5");tg.addColorStop(1,"#7d8fc9");ctx.fillStyle=tg;ctx.fill();
    ctx.save();ctx.clip();ctx.fillStyle="rgba(34,53,122,.82)";ctx.fillRect(lx-20,ly+17,40,5.5);ctx.fillRect(lx-20,ly+27,40,4.5);ctx.restore();
    ctx.strokeStyle="rgba(35,52,110,.65)";ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(lx-7,ly+9);ctx.lineTo(lx-15,ly+34);ctx.lineTo(lx+15,ly+34);ctx.lineTo(lx+7,ly+9);ctx.stroke();
    ctx.fillStyle="#18244f";rr(lx-12,ly-11,24,3.5,1.5);ctx.fill();
    ctx.fillStyle="#1b2b5c";ctx.strokeStyle="rgba(140,170,255,.5)";rr(lx-10,ly-9,20,18,4);ctx.fill();ctx.stroke();
    const wg=ctx.createRadialGradient(lx-2,ly-2,1,lx,ly,10);
    if(on){wg.addColorStop(0,"#fffbe3");wg.addColorStop(.5,"#ffd66d");wg.addColorStop(1,"#f09a2e");}else{wg.addColorStop(0,"#a9bdf2");wg.addColorStop(.5,"#5d7bc7");wg.addColorStop(1,"#2a4185");}
    ctx.fillStyle=wg;ctx.beginPath();ctx.arc(lx,ly,7.2,0,6.2832);ctx.fill();
    ctx.strokeStyle=on?"rgba(120,65,10,.55)":"rgba(18,32,76,.7)";ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(lx,ly-7);ctx.lineTo(lx,ly+7);ctx.moveTo(lx-7,ly);ctx.lineTo(lx+7,ly);ctx.stroke();
    ctx.fillStyle="#16224d";ctx.strokeStyle="rgba(150,177,245,.55)";ctx.beginPath();ctx.moveTo(lx-12,ly-9);ctx.lineTo(lx,ly-27);ctx.lineTo(lx+12,ly-9);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle=on?"#ffe08a":"#a7bcec";ctx.beginPath();ctx.arc(lx,ly-28,2.2,0,6.2832);ctx.fill();
  }
  function draw(){
    tick++;ctx.save();
    let g=ctx.createLinearGradient(0,0,0,600);g.addColorStop(0,"#050919");g.addColorStop(.48,"#0a1230");g.addColorStop(1,"#101c4b");ctx.fillStyle=g;ctx.fillRect(0,0,600,600);
    let rg=ctx.createRadialGradient(300,220,20,300,220,430);rg.addColorStop(0,"rgba(58,86,178,.22)");rg.addColorStop(.6,"rgba(28,44,110,.08)");rg.addColorStop(1,"rgba(5,9,25,0)");ctx.fillStyle=rg;ctx.fillRect(0,0,600,600);
    for(let i=0;i<stars.length;i++){const s=stars[i];ctx.fillStyle="rgba(190,210,255,"+(.2+.22*Math.sin(tick*.02+s[3])).toFixed(3)+")";ctx.beginPath();ctx.arc(s[0],s[1],s[2],0,6.2832);ctx.fill();}
    ctx.strokeStyle="rgba(102,134,230,.16)";ctx.lineWidth=1.2;
    for(let j=0;j<4;j++){ctx.beginPath();for(let x=0;x<=600;x+=12){const y=553+j*12+Math.sin(x*.028+tick*.012+j*1.7)*3;if(x===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.stroke();}
    ctx.fillStyle="rgba(202,218,255,.5)";ctx.font="600 14px system-ui,sans-serif";ctx.textAlign="center";ctx.fillText("P H A R E   D E   N U I T",300,37);
    ctx.strokeStyle="rgba(255,214,120,.25)";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(175,32);ctx.lineTo(218,32);ctx.moveTo(382,32);ctx.lineTo(425,32);ctx.stroke();
    const sy=cy(sr),ly=cy(er),startI=sr*5,lampOn=!!lit[endI]&&!!(mask[endI]&2);
    // Source beacon on the left border.
    let sg=ctx.createLinearGradient(13,0,35,0);sg.addColorStop(0,"#1a2a62");sg.addColorStop(.5,"#31498e");sg.addColorStop(1,"#101b42");ctx.fillStyle=sg;ctx.strokeStyle="rgba(150,177,245,.5)";ctx.lineWidth=1.3;rr(13,sy-27,22,54,9);ctx.fill();ctx.stroke();
    ctx.fillStyle="rgba(205,222,255,.25)";rr(16,sy-24,3,48,1.5);ctx.fill();
    ctx.save();ctx.shadowColor="#ffc95c";ctx.shadowBlur=24;const og=ctx.createRadialGradient(23,sy-3,1,25,sy,9);og.addColorStop(0,"#fffbe0");og.addColorStop(.45,"#ffd568");og.addColorStop(1,"#e58520");ctx.fillStyle=og;ctx.beginPath();ctx.arc(25,sy,8.5,0,6.2832);ctx.fill();ctx.restore();
    ctx.strokeStyle="rgba(255,230,160,.75)";ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(25,sy,11.5,0,6.2832);ctx.stroke();
    drawLighthouse(ly,lampOn);
    // Rotating optic tiles.
    for(let r=0;r<5;r++)for(let c=0;c<5;c++){
      const i=r*5+c,x=O+c*STEP,y=T+r*STEP,on=!!lit[i],mx=cx(c),my=cy(r);
      ctx.save();
      if(i===sel&&!won){ctx.save();ctx.shadowColor="rgba(255,232,160,.9)";ctx.shadowBlur=15;ctx.strokeStyle="rgba(255,238,184,.92)";ctx.lineWidth=2.4;rr(x-4,y-4,S+8,S+8,18);ctx.stroke();ctx.restore();}
      ctx.shadowColor=on?"rgba(255,188,82,.55)":"rgba(0,0,0,.5)";ctx.shadowBlur=on?18:9;ctx.shadowOffsetY=on?0:5;
      const bg=ctx.createLinearGradient(x,y,x+S,y+S);
      if(on){bg.addColorStop(0,"#6b4a22");bg.addColorStop(.5,"#3a2919");bg.addColorStop(1,"#241913");}else{bg.addColorStop(0,"#263b7d");bg.addColorStop(.55,"#172759");bg.addColorStop(1,"#0e1738");}
      ctx.fillStyle=bg;rr(x,y,S,S,15);ctx.fill();ctx.shadowBlur=0;ctx.shadowOffsetY=0;
      ctx.lineWidth=on?2.2:1.5;ctx.strokeStyle=on?"rgba(255,222,140,.95)":"rgba(120,152,235,.55)";rr(x,y,S,S,15);ctx.stroke();
      ctx.strokeStyle=on?"rgba(255,246,210,.5)":"rgba(190,214,255,.28)";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x+15,y+3.5);ctx.lineTo(x+S-15,y+3.5);ctx.stroke();
      ctx.save();rr(x,y,S,S,15);ctx.clip();ctx.translate(mx,my);
      if(mask[i]){
        const m=mask[i];ctx.lineCap="round";ctx.lineJoin="round";
        ctx.strokeStyle=on?"#2c1807":"#091331";ctx.lineWidth=14;
        for(let d=0;d<4;d++)if(m&(1<<d)){ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(DX[d]*S/2,DY[d]*S/2);ctx.stroke();}
        if(on){ctx.shadowColor="#ffbe4d";ctx.shadowBlur=16;ctx.strokeStyle="#ffd978";}else{ctx.shadowColor="rgba(80,120,255,.45)";ctx.shadowBlur=5;ctx.strokeStyle="#7ea5ff";}
        ctx.lineWidth=on?6.2:5.2;
        for(let d=0;d<4;d++)if(m&(1<<d)){ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(DX[d]*S/2,DY[d]*S/2);ctx.stroke();}
        ctx.shadowBlur=0;
        const orb=ctx.createRadialGradient(-3,-3,1,0,0,14);
        if(on){orb.addColorStop(0,"#fffbe2");orb.addColorStop(.42,"#ffe07e");orb.addColorStop(1,"#b56b16");ctx.shadowColor="#ffcf66";ctx.shadowBlur=15;}else{orb.addColorStop(0,"#d8e5ff");orb.addColorStop(.5,"#6f93e8");orb.addColorStop(1,"#24356f");}
        ctx.fillStyle=orb;ctx.beginPath();ctx.arc(0,0,on?13.5:11.5,0,6.2832);ctx.fill();ctx.shadowBlur=0;
        ctx.lineWidth=1.8;ctx.strokeStyle=on?"rgba(255,247,200,.9)":"rgba(180,205,255,.75)";ctx.beginPath();ctx.arc(0,0,on?13.5:11.5,0,6.2832);ctx.stroke();
      }else{
        ctx.rotate(spin[i]*Math.PI/2);
        ctx.fillStyle="rgba(86,122,220,.16)";ctx.beginPath();ctx.arc(0,0,22,0,6.2832);ctx.fill();
        ctx.strokeStyle="rgba(117,153,240,.6)";ctx.lineWidth=1.7;ctx.lineCap="round";
        ctx.beginPath();ctx.arc(0,0,21,.3,4.46);ctx.stroke();
        ctx.beginPath();ctx.arc(0,0,12.5,3.61,7.38);ctx.stroke();
        ctx.strokeStyle="rgba(156,187,255,.72)";ctx.beginPath();ctx.moveTo(0,-18);ctx.lineTo(8,0);ctx.lineTo(0,18);ctx.lineTo(-8,0);ctx.closePath();ctx.stroke();
        ctx.strokeStyle="rgba(134,167,255,.5)";ctx.beginPath();ctx.moveTo(0,-23);ctx.lineTo(0,-29);ctx.stroke();
        ctx.fillStyle="rgba(166,193,255,.8)";ctx.beginPath();ctx.arc(0,-23,1.9,0,6.2832);ctx.fill();
      }
      ctx.restore();ctx.restore();
    }
    // Luminous bridges through the gaps and into both beacons.
    ctx.save();ctx.lineCap="round";ctx.strokeStyle="#ffdc82";ctx.lineWidth=5;ctx.shadowColor="#ffc456";ctx.shadowBlur=14;
    for(let r=0;r<5;r++)for(let c=0;c<5;c++){
      const i=r*5+c;if(!lit[i])continue;
      for(let d=1;d<=2;d++)if(mask[i]&(1<<d)){
        const nr=r+DY[d],nc=c+DX[d];if(nr<0||nr>4||nc<0||nc>4)continue;const j=nr*5+nc;
        if(lit[j]&&(mask[j]&(1<<((d+2)&3)))){const x1=cx(c)+DX[d]*S/2,y1=cy(r)+DY[d]*S/2;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x1+DX[d]*G,y1+DY[d]*G);ctx.stroke();}
      }
    }
    if(lit[startI]){ctx.beginPath();ctx.moveTo(34,sy);ctx.lineTo(O-2,sy);ctx.stroke();}
    if(lampOn){ctx.beginPath();ctx.moveTo(O+4*STEP+S+2,ly);ctx.lineTo(566-9,ly);ctx.stroke();}
    ctx.restore();
    ctx.restore();
  }
  return {draw,tap,key,solution:()=>solTaps.map(p=>[p[0],p[1]])};
}
