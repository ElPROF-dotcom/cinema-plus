/* CINEMA PLUS personal cinema features — batch 02
 * Reads existing authenticated favorites and watch-history endpoints only.
 * No schema, auth, or existing catalog changes.
 */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const token = () => localStorage.getItem("cp_token") || "";
  const fallback = "https://images.unsplash.com/photo-1489599849927-2ee91c9b7c2d?auto=format&fit=crop&w=300&q=75";
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let lastToken = "";

  async function request(path) {
    const current=token();
    if (!current) throw new Error("login");
    const response=await fetch(path,{headers:{Accept:"application/json",Authorization:"Bearer "+current}});
    const data=await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(response.status===401?"login":(data.error||"تعذر تحميل بيانات حسابك."));
    return data;
  }
  function empty(message) {
    return '<div class="personal-empty">'+esc(message)+'</div>';
  }
  function itemRow(title) {
    const poster=/^https?:\/\//i.test(String(title.poster||""))?title.poster:fallback;
    return '<a class="personal-item" href="/title/'+encodeURIComponent(title.id)+'">'+
      '<img loading="lazy" src="'+esc(poster)+'" alt="" onerror="this.src=\''+fallback+'\'">'+
      '<span><strong>'+esc(title.title)+'</strong><small>'+esc(title.kind==="series"?"مسلسل":"فيلم")+' · '+esc(title.year||"—")+'</small></span>'+
      '<span class="item-arrow" aria-hidden="true">←</span></a>';
  }
  function loginPrompt() {
    ["recentWatchItems","favoriteItems"].forEach(id=>{if($(id))$(id).innerHTML=empty("سجّل الدخول لعرض أعمالك هنا.");});
    if($("personalStats"))$("personalStats").innerHTML=empty("سجّل الدخول لعرض إحصائياتك السينمائية.");
    const button=$("personalLoginButton");
    if(button)button.hidden=false;
  }
  async function loadPersonal() {
    if (!token()) { lastToken="";loginPrompt();return; }
    const current=token();
    if(current===lastToken && $("personalHub")?.dataset.loaded==="true") return;
    lastToken=current;
    const loginButton=$("personalLoginButton");
    if(loginButton)loginButton.hidden=true;
    ["recentWatchItems","favoriteItems","personalStats"].forEach(id=>{if($(id))$(id).innerHTML=empty("جاري تحميل بياناتك...");});
    try {
      const [historyData,favoriteData]=await Promise.all([request("/api/history"),request("/api/favorites")]);
      if(current!==token())return;
      const history=Array.isArray(historyData.titles)?historyData.titles:[];
      const favorites=Array.isArray(favoriteData.titles)?favoriteData.titles:[];
      $("recentWatchItems").innerHTML=history.length?history.slice(0,5).map(itemRow).join(""):empty("لسه مفيش أعمال في سجل مشاهدتك. افتح صفحة أي عمل وأضفه لسجلّك.");
      $("favoriteItems").innerHTML=favorites.length?favorites.slice(0,5).map(itemRow).join(""):empty("قائمتك لسه فاضية. أضف الأعمال المفضلة من صفحاتها.");
      const kinds=new Set(history.map(item=>item.kind).filter(Boolean));
      const categories=new Set(history.map(item=>String(item.category||"").trim()).filter(Boolean));
      $("personalStats").innerHTML=
        '<div class="personal-stat"><strong>'+history.length+'</strong><span>أعمال في سجل المشاهدة</span></div>'+
        '<div class="personal-stat"><strong>'+favorites.length+'</strong><span>أعمال في قائمتي</span></div>'+
        '<div class="personal-stat"><strong>'+kinds.size+'</strong><span>أنواع محتوى شاهدتها</span></div>'+
        '<div class="personal-stat"><strong>'+categories.size+'</strong><span>تصنيفات مختلفة</span></div>';
      $("personalHub").dataset.loaded="true";
    } catch(error) {
      if(error.message==="login"){lastToken="";loginPrompt();return;}
      ["recentWatchItems","favoriteItems","personalStats"].forEach(id=>{if($(id))$(id).innerHTML=empty(error.message);});
    }
  }
  $("personalLoginButton")?.addEventListener("click",()=>$("accountBtn")?.click());
  $("personalRefreshButton")?.addEventListener("click",()=>{lastToken="";if($("personalHub"))$("personalHub").dataset.loaded="false";loadPersonal();});
  const account=$("accountBtn");
  if(account && typeof MutationObserver!=="undefined") {
    new MutationObserver(()=>{if(token()!==lastToken){if($("personalHub"))$("personalHub").dataset.loaded="false";loadPersonal();}}).observe(account,{childList:true,characterData:true,subtree:true});
  }
  window.addEventListener("storage",event=>{if(event.key==="cp_token"){lastToken="";loadPersonal();}});
  loadPersonal();
})();
