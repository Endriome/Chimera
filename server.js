const express=require('express'),{Pool}=require('pg'),bcrypt=require('bcryptjs'),multer=require('multer'),crypto=require('crypto');
const {parsePhoneNumberFromString:phone}=require('libphonenumber-js/max');
const db=new Pool({connectionString:process.env.DATABASE_URL});
const q=async(s,p)=>(await db.query(s,p)).rows;
const one=async(s,p)=>(await q(s,p))[0];
const app=express();app.set('trust proxy',1);
app.use(express.json({limit:'1mb'}),require('cookie-parser')(),express.static('public'));
const up=multer({limits:{fileSize:25*1024*1024},defParamCharset:'utf8'});
const fail=(m,s=400)=>{throw Object.assign(Error(m),{status:s})};
const hash=t=>crypto.createHash('sha256').update(t).digest('hex');
const TYPES={music:'mp3 mp4 wav ogg flac m4a aac opus mid midi',games:'zip 7z rar exe msi apk dmg jar gba nes sfc nds iso swf html love',
images:'png jpg jpeg gif webp bmp tif tiff svg heic avif',mods:'zip 7z rar jar pak wad pk3 esp esm esl bsa ba2 vpk mcpack mcaddon mcworld package ts4script scs geode dll lua asi osk gma unitypackage'};
for(const k in TYPES)TYPES[k]=TYPES[k].split(' ');
// Verified: admin, approved by an admin, 7+ days old, or 20 others' files downloaded, reviewed and commented on
const VER=`(u.is_admin OR u.verified OR u.created<now()-interval '7 days' OR (SELECT count(*) FROM files f WHERE f.user_id<>u.id
 AND EXISTS(SELECT 1 FROM downloads d WHERE d.file_id=f.id AND d.user_id=u.id)
 AND EXISTS(SELECT 1 FROM reviews r WHERE r.file_id=f.id AND r.user_id=u.id)
 AND EXISTS(SELECT 1 FROM comments c WHERE c.file_id=f.id AND c.user_id=u.id))>=20)`;
const route=(method,path,...h)=>{const last=h.pop();app[method](path,...h,async(req,res,next)=>{try{const out=await last(req,res);if(!res.headersSent)res.json(out||{ok:1})}catch(e){next(e)}})};
app.use('/api',async(req,res,next)=>{try{const t=req.cookies.s;
 req.me=t&&await one(`SELECT u.*,${VER} AS ok FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1 AND s.created>now()-interval '30 days'`,[hash(t)]);next()}catch(e){next(e)}});
const auth=(r,s,n)=>n(r.me?undefined:Object.assign(Error('Log in first.'),{status:401}));
const admin=r=>r.me?.is_admin||fail('Admins only.',403);
const tos=async()=>await one('SELECT * FROM tos ORDER BY version DESC LIMIT 1')||{version:0,body:''};
const agreed=async me=>{const t=await tos();if(me.tos<t.version)fail('tos',428)};
const pub=u=>({id:u.id,username:u.username,name:u.name,pfp:u.pfp,bio:u.bio,admin:u.is_admin,owner:u.is_owner,verified:u.ok});
function contact(b){const country=String(b.country||'');if(!/^[A-Z]{2}$/.test(country))fail('Choose your country.');
 const v=String(b.contact||'').trim();
 if(b.method==='phone'){const p=phone(v,country);if(!p||!p.isValid()||p.country!==country)fail('That is not a real phone number for that country.');return[null,p.number,country]}
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v))fail('Enter a valid email.');return[v.toLowerCase(),null,country]}
const password=p=>{p=String(p||'');if(p.length<8||p.length>72)fail('Password must be 8 to 72 characters.');return bcrypt.hash(p,11)};
const uname=n=>/^[A-Za-z0-9]{3,25}$/.test(n||'')?n:fail('Username: 3 to 25 letters or numbers.');
async function session(res,id){const t=crypto.randomBytes(32).toString('hex');await q('INSERT INTO sessions(token,user_id) VALUES($1,$2)',[hash(t),id]);
 res.cookie('s',t,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:2592e6})}
