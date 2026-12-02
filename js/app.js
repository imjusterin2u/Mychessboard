// ================= APP =================
var $=function(id){return document.getElementById(id);};
var GLYPH={K:'♚',Q:'♛',R:'♜',B:'♝',N:'♞',P:'♟'};
var VS='︎';
var NAMES={P:'Pawn',N:'Knight',B:'Bishop',R:'Rook',Q:'Queen',K:'King'};
var LEVELS=[null,
  {name:'Beginner',  depth:1,time:250, margin:300,blunder:.45},
  {name:'Rookie',    depth:1,time:300, margin:200,blunder:.33},
  {name:'Learner',   depth:2,time:400, margin:140,blunder:.24},
  {name:'Explorer',  depth:2,time:500, margin:100,blunder:.17},
  {name:'Challenger',depth:2,time:600, margin:70, blunder:.11},
  {name:'Strategist',depth:3,time:800, margin:45, blunder:.07},
  {name:'Tactician', depth:3,time:1000,margin:25, blunder:.04},
  {name:'Expert',    depth:3,time:1300,margin:12, blunder:.02},
  {name:'Master',    depth:4,time:1600,margin:5,  blunder:.01},
  {name:'Grandmaster',depth:4,time:2200,margin:0, blunder:0}
];
var store={
  get:function(k,d){try{var v=localStorage.getItem('mcb_'+k);return v?JSON.parse(v):d;}catch(e){return d;}},
  set:function(k,v){try{localStorage.setItem('mcb_'+k,JSON.stringify(v));}catch(e){}},
  del:function(k){try{localStorage.removeItem('mcb_'+k);}catch(e){}}
};
var S={
  g:new Chess(),mode:'cpu',player:'w',level:store.get('level',3),coach:store.get('coach',true),
  stats:store.get('stats',{w:0,l:0,d:0}),uci:[],sans:[],grades:[],hintsUsed:0,
  selected:-1,legal:[],targets:[],hint:null,hintStage:0,threat:null,lastMove:null,
  analysis:null,analysisPromise:null,analysisPly:-1,busy:false,paused:null,over:null,token:0,
  cursor:-1,engineScore:0,room:null
};
function opp(c){return c==='w'?'b':'w';}
function colorName(c){return c==='w'?'White':'Black';}
function otherName(){return S.mode==='cpu'?'the computer':'your opponent';}
function OtherName(){return S.mode==='cpu'?'The computer':'Your opponent';}

// ---------- Worker (keeps the screen smooth while the computer thinks) ----------
var worker=null,reqId=0,pending={};
try{
  worker=new Worker('js/engine-worker.js?v=2');
  worker.onmessage=function(e){var p=pending[e.data.id];if(p){delete pending[e.data.id];p.resolve(e.data.res);}};
  worker.onerror=function(){worker=null;Object.keys(pending).forEach(function(id){var p=pending[id];delete pending[id];p.resolve(syncAnalyze(p.moves,p.depth,p.time));});};
}catch(e){worker=null;}
function syncAnalyze(moves,depth,time){
  var g=new Chess();for(var i=0;i<moves.length;i++)g.make(g.findUci(moves[i]));
  return analyzeRoot(g,depth,time).map(function(x){return{uci:toUci(x.m),score:x.score};});
}
function analyze(depth,time){
  var moves=S.uci.slice();
  return new Promise(function(resolve){
    if(worker){var id=++reqId;pending[id]={resolve:resolve,moves:moves,depth:depth,time:time};worker.postMessage({id:id,moves:moves,depth:depth,time:time});}
    else setTimeout(function(){resolve(syncAnalyze(moves,depth,time));},30);
  });
}

// ---------- Rendering ----------
function sizeBoard(){var b=$('board');document.documentElement.style.setProperty('--sq',(b.clientWidth/8)+'px');}
window.addEventListener('resize',function(){sizeBoard();});
function flipped(){return S.player==='b';}
function displayPos(sq){var r=sq>>3,c=sq&7;return flipped()?{row:7-r,col:7-c}:{row:r,col:c};}

