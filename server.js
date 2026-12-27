const express=require('express'),{Pool}=require('pg'),bcrypt=require('bcryptjs'),zlib=require('zlib'),multer=require('multer'),crypto=require('crypto'),run=require('./runner.js'),git=require('./github.js');
const {parsePhoneNumberFromString:phone}=require('libphonenumber-js/max');
const db=new Pool({connectionString:process.env.DATABASE_URL});
const q=async(s,p)=>(await db.query(s,p)).rows;
const one=async(s,p)=>(await q(s,p))[0];
const app=express();app.set('trust proxy',1);
app.use((req,res,next)=>/^\/run\/[^/]+\/(?!_chimera\/)/.test(req.url)?viaServer(req,res,next):next());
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
 if(!u||!u.pass||!await bcrypt.compare(String(req.body.password||''),u.pass))fail('Wrong login or password.',401);await session(res,u.id)});
route('post','/api/logout',async(req,res)=>{await q('DELETE FROM sessions WHERE token=$1',[hash(req.cookies.s||'')]);res.clearCookie('s')});
route('get','/api/me',async({me})=>({me:me?{...pub(me),email:me.email,phone:me.phone,country:me.country,private:me.private_files,lock:me.safety_lock,github:me.github_login,hasPass:!!me.pass}:null,tos:await tos(),github:git.on}));
route('put','/api/tos',async req=>{if(!req.me?.is_owner)fail('Only Chimera can edit the Terms.',403);const body=String(req.body.body||'').trim();if(!body)fail('Write the Terms first.');
 const t=await one('INSERT INTO tos(body) VALUES($1) RETURNING version',[body]);await q('UPDATE users SET tos=$1 WHERE id=$2',[t.version,req.me.id])});
route('post','/api/tos/agree',auth,async req=>{const t=await tos();if(req.body.version!==t.version)fail('The Terms just changed. Reload and read them again.');await q('UPDATE users SET tos=$1 WHERE id=$2',[t.version,req.me.id])});

// A project (row in "files") holds one or more files (rows in "parts"). Uploads from before v1.5 keep their single file
// inside the project row until the owner first changes it; everything below reads both kinds.
const LIST=`SELECT f.id,f.cat,f.name,f.description,f.tags,f.private,f.changed,f.created,
 coalesce((SELECT filename FROM parts WHERE file_id=f.id ORDER BY id LIMIT 1),f.filename) AS filename,
 coalesce((SELECT sum(size)::float FROM parts WHERE file_id=f.id),f.size) AS size,
 greatest((SELECT count(*)::int FROM parts WHERE file_id=f.id),1) AS parts,
 (f.cat='games' AND (EXISTS(SELECT 1 FROM parts WHERE file_id=f.id AND web) OR (f.data IS NOT NULL AND f.filename ILIKE '%.html') OR (f.srv_on AND EXISTS(SELECT 1 FROM parts WHERE file_id=f.id AND app AND (approved OR u.is_owner))))) AS web,
 EXISTS(SELECT 1 FROM parts WHERE file_id=f.id AND app) AS app,f.srv_on,f.clicks,f.downloads,f.user_id,u.username,
 (SELECT avg(stars)::float FROM reviews WHERE file_id=f.id) AS rating,(SELECT count(*)::int FROM reviews WHERE file_id=f.id) AS reviews,
 (SELECT count(*)::int FROM comments WHERE file_id=f.id) AS comments,
 EXISTS(SELECT 1 FROM reviews r JOIN users a ON a.id=r.user_id WHERE r.file_id=f.id AND a.is_admin AND r.created>=coalesce(f.changed,'-infinity')) AS rated FROM files f JOIN users u ON u.id=f.user_id`;