const hits=new Map();setInterval(()=>hits.clear(),9e5).unref();
const limit=(req,res,next)=>{const n=(hits.get(req.ip)||0)+1;hits.set(req.ip,n);next(n>30?Object.assign(Error('Too many tries. Wait 15 minutes.'),{status:429}):undefined)};

route('post','/api/register',limit,async(req,res)=>{const b=req.body,name=uname(b.username),owner=name.toLowerCase()==='chimera',t=await tos();
 if(owner&&(!process.env.CHIMERA_SETUP_KEY||b.setup!==process.env.CHIMERA_SETUP_KEY))fail('The Chimera account needs the correct setup key.');
 if(!owner){if(!t.version)fail('Sign-ups open once Chimera publishes the Terms.');if(b.agree!==t.version)fail('You must agree to the current Terms.')}
 const u=await one(`INSERT INTO users(username,name,pass,email,phone,country,is_admin,is_owner,tos) VALUES($1,$1,$2,$3,$4,$5,$6,$6,$7) RETURNING id`,[name,await password(b.password),...contact(b),owner,t.version]);
 await session(res,u.id)});
route('post','/api/login',limit,async(req,res)=>{const id=String(req.body.id||'').trim(),p=phone(id,req.body.country);
 const u=await one('SELECT * FROM users WHERE lower(username)=lower($1) OR email=lower($1) OR phone=$2',[id,p?p.number:null]);
 if(!u||!await bcrypt.compare(String(req.body.password||''),u.pass))fail('Wrong login or password.',401);await session(res,u.id)});
route('post','/api/logout',async(req,res)=>{await q('DELETE FROM sessions WHERE token=$1',[hash(req.cookies.s||'')]);res.clearCookie('s')});
route('get','/api/me',async({me})=>({me:me?{...pub(me),email:me.email,phone:me.phone,country:me.country,private:me.private_files,lock:me.safety_lock}:null,tos:await tos()}));
route('put','/api/tos',async req=>{if(!req.me?.is_owner)fail('Only Chimera can edit the Terms.',403);const body=String(req.body.body||'').trim();if(!body)fail('Write the Terms first.');
 const t=await one('INSERT INTO tos(body) VALUES($1) RETURNING version',[body]);await q('UPDATE users SET tos=$1 WHERE id=$2',[t.version,req.me.id])});
route('post','/api/tos/agree',auth,async req=>{const t=await tos();if(req.body.version!==t.version)fail('The Terms just changed. Reload and read them again.');await q('UPDATE users SET tos=$1 WHERE id=$2',[t.version,req.me.id])});

// A project (row in "files") holds one or more files (rows in "parts"). Uploads from before v1.5 keep their single file
// inside the project row until the owner first changes it; everything below reads both kinds.
const LIST=`SELECT f.id,f.cat,f.name,f.description,f.tags,f.private,f.changed,f.created,
 coalesce((SELECT filename FROM parts WHERE file_id=f.id ORDER BY id LIMIT 1),f.filename) AS filename,
 coalesce((SELECT sum(size)::float FROM parts WHERE file_id=f.id),f.size) AS size,
 greatest((SELECT count(*)::int FROM parts WHERE file_id=f.id),1) AS parts,f.clicks,f.downloads,f.user_id,u.username,
 (SELECT avg(stars)::float FROM reviews WHERE file_id=f.id) AS rating,(SELECT count(*)::int FROM reviews WHERE file_id=f.id) AS reviews,
 (SELECT count(*)::int FROM comments WHERE file_id=f.id) AS comments,
 EXISTS(SELECT 1 FROM reviews r JOIN users a ON a.id=r.user_id WHERE r.file_id=f.id AND a.is_admin AND r.created>=coalesce(f.changed,'-infinity')) AS rated FROM files f JOIN users u ON u.id=f.user_id`;
