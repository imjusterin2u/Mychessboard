// ================= LESSON MODE =================
// Teacher device = control panel. Student iPad = chess vs computer + lesson screens + dictation pad.
// Data lives in Firebase under chessRooms/_lessons/CODE (index of names in chessRooms/_lessonIndex).
var PARTS=[null,'Sound Cards','Teach & Review: Reading','Word Cards','Wordlist Reading','Sentence Reading',
  'Quick Drill in Reverse','Teach & Review: Spelling','Dictation','Passage Reading','Listening Comprehension'];
var DAYS={A:{first:1,last:5,label:'Day A · Parts 1–5'},B:{first:6,last:10,label:'Day B · Parts 6–10'}};
var KINDS={sound:'sound card',hf:'word to know',real:'word',nonsense:'nonsense word',sentence:'sentence'};
var LDEF={bankSec:300,capSec:120,neatSec:20,cardSec:15,challenges:true,
  moves:[0,2,2,2,3,-1,2,2,3,3,-1],   // index = part number; -1 = rest of the time bank; 0 = no chess
  lists:{
    sound:'-ful\n-less\n-ness\n-ly\n-ment\n-ish\n-ive\n-able\n-ed\n-ing\n-er\n-est',
    hf:'eight\neighth\nlose\nlosing\nlarge\nfollow\nlaugh\nlaughter',
    real:'helpfulness\nhopefully\ncarelessly\nthankfully\nrestlessness\nselfishness\nendlessly\nspotlessly\nhopelessness\nuselessness\nconstructively\nrespectfully',
    nonsense:'blimfulness\nsnaplessly\ndrentfully\nplomishness\ngromlessly\nstubfulness',
    sentence:'The kids were thankfully helpful at the end.\nHe hopefully packed his bag carefully.\nShe sang endlessly and restlessly.'
  }};
var LABELS={'1':['word'],'2':['baseword','suffix'],'3':['baseword','suffix','suffix'],'s':['sentence · line 1','line 2']};
var FLEX={'1':[1],'2':[2,1],'3':[2,1,1],'s':[1,1]};

var L={role:null,code:null,ref:null,name:'',set:null,sess:null,chal:null,dict:null,game:null,offset:0,
  stats:{w:0,l:0,d:0},gameNo:1,running:false,startLocal:0,timer:null,penSeen:false,myStrokes:[],
  padLayout:null,padCanvases:[],recent:[],chalTimer:null,present:false};

