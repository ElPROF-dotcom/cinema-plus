/* CINEMA PLUS community night — batch 05
 * Client-side tools powered by the existing public catalog. No account or database writes.
 */
(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const fallback="https://images.unsplash.com/photo-1489599849927-2ee91c9b7c2d?auto=format&fit=crop&w=400&q=75";
  const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let titles=[];
  let playlist=[];
  function poster(item){return /^https?:\/\//i.test(String(item?.poster||""))?item.poster:fallback;}
  function titleCard(item){return '<a class="night-title-card" href="/title/'+encodeURIComponent(item.id)+'"><img loading="lazy" src="'+esc(poster(item))+'" alt="'+esc(item.title)+'"><span><strong>'+esc(item.title)+'</strong><small>★ '+Number(item.rating||0).toFixed(1)+' · '+esc(item.year||"—")+'</small></span></a>';}
  function categoryOf(item){return String(item.category||"").trim()||"أخرى";}
  function renderPlaylist(){
    const host=$("nightPlaylist"),share=$("nightShareList");
    if(!host)return;
    host.innerHTML=playlist.length?playlist.map((item,index)=>'<div class="night-list-item">'+titleCard(item)+'<button type="button" data-remove-night="'+esc(item.id)+'" aria-label="حذف '+esc(item.title)+' من القائمة">×</button></div>').join(""):'<p class="discovery-message">قائمتك لسه فاضية. أضف أول عمل تحب تشاركه.</p>';
    if(share)share.disabled=!playlist.length;
  }
  function addToPlaylist(){
    const id=$("nightTitleSelect")?.value;
    const item=titles.find(entry=>String(entry.id)===id);
    const status=$("nightListStatus");
    if(!item){if(status)status.textContent="اختار عملًا الأول.";return;}
    if(playlist.some(entry=>String(entry.id)===id)){if(status)status.textContent="العمل ده موجود بالفعل في قائمتك.";return;}
    if(playlist.length>=5){if(status)status.textContent="القائمة وصلت للحد الأقصى: 5 أعمال.";return;}
    playlist.push(item);renderPlaylist();
    if(status)status.textContent="اتضاف "+item.title+" للقائمة.";
  }
  function sharePlaylist(){
    const status=$("nightListStatus");
    if(!playlist.length)return;
    const ids=playlist.map(item=>String(item.id)).join(",");
    const encoded=btoa(ids).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
    const url=window.location.origin+window.location.pathname+"#cp-night="+encoded;
    const data={title:"قائمة سهرتي على CINEMA PLUS",text:"دي قائمة الأعمال اللي اخترتها لسهرتنا 🍿",url};
    if(navigator.share){
      navigator.share(data).then(()=>{if(status)status.textContent="اتفتحت قائمة المشاركة."}).catch(error=>{if(error?.name!=="AbortError"&&status)status.textContent="تعذرت المشاركة من المتصفح. انسخ الرابط من شريط العنوان بعد فتحه."});
      return;
    }
    const field=document.createElement("textarea");field.value=url;field.setAttribute("readonly","");field.style.position="fixed";field.style.opacity="0";document.body.appendChild(field);field.select();
    let copied=false;try{copied=document.execCommand("copy")}catch{}field.remove();
    if(status)status.textContent=copied?"تم نسخ رابط قائمة السهرة. ابعته لصاحبك!":"انسخ الرابط من شريط العنوان لمشاركته.";
  }
  function readSharedPlaylist(){
    const match=window.location.hash.match(/^#cp-night=([A-Za-z0-9_-]+)$/);
    if(!match)return;
    try{
      const raw=match[1].replace(/-/g,"+").replace(/_/g,"/");
      const ids=atob(raw).split(",").filter(id=>/^\d+$/.test(id)).slice(0,5);
      const shared=ids.map(id=>titles.find(item=>String(item.id)===id)).filter(Boolean);
      if(!shared.length)return;
      const host=$("nightMatchResult");
      if(host)host.innerHTML='<div class="night-shared-list"><strong>🍿 قائمة سهرة اتشاركت معاك</strong><p>الأعمال المختارة:</p>'+shared.map(titleCard).join("")+'</div>';
      $("communityNight")?.scrollIntoView({behavior:"smooth",block:"start"});
    }catch(error){console.warn("Could not read shared CINEMA PLUS list",error);}
  }
  function renderCategoryGuide(){
    const counts=new Map();
    titles.forEach(item=>{const key=categoryOf(item);counts.set(key,(counts.get(key)||0)+1);});
    const host=$("nightCategoryGuide");
    if(!host)return;
    host.innerHTML=[...counts.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],"ar")).slice(0,18)
      .map(([category,count])=>'<button type="button" class="night-category-chip" data-night-category="'+esc(category)+'"><span>'+esc(category)+'</span><b>'+count+'</b></button>').join("");
  }
  function showCategory(category){
    const matches=titles.filter(item=>categoryOf(item)===category).sort((a,b)=>Number(b.rating||0)-Number(a.rating||0));
    const host=$("nightCategoryResults");
    if(host)host.innerHTML='<h4>'+esc(category)+' · '+matches.length+' عمل</h4>'+(matches.length?matches.slice(0,6).map(titleCard).join(""):'<p class="discovery-message">لا توجد أعمال في هذا التصنيف.</p>');
  }
  function renderPreferences(){
    const categories=[...new Set(titles.map(categoryOf))].sort((a,b)=>a.localeCompare(b,"ar"));
    ["nightTasteOne","nightTasteTwo"].forEach(id=>{
      const select=$(id);if(select)select.innerHTML='<option value="">اختار التصنيف</option>'+categories.map(category=>'<option value="'+esc(category)+'">'+esc(category)+'</option>').join("");
    });
  }
  function findSharedPick(){
    const one=$("nightTasteOne")?.value,two=$("nightTasteTwo")?.value,host=$("nightMatchResult");
    if(!host)return;
    if(!one||!two){host.innerHTML='<p class="discovery-message">اختاروا تصنيفًا لكل شخص الأول.</p>';return;}
    const pool=titles.filter(item=>categoryOf(item)===one||categoryOf(item)===two);
    if(!pool.length){host.innerHTML='<p class="discovery-message">مفيش أعمال مسجلة في التصنيفين دول حاليًا.</p>';return;}
    const ranked=pool.map(item=>({...item,_score:(categoryOf(item)===one?1:0)+(categoryOf(item)===two?1:0)}))
      .sort((a,b)=>b._score-a._score||Number(b.rating||0)-Number(a.rating||0));
    const bestScore=ranked[0]._score;
    const shortlist=ranked.filter(item=>item._score===bestScore).slice(0,8);
    const choice=shortlist[Math.floor(Math.random()*shortlist.length)];
    host.innerHTML='<div class="night-match-copy"><strong>اختيار السهرة المقترح 🎉</strong><p>اختيار من '+esc(one===two?one:one+" و"+two)+'، مع مراعاة ذوقكم الاتنين.</p></div>'+titleCard(choice);
  }
  function init(){
    const root=$("communityNight");if(!root)return;
    $("nightAddTitle")?.addEventListener("click",addToPlaylist);
    $("nightShareList")?.addEventListener("click",sharePlaylist);
    $("nightClearList")?.addEventListener("click",()=>{playlist=[];renderPlaylist();if($("nightListStatus"))$("nightListStatus").textContent="اتمسحت القائمة من جهازك.";});
    $("nightPlaylist")?.addEventListener("click",event=>{
      const button=event.target.closest("[data-remove-night]");if(!button)return;
      playlist=playlist.filter(item=>String(item.id)!==button.dataset.removeNight);renderPlaylist();
    });
    $("nightFindMatch")?.addEventListener("click",findSharedPick);
    $("nightCategoryGuide")?.addEventListener("click",event=>{
      const button=event.target.closest("[data-night-category]");if(button)showCategory(button.dataset.nightCategory);
    });
    fetch("/api/titles?sort=rating",{headers:{Accept:"application/json"}})
      .then(response=>{if(!response.ok)throw new Error("تعذر تحميل مكتبة الأعمال.");return response.json();})
      .then(data=>{
        titles=Array.isArray(data.titles)?data.titles.filter(item=>item&&item.id):[];
        if(!titles.length)throw new Error("المكتبة لا تحتوي على أعمال متاحة حاليًا.");
        const sorted=titles.slice().sort((a,b)=>String(a.title).localeCompare(String(b.title),"ar"));
        const select=$("nightTitleSelect");
        if(select)select.innerHTML='<option value="">اختار عملًا لإضافته</option>'+sorted.map(item=>'<option value="'+esc(item.id)+'">'+esc(item.title)+'</option>').join("");
        renderPreferences();renderCategoryGuide();readSharedPlaylist();
      })
      .catch(error=>["nightPlaylist","nightCategoryGuide","nightMatchResult"].forEach(id=>{if($(id))$(id).innerHTML='<p class="discovery-message">'+esc(error.message)+'</p>';}));
  }
  init();
})();