const seen=(me,p)=>{p.push(me?.id||0,!!me?.is_admin);return`((NOT u.private_files AND NOT f.private) OR u.id=$${p.length-1} OR $${p.length}::bool)`};
async function file(req){const p=[Number(req.params.id)|0];return await one(`${LIST} WHERE f.id=$1 AND ${seen(req.me,p)}`,p)||fail('File not found.',404)}
const partsOf=async id=>{const l=await q('SELECT id,filename,size,created FROM parts WHERE file_id=$1 ORDER BY id',[id]);return l.length?l:q('SELECT 0 AS id,filename,size,created FROM files WHERE id=$1',[id])};
route('get','/api/files',async({me,query:s})=>{const p=[],w=[seen(me,p)],add=(sql,v)=>{p.push(v);w.push(sql.replaceAll('?','$'+p.length))};
 if(TYPES[s.cat])add('f.cat=?',s.cat);if(s.q)add("strpos(lower(f.name||' '||f.description||' '||f.tags),lower(?))>0",String(s.q));
 if(s.creator)add('strpos(lower(u.username),lower(?))>0',String(s.creator));if(+s.user)add('f.user_id=?',+s.user);
 const order=[];const r={best:'rating DESC NULLS LAST',worst:'rating ASC NULLS LAST',middle:'abs(rating-3) ASC NULLS LAST'}[s.rate];if(r)order.push(r);
 if(['downloads','clicks','comments','reviews'].includes(s.pop))order.push(s.pop+' DESC');
 order.push(s.age==='old'?'created ASC':'created DESC');
 // subquery so computed columns can be used in ORDER BY expressions
 return q(`SELECT * FROM (${LIST} WHERE ${w.join(' AND ')}) x ORDER BY ${order} LIMIT 200`,p)});
route('get','/api/files/:id',async req=>{const f=await file(req);if(!req.query.quiet)await q('UPDATE files SET clicks=clicks+1 WHERE id=$1',[f.id]);
 const list=t=>q(`SELECT x.*,u.username,u.is_admin FROM ${t} x JOIN users u ON u.id=x.user_id WHERE file_id=$1 ORDER BY x.created DESC`,[f.id]);
 return{...f,partList:await partsOf(f.id),reviewList:await list('reviews'),commentList:await list('comments')}});
const MAXPARTS=10;
const receive=async(req,res)=>{if(!req.me.ok)fail('Your account is not verified yet.',403);await agreed(req.me);await new Promise((ok,no)=>up.single('file')(req,res,e=>e?no(Object.assign(e,{status:400})):ok()))};
const checkType=(f,cat)=>{if(!f)fail('Choose a file.');const ext=f.originalname.split('.').pop().toLowerCase();if(!TYPES[cat]?.includes(ext))fail(`.${ext} files are not allowed in ${cat}.`)};
const details=b=>{const v=['name','description','tags'].map((k,i)=>String(b[k]||'').trim().slice(0,[100,3000,300][i]));if(v.some(x=>!x))fail('Name, description and tags are all required.');return v};
route('post','/api/files',auth,async(req,res)=>{await receive(req,res);const f=req.file,cat=req.body.cat,v=details(req.body);checkType(f,cat);
 return one(`WITH p AS (INSERT INTO files(user_id,cat,name,description,tags,filename,size,private) VALUES($1,$2,$3,$4,$5,$6,$7,$9) RETURNING id),
 x AS (INSERT INTO parts(file_id,filename,size,data) SELECT id,$6,$7,$8 FROM p) SELECT id FROM p`,[req.me.id,cat,...v,f.originalname,f.size,f.buffer,req.body.private==='on'])});

