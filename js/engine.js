// ================= CHESS ENGINE (rules + AI) =================
var START_FEN='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
var FILES='abcdefgh';
function sqName(i){return FILES[i&7]+(8-(i>>3));}
function sqIndex(s){return (8-parseInt(s[1],10))*8+FILES.indexOf(s[0]);}
function colorOf(p){return p?(p<'a'?'w':'b'):null;}
var PV={P:100,N:320,B:330,R:500,Q:900,K:0};
var KNIGHT_T=[],KING_T=[],RAYS=[];
(function(){
  var KN=[[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  var KG=[[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
  var DIRS=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
  for(var s=0;s<64;s++){
    var r=s>>3,c=s&7,i,R,C;KNIGHT_T[s]=[];KING_T[s]=[];RAYS[s]=[];
    for(i=0;i<8;i++){R=r+KN[i][0];C=c+KN[i][1];if(R>=0&&R<8&&C>=0&&C<8)KNIGHT_T[s].push(R*8+C);}
    for(i=0;i<8;i++){R=r+KG[i][0];C=c+KG[i][1];if(R>=0&&R<8&&C>=0&&C<8)KING_T[s].push(R*8+C);}
    for(i=0;i<8;i++){var ray=[];R=r+DIRS[i][0];C=c+DIRS[i][1];
      while(R>=0&&R<8&&C>=0&&C<8){ray.push(R*8+C);R+=DIRS[i][0];C+=DIRS[i][1];}
      RAYS[s].push(ray);}
  }
})();

function Chess(fen){this.load(fen||START_FEN);}
Chess.prototype.load=function(fen){
  var f=fen.split(' ');this.board=[];for(var k=0;k<64;k++)this.board.push(null);
  var i=0;for(var j=0;j<f[0].length;j++){var ch=f[0][j];if(ch==='/')continue;if(ch>='1'&&ch<='8')i+=+ch;else this.board[i++]=ch;}
  this.turn=f[1];var cs=f[2];
  this.castling={K:cs.indexOf('K')>=0,Q:cs.indexOf('Q')>=0,k:cs.indexOf('k')>=0,q:cs.indexOf('q')>=0};
  this.ep=(f[3]&&f[3]!=='-')?sqIndex(f[3]):-1;this.half=+(f[4]||0);this.full=+(f[5]||1);
  this.stack=[];this.keys=[this.key()];
};
Chess.prototype.key=function(){
  var s='';for(var i=0;i<64;i++)s+=this.board[i]||'.';
  var c=this.castling;return s+this.turn+(c.K?'K':'')+(c.Q?'Q':'')+(c.k?'k':'')+(c.q?'q':'')+this.ep;
};
Chess.prototype.kingSq=function(color){return this.board.indexOf(color==='w'?'K':'k');};
Chess.prototype.attacked=function(sq,by){
  var b=this.board,r=sq>>3,c=sq&7,i,j,t;
  if(by==='w'){if(r<7){if(c>0&&b[sq+7]==='P')return true;if(c<7&&b[sq+9]==='P')return true;}}
  else{if(r>0){if(c>0&&b[sq-9]==='p')return true;if(c<7&&b[sq-7]==='p')return true;}}
  var w=by==='w',N=w?'N':'n',K=w?'K':'k',R=w?'R':'r',B=w?'B':'b',Q=w?'Q':'q';
  t=KNIGHT_T[sq];for(i=0;i<t.length;i++)if(b[t[i]]===N)return true;
  t=KING_T[sq];for(i=0;i<t.length;i++)if(b[t[i]]===K)return true;
  var rays=RAYS[sq];
  for(var d=0;d<8;d++){var ray=rays[d];for(j=0;j<ray.length;j++){var p=b[ray[j]];
    if(p){if(p===Q||(d<4?p===R:p===B))return true;break;}}}
  return false;
};
Chess.prototype.attackers=function(sq,by){
  var b=this.board,r=sq>>3,c=sq&7,i,j,t,out=[];
  if(by==='w'){if(r<7){if(c>0&&b[sq+7]==='P')out.push(sq+7);if(c<7&&b[sq+9]==='P')out.push(sq+9);}}
  else{if(r>0){if(c>0&&b[sq-9]==='p')out.push(sq-9);if(c<7&&b[sq-7]==='p')out.push(sq-7);}}
  var w=by==='w',N=w?'N':'n',K=w?'K':'k',R=w?'R':'r',B=w?'B':'b',Q=w?'Q':'q';
  t=KNIGHT_T[sq];for(i=0;i<t.length;i++)if(b[t[i]]===N)out.push(t[i]);
  t=KING_T[sq];for(i=0;i<t.length;i++)if(b[t[i]]===K)out.push(t[i]);
  for(var d=0;d<8;d++){var ray=RAYS[sq][d];for(j=0;j<ray.length;j++){var p=b[ray[j]];
    if(p){if(p===Q||(d<4?p===R:p===B))out.push(ray[j]);break;}}}
  return out;
};
Chess.prototype.inCheck=function(color){color=color||this.turn;return this.attacked(this.kingSq(color),color==='w'?'b':'w');};
Chess.prototype.pseudo=function(){
  var b=this.board,us=this.turn,them=us==='w'?'b':'w',ms=[],s,i,j,t;
  function promos(from,to,p,cap){var L=['Q','R','B','N'];for(var k=0;k<4;k++)ms.push({from:from,to:to,piece:p,captured:cap,promo:L[k]});}
  for(s=0;s<64;s++){
    var p=b[s];if(!p||colorOf(p)!==us)continue;var T=p.toUpperCase(),tp;
    if(T==='P'){
      var dir=us==='w'?-8:8,start=us==='w'?6:1,promoR=us==='w'?0:7,r=s>>3,c=s&7,one=s+dir;
      if(!b[one]){
        if((one>>3)===promoR)promos(s,one,p,null);
        else{ms.push({from:s,to:one,piece:p,captured:null});
          if(r===start&&!b[one+dir])ms.push({from:s,to:one+dir,piece:p,captured:null,flag:'double'});}
      }
      for(var dc=-1;dc<=1;dc+=2){var cc=c+dc;if(cc<0||cc>7)continue;var to=one+dc;tp=b[to];
        if(tp&&colorOf(tp)===them){if((to>>3)===promoR)promos(s,to,p,tp);else ms.push({from:s,to:to,piece:p,captured:tp});}
        else if(to===this.ep&&!tp)ms.push({from:s,to:to,piece:p,captured:us==='w'?'p':'P',flag:'ep'});}
    }else if(T==='N'||T==='K'){
      t=T==='N'?KNIGHT_T[s]:KING_T[s];
      for(i=0;i<t.length;i++){tp=b[t[i]];if(!tp||colorOf(tp)===them)ms.push({from:s,to:t[i],piece:p,captured:tp||null});}
      if(T==='K'){
        var cs=this.castling;
        if(us==='w'&&s===60){
          if(cs.K&&!b[61]&&!b[62]&&b[63]==='R'&&!this.attacked(60,'b')&&!this.attacked(61,'b')&&!this.attacked(62,'b'))ms.push({from:60,to:62,piece:p,captured:null,flag:'castle'});
          if(cs.Q&&!b[59]&&!b[58]&&!b[57]&&b[56]==='R'&&!this.attacked(60,'b')&&!this.attacked(59,'b')&&!this.attacked(58,'b'))ms.push({from:60,to:58,piece:p,captured:null,flag:'castle'});
        }else if(us==='b'&&s===4){
          if(cs.k&&!b[5]&&!b[6]&&b[7]==='r'&&!this.attacked(4,'w')&&!this.attacked(5,'w')&&!this.attacked(6,'w'))ms.push({from:4,to:6,piece:p,captured:null,flag:'castle'});
          if(cs.q&&!b[3]&&!b[2]&&!b[1]&&b[0]==='r'&&!this.attacked(4,'w')&&!this.attacked(3,'w')&&!this.attacked(2,'w'))ms.push({from:4,to:2,piece:p,captured:null,flag:'castle'});
        }
      }
    }else{
      var d0=T==='B'?4:0,d1=T==='R'?4:8;
      for(var d=d0;d<d1;d++){var ray=RAYS[s][d];for(j=0;j<ray.length;j++){tp=b[ray[j]];
        if(!tp)ms.push({from:s,to:ray[j],piece:p,captured:null});
        else{if(colorOf(tp)===them)ms.push({from:s,to:ray[j],piece:p,captured:tp});break;}}}
    }
  }
  return ms;
};
Chess.prototype.make=function(m,fast){
  var b=this.board,us=this.turn;
  this.stack.push({m:m,castling:{K:this.castling.K,Q:this.castling.Q,k:this.castling.k,q:this.castling.q},ep:this.ep,half:this.half,k:!fast});
  b[m.from]=null;
  if(m.flag==='ep')b[m.to+(us==='w'?8:-8)]=null;
  b[m.to]=m.promo?(us==='w'?m.promo:m.promo.toLowerCase()):m.piece;
  if(m.flag==='castle'){
    if(m.to===62){b[61]=b[63];b[63]=null;}else if(m.to===58){b[59]=b[56];b[56]=null;}
    else if(m.to===6){b[5]=b[7];b[7]=null;}else if(m.to===2){b[3]=b[0];b[0]=null;}
  }
  var cs=this.castling;
  if(m.piece==='K'){cs.K=false;cs.Q=false;}else if(m.piece==='k'){cs.k=false;cs.q=false;}
  if(m.from===63||m.to===63)cs.K=false;if(m.from===56||m.to===56)cs.Q=false;
  if(m.from===7||m.to===7)cs.k=false;if(m.from===0||m.to===0)cs.q=false;
  this.ep=m.flag==='double'?(m.from+m.to)/2:-1;
  this.half=(m.piece==='P'||m.piece==='p'||m.captured)?0:this.half+1;
  if(us==='b')this.full++;
  this.turn=us==='w'?'b':'w';
  if(!fast)this.keys.push(this.key());
};
Chess.prototype.undo=function(){
  var u=this.stack.pop();if(!u)return null;var m=u.m,b=this.board;
  this.turn=this.turn==='w'?'b':'w';var us=this.turn;
  b[m.from]=m.piece;
  if(m.flag==='ep'){b[m.to]=null;b[m.to+(us==='w'?8:-8)]=m.captured;}
  else b[m.to]=m.captured||null;
  if(m.flag==='castle'){
    if(m.to===62){b[63]=b[61];b[61]=null;}else if(m.to===58){b[56]=b[59];b[59]=null;}
    else if(m.to===6){b[7]=b[5];b[5]=null;}else if(m.to===2){b[0]=b[3];b[3]=null;}
  }
  this.castling=u.castling;this.ep=u.ep;this.half=u.half;if(us==='b')this.full--;
  if(u.k)this.keys.pop();
  return m;
};
Chess.prototype.moves=function(){
  var us=this.turn,out=[],ps=this.pseudo();
  for(var i=0;i<ps.length;i++){this.make(ps[i],true);if(!this.inCheck(us))out.push(ps[i]);this.undo();}
  return out;
};
function toUci(m){return sqName(m.from)+sqName(m.to)+(m.promo?m.promo.toLowerCase():'');}
Chess.prototype.findUci=function(u){var ms=this.moves();for(var i=0;i<ms.length;i++)if(toUci(ms[i])===u)return ms[i];return null;};
Chess.prototype.insufficient=function(){
  var ps=[];for(var i=0;i<64;i++){var p=this.board[i];if(p&&p!=='K'&&p!=='k')ps.push(p.toUpperCase());}
  return ps.length===0||(ps.length===1&&(ps[0]==='N'||ps[0]==='B'));
};
Chess.prototype.repetitions=function(){var k=this.keys[this.keys.length-1],n=0;for(var i=0;i<this.keys.length;i++)if(this.keys[i]===k)n++;return n;};
Chess.prototype.status=function(){
  var ms=this.moves();
  if(!ms.length){if(this.inCheck())return{over:true,result:this.turn==='w'?'0-1':'1-0',reason:'checkmate'};return{over:true,result:'1/2-1/2',reason:'stalemate'};}
  if(this.half>=100)return{over:true,result:'1/2-1/2',reason:'the 50-move rule'};
  if(this.insufficient())return{over:true,result:'1/2-1/2',reason:'not enough pieces left to checkmate'};
  if(this.repetitions()>=3)return{over:true,result:'1/2-1/2',reason:'the same position three times'};
  return{over:false};
};
Chess.prototype.san=function(m){
  var s;
  if(m.flag==='castle')s=(m.to&7)===6?'O-O':'O-O-O';
  else{var T=m.piece.toUpperCase();
    if(T==='P'){s=m.captured?FILES[m.from&7]+'x'+sqName(m.to):sqName(m.to);if(m.promo)s+='='+m.promo;}
    else{s=T;var others=this.moves().filter(function(o){return o.piece===m.piece&&o.to===m.to&&o.from!==m.from;});
      if(others.length){
        var sf=others.some(function(o){return (o.from&7)===(m.from&7);}),sr=others.some(function(o){return (o.from>>3)===(m.from>>3);});
        if(!sf)s+=FILES[m.from&7];else if(!sr)s+=(8-(m.from>>3));else s+=sqName(m.from);}
      if(m.captured)s+='x';s+=sqName(m.to);}}
  this.make(m,true);if(this.inCheck())s+=this.moves().length?'+':'#';this.undo();
  return s;
};

// ---- evaluation ----
var PST={
P:[0,0,0,0,0,0,0,0,50,50,50,50,50,50,50,50,10,10,20,30,30,20,10,10,5,5,10,25,25,10,5,5,0,0,0,20,20,0,0,0,5,-5,-10,0,0,-10,-5,5,5,10,10,-20,-20,10,10,5,0,0,0,0,0,0,0,0],
N:[-50,-40,-30,-30,-30,-30,-40,-50,-40,-20,0,0,0,0,-20,-40,-30,0,10,15,15,10,0,-30,-30,5,15,20,20,15,5,-30,-30,0,15,20,20,15,0,-30,-30,5,10,15,15,10,5,-30,-40,-20,0,5,5,0,-20,-40,-50,-40,-30,-30,-30,-30,-40,-50],
B:[-20,-10,-10,-10,-10,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,10,10,5,0,-10,-10,5,5,10,10,5,5,-10,-10,0,10,10,10,10,0,-10,-10,10,10,10,10,10,10,-10,-10,5,0,0,0,0,5,-10,-20,-10,-10,-10,-10,-10,-10,-20],
R:[0,0,0,0,0,0,0,0,5,10,10,10,10,10,10,5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,0,0,0,5,5,0,0,0],
Q:[-20,-10,-10,-5,-5,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,5,5,5,0,-10,-5,0,5,5,5,5,0,-5,0,0,5,5,5,5,0,-5,-10,5,5,5,5,5,0,-10,-10,0,5,0,0,0,0,-10,-20,-10,-10,-5,-5,-10,-10,-20],
K:[-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-20,-30,-30,-40,-40,-30,-30,-20,-10,-20,-20,-20,-20,-20,-20,-10,20,20,0,0,0,0,20,20,20,30,10,0,0,10,30,20],
KE:[-50,-40,-30,-20,-20,-30,-40,-50,-30,-20,-10,0,0,-10,-20,-30,-30,-10,20,30,30,20,-10,-30,-30,-10,30,40,40,30,-10,-30,-30,-10,30,40,40,30,-10,-30,-30,-10,20,30,30,20,-10,-30,-30,-30,0,0,0,0,-30,-30,-50,-30,-30,-30,-30,-30,-30,-50]
};
function evaluate(g){
  var b=g.board,s=0,np=0,i,p;
  for(i=0;i<64;i++){p=b[i];if(p&&p!=='K'&&p!=='k'&&p!=='P'&&p!=='p')np+=PV[p.toUpperCase()];}
  var end=np<=1300;
  for(i=0;i<64;i++){p=b[i];if(!p)continue;var w=p<'a',T=w?p:p.toUpperCase();
    var idx=w?i:((7-(i>>3))*8+(i&7));var tbl=T==='K'?(end?PST.KE:PST.K):PST[T];
    var v=PV[T]+tbl[idx];s+=w?v:-v;}
  if(end&&Math.abs(s)>=400){ // help the winning side actually finish the game
    var wk=b.indexOf('K'),bk=b.indexOf('k'),win=s>0?1:-1,lk=win>0?bk:wk;
    var lr=lk>>3,lc=lk&7,cd=Math.max(3-lr,lr-4)+Math.max(3-lc,lc-4);
    var kd=Math.abs((wk>>3)-(bk>>3))+Math.abs((wk&7)-(bk&7));
    s+=win*(cd*12+(14-kd)*5);
  }
  return g.turn==='w'?s:-s;
}

// ---- search ----
var MATE=100000,nodes=0,deadline=Infinity,stopped=false;
function orderMoves(ms){
  for(var i=0;i<ms.length;i++){var m=ms[i];
    m.o=(m.captured?1000+10*PV[m.captured.toUpperCase()]-PV[m.piece.toUpperCase()]/10:0)+(m.promo?PV[m.promo]:0);}
  ms.sort(function(a,b){return b.o-a.o;});return ms;
}
function tick(){if((++nodes&1023)===0&&Date.now()>deadline)stopped=true;}
function quiesce(g,alpha,beta,qd){
  tick();if(stopped)return 0;
  var stand=evaluate(g);if(stand>=beta)return beta;if(stand>alpha)alpha=stand;if(qd<=0)return alpha;
  var us=g.turn,ms=orderMoves(g.pseudo().filter(function(m){return m.captured||m.promo;}));
  for(var i=0;i<ms.length;i++){g.make(ms[i],true);if(g.inCheck(us)){g.undo();continue;}
    var sc=-quiesce(g,-beta,-alpha,qd-1);g.undo();if(stopped)return 0;
    if(sc>=beta)return beta;if(sc>alpha)alpha=sc;}
  return alpha;
}
function negamax(g,depth,alpha,beta,ply){
  tick();if(stopped)return 0;
  if(g.half>=100)return 0;
  if(depth<=0)return quiesce(g,alpha,beta,6);
  var us=g.turn,ms=orderMoves(g.pseudo()),legal=0;
  for(var i=0;i<ms.length;i++){g.make(ms[i],true);if(g.inCheck(us)){g.undo();continue;}legal++;
    var sc=-negamax(g,depth-1,-beta,-alpha,ply+1);g.undo();if(stopped)return 0;
    if(sc>=beta)return beta;if(sc>alpha)alpha=sc;}
  if(!legal)return g.inCheck(us)?-MATE+ply:0;
  return alpha;
}
// Scores every legal move for the side to move. Returns [{m,score}] best first.
function analyzeRoot(g,maxDepth,timeMs){
  var root=g.moves();if(!root.length)return[];
  var results=null,start=Date.now();
  for(var d=1;d<=maxDepth;d++){
    deadline=d===1?Infinity:start+timeMs;stopped=false;nodes=0;
    var cur=[];
    for(var i=0;i<root.length;i++){var m=root[i];g.make(m);var sc;
      if(g.repetitions()>=2)sc=0; // treat repeating as a draw so a winning side keeps making progress
      else{var st=g.moves().length;
        if(!st)sc=g.inCheck()?MATE-1:0;
        else sc=-negamax(g,d-1,-MATE-1,MATE+1,1);}
      g.undo();if(stopped)break;cur.push({m:m,score:sc});}
    if(stopped)break;
    cur.sort(function(a,b){return b.score-a.score;});results=cur;
    if(results[0].score>=MATE-2)break;
  }
  return results;
}
if(typeof module!=='undefined')module.exports={Chess:Chess,analyzeRoot:analyzeRoot,toUci:toUci,MATE:MATE};
// ================= END ENGINE =================
