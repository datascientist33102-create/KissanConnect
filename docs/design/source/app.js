/* Shared parts only: page loader, menu, languages, ask box. Each page lives in its own file in pages/. */
const KC=(()=>{
const $=i=>document.getElementById(i),pages={},s={L:'en',fields:null};
/* To add a language: add it here, in data/words.js, and in the text block of each page. */
const LANGS={en:['English','ltr','en-GB'],ur:['اردو','rtl','ur-PK-u-nu-latn']};
const NAV=['farm','alerts','forecast','cotton','weather','mandi'];
const GROUPS=[
 [{en:'My farm',ur:'میرا فارم'},['farm','field','add-field','alerts','survey']],
 [{en:'What is coming',ur:'آنے والے دن'},['forecast','cotton','weather']],
 [{en:'Decide',ur:'فیصلہ کریں'},['advisor','calculator','mandi','schemes','community']],
 [{en:'Kissan Connect',ur:'کسان کنیکٹ'},['account','sign-in','about','contact','privacy','terms']]];
const X={en:{more:'All pages',close:'Close',ask:'Ask',show:'Show me',askl:'Ask about your field',eg:'Example',lost:['I can’t answer that yet','This design knows a few questions. Try the one in the box.'],
 credit:'Design prototype. Weather, heat and satellite pictures are real; fields, risk levels, prices and answers are examples. The photos show real crops, not a customer’s farm. Weather: Open-Meteo (CC BY 4.0). Contains modified Copernicus Sentinel data 2026. Districts: OCHA (CC BY-IGO). Photos (CC0): Shubham Patil on WordPress Photos, Michał Bielejewski on StockSnap, and rawpixel.'},
ur:{more:'تمام صفحے',close:'بند کریں',ask:'پوچھیں',show:'مجھے دکھائیں',askl:'اپنے کھیت کے بارے میں پوچھیں',eg:'مثال',lost:['یہ ابھی مجھے معلوم نہیں','یہ نمونہ چند سوال جانتا ہے۔ خانے والا سوال آزمائیں۔'],
 credit:'یہ ڈیزائن کا نمونہ ہے۔ موسم، گرمی اور سیٹلائٹ تصویریں اصلی ہیں؛ کھیت، خطرہ، نرخ اور جواب مثالیں ہیں۔ موسم: Open-Meteo (CC BY 4.0)۔ Contains modified Copernicus Sentinel data 2026. ضلعے: OCHA (CC BY-IGO)۔ تصویریں (CC0): Shubham Patil, Michał Bielejewski, rawpixel.'}};
/* question, answer, page, words to match, photo */
const QA=[
 ['survey',/survey|report|scan|سروے|رپورٹ/i,'sat-dec.jpg',{en:['Can you survey my field?','Yes, from space','Choose a field and get one short report.'],ur:['کیا میرے کھیت کا سروے ہو سکتا ہے؟','جی ہاں، سیٹلائٹ سے','کھیت چنیں اور مختصر رپورٹ لیں۔']}],
 ['field',/when|which day|check|rust|yellow|my wheat|کس دن|کنگی|گندم/i,'ears.jpg',{en:['Which day should I check my wheat?','Thursday, in this example','The risk score reaches 66, then drops.'],ur:['گندم کس دن دیکھوں؟','اس مثال میں جمعرات کو','خطرہ 66 تک جائے گا، پھر کم ہوگا۔']}],
 ['cotton',/cotton|bollworm|moth|trap|pink|کپاس|سنڈی|پروان/i,'cotton.jpg',{en:['When does pink bollworm come?','It follows the heat','Set your sowing date and see all seven generations.'],ur:['گلابی سنڈی کب آتی ہے؟','یہ گرمی کے ساتھ بڑھتی ہے','بوائی کی تاریخ چنیں اور ساتوں نسلیں دیکھیں۔']}],
 ['forecast',/where|pakistan|map|punjab|sindh|kp|baloch|کہاں|پاکستان|نقش/i,'sunrise.jpg',{en:['Where is the risk in Pakistan?','Look at the district map','Choose a day to see how it changes.'],ur:['پاکستان میں خطرہ کہاں ہے؟','ضلعوں کا نقشہ دیکھیں','دن چنیں اور تبدیلی دیکھیں۔']}],
 ['weather',/rain|weather|frost|wind|cold|hot|بارش|موسم|کہر|ہوا/i,'hero.jpg',{en:['Will it rain this week?','See the seven-day forecast','Choose your city for rain, wind and night cold.'],ur:['کیا اس ہفتے بارش ہوگی؟','سات دن کا موسم دیکھیں','بارش، ہوا اور رات کی سردی کے لیے شہر چنیں۔']}],
 ['mandi',/price|mandi|sell|rate|نرخ|منڈی|بیچ|قیمت/i,'rice.jpg',{en:['What is the mandi price?','See the rate list','Search by crop or market.'],ur:['منڈی کا نرخ کیا ہے؟','نرخ نامہ دیکھیں','فصل یا منڈی سے تلاش کریں۔']}],
 ['calculator',/profit|cost|loss|money|earn|منافع|خرچ|نقصان/i,'green.jpg',{en:['Will my crop make a profit?','Work it out in a minute','Enter your land, yield, price and costs.'],ur:['کیا فصل سے منافع ہوگا؟','ایک منٹ میں حساب کریں','زمین، پیداوار، قیمت اور خرچ لکھیں۔']}],
 ['schemes',/scheme|loan|subsid|tractor|card|قرض|سبسڈی|اسکیم|ٹریکٹر/i,'green.jpg',{en:['Which government help can I get?','See the official schemes','Each one links to its official page.'],ur:['مجھے کون سی سرکاری مدد مل سکتی ہے؟','سرکاری اسکیمیں دیکھیں','ہر اسکیم کے ساتھ سرکاری صفحے کا لنک ہے۔']}]];
const esc=v=>String(v).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const get=(o,k)=>k.split('.').reduce((a,b)=>a?.[b],o);
/* w('mandi.title') reads the current website's wording; t('x') reads the page's own text. */
const w=(k,v={})=>{const r=get(WORDS[s.L],k)??get(WORDS.en,k)??k;return typeof r==='string'?esc(r).replace(/\{\{(\w+)\}\}/g,(m,n)=>esc(v[n]??'')).replace(/&#60;a&#62;(.*?)&#60;\/a&#62;/g,(m,x)=>v.href?`<a href="${esc(v.href)}">${x}</a>`:x):r};
let cur='home',st=null;
const t=k=>{const p=pages[cur];return get(p.text?.[s.L],k)??get(p.text?.en,k)??k};
const name=id=>{const n=pages[id].name;return typeof n==='function'?n():n[s.L]??n.en};
const date=(d,o={day:'numeric',month:'long'})=>new Date(d+'T12:00').toLocaleDateString(LANGS[s.L][2],o);
const num=(v,d=0)=>Number(v).toLocaleString('en-US',{maximumFractionDigits:d,minimumFractionDigits:d});
const level=n=>`<span class="lv lv${n}">${['',w('common.levels.low'),w('common.levels.watch'),w('common.levels.warning'),w('common.levels.alert')][n]}</span>`;
const eg=()=>`<span class="eg">${X[s.L].eg}</span>`;
let ros=[];const draw=(e,fn)=>{const r=new ResizeObserver(()=>e.clientWidth&&fn(e,e.clientWidth));r.observe(e);ros.push(r);return()=>fn(e,e.clientWidth)};
const iso=x=>s.L==='ur'?'\u2067'+x+'\u2069':x;const curve=P=>{let d='M'+P[0];for(let i=1;i<P.length;i++){const m=(P[i-1][0]+P[i][0])/2;d+=`C${m} ${P[i-1][1]} ${m} ${P[i][1]} ${P[i]}`}return d};
const compare=()=>`<div class="cmp"><img src="sat-oct.jpg" alt="${date('2026-10-31')}"><img src="sat-dec.jpg" alt="${date('2026-12-15')}"><span dir="auto" style="left:12px">${date('2026-10-31')}</span><span dir="auto" style="right:12px">${date('2026-12-15')}</span><i><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l-6 6 6 6M15 6l6 6-6 6"/></svg></i><input type="range" min="0" max="100" value="50" aria-label="${date('2026-10-31')} / ${date('2026-12-15')}" oninput="this.parentNode.style.setProperty('--x',this.value+'%')"></div>`;
const marked=cap=>{const a=[[32,48.9],[40.4,48.9],[40.7,67.3],[32,67.3]].map(([x,y])=>[-19+x*1.9,-68*.87+y*1.9]);return `<div class="sat"><img src="sat-dec.jpg" alt=""><svg viewBox="0 0 100 87" preserveAspectRatio="none" aria-hidden="true"><path d="M${a.join('L')}Z" fill="none" stroke="#fff" stroke-width="3.5" vector-effect="non-scaling-stroke"/></svg><span class="cap" dir="auto" style="left:12px">${cap}</span></div>`};
const TABS=()=>KC.TABS;const link=id=>`<a href="#${id}"${id===cur?' aria-current="page"':''}>${esc(name(id))}</a>`;
function chrome(){const x=X[s.L],r=document.documentElement;document.body.classList.toggle('inpanel',!!pages[cur].panel);r.lang=s.L;r.dir=LANGS[s.L][1];$('brand').textContent=w('common.brand');$('nav').innerHTML=(s.role?[TABS()[s.role][0]]:[]).map(i=>`<a href="#${i}"><b>${s.L==='ur'?'میرا پینل':'My panel'}</b></a>`).join('')+NAV.slice(0,s.role?5:6).map(link).join('');
 const g=GROUPS.map(([h,l])=>`<div><h2>${h[s.L]}</h2>${l.map(link).join('')}</div>`).join('');$('groups').innerHTML=g;$('links').innerHTML=g;$('credit').textContent=x.credit;$('askb').textContent=x.ask;$('q').setAttribute('aria-label',x.askl);menu(false);
 $('langs').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.lang===s.L))}
function menu(on){$('menu').hidden=!on;$('more').textContent=X[s.L][on?'close':'more'];$('more').setAttribute('aria-expanded',on)}
function render(){ros.forEach(r=>r.disconnect());ros=[];const p=pages[cur];if(cur==='sign-in')s.role=null;$('main').innerHTML=p.html();chrome();p.start?.($('main'));$('ask').hidden=!!p.noAsk;$('ans').hidden=true;hint()}
function route(){const id=location.hash.slice(1);const ok=pages[id]?id:'home';if(ok===cur&&st)return menu(false);cur=ok;st=1;render();scrollTo(0,0)}
const go=id=>{location.hash=id};
let used=[];const order=()=>{const l=QA.filter(q=>!used.includes(q[0])&&q[0]!==cur);return l[0]||QA[0]};
const guess=v=>{v=v.trim().toLowerCase();if(!v)return order();return QA.find(q=>q[3][s.L][0].toLowerCase().startsWith(v))||(v.length>2&&QA.find(q=>q[1].test(v)))||null};
function hint(){const v=$('q').value,g=guess(v),x=g&&g[3][s.L][0];$('ghost').innerHTML='';if(!x)return;if(!v)$('ghost').textContent=x;else{const i=document.createElement('i');i.textContent=v;$('ghost').append(i,x.toLowerCase().startsWith(v.toLowerCase())?x.slice(v.length):'   '+x)}}
function answer(g){const b=$('ans'),a=g?g[3][s.L].slice(1):X[s.L].lost;b.hidden=true;void b.offsetWidth;b.innerHTML=`<img src="${g?g[2]:'hero.jpg'}" alt=""><div><h3>${a[0]}</h3><p>${a[1]}</p>${g?`<a class="o" href="#${g[0]}">${X[s.L].show}</a>`:''}<button id="x" aria-label="${X[s.L].close}"><svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button></div>`;b.hidden=false;$('x').onclick=()=>b.hidden=true;b.querySelector('a')?.addEventListener('click',()=>b.hidden=true)}
function boot(){
 Object.keys(LANGS).forEach(k=>{const b=document.createElement('button');b.lang=k;b.textContent=LANGS[k][0];b.onclick=()=>{s.L=k;render()};$('langs').append(b)});
 $('more').onclick=()=>menu($('menu').hidden);$('groups').addEventListener('click',e=>e.target.closest('a')&&menu(false));
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){menu(false);$('ans').hidden=true}});document.addEventListener('click',e=>{if(!$('menu').hidden&&!e.target.closest('header'))menu(false)});
 $('q').oninput=hint;$('q').onkeydown=e=>{const g=guess($('q').value);if(e.key==='Tab'&&$('q').value&&g&&g[3][s.L][0]!==$('q').value){e.preventDefault();$('q').value=g[3][s.L][0];hint()}};
 $('f').onsubmit=e=>{e.preventDefault();const g=guess($('q').value);if(g)used.push(g[0]);if(used.length>=QA.length-1)used=[];$('q').value='';answer(g);hint()};
 addEventListener('hashchange',route);
 const begin=d=>{if(d?.L)Object.assign(s,d);st=null;route()};const h=window.claude?.hot;h?.snapshot?.(()=>s);h?.ready?h.ready(begin):begin(h?.data)}
return{page:(id,p)=>pages[id]=p,pages,s,$,w,t,esc,date,num,level,eg,draw,curve,iso,compare,marked,go,render,boot,QA,guess,LANGS}})();