function render(){
  var g=S.g,b=g.board,flip=flipped(),el=$('board');
  el.innerHTML='';
  var checkSq=g.inCheck()?g.kingSq(g.turn):-1;
  for(var i=0;i<64;i++){
    var sq=flip?63-i:i,r=sq>>3,c=sq&7,d=document.createElement('div');
    var cls='sq '+((r+c)%2?'dark':'light');
    if(S.lastMove&&(S.lastMove.from===sq||S.lastMove.to===sq))cls+=' last';
    if(S.selected===sq)cls+=' sel';
    if(S.targets.indexOf(sq)>=0)cls+=' target'+((b[sq]||(S.legal.some(function(m){return m.to===sq&&m.flag==='ep';})))?' cap':'');
    if(S.hint&&(S.hint.from===sq||(S.hintStage>1&&S.hint.to===sq)))cls+=' hint';
    if(sq===checkSq)cls+=' check';
    if(S.cursor===sq)cls+=' cursor';
    d.className=cls;d.dataset.sq=sq;d.setAttribute('role','button');
    var p=b[sq];
    d.setAttribute('aria-label',sqName(sq)+(p?', '+colorName(colorOf(p))+' '+NAMES[p.toUpperCase()]:', empty'));
    if(p){var s=document.createElement('span');s.className='piece '+colorOf(p);s.textContent=GLYPH[p.toUpperCase()]+VS;d.appendChild(s);}
    if(i>=56){var f=document.createElement('span');f.className='coord f';f.textContent=FILES[c];d.appendChild(f);}
    if(i%8===0){var rk=document.createElement('span');rk.className='coord r';rk.textContent=8-r;d.appendChild(rk);}
    d.addEventListener('click',(function(q){return function(){S.cursor=-1;onSquare(q);};})(sq));
    el.appendChild(d);
  }
  // arrows
  var arrows=[];
  if(S.hint&&S.hintStage>1)arrows.push({from:S.hint.from,to:S.hint.to,color:'#2F7DF6'});
  if(S.threat)arrows.push({from:S.threat.from,to:S.threat.to,color:'#E23B3B'});
  if(arrows.length){
    var ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
    svg.setAttribute('class','arrows');svg.setAttribute('viewBox','0 0 8 8');
    var defs=document.createElementNS(ns,'defs');svg.appendChild(defs);
    arrows.forEach(function(a,k){
      var mk=document.createElementNS(ns,'marker');mk.setAttribute('id','ah'+k);mk.setAttribute('markerWidth','3');mk.setAttribute('markerHeight','3');
      mk.setAttribute('refX','1.5');mk.setAttribute('refY','1.5');mk.setAttribute('orient','auto');
      var path=document.createElementNS(ns,'path');path.setAttribute('d','M0,0 L3,1.5 L0,3 z');path.setAttribute('fill',a.color);mk.appendChild(path);defs.appendChild(mk);
      var A=displayPos(a.from),B=displayPos(a.to),x1=A.col+.5,y1=A.row+.5,x2=B.col+.5,y2=B.row+.5;
      var dx=x2-x1,dy=y2-y1,len=Math.sqrt(dx*dx+dy*dy);x2-=dx/len*.38;y2-=dy/len*.38;
      var line=document.createElementNS(ns,'line');
      line.setAttribute('x1',x1);line.setAttribute('y1',y1);line.setAttribute('x2',x2);line.setAttribute('y2',y2);
      line.setAttribute('stroke',a.color);line.setAttribute('stroke-width','.16');line.setAttribute('stroke-linecap','round');
      line.setAttribute('opacity','.85');line.setAttribute('marker-end','url(#ah'+k+')');svg.appendChild(line);
    });
    el.appendChild(svg);
  }
  renderSide();
}
function renderCaptured(){
  var start={P:8,N:2,B:2,R:2,Q:1},count={w:{P:0,N:0,B:0,R:0,Q:0},b:{P:0,N:0,B:0,R:0,Q:0}},mat={w:0,b:0};
  S.g.board.forEach(function(p){if(!p||p==='K'||p==='k')return;var c=colorOf(p),T=p.toUpperCase();count[c][T]++;mat[c]+=PV[T];});
  function lost(c){var s='';['Q','R','B','N','P'].forEach(function(T){var n=Math.max(0,start[T]-count[c][T]);for(var i=0;i<n;i++)s+=GLYPH[T]+VS;});return s;}
  var me=S.player,them=opp(me),diff=Math.round((mat[me]-mat[them])/100);
  // pieces I captured = pieces the opponent lost
  $('captBottom').innerHTML='<span class="piece '+them+'" style="font-size:1.35rem">'+lost(them)+'</span>'+(diff>0?'<span class="adv">+'+diff+'</span>':'');
  $('captTop').innerHTML='<span class="piece '+me+'" style="font-size:1.35rem">'+lost(me)+'</span>'+(diff<0?'<span class="adv">+'+(-diff)+'</span>':'');
}
function renderSide(){
  renderCaptured();
  var lv=LEVELS[S.level];
  $('levelChip').textContent=S.mode==='cpu'?((S.lesson?'Lesson · ':'')+'Level '+S.level+' · '+lv.name):'Two-device game';
  var stt=S.lesson?L.stats:S.stats;
  $('statsChip').textContent='W '+stt.w+' · L '+stt.l+' · D '+stt.d;
  var mv=$('moves'),h='';
  for(var i=0;i<S.sans.length;i+=2)h+='<span class="n">'+(i/2+1)+'.</span><span>'+S.sans[i]+'</span><span>'+(S.sans[i+1]||'')+'</span>';
  mv.innerHTML=h;mv.scrollTop=mv.scrollHeight;
  var myTurn=S.g.turn===S.player&&!S.over;
  $('hintBtn').disabled=!myTurn||S.busy||(S.lesson&&!lessonCanMove());
  $('undoBtn').disabled=!!S.over||!canTakeBack();
  if(S.mode==='online'){
    var bar=$('onlineBar');bar.className='online on';
    bar.innerHTML='<span class="dot '+(S.room&&S.room.live?'live':'')+'"></span>Room <b>'+S.room.code+'</b> · you are '+colorName(S.player)+
      (S.room.oppHere?' · opponent connected':' · waiting for opponent…');
  }else $('onlineBar').className='online';
}
function setStatus(t,sub){$('status').textContent=t;$('substatus').textContent=sub||'';}
function setCoach(html){$('coach').innerHTML=html;}
function updateEval(scoreForMover,mover){
  var MATE_=MATE,w=mover==='w'?scoreForMover:-scoreForMover,mine=S.player==='w'?w:-w,pct,txt;
  if(Math.abs(w)>=MATE_-200){pct=w>0?100:0;txt=mine>0?'You have a checkmate coming!':OtherName()+' has a checkmate coming!';}
  else{var c=Math.max(-1000,Math.min(1000,w));pct=50+c/20;
    var a=Math.abs(mine);
    txt=a<60?'Even game':a<200?(mine>0?'You are a little ahead':OtherName()+' is a little ahead'):a<500?(mine>0?'You are ahead':OtherName()+' is ahead'):(mine>0?'You are way ahead!':OtherName()+' is way ahead');}
  // bar shows White's share; flip when player is black so "your" side is the white part
  $('evalFill').style.width=(S.player==='w'?pct:100-pct)+'%';
  $('evalText').textContent=txt;
}

// ---------- Interaction ----------
function canMoveNow(){
  if(S.over||S.busy||S.paused)return false;
  if(S.lesson&&!lessonCanMove())return false;
  return S.g.turn===S.player;
}
function onSquare(sq){
  if(!canMoveNow())return;
  var g=S.g,p=g.board[sq];
  if(S.selected>=0&&S.targets.indexOf(sq)>=0){
    var cands=S.legal.filter(function(m){return m.from===S.selected&&m.to===sq;});
    if(cands.length>1){choosePromotion(cands);return;}
    commitMove(cands[0]);return;
  }
  if(p&&colorOf(p)===S.player){
    S.selected=sq;S.legal=g.moves();S.targets=S.legal.filter(function(m){return m.from===sq;}).map(function(m){return m.to;});
  }else{S.selected=-1;S.targets=[];}
  render();
}
function choosePromotion(cands){
  var box=$('promoBtns');box.innerHTML='';
  ['Q','R','B','N'].forEach(function(T){
    var bt=document.createElement('button');bt.innerHTML='<span class="piece '+S.player+'" style="font-size:3rem">'+GLYPH[T]+VS+'</span>';
    bt.setAttribute('aria-label',NAMES[T]);
    bt.onclick=function(){$('promoModal').classList.remove('open');commitMove(cands.filter(function(m){return m.promo===T;})[0]);};
    box.appendChild(bt);
  });
  $('promoModal').classList.add('open');
}
function clearSel(){S.selected=-1;S.targets=[];S.legal=[];}
function applyMove(m){
  var san=S.g.san(m);S.g.make(m);S.uci.push(toUci(m));S.sans.push(san);S.lastMove=m;
  clearSel();S.hint=null;S.hintStage=0;S.threat=null;
}
function commitMove(m){
  if(S.mode==='online'){onlineMove(m);return;}
  playerMove(m);
}

