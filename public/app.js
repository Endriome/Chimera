const $=s=>document.querySelector(s),main=$('#main'),CATS=['music','games','images','mods'];
let me,tos;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const toast=m=>{$('#toast').textContent=m;setTimeout(()=>$('#toast').textContent='',4000)};
const cap=s=>s[0].toUpperCase()+s.slice(1);
async function api(url,method='GET',body){
 const form=body instanceof FormData,r=await fetch('/api'+url,{method,headers:body&&!form?{'Content-Type':'application/json'}:{},body:form?body:body&&JSON.stringify(body)});
 const d=await r.json();
 if(r.status===428){await refresh();await askTerms();return api(url,method,body)}
 if(!r.ok){toast(d.error);throw Error(d.error)}return d}
async function refresh(){({me,tos}=await api('/me'))}
function askTerms(){return new Promise((ok,no)=>{const d=$('#terms');
 d.innerHTML=`<h2>${me.tos===0?'Terms of Service':'The Terms of Service have been updated'}</h2><p>Agree to the current Terms to continue.</p><p class="pre">${esc(tos.body)}</p><button>I agree</button> <button class="alt">Not now</button>`;
 const [yes,later]=d.querySelectorAll('button');yes.onclick=async()=>{d.close();await api('/tos/agree','POST',{version:tos.version});ok()};later.onclick=()=>{d.close();no()};d.showModal()})}
// phone and country
const names=new Intl.DisplayNames(['en'],{type:'region'});
const countries=sel=>libphonenumber.getCountries().map(c=>[names.of(c),c]).sort((a,b)=>a[0].localeCompare(b[0])).map(([n,c])=>`<option value="${c}" ${c===(sel||'US')?'selected':''}>${esc(n)} +${libphonenumber.getCountryCallingCode(c)}</option>`).join('');
function hyphens(v,country){let d=v.replace(/\D/g,'').slice(0,15);
 if(['US','CA'].includes(country))return[d.slice(0,3),d.slice(3,6),d.slice(6,10)].filter(Boolean).join('-');
 return new libphonenumber.AsYouType(country).input(d).replace(/\D+/g,'-').replace(/^-|-$/g,'')}
