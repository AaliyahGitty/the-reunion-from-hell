'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const dir=process.env.DATA_DIR || path.join(__dirname,'data');fs.mkdirSync(dir,{recursive:true});
const db=new DatabaseSync(path.join(dir,'reunion.sqlite'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
db.exec(`CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY,phase INTEGER NOT NULL DEFAULT 0,killer INTEGER DEFAULT -1,decoys TEXT DEFAULT '[]',created INTEGER NOT NULL,host TEXT);
CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY,room TEXT NOT NULL,name TEXT NOT NULL COLLATE NOCASE,salt TEXT NOT NULL,hash TEXT NOT NULL,seat INTEGER NOT NULL,joined INTEGER NOT NULL,UNIQUE(room,name),UNIQUE(room,seat));
CREATE TABLE IF NOT EXISTS gossip(id INTEGER PRIMARY KEY AUTOINCREMENT,room TEXT NOT NULL,phase INTEGER NOT NULL,author TEXT NOT NULL,text TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ready(room TEXT NOT NULL,phase INTEGER NOT NULL,player TEXT NOT NULL,PRIMARY KEY(room,phase,player));
CREATE TABLE IF NOT EXISTS votes(room TEXT NOT NULL,player TEXT NOT NULL,target INTEGER NOT NULL,PRIMARY KEY(room,player));
CREATE TABLE IF NOT EXISTS private_messages(id INTEGER PRIMARY KEY AUTOINCREMENT,room TEXT NOT NULL,sender TEXT NOT NULL,recipient TEXT NOT NULL,phase INTEGER NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL);`);
const roomCols=db.prepare('PRAGMA table_info(rooms)').all().map(x=>x.name);
if(!roomCols.includes('host')) db.exec('ALTER TABLE rooms ADD COLUMN host TEXT;');
const CHARACTERS=[
 ['Jules Sterling','The fan favorite','You secretly sold screenshots of the cast group chat to a gossip page.','Morgan Voss publicly calls you fake, but you once covered for Casey Bloom.','Get two people to declare you the most trustworthy cast member.'],
 ['Morgan Voss','The professional villain','You invented a fake feud to get more screen time.','Jules Sterling knows the feud was staged, and Taylor Sparks threatened to leak your contract.','Demand an apology from three different players.'],
 ['Drew Monroe','The dramatic ex','You wrote an anonymous love letter and blamed Nico Knight.','You used to date Casey Bloom, and Alex Royale helped you hide a breakup detail.','Convince somebody your ex still misses you.'],
 ['Casey Bloom','The sweetheart','You edited a confessional clip to make yourself look innocent.','Drew Monroe knows your real side, and Jules Sterling once protected your secret.','Make two people defend your innocence without asking directly.'],
 ['Riley Lux','The influencer','You bought fake followers using money from a cast fundraiser.','Blake Banks discovered the transactions, and Sam Saint promised not to reveal them.','Try to get the room to chant your catchphrase.'],
 ['Taylor Sparks','The pot stirrer','You secretly run the anonymous gossip account.','Morgan Voss once paid you for a rumor, and Parker Vale wants your password.','Start three arguments without admitting you started them.'],
 ['Alex Royale','The bitter runner-up','You tried to convince the producers to disqualify the winner.','Drew Monroe has your complaint email, and Quinn Price knows why you lost.','Demand a recount of something, anything.'],
 ['Blake Banks','The social climber','Your luxury lifestyle is funded by an unpaid loan.','Riley Lux knows you are broke, and Harper Hart has your loan paperwork.','Convince two people you own something outrageously expensive.'],
 ['Sam Saint','The silent strategist','You kept a secret spreadsheet ranking everyone by how easy they are to manipulate.','Riley Lux trusts you, but Jordan Fox found the spreadsheet.','Get another player to voluntarily share a secret with you.'],
 ['Nico Knight','The unpredictable wildcard','You pretended to receive a secret producer invitation to get backstage.','Drew Monroe pinned a love letter on you, and Skyler Reed knows your invitation was fake.','Make someone believe you know a huge secret.'],
 ['Harper Hart','The former bestie','You secretly sold an old friendship bracelet to pay an overdue bill.','Blake Banks owes you money, and Quinn Price used to be your closest friend.','Accuse someone of being a fake friend.'],
 ['Quinn Price','The receipts collector','You have a folder of screenshots, but half the timestamps are mislabeled.','Harper Hart believes you betrayed them, and Alex Royale begged you to hide a receipt.','Get three people to ask you for receipts.'],
 ['Parker Vale','The late arrival','You lied about how you got cast in the reunion special.','Taylor Sparks holds proof of your fake audition, and Jordan Fox helped you rehearse your story.','Get two players to agree you deserve your own spin-off.'],
 ['Jordan Fox','The charming schemer','You forged a congratulatory text from the producer.','Sam Saint knows it was forged, and Parker Vale helped you write it.','Get an alliance of at least three players.'],
 ['Skyler Reed','The comeback kid','You secretly leaked a fake trailer to make sure the reunion happened.','Nico Knight knows it was your idea, and Casey Bloom stole credit for your comeback.','Get the room to agree you were robbed of screen time.']
];
const CHALLENGES=[
 'REUNION HOT SEAT: Pick someone and demand a 20-second explanation of why they should be trusted. Then demand one embarrassing unrelated secret.',
 'RECEIPTS OR REGRETS: Split into groups of three. Each person shares a timeline claim; challenge one detail with a follow-up question.',
 'THE BETRAYAL CIRCLE: Name one player you trusted at the start and one you trust now. Give evidence, not vibes. Each suspect gets 30 seconds to rebut.'
];
const COLORS=['CRIMSON','GOLD','VIOLET'];
const safe=s=>String(s||'').trim();
const random=n=>crypto.randomInt(n);
const tokenSecret=(()=>{const file=path.join(dir,'secret.key');if(fs.existsSync(file))return fs.readFileSync(file);const b=crypto.randomBytes(32);fs.writeFileSync(file,b,{mode:0o600});return b;})();
const hashPassword=(password,salt)=>crypto.scryptSync(password,Buffer.from(salt,'hex'),64).toString('hex');
const sign=id=>{const data=Buffer.from(id).toString('base64url');return data+'.'+crypto.createHmac('sha256',tokenSecret).update(data).digest('base64url');};
function auth(req){const cookie=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('reunion_session='));if(!cookie)return null;const v=cookie.split('=')[1]||'';const [data,sig]=v.split('.');if(!data||!sig)return null;const expected=crypto.createHmac('sha256',tokenSecret).update(data).digest('base64url');if(sig.length!==expected.length||!crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(expected)))return null;let id;try{id=Buffer.from(data,'base64url').toString()}catch{return null};return db.prepare('SELECT id,room,name,seat FROM players WHERE id=?').get(id)||null;}
function session(res,id){res.setHeader('Set-Cookie',`reunion_session=${sign(id)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=1209600${process.env.COOKIE_SECURE==='1'?'; Secure':''}`);}
function json(res,status,obj){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(obj));}
function err(res,msg,status=400){json(res,status,{error:msg});}
const count=room=>db.prepare('SELECT COUNT(*) AS n FROM players WHERE room=?').get(room).n;
const players=room=>db.prepare('SELECT id,name,seat FROM players WHERE room=? ORDER BY seat').all(room);
const current=p=>db.prepare('SELECT * FROM rooms WHERE code=?').get(p.room);
const gate=new Map();function throttled(req){const ip=(req.socket.remoteAddress||'unknown');const k=ip+req.url;const now=Date.now(),o=gate.get(k)||[];const a=o.filter(x=>now-x<60000);if(a.length>60)return true;a.push(now);gate.set(k,a);if(gate.size>3000)gate.clear();return false;}
function chooseDecoys(killer){const group=Math.floor(killer/5),others=[0,1,2,3,4].map(i=>group*5+i).filter(i=>i!==killer);for(let i=others.length-1;i>0;i--){const j=random(i+1);[others[i],others[j]]=[others[j],others[i]];}return others.slice(0,2);}
function evidence(room){const k=room.killer,group=Math.floor(k/5),decoys=JSON.parse(room.decoys||'[]');const shortlist=[k,...decoys].sort((a,b)=>a-b);const list=ids=>ids.map(i=>CHARACTERS[i][0]).join(', ');
 return [
 {title:'ROUND ONE: THE BACKSTAGE ACCESS LOG',text:`Security recovered a damaged door log. Blaire was killed during the blackout. The only unauthorized entry came from the ${COLORS[group]} production corridor. Production assigned that corridor to five cast members: ${list([0,1,2,3,4].map(i=>group*5+i))}. All five are suspects.`,type:'Access report'},
 {title:'ROUND TWO: THE BROKEN CAMERA CLIP',text:`A second recording shows three silhouettes near the backstage door, but only one entered Blaire’s office. The three recognizable silhouettes match ${list(shortlist)}. The other two could have been passing through. Interview them about their alibis.`,type:'Video reconstruction'},
 {title:'ROUND THREE: THE FINAL RECEIPT',text:`A recovered digital door audit identifies the badge used to enter Blaire’s private office: BB-${String(k+1).padStart(2,'0')}. Each character's publicly listed badge number is unique. The audit is genuine, but the murderer can still try to explain why their badge was used.`,type:'Verified audit'}
 ];}
