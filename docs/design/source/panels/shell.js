/* Layout shared by the three panels: side tabs, then the content of one tab.
   To add a tab: add its id to TABS here and a KC.panel(...) block in the file of that role. */
(()=>{
const TABS={farmer:['me','me-fields','me-alerts','me-surveys','me-records','me-chats','me-settings'],expert:['ex','ex-reports','ex-figures','ex-rules','ex-visits'],admin:['ad','ad-people','ad-alerts','ad-schemes','ad-sources','ad-log']};
const ROLE={farmer:{en:'Farmer',ur:'کسان'},expert:{en:'Crop expert',ur:'زرعی ماہر'},admin:{en:'Administrator',ur:'منتظم'}};
const X={en:{as:'Design preview, see as',site:'Go to the website',out:'Sign out',tabs:'Panel tabs'},ur:{as:'نمونہ، اس طرح دیکھیں',site:'ویب سائٹ پر جائیں',out:'سائن آؤٹ',tabs:'پینل کے حصے'}};
const I={home:'M4 11l8-7 8 7v9h-5v-6H9v6H4z',field:'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',bell:'M6 17V11a6 6 0 0112 0v6l2 2H4zM10 21h4',sat:'M4 20l6-6M8 8l8 8 4-4-8-8zM4 14a6 6 0 006 6',book:'M5 4h12a2 2 0 012 2v14H7a2 2 0 01-2-2zM9 9h6M9 13h6',chat:'M4 5h16v11H10l-5 4v-4H4z',user:'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',list:'M4 6h16M4 12h16M4 18h10',ok:'M4 12l5 5L20 6',gear:'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',pin:'M12 21s7-6 7-11a7 7 0 00-14 0c0 5 7 11 7 11zM12 12a2 2 0 100-4 2 2 0 000 4z'};
KC.s.role=null;
KC.icon=n=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${I[n]}"/></svg>`;
KC.TABS=TABS;KC.ROLE=ROLE;
KC.panel=(id,p)=>{const role=Object.keys(TABS).find(r=>TABS[r].includes(id)),src=p.use&&KC.pages[p.use];
KC.page(id,{...p,panel:role,noAsk:role!=='farmer',text:p.text??src?.text,html(){const L=KC.s.L,x=X[L];KC.s.role=role;
const tab=k=>{const q=KC.pages[k],n=q.count?.()||0;return `<a href="#${k}"${k===id?' aria-current="page"':''}>${KC.icon(q.icon)}<span>${KC.esc(q.name[L])}</span>${n?`<b class="cnt">${n}</b>`:''}</a>`};
return `<div class="pan ${role}"><aside><p class="who"><b>${{farmer:{en:'Example farmer',ur:'مثال کا کسان'},expert:{en:'Example expert',ur:'مثال کا ماہر'},admin:{en:'Example administrator',ur:'مثال کا منتظم'}}[role][L]}</b><span>${ROLE[role][L]}</span></p><nav class="tabs" aria-label="${x.tabs}">${TABS[role].map(tab).join('')}</nav><p class="out"><a href="#home">${x.site}</a><a href="#sign-in">${x.out}</a></p></aside><div class="body"><div class="as"><span>${x.as}</span>${Object.keys(TABS).map(r=>`<a href="#${TABS[r][0]}"${r===role?' aria-current="true"':''}>${ROLE[r][L]}</a>`).join('')}</div>${src?src.html():p.html()}<p class="out2"><a class="o" href="#home">${x.site}</a><a class="o" href="#sign-in">${x.out}</a></p></div></div>`},
start(m){const c=m.querySelector('.tabs [aria-current]'),n=m.querySelector('.tabs');if(c)n.scrollLeft+=c.getBoundingClientRect().left-n.getBoundingClientRect().left-(n.clientWidth-c.clientWidth)/2;(src?.start??p.start)?.(m)}})};
})();
