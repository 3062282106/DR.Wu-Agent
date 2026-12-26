const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const url=s=>/^https:\/\/(?:pmc\.ncbi\.nlm\.nih\.gov|creativecommons\.org)\//i.test(s)?esc(s):'#';
const external=(href,text)=>'<a target="_blank" rel="noopener noreferrer" href="'+url(href)+'">'+esc(text)+' ↗</a>';
const jump=p=>'<a href="#'+esc(p.id)+'">'+esc(p.title)+'</a>';
function article(p,thumb){
 const t=p.topic,a=p.analysis;
 const claim=c=>esc(c.text)+' '+c.refs.map(n=>'<a class="cite" title="'+esc(p.refs[n-1].title)+'" href="'+url(p.refs[n-1].url)+'" target="_blank" rel="noopener noreferrer">'+n+'</a>').join('');
 const images=p.figures.slice(0,2).map(f=>{
  const bytes=thumb(f.name);
  if(!bytes)return '';
  return '<figure><a href="'+url(f.figure)+'" target="_blank" rel="noopener noreferrer"><img loading="lazy" src="data:image/jpeg;base64,'+bytes.toString('base64')+'" alt="'+esc(f.caption)+'"></a><figcaption><strong>'+esc(f.type)+'</strong> · '+external(f.figure,f.id+' '+f.label)+'<details><summary>图注与署名</summary>'+esc(f.caption)+'<br>'+esc(f.title)+' · '+esc(f.authors)+' · '+external(f.license,'CC BY')+' · 缩略图</details></figcaption></figure>';
 }).join('');
 return `<article id="${esc(t.id)}" data-kind="${esc(a.comparison.kind)}" data-keys="${esc([...t.aliases,...t.keywords].join(' '))}">
 <small>${esc(t.keywords[0].toUpperCase())}　/　${esc(p.updated)}</small>
 <h1>${esc(t.title)}</h1>
 ${p.refs.map((r,i)=>r.notice?'<p><strong>文献 '+(i+1)+' 有'+esc(r.notice.status)+'，引用前请复核。</strong></p>':'').join('')}
 <p class="byline">本页选读 ${p.refs.length} 篇 · 机器整理，待专业复核</p>
 <section><h2>研究发现</h2>${a.findings.map(c=>'<p>'+claim(c)+'</p>').join('')}</section>
 <aside><h2>跨研究比较 <span>${esc(a.comparison.kind)}</span></h2><p>${claim(a.comparison)}</p>
 <h2>待验证问题</h2><p>${esc(a.gap)}</p></aside>
 ${images?'<h2>相关配图</h2><div class="pictures">'+images+'</div>':''}
 <h2>关联专题</h2><div class="links">${p.related.map(jump).join('')}</div>
 <h2>证据与出处</h2><ol>${p.refs.map(r=>'<li>'+external(r.url,r.title)+'<br><small>'+esc([r.id,r.year,r.loc].join(' · '))+'</small><details><summary>核对摘录</summary><blockquote>'+esc(r.excerpt)+'</blockquote>'+esc(r.authors)+' · '+esc(r.doi)+' · '+external(r.license,'许可')+'</details></li>').join('')}</ol>
 </article>`;
}