// ---------- Vs computer flow ----------
function saveGame(){
  if(S.lesson){lessonSaveGame();return;}
  cloudAutoSave();
  if(S.mode!=='cpu')return;
  if(S.over){store.del('game');return;}
  store.set('game',{player:S.player,uci:S.uci,grades:S.grades,hintsUsed:S.hintsUsed,saveId:S.saveId,saveName:S.saveName});
}
function nextTurn(){
  var st=S.g.status();
  if(st.over){endGame(st);return;}
  if(S.mode==='online'){onlineStatus();render();return;}
  if(S.g.turn===S.player){
    startPlayerAnalysis();
    setStatus('Your move',S.g.inCheck()?'Your King is in check!':'');
    if(S.lesson)lessonPlayerTurn();
    render();
  }else engineTurn(null);
}
function startPlayerAnalysis(){
  var ply=S.uci.length,tok=S.token;S.analysis=null;S.analysisPly=ply;
  S.analysisPromise=analyze(3,900).then(function(res){
    if(ply===S.uci.length&&tok===S.token){S.analysis=res;if(res.length)updateEval(res[0].score,S.g.turn);}
    return res;
  });
}
function gradeOf(loss,isBest,bestScore,myScore){
  if(bestScore>=MATE-50&&myScore<MATE-50)return{key:'mistake',label:'⚠️ You missed a checkmate!'};
  if(isBest||loss<=15)return{key:'great',label:'⭐ Great move!'};
  if(loss<=50)return{key:'good',label:'✅ Good move.'};
  if(loss<=120)return{key:'okay',label:'🤏 Okay move.'};
  if(loss<=250)return{key:'mistake',label:'⚠️ Mistake.'};
  return{key:'blunder',label:'🛑 Big mistake!'};
}
function playerMove(m){
  var tok=S.token,ply=S.uci.length,pre=S.analysisPromise,preply=S.analysisPly;
  var bestSan=null;
  var u=toUci(m);
  // capture best move SAN from the current position before moving
  var snapshotBest=function(ana){if(ana&&ana.length){var bm=S.g.findUci(ana[0].uci);return bm?S.g.san(bm):null;}return null;};
  if(S.analysis)bestSan=snapshotBest(S.analysis);
  var preGame=S.analysis?null:new Chess();
  if(preGame){for(var i=0;i<S.uci.length;i++)preGame.make(preGame.findUci(S.uci[i]));}
  applyMove(m);if(S.lesson)lessonAfterPlayerMove(m);saveGame();render();
  setStatus(S.mode==='cpu'?'Computer is thinking…':'');
  S.busy=true;render();
  Promise.resolve(pre).then(function(ana){
    if(tok!==S.token)return;
    var grade=null;
    if(ana&&ana.length&&preply===ply){
      if(!bestSan&&preGame){var bm=preGame.findUci(ana[0].uci);bestSan=bm?preGame.san(bm):null;}
      var mine=null;for(var i=0;i<ana.length;i++)if(ana[i].uci===u){mine=ana[i];break;}
      if(mine){var loss=Math.max(0,ana[0].score-mine.score);
        grade=gradeOf(loss,ana[0].uci===u,ana[0].score,mine.score);grade.loss=loss;grade.bestSan=bestSan;grade.bestUci=ana[0].uci;
        S.grades.push({ply:ply,loss:Math.min(loss,1000),key:grade.key});saveGame();}
    }
    var st=S.g.status();
    if(st.over){S.busy=false;if(grade&&grade.key==='great')setCoach(grade.label);endGame(st);return;}
    engineTurn(grade);
  });
}
function effectiveLevel(engineScore){
  var lv=S.level;
  if(engineScore>1500)lv=Math.max(lv,4);       // clearly won: finish the game
  else if(engineScore>800)lv-=2;else if(engineScore>400)lv-=1;
  else if(engineScore<-500)lv+=1;              // student is crushing it: push back a little
  return Math.max(1,Math.min(10,lv));
}
function pickMove(res){
  var cfg=LEVELS[effectiveLevel(res[0].score)],best=res[0].score;
  if(best>=MATE-3&&S.level>=3)return res[0]; // takes a mate it can see
  if(res.length>1&&Math.random()<cfg.blunder){
    var wide=Math.max(cfg.margin*3,150),pool=res.filter(function(r){return r.score>=best-wide;}).slice(1);
    if(!pool.length)pool=res.slice(1);
    return pool[Math.floor(Math.random()*pool.length)];
  }
  var good=res.filter(function(r){return r.score>=best-cfg.margin;});
  return good[Math.floor(Math.random()*good.length)];
}
function engineTurn(grade){
  S.busy=true;setStatus('Computer is thinking…');render();
  var tok=S.token,ply=S.uci.length,cfg=LEVELS[S.level],t0=Date.now();
  // the coach looks a bit deeper than weak levels so explanations are trustworthy
  var depth=Math.max(cfg.depth,grade&&S.coach?2:1,S.engineScore>1500?3:1);
  analyze(depth,cfg.time).then(function(res){
    if(tok!==S.token||ply!==S.uci.length)return;
    if(!res.length){S.busy=false;nextTurn();return;}
    S.engineScore=res[0].score;updateEval(res[0].score,S.g.turn);
    if(grade){
      var msg=grade.label;
      if((grade.key==='mistake'||grade.key==='blunder')&&S.coach){
        msg+=' '+explainThreat(res[0]);
        if(grade.bestSan)msg+=' A better move was <b>'+grade.bestSan+'</b>.';
        if(grade.key==='blunder'){
          S.busy=false;S.paused={res:res};
          setStatus('Coach says: wait!');
          setCoach(msg+'<div class="row"><button class="blue" id="tbBtn">↩ Take it back</button><button id="kpBtn">Keep playing</button></div>');
          $('tbBtn').onclick=function(){takeBack();};
          $('kpBtn').onclick=function(){var p=S.paused;S.paused=null;S.threat=null;S.busy=true;render();doEngineMove(p.res,tok);};
          render();return;
        }
        render();
      }else if(grade.key==='okay'&&grade.bestSan)msg+=' <b>'+grade.bestSan+'</b> was a little better.';
      setCoach(msg);
    }
    var wait=Math.max(0,450-(Date.now()-t0));
    setTimeout(function(){if(tok===S.token)doEngineMove(res,tok);},wait);
  });
}
function explainThreat(reply){
  var m=S.g.findUci(reply.uci);if(!m)return'';
  var san=S.g.san(m);S.threat={from:m.from,to:m.to};
  if(reply.score>=MATE-50){return 'Now '+otherName()+' can checkmate'+(reply.score>=MATE-1?' with <b>'+san+'</b>':' soon')+'.';}
  if(m.captured)return OtherName()+' can play <b>'+san+'</b> and take your '+NAMES[m.captured.toUpperCase()]+' (red arrow).';
  return OtherName()+' has a strong answer: <b>'+san+'</b> (red arrow).';
}
function doEngineMove(res,tok){
  if(tok!==S.token)return;
  var pick=pickMove(res),m=S.g.findUci(pick.uci);
  var keepThreat=null;
  applyMove(m);S.threat=keepThreat;S.busy=false;saveGame();
  nextTurn();
}