const seen=(me,p)=>{p.push(me?.id||0,!!me?.is_admin);return`((NOT u.private_files AND NOT f.private) OR u.id=$${p.length-1} OR $${p.length}::bool)`};
async function file(req){const p=[Number(req.params.id)|0];return await one(`${LIST} WHERE f.id=$1 AND ${seen(req.me,p)}`,p)||fail('File not found.',404)}
const partsOf=async id=>{const l=await q('SELECT id,filename,size,created,gh FROM parts WHERE file_id=$1 ORDER BY id',[id]);return l.length?l:q('SELECT 0 AS id,filename,size,created FROM files WHERE id=$1',[id])};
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
 x AS (INSERT INTO parts(file_id,filename,size,data,web,app) SELECT id,$6,$7,$8,$10,$11 FROM p) SELECT id FROM p`,[req.me.id,cat,...v,f.originalname,f.size,f.buffer,req.body.private==='on',isWeb(f),isApp(f)])});

// ---- small zip reader, for websites uploaded as a .zip ----
function unzip(b){const out=new Map;let e=b.length-22;while(e>=0&&b.readUInt32LE(e)!==0x06054b50)e--;if(e<0)throw Error('zip');let p=b.readUInt32LE(e+16),total=0;
 for(let i=b.readUInt16LE(e+10);i--;){if(b.readUInt32LE(p)!==0x02014b50)throw Error('zip');const m=b.readUInt16LE(p+10),c=b.readUInt32LE(p+20),u=b.readUInt32LE(p+24),n=b.readUInt16LE(p+28),x=b.readUInt16LE(p+30),k=b.readUInt16LE(p+32),o=b.readUInt32LE(p+42),name=b.toString('utf8',p+46,p+46+n).replaceAll('\\','/');p+=46+n+x+k;
  if(name.endsWith('/')||(m!==0&&m!==8))continue;total+=u;if(total>80*1048576||out.size>2000)throw Error('zip');out.set(name,{m,at:o,c,u})}return out}
const unpackOne=(b,z)=>{const s=z.at+30+b.readUInt16LE(z.at+26)+b.readUInt16LE(z.at+28),d=b.subarray(s,s+z.c);return z.m?zlib.inflateRawSync(d,{maxOutputLength:z.u+1}):d};
// the folder holding index.html: the top of the zip, or its only folder
const webRoot=l=>l.has('index.html')?'':[...l.keys()].filter(k=>/^[^/]+\/index\.html$/.test(k)&&!k.startsWith('__MACOSX')).map(k=>k.slice(0,-10))[0];
const isWeb=f=>{if(/\.html$/i.test(f.originalname))return true;if(!/\.zip$/i.test(f.originalname))return false;try{return webRoot(unzip(f.buffer))!==undefined}catch{return false}};

const isApp=f=>{if(!/\.zip$/i.test(f.originalname))return false;try{const l=unzip(f.buffer);return!!run.find(l,z=>unpackOne(f.buffer,z))}catch{return false}};

// ---- Your Projects: only the owner can change a project ----
async function mine(req){const f=await file(req);if(f.user_id!==req.me.id)fail('This is not your project.',403);return f}
// move a pre-v1.5 upload into "parts" in one step, so it can never be half moved
const unpack=id=>q(`WITH m AS (UPDATE files f SET data=NULL FROM (SELECT id,filename,size,data,created FROM files WHERE id=$1 AND data IS NOT NULL FOR UPDATE) o WHERE f.id=o.id RETURNING o.*)
 INSERT INTO parts(file_id,filename,size,data,created,web) SELECT id,filename,size,data,created,filename ILIKE '%.html' FROM m`,[id]);
// new contents have not been checked by an admin, so an older admin rating stops counting
const touched=id=>{run.stop(id,'The project changed.');run.forget(id);return q('UPDATE files SET changed=now() WHERE id=$1',[id])};
const partId=async(req,f)=>{await unpack(f.id);const n=+req.params.part|0,p=n?await one('SELECT id FROM parts WHERE id=$1 AND file_id=$2',[n,f.id]):await one('SELECT id FROM parts WHERE file_id=$1 ORDER BY id LIMIT 1',[f.id]);return p?.id||fail('That file is no longer in the project.',404)};
route('get','/api/projects',auth,async({me})=>q(`${LIST} WHERE f.user_id=$1 ORDER BY f.created DESC`,[me.id]));
route('put','/api/files/:id',auth,async req=>{const f=await mine(req);await q('UPDATE files SET name=$1,description=$2,tags=$3 WHERE id=$4',[...details(req.body),f.id])});
route('put','/api/files/:id/private',auth,async req=>{const f=await mine(req);await q('UPDATE files SET private=$1 WHERE id=$2',[!!req.body.private,f.id])});
route('post','/api/files/:id/parts',auth,async(req,res)=>{const f=await mine(req);await receive(req,res);checkType(req.file,f.cat);await unpack(f.id);
 if(f.parts>=MAXPARTS)fail(`A project can hold ${MAXPARTS} files.`);await q('INSERT INTO parts(file_id,filename,size,data,web,app) VALUES($1,$2,$3,$4,$5,$6)',[f.id,req.file.originalname,req.file.size,req.file.buffer,isWeb(req.file),isApp(req.file)]);await touched(f.id)});
route('put','/api/files/:id/parts/:part',auth,async(req,res)=>{const f=await mine(req);await receive(req,res);checkType(req.file,f.cat);const id=await partId(req,f);
 await q('UPDATE parts SET filename=$1,size=$2,data=$3,created=now(),web=$5,app=$6,approved=false,gh=NULL WHERE id=$4',[req.file.originalname,req.file.size,req.file.buffer,id,isWeb(req.file),isApp(req.file)]);await touched(f.id)});
route('delete','/api/files/:id/parts/:part',auth,async req=>{const f=await mine(req);if(f.parts<2)fail('A project needs at least one file. Replace this one, or delete the whole project.');const id=await partId(req,f);
 await q('DELETE FROM parts WHERE id=$1',[id]);run.stop(f.id,'The project changed.')});
async function canGet(req){await agreed(req.me);const f=await file(req);if(req.me.safety_lock&&!f.rated)fail('Safety Lock is on: only admin-rated files can be downloaded.',403);return f}
route('get','/api/files/:id/check',auth,async req=>{await canGet(req)});
route('get','/api/files/:id/download',auth,async(req,res)=>{const f=await canGet(req),n=+req.query.part|0;
 const p=await one(`SELECT filename,data FROM parts WHERE file_id=$1 ${n?'AND id=$2':''} ORDER BY id LIMIT 1`,n?[f.id,n]:[f.id])||(n?null:await one('SELECT filename,data FROM files WHERE id=$1 AND data IS NOT NULL',[f.id]));if(!p)fail('That file is no longer in the project.',404);
 await q('INSERT INTO downloads VALUES($1,$2) ON CONFLICT DO NOTHING',[req.me.id,f.id]);await q('UPDATE files SET downloads=downloads+1 WHERE id=$1',[f.id]);
 res.attachment(p.filename);res.set({'Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff'});res.send(p.data)});
route('delete','/api/files/:id',auth,async req=>{const f=await file(req);if(f.user_id!==req.me.id)admin(req);await q('DELETE FROM files WHERE id=$1',[f.id]);run.stop(f.id)});
route('post','/api/files/:id/review',auth,async req=>{const f=await file(req),stars=+req.body.stars,text=String(req.body.text||'').trim().slice(0,600);
 if(f.user_id===req.me.id&&!req.me.is_admin)fail('You cannot review your own file.');if(![1,2,3,4,5].includes(stars)||!text)fail('Pick 1 to 5 stars and write a short review.');
 await q('INSERT INTO reviews(user_id,file_id,stars,body) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,file_id) DO UPDATE SET stars=$3,body=$4,created=now()',[req.me.id,f.id,stars,text])});
route('delete','/api/files/:id/review/:user',auth,async req=>{admin(req);await q('DELETE FROM reviews WHERE file_id=$1 AND user_id=$2',[+req.params.id|0,+req.params.user|0])});
route('post','/api/files/:id/comment',auth,async req=>{const f=await file(req),text=String(req.body.text||'').trim().slice(0,1000);if(!text)fail('Write a comment.');await q('INSERT INTO comments(user_id,file_id,body) VALUES($1,$2,$3)',[req.me.id,f.id,text])});

// ---- Environment: secret settings for a project, locked with a key that only the server has ----
const master=process.env.SECRETS_KEY||process.env.CHIMERA_SETUP_KEY,KEY=master&&crypto.scryptSync(master,'chimera-env',32);
const seal=t=>{const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',KEY,iv),d=Buffer.concat([c.update(t,'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),d]).toString('base64')};
const unseal=t=>{try{const b=Buffer.from(t,'base64'),d=crypto.createDecipheriv('aes-256-gcm',KEY,b.subarray(0,12));d.setAuthTag(b.subarray(12,28));return d.update(b.subarray(28),undefined,'utf8')+d.final('utf8')}catch{return null}};
// only real hosted Postgres addresses, and never Chimera's own database
const dbId=u=>u.hostname.replace('-pooler','')+u.pathname;
function dbUrl(t){let u;try{u=new URL(t)}catch{}if(!u||!/^postgres(ql)?:$/.test(u.protocol)||!u.username||!u.password||u.pathname.length<2)fail('DATABASE_URL should look like postgresql://user:password@host/database. Copy it from Neon.');
 if(!/^[a-z0-9.-]+\.(neon\.tech|render\.com)$/i.test(u.hostname))fail('DATABASE_URL has to be a Neon or Render database.');
 try{if(dbId(u)===dbId(new URL(process.env.DATABASE_URL)))fail('That is the database Chimera itself runs on, with everyone\'s accounts in it. Make a separate Neon project and use its link.')}catch(e){if(e.status)throw e}return u}
const pools=new Map;function poolFor(id,url){const old=pools.get(id);if(old&&old.url===url){pools.delete(id);pools.set(id,old);return old.pool}if(old)old.pool.end().catch(()=>{});const u=dbUrl(url),dec=decodeURIComponent;
 const pool=new Pool({host:u.hostname,port:+u.port||5432,user:dec(u.username),password:dec(u.password),database:dec(u.pathname.slice(1)),ssl:{rejectUnauthorized:true},max:2,idleTimeoutMillis:15000,connectionTimeoutMillis:8000,query_timeout:6000});pool.on('error',()=>{});
 pools.delete(id);pools.set(id,{url,pool});if(pools.size>12){const[k,v]=pools.entries().next().value;pools.delete(k);v.pool.end().catch(()=>{})}return pool}
const dropPool=id=>{const o=pools.get(id);if(o){pools.delete(id);o.pool.end().catch(()=>{})}};
const secret=async(id,k)=>{const r=await one('SELECT value FROM envs WHERE file_id=$1 AND key=$2',[id,k]);if(!r)return;const v=unseal(r.value);if(v===null)fail('Saved settings can no longer be read, because the server\'s key changed. Add them again.');return v};
const owned=async req=>{const f=await mine(req);if(!KEY)fail('Set SECRETS_KEY on Render first.',503);return f};
route('get','/api/files/:id/env',auth,async req=>{const f=await owned(req);return{vars:(await q('SELECT key,value,public FROM envs WHERE file_id=$1 ORDER BY key',[f.id])).map(v=>({key:v.key,public:v.public,...(v.public?{value:unseal(v.value)}:{})})),queries:await q('SELECT name,sql FROM queries WHERE file_id=$1 ORDER BY name',[f.id])}});
route('put','/api/files/:id/env',auth,async req=>{const f=await owned(req),l=Array.isArray(req.body.vars)?req.body.vars:[];if(!l.length)fail('Add at least one setting, like NAME=value.');
 for(const v of l){if(!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(v?.key||''))fail('Names can use letters, numbers and _ and cannot start with a number.');if(typeof v.value!=='string'||!v.value||v.value.length>4000)fail(`${v.key} needs a value of up to 4000 characters.`);if(v.key==='DATABASE_URL')dbUrl(v.value);if(v.public&&(v.key==='DATABASE_URL'||/^postgres(ql)?:/i.test(v.value)))fail('A database link has to stay secret.')}
 const have=(await q('SELECT key FROM envs WHERE file_id=$1',[f.id])).map(v=>v.key);if(new Set([...have,...l.map(v=>v.key)]).size>40)fail('A project can have 40 settings.');
 for(const v of l)await q('INSERT INTO envs(file_id,key,value,public) VALUES($1,$2,$3,$4) ON CONFLICT(file_id,key) DO UPDATE SET value=$3,public=$4',[f.id,v.key,seal(v.value),!!v.public]);dropPool(f.id);run.stop(f.id,'Settings changed. It starts again on the next visit.');run.forget(f.id)});
route('delete','/api/files/:id/env/:key',auth,async req=>{const f=await owned(req);await q('DELETE FROM envs WHERE file_id=$1 AND key=$2',[f.id,req.params.key]);dropPool(f.id);run.stop(f.id,'Settings changed. It starts again on the next visit.');run.forget(f.id)});
const dbError=e=>fail(e.status?e.message:'The database said: '+String(e.message).slice(0,300));
route('post','/api/files/:id/env/test',auth,async req=>{const f=await owned(req),u=await secret(f.id,'DATABASE_URL');if(!u)fail('Add DATABASE_URL first.');try{const r=await poolFor(f.id,u).query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='public'",[]);return{tables:r.rows[0].n}}catch(e){dbError(e)}});
// the owner can run set-up SQL, such as CREATE TABLE, on their own database
route('post','/api/files/:id/env/sql',auth,async req=>{const f=await owned(req),u=await secret(f.id,'DATABASE_URL'),sql=String(req.body.sql||'').trim();if(!u)fail('Add DATABASE_URL first.');if(!sql||sql.length>10000)fail('Write some SQL first.');try{const r=await poolFor(f.id,u).query(sql),x=Array.isArray(r)?r[r.length-1]:r;return{rows:(x.rows||[]).slice(0,50)}}catch(e){dbError(e)}});
route('put','/api/files/:id/queries',auth,async req=>{const f=await owned(req),name=String(req.body.name||'').trim(),sql=String(req.body.sql||'').trim();if(!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(name))fail('Query names can use letters, numbers and _ and start with a letter.');if(!sql||sql.length>4000)fail('Write the SQL for this query.');
 if((await one('SELECT count(*)::int AS n FROM queries WHERE file_id=$1 AND name<>$2',[f.id,name])).n>=30)fail('A project can have 30 queries.');await q('INSERT INTO queries(file_id,name,sql) VALUES($1,$2,$3) ON CONFLICT(file_id,name) DO UPDATE SET sql=$3',[f.id,name,sql])});
route('delete','/api/files/:id/queries/:name',auth,async req=>{const f=await owned(req);await q('DELETE FROM queries WHERE file_id=$1 AND name=$2',[f.id,req.params.name])});

// ---- Running web projects in the visitor's browser ----
// Pages from a project are other people's code. The sandbox header gives them no access to Chimera's cookies, accounts or pages.
const RUNKEY=KEY?crypto.createHmac('sha256',KEY).update('run').digest():crypto.randomBytes(32),sign=t=>crypto.createHmac('sha256',RUNKEY).update(t).digest('base64url').slice(0,32);
const ticket=id=>{const t=`${id}-${Date.now()+432e5}`;return`${t}-${sign(t)}`};
const readTicket=s=>{const m=/^(\d+)-(\d+)-([\w-]{32})$/.exec(s);if(!m||!crypto.timingSafeEqual(Buffer.from(m[3]),Buffer.from(sign(`${m[1]}-${m[2]}`)))||+m[2]<Date.now())fail('This page has expired. Open the project again.',410);return+m[1]};
const MIME={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',mjs:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',json:'application/json',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',ico:'image/x-icon',mp3:'audio/mpeg',ogg:'audio/ogg',wav:'audio/wav',m4a:'audio/mp4',mp4:'video/mp4',webm:'video/webm',woff:'font/woff',woff2:'font/woff2',ttf:'font/ttf',wasm:'application/wasm',txt:'text/plain; charset=utf-8'};
const sites=new Map;async function site(id){const p=(await one(`SELECT id,filename,size,created FROM parts WHERE file_id=$1 AND web ORDER BY (lower(filename)='index.html') DESC,(filename ILIKE '%.html') DESC,id LIMIT 1`,[id])),k=p?`${p.id}:${+p.created}`:'old';let c=sites.get(id);if(c&&c.k===k)return c;
 const d=p?await one('SELECT data FROM parts WHERE id=$1',[p.id]):await one("SELECT filename,data FROM files WHERE id=$1 AND data IS NOT NULL AND filename ILIKE '%.html'",[id]);if(!d)fail('This project has no page to open.',404);const name=p?p.filename:d.filename;
 if(/\.html$/i.test(name))c={k,size:d.data.length,home:d.data};else{const l=unzip(d.data);c={k,size:d.data.length,zip:d.data,list:l,root:webRoot(l)}}
 sites.delete(id);sites.set(id,c);let sum=0;for(const v of sites.values())sum+=v.size;for(const[a,v]of sites){if(sum<9e7||a===id)break;sum-=v.size;sites.delete(a)}return c}
// what every page gets: window.Chimera, and a localStorage that works inside the sandbox (saved by the Chimera page around it)
const helper=env=>`<script>(()=>{let d={};try{d=JSON.parse(window.name||'{}')||{}}catch(e){}const tell=()=>parent.postMessage({chimera:'save',data:JSON.stringify(d)},'*');const base={getItem:k=>Object.hasOwn(d,k)?d[k]:null,setItem(k,v){d[k]=String(v);tell()},removeItem(k){delete d[k];tell()},clear(){d={};tell()},key:i=>Object.keys(d)[i]??null,get length(){return Object.keys(d).length}};
const ls=new Proxy(base,{get:(t,k)=>k in t?t[k]:Object.hasOwn(d,k)?d[k]:undefined,set:(t,k,v)=>(t.setItem(k,v),true),deleteProperty:(t,k)=>(t.removeItem(k),true),has:(t,k)=>k in t||Object.hasOwn(d,k),ownKeys:()=>Object.keys(d),getOwnPropertyDescriptor:(t,k)=>Object.hasOwn(d,k)?{value:d[k],enumerable:true,configurable:true,writable:true}:undefined});try{Object.defineProperty(window,'localStorage',{value:ls,configurable:true})}catch(e){}
const at=location.pathname.split('/').slice(0,3).join('/');window.Chimera={env:${JSON.stringify(env).replace(/</g,'\\u003c')},async query(name,params=[]){const r=await fetch(at+'/_chimera/query',{method:'POST',body:JSON.stringify({name,params})}),x=await r.json();if(!r.ok)throw Error(x.error);return x.rows}}})()</script>`;
const inject=(b,h)=>{const s=b.toString('utf8'),m=/<head[^>]*>/i.exec(s)||/<html[^>]*>/i.exec(s)||/<!doctype[^>]*>/i.exec(s),i=m?m.index+m[0].length:0;return s.slice(0,i)+h+s.slice(i)};
route('post','/api/files/:id/run',auth,async req=>{const f=await canGet(req);if(!f.web)fail('This project has no page to open.');return{url:`/run/${ticket(f.id)}/`,name:f.name,by:f.username}});
const calls=new Map;setInterval(()=>calls.clear(),6e4).unref();
route('post','/run/:ticket/_chimera/query',express.text({type:()=>true,limit:'20kb'}),async(req,res)=>{res.set('Access-Control-Allow-Origin','*');try{const id=readTicket(req.params.ticket),k=id+'|'+req.ip,n=(calls.get(k)||0)+1;calls.set(k,n);if(n>120)fail('Too many requests. Wait a minute.',429);
 let b;try{b=JSON.parse(req.body)}catch{fail('Bad request.')}const s=await one('SELECT sql FROM queries WHERE file_id=$1 AND name=$2',[id,String(b?.name||'')]);if(!s)fail(`There is no query called "${String(b?.name||'').slice(0,40)}".`,404);
 const p=(Array.isArray(b.params)?b.params:[]).slice(0,20).map(x=>x===null||['string','number','boolean'].includes(typeof x)?x:JSON.stringify(x)),u=KEY&&await secret(id,'DATABASE_URL');if(!u)fail('This project has no database yet.');
 let r;try{r=await poolFor(id,u).query(s.sql,p)}catch(e){console.error('project',id,e.message);fail('The project\'s database could not answer.',502)}return{rows:(r.rows||[]).slice(0,500)}}catch(e){if(!e.status)console.error(e);res.status(e.status||500).json({error:e.status?e.message:'Server error.'})}});
app.get(/^\/run\/([^/]+)(\/.*)?$/,async(req,res)=>{res.set({'Content-Security-Policy':'sandbox allow-scripts allow-pointer-lock','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'private, max-age=60','Access-Control-Allow-Origin':'*'});
 try{const id=readTicket(req.params[0]);if(!req.params[1])return res.redirect(req.path+'/');let path=req.params[1].slice(1);const c=await site(id);let b;
  if(c.home){if(path&&!/^[^/]+\.html$/i.test(path)){const p=await one("SELECT p.data FROM parts p JOIN files f ON f.id=p.file_id WHERE p.file_id=$1 AND p.filename=$2 AND f.cat='games'",[id,path]);if(!p)fail('Not found.',404);b=p.data}else{const p=path&&await one('SELECT data FROM parts WHERE file_id=$1 AND filename=$2 AND web',[id,path]);b=p?p.data:path?fail('Not found.',404):c.home;path=path||'index.html'}}
  else{if(!path||path.endsWith('/'))path+='index.html';const z=c.list.get(c.root+path)||fail('Not found.',404);b=unpackOne(c.zip,z)}
  const ext=path.split('.').pop().toLowerCase(),type=MIME[ext]||'application/octet-stream';if(ext==='html'){const env={};if(KEY)for(const v of await q('SELECT key,value FROM envs WHERE file_id=$1 AND public',[id]))env[v.key]=unseal(v.value);b=inject(b,helper(env))}res.set('Content-Type',type).send(b)}
 catch(e){if(!e.status)console.error(e);res.status(e.status||500).type('text').send(e.status?e.message:'This project could not be opened.')}});

// ---- Game servers: a project's own server, approved by the Chimera account ----
const SRV=`SELECT p.id,p.filename,p.approved OR u.is_owner AS ok,extract(epoch FROM p.created)::text AS at,f.srv_on AS on FROM parts p JOIN files f ON f.id=p.file_id JOIN users u ON u.id=f.user_id WHERE p.file_id=$1 AND p.app AND f.cat='games' ORDER BY p.id LIMIT 1`;
async function loadServer(id){const s=await one(SRV,[id]);if(!s||!s.on||!s.ok)return null;const b=(await one('SELECT data FROM parts WHERE id=$1',[s.id])).data,list=unzip(b),read=z=>unpackOne(b,z),at=run.find(list,read);if(!at)return null;const vars={};if(KEY)for(const v of await q('SELECT key,value FROM envs WHERE file_id=$1',[id])){const t=unseal(v.value);if(t!==null)vars[v.key]=t}return{list,read,...at,vars}}
const isServer=new Map,usesServer=async id=>{const c=isServer.get(id);if(c&&Date.now()-c.t<5000)return c.v;const s=await one(SRV,[id]),v=!!(s&&s.on&&s.ok);isServer.set(id,{v,t:Date.now()});if(isServer.size>500)isServer.delete(isServer.keys().next().value);return v};
const LOCKED={'Content-Security-Policy':'sandbox allow-scripts allow-pointer-lock','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Access-Control-Allow-Origin':'*'};
async function viaServer(req,res,next){const m=/^\/run\/([^/]+)(\/.*)$/.exec(req.url);try{const id=readTicket(m[1]);if(!await usesServer(id))return next();const a=await run.start(id,loadServer);run.web(a,req,res,m[2],'/run/'+m[1],LOCKED,async b=>{const env={};if(KEY)for(const v of await q('SELECT key,value FROM envs WHERE file_id=$1 AND public',[id]))env[v.key]=unseal(v.value);return inject(b,helper(env))})}catch(e){if(!e.status)console.error(e);res.status(e.status||500).set(LOCKED).type('text').send(e.status?e.message:'This project could not be opened.')}}
async function viaSocket(req,sock,first){sock.on('error',()=>{});try{const m=/^\/run\/([^/?]+)(\/[^?]*)?(\?.*)?$/.exec(req.url);if(!m)return sock.destroy();const id=readTicket(m[1]);if(!await usesServer(id))return sock.end('HTTP/1.1 404 Not Found\r\n\r\n');const a=await run.start(id,loadServer);if(!sock.destroyed)run.socket(a,req,sock,first,(m[2]||'/')+(m[3]||''))}catch(e){if(!e.status)console.error(e);sock.end(`HTTP/1.1 ${e.status||500} Error\r\n\r\n`)}}
const srvState=async f=>{const s=await one(SRV,[f.id]);return s?{file:s.filename,on:s.on,ok:s.ok,...run.running(f.id),log:run.log(f.id)}:{none:true}};
route('get','/api/files/:id/server',auth,async req=>srvState(await mine(req)));
route('put','/api/files/:id/server',auth,async req=>{const f=await mine(req);if(!f.app)fail('This project has no server in it.');await q('UPDATE files SET srv_on=$1 WHERE id=$2',[!!req.body.on,f.id]);isServer.delete(f.id);run.stop(f.id,req.body.on?'':'Switched off.');run.forget(f.id);return srvState(f)});
route('post','/api/files/:id/server/restart',auth,async req=>{const f=await mine(req);run.stop(f.id,'Restarting.');run.forget(f.id);const s=await one(SRV,[f.id]);if(s?.on&&s.ok)try{await run.start(f.id,loadServer)}catch(e){if(!e.status)throw e}return srvState(f)});
const boss=r=>r.me?.is_owner||fail('Only the Chimera account can do this.',403);
route('get','/api/servers',auth,async req=>{boss(req);const l=await q(`SELECT p.id AS part,extract(epoch FROM p.created)::text AS at,p.filename,p.approved,f.id,f.name,u.username,u.is_owner FROM parts p JOIN files f ON f.id=p.file_id JOIN users u ON u.id=f.user_id WHERE p.app AND f.cat='games' AND f.srv_on AND p.id=(SELECT min(id) FROM parts WHERE file_id=f.id AND app) ORDER BY p.approved,p.created DESC`);return{max:run.MAX,list:l.map(s=>({...s,...run.running(s.id)}))}});
// approves exactly the upload that was on screen, never a newer one that slipped in
route('put','/api/servers/:part',auth,async req=>{boss(req);const r=await one('UPDATE parts SET approved=$1 WHERE id=$2 AND app AND extract(epoch FROM created)::text=$3 RETURNING file_id',[!!req.body.ok,+req.params.part|0,String(req.body.at||'')]);if(!r)fail('That upload changed. Look at it again first.');isServer.delete(r.file_id);if(!req.body.ok)run.stop(r.file_id,'The Chimera account switched this off.')});

// ---- GitHub ----
const back=req=>`${req.protocol}://${req.get('host')}/api/github/callback`,ghOn=()=>git.on||fail('GitHub is not set up on this site yet.',503);
route('get','/api/github/start',limit,async(req,res)=>{ghOn();const s=crypto.randomBytes(24).toString('base64url'),v=crypto.randomBytes(32).toString('base64url');res.cookie('gh',git.seal({s,v,link:req.query.for==='link'&&req.me?req.me.id:0}),git.cookie);
 res.redirect('https://github.com/login/oauth/authorize?'+new URLSearchParams({client_id:git.ID,redirect_uri:back(req),scope:'user:email',state:s,code_challenge:crypto.createHash('sha256').update(v).digest('base64url'),code_challenge_method:'S256'}))});
