'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const PLAYER_LIMIT=12;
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
 [
  "Jules Sterling",
  "The Golden Child",
  "The season-one winner whose perfect reputation was built on a backstage deal.",
  "You accepted a secret $12,000 appearance fee from Blaire in exchange for staying silent about the finale vote. You told everyone you donated it.",
  "Morgan saw you sign the contract; Casey helped you invent the charity story. You once dated Drew before the show."
 ],
 [
  "Morgan Voss",
  "The Villain-for-Hire",
  "Everyone thinks you ruined season one, and you have the contract proving you were hired to.",
  "Blaire paid you to start a fake feud with Jules and later threatened to sue you if you exposed the producers.",
  "Jules knows your feud was fake; Taylor sold the fabricated fight to a gossip page; Harper used to defend you."
 ],
 [
  "Drew Monroe",
  "The Walking Breakup",
  "Your televised breakup turned into a national meme and you have never recovered.",
  "You secretly wrote love letters to Casey after filming and blamed Nico for the leaks. Blaire kept the originals.",
  "Casey was your ex; Alex saw you put one letter in Nico’s bag; Nico has sworn revenge for the accusation."
 ],
 [
  "Casey Bloom",
  "The Sweetheart With Edits",
  "Your innocent edit made you a fan favorite, but the show cut out your worst moment.",
  "You stole a memory card containing the unedited finale and secretly gave it to Skyler to make a comeback trailer.",
  "Drew knows you are not over them; Jules helped you cover up a cruel confessional; Skyler resents your betrayal."
 ],
 [
  "Riley Lux",
  "The Sponsored Disaster",
  "You turned the show into an influencer empire that may be entirely imaginary.",
  "You diverted $8,000 from a cast charity livestream to buy followers. Blaire kept the invoice.",
  "Blake loaned you money; Sam helped hide the invoice; Jordan offered a fake brand contract."
 ],
 [
  "Taylor Sparks",
  "The Human Screenshot",
  "The cast gossip page seems to know every secret five minutes before anyone else.",
  "You run @ReunionReceipts, but Blaire was the anonymous source feeding you half the leaks. You helped publish a forged screenshot.",
  "Morgan paid you for a feud post; Parker stole your draft password; Quinn has caught your timestamp tricks."
 ],
 [
  "Alex Royale",
  "The Runner-Up Who Never Left",
  "You lost the $100,000 prize by one vote and have demanded a recount for three years.",
  "You forged a producer complaint claiming the winner bribed the jury. Quinn knows it was your template.",
  "Jules beat you; Drew delivered your complaint; Quinn still has the original metadata."
 ],
 [
  "Blake Banks",
  "The Luxury Fraud",
  "Your designer everything is rented, but everyone still thinks you own a penthouse.",
  "You borrowed $30,000 from Harper and spent part of it helping Riley cover missing charity funds.",
  "Harper has the IOU; Riley owes you; Skyler once caught you returning borrowed jewelry."
 ],
 [
  "Sam Saint",
  "The Quiet Producer",
  "You barely spoke on camera because you preferred to control what happened off camera.",
  "You built a manipulation spreadsheet ranking the cast and supplied it to Blaire for cash.",
  "Jordan found your spreadsheet; Riley depended on your advice; Quinn can tell the dates were revised."
 ],
 [
  "Nico Knight",
  "The Uninvited Legend",
  "You crashed the original finale and somehow ended up on the cast poster.",
  "You used a fake producer pass to get backstage and accidentally deleted part of a security recording.",
  "Drew blamed you for love letters; Skyler printed your fake invitation; Parker knows your cover story."
 ],
 [
  "Harper Hart",
  "The Betrayed Bestie",
  "You were everybody’s confidant until a missing bracelet ruined your closest friendship.",
  "You sold a gifted bracelet to cover Blake’s overdue rent, then told Quinn it had been stolen.",
  "Quinn believes you stole from them; Blake owes you; Morgan was the only person who defended you."
 ],
 [
  "Quinn Price",
  "The Receipt Archivist",
  "Your color-coded folders make everybody nervous, which is exactly how you like it.",
  "You mislabeled a set of timestamps to make Alex seem innocent, then sold Blaire the originals.",
  "Alex begged you to cover for them; Harper accused you of exposing the bracelet; Taylor copied your files."
 ],
 [
  "Parker Vale",
  "The Fake Newcomer",
  "You claim the producers discovered you at an exclusive audition. They did not.",
  "You bought a fake casting email from Jordan and borrowed Taylor’s gossip login to make it look real.",
  "Jordan created your audition trail; Taylor knows the password was copied; Nico vouched for your fake invite."
 ],
 [
  "Jordan Fox",
  "The Master of Favors",
  "You always know somebody who can get things done, except that somebody is usually you.",
  "You forged Parker’s invitation, Riley’s brand offer, and a congratulatory text from Blaire.",
  "Sam knows how you fake messages; Parker paid you; Riley expects a deal you cannot deliver."
 ],
 [
  "Skyler Reed",
  "The Comeback Nobody Asked For",
  "Your dramatic departure ended season one, and you engineered this reunion to return.",
  "You leaked a fake trailer made from Casey’s stolen memory card, and it accidentally included Blaire’s private blackmail folder.",
  "Casey gave you the card; Nico printed your press pass; Blake saw you borrow props for the trailer."
 ]
];
// Fixed public canon. The murderer is generated per room only at game start.
const CAST_BIOS=["The season-one winner whose perfect reputation was built on a backstage deal.", "Everyone thinks you ruined season one, and you have the contract proving you were hired to.", "Your televised breakup turned into a national meme and you have never recovered.", "Your innocent edit made you a fan favorite, but the show cut out your worst moment.", "You turned the show into an influencer empire that may be entirely imaginary.", "The cast gossip page seems to know every secret five minutes before anyone else.", "You lost the $100,000 prize by one vote and have demanded a recount for three years.", "Your designer everything is rented, but everyone still thinks you own a penthouse.", "You barely spoke on camera because you preferred to control what happened off camera.", "You crashed the original finale and somehow ended up on the cast poster.", "You were everybody’s confidant until a missing bracelet ruined your closest friendship.", "Your color-coded folders make everybody nervous, which is exactly how you like it.", "You claim the producers discovered you at an exclusive audition. They did not.", "You always know somebody who can get things done, except that somebody is usually you.", "Your dramatic departure ended season one, and you engineered this reunion to return."];
const MOTIVES=["Make Morgan admit the original finale was rigged, without admitting you were paid.", "Demand three apologies and expose one producer manipulation.", "Get Casey to admit you were together after the show ended.", "Get two castmates to call you the most innocent person here.", "Convince three people to promote your fictional energy drink.", "Start two believable arguments and remain anonymous.", "Convince a group to hold an unofficial recount tonight.", "Convince someone you own a private island.", "Make three players voluntarily confide in you.", "Convince two people the producer personally invited you.", "Force Blake to acknowledge the debt in front of everyone.", "Get three different castmates to request evidence from you.", "Get someone to call you the breakout star.", "Build a coalition of four players that agree to protect you.", "Get the room to admit you carried the whole season."];
const ALIBIS=["Blaire planned to publish your signature and the fake charity receipt.", "Blaire was about to frame you for the leaked reunion footage.", "Blaire threatened to play your private voice notes during the reunion.", "Blaire could prove you altered the footage that ended Skyler’s career.", "Blaire threatened to tell your sponsors where the charity money went.", "Blaire planned to reveal your account and make you take the blame for every leak.", "Blaire had proof you submitted the forged complaint that triggered the lawsuit.", "Blaire was going to auction your loan agreement to the highest-bidding gossip site.", "Blaire threatened to show that you manufactured the votes at the season finale.", "Blaire had footage proving you entered the set without permission years ago.", "Blaire had a pawn receipt that could destroy your friendship with Quinn.", "Blaire was preparing to air the unaltered metadata and expose your cover-up.", "Blaire knew your entire casting story was fabricated and planned to humiliate you live.", "Blaire threatened to show the invoices for your forgery business.", "Blaire threatened to make you responsible for the entire leaked archive."];
const EPISODES=[
 {title:'EPISODE 1 — EVERYBODY GETS A CHECK',text:'Three years ago, Bad Behavior ended with a disputed $100,000 prize. Blaire secretly paid cast members for staged fights while the prize contract went missing. Tonight Blaire promised to open a silver archive case containing the original contracts and unseen footage. At 9:16 PM the lights cut out. At 9:19 Blaire was found dead in the editing suite. The archive case was open, but the final envelope was gone.'},
 {title:'EPISODE 2 — THE LEAK WAS AN INSIDE JOB',text:'The reunion trailer was not an accident. Skyler released a cut made from Casey’s memory card, and Taylor spread it through @ReunionReceipts. Someone used the leak to move the archive case while the cast argued. The missing money, the fake feuds, and the blackmail threats are real—but they do not all prove murder.'},
 {title:'EPISODE 3 — THE FINAL CUT',text:'Quinn’s recovered metadata and Nico’s restored camera backup establish the route into the editing suite. Every person at the reunion had a secret worth protecting. Only one person matches the recovered route, the camera shortlist, AND the authenticated entry-token trace.'}
];
const THREADS=[
 {title:'THE $100,000 FINALE',text:'Jules won. Alex demanded a recount. Sam influenced the voting plan, and Quinn hid the original complaint metadata.'},
 {title:'THE FAKE ROMANCE',text:'Drew and Casey kept meeting after the show, while a forged love letter made Nico look guilty.'},
 {title:'THE GOSSIP PIPELINE',text:'Blaire fed leaks to Taylor, Morgan was paid to feud, and Parker borrowed the gossip account.'},
 {title:'THE MONEY TRAIL',text:'Harper loaned Blake money, Blake covered for Riley, and Riley hid the missing charity funds.'},
 {title:'THE REUNION TRAILER',text:'Casey handed Skyler a memory card; Skyler posted a trailer, and Blaire threatened to expose the original footage.'},
 {title:'THE FORGED INVITATIONS',text:'Jordan fabricated Parker’s casting email, and Nico’s fake producer pass opened another backstage door.'}
];
const CHALLENGES=[
 'INTERVIEW ROUND 1 (8 minutes): Each three-person group confirms its shared 8:55 sighting. Then interview another group about what happened at 9:12 and where they claim to have gone by 9:14. Record exact times and witnesses.',
 'CROSS-EXAMINATION ROUND 2 (10 minutes): Interview the three camera suspects individually. Ask who saw them at 9:16, why the recording shows them by the suite at 9:17, and whether they went through the INNER door. Compare answers to the public statements.',
 'FINAL INTERVIEWS (10 minutes): Each of the three shortlisted people gets 90 seconds to explain their whereabouts between 9:16 and 9:19. Ask everyone to check the unique badge token against the authenticated 9:18 door log before voting.'
];
// Public interview-ready chronology: fixed before the killer is selected.
// "Claims" are not established alibis. Earlier group sightings are corroborated.
const GROUPS=[
 {place:'Greenroom couch',witness:'The trio argued about the disputed $100,000 finale.',names:'Jules, Morgan and Drew'},
 {place:'Wardrobe station',witness:'The trio discovered a missing flash drive.',names:'Casey, Riley and Taylor'},
 {place:'Kitchen island',witness:'The trio fought over unpaid debts and a forged complaint.',names:'Alex, Blake and Sam'},
 {place:'Main hallway',witness:'The trio argued about backstage passes and missing jewelry.',names:'Nico, Harper and Quinn'},
 {place:'Media corner',witness:'The trio checked the suspicious reunion trailer.',names:'Parker, Jordan and Skyler'}
];
const CLAIM_SPOTS=['Greenroom mirror','Greenroom refreshment table','Greenroom door','Wardrobe rack','Wardrobe mirror','Wardrobe storage','Kitchen counter','Kitchen pantry','Kitchen sink','Hallway photo wall','Hallway side table','Hallway coat hooks','Media desk','Media charging station','Media backdrop'];
const QUESTION_BANK=[
 'Who can confirm that you stayed there AFTER 9:16, rather than simply seeing you at 9:12?',
 'What did you do during the 9:16 blackout, minute by minute?',
 'What was the last thing Blaire threatened to reveal about you?',
 'Which other character has a reason to contradict your account?',
 'Did you pass the editing-suite doorway, or only the outer corridor?'
];
const NIGHT_TIMELINE=[
 {time:'8:30 PM',headline:'Doors open',detail:'All twelve active cast members arrive. Blaire announces that the unaired finale and original $100,000 prize contract will be shown tonight.'},
 {time:'8:42 PM',headline:'The producer makes threats',detail:'Each player receives a separate text from Blaire about their personal scandal. These texts establish motive but not guilt.'},
 {time:'8:55 PM',headline:'Four confirmed group sightings',detail:'The twelve cast members gather in four different three-person groups. Everybody in each group can confirm seeing the other two at 8:55.'},
 {time:'9:08 PM',headline:'A scene breaks out',detail:'Taylor’s gossip feed posts part of an anonymous contract. The group arguments splinter and people move around the house.'},
 {time:'9:12 PM',headline:'The archive disappears',detail:'Blaire orders someone to carry the silver archive case toward the editing suite. Witnesses disagree about who was near the hallway.'},
 {time:'9:14 PM',headline:'Last statements begin',detail:'Each cast member later CLAIMS they went to a specific location. Most have no witness for the critical five minutes.'},
 {time:'9:16 PM',headline:'Blackout',detail:'The main lights go out. The editing-suite access reader and backup cameras continue recording.'},
 {time:'9:17 PM',headline:'Three figures at the suite',detail:'Restored video eventually places three people near the suite. Only one crosses the inner threshold.'},
 {time:'9:18 PM',headline:'Authenticated door entry',detail:'A unique cast token opens the editing-suite door. This preserved audit record becomes the decisive clue.'},
 {time:'9:19 PM',headline:'Blaire is discovered',detail:'Blaire is found dead beside the open silver archive case. The crucial contract envelope is missing.'},
 {time:'9:24 PM',headline:'Reunion locked down',detail:'The cast agrees not to leave until they have compared stories and voted on who killed Blaire.'}
];
function interviewFor(seat,room){
 const g=GROUPS[Math.floor(seat/3)];const mates=[0,1,2].map(n=>Math.floor(seat/3)*3+n).filter(n=>n!==seat).map(i=>CHARACTERS[i][0]);
 const decoys=JSON.parse(room.decoys||'[]');const isSuspect=seat===room.killer||decoys.includes(seat);
 return {
 name:CHARACTERS[seat][0],confirmed:'8:55 PM',witnesses:mates,confirmedPlace:g.place,
 lastSeen:'9:12 PM',claim:`I went to the ${CLAIM_SPOTS[seat]} by 9:14 PM and stayed there during the blackout.`,
 gap:'9:16–9:19 PM: no independently verified witness',
 privateTruth:seat===room.killer?`At 9:17 PM you LEFT the ${CLAIM_SPOTS[seat]} and entered the editing suite with your own token at 9:18 PM. The public location statement is a lie. The motive is personal: Blaire threatened to expose ${CHARACTERS[seat][3].toLowerCase()}`:isSuspect?`At 9:17 PM you briefly passed the editing suite OUTER doorway after leaving the ${CLAIM_SPOTS[seat]} to look for Blaire. You did NOT cross the inner door. Your claim that you stayed put is incomplete; you may admit the detour when questioned.`:`You did stay near the ${CLAIM_SPOTS[seat]} during the blackout, but nobody independently documented all three minutes. You can truthfully share your observation, while keeping your unrelated scandal private.`,
 question:QUESTION_BANK[seat%QUESTION_BANK.length]
 };
}
const INTERVIEW_RULES='At each interview, ask for the exact minute and location, who personally saw them, and what independent record supports it. An 8:55 sighting does not prove where anyone was at 9:18. Characters may lie about their scandal or their actions, but the public forensic evidence is reliable.';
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
function chooseDecoys(killer){const group=Math.floor(killer/4),others=[0,1,2,3].map(i=>group*4+i).filter(i=>i!==killer);for(let i=others.length-1;i>0;i--){const j=random(i+1);[others[i],others[j]]=[others[j],others[i]];}return others.slice(0,2);}
function evidence(room){
 const k=room.killer,group=Math.floor(k/4),decoys=JSON.parse(room.decoys||'[]');
 const shortlist=[k,...decoys].sort((a,b)=>a-b);
 const list=ids=>ids.map(i=>CHARACTERS[i][0]).join(', ');
 const zone=COLORS[group];
 return [
 {title:'RECEIPT 01 — THE SILVER ARCHIVE CASE',type:'Recovered production map',text:`Between 9:12 and 9:16 PM, someone moved Blaire’s silver archive case toward the editing suite. The only unlogged route was the ${zone} corridor. Four cast access passes were assigned there: ${list([0,1,2,3].map(i=>group*4+i))}. Security confirms that the blackout disrupted the main hall but not this corridor. This is a documented access opportunity, NOT proof of murder.`,question:'Ask all four where they were between 9:14 and 9:19. Compare their alibis to the show’s public scandals.'},
 {title:'RECEIPT 02 — NICO’S RESTORED CAMERA BACKUP',type:'Forensic video stills',text:`A recovered backup shows exactly three cast silhouettes near the editing-suite entrance at 9:17 PM: ${list(shortlist)}. Two passed the outer doorway and one entered the room. The footage is too damaged to identify which one crossed the inner threshold. The three-person shortlist supersedes the four-person access list.`,question:'Ask the three suspects for details that are corroborated by someone else, not merely by their own story.'},
 {title:'RECEIPT 03 — QUINN’S AUTHENTICATED TOKEN TRACE',type:'Forensic record — decisive',text:`At 9:18 PM the editing-suite lock recorded token BB-${String(k+1).padStart(2,'0')}. Each cast member was issued one uniquely assigned token (listed on the public cast board). Quinn compared the raw export to a backup captured before the blackout; both match, and no token duplication or reassignment occurred in this story. The killer used their own token to enter the suite. This proves which of the three suspects entered the room.`,question:'Cross-check the verified token against the public board. Which suspect fits all three independent records?'}
 ];
}
function privateIntel(room,seat){
 const killer=room.killer,group=Math.floor(killer/4),shortlist=[killer,...JSON.parse(room.decoys||'[]')];
 const corridor=COLORS[Math.floor(seat/4)];
 return [
 `PRIVATE CALLBACK: Your production corridor was ${corridor}; the unauthorized route was ${COLORS[group]}. Your public timeline claim is: ${interviewFor(seat,room).claim} Blaire's pressure point was: ${ALIBIS[seat]} This threat establishes motive, not guilt.`,
 shortlist.includes(seat)?`CAMERA WARNING: You are one of the three silhouettes identified near Blaire’s suite. You must defend your movements honestly or bluff about your scandal.`:'CAMERA WARNING: You were not one of the three silhouettes at the suite. You may share this to help someone else, or use it to negotiate.',
 seat===killer?'CONFIDENTIAL: The recovered token trace implicates you. Your cover story is that you arrived to retrieve evidence of Blaire’s blackmail. Your cover story does not change the authenticated trace. Try to persuade people not to trust the record.':'FORENSIC ALERT: The original token trace has been authenticated with a backup made before the blackout. Match it to the public cast board; unrelated scandals are red herrings.'
 ];
}
function publicState(p){const room=current(p),ps=players(p.room),n=ps.length,readies=db.prepare('SELECT COUNT(*) n FROM ready WHERE room=? AND phase=?').get(p.room,room.phase).n,votes=db.prepare('SELECT COUNT(*) n FROM votes WHERE room=?').get(p.room).n;const me=CHARACTERS[p.seat];const voted=db.prepare('SELECT target FROM votes WHERE room=? AND player=?').get(p.room,p.id);const ready=db.prepare('SELECT 1 FROM ready WHERE room=? AND phase=? AND player=?').get(p.room,room.phase,p.id);
const out={room:p.room,phase:room.phase,nightTimeline:room.phase?NIGHT_TIMELINE:[],interviewRules:INTERVIEW_RULES,interviewCards:room.phase?players(p.room).map(z=>{const i=interviewFor(z.seat,room);return {name:i.name,confirmed:i.confirmed,confirmedPlace:i.confirmedPlace,witnesses:i.witnesses,claim:i.claim,gap:i.gap,question:i.question};}):[],isHost:room.host===p.id,playerCount:n,players:ps.map(z=>({id:z.id,name:z.name,seat:z.seat,character:CHARACTERS[z.seat][0],title:CHARACTERS[z.seat][1],badge:room.phase===0?null:'BB-'+String(z.seat+1).padStart(2,'0'),corridor:room.phase===0?null:COLORS[Math.floor(z.seat/4)]})),me:{name:p.name,character:me[0],title:me[1],scandal:room.phase?me[3]:null,relationships:room.phase?me[4]:null,mission:room.phase?MOTIVES[p.seat]:null,bio:CAST_BIOS[p.seat],motive:room.phase?ALIBIS[p.seat]:null,alibi:room.phase?interviewFor(p.seat,room).claim:null,role:room.phase?(p.seat===room.killer?'MURDERER':'INNOCENT'):null,interview:room.phase?interviewFor(p.seat,room):null,roleHelp:room.phase?(p.seat===room.killer?'You killed producer Blaire Blackwell at 9:18 PM. Your private interview file explains the deviation from your public timeline. Bluff, deflect suspicion, and try to survive the final vote. Your character scandal is separate from the murder.':'You did not kill Blaire. Use clues and interviews to find the killer. You may hide your unrelated scandal.'):null},episodes:room.phase>=1?EPISODES.slice(0,Math.min(room.phase,3)):[],threads:room.phase>=1?THREADS:[],readyCount:readies,readyNeeded:7,hasReadied:!!ready,voteCount:votes,hasVoted:!!voted,ownVote:voted?.target??null,challenge:room.phase>=1&&room.phase<=3?CHALLENGES[room.phase-1]:null,
 inbox:room.phase?db.prepare('SELECT id,sender,body,phase,created FROM private_messages WHERE room=? AND recipient=? ORDER BY id DESC LIMIT 100').all(p.room,p.id).reverse().map(x=>({...x,sender:db.prepare('SELECT name,seat FROM players WHERE id=?').get(x.sender)})):[],
 privateIntel:room.phase>=1?privateIntel(room,p.seat).slice(0,Math.min(room.phase,3)):[],
 gossip:room.phase?db.prepare('SELECT phase,text,created FROM gossip WHERE room=? ORDER BY id DESC LIMIT 40').all(p.room).reverse():[],evidence:room.phase>=1?evidence(room).slice(0,Math.min(room.phase,3)):[]};
if(room.phase===5){const rows=db.prepare('SELECT target,COUNT(*) total FROM votes WHERE room=? GROUP BY target').all(p.room);out.reveal={killer:CHARACTERS[room.killer][0],killerPlayer:ps.find(x=>x.seat===room.killer)?.name,correct:rows.find(x=>x.target===room.killer)?.total||0,votes:rows.map(x=>({name:CHARACTERS[x.target][0],total:x.total})),explanation:`Blaire’s archive contained a threat that gave ${CHARACTERS[room.killer][0]} a motive: ${MOTIVES[room.killer]} The first map established access for four suspects, the restored recording reduced the shortlist to three, and the authenticated token audit BB-${String(room.killer+1).padStart(2,'0')} established who actually entered the suite. In this game, the killer used their own token. The murderer was ${CHARACTERS[room.killer][0]}.`};}
return out;}
function insertPlayer(room,name,password){
 // Cast can be reassigned before all players join. Use the first free character slot,
 // not the number of joined players, to avoid UNIQUE(room,seat) failures.
 const occupied=new Set(db.prepare('SELECT seat FROM players WHERE room=?').all(room).map(p=>p.seat));
 let seat=-1;
 for(let i=0;i<PLAYER_LIMIT;i++){if(!occupied.has(i)){seat=i;break;}}
 if(seat===-1)throw new Error('No free character slots');
 const id=crypto.randomUUID(),salt=crypto.randomBytes(16).toString('hex');
 db.prepare('INSERT INTO players(id,room,name,salt,hash,seat,joined) VALUES(?,?,?,?,?,?,?)').run(id,room,name,salt,hashPassword(password,salt),seat,Date.now());
 return id;
}
function validUser(name,password){if(name.length<2||name.length>30)return 'Name must be 2–30 characters.';if(password.length<8||password.length>100)return 'Password must be 8–100 characters.';return null;}
function sendFile(req,res){const target=req.url.split('?')[0];const map={'/':'index.html','/app.js':'app.js','/style.css':'style.css'};if(!map[target])return err(res,'Not found',404);const file=path.join(__dirname,'public',map[target]);res.writeHead(200,{'Content-Type':target.endsWith('.js')?'application/javascript; charset=utf-8':target.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});fs.createReadStream(file).pipe(res);}
async function handler(req,res){if(req.method==='GET'&&!req.url.startsWith('/api/'))return sendFile(req,res);if(throttled(req))return err(res,'Too many requests. Try again shortly.',429);if(req.method==='GET'&&req.url==='/api/state'){const p=auth(req);return p?json(res,200,publicState(p)):err(res,'Please sign in.',401);}if(req.method!=='POST')return err(res,'Not found',404);
let input='';try{for await(const chunk of req){input+=chunk;if(input.length>20000)return err(res,'Request too large',413);}input=JSON.parse(input||'{}');}catch{return err(res,'Invalid request');}
const op=req.url;
if(op==='/api/create'){const name=safe(input.name),password=String(input.password||'');const bad=validUser(name,password);if(bad)return err(res,bad);let code;do{code=String(random(900000)+100000)}while(db.prepare('SELECT 1 FROM rooms WHERE code=?').get(code));db.exec('BEGIN IMMEDIATE');try{db.prepare('INSERT INTO rooms(code,created) VALUES(?,?)').run(code,Date.now());const id=insertPlayer(code,name,password);db.prepare('UPDATE rooms SET host=? WHERE code=?').run(id,code);db.exec('COMMIT');session(res,id);return json(res,200,{ok:true,code});}catch(e){db.exec('ROLLBACK');return err(res,'Could not create game',500);}}
if(op==='/api/join'){const room=safe(input.code),name=safe(input.name),password=String(input.password||'');const bad=validUser(name,password);if(bad)return err(res,bad);db.exec('BEGIN IMMEDIATE');try{const r=db.prepare('SELECT phase FROM rooms WHERE code=?').get(room);if(!r){db.exec('ROLLBACK');return err(res,'Game code not found',404);}if(r.phase!==0){db.exec('ROLLBACK');return err(res,'This game has already started.');}if(count(room)>=PLAYER_LIMIT){db.exec('ROLLBACK');return err(res,'The game is full.');}if(db.prepare('SELECT 1 FROM players WHERE room=? AND name=?').get(room,name)){db.exec('ROLLBACK');return err(res,'Name already taken. Sign in instead.');}const id=insertPlayer(room,name,password);db.exec('COMMIT');session(res,id);return json(res,200,{ok:true});}catch(e){try{db.exec('ROLLBACK');}catch(rollbackError){console.error('[join] rollback failed:',rollbackError.code||rollbackError.name);}console.error('[join] registration failed:',e.code||e.name, e.message);return err(res,'Could not join game',500);}}
if(op==='/api/login'){const room=safe(input.code),name=safe(input.name),password=String(input.password||'');const p=db.prepare('SELECT * FROM players WHERE room=? AND name=?').get(room,name);if(!p||!password)return err(res,'Incorrect game code, name or password',401);const h=hashPassword(password,p.salt);if(!crypto.timingSafeEqual(Buffer.from(h,'hex'),Buffer.from(p.hash,'hex')))return err(res,'Incorrect game code, name or password',401);session(res,p.id);return json(res,200,{ok:true});}
if(op==='/api/logout'){res.setHeader('Set-Cookie','reunion_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');return json(res,200,{ok:true});}
const p=auth(req);if(!p)return err(res,'Please sign in',401);const room=current(p);if(!room)return err(res,'Game not found',404);
if(op==='/api/assign'){
 if(room.phase!==0)return err(res,'Characters are locked once the reunion starts.');
 if(room.host!==p.id)return err(res,'Only the room creator can assign public characters.',403);
 const playerId=String(input.playerId||''),character=Number(input.character);
 if(!Number.isInteger(character)||character<0||character>=PLAYER_LIMIT)return err(res,'Invalid character.');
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
if(op==='/api/start'){if(room.phase!==0)return err(res,'Already started');if(room.host!==p.id)return err(res,'Only the room creator can start the reunion',403);if(count(p.room)!==PLAYER_LIMIT)return err(res,'Exactly 12 players must join before starting.');db.prepare('UPDATE rooms SET phase=1,killer=?,decoys=? WHERE code=? AND phase=0').run(random(PLAYER_LIMIT),JSON.stringify([]),p.room);const updated=current(p);db.prepare('UPDATE rooms SET decoys=? WHERE code=?').run(JSON.stringify(chooseDecoys(updated.killer)),p.room);return json(res,200,{ok:true});}
if(op==='/api/ready'){if(room.phase<1||room.phase>3)return err(res,'Not a clue round.');db.exec('BEGIN IMMEDIATE');try{db.prepare('INSERT OR IGNORE INTO ready(room,phase,player) VALUES(?,?,?)').run(p.room,room.phase,p.id);const n=db.prepare('SELECT COUNT(*) n FROM ready WHERE room=? AND phase=?').get(p.room,room.phase).n;if(n>=7)db.prepare('UPDATE rooms SET phase=? WHERE code=? AND phase=?').run(room.phase+1,p.room,room.phase);db.exec('COMMIT');return json(res,200,{ok:true});}catch(e){db.exec('ROLLBACK');return err(res,'Try again',500);}}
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
if(op==='/api/vote'){if(room.phase!==4)return err(res,'Final voting is not open.');const target=Number(input.target);if(!Number.isInteger(target)||target<0||target>=PLAYER_LIMIT)return err(res,'Choose a suspect.');db.exec('BEGIN IMMEDIATE');try{db.prepare('INSERT OR IGNORE INTO votes(room,player,target) VALUES(?,?,?)').run(p.room,p.id,target);const n=db.prepare('SELECT COUNT(*) n FROM votes WHERE room=?').get(p.room).n;if(n>=PLAYER_LIMIT)db.prepare('UPDATE rooms SET phase=5 WHERE code=? AND phase=4').run(p.room);db.exec('COMMIT');return json(res,200,{ok:true});}catch(e){db.exec('ROLLBACK');return err(res,'Try again',500);}}
return err(res,'Not found',404);
}
const port=Number(process.env.PORT)||3000;
if(require.main===module){http.createServer((req,res)=>{handler(req,res).catch(e=>{console.error(e);if(!res.headersSent)err(res,'Server error',500);});}).listen(port,'0.0.0.0',()=>console.log(`Reunion game running on port ${port}`));}
module.exports={handler,CHARACTERS,chooseDecoys,evidence};