// ---------- Hints ----------
function describeMove(g,m){
  var us=g.turn,them=opp(us),T=m.piece.toUpperCase(),reasons=[];
  var wasDanger=inDanger(g,m.from,us),targetDefended=g.attacked(m.to,them);
  g.make(m,true);
  var check=g.inCheck(),mate=check&&g.moves().length===0,threat=null,safeNow=!inDanger(g,m.to,us);
  for(var s=0;s<64;s++){var p=g.board[s];if(!p||colorOf(p)!==them||p.toUpperCase()==='K')continue;
    if(g.attackers(s,us).indexOf(m.to)>=0&&(PV[p.toUpperCase()]>PV[T]||!g.attacked(s,them))){threat=p.toUpperCase();break;}}
  g.undo();
  if(mate)return 'it is <b>checkmate</b> — you win! 🏆';
  if(m.flag==='castle')reasons.push('castling tucks your King into safety and brings your Rook into the game');
  if(m.promo)reasons.push('your pawn turns into a '+NAMES[m.promo]);
  if(m.captured){var cv=PV[m.captured.toUpperCase()];
    reasons.push('it captures '+colorName(them)+'’s '+NAMES[m.captured.toUpperCase()]+(!targetDefended?' for free':(cv>PV[T]?' — a great trade':'')));}
  if(wasDanger&&!m.captured&&safeNow&&m.flag!=='castle')reasons.push('your '+NAMES[T]+' was in danger, and this moves it to safety');
  if(check)reasons.push('it puts the '+colorName(them)+' King in check');
  if(threat&&!m.captured)reasons.push('it attacks the '+colorName(them)+' '+NAMES[threat]);
  if(!reasons.length){
    var back=us==='w'?7:0;
    if((T==='N'||T==='B')&&(m.from>>3)===back)reasons.push('it develops a piece toward the center');
    else if(T==='P'&&[27,28,35,36].indexOf(m.to)>=0)reasons.push('it grabs space in the center');
    else reasons.push('it makes your position stronger without giving anything away');
  }
  return reasons.slice(0,2).join(', and ');
}
function inDanger(g,sq,color){
  var p=g.board[sq];if(!p)return false;var att=g.attackers(sq,opp(color));if(!att.length)return false;
  if(!g.attacked(sq,color))return true;
  var v=PV[p.toUpperCase()];return att.some(function(a){var ap=g.board[a].toUpperCase();return ap!=='K'&&PV[ap]<v;});
}
function showHint(){
  if(!(S.g.turn===S.player&&!S.over&&!S.busy&&!S.paused))return;
  var go=function(ana){
    if(!ana||!ana.length||S.g.turn!==S.player)return;
    var m=S.g.findUci(ana[0].uci);if(!m)return;
    S.hint={from:m.from,to:m.to};
    if(S.hintStage===0){S.hintStage=1;S.hintsUsed++;
      setCoach('💡 Look at your <b>'+NAMES[m.piece.toUpperCase()]+'</b> on <b>'+sqName(m.from)+'</b> (blue square). Can you find a good move for it? Tap <b>Hint</b> again to see it.');}
    else{S.hintStage=2;
      setCoach('💡 Try <b>'+S.g.san(m)+'</b>: '+describeMove(S.g,m)+'.');}
    render();
  };
  if(S.mode==='online'){
    if(!S.analysis){setCoach('🤔 Thinking of a good idea…');var ply=S.uci.length;
      analyze(3,900).then(function(r){if(ply===S.uci.length){S.analysis=r;go(r);}});}
    else go(S.analysis);
    return;
  }
  if(S.analysis)go(S.analysis);
  else{setCoach('🤔 Thinking of a good idea…');var tok=S.token,ply2=S.uci.length;
    S.analysisPromise.then(function(r){if(tok===S.token&&ply2===S.uci.length)go(r);});}
}