app.get('/api/github/callback',async(req,res)=>{const end=p=>res.redirect('/#/'+p),c=git.open(req.cookies.gh||'');res.clearCookie('gh',{path:git.cookie.path});try{if(!git.on||!c||!req.query.state||req.query.state!==c.s)return end('account/expired');if(!req.query.code)return end((c.link?'settings':'account')+'/cancelled');
 const g=await git.who(String(req.query.code),c.v,back(req)),u=await one('SELECT id FROM users WHERE github_id=$1',[g.id]);
 if(c.link){if(req.me?.id!==c.link)return end('account/expired');if(u&&u.id!==c.link)return end('settings/taken');await q('UPDATE users SET github_id=$1,github_login=$2 WHERE id=$3',[g.id,g.login,c.link]);return end('settings/connected')}
 if(u){await q('UPDATE users SET github_login=$1 WHERE id=$2',[g.login,u.id]);await session(res,u.id);return end('')}res.cookie('ghn',git.seal(g),git.cookie);end('github')}catch(e){if(!e.status)console.error(e);end('account/failed')}});
const fresh=req=>git.open(req.cookies.ghn||'')||fail('That took too long. Press Continue with GitHub again.');
route('get','/api/github/new',async req=>{const g=fresh(req);return{login:g.login,email:g.email}});
route('post','/api/github/signup',limit,async(req,res)=>{ghOn();const g=fresh(req),b=req.body,name=uname(b.username),t=await tos();if(name.toLowerCase()==='chimera')fail('Make the Chimera account with its setup key, then connect GitHub in Settings.');if(!t.version)fail('Sign-ups open once Chimera publishes the Terms.');if(b.agree!==t.version)fail('You must agree to the current Terms.');
 const c=g.email?contact({method:'email',contact:g.email,country:b.country}):contact(b);if(await one('SELECT 1 FROM users WHERE email=$1 OR phone=$2',[c[0],c[1]]))fail('An account already uses that email. Log in to it, then connect GitHub in Settings.');if(await one('SELECT 1 FROM users WHERE github_id=$1',[g.id]))fail('That GitHub account already has a Chimera account. Press Continue with GitHub.');
 const u=await one('INSERT INTO users(username,name,email,phone,country,tos,github_id,github_login) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',[name,g.name,...c,t.version,g.id,g.login]);res.clearCookie('ghn',{path:git.cookie.path});await session(res,u.id)});
