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
const stars=n=>n?`<span class="stars">${'★'.repeat(Math.round(n))}<i>${'★'.repeat(5-Math.round(n))}</i></span> ${n.toFixed(1)}`:'Not rated yet';
const av=(id,c='')=>`<img class="av ${c}" src="/api/avatar/${id}" alt="">`;
const svg=p=>`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const ICON={music:svg('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'),games:svg('<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10v5M4.5 12.5h5M16 11h.01M18 14h.01"/>'),
images:svg('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m4 19 6-5 4 3 3-3 4 4"/>'),mods:svg('<path d="M4 8h5a3 3 0 1 1 6 0h5v5a3 3 0 1 0 0 6v1H4z"/>')};
const ago=d=>{const n=Math.floor((Date.now()-new Date(d))/864e5);return n<1?'today':n<30?n+(n>1?' days':' day')+' ago':new Date(d).toLocaleDateString()};
const tiles=a=>`<p class="stats">${a.map(([v,l])=>`<span><b>${v}</b>${l}</span>`).join('')}</p>`;
const shelf=(title,l)=>l.length?`<h2>${title}</h2>${grid(l.slice(0,4))}`:'';
const size=n=>n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(1)+' MB';
const fileRow=f=>`<article class="card ${f.cat}"><div class="art">${ICON[f.cat]}<em>${esc(f.filename.split('.').pop())}</em>${f.private?'<span class="badge off">Private</span>':f.rated?'<span class="badge">Admin rated</span>':''}</div><div class="body"><a class="title" href="#/file/${f.id}">${esc(f.name)}</a><a class="who" href="#/user/${f.user_id}">${av(f.user_id,'sm')}${esc(f.username)}</a>
<p class="chips">${f.tags.split(',').slice(0,4).map(t=>`<span>${esc(t.trim())}</span>`).join('')}</p><p>${stars(f.rating)}</p><p class="meta">${f.downloads} downloads · ${f.comments} comments · ${f.reviews} reviews</p><p class="meta">${f.parts>1?f.parts+' files · ':''}${size(f.size)} · added ${ago(f.created)}</p></div></article>`;
const grid=l=>l.length?`<div class="grid">${l.map(fileRow).join('')}</div>`:'<div class="panel empty">Nothing here yet.</div>';
const select=(name,opts,v)=>`<select name="${name}" aria-label="${name}">${opts.map(([k,t])=>`<option value="${k}" ${k===v?'selected':''}>${t}</option>`).join('')}</select>`;
let filters={};
// one file per request, so big projects do not overload the server
async function send(id,l,step){for(let i=0;i<l.length;i++){step(i+1);const d=new FormData();d.append('file',l[i]);await api(`/files/${id}/parts`,'POST',d)}}
async function projectDo(what,f,then){if(what==='delete'){if(!confirm(`Delete "${f.name}" and everything in it? This cannot be undone.`))return;await api('/files/'+f.id,'DELETE');toast('Project deleted')}
 else{await api(`/files/${f.id}/private`,'PUT',{private:!f.private});toast(f.private?'Now public':'Now private')}then()}
const views={
 async browse(cat){const s=await api('/stats');
  main.innerHTML=`${cat?`<h1>${ICON[cat]} ${cap(cat)}</h1>`:`<section class="hero"><div><h1>Find it. Grab it. <em>Share it.</em></h1><p>Music, games, images and mods from the Chimera community.</p><p class="stats"><span><b>${s.files}</b>files</span><span><b>${s.members}</b>members</span><span><b>${s.downloads}</b>downloads</span></p></div><img src="/logo.png" alt=""></section>
  <div class="tiles">${CATS.map(c=>`<a class="${c}" href="#/cat/${c}"><span>${ICON[c]}</span><b>${cap(c)}</b><small>${s.cats[c]||0} files</small></a>`).join('')}</div>`}
  <form class="bar panel" id="s"><input name="q" placeholder="Search files" value="${esc(filters.q)}"><input name="creator" placeholder="Creator" value="${esc(filters.creator)}">
  ${select('age',[['new','Newest first'],['old','Oldest first']],filters.age)}${select('pop',[['','Any popularity'],['downloads','Most downloads'],['clicks','Most clicks'],['comments','Most comments'],['reviews','Most reviews']],filters.pop)}${select('rate',[['','Any rating'],['best','Best rated'],['middle','Middle rated'],['worst','Worst rated']],filters.rate)}<button>Search</button></form><div id="list"></div><div id="more"></div>`;
  if(!cat){const [hot,best]=await Promise.all([api('/files?pop=downloads'),api('/files?rate=best')]);
   $('#more').innerHTML=shelf('Most downloaded',hot.filter(f=>f.downloads))+shelf('Top rated',best.filter(f=>f.rating))+`<h2>How it works</h2><div class="tiles steps">${[['1','Join','Create an account and accept the Terms.'],['2','Explore','Download, then review and comment.'],['3','Get verified','Wait a week, finish 20 reviewed files, or ask an admin.'],['4','Share','Upload your own files.']].map(([n,t,d])=>`<div class="panel"><b>${n}</b><h3>${t}</h3><small>${d}</small></div>`).join('')}</div>`}
  const load=async()=>{$('#list').innerHTML=grid(await api('/files?'+new URLSearchParams({...filters,cat:cat||''})))};
  onSubmit('#s',async v=>{filters=v;await load()});await load()},
 async file(id){const f=await api('/files/'+id),own=me&&me.id===f.user_id,mine=me&&f.reviewList.find(r=>r.user_id===me.id);
  const many=f.partList.length>1,list=(l,s)=>l.map(x=>`<div class="post" ${s?'':`data-post="${x.id}"`}>${av(x.user_id)}<div><a href="#/user/${x.user_id}">${esc(x.username)}</a>${x.is_admin?'<span class="badge">Admin</span>':''}${s?' '+stars(x.stars):''}<p class="pre">${esc(x.body)}</p><small>${new Date(x.created).toLocaleDateString()}${x.edited?' · edited':''}</small>${!s&&me?.id===x.user_id?` <span class="acts"><button class="link" data-edit="${x.id}">Edit</button><button class="link" data-gone="${x.id}">Delete</button></span>`:''}${s&&me?.admin?` <button class="ghost" data-review="${x.user_id}">Remove review</button>`:''}</div></div>`).join('')||'<p class="meta">None yet. Be the first.</p>';
  main.innerHTML=`<section class="hero file ${f.cat}"><div class="big">${ICON[f.cat]}</div><div><h1>${esc(f.name)}</h1><a class="who" href="#/user/${f.user_id}">${av(f.user_id,'sm')}${esc(f.username)}</a><p>${stars(f.rating)}${f.rated?' <span class="badge">Admin rated</span>':''}${f.private?' <span class="badge off">Private</span>':''}</p>
  ${me?`<button id="dl">${many?'See files':'Download'}</button> <button class="ghost" id="copy">Copy link</button> <button class="alt" id="go">Rate and review</button> ${own?`<a class="btn plain" href="#/project/${f.id}">Manage project</a>`:me.admin?'<button class="ghost" id="del">Delete</button>':''}`:'<a class="btn" href="#/account">Log in to download or review</a>'}</div></section>
  <div class="cols"><div><section class="panel"><h2>About</h2><p class="pre">${esc(f.description)}</p></section>
  ${many?`<section class="panel" id="files"><h2>Files (${f.partList.length})</h2>${f.partList.map(p=>`<div class="fileline"><div><b>${esc(p.filename)}</b><small>${size(p.size)}</small></div>${me?`<button data-part="${p.id}">Download</button>`:''}</div>`).join('')}</section>`:''}
  <section class="panel" id="reviews"><h2>Reviews (${f.reviewList.length})</h2>${!me?'':own&&!me.admin?'<p class="meta">You can’t review your own upload.</p>':`<form class="box" id="r"><div class="pick">${[5,4,3,2,1].map(n=>`<input type="radio" name="stars" id="s${n}" value="${n}" ${mine?.stars===n?'checked':''} required><label for="s${n}" title="${n} stars">★</label>`).join('')}</div><textarea name="text" maxlength="600" required placeholder="What you liked, what could be better, or a warning">${esc(mine?.body)}</textarea><button>${mine?'Update':'Post'} review</button></form>`}${list(f.reviewList,1)}</section>
  <section class="panel"><h2>Comments (${f.commentList.length})</h2>${me?'<form class="box" id="c"><textarea name="text" required placeholder="Add a comment"></textarea><button>Post comment</button></form>':''}${list(f.commentList)}</section></div>
  <aside class="panel"><h2>Details</h2><dl>${[many?['Files',f.partList.length]:['File',esc(f.filename)],['Size',size(f.size)],['Group',cap(f.cat)],['Uploaded',new Date(f.created).toLocaleDateString()],['Downloads',f.downloads],['Views',f.clicks]].map(([k,v])=>`<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl><h2>Ratings</h2>${[5,4,3,2,1].map(n=>`<div class="meter">${n}★<meter max="${f.reviewList.length||1}" value="${f.reviewList.filter(r=>r.stars===n).length}"></meter></div>`).join('')}<p class="chips">${f.tags.split(',').map(t=>`<span>${esc(t.trim())}</span>`).join('')}</p></aside></div><div id="related"></div>`;
  api('/files?pop=downloads&cat='+f.cat).then(l=>{const el=$('#related');if(el)el.innerHTML=shelf('More in '+cap(f.cat),l.filter(x=>x.id!==f.id))});
  if($('#copy'))$('#copy').onclick=async()=>{await navigator.clipboard.writeText(location.href);toast('Link copied')};
  if(!me)return;
  main.querySelectorAll('[data-review]').forEach(b=>b.onclick=async()=>{if(!confirm('Remove this review?'))return;await api(`/files/${id}/review/${b.dataset.review}`,'DELETE');toast('Review removed');render()});
  const get=async p=>{await api(`/files/${id}/check`);location.href=`/api/files/${id}/download${p?'?part='+p:''}`};
  $('#dl').onclick=()=>many?$('#files').scrollIntoView({behavior:'smooth'}):get();main.querySelectorAll('[data-part]').forEach(b=>b.onclick=()=>get(+b.dataset.part));
  main.querySelectorAll('[data-gone]').forEach(b=>b.onclick=async()=>{if(!confirm('Delete your comment?'))return;await api('/comments/'+b.dataset.gone,'DELETE');toast('Comment deleted');render()});
  main.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>{const c=f.commentList.find(x=>x.id==b.dataset.edit),box=b.closest('.post').lastElementChild,old=box.innerHTML;
   box.innerHTML=`<form class="box" id="ce"><textarea name="text" maxlength="1000" required>${esc(c.body)}</textarea><span><button>Save</button> <button type="button" class="ghost">Cancel</button></span></form>`;const ta=box.querySelector('textarea');ta.focus();ta.selectionStart=ta.value.length;
   box.querySelector('.ghost').onclick=()=>render();onSubmit('#ce',async v=>{await api('/comments/'+c.id,'PUT',v);toast('Comment saved');render()})});
  $('#go').onclick=()=>$('#reviews').scrollIntoView({behavior:'smooth'});
  if($('#del'))$('#del').onclick=async()=>{if(confirm('Delete this whole project?')){await api('/files/'+id,'DELETE');go('#/')}};
  if($('#r'))onSubmit('#r',async v=>{await api(`/files/${id}/review`,'POST',v);toast('Review saved');render()});
  onSubmit('#c',async v=>{await api(`/files/${id}/comment`,'POST',v);render()})},
 async upload(){if(!me?.verified){main.innerHTML='<h1>Uploads are locked</h1><p>Get verified by an admin, wait until your account is a week old, or download, review and comment on 20 files.</p>';return}
  main.innerHTML=`<h1>New project</h1><form class="box" id="u">${field('Name','name')}<label>Group${select('cat',CATS.map(c=>[c,cap(c)]))}</label>${field('Files (up to 10, 25 MB each)','file','file','','required multiple')}<label>Description<textarea name="description" required></textarea></label>${field('Tags, separated by commas','tags')}<label class="check"><input type="checkbox" name="private">Keep it private for now</label><button>Upload</button></form>`;
  const types=await api('/types'),sel=$('#u [name=cat]'),note=document.createElement('p');note.className='meta';sel.closest('label').after(note);
  const show=()=>note.textContent=`Allowed ${cap(sel.value)} file types: ${types[sel.value].map(x=>'.'+x).join(', ')}`;sel.onchange=show;show();
  main.insertAdjacentHTML('beforeend',`<section class="panel"><h2>File types by group</h2><dl>${CATS.map(c=>`<dt>${cap(c)}</dt><dd>${types[c].map(x=>'.'+x).join(', ')}</dd>`).join('')}</dl></section>`);
  onSubmit('#u',async(v,f)=>{const l=[...f.file.files];if(l.length>10){toast('Choose up to 10 files.');return}const b=f.querySelector('button'),d=new FormData(f),say=i=>b.textContent=l.length>1?`Uploading ${i} of ${l.length}`:'Uploading';
   d.delete('file');d.append('file',l[0]);say(1);try{const r=await api('/files','POST',d);try{await send(r.id,l.slice(1),i=>say(i+1))}catch{}go(l.length>1||d.get('private')?'#/project/'+r.id:'#/file/'+r.id)}finally{b.textContent='Upload'}})},
 // ---- Your Projects ----
 async projects(){if(!me)return views.account();const l=await api('/projects'),sum=k=>l.reduce((a,f)=>a+f[k],0);
  main.innerHTML=`<h1>Your Projects</h1>${tiles([[l.length,'projects'],[sum('downloads'),'downloads'],[size(sum('size')||0),'stored']])}${me.private?'<p class="panel">All your projects are hidden right now, because "Make all my files private" is on in <a href="#/settings">Settings</a>.</p>':''}
  <p>${me.verified?'<a class="btn" href="#/upload">New project</a>':'Uploading unlocks when your account is verified. <a href="#/upload">How to get verified</a>'}</p>${l.map(f=>`<div class="row project" data-id="${f.id}"><div class="big">${ICON[f.cat]}</div><div class="grow"><a class="name" href="#/project/${f.id}">${esc(f.name)}</a><span class="badge ${f.private?'off':''}">${f.private?'Private':'Public'}</span>
   <p class="meta">${f.parts} file${f.parts>1?'s':''} · ${size(f.size)} · ${f.downloads} downloads · ${f.comments} comments</p></div><span class="acts"><a class="btn" href="#/project/${f.id}">Edit</a><button class="ghost" data-do="private">${f.private?'Make public':'Make private'}</button><button class="ghost danger" data-do="delete">Delete</button></span></div>`).join('')||'<div class="panel empty">You have no projects yet.</div>'}`;
  main.querySelectorAll('[data-do]').forEach(b=>b.onclick=()=>projectDo(b.dataset.do,l.find(f=>f.id==b.closest('.project').dataset.id),render))},
 async project(id){if(!me)return views.account();const f=await api('/files/'+id+'?quiet=1');if(f.user_id!==me.id)return views.projects();const n=f.partList.length;
  main.innerHTML=`<p><a href="#/projects">Back to Your Projects</a></p><h1>${esc(f.name)}</h1><p><span class="badge ${f.private?'off':''}" style="margin:0">${f.private?'Private':'Public'}</span> <a href="#/file/${id}">See its page</a></p>
  <section class="panel"><h2>Files (${n} of 10)</h2>${f.partList.map(p=>`<div class="fileline"><div><b>${esc(p.filename)}</b><small>${size(p.size)} · ${ago(p.created)}</small></div><span class="acts"><label class="btn plain">Replace<input type="file" hidden data-swap="${p.id}"></label><button class="ghost danger" data-drop="${p.id}" ${n<2?'disabled title="A project needs at least one file"':''}>Remove</button></span></div>`).join('')}
  ${n<10?'<p><label class="btn">Add files<input type="file" hidden multiple id="add"></label></p>':''}<p class="meta">Changing or adding files clears the Admin rated badge until an admin checks them again.</p></section>
  <section class="panel"><h2>Details</h2><form class="box" id="p">${field('Name','name','text',f.name,'required maxlength="100"')}<label>Description<textarea name="description" maxlength="3000" required>${esc(f.description)}</textarea></label>${field('Tags, separated by commas','tags','text',f.tags,'required maxlength="300"')}<button>Save details</button></form></section>
  <section class="panel"><h2>${f.private?'This project is private':'This project is public'}</h2><p>${f.private?'Only you and admins can see it.':'Anyone can find it. Making it private hides it from everyone but you and admins.'}</p><button class="alt" id="vis">${f.private?'Make public':'Make private'}</button></section>
  <section class="panel"><h2>Delete project</h2><p>This removes its files, reviews and comments for good.</p><button class="ghost danger" id="kill">Delete project</button></section>`;
  const busy=(el,t)=>{const s=el.closest('label').firstChild;s.textContent=t};
  main.querySelectorAll('[data-swap]').forEach(i=>i.onchange=async()=>{if(!i.files[0])return;const d=new FormData();d.append('file',i.files[0]);busy(i,'Uploading');try{await api(`/files/${id}/parts/${i.dataset.swap}`,'PUT',d);toast('File replaced')}catch{}render()});
  main.querySelectorAll('[data-drop]').forEach(b=>b.onclick=async()=>{if(!confirm('Remove this file from the project?'))return;await api(`/files/${id}/parts/${b.dataset.drop}`,'DELETE');toast('File removed');render()});
  if($('#add'))$('#add').onchange=async e=>{const l=[...e.target.files];if(!l.length)return;if(n+l.length>10){toast(`You can add ${10-n} more.`);e.target.value='';return}try{await send(id,l,i=>busy(e.target,`Uploading ${i} of ${l.length}`));toast(l.length>1?'Files added':'File added')}catch{}render()};
  onSubmit('#p',async v=>{await api('/files/'+id,'PUT',v);toast('Saved');render()});
  $('#vis').onclick=()=>projectDo('private',f,render);$('#kill').onclick=()=>projectDo('delete',f,()=>go('#/projects'))},
 async account(){if(me)return views.user(me.id);
  main.innerHTML=`<h1>Log in</h1><form class="box" id="l">${field('Username, email or phone','id')}${field('Password','password','password')}<button>Log in</button></form>
  <h1>Create account</h1><form class="box" id="n">${field('Username (3 to 25 letters or numbers)','username','text','','required pattern="[A-Za-z0-9]{3,25}"')}${field('Password (8 or more)','password','password','','required minlength="8"')}${contactFields()}
  ${field('Setup key (only for the Chimera account)','setup','password','','')}${tos.version?`<details><summary>Read the Terms of Service</summary><p class="pre">${esc(tos.body)}</p></details><label class="check"><input type="checkbox" name="agree">I agree to the Terms</label>`:'<p>Sign-ups open once Chimera publishes the Terms.</p>'}<button>Create account</button></form>`;
  onSubmit('#l',async v=>{await api('/login','POST',v);go('#/')});onSubmit('#n',async v=>{v.agree=v.agree?tos.version:0;await api('/register','POST',v);go(v.username.toLowerCase()==='chimera'?'#/chimera':'#/')})},
 async user(id){const u=await api('/users/'+id),files=u.verified?await api('/files?user='+u.id):[];
  main.innerHTML=`<section class="hero file">${av(u.id,'xl')}<div><h1>${esc(u.name)}</h1><p>@${esc(u.username)}${u.admin?'<span class="badge">Admin</span>':u.verified?'<span class="badge">Verified</span>':''}</p><p class="pre">${esc(u.bio)}</p><p class="meta">Member since ${new Date(u.joined).toLocaleDateString()}</p>${tiles([[files.length,'uploads'],[files.reduce((a,f)=>a+f.downloads,0),'downloads'],[u.comments.length,'comments'],[(r=>r.length?(r.reduce((a,f)=>a+f.rating,0)/r.length).toFixed(1):'None')(files.filter(f=>f.rating)),'average rating']])}</div></section>
  ${u.verified?'<h2>Files</h2>'+grid(files):''}<h2>Comments</h2>${u.comments.map(c=>`<div class="row"><p>${esc(c.body)}</p><a href="#/file/${c.file_id}">${esc(c.name)}</a></div>`).join('')||'<p>None yet.</p>'}`},
 async accounts(){const l=await api('/users');main.innerHTML=`<h1>${location.hash==='#/admin'?'Admin panel':'Accounts'}</h1>`+l.map(u=>`<div class="row"><a class="who" href="#/user/${u.id}">${av(u.id)}${esc(u.username)}${u.admin?'<span class="badge">Admin</span>':''}</a>
  ${me?.admin&&!u.owner?`<span data-id="${u.id}">${u.verified?'':'<button data-a="verify">Verify</button> '}${u.admin?'':'<button class="alt" data-a="admin">Make admin</button> '}<button data-a="del">Delete</button></span>`:''}</div>`).join('');
  main.querySelectorAll('[data-a]').forEach(b=>b.onclick=async()=>{const a=b.dataset.a,id=b.parentElement.dataset.id;if(a!=='verify'&&!confirm('Are you sure?'))return;await api('/users/'+id+(a==='del'?'':'/'+a),a==='del'?'DELETE':'POST');render()})},
 async settings(){if(!me)return views.account();let pfp=me.pfp;
  main.innerHTML=`<h1>Settings</h1><form class="box" id="f">${field('Username','username','text',me.username)}${field('Display name','name','text',me.name)}<label>Bio<textarea name="bio" maxlength="500">${esc(me.bio)}</textarea></label><label>Profile picture<img class="av xl" id="prev" src="/api/avatar/${me.id}" alt=""><input type="file" id="pic" accept="image/*"></label>${contactFields(me)}
  <label class="check"><input type="checkbox" name="private" ${me.private?'checked':''}>Make all my files private</label><label class="check"><input type="checkbox" name="lock" ${me.lock?'checked':''}>Safety Lock: only download admin-rated files</label>
  ${field('New password (optional)','newPassword','password','','minlength="8"')}${field('Current password (needed to change email, phone or password)','current','password','','')}<button>Save changes</button></form><p><button class="alt" id="out">Log out</button></p>`;
  $('#pic').onchange=async e=>{const i=await createImageBitmap(e.target.files[0]),c=document.createElement('canvas'),m=Math.min(i.width,i.height);c.width=c.height=256;c.getContext('2d').drawImage(i,(i.width-m)/2,(i.height-m)/2,m,m,0,0,256,256);pfp=c.toDataURL('image/jpeg',.85);$('#prev').src=pfp};
  onSubmit('#f',async v=>{await api('/settings','PUT',{...v,pfp});await refresh();toast('Saved');render()});$('#out').onclick=async()=>{await api('/logout','POST');go('#/')}},
 async chimera(){if(!me?.owner)return views.browse();main.innerHTML=`<h1>Chimera</h1><p>Publishing a new version asks everyone to agree again before their next download or upload.</p><form class="box" id="t"><label>Terms of Service<textarea name="body" rows="18" required>${esc(tos.body)}</textarea></label><button>Publish Terms</button></form>`;
  onSubmit('#t',async v=>{await api('/tos','PUT',v);await refresh();toast('Terms published')})}
};
async function render(){const [,page='',arg]=location.hash.split('/');
 const link=(h,t)=>`<a href="${h}" class="${(location.hash||'#/')===h?'on':''}">${t}</a>`;
 $('#cats').innerHTML=link('#/','All')+CATS.map(c=>link('#/cat/'+c,cap(c))).join('');
 $('#user').innerHTML=link('#/accounts','Accounts')+(me?link('#/projects','Your Projects')+link('#/upload','Upload')+link('#/settings','Settings')+(me.admin?link('#/admin','Admin'):'')+(me.owner?link('#/chimera','Chimera'):'')+link('#/account',av(me.id,'sm')+' Profile'):link('#/account','Log in'));
 const view=page==='cat'?'browse':page==='admin'?'accounts':views[page]?page:'browse';
 try{await views[view](arg)}catch{}}
onhashchange=()=>{scrollTo(0,0);render()};refresh().then(render);