// ---------- Take back ----------
function canTakeBack(){
  if(S.over)return false;
  if(S.mode==='online')return S.uci.length>0;
  if(S.paused)return true;
  if(S.busy)return false;
  if(S.lesson&&!lessonCanMove())return false;
  return S.uci.length>=(S.player==='w'?1:2);
}
function popPly(){S.g.undo();S.uci.pop();S.sans.pop();}
function takeBack(){
  if(!canTakeBack())return;
  if(S.mode==='online'){onlineUndo();return;}
  if(S.lesson)lessonRefundMove();
  S.token++;S.paused=null;S.busy=false;
  popPly();
  while(S.g.turn!==S.player&&S.uci.length)popPly();
  S.grades=S.grades.filter(function(x){return x.ply<S.uci.length;});
  var st=S.g.stack;S.lastMove=st.length?st[st.length-1].m:null;
  clearSel();S.hint=null;S.hintStage=0;S.threat=null;
  setCoach('↩ Move taken back. Take your time and look for a safer move.');
  saveGame();nextTurn();
}

// ---------- Game over & adaptive level ----------
function endGame(st){
  if(S.over)return;S.over=st;S.busy=false;S.paused=null;
  var outcome=st.result==='1/2-1/2'?'d':((st.result==='1-0')===(S.player==='w')?'w':'l');
  var title=outcome==='w'?'You win! 🏆':outcome==='l'?(S.mode==='cpu'?'The computer wins':'Your opponent wins'):'It’s a draw 🤝';
  var reason='By '+st.reason+'.';
  var html='<h2>'+title+'</h2><div>'+reason+'</div>';
  if(S.mode==='cpu'){
    var gs=S.grades,c={great:0,good:0,okay:0,mistake:0,blunder:0},sum=0;
    gs.forEach(function(x){c[x.key]++;sum+=x.loss;});
    var avg=gs.length?sum/gs.length:999,old=S.level,delta=0;
    if(outcome==='w')delta=(avg<60&&S.hintsUsed<=2&&gs.length>=8)?2:1;
    else if(outcome==='l')delta=-1;
    S.level=Math.max(1,Math.min(10,S.level+delta));
    if(S.lesson){L.stats[outcome]++;lessonGameOver();}
    else{S.stats[outcome]++;store.set('stats',S.stats);store.set('level',S.level);}
    html+='<div class="summary"><span>⭐ '+c.great+' great</span><span>✅ '+c.good+' good</span><span>🤏 '+c.okay+' okay</span><span>⚠️ '+(c.mistake+c.blunder)+' mistakes</span><span>💡 '+S.hintsUsed+' hints</span></div>';
    if(S.level>old)html+='<p><b>Level up!</b> Next game: Level '+S.level+' · '+LEVELS[S.level].name+' ⬆️</p>';
    else if(S.level<old)html+='<p>Next game will be a bit easier: Level '+S.level+' · '+LEVELS[S.level].name+'.</p>';
    else html+='<p>Next game stays at Level '+S.level+' · '+LEVELS[S.level].name+'.</p>';
    if(!S.lesson)store.del('game');
  }
  cloudAutoSave();
  html+='<div class="btns" style="margin-top:12px"><button id="reviewBtn">Look at the board</button><button class="primary" id="againBtn">Play again</button></div>';
  setStatus(title,reason);
  $('overBody').innerHTML=html;$('overModal').classList.add('open');
  $('reviewBtn').onclick=function(){$('overModal').classList.remove('open');};
  $('againBtn').onclick=function(){$('overModal').classList.remove('open');if(S.mode==='online')onlineRematch();else if(S.lesson)lessonLoadGame({uci:''});else openNew();};
  render();
}

// ---------- New game ----------
var pickColor='w',pickLevel=S.level;
function openNew(){
  pickLevel=S.level;$('coachToggle').checked=S.coach;updateLvLabel();
  var w=$('newSaveWarn');
  if(S.uci.length&&!S.over&&!S.saveId){
    w.innerHTML='Your current game isn’t saved. Starting a new one will erase it.<button id="newSaveFirst">💾 Save it first</button>';
    w.className='savewarn on';$('newSaveFirst').onclick=function(){$('newModal').classList.remove('open');openSave();};
  }else w.className='savewarn';
  $('newModal').classList.add('open');
}
function updateLvLabel(){$('lvLabel').textContent='Level '+pickLevel+' · '+LEVELS[pickLevel].name;}
document.querySelectorAll('#colorSeg button').forEach(function(bt){
  bt.onclick=function(){document.querySelectorAll('#colorSeg button').forEach(function(x){x.classList.remove('on');});bt.classList.add('on');pickColor=bt.dataset.c;};
});
$('lvDown').onclick=function(){pickLevel=Math.max(1,pickLevel-1);updateLvLabel();};
$('lvUp').onclick=function(){pickLevel=Math.min(10,pickLevel+1);updateLvLabel();};
$('newCancel').onclick=function(){$('newModal').classList.remove('open');};
$('newStart').onclick=function(){
  $('newModal').classList.remove('open');
  S.coach=$('coachToggle').checked;store.set('coach',S.coach);
  S.level=pickLevel;store.set('level',S.level);
  leaveRoom();
  startGame(pickColor==='r'?(Math.random()<.5?'w':'b'):pickColor);
};
function resetBoardState(){
  S.token++;S.g=new Chess();S.uci=[];S.sans=[];S.grades=[];S.hintsUsed=0;S.over=null;S.busy=false;S.paused=null;
  S.lastMove=null;S.hint=null;S.hintStage=0;S.threat=null;S.analysis=null;S.engineScore=0;clearSel();
  S.saveId=null;S.saveName='';
  updateEval(0,'w');
}
function startGame(color){
  S.mode='cpu';resetBoardState();S.player=color;
  setCoach(color==='w'?'You are <b>White</b>, so you go first. Good luck!':'You are <b>Black</b>. The computer moves first.');
  saveGame();sizeBoard();nextTurn();
}

