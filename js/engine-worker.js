// Runs the chess engine off the main thread so the board stays smooth while the computer thinks.
importScripts('engine.js?v=2');
onmessage=function(e){
  var d=e.data,g=new Chess();
  for(var i=0;i<d.moves.length;i++)g.make(g.findUci(d.moves[i]));
  var r=analyzeRoot(g,d.depth,d.time);
  postMessage({id:d.id,res:r.map(function(x){return{uci:toUci(x.m),score:x.score};})});
};