// ---------- helpers ----------
function serverNow(){return Date.now()+L.offset;}
function lines(t){return String(t||'').split('\n').map(function(x){return x.trim();}).filter(Boolean);}
function fmt(ms){var t=Math.ceil(Math.max(0,ms)/1000),m=Math.floor(t/60),s=t%60;return m+':'+(s<10?'0':'')+s;}
function esc(t){return String(t).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function toast(t){var e=$('toast');e.textContent=t;e.classList.add('on');clearTimeout(toast.h);toast.h=setTimeout(function(){e.classList.remove('on');},2300);}
function lsettings(){
  var s=L.set||{},o={};
  Object.keys(LDEF).forEach(function(k){o[k]=(s[k]===undefined||s[k]===null)?LDEF[k]:s[k];});
  var li={};Object.keys(LDEF.lists).forEach(function(k){li[k]=(s.lists&&typeof s.lists[k]==='string')?s.lists[k]:LDEF.lists[k];});o.lists=li;
  var mv=[];for(var i=0;i<=10;i++){var v=s.moves&&s.moves[i];mv.push(typeof v==='number'?v:LDEF.moves[i]);}o.moves=mv;
  return o;
}
function remainingMs(){
  var s=L.sess;if(!s||!s.day)return 0;
  var r=lsettings().bankSec*1000+(s.bonusMs||0)-(s.usedMs||0);
  if(L.role==='student'){if(L.running)r-=Date.now()-L.startLocal;}
  else if(s.runningSince)r-=Math.max(0,serverNow()-s.runningSince);
  return Math.max(0,r);
}
function movesText(n){return n===-1?'the rest of your chess time':n===1?'1 move':n+' moves';}
function chalOpen(){return !!(L.chal&&L.chal.status==='open');}
function lsModal(html){$('lsBody').innerHTML=html;$('lsModal').classList.add('open');}
function lsClose(){$('lsModal').classList.remove('open');}
function listen(path,fn){L.ref.child(path).on('value',function(snap){fn(snap.val());});}

// ---------- entering Lesson Mode ----------
function lessonPickRole(){
  if(!FIREBASE_CONFIG){lsModal('<h2>Lesson Mode</h2><p>Lesson Mode needs the Firebase setup (same as Two devices).</p><div class="btns"><button class="wide" onclick="lsClose()">OK</button></div>');return;}
  lsModal('<h2>📚 Lesson Mode</h2><p>Use <b>your device</b> as the control panel and the <b>student’s iPad</b> as the board. Chess breaks are earned by finishing lesson parts.</p>'+
    '<div class="slist"><button class="primary" id="lsTeacher">🧑‍🏫 This is my teacher device</button><button class="blue" id="lsStudent">🧒 This is the student’s iPad</button><button id="lsCancel">Cancel</button></div>');
  $('lsCancel').onclick=lsClose;
  $('lsTeacher').onclick=lessonTeacherPick;
  $('lsStudent').onclick=lessonStudentPick;
}
function lessonTeacherPick(){
  lsModal('<h2>Pick a student</h2><div class="slist" id="lsList"><div class="small">Loading…</div></div>'+
    '<div class="flabel">Add a student</div><input type="text" class="plain" id="lsNewName" placeholder="First name" autocomplete="off">'+
    '<div class="btns" style="margin-top:10px"><button id="lsCancel">Cancel</button><button class="primary" id="lsAdd">Add</button></div><div class="small" id="lsMsg"></div>');
  $('lsCancel').onclick=lsClose;
  $('lsAdd').onclick=function(){var n=($('lsNewName').value||'').trim();if(!n){$('lsMsg').textContent='Type a name first.';return;}lessonAddStudent(n);};
  initFirebase().then(function(db){return db.ref('chessRooms/_lessonIndex').once('value');}).then(function(snap){
    var idx=snap.val()||{},box=$('lsList');if(!box)return;box.innerHTML='';
    var codes=Object.keys(idx);
    if(!codes.length)box.innerHTML='<div class="small">No students yet. Add one below.</div>';
    codes.sort(function(a,b){return String(idx[a]).localeCompare(String(idx[b]));}).forEach(function(c){
      var b=document.createElement('button');b.innerHTML='🧒 '+esc(idx[c])+' <span class="small">· code '+c+'</span>';
      b.onclick=function(){lsClose();lessonEnter(c,'teacher');};box.appendChild(b);
    });
  }).catch(function(e){var m=$('lsMsg');if(m)m.textContent='Could not connect ('+(e&&e.message||e)+')';});
}
function lessonAddStudent(name){
  initFirebase().then(function(db){
    var code=makeCode();
    return db.ref('chessRooms/_lessons/'+code).once('value').then(function(snap){
      if(snap.exists())return lessonAddStudent(name);
      return db.ref('chessRooms/_lessons/'+code).set({name:name,created:Date.now(),settings:LDEF,
        game:{uci:'',level:3,stats:{w:0,l:0,d:0},gameNo:1},session:{phase:'idle'}})
        .then(function(){return db.ref('chessRooms/_lessonIndex/'+code).set(name);})
        .then(function(){lsClose();lessonEnter(code,'teacher');});
    });
  }).catch(function(e){var m=$('lsMsg');if(m)m.textContent='Could not save ('+(e&&e.message||e)+')';});
}
function lessonStudentPick(){
  lsModal('<h2>Student iPad</h2><p>Type the student’s code from the teacher device.</p><input type="text" id="lsCode" maxlength="4" placeholder="CODE" autocomplete="off">'+
    '<div class="btns" style="margin-top:10px"><button id="lsCancel">Cancel</button><button class="blue" id="lsJoin">Join</button></div><div class="small" id="lsMsg"></div>');
  $('lsCancel').onclick=lsClose;
  $('lsJoin').onclick=function(){
    var c=($('lsCode').value||'').trim().toUpperCase();if(c.length!==4){$('lsMsg').textContent='Codes are 4 letters/numbers.';return;}
    $('lsMsg').textContent='Joining…';
    initFirebase().then(function(db){return db.ref('chessRooms/_lessons/'+c+'/name').once('value');}).then(function(snap){
      if(!snap.exists()){$('lsMsg').textContent='No student with that code.';return;}
      lsClose();lessonEnter(c,'student');
    }).catch(function(e){$('lsMsg').textContent='Could not connect ('+(e&&e.message||e)+')';});
  };
}
function lessonResume(ls){
  initFirebase().then(function(){lessonEnter(ls.code,ls.role);})
    .catch(function(){store.del('lesson');startGame('w');});
}
function lessonEnter(code,role){
  leaveRoom();
  L.role=role;L.code=code;L.ref=fb.ref('chessRooms/_lessons/'+code);
  store.set('lesson',{role:role,code:code});
  fb.ref('.info/serverTimeOffset').on('value',function(s){L.offset=s.val()||0;});
  document.body.classList.add('ls');
  if(role==='teacher')teacherEnter();else studentEnter();
  if(!L.timer)L.timer=setInterval(lessonTick,250);
}
function lessonExit(){store.del('lesson');location.reload();}

// =============== STUDENT SIDE ===============
function studentEnter(){
  S.lesson=true;S.coach=true;
  var pr=L.ref.child('presence/student');pr.onDisconnect().remove();pr.set(true);
  fb.ref('.info/connected').on('value',function(s){if(s.val()===true){pr.onDisconnect().remove();pr.set(true);}});
  $('lsExit').onclick=function(){
    lsModal('<h2>Leave Lesson Mode?</h2><p>Check with your teacher first.</p><div class="btns"><button id="lsCancel">Stay</button><button class="primary" id="lsLeave">Leave</button></div>');
    $('lsCancel').onclick=lsClose;$('lsLeave').onclick=lessonExit;
  };
  $('lsUndo').onclick=padUndo;
  L.ref.once('value').then(function(snap){
    var d=snap.val()||{};
    L.name=d.name||'';L.set=d.settings||null;L.sess=d.session||{phase:'idle'};L.dict=d.dict||null;L.chal=d.challenge||null;
    if(L.sess.runningSince){ // the iPad closed while his clock was running: count that time
      var used=(L.sess.usedMs||0)+Math.max(0,serverNow()-L.sess.runningSince);
      L.sess.usedMs=used;L.sess.runningSince=null;L.ref.child('session').update({usedMs:used,runningSince:null});
    }
    var g=d.game||{};S.level=g.level||3;L.stats=g.stats||{w:0,l:0,d:0};L.gameNo=g.gameNo||1;
    lessonLoadGame(g);
    listen('settings',function(v){L.set=v;studentRender();});
    listen('session',function(v){var old=L.sess;L.sess=v||{phase:'idle'};studentSessionChanged(old);});
    listen('challenge',function(v){L.chal=v;renderChallenge();});
    listen('dict',function(v){L.dict=v;padSync();});
    window.addEventListener('resize',function(){padSync(true);});
  });
}
function lessonLoadGame(g){
  $('overModal').classList.remove('open');
  S.mode='cpu';resetBoardState();S.player='w';
  var list=g.uci?String(g.uci).split(' '):[];
  try{for(var i=0;i<list.length;i++)applyMove(S.g.findUci(list[i]));}catch(e){resetBoardState();list=[];}
  S.grades=Array.isArray(g.grades)?g.grades:[];S.hintsUsed=g.hintsUsed||0;
  var st=S.g.stack;S.lastMove=st.length?st[st.length-1].m:null;
  setCoach(list.length?'Welcome back! Your game is right where you left it.':'New game! You are <b>White</b>, so you go first.');
  if(!list.length)lessonSaveGame();
  sizeBoard();nextTurn();studentRender();
}
function lessonSaveGame(){
  if(!L.ref||S.over)return;
  L.ref.child('game').update({uci:S.uci.join(' '),grades:S.grades,hintsUsed:S.hintsUsed,level:S.level});
}
function lessonGameOver(){
  L.gameNo++;
  L.ref.child('game').set({uci:'',level:S.level,stats:L.stats,gameNo:L.gameNo});
}
function lessonCanMove(){
  var s=L.sess;
  return !!s&&s.phase==='chess'&&s.movesLeft!==0&&!chalOpen()&&remainingMs()>0;
}
function lessonAfterPlayerMove(m){
  stopClock();
  var s=L.sess;
  if(s&&s.movesLeft>0){s.movesLeft--;L.ref.child('session/movesLeft').set(s.movesLeft);}
  if(m.captured&&lsettings().challenges)openChallenge(m.captured);
  studentRender();
}
function lessonRefundMove(){
  var s=L.sess;
  if(s&&s.phase==='chess'&&s.movesLeft>=0){s.movesLeft++;L.ref.child('session/movesLeft').set(s.movesLeft);}
}
function lessonPlayerTurn(){
  var s=L.sess;
  if(s&&s.phase==='chess'&&s.movesLeft===0&&!S.paused)lessonEndBreak(false);
}
// Used by both devices: finish the current part (or chess break) and move on.
function lessonEndBreak(bankOut){
  var s=L.sess;if(!s||!s.day)return;
  var d=DAYS[s.day]||DAYS.A,upd={movesLeft:0};
  if(bankOut)upd.bankOut=true;
  if(s.part>=d.last)upd.phase='done';else{upd.phase='lesson';upd.part=s.part+1;}
  L.ref.child('session').update(upd);
}
function startClock(){
  L.running=true;L.startLocal=Date.now();
  L.ref.child('session/runningSince').set(firebase.database.ServerValue.TIMESTAMP);
}
function stopClock(){
  if(!L.running)return;
  L.running=false;
  var used=((L.sess&&L.sess.usedMs)||0)+(Date.now()-L.startLocal);
  if(L.sess)L.sess.usedMs=used;
  L.ref.child('session').update({usedMs:used,runningSince:null});
}
function studentSessionChanged(old){
  var s=L.sess;old=old||{};
  if(s.phase==='chess'&&old.phase!=='chess'){
    if(S.over)lessonLoadGame({uci:''});
    if(S.g.turn===S.player&&s.movesLeft!==0)toast('♟ Chess break! '+(s.movesLeft===-1?'Use the rest of your time':movesText(s.movesLeft)));
  }
  if(s.day&&old.day&&s.startedAt===old.startedAt&&(s.bonusMs||0)>(old.bonusMs||0)){
    toast('+'+Math.round(((s.bonusMs||0)-(old.bonusMs||0))/1000)+' sec of chess time! ⏱');
  }
  if(s.phase!=='chess'){clearSel();S.hint=null;}
  studentRender();
  // only re-check the turn when a break begins on his move (never while the computer is thinking)
  if(s.phase==='chess'&&old.phase!=='chess'&&S.g.turn===S.player&&!S.busy&&!S.over)nextTurn();
}
function studentRender(){
  if(L.role!=='student')return;
  var s=L.sess||{phase:'idle'},st=lsettings(),ov=$('lessonOverlay');
  var showOv=s.phase!=='chess';
  ov.classList.toggle('open',showOv);
  // parts strip
  var d=DAYS[s.day],ph='';
  if(d)for(var p=d.first;p<=d.last;p++){
    var cls=(p<s.part||s.phase==='done')?'done':(p===s.part?'now':'');
    ph+='<span class="'+cls+'">'+p+'</span>';
  }
  $('lsParts').innerHTML=ph;
  var title='Lesson Mode',sub='';
  if(s.phase==='idle'||!s.day){title='Hi'+(L.name?' '+esc(L.name):'')+'! 👋';sub='Waiting for your teacher to start the lesson.';}
  else if(s.phase==='done'){title='Great work today! 🎉';sub='Your chess game is saved for next time.';}
  else if(s.phase==='lesson'){
    title='Part '+s.part+' · '+PARTS[s.part];
    var mv=st.moves[s.part];
    if(s.bankOut||remainingMs()<=0)sub='Chess is done for today — your game is saved. Keep going!';
    else if(mv===0)sub='Keep going!';
    else sub='Finish this part to earn ♟ '+movesText(mv)+'.';
  }
  $('lsTitle').innerHTML=title;$('lsSub').textContent=sub;
  $('lsBank').style.display=s.day&&s.phase!=='done'?'':'none';
  // banner during chess
  var b=$('lbanner');
  if(s.phase==='chess'){
    b.className='lbanner on';
    b.innerHTML='♟ Chess break <span class="t" id="lbMoves">'+(s.movesLeft===-1?'use all your time':(s.movesLeft+(s.movesLeft===1?' move':' moves')+' left'))+'</span><span class="t" id="lbTime">⏱ '+fmt(remainingMs())+'</span>';
  }else b.className='lbanner';
  updateTimers();
  padSync();
  render();
}
function updateTimers(){
  var r=remainingMs(),low=r<30000;
  if(L.role==='student'){
    var e=$('lsBank');e.textContent='⏱ Chess time: '+fmt(r);e.classList.toggle('low',low);
    var t=$('lbTime');if(t)t.textContent='⏱ '+fmt(r);
  }else if(L.role==='teacher'){
    var tb=$('tBank');tb.textContent=fmt(r);tb.classList.toggle('low',low&&!!(L.sess&&L.sess.day));
  }
}
function lessonTick(){
  if(L.role==='student'){
    var s=L.sess;
    var should=!!s&&s.phase==='chess'&&s.movesLeft!==0&&!S.over&&!chalOpen()&&
      ((S.g.turn===S.player&&!S.busy)||!!S.paused);
    if(should&&!L.running&&remainingMs()>0)startClock();
    else if(!should&&L.running)stopClock();
    if(L.running&&remainingMs()<=0){
      stopClock();clearSel();S.hint=null;S.paused=null;
      toast('⏰ Time’s up — chess is done for today!');
      lessonEndBreak(true);
    }
    updateTimers();
  }else if(L.role==='teacher')teacherTick();
}

// ---------- capture challenges ----------
function pickWord(capt){
  var T=capt.toUpperCase(),li=lsettings().lists;
  var order=T==='P'?['sound','hf','real']:(T==='N'||T==='B')?['real','hf','sound']:T==='R'?['nonsense','real','hf']:['sentence','real','hf'];
  if(T==='P'&&Math.random()<.4)order=['hf','sound','real'];
  for(var i=0;i<order.length;i++){
    var items=lines(li[order[i]]);if(!items.length)continue;
    var fresh=items.filter(function(x){return L.recent.indexOf(x)<0;});if(!fresh.length)fresh=items;
    var w=fresh[Math.floor(Math.random()*fresh.length)];
    L.recent.push(w);if(L.recent.length>6)L.recent.shift();
    return{kind:order[i],text:w};
  }
  return null;
}
function openChallenge(capt){
  var w=pickWord(capt);if(!w)return;
  L.chal={id:Date.now(),piece:capt.toUpperCase(),kind:w.kind,text:w.text,status:'open'};
  L.ref.child('challenge').set(L.chal);
}
function renderChallenge(){
  if(L.role==='teacher'){teacherChallenge();return;}
  var c=L.chal,m=$('chalModal');clearTimeout(L.chalTimer);
  if(!c){m.classList.remove('open');return;}
  if(c.status==='open'){
    $('chalBody').innerHTML='<h2>You captured a '+NAMES[c.piece]+'! '+GLYPH[c.piece]+VS+'</h2><div>Read this '+KINDS[c.kind]+' to your teacher:</div>'+
      '<div class="chal'+(c.kind==='sentence'?' sent':'')+'">'+esc(c.text)+'</div><div class="small">Your capture counts either way.</div>';
    m.classList.add('open');
  }else{
    $('chalBody').innerHTML=c.status==='right'?'<h2>✅ Nice reading!</h2><div class="chal sent">+'+lsettings().cardSec+' sec</div>':'<h2>👍 Good try!</h2><div>Your capture still counts.</div>';
    m.classList.add('open');
    L.chalTimer=setTimeout(function(){m.classList.remove('open');},1600);
  }
  render();
}

// ---------- drawing helpers (shared) ----------
function encPts(pts){return pts.map(function(p){return Math.round(p[0]*1000)+','+Math.round(p[1]*1000);}).join(' ');}
function decPts(s){return String(s).split(' ').map(function(t){var a=t.split(',');return[+a[0]/1000,+a[1]/1000];});}
function paintBox(ctx,x,y,w,h,map,guides){
  ctx.save();
  if(guides){
    ctx.fillStyle='#fff';ctx.fillRect(x,y,w,h);
    ctx.strokeStyle='#2f6fb2';ctx.lineWidth=Math.max(1,h*.008);
    ctx.beginPath();ctx.moveTo(x,y+h*.16);ctx.lineTo(x+w,y+h*.16);ctx.stroke();
    ctx.setLineDash([h*.035,h*.03]);ctx.beginPath();ctx.moveTo(x,y+h*.45);ctx.lineTo(x+w,y+h*.45);ctx.stroke();ctx.setLineDash([]);
    ctx.strokeStyle='#16241b';ctx.lineWidth=Math.max(1.2,h*.013);
    ctx.beginPath();ctx.moveTo(x,y+h*.74);ctx.lineTo(x+w,y+h*.74);ctx.stroke();
  }else{
    ctx.strokeStyle='#b8c4bc';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x,y+h*.74);ctx.lineTo(x+w,y+h*.74);ctx.stroke();
  }
  ctx.strokeStyle='#14213d';ctx.fillStyle='#14213d';ctx.lineWidth=Math.max(1.2,h*.028);ctx.lineCap='round';ctx.lineJoin='round';
  var keys=Object.keys(map||{}).sort();
  keys.forEach(function(k){
    var pts=decPts(map[k]);if(!pts.length)return;
    ctx.beginPath();ctx.moveTo(x+pts[0][0]*w,y+pts[0][1]*h);
    if(pts.length===1)ctx.lineTo(x+pts[0][0]*w+.1,y+pts[0][1]*h);
    for(var i=1;i<pts.length;i++)ctx.lineTo(x+pts[i][0]*w,y+pts[i][1]*h);
    ctx.stroke();
  });
  ctx.restore();
}
function itemAspects(item){
  var lay=String(item.layout||3),n=LABELS[lay].length,a=[];
  for(var i=0;i<n;i++)a.push((item.aspect&&item.aspect[i])||(lay==='s'?5:(FLEX[lay][i]>1?2.2:1.1)));
  return a;
}
// Draws a whole item (all its boxes) into a new canvas that fits maxW × maxH.
function drawItem(item,maxW,maxH,guides,vertical){
  var lay=String(item.layout||3),asp=itemAspects(item),n=asp.length,gap=guides?10:6,h,W,H;
  var vert=vertical&&lay==='s',sum=asp.reduce(function(a,b){return a+b;},0),wmax=Math.max.apply(null,asp);
  if(vert){h=Math.min(maxH,maxW/wmax);W=wmax*h;H=h*n+gap*(n-1);}
  else{h=Math.min(maxH,(maxW-gap*(n-1))/sum);W=sum*h+gap*(n-1);H=h;}
  var dpr=window.devicePixelRatio||1,cv=document.createElement('canvas');
  cv.width=Math.ceil(W*dpr);cv.height=Math.ceil(H*dpr);cv.style.width=W+'px';cv.style.height=H+'px';
  var ctx=cv.getContext('2d');ctx.scale(dpr,dpr);
  var x=0,y=0,strokes=item.strokes||{};
  for(var i=0;i<n;i++){
    var bw=asp[i]*h;paintBox(ctx,x,y,bw,h,strokes[i],guides);
    if(guides){ctx.strokeStyle='#D6DCDC';ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,bw-2,h-2);}
    if(vert)y+=h+gap;else x+=bw+gap;
  }
  return cv;
}
function doneItems(){
  var d=(L.dict&&L.dict.done)||{};
  return Object.keys(d).sort().map(function(k){return d[k];});
}
function fillSheet(el,h,maxW){
  var items=doneItems();el.innerHTML='';
  if(!items.length){el.innerHTML='<span class="empty">Finished words line up here.</span>';return;}
  items.forEach(function(it){var w=document.createElement('div');w.className='th'+(it.neat?' neat':'');
    w.appendChild(drawItem(it,maxW,h,false,false));el.appendChild(w);});
}