// ---------- Two-device play (Firebase Realtime Database) ----------
var fb=null,roomRef=null,roomListener=null,myId=store.get('deviceId',null);
if(!myId){myId=Math.random().toString(36).slice(2,10);store.set('deviceId',myId);}
function loadScript(src){return new Promise(function(res,rej){var s=document.createElement('script');s.src=src;s.onload=res;s.onerror=rej;document.head.appendChild(s);});}
function initFirebase(){
  if(fb)return Promise.resolve(fb);
  if(!FIREBASE_CONFIG)return Promise.reject('noconfig');
  var v='10.12.2';
  return loadScript('https://www.gstatic.com/firebasejs/'+v+'/firebase-app-compat.js')
    .then(function(){return loadScript('https://www.gstatic.com/firebasejs/'+v+'/firebase-database-compat.js');})
    .then(function(){firebase.initializeApp(FIREBASE_CONFIG);fb=firebase.database();return fb;});
}
function openTwo(){
  var body=$('twoBody');
  if(!FIREBASE_CONFIG){
    body.innerHTML='<h2>Two-device play</h2><p>Two-device games need a Firebase Realtime Database (the same kind your tile board uses). '+
      'Paste the Firebase web config into the <b>FIREBASE_CONFIG</b> spot near the top of <code>index.html</code>, and this button will work.</p>'+
      '<div class="btns"><button class="wide" id="twoClose">OK</button></div>';
    $('twoModal').classList.add('open');$('twoClose').onclick=closeTwo;return;
  }
  body.innerHTML='<h2>Play on two devices</h2><p>One device <b>creates</b> a game and gets a code. The other device <b>joins</b> with that code.</p>'+
    '<div>I want to play as:</div><div class="seg" id="twoColor"><button data-c="w" class="on">♔ White</button><button data-c="b">♚ Black</button></div>'+
    '<div class="btns"><button class="primary wide" id="createRoom">Create game</button></div>'+
    '<hr style="margin:18px 0;border:none;border-top:1px solid #ddd">'+
    '<div>Have a code?</div><input type="text" id="joinCode" maxlength="4" placeholder="CODE" autocomplete="off">'+
    '<div class="btns" style="margin-top:10px"><button id="twoClose">Cancel</button><button class="blue" id="joinRoom">Join</button></div>'+
    '<div class="small" id="twoMsg" style="margin-top:8px"></div>';
  var col='w';
  body.querySelectorAll('#twoColor button').forEach(function(bt){bt.onclick=function(){body.querySelectorAll('#twoColor button').forEach(function(x){x.classList.remove('on');});bt.classList.add('on');col=bt.dataset.c;};});
  $('twoClose').onclick=closeTwo;
  $('createRoom').onclick=function(){createRoom(col);};
  $('joinRoom').onclick=function(){joinRoom(($('joinCode').value||'').trim().toUpperCase());};
  $('twoModal').classList.add('open');
}
function closeTwo(){$('twoModal').classList.remove('open');}
function twoMsg(t){var e=$('twoMsg');if(e)e.textContent=t;}
function makeCode(){var A='ABCDEFGHJKMNPQRSTUVWXYZ23456789',s='';for(var i=0;i<4;i++)s+=A[Math.floor(Math.random()*A.length)];return s;}
function createRoom(col,startMoves,save){
  twoMsg('Connecting…');
  initFirebase().then(function(db){
    var code=makeCode(),ref=db.ref('chessRooms/'+code),seats={};seats[col]=myId;
    return ref.set({created:Date.now(),moves:startMoves||'',seats:seats,game:1}).then(function(){enterRoom(code,col);
      if(save){S.saveId=save.id;S.saveName=save.name;store.set('room',{code:code,col:col,saveId:save.id,saveName:save.name});}
      $('twoBody').innerHTML='<h2>Game created!</h2><p>On the other device, tap <b>📱 Two devices</b> and enter this code:</p><div class="code">'+code+'</div>'+
        '<p class="small">You are '+colorName(col)+'. Leave this open — the game starts when they join.</p><div class="btns"><button class="primary wide" id="twoClose">OK</button></div>';
      $('twoClose').onclick=closeTwo;});
  }).catch(function(e){twoMsg('Could not connect. Check the Firebase setup or the network. ('+(e&&e.message||e)+')');});
}
function joinRoom(code){
  if(code.length!==4){twoMsg('Codes are 4 letters/numbers.');return;}
  twoMsg('Joining…');
  initFirebase().then(function(db){
    var ref=db.ref('chessRooms/'+code);
    return ref.once('value').then(function(snap){
      var r=snap.val();if(!r){twoMsg('No game with that code. Check the code and try again.');return;}
      var seats=r.seats||{},col=seats.w===myId?'w':seats.b===myId?'b':(!seats.w?'w':!seats.b?'b':null);
      if(!col){twoMsg('That game already has two players.');return;}
      return ref.child('seats/'+col).set(myId).then(function(){closeTwo();enterRoom(code,col);});
    });
  }).catch(function(e){twoMsg('Could not connect. ('+(e&&e.message||e)+')');});
}
function enterRoom(code,col){
  leaveRoom();
  S.mode='online';resetBoardState();S.player=col;S.room={code:code,live:true,oppHere:false,game:1};
  store.del('game');store.set('room',{code:code,col:col});
  roomRef=fb.ref('chessRooms/'+code);
  roomListener=roomRef.on('value',function(snap){
    var r=snap.val();if(!r){setCoach('This game was closed.');return;}
    var seats=r.seats||{};
    var mine=seats.w===myId?'w':seats.b===myId?'b':S.player;
    if(mine!==S.player){S.player=mine;store.set('room',{code:code,col:mine,saveId:S.saveId,saveName:S.saveName});}
    S.room.oppHere=!!seats[opp(S.player)];
    syncMoves(r.moves?r.moves.split(' '):[],r.game||1);
  });
  setCoach('Two-device game! You are <b>'+colorName(col)+'</b> (colors swap each rematch). Hints still work on your own device.');
  sizeBoard();render();onlineStatus();
}
function leaveRoom(){
  if(roomRef&&roomListener){roomRef.off('value',roomListener);}
  roomRef=null;roomListener=null;if(S.mode==='online'){S.room=null;store.del('room');}
}
function syncMoves(list,gameNo){
  var newGame=gameNo!==S.room.game;S.room.game=gameNo;
  if(newGame){$('overModal').classList.remove('open');}
  // already in sync?
  if(!newGame&&list.length===S.uci.length&&list.every(function(u,i){return u===S.uci[i];})){onlineStatus();render();return;}
  var keepCommon=!newGame&&S.uci.every(function(u,i){return u===list[i];})&&list.length>=S.uci.length;
  if(!keepCommon){S.token++;S.g=new Chess();S.uci=[];S.sans=[];S.over=null;S.lastMove=null;}
  for(var i=S.uci.length;i<list.length;i++){var m=S.g.findUci(list[i]);if(!m)break;applyMove(m);}
  if(!keepCommon){var st=S.g.stack;S.lastMove=st.length?st[st.length-1].m:null;S.over=null;}
  clearSel();S.hint=null;S.hintStage=0;S.analysis=null;S.threat=null;
  var res=S.g.status();if(res.over){render();endGame(res);return;}
  onlineStatus();render();cloudAutoSave();
  // background analysis for the eval bar and hints
  var ply=S.uci.length;analyze(2,500).then(function(r){if(ply===S.uci.length&&r.length){S.analysis=r;updateEval(r[0].score,S.g.turn);}});
}
function onlineStatus(){
  if(S.over)return;
  if(!S.room.oppHere&&S.uci.length===0)setStatus('Waiting for your opponent…','Share code '+S.room.code);
  else if(S.g.turn===S.player)setStatus('Your move',S.g.inCheck()?'Your King is in check!':'');
  else setStatus('Opponent’s move','');
}
function onlineMove(m){
  var u=toUci(m),expected=S.uci.length;
  applyMove(m);render();
  roomRef.child('moves').transaction(function(cur){
    var list=cur?cur.split(' '):[];
    if(list.length!==expected)return; // out of sync: abort
    list.push(u);return list.join(' ');
  });
}
function onlineUndo(){
  roomRef.child('moves').transaction(function(cur){var list=cur?cur.split(' '):[];list.pop();return list.join(' ');});
  setCoach('↩ Last move taken back (on both devices).');
}
function onlineRematch(){
  roomRef.once('value').then(function(snap){var r=snap.val()||{};var seats=r.seats||{};
    roomRef.update({moves:'',game:(r.game||1)+1,seats:{w:seats.b||null,b:seats.w||null}});});
  // swap colors for the rematch
}