// ---- Your Projects: only the owner can change a project ----
async function mine(req){const f=await file(req);if(f.user_id!==req.me.id)fail('This is not your project.',403);return f}
// move a pre-v1.5 upload into "parts" in one step, so it can never be half moved
const unpack=id=>q(`WITH m AS (UPDATE files f SET data=NULL FROM (SELECT id,filename,size,data,created FROM files WHERE id=$1 AND data IS NOT NULL FOR UPDATE) o WHERE f.id=o.id RETURNING o.*)
 INSERT INTO parts(file_id,filename,size,data,created) SELECT id,filename,size,data,created FROM m`,[id]);
// new contents have not been checked by an admin, so an older admin rating stops counting
const touched=id=>q('UPDATE files SET changed=now() WHERE id=$1',[id]);
const partId=async(req,f)=>{await unpack(f.id);const n=+req.params.part|0,p=n?await one('SELECT id FROM parts WHERE id=$1 AND file_id=$2',[n,f.id]):await one('SELECT id FROM parts WHERE file_id=$1 ORDER BY id LIMIT 1',[f.id]);return p?.id||fail('That file is no longer in the project.',404)};
route('get','/api/projects',auth,async({me})=>q(`${LIST} WHERE f.user_id=$1 ORDER BY f.created DESC`,[me.id]));
route('put','/api/files/:id',auth,async req=>{const f=await mine(req);await q('UPDATE files SET name=$1,description=$2,tags=$3 WHERE id=$4',[...details(req.body),f.id])});
route('put','/api/files/:id/private',auth,async req=>{const f=await mine(req);await q('UPDATE files SET private=$1 WHERE id=$2',[!!req.body.private,f.id])});
route('post','/api/files/:id/parts',auth,async(req,res)=>{const f=await mine(req);await receive(req,res);checkType(req.file,f.cat);await unpack(f.id);
 if(f.parts>=MAXPARTS)fail(`A project can hold ${MAXPARTS} files.`);await q('INSERT INTO parts(file_id,filename,size,data) VALUES($1,$2,$3,$4)',[f.id,req.file.originalname,req.file.size,req.file.buffer]);await touched(f.id)});
route('put','/api/files/:id/parts/:part',auth,async(req,res)=>{const f=await mine(req);await receive(req,res);checkType(req.file,f.cat);const id=await partId(req,f);
 await q('UPDATE parts SET filename=$1,size=$2,data=$3,created=now() WHERE id=$4',[req.file.originalname,req.file.size,req.file.buffer,id]);await touched(f.id)});
route('delete','/api/files/:id/parts/:part',auth,async req=>{const f=await mine(req);if(f.parts<2)fail('A project needs at least one file. Replace this one, or delete the whole project.');const id=await partId(req,f);
 await q('DELETE FROM parts WHERE id=$1',[id])});
async function canGet(req){await agreed(req.me);const f=await file(req);if(req.me.safety_lock&&!f.rated)fail('Safety Lock is on: only admin-rated files can be downloaded.',403);return f}
route('get','/api/files/:id/check',auth,async req=>{await canGet(req)});
route('get','/api/files/:id/download',auth,async(req,res)=>{const f=await canGet(req),n=+req.query.part|0;
 const p=await one(`SELECT filename,data FROM parts WHERE file_id=$1 ${n?'AND id=$2':''} ORDER BY id LIMIT 1`,n?[f.id,n]:[f.id])||(n?null:await one('SELECT filename,data FROM files WHERE id=$1 AND data IS NOT NULL',[f.id]));if(!p)fail('That file is no longer in the project.',404);
 await q('INSERT INTO downloads VALUES($1,$2) ON CONFLICT DO NOTHING',[req.me.id,f.id]);await q('UPDATE files SET downloads=downloads+1 WHERE id=$1',[f.id]);
 res.attachment(p.filename);res.set({'Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff'});res.send(p.data)});
