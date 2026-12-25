(() => {
 const $=id=>document.getElementById(id), root=document.body.dataset.root;
 const sidebar=$('sidebar'), menu=$('menuButton'), scrim=$('sidebarScrim');
 const small=matchMedia('(max-width:820px)');
 function drawer(open, focus=true){
   sidebar.classList.toggle('is-open',open);
   scrim.classList.toggle('is-open',open);
   document.body.classList.toggle('nav-open',open);
   sidebar.inert=small.matches&&!open;
   document.querySelector('main').inert=open;
   menu.setAttribute('aria-expanded',String(open));
   if(focus)(open?$('navClose'):menu).focus();
 }
 small.onchange=()=>drawer(false,false);
 drawer(false,false);
 menu.onclick=()=>drawer(true);
 scrim.onclick=$('navClose').onclick=()=>drawer(false);
 const dialog=$('searchDialog'), input=$('globalSearch'), results=$('searchResults'), filters=$('resultType'), hero=$('homeQuery');
 let index, loading, limit=10;
 const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 function transfer(question,context){
   const url=new URL(root+'ask/',location.href);
   try{
     sessionStorage.setItem('askDraft',JSON.stringify({question,context}));
     url.hash='draft';
   }catch{
     if(question||context){alert('浏览器暂时无法传递草稿，请复制问题后打开问答。');return}
   }
   location.assign(url);
 }
 function highlight(text,q){
   const pos=text.toLowerCase().indexOf(q.toLowerCase());
   if(pos<0)return esc(text);
   return esc(text.slice(0,pos))+'<mark>'+esc(text.slice(pos,pos+q.length))+'</mark>'+esc(text.slice(pos+q.length));
 }
 function render(reset=true){
   if(reset){limit=10;results.scrollTop=0}
   const q=input.value.trim();
   const all=index?findKnowledge(index,q):[];
   const filtered=all.filter(it=>!filters.value||it.type===filters.value);
   $('found').textContent=q&&index?(filters.value?filtered.length+' / ':'')+all.length+' 条结果':'';
   $('askQuery').disabled=!q;
   if(!q){results.innerHTML='<p class="search-hint">试试这些关键词</p>';suggestions();return}
   if(!index){results.textContent='正在加载索引…';return}
   if(!filtered.length){
     results.innerHTML='<p class="search-hint">'+(all.length?'当前分类中没有匹配内容，请切换到全部。':'暂未找到相关内容，换个关键词或带着问题去问 AI。')+'</p>';
     suggestions();return
   }
   results.innerHTML=filtered.slice(0,limit).map(it=>{
     const needle=q.toLowerCase();
     const hit=it.title.toLowerCase().includes(needle)||it.summary.toLowerCase().includes(needle)
       ? null : it.passages?.find(([start,end])=>it.text.slice(start,end).toLowerCase().includes(needle));
     const snippet=hit?it.text.slice(...hit):it.summary;
     return `<a href="${root}${esc(it.url)}"><small>${esc(it.sourceKind||it.typeLabel)}</small><strong>${highlight(it.title,q)}</strong><p>${highlight(snippet,q)}</p></a>`;
   }).join('');
   if(limit<filtered.length){
     const more=document.createElement('button');more.textContent='查看更多结果 ↓';
     more.onclick=()=>{const n=limit;limit+=10;render(false);results.children[n]?.focus()};results.append(more);
   }
 }
 function suggestions(){
   const box=document.createElement('div');box.className='hints';
   for(const q of ['战略落地','企业四要素','需求诊断','供应链','5标法']){
     const b=document.createElement('button'); b.textContent=q;b.onclick=()=>{input.value=q;filters.value='';render();input.focus()};box.append(b);
   }
   results.append(box)
 }
 async function load(){
   if(index)return;
   try{
     loading??=fetch(root+'assets/search-index.json').then(r=>{if(!r.ok)throw Error();return r.json()});
     index=await loading;
     const types=new Map(index.map(i=>[i.type,i.typeLabel]));
     filters.replaceChildren(new Option('全部类型',''));
     for(const [key,label] of types)filters.add(new Option(label,key));
     render();
   }catch{
     loading=null;
     results.innerHTML='<p>索引暂时无法加载。</p><button>重新加载</button>';
     results.querySelector('button').onclick=load;
   }
 }
 function search(q){
   if(q!==undefined){input.value=q;filters.value=''}
   dialog.showModal();input.focus();render();load()
 }
 document.querySelectorAll('[data-search-open]').forEach(b=>b.onclick=()=>search());
 document.querySelector('[data-search-close]').onclick=()=>dialog.close();
 dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
 input.oninput=()=>{filters.value='';render();if(!index)load()};
 input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)results.querySelector('a')?.click()};
 filters.onchange=()=>render();
 $('askQuery').onclick=()=>transfer(input.value.trim());
 document.querySelectorAll('[data-term]').forEach(b=>b.onclick=()=>search(b.dataset.term));
 if(hero){
   $('homeForm').onsubmit=e=>{e.preventDefault();search(hero.value)};
   $('askHome').onclick=()=>transfer(hero.value.trim());
   dialog.onclose=()=>{hero.value=input.value};
 }
 document.addEventListener('keydown',e=>{
   if(e.key==='/'&&!/input|textarea|select/i.test(document.activeElement.tagName)&&!dialog.open){e.preventDefault();search(hero?.value)}
   if(e.key==='Escape'&&sidebar.classList.contains('is-open'))drawer(false);
 });
 for(const heading of document.querySelectorAll('h2[data-part]')){
   const actions=document.createElement('div');actions.className='part-actions';
   const ask=document.createElement('button');ask.className='ask-part';ask.textContent='结合本节提问 ↗';ask.dataset.sectionAsk=heading.id;
   const copy=document.createElement('button');copy.className='copy-part';copy.textContent='复制本节链接';
   copy.onclick=async()=>{
     const url=location.origin+location.pathname+'#'+heading.id;
     try{await navigator.clipboard.writeText(url);copy.textContent='已复制';setTimeout(()=>copy.textContent='复制本节链接',1500)}
     catch{prompt('复制本节链接',url)}
   };
   actions.append(ask,copy);
   (heading.closest('.section-title')||heading).after(actions);
 }
 document.querySelectorAll('[data-section-ask]').forEach(button=>button.onclick=()=>{
   const heading=$(button.dataset.sectionAsk);
   transfer('',{title:document.querySelector('h1').textContent,heading:heading.textContent,path:location.pathname,anchor:heading.id});
 });
 document.querySelectorAll('.toc a').forEach(link=>link.onclick=()=>{const d=link.closest('details');if(d)d.open=false});
 const headings=[...document.querySelectorAll('h2[data-part]')];
 if(headings.length){
   const sync=()=>{
     const current=headings.filter(h=>h.getBoundingClientRect().top<125).at(-1)||headings[0];
     document.querySelectorAll('.toc a').forEach(a=>a.classList.toggle('current',a.hash==='#'+current.id));
   };
   window.addEventListener('scroll',sync,{passive:true});sync();
 }
 const legacy=location.hash.match(/^#\/(concept|framework|case|logic)\/([a-z0-9-]+)$/i);
 if(legacy)location.replace(root+({concept:'concepts',framework:'frameworks',case:'cases',logic:'viewpoints'})[legacy[1]]+'/'+legacy[2].toLowerCase()+'/');
})();