// ---------- Saved games ----------
// Stored in Firebase under chessRooms/_saves/ID so they show up on every device.
// Without Firebase they are kept on this device only.
function escH(t){return String(t).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function sMsg(t){var e=$('saveMsg');if(e)e.textContent=t;}
function closeSave(){$('saveModal').classList.remove('open');}
function showToast(t){if(typeof toast==='function')toast(t);else setCoach(t);}
var saveDB={
  cloud:function(){return !!FIREBASE_CONFIG;},
  list:function(){
    if(!this.cloud())return Promise.resolve(store.get('saves',{}));
    return initFirebase().then(function(db){return db.ref('chessRooms/_saves').once('value');}).then(function(snap){return snap.val()||{};});
  },
  put:function(id,obj){
    if(!this.cloud()){var all=store.get('saves',{});all[id]=obj;store.set('saves',all);return Promise.resolve();}
    return initFirebase().then(function(db){return db.ref('chessRooms/_saves/'+id).set(obj);});
  },
  del:function(id){
    if(!this.cloud()){var all=store.get('saves',{});delete all[id];store.set('saves',all);return Promise.resolve();}
    return initFirebase().then(function(db){return db.ref('chessRooms/_saves/'+id).remove();});
  }
};
function saveSnapshot(){
  return{name:S.saveName||'Chess game',mode:S.mode==='online'?'online':'cpu',player:S.player,uci:S.uci.join(' '),
    level:S.level,grades:S.grades||[],hintsUsed:S.hintsUsed||0,over:S.over?S.over.result:null,savedAt:Date.now()};
}
var autoT=null;
function cloudAutoSave(){
  if(!S.saveId||S.lesson)return;
  clearTimeout(autoT);
  autoT=setTimeout(function(){if(S.saveId)saveDB.put(S.saveId,saveSnapshot()).catch(function(){});},700);
}
function openSave(){
  if(S.lesson)return;
  var where=saveDB.cloud()?'It will show up in <b>📂 Saved games</b> on any device.':'It is kept on this device.';
  $('saveBody').innerHTML='<h2>💾 Save this game</h2>'+
    '<div>Name it (a student’s name works well):</div>'+
    '<input type="text" class="name" id="saveName" maxlength="40" placeholder="e.g. Sam – Tuesday" value="'+escH(S.saveName||'')+'">'+
    '<p class="small">'+where+' Once saved, it keeps saving itself after every move.</p>'+
    '<div class="btns"><button id="saveCancel">Cancel</button><button class="primary" id="saveGo">Save</button></div>'+
    '<div class="small" id="saveMsg" style="margin-top:8px"></div>';
  $('saveModal').classList.add('open');
  $('saveCancel').onclick=closeSave;
  $('saveGo').onclick=doSave;
  $('saveName').addEventListener('keydown',function(e){if(e.key==='Enter')doSave();});
  setTimeout(function(){$('saveName').focus();},50);
}
function doSave(){
  var nm=($('saveName').value||'').trim();
  if(!nm){sMsg('Type a name first.');return;}
  if(nm!==S.saveName||!S.saveId)S.saveId=S.saveId&&nm===S.saveName?S.saveId:('g'+Date.now().toString(36)+Math.random().toString(36).slice(2,6));
  S.saveName=nm;sMsg('Saving…');
  saveDB.put(S.saveId,saveSnapshot()).then(function(){
    saveGame();if(S.mode==='online'&&S.room)store.set('room',{code:S.room.code,col:S.player,saveId:S.saveId,saveName:S.saveName});
    closeSave();showToast('💾 Saved as “'+nm+'”');setCoach('💾 Saved as <b>'+escH(nm)+'</b>. It keeps saving itself after every move.');
  }).catch(function(e){sMsg('Could not save. Check the internet connection. ('+(e&&e.message||e)+')');});
}
function describeSave(v){
  var n=v.uci?v.uci.split(' ').length:0,moves=Math.ceil(n/2);
  var who=v.mode==='online'?'Two devices':'vs computer · Level '+(v.level||3);
  var d=new Date(v.savedAt||0),when=d.toLocaleDateString(undefined,{month:'short',day:'numeric'})+' '+d.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
  return who+' · '+colorName(v.player||'w')+' · '+moves+(moves===1?' move':' moves')+(v.over?' · finished':'')+' · '+when;
}
function openSaved(){
  if(S.lesson)return;
  $('saveBody').innerHTML='<h2>📂 Saved games</h2><div class="slist" id="saveList"><div class="small">Loading…</div></div>'+
    '<div class="btns" style="margin-top:12px"><button class="wide" id="saveCancel">Close</button></div>';
  $('saveModal').classList.add('open');$('saveCancel').onclick=closeSave;
  saveDB.list().then(function(all){
    var ids=Object.keys(all||{}).sort(function(a,b){return (all[b].savedAt||0)-(all[a].savedAt||0);});
    var box=$('saveList');
    if(!ids.length){box.innerHTML='<div class="small">No saved games yet. Use <b>💾 Save</b> during a game.</div>';return;}
    box.innerHTML='';
    ids.forEach(function(id){
      var v=all[id],row=document.createElement('div');row.className='saverow';
      row.innerHTML='<div class="info"><div class="nm">'+escH(v.name||'Chess game')+(id===S.saveId?' <span class="small">(open now)</span>':'')+'</div><div class="small">'+escH(describeSave(v))+'</div></div>'+
        '<button class="primary">Open</button><button class="del" aria-label="Delete">🗑</button>';
      var bs=row.querySelectorAll('button');
      bs[0].onclick=function(){openSaveGame(id,v);};
      bs[1].onclick=function(){
        if(!bs[1].classList.contains('sure')){bs[1].classList.add('sure');bs[1].textContent='Delete?';return;}
        saveDB.del(id).then(function(){if(S.saveId===id){S.saveId=null;S.saveName='';saveGame();}row.remove();
          if(!$('saveList').children.length)$('saveList').innerHTML='<div class="small">No saved games yet.</div>';});
      };
      box.appendChild(row);
    });
  }).catch(function(e){$('saveList').innerHTML='<div class="small">Could not load saved games. Check the internet connection.</div>';});
}
function openSaveGame(id,v){
  var list=v.uci?String(v.uci).split(' '):[];
  if(v.mode==='online'){
    // start a fresh two-device room from where the game left off
    leaveRoom();
    $('saveModal').classList.remove('open');
    $('twoBody').innerHTML='<h2>Opening “'+escH(v.name)+'”</h2><div class="small" id="twoMsg">Connecting…</div>';
    $('twoModal').classList.add('open');
    createRoom(v.player||'w',list.join(' '),{id:id,name:v.name});
    return;
  }
  leaveRoom();
  S.mode='cpu';resetBoardState();S.player=v.player||'w';
  if(v.level){S.level=v.level;store.set('level',S.level);}
  for(var i=0;i<list.length;i++){var m=S.g.findUci(list[i]);if(!m)break;applyMove(m);}
  S.grades=v.grades||[];S.hintsUsed=v.hintsUsed||0;S.saveId=id;S.saveName=v.name||'';
  closeSave();sizeBoard();
  var st=S.g.status();
  if(st.over){ // finished game: show it without counting the result again
    S.over=st;var t=st.result==='1/2-1/2'?'Draw':((st.result==='1-0')===(S.player==='w')?'You won this one':'The computer won this one');
    setStatus(t,'By '+st.reason+'.');setCoach('📂 Opened <b>'+escH(v.name)+'</b> (finished game). Tap <b>New game</b> to play again.');
    store.del('game');render();return;
  }
  setCoach('📂 Opened <b>'+escH(v.name)+'</b>. Pick up where you left off!');
  saveGame();nextTurn();
}

// ---------- Keyboard ----------
document.addEventListener('keydown',function(e){
  if(document.querySelector('.modal-bg.open'))return;
  if(L.role==='teacher'||(S.lesson&&!lessonCanMove()))return;
  var k=e.key;
  if(S.lesson&&(k==='n'||k==='N'))return;
  if(k==='h'||k==='H'){showHint();return;}
  if(k==='u'||k==='U'){takeBack();return;}
  if(k==='n'||k==='N'){openNew();return;}
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter',' '].indexOf(k)<0)return;
  e.preventDefault();
  if(S.cursor<0){S.cursor=S.player==='w'?52:11;render();return;}
  var p=displayPos(S.cursor),row=p.row,col=p.col;
  if(k==='ArrowUp')row=Math.max(0,row-1);if(k==='ArrowDown')row=Math.min(7,row+1);
  if(k==='ArrowLeft')col=Math.max(0,col-1);if(k==='ArrowRight')col=Math.min(7,col+1);
  if(k==='Enter'||k===' '){var c=S.cursor;onSquare(c);S.cursor=c;render();return;}
  S.cursor=flipped()?(7-row)*8+(7-col):row*8+col;render();
});

// ---------- Buttons ----------
$('hintBtn').onclick=showHint;
$('undoBtn').onclick=takeBack;
$('newBtn').onclick=openNew;
$('twoBtn').onclick=openTwo;
$('lessonBtn').onclick=function(){lessonPickRole();};
$('saveBtn').onclick=function(){openSave();};
$('openBtn').onclick=function(){openSaved();};

// ---------- Start ----------
(function boot(){
  sizeBoard();
  var ls=store.get('lesson',null);
  if(ls&&FIREBASE_CONFIG){document.addEventListener('DOMContentLoaded',function(){lessonResume(ls);});return;}
  var room=store.get('room',null);
  if(room&&FIREBASE_CONFIG){
    initFirebase().then(function(){enterRoom(room.code,room.col);if(room.saveId){S.saveId=room.saveId;S.saveName=room.saveName||'';store.set('room',room);}}).catch(function(){store.del('room');startGame('w');});
    return;
  }
  var saved=store.get('game',null);
  if(saved&&saved.uci){
    S.mode='cpu';resetBoardState();S.player=saved.player;
    try{for(var i=0;i<saved.uci.length;i++)applyMove(S.g.findUci(saved.uci[i]));}catch(e){startGame('w');return;}
    S.grades=saved.grades||[];S.hintsUsed=saved.hintsUsed||0;S.saveId=saved.saveId||null;S.saveName=saved.saveName||'';
    setCoach('Welcome back! Your game was saved.');
    nextTurn();
  }else startGame('w');
})();
