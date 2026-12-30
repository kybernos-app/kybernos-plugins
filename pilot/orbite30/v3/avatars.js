function drawBuddy(ctx,id,x,y,scale,dir,walk,time,gold){
  if(!ctx)return;
  ctx.save();
  try{
    const n=((id|0)%4+4)%4;
    const sc0=(scale==null||!isFinite(+scale)||+scale===0)?1:+scale;
    const d=(+dir<0)?-1:1;
    ctx.translate(+x||0,+y||0);
    ctx.scale(sc0*d,sc0);
    const w=Math.max(-4,Math.min(4,+walk||0));
    const t=+time||0;
    const k=w/4, ak=Math.abs(k), moving=ak>0.015;
    const ph=t*11+(w<0?Math.PI:0)+k*0.6;
    const sa=Math.sin(ph), sb=-sa;
    const ax=sa*ak*2.8, bx=-ax;
    const al=sa>0?sa*ak*1.5:0, bl=sb>0?sb*ak*1.5:0;
    const bob=moving?ak*(0.6+0.35*Math.abs(sa)):0;
    ctx.translate(0,-bob);
    ctx.lineJoin='round';
    ctx.lineCap='round';
    const G=!!gold;
    const bm=G?'#f4c34f':'#9c5e3e', bd=G?'#98600e':'#583121', bhi=G?'#ffe590':'#c9885d';
    const bmt=G?'#fff3b2':'#ffd45c', bst=G?'#b67b1c':'#6b3d29';
    const rr=(rx,ry,rw,rh,r)=>{
      r=Math.min(r,rw/2,rh/2);
      ctx.beginPath();ctx.moveTo(rx+r,ry);
      ctx.arcTo(rx+rw,ry,rx+rw,ry+rh,r);ctx.arcTo(rx+rw,ry+rh,rx,ry+rh,r);
      ctx.arcTo(rx,ry+rh,rx,ry,r);ctx.arcTo(rx,ry,rx+rw,ry,r);ctx.closePath();
    };
    const blob=(bx2,by2,rx,ry,c,s,l,rot)=>{
      ctx.beginPath();ctx.ellipse(bx2,by2,rx,ry,rot||0,0,6.2832);
      if(c){ctx.fillStyle=c;ctx.fill();}
      if(s){ctx.strokeStyle=s;ctx.lineWidth=l||1.5;ctx.stroke();}
    };
    const fill=c=>{ctx.fillStyle=c;ctx.fill();};
    const stroke=(c,l)=>{ctx.strokeStyle=c;ctx.lineWidth=l;ctx.stroke();};
    const fs=(f,s,l)=>{if(f){ctx.fillStyle=f;ctx.fill();}if(s){ctx.strokeStyle=s;ctx.lineWidth=l||1.5;ctx.stroke();}};
    const ln=(x1,y1,x2,y2,c,l)=>{ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);stroke(c,l);};
    const dot=(dx,dy,r,c)=>{ctx.beginPath();ctx.arc(dx,dy,r,0,6.2832);fill(c);};
    const eyeAt=(ex,ey,r,iris,dark,slit)=>{
      ctx.save();
      blob(ex,ey,r*0.84,r,dark||'#22141d',null,0,0);
      ctx.save();
      ctx.beginPath();ctx.ellipse(ex,ey,r*0.84,r,0,0,6.2832);ctx.clip();
      blob(ex+r*0.08,ey+r*0.2,r*0.64,r*0.72,iris,null,0,0);
      blob(ex+r*0.1,ey+r*0.08,r*(slit?0.24:0.37),r*0.58,'#160d18',null,0,0);
      ctx.restore();
      dot(ex-r*0.27,ey-r*0.34,r*0.32,'#ffffff');
      dot(ex+r*0.24,ey+r*0.28,r*0.145,'rgba(255,255,255,.86)');
      dot(ex-r*0.02,ey+r*0.46,r*0.08,'rgba(255,255,255,.5)');
      ctx.restore();
    };
    const scarfTail=(nx,ny,len,drop,main,dk,hi)=>{
      const wave=Math.sin(t*6.2+n*0.9)*(0.7+ak*1.4)+Math.sin(t*9.7+1.5)*ak*0.45;
      const kx=nx-8.3, ky=ny+0.6;
      ctx.save();
      ctx.lineCap='round';ctx.lineJoin='round';
      let ex=kx-len, ey=ny+drop+wave*1.5;
      ctx.beginPath();ctx.moveTo(kx,ky);
      ctx.bezierCurveTo(kx-len*0.28,ky-3.5+wave*0.5,kx-len*0.62,ny+drop+3.2-wave*0.9,ex,ey);
      stroke(dk,6.6);stroke(main,4.4);stroke(hi,1.15);
      let ex2=kx-len*0.74, ey2=ny+drop-3.5+wave*1.35;
      ctx.beginPath();ctx.moveTo(kx+0.4,ky+1.4);
      ctx.bezierCurveTo(kx-len*0.24,ny+5.3-wave*0.5,kx-len*0.48,ny+drop-5.8+wave*0.8,ex2,ey2);
      stroke(dk,5.8);stroke(main,3.7);stroke(hi,0.9);
      ctx.restore();
    };
    const scarfWrap=(nx,ny,ang,main,dk,hi)=>{
      ctx.save();
      ctx.translate(nx,ny);ctx.rotate(ang||0);
      rr(-10.5,-5,21,10,5);fill(main);stroke(dk,1.7);
      ctx.beginPath();ctx.moveTo(-3,-4.2);ctx.quadraticCurveTo(-4.6,-0.5,-3.2,3.2);stroke(dk,1.1);
      ctx.beginPath();ctx.moveTo(4,-4.2);ctx.quadraticCurveTo(2.7,-0.7,4.2,3.3);stroke(dk,1.05);
      ctx.beginPath();ctx.moveTo(-7.6,-2.7);ctx.quadraticCurveTo(0,-4.6,7.7,-2.7);stroke(hi,1.2);
      blob(-8.6,0.7,3.6,3.1,main,dk,1.4,0);
      dot(-9.3,-0.1,1.05,hi);
      ctx.restore();
    };
    const strap=(x1,y1,x2,y2)=>{
      ctx.save();
      ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);
      stroke(bd,3.2);stroke(G?'#ffe38c':'#c48960',1);
      ctx.restore();
    };
    const mailBag=(cx2,cy2,bw,bh,rot)=>{
      ctx.save();
      ctx.translate(cx2,cy2);ctx.rotate(rot||0);
      rr(-bw/2,-bh/2,bw,bh,Math.min(5,bh*0.32));fill(bm);stroke(bd,1.8);
      ctx.save();rr(-bw/2,-bh/2,bw,bh,Math.min(5,bh*0.32));ctx.clip();
      blob(bw*0.34,bh*0.14,bw*0.32,bh*0.8,'rgba(0,0,0,.14)',null,0,0);
      blob(-bw*0.35,bh*0.4,bw*0.4,bh*0.22,'rgba(255,255,255,.1)',null,0,0);
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(-bw/2+1.2,-bh/2+0.8);
      ctx.quadraticCurveTo(0,-bh/2-0.6,bw/2-1.2,-bh/2+0.8);
      ctx.lineTo(bw/2-1.4,-bh*0.12);
      ctx.quadraticCurveTo(bw*0.24,bh*0.05,0,bh*0.16);
      ctx.quadraticCurveTo(-bw*0.24,bh*0.05,-bw/2+1.4,-bh*0.12);
      ctx.closePath();fill(bhi);stroke(bd,1.45);
      ctx.beginPath();ctx.moveTo(-bw/2+3.2,-bh/2+2.6);ctx.quadraticCurveTo(0,-bh/2+3.4,bw/2-3.2,-bh/2+2.6);stroke('rgba(255,255,255,.35)',1);
      ctx.save();ctx.translate(0,-bh*0.19);
      rr(-3.9,-2.7,7.8,5.4,1.25);fill('#fff8e7');stroke('#7d4a26',0.9);
      ctx.beginPath();ctx.moveTo(-3.3,-2.05);ctx.lineTo(0,0.55);ctx.lineTo(3.3,-2.05);stroke('#b27a44',0.8);
      ctx.restore();
      blob(0,bh*0.15,2.15,2.15,bmt,bd,1.15,0);
      dot(-0.65,bh*0.15-0.65,0.72,'#fff9d4');
      ctx.restore();
    };

    if(n===0){
      // Pico, the orange mail fox.
      const outline='#49231f', orange='#ff873d', orangeDk='#de5b22', orangeLt='#ffb25e', cream='#fff0d4', creamDk='#e2b98d', dark='#41272b', earIn='#ffc29b';
      const sc=G?'#ffd15a':'#3fbde8', scD=G?'#a9680d':'#16618e', scH=G?'#fff3b0':'#cbf6ff';
      scarfTail(1,-27.3,20.5,2.4,sc,scD,scH);
      const tailPath=()=>{
        ctx.beginPath();ctx.moveTo(-6,-22);
        ctx.bezierCurveTo(-13,-17,-22,-20,-27,-28);
        ctx.bezierCurveTo(-30,-35,-28,-43,-22,-45);
        ctx.bezierCurveTo(-17,-46.5,-13,-42.5,-15,-37);
        ctx.bezierCurveTo(-17,-33,-22,-35,-22,-31);
        ctx.bezierCurveTo(-21,-27,-15,-26,-8.5,-27);
        ctx.closePath();
      };
      tailPath();fill(orange);stroke(outline,1.8);
      ctx.save();tailPath();ctx.clip();
      blob(-24.3,-40.2,7.3,7.3,cream,null,0,0.35);
      blob(-20.2,-43.2,3.1,3.1,'#fffaf0',null,0,0);
      ctx.restore();
      ctx.beginPath();ctx.moveTo(-9.5,-21.8);ctx.quadraticCurveTo(-15.5,-23,-20.3,-27.4);stroke('#c94d1d',1.1);
      ctx.beginPath();ctx.moveTo(-11.5,-18.6);ctx.quadraticCurveTo(-18,-20,-23,-25.7);stroke('#c94d1d',1);
      const legs=[[-4.2+ax,-al],[5.5+bx,-bl]];
      for(const p of legs){
        const lx=p[0], lift=p[1];
        rr(lx-3.2,-10,6.4,8,3);fs(orangeDk,outline,1.6);
        blob(lx+0.3,-3-lift,4.4,2.3,dark,outline,1.4,0);
        ln(lx+1.1,-3.9-lift,lx+1.9,-2.3-lift,'rgba(255,255,255,.18)',0.8);
      }
      ctx.beginPath();ctx.ellipse(0,-21,11.8,13.1,0,0,6.2832);
      const bg=ctx.createLinearGradient(-10,-34,10,-8);bg.addColorStop(0,orangeLt);bg.addColorStop(0.45,orange);bg.addColorStop(1,orangeDk);ctx.fillStyle=bg;ctx.fill();stroke(outline,1.8);
      blob(4.6,-19.2,6.7,9.3,cream,null,0,-0.1);
      ctx.beginPath();ctx.moveTo(2,-25);ctx.quadraticCurveTo(3,-23,5,-22.5);stroke(creamDk,1);
      ctx.beginPath();ctx.moveTo(4,-22);ctx.quadraticCurveTo(5,-20,7,-19.7);stroke(creamDk,0.9);
      strap(-2.5,-28.5,11,-17.5);
      blob(6.2,-19.8,3.4,2.6,orange,outline,1.4,-0.45);
      const earFar=()=>{ctx.beginPath();ctx.moveTo(-4.2,-42.5);ctx.bezierCurveTo(-6,-47,-5.2,-52,-2.8,-55.8);ctx.bezierCurveTo(1.5,-52.2,3.6,-48,4.2,-42.5);ctx.closePath();};
      earFar();fill(orangeDk);
      ctx.save();earFar();ctx.clip();blob(-1.9,-48.2,2.2,5,earIn,null,0,0.18);blob(-2.8,-54.5,3.9,3.5,dark,null,0,0);ctx.restore();
      earFar();stroke(outline,1.6);
      const earNear=()=>{ctx.beginPath();ctx.moveTo(5.2,-45);ctx.bezierCurveTo(7.2,-49.5,10.2,-54,13,-56.6);ctx.bezierCurveTo(15.2,-53,15.6,-48.2,14.2,-42.6);ctx.bezierCurveTo(11,-43,7.8,-44,5.2,-45);ctx.closePath();};
      earNear();fill(orange);
      ctx.save();earNear();ctx.clip();blob(11.3,-48.6,2.5,5.2,earIn,null,0,0.28);blob(12.8,-54.5,3.8,3.7,dark,null,0,0);blob(9.6,-45.9,2.3,1.1,'#ffe0c2',null,0,0.35);ctx.restore();
      earNear();stroke(outline,1.7);
      const headPath=()=>{
        ctx.beginPath();ctx.moveTo(-4.5,-39.8);
        ctx.bezierCurveTo(-6.5,-45.7,-1.2,-50,5.8,-49.6);
        ctx.bezierCurveTo(11,-49.5,16,-46.2,18,-42.2);
        ctx.bezierCurveTo(22.5,-41.3,27.4,-38,29.2,-34.2);
        ctx.bezierCurveTo(30.2,-32.2,28.8,-30.4,26.2,-30.4);
        ctx.bezierCurveTo(22.5,-29.7,16.5,-29,11.5,-27.7);
        ctx.bezierCurveTo(5.5,-25.9,-1.2,-27.8,-4.2,-32.3);
        ctx.bezierCurveTo(-6.3,-34.8,-6,-37.5,-4.5,-39.8);
        ctx.closePath();
      };
      headPath();
      const hg=ctx.createLinearGradient(-3,-48,24,-27);hg.addColorStop(0,orangeLt);hg.addColorStop(0.45,orange);hg.addColorStop(1,orangeDk);ctx.fillStyle=hg;ctx.fill();stroke(outline,1.85);
      ctx.save();headPath();ctx.clip();
      blob(10.5,-32.1,10.5,6,cream,null,0,-0.08);
      blob(21.5,-32.7,10,4.6,cream,null,0,-0.03);
      blob(4.8,-30.3,5.2,3.5,'#ffe6c3',null,0,0.2);
      ctx.restore();
      ctx.beginPath();ctx.moveTo(2.2,-49);ctx.bezierCurveTo(1.5,-51.7,3,-53.7,5.4,-52.2);ctx.bezierCurveTo(5.2,-54.3,8.2,-54.7,9.2,-52.4);ctx.bezierCurveTo(10,-50.6,8.4,-49.2,6.5,-48.8);ctx.bezierCurveTo(5,-48.5,3.3,-48.7,2.2,-49);ctx.closePath();fill(orangeLt);stroke(outline,1.4);
      blob(8.3,-35.6,2.6,1.5,'rgba(255,105,83,.32)',null,0,-0.1);
      eyeAt(14.3,-39.8,4.45,'#ffc653','#351c23',false);
      ctx.beginPath();ctx.moveTo(10.5,-45.2);ctx.quadraticCurveTo(14.8,-46.8,18.2,-44.8);stroke(outline,1.3);
      blob(29.1,-33.4,2.05,1.7,'#332127',null,0,-0.12);
      dot(28.55,-34,0.55,'rgba(255,255,255,.75)');
      ctx.beginPath();ctx.moveTo(28.4,-31.6);ctx.quadraticCurveTo(26.6,-29.3,24.2,-29.7);stroke(outline,1.1);
      ctx.beginPath();ctx.moveTo(24.2,-29.7);ctx.quadraticCurveTo(23.2,-29.2,22.8,-30);stroke(outline,1);
      dot(21.8,-31.5,0.42,'#d29a5e');dot(23.3,-30.7,0.42,'#d29a5e');
      scarfWrap(1,-28.6,-0.07,sc,scD,scH);
      mailBag(14.8,-12.6,15.2,13.2,-0.09);
      blob(8.7,-17.3,3.1,2.5,orange,outline,1.4,-0.3);
      dot(9.6,-17.2,0.8,orangeDk);
    }else if(n===1){
      // Moki, the mint long-eared hare.
      const outline='#1b5a53', mint='#77e2c0', mintLt='#bdfee7', mintDk='#3aae90', cream='#fff8e4', pink='#ff9db3', pinkDk='#cf5877', eyeDark='#173234';
      const sc=G?'#ffd15a':'#ff7f88', scD=G?'#a9680d':'#9d2e49', scH=G?'#fff3b0':'#ffd5d8';
      scarfTail(2,-29.2,20.5,2.6,sc,scD,scH);
      blob(-15.7,-17.2,5.3,5.8,'#effff7',outline,1.7,0);
      ctx.beginPath();ctx.arc(-16.8,-17.8,3,3.5,5.3);stroke(mintDk,1.05);
      ctx.beginPath();ctx.arc(-14.7,-15.4,2.3,3.3,5.5);stroke(mintDk,1);
      blob(-1+ax,-3.2-al,7.3,2.35,mint,outline,1.55,0);
      ln(2.6+ax,-3.1-al,4.3+ax,-3.1-al,outline,1);
      ln(1.6+ax,-2.1-al,3.2+ax,-2.1-al,outline,0.9);
      blob(9.3+bx,-3.1-bl,3.7,2.2,mintLt,outline,1.5,0);
      ctx.beginPath();ctx.ellipse(-1,-20.5,11.7,13,0,0,6.2832);
      const bg=ctx.createLinearGradient(-8,-34,8,-7);bg.addColorStop(0,mintLt);bg.addColorStop(0.45,mint);bg.addColorStop(1,mintDk);ctx.fillStyle=bg;ctx.fill();stroke(outline,1.8);
      blob(4.5,-21,6.3,9.7,cream,null,0,-0.08);
      ctx.beginPath();ctx.moveTo(2.4,-26.5);ctx.quadraticCurveTo(3.4,-24.8,5.4,-24.1);stroke('#e5ca9e',1);
      ctx.beginPath();ctx.moveTo(4.2,-23.5);ctx.quadraticCurveTo(5.2,-21.8,7.1,-21.2);stroke('#e5ca9e',0.9);
      ctx.beginPath();ctx.ellipse(-5.5,-12.8,7.2,8.8,0,0,6.2832);
      const hg=ctx.createLinearGradient(-11,-20,1,-5);hg.addColorStop(0,mintLt);hg.addColorStop(0.55,mint);hg.addColorStop(1,mintDk);ctx.fillStyle=hg;ctx.fill();stroke(outline,1.65);
      ctx.beginPath();ctx.arc(-5.2,-12.5,4.6,3.5,5.3);stroke('rgba(20,105,88,.45)',1.05);
      strap(0,-29.2,10,-17.6);
      const earFar=()=>{ctx.beginPath();ctx.moveTo(0.5,-45);ctx.bezierCurveTo(-3.5,-48.5,-4.5,-54.3,-1.8,-56.9);ctx.bezierCurveTo(2.2,-55.5,4.6,-50,5,-44.5);ctx.closePath();};
      earFar();fill(mintDk);
      ctx.save();earFar();ctx.clip();blob(-0.7,-51.2,1.85,4.9,pink,null,0,0.18);blob(-2.1,-54.2,1.4,2.5,'#ffd2dc',null,0,0.25);ctx.restore();
      earFar();stroke(outline,1.6);
      const earNear=()=>{ctx.beginPath();ctx.moveTo(5.4,-45.2);ctx.bezierCurveTo(6.6,-50.2,9.3,-55.5,12.2,-56.9);ctx.bezierCurveTo(15.1,-54,15.5,-48.4,12.3,-43.4);ctx.closePath();};
      earNear();
      const eg=ctx.createLinearGradient(6,-54,15,-44);eg.addColorStop(0,mintLt);eg.addColorStop(0.55,mint);eg.addColorStop(1,mintDk);ctx.fillStyle=eg;ctx.fill();
      ctx.save();earNear();ctx.clip();blob(11.3,-49,2.4,5.2,pink,null,0,0.2);blob(10.3,-52.6,1.25,2.2,'#ffd2dc',null,0,0.28);ctx.restore();
      earNear();stroke(outline,1.65);
      const headPath=()=>{
        ctx.beginPath();ctx.moveTo(-4,-39.8);
        ctx.bezierCurveTo(-4.5,-45.6,1,-50.3,8,-50.2);
        ctx.bezierCurveTo(14.2,-50.1,19,-46.5,20,-41.2);
        ctx.bezierCurveTo(23,-40.3,26,-37.6,25.7,-35);
        ctx.bezierCurveTo(25.4,-32.4,22,-31.4,18.3,-31.8);
        ctx.bezierCurveTo(14,-31,10.2,-29.4,5.4,-29.8);
        ctx.bezierCurveTo(0,-30.2,-4,-34.4,-4,-39.8);
        ctx.closePath();
      };
      headPath();
      const hg2=ctx.createLinearGradient(0,-49,20,-30);hg2.addColorStop(0,mintLt);hg2.addColorStop(0.5,mint);hg2.addColorStop(1,mintDk);ctx.fillStyle=hg2;ctx.fill();stroke(outline,1.85);
      ctx.save();headPath();ctx.clip();
      blob(16,-35.1,8.4,5.1,cream,null,0,-0.06);
      blob(12.2,-32.2,5.6,3.5,cream,null,0,0.04);
      ctx.restore();
      ctx.beginPath();ctx.moveTo(4.6,-48.8);ctx.bezierCurveTo(4.6,-51.5,6.4,-53.2,8.4,-52);ctx.bezierCurveTo(8,-53.8,10.7,-54.4,11.5,-52.3);ctx.bezierCurveTo(12.2,-50.4,10.4,-48.6,8.3,-48.2);ctx.bezierCurveTo(7,-48,5.7,-48.2,4.6,-48.8);ctx.closePath();fill(mintLt);stroke(outline,1.4);
      blob(8.7,-36.5,2.6,1.5,'rgba(255,125,145,.32)',null,0,-0.1);
      eyeAt(13.2,-41.2,4.4,'#25c3ad',eyeDark,false);
      ctx.beginPath();ctx.moveTo(9.8,-45.5);ctx.quadraticCurveTo(13.2,-46.8,16.3,-45);stroke(outline,1.2);
      blob(25,-36.1,1.95,1.5,pinkDk,null,0,-0.08);
      dot(24.35,-36.65,0.5,'rgba(255,255,255,.72)');
      ctx.beginPath();ctx.moveTo(24.6,-34.7);ctx.quadraticCurveTo(22,-33.1,19.8,-34.3);stroke(outline,1.05);
      ctx.beginPath();ctx.moveTo(19.8,-34.3);ctx.quadraticCurveTo(18.8,-33.8,18.3,-34.6);stroke(outline,1);
      rr(20.9,-33.5,2.2,2.5,0.7);fill('#fffdf5');stroke(outline,0.65);
      dot(21.2,-35.3,0.42,'#d6b184');dot(22.5,-34.4,0.42,'#d6b184');
      scarfWrap(2,-29.5,-0.06,sc,scD,scH);
      mailBag(14.2,-13.3,15.2,13.2,-0.07);
      blob(8.4,-17.6,3.1,2.5,mint,outline,1.4,-0.3);
      dot(9.3,-17.5,0.8,mintDk);
    }else if(n===2){
      // Plume, the purple nocturnal owl.
      const outline='#2a1854', purple='#8b6cf2', purpleLt='#bda9ff', purpleDk='#603fb8', deep='#44268f', belly='#efe7ff', talon='#ffc65a', talonDk='#7a4422';
      const sc=G?'#ffd15a':'#ff76a8', scD=G?'#a9680d':'#8f2e68', scH=G?'#fff3b0':'#ffd6e8';
      scarfTail(2,-24.6,20.2,2,sc,scD,scH);
      // Tail feathers.
      ctx.beginPath();ctx.moveTo(-4,-15);ctx.bezierCurveTo(-11,-15,-20,-12.5,-27.5,-8.5);ctx.bezierCurveTo(-28,-5.5,-24,-4.2,-21,-5.2);ctx.bezierCurveTo(-14,-7.5,-8,-10,-4,-13);ctx.closePath();fill(deep);stroke(outline,1.65);
      ctx.beginPath();ctx.moveTo(-4,-11);ctx.bezierCurveTo(-11,-10,-18,-7.5,-24,-3.6);ctx.bezierCurveTo(-23,-1.3,-19,-1.4,-16,-3);ctx.bezierCurveTo(-10,-5.2,-6,-7.5,-3,-9.5);ctx.closePath();fill(purpleDk);stroke(outline,1.65);
      ln(-6,-10.6,-19,-5,deep,1.05);ln(-5.5,-8.4,-16.5,-3.9,deep,1);
      ctx.beginPath();
      ctx.moveTo(0,-37.5);ctx.bezierCurveTo(8.5,-37.5,14,-31.5,14.2,-23);ctx.bezierCurveTo(14.5,-13,8.5,-6.2,0,-6.2);ctx.bezierCurveTo(-8.5,-6.2,-14.5,-13,-14.2,-23);ctx.bezierCurveTo(-14,-31.5,-8.5,-37.5,0,-37.5);ctx.closePath();
      const bg=ctx.createLinearGradient(-12,-36,12,-8);bg.addColorStop(0,purpleLt);bg.addColorStop(0.42,purple);bg.addColorStop(1,purpleDk);ctx.fillStyle=bg;ctx.fill();stroke(outline,1.85);
      blob(4.2,-20,8.3,10.8,belly,null,0,-0.08);
      const marks=[[1.8,-24.3],[7.2,-24.8],[3.5,-20],[8.6,-20.3],[5,-15.8]];
      for(const m of marks){ctx.beginPath();ctx.moveTo(m[0]-1.5,m[1]-1.2);ctx.quadraticCurveTo(m[0],m[1]+1,m[0]+1.5,m[1]-1.2);stroke('rgba(126,93,203,.48)',1.05);}
      // Near wing, folded at rest and fluttering during a run.
      const wingAng=moving?ak*0.18*Math.sin(t*13+ph*0.35):0;
      ctx.save();ctx.translate(-3.5,-28.5);ctx.rotate(wingAng);
      ctx.beginPath();ctx.moveTo(1,-2);ctx.bezierCurveTo(-4,-1,-10,2,-13,9);ctx.bezierCurveTo(-14,14,-12,19,-8.5,23.5);ctx.bezierCurveTo(-7,18,-5,16,-4,20.5);ctx.bezierCurveTo(-1,14,-0.5,8,1.5,2);ctx.closePath();
      const wg=ctx.createLinearGradient(0,-5,-11,22);wg.addColorStop(0,purpleLt);wg.addColorStop(0.5,purple);wg.addColorStop(1,purpleDk);ctx.fillStyle=wg;ctx.fill();stroke(outline,1.7);
      ctx.beginPath();ctx.moveTo(-1,5);ctx.quadraticCurveTo(-4,10,-3.4,16);stroke(deep,1.15);
      ctx.beginPath();ctx.moveTo(-5,4.5);ctx.quadraticCurveTo(-8,9,-7.2,13.5);stroke(deep,1.1);
      ctx.beginPath();ctx.moveTo(-8,4);ctx.quadraticCurveTo(-10,7,-11,9.5);stroke(deep,1);
      ctx.restore();
      const feet=[[-2.2+ax,-al],[7.4+bx,-bl]];
      for(const f of feet){
        const fx=f[0], lift=f[1];
        blob(fx+0.2,-4.5-lift,2.4,2.8,talon,talonDk,1.25,0);
        blob(fx-2.2,-2.15-lift,2.1,1.45,talon,talonDk,1.05,-0.15);
        blob(fx+0.3,-2.15-lift,2.15,1.45,talon,talonDk,1.05,0.05);
        blob(fx+2.7,-2.15-lift,2.1,1.45,talon,talonDk,1.05,0.15);
      }
      strap(5,-27.5,11,-17.3);
      // Ear tufts behind the round head.
      const tuftL=()=>{ctx.beginPath();ctx.moveTo(-8,-47.5);ctx.bezierCurveTo(-11.5,-50.5,-12,-54.6,-11,-56.8);ctx.bezierCurveTo(-7,-54.5,-3.5,-51.5,0,-48.5);ctx.closePath();};
      tuftL();fill(purpleDk);ctx.save();tuftL();ctx.clip();blob(-8.2,-51,2.2,4.2,purple,null,0,-0.35);ctx.restore();tuftL();stroke(outline,1.6);
      const tuftR=()=>{ctx.beginPath();ctx.moveTo(10,-48);ctx.bezierCurveTo(13,-51.5,15.5,-54.3,17.8,-56.3);ctx.bezierCurveTo(18.5,-53,18,-49,16.5,-45.8);ctx.closePath();};
      tuftR();fill(purpleDk);ctx.save();tuftR();ctx.clip();blob(15.4,-50.3,2.1,3.9,purple,null,0,0.3);ctx.restore();tuftR();stroke(outline,1.6);
      // Round owl head.
      ctx.beginPath();ctx.ellipse(5,-38.2,15.3,14.3,0,0,6.2832);
      const hg=ctx.createLinearGradient(-7,-51,18,-25);hg.addColorStop(0,purpleLt);hg.addColorStop(0.45,purple);hg.addColorStop(1,purpleDk);ctx.fillStyle=hg;ctx.fill();stroke(outline,1.9);
      ctx.save();ctx.beginPath();ctx.ellipse(5,-38.2,15.3,14.3,0,0,6.2832);ctx.clip();
      ctx.beginPath();ctx.moveTo(1.8,-49.6);ctx.quadraticCurveTo(5,-51.4,8.2,-49.7);stroke('rgba(235,226,255,.35)',1.15);
      ctx.beginPath();ctx.moveTo(-2.8,-47.5);ctx.quadraticCurveTo(-0.6,-49,-0.2,-47);stroke('rgba(68,38,143,.38)',1.05);
      ctx.beginPath();ctx.moveTo(9.5,-48.6);ctx.quadraticCurveTo(11.3,-48.6,12.2,-46.8);stroke('rgba(68,38,143,.38)',1.05);
      ctx.restore();
      // Facial discs and huge amber eyes.
      blob(3.2,-39.2,5.2,6.1,'#d1c0fb','rgba(42,24,84,.25)',0.9,0);
      blob(13.6,-38.8,6.65,7.3,'#ebe2ff','rgba(42,24,84,.32)',1,0);
      blob(3.3,-39.2,3.75,4.15,'rgba(255,207,79,.28)',null,0,0);
      blob(13.7,-38.8,5.15,5.65,'rgba(255,207,79,.25)',null,0,0);
      eyeAt(3.4,-39.1,3.65,'#ffcf4f','#3a215e',false);
      eyeAt(13.7,-38.8,5.05,'#ffd45c','#3a215e',false);
      ctx.beginPath();ctx.moveTo(-1.3,-43.7);ctx.quadraticCurveTo(2.2,-45.9,6,-44.1);stroke(outline,1.4);
      ctx.beginPath();ctx.moveTo(7.7,-44.3);ctx.quadraticCurveTo(12,-47.4,17.2,-44.2);stroke(outline,1.7);
      // Golden hooked beak.
      ctx.beginPath();ctx.moveTo(19.4,-37.8);ctx.quadraticCurveTo(24.8,-39.3,27.6,-35.1);ctx.quadraticCurveTo(27.8,-32.9,25.4,-32.2);ctx.quadraticCurveTo(22.2,-32.3,21,-35.1);ctx.quadraticCurveTo(20,-36.1,19.4,-37.8);ctx.closePath();
      const bkg=ctx.createLinearGradient(20,-38,27,-33);bkg.addColorStop(0,'#ffe27a');bkg.addColorStop(0.5,'#ffc24d');bkg.addColorStop(1,'#ff9340');ctx.fillStyle=bkg;ctx.fill();stroke('#572b28',1.5);
      ln(21.6,-36.3,24.6,-34.8,'rgba(255,250,210,.65)',1.1);
      scarfWrap(2,-24.6,-0.05,sc,scD,scH);
      mailBag(14.5,-11.5,15.5,13.5,0.05);
      blob(8.7,-17.5,3.1,2.5,purple,outline,1.4,-0.3);
      dot(9.6,-17.4,0.8,deep);
    }else{
      // Sol, the coral sun dragon.
      const outline='#5a2530', coral='#ff7d68', coralLt='#ffb07d', coralDk='#de4f59', deep='#b9374b', cream='#ffecb5', creamDk='#e6b45a';
      const sc=G?'#ffd15a':'#2cc5d2', scD=G?'#a9680d':'#116575', scH=G?'#fff3b0':'#c9f9ff';
      // Sun-sail wing behind the body.
      const wingAng=moving?ak*0.2*Math.sin(t*13+ph*0.3):0;
      ctx.save();ctx.translate(-5,-27);ctx.rotate(wingAng);
      ctx.beginPath();ctx.moveTo(0,1);ctx.bezierCurveTo(-4,-8,-11,-15,-20,-17);ctx.quadraticCurveTo(-18.5,-11,-14.5,-8);ctx.quadraticCurveTo(-15.5,-5,-12.5,-3);ctx.quadraticCurveTo(-9,0,-4,2);ctx.closePath();
      const wg=ctx.createLinearGradient(0,0,-20,-17);wg.addColorStop(0,'#ff9b61');wg.addColorStop(0.55,'#ffc559');wg.addColorStop(1,'#ffe58c');ctx.fillStyle=wg;ctx.fill();stroke(outline,1.7);
      ctx.beginPath();ctx.moveTo(-2,-2);ctx.quadraticCurveTo(-9,-9,-18,-15.5);stroke('#c9682e',1.15);
      ctx.beginPath();ctx.moveTo(-3,-1);ctx.quadraticCurveTo(-8,-4,-13,-7.2);stroke('#c9682e',1.05);
      ctx.beginPath();ctx.moveTo(-4,0);ctx.quadraticCurveTo(-7,-1,-11,-3);stroke('#c9682e',0.95);
      ctx.beginPath();ctx.moveTo(-2,-5);ctx.quadraticCurveTo(-7,-10.5,-12,-13.3);stroke('rgba(255,248,205,.6)',0.9);
      ctx.restore();
      // Curled tail with a little sun-flame.
      ctx.beginPath();ctx.moveTo(-7,-17.5);ctx.bezierCurveTo(-12,-12.5,-18,-10.5,-23.5,-13);ctx.bezierCurveTo(-26.8,-14.8,-27.5,-18.7,-25.2,-21.3);ctx.bezierCurveTo(-23.6,-23.1,-20.8,-22.6,-20.2,-20.6);
      stroke(outline,8.2);stroke(coralDk,5.6);stroke(coral,3.7);
      ctx.beginPath();ctx.moveTo(-9.5,-15.8);ctx.quadraticCurveTo(-15,-11.8,-20.5,-12.8);stroke(coralLt,1.1);
      ctx.beginPath();ctx.moveTo(-21.3,-21.8);ctx.bezierCurveTo(-25.8,-23.8,-25.2,-28.6,-21.4,-30.4);ctx.bezierCurveTo(-21.7,-28.3,-19.8,-27.2,-18.8,-25.2);ctx.bezierCurveTo(-17.8,-23,-19.2,-21.2,-21.3,-21.8);ctx.closePath();fill('#ffd45c');stroke('#8a4421',1.4);
      ctx.beginPath();ctx.moveTo(-21.5,-23.1);ctx.quadraticCurveTo(-22.8,-25.2,-21.6,-27.2);ctx.quadraticCurveTo(-20.1,-25.1,-20.3,-23.9);ctx.closePath();fill('#fff0a6');
      scarfTail(1,-26,20.5,2.5,sc,scD,scH);
      // Feet and little golden claws.
      const legs=[[-3.2+ax,-al],[6.8+bx,-bl]];
      for(const l of legs){
        const lx=l[0], lift=l[1];
        rr(lx-3.2,-10.5,6.4,8.2,3);fill(coralDk);stroke(outline,1.6);
        blob(lx+0.4,-3.05-lift,4.6,2.2,coralDk,outline,1.5,0);
        blob(lx+4.1,-3.0-lift,1.25,1.05,'#ffe08a',outline,0.75,0.25);
        blob(lx+2.8,-2.25-lift,1.05,0.9,'#ffe08a',outline,0.7,0.25);
        ln(lx+1.3,-3.45-lift,lx+2.4,-2.65-lift,'rgba(90,37,48,.55)',0.8);
      }
      // Plump coral body.
      ctx.beginPath();ctx.ellipse(-0.5,-20,12.4,13.7,0,0,6.2832);
      const bg=ctx.createLinearGradient(-10,-35,9,-7);bg.addColorStop(0,coralLt);bg.addColorStop(0.48,coral);bg.addColorStop(1,coralDk);ctx.fillStyle=bg;ctx.fill();stroke(outline,1.85);
      ctx.beginPath();ctx.ellipse(4.2,-18.6,7.4,9.5,0,0,6.2832);fill(cream);
      ctx.save();ctx.beginPath();ctx.ellipse(4.2,-18.6,7.4,9.5,0,0,6.2832);ctx.clip();
      ctx.beginPath();ctx.moveTo(-1,-23);ctx.quadraticCurveTo(4,-21.7,10,-23);stroke(creamDk,0.95);
      ctx.beginPath();ctx.moveTo(-1.5,-18.4);ctx.quadraticCurveTo(4,-17.2,10.8,-18.5);stroke(creamDk,0.95);
      ctx.beginPath();ctx.moveTo(-0.4,-14);ctx.quadraticCurveTo(4,-13,9.8,-14.2);stroke(creamDk,0.9);
      ctx.restore();
      // Two small sun-gold back fins.
      const fins=[[-11,-20.5,-17,-22.5,-11.7,-15.8],[-10.2,-15.8,-15.5,-15,-8.5,-10.5]];
      for(const f of fins){ctx.beginPath();ctx.moveTo(f[0],f[1]);ctx.lineTo(f[2],f[3]);ctx.lineTo(f[4],f[5]);ctx.closePath();fill('#ffd166');stroke(outline,1.35);}
      strap(-1.5,-28.3,10.8,-17.7);
      // Two golden horns.
      ctx.beginPath();ctx.moveTo(0.5,-44.5);ctx.bezierCurveTo(-2.5,-47,-4.4,-50.5,-4.2,-53.7);ctx.bezierCurveTo(-0.8,-52.3,3.2,-49.5,6.2,-45.8);ctx.closePath();fill('#f2b347');stroke(outline,1.5);
      ln(0.2,-45.7,1.2,-48.6,'rgba(255,236,165,.55)',0.85);
      ctx.beginPath();ctx.moveTo(8,-46.2);ctx.bezierCurveTo(6.5,-50,6.2,-53.4,7.7,-56);ctx.bezierCurveTo(11.2,-54.7,14.4,-50.8,15.8,-45.4);ctx.closePath();
      const hgd=ctx.createLinearGradient(6,-55,16,-46);hgd.addColorStop(0,'#fff0a4');hgd.addColorStop(0.5,'#ffd25e');hgd.addColorStop(1,'#ffb13e');ctx.fillStyle=hgd;ctx.fill();stroke(outline,1.6);
      ln(8.6,-49.4,9.1,-53.7,'rgba(190,110,25,.55)',1);
      ln(8.4,-50.2,8.2,-52.6,'rgba(255,250,210,.65)',0.8);
      // Little side fin behind the cheek.
      ctx.beginPath();ctx.moveTo(2,-40.5);ctx.bezierCurveTo(-2.2,-42.3,-6,-40.1,-6.6,-36.2);ctx.bezierCurveTo(-3.3,-36.5,-0.4,-38,2,-40.5);ctx.closePath();fill('#ffc96c');stroke(outline,1.4);
      // Rounded dragon head and snout.
      const headPath=()=>{
        ctx.beginPath();ctx.moveTo(-3.5,-34.5);
        ctx.bezierCurveTo(-4.7,-42.2,0.6,-49.5,8.8,-49.9);
        ctx.bezierCurveTo(15.2,-49.9,20,-46.2,21.8,-41.4);
        ctx.bezierCurveTo(25.4,-41.2,29.3,-39.2,30.3,-36.1);
        ctx.bezierCurveTo(31.1,-33.2,28.9,-30.4,25.6,-30.6);
        ctx.bezierCurveTo(21.2,-29.4,15,-27.9,9.8,-28.3);
        ctx.bezierCurveTo(3.2,-28.7,-2.5,-31.3,-3.5,-34.5);
        ctx.closePath();
      };
      headPath();
      const hg=ctx.createLinearGradient(-2,-48,24,-27);hg.addColorStop(0,coralLt);hg.addColorStop(0.46,coral);hg.addColorStop(1,deep);ctx.fillStyle=hg;ctx.fill();stroke(outline,1.85);
      ctx.save();headPath();ctx.clip();
      blob(21.6,-32.8,8.4,4.3,cream,null,0,-0.08);
      blob(13.5,-30.6,7,3,cream,null,0,0.05);
      blob(27.5,-35.8,3.2,2.2,'rgba(255,230,170,.35)',null,0,0);
      ctx.restore();
      // Tiny sun mark on the forehead.
      ctx.beginPath();ctx.moveTo(5.5,-49.2);ctx.lineTo(6.2,-47.5);ctx.lineTo(8,-46.8);ctx.lineTo(6.2,-46.1);ctx.lineTo(5.5,-44.4);ctx.lineTo(4.8,-46.1);ctx.lineTo(3,-46.8);ctx.lineTo(4.8,-47.5);ctx.closePath();fill('#ffe58c');stroke('rgba(150,75,30,.32)',0.6);
      blob(9.5,-35.9,2.7,1.5,'rgba(255,225,140,.5)',null,0,-0.1);
      dot(7.6,-39.7,0.62,'rgba(255,224,150,.42)');dot(9.2,-41.5,0.52,'rgba(255,224,150,.42)');
      eyeAt(15.1,-40.2,4.4,'#ffd95a','#3a1b24',true);
      ctx.beginPath();ctx.moveTo(10.2,-45.3);ctx.quadraticCurveTo(14.6,-47.5,19.4,-44.4);stroke(outline,1.35);
      blob(27.3,-35.6,0.72,0.52,'#7a3330',null,0,-0.2);
      ctx.beginPath();ctx.moveTo(29.6,-33.4);ctx.quadraticCurveTo(26,-30.1,21.2,-31.6);stroke(outline,1.15);
      ctx.beginPath();ctx.moveTo(21.2,-31.6);ctx.quadraticCurveTo(20,-31.1,19.4,-32);stroke(outline,1);
      dot(22.8,-34.3,0.42,'#d99a55');dot(24.4,-34.8,0.42,'#d99a55');
      scarfWrap(1,-25.8,-0.05,sc,scD,scH);
      mailBag(14.8,-12.6,15.4,13.4,-0.05);
      blob(9.2,-17.5,3.2,2.6,coral,outline,1.4,-0.3);
      dot(10.1,-17.4,0.8,deep);
    }
  }finally{
    ctx.restore();
  }
}