// ---------- student dictation pad ----------
function padVisible(){
  var s=L.sess||{};
  return L.role==='student'&&s.phase==='lesson'&&(s.part===8||!!(L.dict&&L.dict.show));
}
function padSync(force){
  if(L.role!=='student')return;
  var vis=padVisible();$('lsPad').classList.toggle('on',vis);
  if(!vis){L.padLayout=null;return;}
  var cur=(L.dict&&L.dict.cur)||{},lay=String(cur.layout||3);
  if(L.padLayout!==lay||force)padBuild(lay);else padRedraw();
  // forget strokes the teacher cleared
  var st=cur.strokes||{};
  L.myStrokes=L.myStrokes.filter(function(x){return st[x.box]&&st[x.box][x.key];});
  $('lsUndo').disabled=!L.myStrokes.length;
  $('lsNeat').classList.toggle('on',!!cur.neat);
  fillSheet($('lsSheet'),46,600);
}
function padBuild(lay){
  var box=$('lsBoxes');box.innerHTML='';box.className='boxes'+(lay==='s'?' s':'');
  L.padLayout=lay;L.padCanvases=[];
  var avail=Math.min(window.innerWidth-40,1000);
  LABELS[lay].forEach(function(lb,i){
    var w=document.createElement('div');w.className='wbox';w.style.flex=String(FLEX[lay][i]);
    var cv=document.createElement('canvas');
    cv.style.height=(lay==='s'?Math.max(150,Math.min(190,avail/5.2)):Math.max(170,Math.min(240,avail/4.3)))+'px';
    w.appendChild(cv);
    var l=document.createElement('div');l.className='lbl';l.textContent=lb;w.appendChild(l);
    box.appendChild(w);attachPen(cv,i);L.padCanvases.push(cv);
  });
  padRedraw();
  var asp=L.padCanvases.map(function(c){return Math.round(c.clientWidth/c.clientHeight*100)/100;});
  var cur=(L.dict&&L.dict.cur)||{};
  if(asp[0]&&JSON.stringify(cur.aspect||[])!==JSON.stringify(asp))L.ref.child('dict/cur/aspect').set(asp);
}
function sizeCanvas(cv){
  var dpr=window.devicePixelRatio||1,w=Math.round(cv.clientWidth*dpr),h=Math.round(cv.clientHeight*dpr);
  if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h;}
  var ctx=cv.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);return ctx;
}
function padRedraw(){
  var cur=(L.dict&&L.dict.cur)||{},st=cur.strokes||{};
  L.padCanvases.forEach(function(cv,i){
    var ctx=sizeCanvas(cv);ctx.clearRect(0,0,cv.clientWidth,cv.clientHeight);
    paintBox(ctx,0,0,cv.clientWidth,cv.clientHeight,st[i],true);
    if(cv._live&&cv._live.length)drawLive(cv,cv._live,0);
  });
}
function drawLive(cv,pts,from){
  var ctx=cv.getContext('2d'),w=cv.clientWidth,h=cv.clientHeight;
  ctx.save();ctx.strokeStyle='#14213d';ctx.lineWidth=Math.max(1.2,h*.028);ctx.lineCap='round';ctx.lineJoin='round';
  ctx.beginPath();var s=Math.max(0,from-1);ctx.moveTo(pts[s][0]*w,pts[s][1]*h);
  if(pts.length===1)ctx.lineTo(pts[0][0]*w+.1,pts[0][1]*h);
  for(var i=s+1;i<pts.length;i++)ctx.lineTo(pts[i][0]*w,pts[i][1]*h);
  ctx.stroke();ctx.restore();
}
function attachPen(cv,idx){
  var id=null;
  function pt(e){var r=cv.getBoundingClientRect();
    return[Math.min(1,Math.max(0,(e.clientX-r.left)/r.width)),Math.min(1,Math.max(0,(e.clientY-r.top)/r.height))];}
  cv.addEventListener('pointerdown',function(e){
    if(e.pointerType==='pen')L.penSeen=true;
    if(e.pointerType==='touch'&&L.penSeen){e.preventDefault();return;} // palm rejection once a stylus is in use
    e.preventDefault();id=e.pointerId;try{cv.setPointerCapture(id);}catch(x){}
    cv._live=[pt(e)];drawLive(cv,cv._live,0);
  });
  cv.addEventListener('pointermove',function(e){
    if(e.pointerId!==id||!cv._live)return;e.preventDefault();
    var evs=e.getCoalescedEvents?e.getCoalescedEvents():[e];if(!evs.length)evs=[e];
    var n=cv._live.length;evs.forEach(function(ev){cv._live.push(pt(ev));});
    drawLive(cv,cv._live,n);
  });
  function end(e){
    if(e.pointerId!==id||!cv._live)return;
    var pts=cv._live;cv._live=null;id=null;
    // thin the stroke a little so it syncs fast
    var out=[pts[0]];for(var i=1;i<pts.length;i++){var a=out[out.length-1],b=pts[i];if(Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1])>.004||i===pts.length-1)out.push(b);}
    var ref=L.ref.child('dict/cur/strokes/'+idx).push(encPts(out));
    L.myStrokes.push({box:idx,key:ref.key});
  }
  cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',end);
  cv.addEventListener('touchstart',function(e){e.preventDefault();},{passive:false});
}
function padUndo(){
  var x=L.myStrokes.pop();if(!x)return;
  L.ref.child('dict/cur/strokes/'+x.box+'/'+x.key).remove();
}

