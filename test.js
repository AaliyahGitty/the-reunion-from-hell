'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const {spawn}=require('node:child_process');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
test('15-player spoiler-safe version 2 complete game flow',async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'reunion-test-'));const port=32000+Math.floor(Math.random()*20000);const proc=spawn(process.execPath,['server.js'],{cwd:__dirname,env:{...process.env,DATA_DIR:tmp,PORT:String(port)}});
 let errors='';proc.stderr.on('data',x=>errors+=x);
 const url=`http://127.0.0.1:${port}`;
 async function req(endpoint,data,cookie){const r=await fetch(url+'/api/'+endpoint,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:data===undefined?undefined:JSON.stringify(data)});let j=await r.json();return {status:r.status,body:j,cookie:r.headers.get('set-cookie')?.split(';')[0]};}
 try{
  for(let i=0;i<100;i++){try{await fetch(url+'/');break;}catch{await new Promise(r=>setTimeout(r,50));}}
  const users=[];const c=await req('create',{name:'Aaliyah',password:'verysecurepass'});assert.equal(c.status,200,errors);const code=c.body.code;users.push({name:'Aaliyah',cookie:c.cookie});
  for(let i=1;i<15;i++){const v=await req('join',{code,name:'Player'+i,password:'password123'});assert.equal(v.status,200,JSON.stringify(v.body));users.push({name:'Player'+i,cookie:v.cookie});}
  let state=(await req('state',undefined,users[0].cookie)).body;assert.equal(state.playerCount,15);assert.equal(state.me.role,null);assert.equal(state.isHost,true);assert.equal(state.players.length,15);assert.ok(!JSON.stringify(state).includes('MURDERER'));
  const to=state.players[7];assert.equal((await req('assign',{playerId:to.id,character:12},users[1].cookie)).status,403);
  assert.equal((await req('assign',{playerId:to.id,character:12},users[0].cookie)).status,200);
  state=(await req('state',undefined,users[0].cookie)).body;assert.equal(new Set(state.players.map(p=>p.seat)).size,15);assert.equal(state.players.find(p=>p.id===to.id).seat,12);
  assert.equal((await req('start',{},users[1].cookie)).status,403);assert.equal((await req('start',{},users[0].cookie)).status,200);
  const states=await Promise.all(users.map(u=>req('state',undefined,u.cookie)));assert.equal(states.filter(x=>x.body.me.role==='MURDERER').length,1);const murderer=states.find(x=>x.body.me.role==='MURDERER').body.me.character;
  for(const st of states){assert.equal(st.body.phase,1);assert.equal(st.body.players.length,15);assert.ok(st.body.me.scandal);assert.equal(st.body.evidence.length,1);assert.ok(!('reveal' in st.body));}
  const receiver=states[1].body.players.find(p=>p.name==='Player2');
  assert.equal((await req('message',{recipient:receiver.id,body:'Meet me at the snacks.'},users[1].cookie)).status,200);
  assert.equal((await req('state',undefined,users[2].cookie)).body.inbox.length,1);
  assert.equal((await req('state',undefined,users[3].cookie)).body.inbox.length,0);
  assert.equal((await req('gossip',{text:'Somebody ate all the chips.'},users[0].cookie)).status,200);
  assert.equal((await req('state',undefined,users[5].cookie)).body.gossip.length,1);
  for(let round=1;round<=3;round++){
   const current=(await req('state',undefined,users[0].cookie)).body;assert.equal(current.phase,round);assert.equal(current.evidence.length,round);
   for(let i=0;i<8;i++)assert.equal((await req('ready',{},users[i].cookie)).status,200);
  }
  assert.equal((await req('state',undefined,users[0].cookie)).body.phase,4);
  const original=(await req('state',undefined,users[0].cookie)).body.players;
  for(let i=0;i<15;i++)assert.equal((await req('vote',{target:original[i].seat},users[i].cookie)).status,200);
  const end=(await req('state',undefined,users[0].cookie)).body;assert.equal(end.phase,5);assert.equal(end.reveal.killer,murderer);assert.ok(end.reveal.explanation.includes('audit'));
 }finally{proc.kill('SIGTERM');fs.rmSync(tmp,{recursive:true,force:true});}
});