export function wikiHtml(pages,thumb=()=>null){
 const count=new Set(pages.flatMap(p=>p.refs.map(x=>x.id))).size;
 const kinds=[...new Set(pages.map(x=>x.analysis.comparison.kind))];
 return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
 <title>DR.WU 科学专题</title><style>
 *{box-sizing:border-box}body{margin:0;background:#fcfcfa;color:#1a3033;font:16px/1.8 system-ui,"Microsoft Yahei",sans-serif}
 a{color:#086562;text-decoration:none}a:hover{text-decoration:underline}header{background:#143c3e;color:white;display:flex;align-items:center;justify-content:space-between;padding:15px max(5vw,18px);font-size:14px}
 header b{font:600 22px Georgia;letter-spacing:1px}header span{opacity:.85}.layout{display:grid;grid-template-columns:244px minmax(0,1fr);max-width:1130px;margin:auto;gap:6%;padding:0 26px}
 nav{padding:34px 0 24px;position:sticky;top:0;height:100vh;overflow:auto;border-right:1px solid #dae4e1;padding-right:18px;font-size:14px}
 nav a{display:block;color:#395359;padding:7px 11px;border-radius:5px}nav a.active{background:#dcefeb;color:#00554d;font-weight:650}
 input,select{font:inherit;color:inherit;background:white;border:1px solid #ccd8d6;border-radius:6px;padding:9px;width:100%;margin-bottom:10px}select{margin-bottom:18px}
 article{padding:44px 0 72px;overflow-wrap:anywhere}h1{font-size:clamp(27px,3.5vw,38px);line-height:1.25;margin:9px 0 12px;letter-spacing:-.5px}
 .byline,small,figcaption{font-size:13px;color:#5b7675}.byline{margin:0 0 26px}section{border-top:1px solid #d4e0df}
 h2{font-size:18px;line-height:1.55;margin:26px 0 10px}h2 span{font-size:12px;vertical-align:middle;font-weight:500;margin-left:7px;padding:4px 8px;border-radius:4px;background:#d0e9e5;color:#15524f}
 p{margin:8px 0 14px}.cite{vertical-align:super;font:600 12px system-ui;padding:0 4px}aside{background:#edf6f3;border-left:3px solid #247d71;padding:18px 22px;margin:24px 0}
 aside h2:first-child{margin-top:0}aside p:last-child{margin-bottom:0}.links{display:flex;gap:10px;flex-wrap:wrap}.links a{border:1px solid #d2dfdd;border-radius:6px;padding:4px 10px;font-size:14px}
 .pictures{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}figure{margin:0}img{background:white;border:1px solid #dce4e2;border-radius:6px;object-fit:contain;width:100%;height:205px}
 ol{padding-left:22px;font-size:14px}li{padding:12px 0;border-top:1px solid #dbe5e2}summary{cursor:pointer;font-size:13px;color:#276660}details,blockquote{margin:6px 0;color:#4b6264}#empty{padding:45px 0}
 @media(max-width:730px){header{font-size:12px}header b{font-size:17px}.layout{display:block;padding:0 18px}nav{position:static;height:auto;max-height:230px;padding:16px 0;border:0;border-bottom:1px solid #dae4e1}input,select{width:49%}nav a{display:inline-block}article{padding-top:22px}.pictures{grid-template-columns:1fr}aside{padding:16px}}
 </style></head><body>
 <header><div><b>DR.WU</b>　科学专题</div><span>${pages.length} 个专题 · 选读 ${count} 篇研究</span></header>
 <div class="layout"><nav><input id="q" type="search" placeholder="搜专题、结论或文献编号" aria-label="搜索专题">
 <select id="kind" aria-label="按证据关系筛选"><option value="">全部研究关系</option>${kinds.map(k=>'<option>'+esc(k)+'</option>').join('')}</select>
 <div id="topics">${pages.map(p=>jump(p.topic)).join('')}</div></nav>
 <main><div id="empty" hidden>没有匹配的专题。试试缩短关键词或清除筛选。</div>${pages.map(p=>article(p,thumb)).join('')}</main></div>
 <script>
 const pages=[...document.querySelectorAll('article')],links=[...document.querySelectorAll('nav a')];
 const q=document.querySelector('#q'),kind=document.querySelector('#kind');
 const text=pages.map(p=>(p.dataset.keys+' '+p.textContent).toLowerCase());
 function render(reset){
 if(reset){q.value='';kind.value=''}
 const matches=pages.filter((p,i)=>text[i].includes(q.value.trim().toLowerCase())&&(!kind.value||p.dataset.kind===kind.value));
 const term=q.value.trim().toLowerCase();
 const preferred=term&&matches.find(p=>p.querySelector('h1').textContent.toLowerCase().includes(term)||p.dataset.keys.toLowerCase().split(' ').includes(term));
 const selected=preferred||matches.find(p=>p.id===location.hash.slice(1))||matches[0];
 pages.forEach((p,i)=>{p.hidden=p!==selected;links[i].hidden=!matches.includes(p);links[i].classList.toggle('active',p===selected)});
 document.querySelector('#empty').hidden=!!selected;
 }
 q.oninput=kind.onchange=()=>render(false);
 window.onhashchange=()=>{render(true);window.scrollTo(0,0)};
 document.querySelector('nav').onclick=e=>{if(e.target.hash===location.hash&&location.hash)render(true)};
 render(false);
 </script></body></html>`;
}