function privateIntel(room,seat){
 const killer=room.killer,group=Math.floor(killer/5),shortlist=[killer,...JSON.parse(room.decoys||'[]')];
 const corridor=COLORS[Math.floor(seat/5)];
 return [
   `PRODUCER NOTE: Your assigned corridor was ${corridor}. The unauthorized access came from ${COLORS[group]}. You are free to share or hide this note.`,
   shortlist.includes(seat)?'PERSONAL CAMERA ALERT: A silhouette resembling you was seen near the office door. The footage does not prove you entered. Defend your whereabouts.':'PERSONAL CAMERA ALERT: Your silhouette was not one of the three near Blaire’s office. You can disclose this, but others may not believe you.',
   seat===killer?'YOUR COVER IS CRACKING: The verified door audit identifies your character badge. You can still argue or negotiate, but the digital audit is genuine.':'FORENSIC ALERT: Investigators have authenticated the original door audit. A confession or dramatic accusation alone does not override the verified badge evidence.'
 ];
}
function publicState(p){const room=current(p),ps=players(p.room),n=ps.length,readies=db.prepare('SELECT COUNT(*) n FROM ready WHERE room=? AND phase=?').get(p.room,room.phase).n,votes=db.prepare('SELECT COUNT(*) n FROM votes WHERE room=?').get(p.room).n;const me=CHARACTERS[p.seat];const voted=db.prepare('SELECT target FROM votes WHERE room=? AND player=?').get(p.room,p.id);const ready=db.prepare('SELECT 1 FROM ready WHERE room=? AND phase=? AND player=?').get(p.room,room.phase,p.id);
const out={room:p.room,phase:room.phase,isHost:room.host===p.id,playerCount:n,players:ps.map(z=>({id:z.id,name:z.name,seat:z.seat,character:CHARACTERS[z.seat][0],title:CHARACTERS[z.seat][1],badge:room.phase===0?null:'BB-'+String(z.seat+1).padStart(2,'0'),corridor:room.phase===0?null:COLORS[Math.floor(z.seat/5)]})),me:{name:p.name,character:me[0],title:me[1],scandal:room.phase?me[2]:null,relationships:room.phase?me[3]:null,mission:room.phase?me[4]:null,role:room.phase?(p.seat===room.killer?'MURDERER':'INNOCENT'):null,roleHelp:room.phase?(p.seat===room.killer?'You murdered producer Blaire Blackwell during the blackout. Bluff, deflect suspicion, and try to survive the final vote. Your character scandal is separate from the murder.':'You did not kill Blaire. Use clues and interviews to find the killer. You may hide your unrelated scandal.'):null},readyCount:readies,readyNeeded:8,hasReadied:!!ready,voteCount:votes,hasVoted:!!voted,ownVote:voted?.target??null,challenge:room.phase>=1&&room.phase<=3?CHALLENGES[room.phase-1]:null,
 inbox:room.phase?db.prepare('SELECT id,sender,body,phase,created FROM private_messages WHERE room=? AND recipient=? ORDER BY id DESC LIMIT 100').all(p.room,p.id).reverse().map(x=>({...x,sender:db.prepare('SELECT name,seat FROM players WHERE id=?').get(x.sender)})):[],
 privateIntel:room.phase>=1?privateIntel(room,p.seat).slice(0,Math.min(room.phase,3)):[],
 gossip:room.phase?db.prepare('SELECT phase,text,created FROM gossip WHERE room=? ORDER BY id DESC LIMIT 40').all(p.room).reverse():[],evidence:room.phase>=1?evidence(room).slice(0,Math.min(room.phase,3)):[]};
if(room.phase===5){const rows=db.prepare('SELECT target,COUNT(*) total FROM votes WHERE room=? GROUP BY target').all(p.room);out.reveal={killer:CHARACTERS[room.killer][0],killerPlayer:ps.find(x=>x.seat===room.killer)?.name,correct:rows.find(x=>x.target===room.killer)?.total||0,votes:rows.map(x=>({name:CHARACTERS[x.target][0],total:x.total})),explanation:`The access log narrowed the suspect pool to five, the camera to three, and the final verified audit identified badge BB-${String(room.killer+1).padStart(2,'0')}, belonging to ${CHARACTERS[room.killer][0]}.`};}
return out;}
function insertPlayer(room,name,password){const id=crypto.randomUUID(),salt=crypto.randomBytes(16).toString('hex'),seat=count(room);db.prepare('INSERT INTO players(id,room,name,salt,hash,seat,joined) VALUES(?,?,?,?,?,?,?)').run(id,room,name,salt,hashPassword(password,salt),seat,Date.now());return id;}
function validUser(name,password){if(name.length<2||name.length>30)return 'Name must be 2–30 characters.';if(password.length<8||password.length>100)return 'Password must be 8–100 characters.';return null;}
function sendFile(req,res){const target=req.url.split('?')[0];const map={'/':'index.html','/app.js':'app.js','/style.css':'style.css'};if(!map[target])return err(res,'Not found',404);const file=path.join(__dirname,'public',map[target]);res.writeHead(200,{'Content-Type':target.endsWith('.js')?'application/javascript; charset=utf-8':target.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});fs.createReadStream(file).pipe(res);}
async function handler(req,res){if(req.method==='GET'&&!req.url.startsWith('/api/'))return sendFile(req,res);if(throttled(req))return err(res,'Too many requests. Try again shortly.',429);if(req.method==='GET'&&req.url==='/api/state'){const p=auth(req);return p?json(res,200,publicState(p)):err(res,'Please sign in.',401);}if(req.method!=='POST')return err(res,'Not found',404);
let input='';try{for await(const chunk of req){input+=chunk;if(input.length>20000)return err(res,'Request too large',413);}input=JSON.parse(input||'{}');}catch{return err(res,'Invalid request');}
const op=req.url;
if(op==='/api/create'){const name=safe(input.name),password=String(input.password||'');const bad=validUser(name,password);if(bad)return err(res,bad);let code;do{code=String(random(900000)+100000)}while(db.prepare('SELECT 1 FROM rooms WHERE code=?').get(code));db.exec('BEGIN IMMEDIATE');try{db.prepare('INSERT INTO rooms(code,created) VALUES(?,?)').run(code,Date.now());const id=insertPlayer(code,name,password);db.prepare('UPDATE rooms SET host=? WHERE code=?').run(id,code);db.exec('COMMIT');session(res,id);return json(res,200,{ok:true,code});}catch(e){db.exec('ROLLBACK');return err(res,'Could not create game',500);}}
if(op==='/api/join'){const room=safe(input.code),name=safe(input.name),password=String(input.password||'');const bad=validUser(name,password);if(bad)return err(res,bad);db.exec('BEGIN IMMEDIATE');try{const r=db.prepare('SELECT phase FROM rooms WHERE code=?').get(room);if(!r){db.exec('ROLLBACK');return err(res,'Game code not found',404);}if(r.phase!==0){db.exec('ROLLBACK');return err(res,'This game has already started.');}if(count(room)>=15){db.exec('ROLLBACK');return err(res,'The game is full.');}if(db.prepare('SELECT 1 FROM players WHERE room=? AND name=?').get(room,name)){db.exec('ROLLBACK');return err(res,'Name already taken. Sign in instead.');}const id=insertPlayer(room,name,password);db.exec('COMMIT');session(res,id);return json(res,200,{ok:true});}catch(e){db.exec('ROLLBACK');return err(res,'Could not join game',500);}}
if(op==='/api/login'){const room=safe(input.code),name=safe(input.name),password=String(input.password||'');const p=db.prepare('SELECT * FROM players WHERE room=? AND name=?').get(room,name);if(!p||!password)return err(res,'Incorrect game code, name or password',401);const h=hashPassword(password,p.salt);if(!crypto.timingSafeEqual(Buffer.from(h,'hex'),Buffer.from(p.hash,'hex')))return err(res,'Incorrect game code, name or password',401);session(res,p.id);return json(res,200,{ok:true});}
if(op==='/api/logout'){res.setHeader('Set-Cookie','reunion_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');return json(res,200,{ok:true});}
const p=auth(req);if(!p)return err(res,'Please sign in',401);const room=current(p);if(!room)return err(res,'Game not found',404);
if(op==='/api/assign'){
 if(room.phase!==0)return err(res,'Characters are locked once the reunion starts.');
 if(room.host!==p.id)return err(res,'Only the room creator can assign public characters.',403);
 const playerId=String(input.playerId||''),character=Number(input.character);
 if(!Number.isInteger(character)||character<0||character>=15)return err(res,'Invalid character.');
 db.exec('BEGIN IMMEDIATE');try{
 const target=db.prepare('SELECT id,seat FROM players WHERE id=? AND room=?').get(playerId,p.room);
 if(!target){db.exec('ROLLBACK');return err(res,'Player not found');}
 const other=db.prepare('SELECT id FROM players WHERE room=? AND seat=?').get(p.room,character);
 if(other&&other.id!==target.id){db.prepare('UPDATE players SET seat=-1 WHERE id=?').run(other.id);}
 db.prepare('UPDATE players SET seat=? WHERE id=?').run(character,target.id);
 if(other&&other.id!==target.id){db.prepare('UPDATE players SET seat=? WHERE id=?').run(target.seat,other.id);}
 db.exec('COMMIT');return json(res,200,{ok:true});
 }catch(e){db.exec('ROLLBACK');return err(res,'Unable to change cast assignment.',500);}
}
if(op==='/api/start'){if(room.phase!==0)return err(res,'Already started');if(room.host!==p.id)return err(res,'Only the room creator can start the reunion',403);if(count(p.room)!==15)return err(res,'Exactly 15 players must join before starting.');db.prepare('UPDATE rooms SET phase=1,killer=?,decoys=? WHERE code=? AND phase=0').run(random(15),JSON.stringify([]),p.room);const updated=current(p);db.prepare('UPDATE rooms SET decoys=? WHERE code=?').run(JSON.stringify(chooseDecoys(updated.killer)),p.room);return json(res,200,{ok:true});}
if(op==='/api/ready'){if(room.phase<1||room.phase>3)return err(res,'Not a clue round.');db.exec('BEGIN IMMEDIATE');try{db.prepare('INSERT OR IGNORE INTO ready(room,phase,player) VALUES(?,?,?)').run(p.room,room.phase,p.id);const n=db.prepare('SELECT COUNT(*) n FROM ready WHERE room=? AND phase=?').get(p.room,room.phase).n;if(n>=8)db.prepare('UPDATE rooms SET phase=? WHERE code=? AND phase=?').run(room.phase+1,p.room,room.phase);db.exec('COMMIT');return json(res,200,{ok:true});}catch(e){db.exec('ROLLBACK');return err(res,'Try again',500);}}
if(op==='/api/message'){
 if(room.phase<1||room.phase>4)return err(res,'Private messaging is closed.');
 const recipient=String(input.recipient||''),body=safe(input.body);
 if(body.length<2||body.length>600)return err(res,'Message must be 2–600 characters.');
 const target=db.prepare('SELECT id FROM players WHERE room=? AND id=?').get(p.room,recipient);
 if(!target||target.id===p.id)return err(res,'Choose another cast member.');
 const n=db.prepare('SELECT COUNT(*) n FROM private_messages WHERE room=? AND sender=? AND phase=?').get(p.room,p.id,room.phase).n;
 if(n>=10)return err(res,'You have sent the maximum 10 messages this round.');
 db.prepare('INSERT INTO private_messages(room,sender,recipient,phase,body,created) VALUES(?,?,?,?,?,?)').run(p.room,p.id,recipient,room.phase,body,Date.now());
 return json(res,200,{ok:true});
}
if(op==='/api/gossip'){if(room.phase<1||room.phase>4)return err(res,'Gossip is closed.');const t=safe(input.text);if(t.length<3||t.length>240)return err(res,'Gossip must be 3–240 characters.');const n=db.prepare('SELECT COUNT(*) n FROM gossip WHERE room=? AND author=? AND phase=?').get(p.room,p.id,room.phase).n;if(n>=2)return err(res,'You have used both gossip posts this round.');db.prepare('INSERT INTO gossip(room,phase,author,text,created) VALUES(?,?,?,?,?)').run(p.room,room.phase,p.id,t,Date.now());return json(res,200,{ok:true});}
if(op==='/api/vote'){if(room.phase!==4)return err(res,'Final voting is not open.');const target=Number(input.target);if(!Number.isInteger(target)||target<0||target>14)return err(res,'Choose a suspect.');db.exec('BEGIN IMMEDIATE');try{db.prepare('INSERT OR IGNORE INTO votes(room,player,target) VALUES(?,?,?)').run(p.room,p.id,target);const n=db.prepare('SELECT COUNT(*) n FROM votes WHERE room=?').get(p.room).n;if(n>=15)db.prepare('UPDATE rooms SET phase=5 WHERE code=? AND phase=4').run(p.room);db.exec('COMMIT');return json(res,200,{ok:true});}catch(e){db.exec('ROLLBACK');return err(res,'Try again',500);}}
return err(res,'Not found',404);
}
const port=Number(process.env.PORT)||3000;
if(require.main===module){http.createServer((req,res)=>{handler(req,res).catch(e=>{console.error(e);if(!res.headersSent)err(res,'Server error',500);});}).listen(port,'0.0.0.0',()=>console.log(`Reunion game running on port ${port}`));}
module.exports={handler,CHARACTERS,chooseDecoys,evidence};