route('delete','/api/files/:id',auth,async req=>{const f=await file(req);if(f.user_id!==req.me.id)admin(req);await q('DELETE FROM files WHERE id=$1',[f.id])});
route('post','/api/files/:id/review',auth,async req=>{const f=await file(req),stars=+req.body.stars,text=String(req.body.text||'').trim().slice(0,600);
 if(f.user_id===req.me.id&&!req.me.is_admin)fail('You cannot review your own file.');if(![1,2,3,4,5].includes(stars)||!text)fail('Pick 1 to 5 stars and write a short review.');
 await q('INSERT INTO reviews(user_id,file_id,stars,body) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,file_id) DO UPDATE SET stars=$3,body=$4,created=now()',[req.me.id,f.id,stars,text])});
route('delete','/api/files/:id/review/:user',auth,async req=>{admin(req);await q('DELETE FROM reviews WHERE file_id=$1 AND user_id=$2',[+req.params.id|0,+req.params.user|0])});
route('post','/api/files/:id/comment',auth,async req=>{const f=await file(req),text=String(req.body.text||'').trim().slice(0,1000);if(!text)fail('Write a comment.');await q('INSERT INTO comments(user_id,file_id,body) VALUES($1,$2,$3)',[req.me.id,f.id,text])});
async function myComment(req){const c=await one('SELECT id,user_id FROM comments WHERE id=$1',[+req.params.id|0])||fail('That comment is gone.',404);if(c.user_id!==req.me.id)fail('This is not your comment.',403);return c.id}
route('put','/api/comments/:id',auth,async req=>{const id=await myComment(req),text=String(req.body.text||'').trim().slice(0,1000);if(!text)fail('Write a comment.');await q('UPDATE comments SET body=$1,edited=true WHERE id=$2',[text,id])});
route('delete','/api/comments/:id',auth,async req=>{await q('DELETE FROM comments WHERE id=$1',[await myComment(req)])});