const contactFields=(u={})=>`<label>Sign up with<select name="method"><option value="email">Email</option><option value="phone" ${u.phone?'selected':''}>Phone number</option></select></label>
<label>Country<select name="country">${countries(u.country)}</select></label><label>Email or phone number<input name="contact" required value="${esc(u.email||(u.phone?libphonenumber.parsePhoneNumberFromString(u.phone).formatNational().replace(/\D+/g,'-').replace(/^-/,''):''))}"></label>`;
document.addEventListener('input',e=>{const f=e.target.form;if(f?.method?.value==='phone'&&['contact','country','method'].includes(e.target.name))f.contact.value=hyphens(f.contact.value,f.country.value)});
const field=(label,name,type='text',value='',extra='required')=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
function onSubmit(sel,fn){$(sel).onsubmit=async e=>{e.preventDefault();const f=e.target,b=f.querySelector('button');b.disabled=true;try{await fn(Object.fromEntries(new FormData(f)),f)}catch{}b.disabled=false}}
const go=async h=>{await refresh();location.hash===h?render():location.hash=h};
const stars=n=>n?'★ '+n.toFixed(1):'No ratings';
const fileRow=f=>`<div class="row"><div><a href="#/file/${f.id}"><b>${esc(f.name)}</b></a>${f.rated?'<span class="badge">Admin rated</span>':''}<p>${cap(f.cat)} by <a href="#/user/${f.user_id}">${esc(f.username)}</a>. Tags: ${esc(f.tags)}</p></div><p>${stars(f.rating)}, ${f.downloads} downloads</p></div>`;
const select=(name,opts,v)=>`<select name="${name}" aria-label="${name}">${opts.map(([k,t])=>`<option value="${k}" ${k===v?'selected':''}>${t}</option>`).join('')}</select>`;
let filters={};
const views={
 async browse(cat){main.innerHTML=`<h1>${cat?cap(cat):'All files'}</h1><form class="bar" id="s"><input name="q" placeholder="Search files" value="${esc(filters.q)}"><input name="creator" placeholder="Creator" value="${esc(filters.creator)}">
  ${select('age',[['new','Newest first'],['old','Oldest first']],filters.age)}${select('pop',[['','Any popularity'],['downloads','Most downloads'],['clicks','Most clicks'],['comments','Most comments'],['reviews','Most reviews']],filters.pop)}${select('rate',[['','Any rating'],['best','Best rated'],['middle','Middle rated'],['worst','Worst rated']],filters.rate)}<button>Search</button></form><div id="list"></div>`;
  const load=async()=>{const l=await api('/files?'+new URLSearchParams({...filters,cat:cat||''}));$('#list').innerHTML=l.map(fileRow).join('')||'<p>No files found.</p>'};
  onSubmit('#s',async v=>{filters=v;await load()});await load()},
 async file(id){const f=await api('/files/'+id),list=(l,s)=>l.map(x=>`<div class="row"><div><a href="#/user/${x.user_id}">${esc(x.username)}</a>${x.is_admin&&s?'<span class="badge">Admin</span>':''}<p class="pre">${s?'★'.repeat(x.stars)+' ':''}${esc(x.body)}</p></div></div>`).join('')||'<p>None yet.</p>';
  main.innerHTML=`<h1>${esc(f.name)}</h1>${fileRow(f)}<p class="pre">${esc(f.description)}</p><p>${esc(f.filename)}, ${(f.size/1048576).toFixed(2)} MB</p>
  ${me?`<button id="dl">Download</button> ${me.admin||me.id===f.user_id?'<button class="alt" id="del">Delete file</button>':''}`:'<a href="#/account">Log in to download, review or comment</a>'}
  <h2>Reviews</h2>${list(f.reviewList,1)}${me&&me.id!==f.user_id?`<form class="box" id="r">${select('stars',[5,4,3,2,1].map(n=>[n,n+' stars']))}<textarea name="text" maxlength="600" required placeholder="What you liked, what could be better, or a warning"></textarea><button>Post review</button></form>`:''}
  <h2>Comments</h2>${me?'<form class="box" id="c"><textarea name="text" required></textarea><button>Post comment</button></form>':''}${list(f.commentList)}`;
  if(!me)return;
  $('#dl').onclick=async()=>{await api(`/files/${id}/check`);location.href=`/api/files/${id}/download`};
  if($('#del'))$('#del').onclick=async()=>{if(confirm('Delete this file?')){await api('/files/'+id,'DELETE');go('#/')}};
  if($('#r'))onSubmit('#r',async v=>{await api(`/files/${id}/review`,'POST',v);render()});
  onSubmit('#c',async v=>{await api(`/files/${id}/comment`,'POST',v);render()})},
 async upload(){if(!me?.verified){main.innerHTML='<h1>Uploads are locked</h1><p>Get verified by an admin, wait until your account is a week old, or download, review and comment on 20 files.</p>';return}
  main.innerHTML=`<h1>Upload a file</h1><form class="box" id="u">${field('Name','name')}<label>Group${select('cat',CATS.map(c=>[c,cap(c)]))}</label>${field('File (25 MB max)','file','file')}<label>Description<textarea name="description" required></textarea></label>${field('Tags, separated by commas','tags')}<button>Upload</button></form>`;
  onSubmit('#u',async(v,f)=>{const d=new FormData(f);const r=await api('/files','POST',d);go('#/file/'+r.id)})},
 async account(){if(me)return views.user(me.id);
  main.innerHTML=`<h1>Log in</h1><form class="box" id="l">${field('Username, email or phone','id')}${field('Password','password','password')}<button>Log in</button></form>
  <h1>Create account</h1><form class="box" id="n">${field('Username (3 to 25 letters or numbers)','username','text','','required pattern="[A-Za-z0-9]{3,25}"')}${field('Password (8 or more)','password','password','','required minlength="8"')}${contactFields()}
  ${field('Setup key (only for the Chimera account)','setup','password','','')}${tos.version?`<details><summary>Read the Terms of Service</summary><p class="pre">${esc(tos.body)}</p></details><label class="check"><input type="checkbox" name="agree">I agree to the Terms</label>`:'<p>Sign-ups open once Chimera publishes the Terms.</p>'}<button>Create account</button></form>`;
  onSubmit('#l',async v=>{await api('/login','POST',v);go('#/')});onSubmit('#n',async v=>{v.agree=v.agree?tos.version:0;await api('/register','POST',v);go(v.username.toLowerCase()==='chimera'?'#/chimera':'#/')})},
 async user(id){const u=await api('/users/'+id),files=u.verified?await api('/files?user='+u.id):[];
  main.innerHTML=`${u.pfp?`<img class="pfp" src="${esc(u.pfp)}" alt="">`:''}<h1>${esc(u.name)}</h1><p>@${esc(u.username)}${u.admin?'<span class="badge">Admin</span>':u.verified?'<span class="badge">Verified</span>':''}</p><p class="pre">${esc(u.bio)}</p>
  ${u.verified?'<h2>Files</h2>'+(files.map(fileRow).join('')||'<p>None yet.</p>'):''}<h2>Comments</h2>${u.comments.map(c=>`<div class="row"><p>${esc(c.body)}</p><a href="#/file/${c.file_id}">${esc(c.name)}</a></div>`).join('')||'<p>None yet.</p>'}`},
 async accounts(){const l=await api('/users');main.innerHTML=`<h1>${location.hash==='#/admin'?'Admin panel':'Accounts'}</h1>`+l.map(u=>`<div class="row"><a href="#/user/${u.id}">${esc(u.username)}${u.admin?'<span class="badge">Admin</span>':''}</a>
  ${me?.admin&&!u.owner?`<span data-id="${u.id}">${u.verified?'':'<button data-a="verify">Verify</button> '}${u.admin?'':'<button class="alt" data-a="admin">Make admin</button> '}<button data-a="del">Delete</button></span>`:''}</div>`).join('');
  main.querySelectorAll('[data-a]').forEach(b=>b.onclick=async()=>{const a=b.dataset.a,id=b.parentElement.dataset.id;if(a!=='verify'&&!confirm('Are you sure?'))return;await api('/users/'+id+(a==='del'?'':'/'+a),a==='del'?'DELETE':'POST');render()})},
 async settings(){if(!me)return views.account();let pfp=me.pfp;
  main.innerHTML=`<h1>Settings</h1><form class="box" id="f">${field('Username','username','text',me.username)}${field('Display name','name','text',me.name)}<label>Bio<textarea name="bio" maxlength="500">${esc(me.bio)}</textarea></label><label>Profile picture<input type="file" id="pic" accept="image/*"></label>${contactFields(me)}
  <label class="check"><input type="checkbox" name="private" ${me.private?'checked':''}>Make all my files private</label><label class="check"><input type="checkbox" name="lock" ${me.lock?'checked':''}>Safety Lock: only download admin-rated files</label>
  ${field('New password (optional)','newPassword','password','','minlength="8"')}${field('Current password (needed to change email, phone or password)','current','password','','')}<button>Save changes</button></form><p><button class="alt" id="out">Log out</button></p>`;
  $('#pic').onchange=async e=>{const i=await createImageBitmap(e.target.files[0]),c=document.createElement('canvas'),m=Math.min(i.width,i.height);c.width=c.height=256;c.getContext('2d').drawImage(i,(i.width-m)/2,(i.height-m)/2,m,m,0,0,256,256);pfp=c.toDataURL('image/jpeg',.85)};
  onSubmit('#f',async v=>{await api('/settings','PUT',{...v,pfp});await refresh();toast('Saved');render()});$('#out').onclick=async()=>{await api('/logout','POST');go('#/')}},
 async chimera(){if(!me?.owner)return views.browse();main.innerHTML=`<h1>Chimera</h1><p>Publishing a new version asks everyone to agree again before their next download or upload.</p><form class="box" id="t"><label>Terms of Service<textarea name="body" rows="18" required>${esc(tos.body)}</textarea></label><button>Publish Terms</button></form>`;
  onSubmit('#t',async v=>{await api('/tos','PUT',v);await refresh();toast('Terms published')})}
};
async function render(){const [,page='',arg]=location.hash.split('/');
 const link=(h,t)=>`<a href="${h}" class="${(location.hash||'#/')===h?'on':''}">${t}</a>`;
 $('#cats').innerHTML=link('#/','All')+CATS.map(c=>link('#/cat/'+c,cap(c))).join('');
 $('#user').innerHTML=link('#/accounts','Accounts')+(me?link('#/upload','Upload')+link('#/settings','Settings')+(me.admin?link('#/admin','Admin'):'')+(me.owner?link('#/chimera','Chimera'):'')+link('#/account','Profile'):link('#/account','Log in'));
 const view=page==='cat'?'browse':page==='admin'?'accounts':views[page]?page:'browse';
 try{await views[view](arg)}catch{}}
onhashchange=render;refresh().then(render);