// =============== TEACHER SIDE ===============
function teacherEnter(){
  document.body.classList.add('tv');
  $('tCode').textContent='Student iPad code: '+L.code;
  $('tExit').onclick=lessonExit;
  $('tSettings').onclick=teacherSettings;
  $('tPlus').onclick=function(){addBonus(30,false);};
  $('tMinus').onclick=function(){addBonus(-30,false);};
  document.querySelectorAll('#tLay button').forEach(function(bt){
    bt.onclick=function(){L.ref.child('dict/cur').set({layout:bt.dataset.l==='s'?'s':+bt.dataset.l});};
  });
  $('tNeat').onclick=function(){
    var cur=(L.dict&&L.dict.cur)||{};if(cur.neat)return;
    L.ref.child('dict/cur/neat').set(true);addBonus(lsettings().neatSec,true);
  };
  $('tRetry').onclick=function(){L.ref.child('dict/cur').update({strokes:null,neat:null});};
  $('tNext').onclick=function(){
    var cur=(L.dict&&L.dict.cur)||{};
    if(cur.strokes)L.ref.child('dict/done').push({layout:cur.layout||3,aspect:cur.aspect||null,strokes:cur.strokes,neat:!!cur.neat});
    L.ref.child('dict/cur').set({layout:cur.layout||3,aspect:cur.aspect||null});
  };
  $('tShowPad').onchange=function(){L.ref.child('dict/show').set($('tShowPad').checked);};
  listen('name',function(v){L.name=v||'';$('tName').textContent=L.name||'Student';});
  listen('settings',function(v){L.set=v;teacherSession();});
  listen('session',function(v){L.sess=v||{phase:'idle'};teacherSession();});
  listen('challenge',function(v){L.chal=v;teacherChallenge();});
  listen('dict',function(v){L.dict=v;teacherDict();});
  listen('game',function(v){L.game=v||{};teacherGame();});
  listen('presence/student',function(v){L.present=!!v;
    $('tPresence').innerHTML=v?'🟢 Student iPad connected':'⚪ Student iPad not connected';});
  window.addEventListener('resize',teacherDict);
}
function teacherTick(){
  updateTimers();
  var s=L.sess||{},st=lsettings();
  if(s.day){
    var cap=st.capSec*1000,b=s.bonusMs||0;
    $('tBonus').textContent='Starting time '+fmt(st.bankSec*1000)+' · bonus earned '+fmt(Math.max(0,b))+(b>=cap?' (bonus cap reached)':' of '+fmt(cap))+
      (s.runningSince?' · ⏳ his clock is running':'');
  }else $('tBonus').textContent='Start a session to fill the time bank.';
}
function addBonus(sec,capped){
  var capMs=lsettings().capSec*1000;
  L.ref.child('session/bonusMs').transaction(function(cur){
    cur=cur||0;var n=cur+sec*1000;
    if(capped)n=Math.min(n,Math.max(cur,capMs));
    return n;
  });
}
function teacherStart(day){
  var d=DAYS[day];
  L.ref.child('session').set({day:day,part:d.first,phase:'lesson',movesLeft:0,usedMs:0,bonusMs:0,
    runningSince:null,bankOut:false,startedAt:firebase.database.ServerValue.TIMESTAMP});
  L.ref.child('dict').set({cur:{layout:3}});
  L.ref.child('challenge').remove();
}
function teacherPartDone(){
  var s=L.sess;if(!s||s.phase!=='lesson')return;
  var mv=lsettings().moves[s.part];
  if(mv===0||s.bankOut||remainingMs()<=0)lessonEndBreak(false);
  else L.ref.child('session').update({phase:'chess',movesLeft:mv});
}
function teacherSession(){
  var s=L.sess||{phase:'idle'},st=lsettings(),box=$('tSession'),h='';
  var startBtns='<div class="btns" style="margin-top:10px"><button class="primary" id="tDayA">▶ '+DAYS.A.label+'</button><button class="primary" id="tDayB">▶ '+DAYS.B.label+'</button></div>';
  if(!s.day||s.phase==='idle'){h='<div style="font-weight:800">Start a session</div><div class="small">Each session starts with a fresh time bank.</div>'+startBtns;}
  else{
    var d=DAYS[s.day],chips='<div class="parts" style="justify-content:flex-start">';
    for(var p=d.first;p<=d.last;p++){var cls=(p<s.part||s.phase==='done')?'done':(p===s.part?'now':'');chips+='<span class="'+cls+'">'+p+' · '+PARTS[p]+'</span>';}
    chips+='</div>';
    if(s.phase==='done'){h='<div style="font-weight:800">Session finished 🎉</div>'+chips+startBtns;}
    else if(s.phase==='lesson'){
      var mv=st.moves[s.part],out=s.bankOut||remainingMs()<=0,label;
      if(mv===0||out)label='✅ Part '+s.part+' done → next part'+(out&&mv!==0?' (chess time used up)':'');
      else label='✅ Part '+s.part+' done → ♟ '+(mv===-1?'rest of chess time':movesText(mv));
      h='<div class="small">'+DAYS[s.day].label+'</div><div class="status">Now: Part '+s.part+' · '+PARTS[s.part]+'</div>'+chips+
        '<button class="primary bigbtn" id="tDone">'+label+'</button>'+
        '<div class="btns" style="margin-top:10px"><button id="tSkip">Skip chess for this part</button><button id="tEnd">End session</button></div>';
    }else if(s.phase==='chess'){
      h='<div class="small">'+DAYS[s.day].label+'</div><div class="status">♟ Chess break after Part '+s.part+'</div>'+chips+
        '<div class="sub" style="font-size:1.1rem">'+(s.movesLeft===-1?'Using the rest of his time':(s.movesLeft+(s.movesLeft===1?' move':' moves')+' left'))+'</div>'+
        '<div class="btns" style="margin-top:10px"><button class="blue" id="tStopBreak">End chess break</button><button id="tEnd">End session</button></div>';
    }
  }
  box.innerHTML=h;
  var bind=function(id,fn){var e=$(id);if(e)e.onclick=fn;};
  bind('tDayA',function(){teacherStart('A');});bind('tDayB',function(){teacherStart('B');});
  bind('tDone',teacherPartDone);bind('tSkip',function(){lessonEndBreak(false);});
  bind('tStopBreak',function(){lessonEndBreak(false);});
  bind('tEnd',function(){L.ref.child('session').update({phase:'done',movesLeft:0});});
  teacherTick();
}
function teacherChallenge(){
  var c=L.chal,box=$('tChal');
  if(!c||c.status!=='open'){box.style.display='none';return;}
  box.style.display='';
  box.innerHTML='<div class="small">He captured a '+NAMES[c.piece]+' '+GLYPH[c.piece]+VS+' — '+KINDS[c.kind]+':</div><div class="chal'+(c.kind==='sentence'?' sent':'')+'" style="margin:8px 0">'+esc(c.text)+'</div>'+
    '<div class="btns"><button class="primary" id="tRight">✓ Read it (+'+lsettings().cardSec+'s)</button><button id="tMiss">✗ Not yet</button></div>';
  $('tRight').onclick=function(){addBonus(lsettings().cardSec,true);L.ref.child('challenge/status').set('right');};
  $('tMiss').onclick=function(){L.ref.child('challenge/status').set('miss');};
}
function teacherDict(){
  if(L.role!=='teacher')return;
  var d=L.dict||{},cur=d.cur||{layout:3},lay=String(cur.layout||3);
  document.querySelectorAll('#tLay button').forEach(function(b){b.classList.toggle('on',b.dataset.l===lay);});
  var live=$('tLive'),W=Math.max(200,live.clientWidth-16);live.innerHTML='';
  live.appendChild(drawItem(cur,W,150,true,true));
  $('tNeat').disabled=!!cur.neat;$('tNeat').textContent=cur.neat?'⭐ Marked neat':'⭐ Neat (+'+lsettings().neatSec+'s)';
  $('tShowPad').checked=!!d.show;
  fillSheet($('tDoneList'),36,W);
}
function teacherGame(){
  var g=L.game||{},c=new Chess(),list=g.uci?String(g.uci).split(' '):[];
  try{for(var i=0;i<list.length;i++)c.make(c.findUci(list[i]));}catch(e){}
  var h='';
  for(var sq=0;sq<64;sq++){var r=sq>>3,f=sq&7,p=c.board[sq];
    h+='<div class="'+((r+f)%2?'dark':'light')+'">'+(p?'<span class="piece '+colorOf(p)+'" style="font-size:inherit">'+GLYPH[p.toUpperCase()]+VS+'</span>':'')+'</div>';}
  $('tBoard').innerHTML=h;
  var lv=g.level||3,stt=g.stats||{w:0,l:0,d:0};
  $('tGameInfo').textContent='Level '+lv+' · '+LEVELS[lv].name+' · '+Math.ceil(list.length/2)+' moves played · W '+stt.w+' L '+stt.l+' D '+stt.d;
}
function teacherSettings(){
  var st=lsettings(),mv='';
  for(var p=1;p<=10;p++)mv+='<div>'+p+'. '+PARTS[p]+(p===5||p===10?' <span class="small">(last part)</span>':'')+'</div><input data-p="'+p+'" value="'+(st.moves[p]===-1?'R':st.moves[p])+'">';
  var ta=function(k,label){return '<div class="flabel">'+label+'</div><textarea id="li_'+k+'">'+esc(st.lists[k])+'</textarea>';};
  lsModal('<h2>⚙️ Lesson settings</h2>'+
    '<div class="flabel">Student name</div><input type="text" class="plain" id="sName" value="'+esc(L.name)+'">'+
    '<div class="flabel">Chess time</div>'+
    '<div class="frow">Starting time bank (minutes)<input type="number" step="0.5" min="0" id="sBank" value="'+st.bankSec/60+'"></div>'+
    '<div class="frow">Most bonus time per session (minutes)<input type="number" step="0.5" min="0" id="sCap" value="'+st.capSec/60+'"></div>'+
    '<div class="frow">Bonus for a neat dictation item (seconds)<input type="number" min="0" id="sNeat" value="'+st.neatSec+'"></div>'+
    '<div class="frow">Bonus for reading a capture card (seconds)<input type="number" min="0" id="sCard" value="'+st.cardSec+'"></div>'+
    '<div class="flabel">Moves earned after each part</div><div class="small">Number of moves, 0 for no chess, or R for the rest of the time bank.</div>'+
    '<div class="mvgrid" id="sMoves">'+mv+'</div>'+
    '<label class="toggle" style="margin-top:12px"><input type="checkbox" id="sChal"'+(st.challenges?' checked':'')+'> Capture challenges (a card pops up when he captures)</label>'+
    '<div class="small">One per line. Pawn → sound cards or words to know · Knight/Bishop → real words · Rook → nonsense words · Queen → sentences.</div>'+
    ta('sound','Sound cards (pawn)')+ta('hf','Words to know (pawn)')+ta('real','Real words (knight, bishop)')+ta('nonsense','Nonsense words (rook)')+ta('sentence','Sentences (queen)')+
    '<div class="btns" style="margin-top:14px"><button id="lsCancel">Cancel</button><button class="primary" id="sSave">Save</button></div>');
  $('lsCancel').onclick=lsClose;
  $('sSave').onclick=function(){
    var num=function(id,mult,def){var v=parseFloat($(id).value);return isNaN(v)||v<0?def:Math.round(v*mult);};
    var moves=[0];
    document.querySelectorAll('#sMoves input').forEach(function(inp){var v=inp.value.trim().toUpperCase();
      moves[+inp.dataset.p]=v==='R'?-1:(isNaN(parseInt(v,10))?LDEF.moves[+inp.dataset.p]:Math.max(0,parseInt(v,10)));});
    var lists={};Object.keys(LDEF.lists).forEach(function(k){lists[k]=$('li_'+k).value;});
    var out={bankSec:num('sBank',60,st.bankSec),capSec:num('sCap',60,st.capSec),neatSec:num('sNeat',1,st.neatSec),
      cardSec:num('sCard',1,st.cardSec),moves:moves,challenges:$('sChal').checked,lists:lists};
    L.ref.child('settings').set(out);
    var nm=($('sName').value||'').trim();
    if(nm&&nm!==L.name){L.ref.child('name').set(nm);fb.ref('chessRooms/_lessonIndex/'+L.code).set(nm);}
    lsClose();toast('Settings saved');
  };
}
