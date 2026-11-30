const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
let token = localStorage.getItem("cp_token") || "";
let currentUser = null, activeKind = "", allTitles = [], authMode = "login", editingId = null;
const fallbackPoster = "https://images.unsplash.com/photo-1489599849927-2ee91c9b7c2d?auto=format&fit=crop&w=600&q=80";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function api(url, options={}) {
  const headers = {"Content-Type":"application/json", ...(options.headers||{})};
  if (token) headers.Authorization = "Bearer " + token;
  const r = await fetch(url,{...options,headers});
  const data = await r.json().catch(()=>({}));
  if (!r.ok) throw new Error(data.error || "حدث خطأ، حاول مرة أخرى.");
  return data;
}
function toast(msg){const t=$("#toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2600)}
function showModal(id){$("#"+id).classList.remove("hidden")}
function closeModals(){$$(".modal").forEach(m=>m.classList.add("hidden"))}
$$("[data-close]").forEach(x=>x.addEventListener("click",closeModals));
function card(t){return `<article class="movie-card" data-id="${t.id}">
 <div class="poster-wrap"><img loading="lazy" src="${esc(t.poster||fallbackPoster)}" onerror="this.src='${fallbackPoster}'" alt="${esc(t.title)}">
 <span class="rating">★ ${Number(t.rating||0).toFixed(1)}</span><span class="kind-tag">${t.kind==="movie"?"فيلم":"مسلسل"}</span>
 <button class="favorite-toggle" data-fav="${t.id}" aria-label="إضافة للمفضلة">♡</button></div>
 <div class="card-info"><h3>${esc(t.title)}</h3><p>${esc(t.category||"أخرى")} · ${esc(t.year||"—")} · ${esc(t.country||"")}</p></div></article>`}
function bindMovieCards(root){
  root.querySelectorAll(".movie-card").forEach(c=>c.addEventListener("click",e=>{
    if(e.target.closest("[data-fav]"))return;
    window.location.href="/title/"+encodeURIComponent(c.dataset.id);
  }));
  root.querySelectorAll("[data-fav]").forEach(b=>b.addEventListener("click",e=>{
    e.stopPropagation();
    toggleFavorite(b.dataset.fav,b);
  }));
}

let trendingHeroItems = [];
let trendingHeroIndex = 0;
let trendingHeroTimer = null;
let trendingHeroPaused = false;

function renderTrendingHero(items){
  const hero=$("#hero"), content=$("#trendingHeroContent"), backdrop=$("#trendingHeroBackdrop"), dots=$("#trendingHeroDots");
  if(!hero||!content||!backdrop||!dots)return;
  trendingHeroItems=(Array.isArray(items)?items:[]).filter(item=>item&&item.id);
  if(!trendingHeroItems.length){
    content.innerHTML='<span class="eyebrow"><i></i> CINEMA PLUS</span><h1>اكتشف عالم <em>السينما</em></h1><p>أحدث الأفلام والمسلسلات في مكان واحد.</p><div class="hero-buttons"><a class="primary" href="#catalog">تصفح المكتبة <b>←</b></a></div>';
    backdrop.removeAttribute("src");
    dots.innerHTML="";
    const counter=$("#trendingHeroCounter");
    if(counter)counter.textContent="لا توجد أفلام تريند حاليًا";
    return;
  }
  trendingHeroIndex=0;
  dots.innerHTML=trendingHeroItems.map((item,index)=>'<button type="button" class="hero-dot'+(index===0?' active':'')+'" data-hero-index="'+index+'" aria-label="عرض الفيلم '+(index+1)+'"></button>').join("");
  dots.querySelectorAll("[data-hero-index]").forEach(button=>button.addEventListener("click",()=>showTrendingHero(Number(button.dataset.heroIndex),true)));
  showTrendingHero(0,false);
  startTrendingHero();
}

function showTrendingHero(index,resetTimer=true){
  if(!trendingHeroItems.length)return;
  trendingHeroIndex=(index+trendingHeroItems.length)%trendingHeroItems.length;
  const item=trendingHeroItems[trendingHeroIndex];
  const content=$("#trendingHeroContent"), backdrop=$("#trendingHeroBackdrop"), dots=$("#trendingHeroDots"), counter=$("#trendingHeroCounter");
  if(!content||!backdrop||!dots)return;
  const image=item.backdrop||item.poster||"";
  backdrop.onerror=()=>{const poster=item.poster||"";if(poster&&poster!==backdrop.src&&/^https?:\/\//i.test(poster))backdrop.src=poster;};
  backdrop.src=/^https?:\/\//i.test(image)?image:"";
  backdrop.alt="";
  const title=item.title||"عمل مميز";
  const kind=item.kind==="series"?"مسلسل":"فيلم";
  const rating=Number(item.rating||0).toFixed(1);
  content.classList.remove("hero-content-enter");
  void content.offsetWidth;
  content.innerHTML=
    '<span class="eyebrow"><i></i> تريند CINEMA PLUS · '+kind+'</span>'+
    '<div class="hero-kicker">#'+String(trendingHeroIndex+1).padStart(2,"0")+' في الأكثر رواجًا</div>'+
    '<h1>'+esc(title)+'</h1>'+
    '<div class="hero-facts"><span class="hero-rating">★ '+rating+'</span>'+(item.year?'<span>'+esc(item.year)+'</span>':"")+'<span>'+kind+'</span></div>'+
    '<p>'+esc(item.description||"اكتشف تفاصيل العمل وأبطاله في CINEMA PLUS.")+'</p>'+
    '<div class="hero-buttons"><a class="primary" href="/title/'+encodeURIComponent(item.id)+'">التفاصيل الكاملة <b>←</b></a><a class="hero-secondary" href="#catalog">تصفح المكتبة</a></div>';
  content.classList.add("hero-content-enter");
  dots.querySelectorAll(".hero-dot").forEach((dot,i)=>{
    dot.classList.toggle("active",i===trendingHeroIndex);
    dot.setAttribute("aria-current",i===trendingHeroIndex?"true":"false");
  });
  if(counter)counter.textContent=String(trendingHeroIndex+1).padStart(2,"0")+" / "+String(trendingHeroItems.length).padStart(2,"0");
  if(resetTimer)startTrendingHero();
}

function stopTrendingHero(){
  if(trendingHeroTimer){clearInterval(trendingHeroTimer);trendingHeroTimer=null;}
}
function startTrendingHero(){
  stopTrendingHero();
  if(trendingHeroPaused||trendingHeroItems.length<2)return;
  if(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  trendingHeroTimer=setInterval(()=>showTrendingHero(trendingHeroIndex+1,false),6500);
}
function initTrendingHeroControls(){
  const hero=$("#hero");
  if(!hero||hero.dataset.controlsReady)return;
  hero.dataset.controlsReady="true";
  $("#trendingHeroPrev")?.addEventListener("click",()=>showTrendingHero(trendingHeroIndex-1,true));
  $("#trendingHeroNext")?.addEventListener("click",()=>showTrendingHero(trendingHeroIndex+1,true));
  $("#trendingHeroPause")?.addEventListener("click",()=>{
    trendingHeroPaused=!trendingHeroPaused;
    const button=$("#trendingHeroPause");
    if(button){button.textContent=trendingHeroPaused?"▶":"Ⅱ";button.setAttribute("aria-label",trendingHeroPaused?"تشغيل التبديل التلقائي":"إيقاف التبديل التلقائي");}
    if(trendingHeroPaused)stopTrendingHero();else startTrendingHero();
  });
  hero.addEventListener("mouseenter",stopTrendingHero);
  hero.addEventListener("mouseleave",startTrendingHero);
  document.addEventListener("visibilitychange",()=>document.hidden?stopTrendingHero():startTrendingHero());
}

async function loadDiscovery(){
  const shelves=[
    ["trending_movies","trendingMoviesSection","trendingMoviesGrid"],
    ["latest_movies","latestMoviesSection","latestMoviesGrid"],
    ["trending_series","trendingSeriesSection","trendingSeriesGrid"],
    ["latest_series","latestSeriesSection","latestSeriesGrid"]
  ];
  try{
    const {groups}=await api("/api/discovery");
    renderTrendingHero(groups?.trending_movies||[]);
    for(const [key,sectionId,gridId] of shelves){
      const section=document.getElementById(sectionId);
      const grid=document.getElementById(gridId);
      const titles=Array.isArray(groups?.[key])?groups[key]:[];
      if(!section||!grid)continue;
      grid.innerHTML=titles.map(card).join("");
      section.classList.toggle("hidden",titles.length===0);
      bindMovieCards(grid);
    }
  }catch(error){
    shelves.forEach(([,sectionId])=>document.getElementById(sectionId)?.classList.add("hidden"));
    console.warn("Homepage discovery unavailable:",error.message);
  }
}

let exploreLibraryTitles = [];
function countryTokens(value){
  return String(value||"").split(/[،,|/]/).map(item=>item.trim()).filter(Boolean);
}
function renderCountryExplore(){
  const selected=$("#worldCountry")?.value||"";
  const titles=exploreLibraryTitles.filter(item=>!selected||countryTokens(item.country).includes(selected));
  const grid=$("#worldCinemaGrid");
  if(!grid)return;
  grid.innerHTML=titles.map(card).join("");
  $("#worldCinemaCount").textContent="("+titles.length+" عمل من المكتبة)";
  $("#worldCinemaEmpty").classList.toggle("hidden",titles.length>0);
  bindMovieCards(grid);
}
function renderDecadeExplore(){
  const selected=$("#timeDecade")?.value||"";
  const titles=exploreLibraryTitles.filter(item=>{
    const year=Number(item.year);
    return !selected||(Number.isInteger(year)&&Math.floor(year/10)*10===Number(selected));
  });
  const grid=$("#timeTravelGrid");
  if(!grid)return;
  grid.innerHTML=titles.map(card).join("");
  $("#timeTravelCount").textContent="("+titles.length+" عمل من المكتبة)";
  $("#timeTravelEmpty").classList.toggle("hidden",titles.length>0);
  bindMovieCards(grid);
}
async function loadExploreLibrary(){
  try{
    const {titles}=await api("/api/titles?sort=new");
    exploreLibraryTitles=Array.isArray(titles)?titles:[];
    const countries=[...new Set(exploreLibraryTitles.flatMap(item=>countryTokens(item.country)))].sort((a,b)=>a.localeCompare(b,"ar"));
    $("#worldCountry").innerHTML='<option value="">كل دول الإنتاج</option>'+countries.map(country=>{let label=country;try{if(/^[A-Z]{2}$/.test(country))label=new Intl.DisplayNames(["ar"],{type:"region"}).of(country)||country}catch{}return '<option value="'+esc(country)+'">'+esc(label)+'</option>'}).join("");
    const decades=[...new Set(exploreLibraryTitles.map(item=>Number(item.year)).filter(year=>Number.isInteger(year)&&year>=1900&&year<=2100).map(year=>Math.floor(year/10)*10))].sort((a,b)=>b-a);
    $("#timeDecade").innerHTML='<option value="">كل العقود المتاحة</option>'+decades.map(decade=>'<option value="'+decade+'">'+(decade===2000?"الألفينات":decade===2010?"العقد الثاني من الألفينات":decade===2020?"العقد الحالي":decade===1970?"السبعينيات":decade===1980?"الثمانينيات":decade===1990?"التسعينيات":decade+"s")+' ('+decade+'–'+(decade+9)+')</option>').join("");
    renderCountryExplore();
    renderDecadeExplore();
  }catch(error){
    $("#worldCinemaGrid").innerHTML='<p class="empty">تعذر تحميل أعمال المكتبة حاليًا.</p>';
    $("#timeTravelGrid").innerHTML='<p class="empty">تعذر تحميل أعمال المكتبة حاليًا.</p>';
    console.warn("Explore library unavailable:",error.message);
  }
}
$("#worldCountry")?.addEventListener("change",renderCountryExplore);
$("#timeDecade")?.addEventListener("change",renderDecadeExplore);

async function shareTitleLink(title){
  const url=new URL("/title/"+encodeURIComponent(title.id),location.origin).href;
  const shareData={title:(title.title||"CINEMA PLUS")+" | CINEMA PLUS",text:"شوف تفاصيل "+(title.title||"هذا العمل")+" على CINEMA PLUS",url};
  try{
    if(navigator.share){await navigator.share(shareData);toast("تم فتح قائمة المشاركة");return;}
    if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);toast("تم نسخ رابط العمل");return;}
    const field=document.createElement("textarea");field.value=url;field.setAttribute("readonly","");field.style.position="fixed";field.style.opacity="0";document.body.appendChild(field);field.select();
    const copied=document.execCommand("copy");field.remove();toast(copied?"تم نسخ رابط العمل":"تعذر نسخ الرابط؛ انسخه من شريط العنوان");
  }catch(error){
    if(error.name!=="AbortError")toast("تعذرت المشاركة الآن؛ يمكنك نسخ رابط الصفحة من شريط العنوان");
  }
}

async function loadCategories(){try{const {categories}=await api("/api/categories");$("#category").innerHTML='<option value="">كل التصنيفات</option>'+categories.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join("")}catch{}}
let titlesRequestId=0;
async function loadTitles(){
  const requestId=++titlesRequestId;
  const q=$("#search").value.trim(), category=$("#category").value, sort=$("#sort").value;
  const p=new URLSearchParams({q,sort});if(activeKind)p.set("kind",activeKind);if(category)p.set("category",category);
  $("#grid").innerHTML='<div class="loading">جاري تحميل المحتوى...</div>';
  try{
    const {titles}=await api("/api/titles?"+p.toString());
    if(requestId!==titlesRequestId)return;
    allTitles=titles;
    $("#grid").innerHTML=titles.map(card).join("");$("#empty").classList.toggle("hidden",titles.length>0);
    if(!titles.length)$("#grid").innerHTML="";
    bindMovieCards($("#grid"));
  }catch(e){
    if(requestId!==titlesRequestId)return;
    $("#grid").innerHTML=`<p class="empty">${esc(e.message)}</p>`;
  }
}
function openDetail(id){window.location.href="/title/"+encodeURIComponent(id);}
async function loadOfficialProviders(id){
 const host=$("#officialProvidersContent");if(!host)return;
 try{
  const data=await api("/api/titles/"+encodeURIComponent(id)+"/watch-providers");
  const regions=Array.isArray(data.regions)?data.regions:[];
  const groups=[
   ["flatrate","اشتراك"],
   ["free","مجاني"],
   ["ads","مجاني بإعلانات"],
   ["rent","استئجار"],
   ["buy","شراء"]
  ];
  const regionName=code=>{
   try{return new Intl.DisplayNames(["ar"],{type:"region"}).of(code)||code}catch{return code}
  };
  const renderRegion=region=>{
   const safeLink=typeof region.link==="string"&&/^https:\/\//i.test(region.link)?region.link:"";
   const providerSections=groups.map(([key,label])=>{
    const items=Array.isArray(region.providers?.[key])?region.providers[key]:[];
    if(!items.length)return "";
    return '<section class="provider-group"><h4>'+label+'</h4><div class="provider-grid">'+items.map(p=>{
     const name=p.provider_name||"منصة مشاهدة";
     const logo=p.logo_path?"https://image.tmdb.org/t/p/w92"+p.logo_path:"";
     const content=(logo?'<img loading="lazy" src="'+esc(logo)+'" alt="">':'<span class="provider-logo-fallback">▶</span>')+'<span>'+esc(name)+'</span>';
     return safeLink
      ? '<a class="provider-item provider-item-link" href="'+esc(safeLink)+'" target="_blank" rel="noopener noreferrer" aria-label="عرض خيارات '+esc(name)+' لهذا العمل على JustWatch">'+content+'<span class="provider-open-mark" aria-hidden="true">↗</span></a>'
      : '<div class="provider-item">'+content+'</div>';
    }).join("")+'</div></section>';
   }).join("");
   return '<div class="provider-country"><h3>'+esc(regionName(region.region))+' <small>('+esc(region.region)+')</small></h3>'+providerSections+
    (safeLink?'<a class="provider-source-link" href="'+esc(safeLink)+'" target="_blank" rel="noopener noreferrer">عرض كل خيارات المشاهدة في '+esc(regionName(region.region))+' على JustWatch ↗</a>':'')+'</div>';
  };
  const egypt=regions.find(region=>region.region==="EG");
  const worldwide=regions.filter(region=>region.region!=="EG");
  host.innerHTML=(egypt?renderRegion(egypt):'<p class="provider-empty">'+esc(data.message||"لا توجد عروض مسجلة لهذا العمل في مصر ضمن البيانات المتاحة حاليًا.")+'</p>')+
   (worldwide.length?'<section class="provider-worldwide"><h3>المشاهدة عالميًا</h3>'+worldwide.map(renderRegion).join("")+'</section>':'')+
   '<p class="provider-attribution">بيانات التوفر مقدمة من JustWatch عبر TMDB. الضغط على أي منصة يفتح صفحة خيارات هذا العمل في الدولة على JustWatch؛ وقد لا يتوفر رابط تشغيل مباشر من مزود البيانات.</p>';
 }catch(error){
  host.innerHTML='<p class="provider-empty">تعذر تحميل منصات المشاهدة الآن. جرّب مرة أخرى لاحقًا.</p>';
 }
}

async function renderStandaloneDetail(id){
 document.body.classList.add("standalone-title-page");
 const host=$("#standaloneDetail");host.classList.remove("hidden");host.innerHTML='<div class="loading">جاري تحميل تفاصيل العمل...</div>';
 try{
  const data=await api("/api/titles/"+encodeURIComponent(id)),t=data.title;document.title=esc(t.title)+" | CINEMA PLUS";
  const wikipediaUrl=name=>"https://ar.wikipedia.org/w/index.php?search="+encodeURIComponent(name);
  const people=items=>{if(!Array.isArray(items)||!items.length)return '<span class="credit-empty">غير متوفر حاليًا</span>';return items.map(person=>{
   const name=typeof person==="string"?person:(person.name||""),role=typeof person==="string"?"":(person.character||""),profile=typeof person==="string"?"":(person.profile||"");
   const image=profile?'<img class="credit-avatar" loading="lazy" src="'+esc(profile)+'" alt="">':"";
   const profileLink='<a class="credit-wikipedia-link" href="'+esc(wikipediaUrl(name))+'" target="_blank" rel="noopener noreferrer" title="ابحث عن '+esc(name)+' في ويكيبيديا">'+esc(name)+' <span aria-hidden="true">↗</span></a>';
   return '<span class="credit-person">'+image+'<span class="credit-person-info">'+profileLink+(role?' <small>— '+esc(role)+'</small>':"")+'</span></span>';
  }).join("");};
  const credit=(label,items)=>'<div class="credit-row"><strong>'+label+'</strong><div>'+people(items)+'</div></div>';
  const embedUrl=(raw)=>{try{const u=new URL(raw);const host=u.hostname.toLowerCase().startsWith("www.")?u.hostname.toLowerCase().slice(4):u.hostname.toLowerCase();let id="";if(host==="youtu.be")id=u.pathname.split("/").filter(Boolean)[0]||"";else if(host==="youtube.com"||host==="m.youtube.com"){if(u.pathname==="/watch")id=u.searchParams.get("v")||"";else if(u.pathname.startsWith("/embed/"))id=u.pathname.split("/")[2]||"";}if(id.length>=6&&id.length<=20&&/^[A-Za-z0-9_-]+$/.test(id))return "https://www.youtube-nocookie.com/embed/"+id;if(host==="vimeo.com"||host==="player.vimeo.com"){id=u.pathname.split("/").filter(Boolean).pop()||"";if(/^[0-9]{5,15}$/.test(id))return "https://player.vimeo.com/video/"+id;}if(host==="dai.ly"||host==="dailymotion.com"||host==="m.dailymotion.com"){id=u.pathname.split("/").filter(Boolean).pop()||"";id=id.replace(/^video/,"").split("_")[0];if(id.length>=5&&id.length<=20&&/^[A-Za-z0-9]+$/.test(id))return "https://www.dailymotion.com/embed/video/"+id;}}catch{}return "";};
  const servers=(items,legacy,label,withPlayer=false)=>{let list=Array.isArray(items)?items.slice():[];if(!list.length&&legacy)list.push({name:label,url:legacy});const valid=list.map((item,index)=>({name:typeof item==="string"?label+" "+(index+1):(item.name||label+" "+(index+1)),url:typeof item==="string"?item:(item.url||"")})).filter(item=>item.url.startsWith("https://")||item.url.startsWith("http://"));if(!valid.length)return '<p class="server-empty">لا توجد روابط '+label+' مضافة حاليًا.</p>';const player=withPlayer?valid.map(item=>({item,src:embedUrl(item.url)})).find(x=>x.src):null;const playerHtml=player?'<div class="licensed-player"><div class="player-heading">مشغّل المحتوى المرخّص <span>تشغيل مضمّن</span></div><div class="player-frame"><iframe src="'+esc(player.src)+'" title="مشغل '+esc(player.item.name)+'" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div></div>':"";const links=valid.map(item=>'<a class="primary server-link" target="_blank" rel="noopener noreferrer" href="'+esc(item.url)+'">'+esc(item.name)+' <span>↗</span></a>').join("");return playerHtml+links;};
  const companies=Array.isArray(t.production_companies)?t.production_companies:[],poster=esc(t.poster||fallbackPoster),backdrop=esc(t.backdrop||t.poster||fallbackPoster);
  const stats=(t.runtime?'<span>المدة: '+esc(t.runtime)+' دقيقة</span>':"")+(t.seasons_count?'<span>المواسم: '+esc(t.seasons_count)+'</span>':"")+(t.episodes_count?'<span>الحلقات: '+esc(t.episodes_count)+'</span>':"");
  host.innerHTML='<a class="detail-back" href="/#catalog">← العودة للمكتبة</a>'+
   '<section class="standalone-hero" style="background-image:linear-gradient(90deg,#090b10 5%,#090b10e8 48%,#090b1060),url(&quot;'+backdrop+'&quot;)">'+
   '<div class="standalone-hero-inner"><img class="standalone-poster" src="'+poster+'" alt="'+esc(t.title)+'"><div class="standalone-heading">'+
   '<span class="eyebrow">'+(t.kind==="movie"?"فيلم":"مسلسل")+' · CINEMA PLUS</span><h1>'+esc(t.title)+'</h1><p class="original-title">'+esc(t.original_title||"")+'</p>'+
   '<div class="standalone-meta"><span class="score">★ '+Number(t.rating||0).toFixed(1)+' / 10</span><span>'+esc(t.year||"—")+'</span><span>'+esc(t.country||"")+'</span><span>'+esc(t.category||"")+'</span></div>'+
   '<div class="standalone-stats">'+stats+'</div><p class="standalone-overview">'+esc(t.description||"لا يوجد وصف متاح حاليًا.")+'</p><div class="detail-action-row"><button class="primary" id="detailFav">♡ أضف إلى قائمتي</button><button class="outline" id="shareTitleBtn" type="button">📣 رشّح لصاحبك</button></div></div></div></section>'+
   '<div class="standalone-content"><section class="credits-panel"><h2>طاقم العمل</h2>'+credit("أبطال العمل",t.cast_members)+credit("الإخراج",t.directors)+credit("التأليف والسيناريو",t.writers)+credit("الإنتاج",t.producers)+credit("شركات الإنتاج",companies)+'</section>'+
   '<div class="server-panels"><section class="watch-panel official-providers-panel"><h2>متاح للمشاهدة في مصر</h2><p class="provider-region">البلد: مصر</p><div id="officialProvidersContent" aria-live="polite"><p class="provider-empty">جاري البحث عن منصات المشاهدة...</p></div></section><section class="watch-panel"><h2>المشاهدة والمنصات الرسمية</h2><div class="watch-server-list">'+servers(t.watch_servers,t.watch_url,"المشاهدة",true)+'</div></section>'+
   '<section class="watch-panel"><h2>التحميل المصرّح به</h2><p class="server-disclaimer">تظهر هنا روابط التنزيل التي يضيفها مدير الموقع بإذن أصحاب الحقوق فقط.</p><div class="watch-server-list">'+servers(t.download_servers,t.download_url,"التحميل")+'</div></section></div></div>';
  loadOfficialProviders(id);$("#detailFav").onclick=()=>toggleFavorite(id,$("#detailFav"));$("#shareTitleBtn")?.addEventListener("click",()=>shareTitleLink(t));if(token)api("/api/history/"+id,{method:"POST"}).catch(()=>{});
 }catch(error){host.innerHTML='<div class="empty"><h2>تعذر تحميل العمل</h2><p>'+esc(error.message)+'</p><a class="primary" href="/#catalog">العودة للمكتبة</a></div>';}
}

async function toggleFavorite(id,button){
  if(!token){toast("سجّل الدخول لاستخدام قائمتك.");openAuth();return}
  try{const {favorite}=await api("/api/favorites/"+id,{method:"POST"});if(button)button.classList.toggle("on",favorite);toast(favorite?"تمت الإضافة إلى قائمتك":"تم الحذف من قائمتك")}catch(e){toast(e.message)}
}
function openAuth(){authMode="login";renderAuth();showModal("authModal")}
function renderAuth(){
  $("#authTitle").textContent=authMode==="login"?"أهلاً بعودتك":"أنشئ حسابك";
  $("#authSub").textContent=authMode==="login"?"سجّل دخولك لمتابعة قائمتك.":"انضم إلى CINEMA PLUS واحفظ اختياراتك.";
  $("#nameField").classList.toggle("hidden",authMode==="login");
  $("#authForm [name=password]").autocomplete=authMode==="login"?"current-password":"new-password";
  $("#authSubmit").textContent=authMode==="login"?"تسجيل الدخول":"إنشاء الحساب";
  $("#switchAuth").innerHTML=authMode==="login"?'ليس لديك حساب؟ <button>إنشاء حساب</button>':'لديك حساب بالفعل؟ <button>تسجيل الدخول</button>';
  $("#switchAuth button").onclick=()=>{authMode=authMode==="login"?"register":"login";renderAuth()};
  $("#authError").textContent="";
}
$("#emailMethod").onclick=()=>{ $("#emailMethod").classList.add("active");$("#phoneMethod").classList.remove("active");$("#emailAuthPanel").classList.remove("hidden");$("#phoneAuthPanel").classList.add("hidden");$("#authError").textContent="";};
$("#authForm").addEventListener("submit",async e=>{
  e.preventDefault();const fd=new FormData(e.currentTarget),body=Object.fromEntries(fd.entries());
  try{
    const data=await api("/api/auth/"+authMode,{method:"POST",body:JSON.stringify(body)});
    token=data.token;currentUser=data.user;localStorage.setItem("cp_token",token);closeModals();updateAccount();toast("أهلاً بك في CINEMA PLUS");loadMemberClub();
  }catch(err){$("#authError").textContent=err.message}
});
function updateAccount(){
  const b=$("#accountBtn");
  if(currentUser){b.textContent=currentUser.name.split(" ")[0];b.onclick=()=>{if(currentUser.role==="admin")openAdmin();else if(confirm("هل تريد تسجيل الخروج؟"))logout()};}
  else{b.textContent="دخول";b.onclick=openAuth}
}

async function openMemberClub(){
  if(!token){openAuth();return}
  $("#memberClub").scrollIntoView({behavior:"smooth",block:"start"});
  await loadMemberClub();
}
async function loadMemberClub(){
  try{
    const [profile,board,quiz]=await Promise.all([api("/api/club/profile"),api("/api/club/leaderboard"),api("/api/club/quiz")]);
    const p=profile.profile;
    $("#clubProfile").innerHTML=`<strong>👤 ${esc(p.name)}</strong><span>النقاط: <b>${p.points}</b></span><span>الإجابات الصحيحة: <b>${p.correct_answers}</b></span><span>اشتراكات السحب: <b>${p.draw_entries}</b></span><small>${esc(p.email)}</small>`;
    $("#clubLeaderboard").innerHTML=board.leaders.map((x,i)=>`<div class="club-rank"><span>${i+1}. ${esc(x.name)}</span><b>${x.points} نقطة</b></div>`).join("")||"لا يوجد ترتيب بعد.";
    if(quiz.attempted){$("#dailyQuiz").innerHTML=`<b>${quiz.result.is_correct?"إجابتك صحيحة!":"انتهت محاولة اليوم"}</b><p>${quiz.result.points_awarded} نقطة مكتسبة</p>`;}
    else $("#dailyQuiz").innerHTML=`<b>${esc(quiz.question)}</b><div class="quiz-options">${quiz.options.map(x=>`<button type="button" data-quiz-answer="${esc(x)}">${esc(x)}</button>`).join("")}</div><small>تحدي يوم ${esc(String(quiz.day).slice(0,10))}</small>`;
    $$("[data-quiz-answer]").forEach(b=>b.onclick=async()=>{ $$("#dailyQuiz button").forEach(x=>x.disabled=true);try{const r=await api("/api/club/quiz/answer",{method:"POST",body:JSON.stringify({answer:b.dataset.quizAnswer})});$("#dailyQuiz").innerHTML=`<b>${esc(r.message)}</b>`;await loadMemberClub()}catch(e){toast(e.message);await loadMemberClub()}});
  }catch(e){$("#clubProfile").textContent=e.message;$("#dailyQuiz").textContent=e.message}
}
$("#randomPick").onclick=async()=>{
  const box=$("#randomResult");box.textContent="بندورلك على اختيار مناسب...";
  try{const kind=$("#randomKind").value;const d=await api("/api/club/random"+(kind?"?kind="+kind:""));const t=d.title;box.innerHTML=`<a class="club-picked" href="/title/${Number(t.id)}"><img src="${esc(t.poster||fallbackPoster)}" alt=""><span><b>${esc(t.title)}</b><small>${esc(t.kind==="movie"?"فيلم":"مسلسل")} · ${esc(t.year||"—")} · ★ ${Number(t.rating||0).toFixed(1)}</small><em>افتح التفاصيل ←</em></span></a>`}catch(e){box.textContent=e.message}
};
$("#drawEnter").onclick=async()=>{try{const d=await api("/api/club/draw/enter",{method:"POST"});$("#drawStatus").textContent=d.message;await loadMemberClub()}catch(e){toast(e.message)}};
$("#clubRefresh").onclick=loadMemberClub;
function logout(){token="";currentUser=null;localStorage.removeItem("cp_token");updateAccount();toast("تم تسجيل الخروج")}
async function initUser(){if(!token){updateAccount();return}try{const d=await api("/api/me");currentUser=d.user;updateAccount();if(document.querySelector("#memberClub"))loadMemberClub()}catch{logout()}}
async function showFavorites(){
  if(!token){openAuth();return}
  try{const {titles}=await api("/api/favorites");$("#sectionTitle").innerHTML="قائمتي <em>المفضلة</em>";$("#grid").innerHTML=titles.map(card).join("");$("#empty").classList.toggle("hidden",titles.length>0);$("#catalog").scrollIntoView();$$(".movie-card").forEach(c=>c.onclick=()=>openDetail(c.dataset.id))}catch(e){toast(e.message)}
}
async function searchTMDB(event){
  event.preventDefault();
  const query=$("#tmdbQuery").value.trim();
  const kind=$("#tmdbKind").value;
  const results=$("#tmdbResults");
  $("#tmdbError").textContent="";
  if(query.length<2){$("#tmdbError").textContent="اكتب حرفين على الأقل.";return}
  results.innerHTML='<p class="loading">جاري البحث في TMDB...</p>';
  try{
    const data=await api("/api/admin/tmdb/search?q="+encodeURIComponent(query)+"&kind="+encodeURIComponent(kind));
    if(!data.results.length){results.innerHTML='<p class="empty">لم يتم العثور على نتائج.</p>';return}
    results.innerHTML=data.results.map(item=>`<article class="tmdb-result">
      <img src="${esc(item.poster||fallbackPoster)}" alt="">
      <div class="tmdb-result-info"><strong>${esc(item.title)}</strong>
      <small>${esc(item.year||"سنة غير محددة")} · ★ ${Number(item.rating||0).toFixed(1)}</small>
      <p>${esc(item.description||"لا يوجد وصف متاح.")}</p>
      <button class="primary" type="button" data-tmdb-import="${Number(item.tmdb_id)}" data-kind="${esc(item.kind)}">استيراد إلى الموقع</button></div>
    </article>`).join("");
    $$("[data-tmdb-import]").forEach(button=>button.addEventListener("click",async()=>{
      button.disabled=true;button.textContent="جاري الاستيراد...";
      try{
        const imported=await api("/api/admin/tmdb/import",{method:"POST",body:JSON.stringify({tmdb_id:Number(button.dataset.tmdbImport),kind:button.dataset.kind})});
        toast("تم استيراد "+imported.title+" بنجاح");
        button.textContent="تم الاستيراد";
        await loadAdminList();await loadTitles();await loadCategories();
      }catch(error){button.disabled=false;button.textContent="استيراد إلى الموقع";$("#tmdbError").textContent=error.message}
    }));
  }catch(error){results.innerHTML="";$("#tmdbError").textContent=error.message}
}
$("#tmdbSearchForm").addEventListener("submit",searchTMDB);

function updateBulkLists(){
  const kind=$("#tmdbBulkKind").value;
  const region=$("#tmdbBulkRegion").value;
  const list=$("#tmdbBulkList");
  let options;
  if(region!=="all"){
    options=[["popular","الأكثر شعبية"],["top_rated","الأعلى تقييماً"]];
  }else{
    options=kind==="movie"
      ? [["popular","الأكثر شعبية"],["top_rated","الأعلى تقييماً"],["now_playing","تعرض حالياً"],["upcoming","قادمة قريباً"]]
      : [["popular","الأكثر شعبية"],["top_rated","الأعلى تقييماً"],["on_the_air","تعرض حالياً"],["airing_today","تعرض اليوم"]];
  }
  list.innerHTML=options.map(([value,label])=>`<option value="${value}">${label}</option>`).join("");
}
$("#tmdbBulkKind").addEventListener("change",updateBulkLists);
$("#tmdbBulkRegion").addEventListener("change",updateBulkLists);
$("#tmdbBulkStart").addEventListener("click",async()=>{
  const button=$("#tmdbBulkStart");
  const status=$("#tmdbBulkStatus");
  const kind=$("#tmdbBulkKind").value;
  const region=$("#tmdbBulkRegion").value;
  const list=$("#tmdbBulkList").value;
  const pages=Number($("#tmdbBulkPages").value);
  button.disabled=true;
  let added=0, skipped=0, total=0;
  status.textContent="بدأ الاستيراد...";
  try{
    for(let page=1;page<=pages;page++){
      status.textContent=`جاري استيراد الصفحة ${page} من ${pages}...`;
      const result=await api("/api/admin/tmdb/import-page",{
        method:"POST",
        body:JSON.stringify({kind,region,list,page})
      });
      added+=result.imported;
      skipped+=result.skipped;
      total+=result.total;
      status.textContent=`تمت معالجة الصفحة ${page} من ${pages} — أُضيف ${added}، وتُخطّي ${skipped} مكرر.`;
    }
    await loadAdminList();
    await loadTitles();
    await loadCategories();
    toast(`اكتمل الاستيراد: تمت إضافة ${added} عمل`);
    status.textContent=`اكتمل! تمت إضافة ${added} من أصل ${total}، وتم تخطي ${skipped} (منها الأعمال الموجودة مسبقاً).`;
  }catch(error){
    status.textContent=`توقف الاستيراد بعد إضافة ${added} عمل. السبب: ${error.message}`;
  }finally{button.disabled=false;}
});

updateBulkLists();

// تحديث بيانات طاقم العمل للأعمال المستوردة بالفعل على دفعات صغيرة.
const creditsRefreshButton=$("#tmdbCreditsRefresh");
if(creditsRefreshButton){
  creditsRefreshButton.addEventListener("click",async()=>{
    if(!currentUser || currentUser.role!=="admin"){toast("هذه الخاصية للمدير فقط.");return}
    const status=$("#tmdbCreditsStatus");
    creditsRefreshButton.disabled=true;
    let afterId=0, updated=0, failed=0, batches=0;
    try{
      while(true){
        status.textContent=`جاري تحديث دفعة ${batches+1}... تم تحديث ${updated} عمل حتى الآن.`;
        const result=await api("/api/admin/tmdb/refresh-credits",{
          method:"POST",
          body:JSON.stringify({after_id:afterId,limit:10})
        });
        updated+=result.updated||0;
        failed+=result.failed||0;
        batches++;
        afterId=result.next_after_id||afterId;
        if(!result.has_more)break;
      }
      status.textContent=`اكتمل تحديث الطاقم: ${updated} عمل، وتعذر تحديث ${failed} عمل. افتح أي فيلم أو مسلسل لمراجعة البيانات.`;
      toast("انتهى تحديث بيانات طاقم العمل");
    }catch(error){
      status.textContent=`توقف التحديث بعد معالجة ${updated} عمل: ${error.message}`;
    }finally{
      creditsRefreshButton.disabled=false;
    }
  });
}


async function openAdmin(){
  if(!currentUser||currentUser.role!=="admin"){toast("هذه الخاصية للمدير فقط.");return}
  showModal("adminModal");$("#titleForm").reset();$("#titleForm [name=id]").value="";$("#tmdbQuery").value="";$("#tmdbResults").innerHTML="";$("#tmdbError").textContent="";editingId=null;await loadAdminList();
}
async function loadAdminList(){
  try{const {titles}=await api("/api/admin/titles");$("#adminList").innerHTML=titles.map(t=>`<div class="admin-row"><span>${esc(t.title)} <small>(${t.kind==="movie"?"فيلم":"مسلسل"})</small></span><span><button data-edit="${t.id}">تعديل</button> <button class="delete" data-delete="${t.id}">حذف</button></span></div>`).join("");
    $$("[data-edit]").forEach(b=>b.onclick=()=>editTitle(titles.find(t=>t.id===Number(b.dataset.edit))));
    $$("[data-delete]").forEach(b=>b.onclick=async()=>{if(confirm("تأكيد حذف هذا المحتوى؟")){await api("/api/admin/titles/"+b.dataset.delete,{method:"DELETE"});await loadAdminList();await loadTitles();toast("تم الحذف")}})
  }catch(e){$("#adminError").textContent=e.message}
}
function editTitle(t){
  const f=$("#titleForm");editingId=t.id;
  for(const [k,v] of Object.entries(t)){const el=f.elements[k];if(el){if(el.type==="checkbox")el.checked=!!v;else if(k==="watch_servers"||k==="download_servers")el.value=(Array.isArray(v)?v:[]).map(x=>(x.name||"سيرفر")+" | "+(x.url||"")).join("\n");else el.value=v??""}}
  f.scrollIntoView({behavior:"smooth",block:"start"});
}
$("#titleForm").addEventListener("submit",async e=>{
  e.preventDefault();const f=e.currentTarget,fd=new FormData(f),body=Object.fromEntries(fd.entries());body.featured=fd.has("featured");
  try{await api(editingId?"/api/admin/titles/"+editingId:"/api/admin/titles",{method:editingId?"PUT":"POST",body:JSON.stringify(body)});f.reset();editingId=null;f.elements.id.value="";await loadAdminList();await loadTitles();await loadCategories();toast("تم حفظ المحتوى بنجاح")}catch(err){$("#adminError").textContent=err.message}
});
$("#favoritesBtn").onclick=showFavorites;
$("#heroFeatured")?.addEventListener("click",()=>{activeKind="";$("#search").value="";loadTitles();$("#catalog").scrollIntoView()});
let searchDebounceTimer;
function submitCatalogSearch(){
  clearTimeout(searchDebounceTimer);
  loadTitles();
  $("#catalog")?.scrollIntoView({behavior:"smooth",block:"start"});
}
$("#search").addEventListener("input",()=>{
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer=setTimeout(()=>loadTitles(),250);
});
$("#search").addEventListener("keydown",event=>{
  if(event.key==="Enter"){event.preventDefault();submitCatalogSearch();}
});
$("#searchSubmit")?.addEventListener("click",submitCatalogSearch);
$("#category").addEventListener("change",loadTitles);$("#sort").addEventListener("change",loadTitles);
$$("[data-kind]").forEach(a=>a.addEventListener("click",()=>{activeKind=a.dataset.kind;$$("[data-kind]").forEach(x=>x.classList.toggle("active",x===a));$$(".chip").forEach(x=>x.classList.toggle("selected",x.dataset.filter===activeKind));loadTitles()}));
$$(".chip").forEach(b=>b.addEventListener("click",()=>{activeKind=b.dataset.filter;$$(".chip").forEach(x=>x.classList.toggle("selected",x===b));loadTitles()}));
initTrendingHeroControls();
$("#yearNow").textContent=new Date().getFullYear();
(async()=>{await initUser();const parts=location.pathname.split("/").filter(Boolean);const id=parts.length===2&&["title","movie"].includes(parts[0])?Number(parts[1]):0;if(Number.isSafeInteger(id)&&id>0){await renderStandaloneDetail(id);return;}await loadCategories();await Promise.all([loadTitles(),loadDiscovery(),loadExploreLibrary()]);})();