route('delete','/api/github',auth,async({me})=>{if(!me.pass)fail('Set a password first, or you could not log in again.');await q('UPDATE users SET github_id=NULL,github_login=NULL WHERE id=$1',[me.id])});
route('get','/api/github/repos',auth,async({me})=>{ghOn();const l=await(await git.gh(`/users/${await git.login(me)}/repos?type=owner&sort=pushed&per_page=100`)).json();return l.filter(r=>!r.private).map(r=>({name:r.name,about:r.description||'',at:r.pushed_at,size:r.size*1024}))});
route('get','/api/github/repos/:repo',auth,async req=>{ghOn();const r=await git.repo(req.me,req.params.repo),t=await git.tree(r);return{name:r.name,about:r.description||'',topics:r.topics||[],server:t.files.some(f=>f.path==='package.json')&&!t.files.some(f=>f.path==='index.html'),files:t.files.map(({path,size})=>({path,size}))}});
const busy=new Set,once=async(id,f)=>{if(busy.has(id))fail('One import at a time. Wait for the last one to finish.');busy.add(id);try{return await f()}finally{busy.delete(id)}};
const picks=b=>{const l=b.whole?['*']:[...new Set((Array.isArray(b.paths)?b.paths:[]).map(String))];if(!l.length)fail('Choose at least one file.');if(l.length>MAXPARTS)fail(`Choose up to ${MAXPARTS} files.`);return l};
route('post','/api/github/import',auth,async req=>{ghOn();const{me,body:b}=req;if(!me.ok)fail('Your account is not verified yet.',403);await agreed(me);const v=details(b),l=picks(b);if(!TYPES[b.cat])fail('Choose a group.');for(const p of l)checkType({originalname:p==='*'?'x.zip':p},b.cat);
 return once(me.id,async()=>{const r=await git.repo(me,b.repo),t=await git.tree(r),got=[];for(const p of l){const g=await git.grab(r,t,p);got.push({originalname:g.name,buffer:g.buffer,gh:{repo:r.name,path:p,sha:g.sha}})}
  const f=got[0],id=(await one(`WITH p AS (INSERT INTO files(user_id,cat,name,description,tags,filename,size,private) VALUES($1,$2,$3,$4,$5,$6,$7,$9) RETURNING id),x AS (INSERT INTO parts(file_id,filename,size,data,web,app,gh) SELECT id,$6,$7,$8,$10,$11,$12 FROM p) SELECT id FROM p`,[me.id,b.cat,...v,f.originalname,f.buffer.length,f.buffer,!!b.private,isWeb(f),isApp(f),JSON.stringify(f.gh)])).id;
  for(const g of got.slice(1))await q('INSERT INTO parts(file_id,filename,size,data,web,app,gh) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,g.originalname,g.buffer.length,g.buffer,isWeb(g),isApp(g),JSON.stringify(g.gh)]);return{id}})});
route('post','/api/files/:id/github',auth,async req=>{ghOn();const f=await mine(req),me=req.me;if(!me.ok)fail('Your account is not verified yet.',403);await agreed(me);const l=await q('SELECT id,gh FROM parts WHERE file_id=$1 AND gh IS NOT NULL ORDER BY id',[f.id]);if(!l.length)fail('Nothing in this project came from GitHub.');
 return once(me.id,async()=>{const repos=new Map;let n=0;for(const p of l){if(!repos.has(p.gh.repo)){const r=await git.repo(me,p.gh.repo);repos.set(p.gh.repo,[r,await git.tree(r)])}const g=await git.grab(...repos.get(p.gh.repo),p.gh.path,p.gh.sha);if(!g)continue;const x={originalname:g.name,buffer:g.buffer};await q('UPDATE parts SET filename=$1,size=$2,data=$3,created=now(),web=$4,app=$5,approved=false,gh=$6 WHERE id=$7',[g.name,g.buffer.length,g.buffer,isWeb(x),isApp(x),JSON.stringify({...p.gh,sha:g.sha}),p.id]);n++}if(n){isServer.delete(f.id);await touched(f.id)}return{updated:n}})});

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
 if(sensitive&&m.pass&&!await bcrypt.compare(String(b.current||''),m.pass))fail('Enter your current password to change login details.');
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
ALTER TABLE parts ADD COLUMN IF NOT EXISTS web bool NOT NULL DEFAULT false;
UPDATE parts SET web=true WHERE NOT web AND filename ILIKE '%.html';
CREATE TABLE IF NOT EXISTS envs(file_id int NOT NULL ${fref},key text,value text,public bool NOT NULL DEFAULT false,PRIMARY KEY(file_id,key));
CREATE TABLE IF NOT EXISTS queries(file_id int NOT NULL ${fref},name text,sql text,PRIMARY KEY(file_id,name));
ALTER TABLE files ADD COLUMN IF NOT EXISTS private bool NOT NULL DEFAULT false;
ALTER TABLE files ADD COLUMN IF NOT EXISTS changed timestamptz;
ALTER TABLE users ALTER COLUMN pass DROP NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS github_id text UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS github_login text;
ALTER TABLE parts ADD COLUMN IF NOT EXISTS app bool NOT NULL DEFAULT false;
ALTER TABLE parts ADD COLUMN IF NOT EXISTS approved bool NOT NULL DEFAULT false;
ALTER TABLE parts ADD COLUMN IF NOT EXISTS gh jsonb;
ALTER TABLE files ADD COLUMN IF NOT EXISTS srv_on bool NOT NULL DEFAULT false;
ALTER TABLE comments ADD COLUMN IF NOT EXISTS edited bool NOT NULL DEFAULT false;`)
.then(()=>app.listen(process.env.PORT||3000).on('upgrade',viaSocket)).catch(e=>{console.error(e);process.exit(1)});