route('get','/api/avatar/:id',async(req,res)=>{const u=await one('SELECT username,pfp FROM users WHERE id=$1',[+req.params.id|0]);res.set('Cache-Control','no-cache');
 if(u?.pfp){const[h,d]=u.pfp.split(',');return void res.type(h.includes('png')?'png':'jpeg').send(Buffer.from(d,'base64'))}
 res.type('svg').send(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#5fbf7a"/><text x="32" y="43" font-size="32" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#14201a">${(u?.username[0]||'?').toUpperCase()}</text></svg>`)});
route('get','/api/types',async()=>TYPES);
route('get','/api/stats',async()=>({...await one('SELECT (SELECT count(*)::int FROM users) AS members,(SELECT count(*)::int FROM files f JOIN users u ON u.id=f.user_id WHERE NOT f.private AND NOT u.private_files) AS files,(SELECT coalesce(sum(downloads),0)::int FROM files) AS downloads'),cats:Object.fromEntries((await q('SELECT cat,count(*)::int AS n FROM files f JOIN users u ON u.id=f.user_id WHERE NOT f.private AND NOT u.private_files GROUP BY cat')).map(r=>[r.cat,r.n]))}));
route('get','/api/users',async()=>(await q(`SELECT u.*,${VER} AS ok FROM users u ORDER BY u.id`)).map(pub));
route('get','/api/users/:id',async({params,me})=>{const u=await one(`SELECT u.*,${VER} AS ok FROM users u WHERE id=$1`,[+params.id|0])||fail('Account not found.',404);
 return{...pub(u),joined:u.created,comments:await q(`SELECT c.body,f.id AS file_id,f.name FROM comments c JOIN files f ON f.id=c.file_id JOIN users o ON o.id=f.user_id WHERE c.user_id=$1 AND ((NOT o.private_files AND NOT f.private) OR o.id=$2 OR $3::bool) ORDER BY c.created DESC`,[u.id,me?.id||0,!!me?.is_admin])}});
async function target(req){admin(req);const u=await one('SELECT * FROM users WHERE id=$1',[+req.params.id|0]);if(!u||u.is_owner)fail('That account cannot be changed.');return u}
route('delete','/api/users/:id',async req=>{await q('DELETE FROM users WHERE id=$1',[(await target(req)).id])});
route('post','/api/users/:id/:act',async req=>{const u=await target(req),col={admin:'is_admin',verify:'verified'}[req.params.act]||fail('Unknown action.');await q(`UPDATE users SET ${col}=true WHERE id=$1`,[u.id])});
route('put','/api/settings',auth,async req=>{const b=req.body,m=req.me,name=uname(b.username);
 if(m.is_owner?name!==m.username:name.toLowerCase()==='chimera')fail('The Chimera username is reserved.');
 const pfp=String(b.pfp||'');if(pfp&&!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(pfp))fail('Invalid picture.');
 const c=contact(b),sensitive=b.newPassword||c[0]!==m.email||c[1]!==m.phone;
 if(sensitive&&!await bcrypt.compare(String(b.current||''),m.pass))fail('Enter your current password to change login details.');
 const pass=b.newPassword?await password(b.newPassword):m.pass;
 await q('UPDATE users SET username=$1,name=$2,bio=$3,pfp=$4,email=$5,phone=$6,country=$7,private_files=$8,safety_lock=$9,pass=$10 WHERE id=$11',[name,String(b.name||name).slice(0,50),String(b.bio||'').slice(0,500),pfp,...c,!!b.private,!!b.lock,pass,m.id]);
 if(b.newPassword)await q('DELETE FROM sessions WHERE user_id=$1 AND token<>$2',[m.id,hash(req.cookies.s)])});
app.use((e,req,res,next)=>{const dup=e.code==='23505';const s=dup?400:e.status||500;if(s===500)console.error(e);res.status(s).json({error:dup?'That username, email or phone is already taken.':s===500?'Server error.':e.message})});

const ref='REFERENCES users ON DELETE CASCADE',fref='REFERENCES files ON DELETE CASCADE',now='timestamptz NOT NULL DEFAULT now()';
db.query(`CREATE TABLE IF NOT EXISTS users(id serial PRIMARY KEY,username text NOT NULL,name text,pass text NOT NULL,email text UNIQUE,phone text UNIQUE,country text,pfp text DEFAULT '',bio text DEFAULT '',
 is_admin bool DEFAULT false,is_owner bool DEFAULT false,verified bool DEFAULT false,private_files bool DEFAULT false,safety_lock bool DEFAULT false,tos int DEFAULT 0,created ${now});
CREATE UNIQUE INDEX IF NOT EXISTS uname ON users(lower(username));
CREATE TABLE IF NOT EXISTS sessions(token text PRIMARY KEY,user_id int ${ref},created ${now});
CREATE TABLE IF NOT EXISTS tos(version serial PRIMARY KEY,body text,created ${now});
CREATE TABLE IF NOT EXISTS files(id serial PRIMARY KEY,user_id int ${ref},cat text,name text,description text,tags text,filename text,size int,data bytea,clicks int DEFAULT 0,downloads int DEFAULT 0,created ${now});
CREATE TABLE IF NOT EXISTS downloads(user_id int ${ref},file_id int ${fref},PRIMARY KEY(user_id,file_id));
CREATE TABLE IF NOT EXISTS reviews(user_id int ${ref},file_id int ${fref},stars int,body text,created ${now},PRIMARY KEY(user_id,file_id));
CREATE TABLE IF NOT EXISTS comments(id serial PRIMARY KEY,user_id int ${ref},file_id int ${fref},body text,created ${now});
CREATE TABLE IF NOT EXISTS parts(id serial PRIMARY KEY,file_id int NOT NULL ${fref},filename text,size int,data bytea,created ${now});
CREATE INDEX IF NOT EXISTS parts_file ON parts(file_id);
ALTER TABLE files ADD COLUMN IF NOT EXISTS private bool NOT NULL DEFAULT false;
ALTER TABLE files ADD COLUMN IF NOT EXISTS changed timestamptz;
ALTER TABLE comments ADD COLUMN IF NOT EXISTS edited bool NOT NULL DEFAULT false;`)
.then(()=>app.listen(process.env.PORT||3000)).catch(e=>{console.error(e);process.exit(1)});
