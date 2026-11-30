/* CINEMA PLUS social discovery — batch 04
 * Uses only the public catalog endpoint; no writes to the database.
 */
(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const fallback="https://images.unsplash.com/photo-1489599849927-2ee91c9b7c2d?auto=format&fit=crop&w=400&q=75";
  const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let catalog=[];
  let selectedCountry="الكل";
  let selectedDecade="الكل";
  function poster(item){return /^https?:\/\//i.test(String(item?.poster||""))?item.poster:fallback;}
  function card(item){return '<a class="social-discovery-item" href="/title/'+encodeURIComponent(item.id)+'"><img loading="lazy" src="'+esc(poster(item))+'" alt="'+esc(item.title)+'"><strong>'+esc(item.title)+'</strong><small>★ '+Number(item.rating||0).toFixed(1)+' · '+esc(item.year||"—")+'</small></a>';}
  function paint(host,items,message){
    if(!host)return;
    host.innerHTML=items.length?items.slice(0,8).map(card).join(""):'<div class="discovery-message">'+esc(message)+'</div>';
  }
  function decadeOf(year){const value=Number.parseInt(year,10);return Number.isFinite(value)&&value>=1900?Math.floor(value/10)*10:null;}
  function renderCountries(){
    const host=$("countryExploreChips");
    if(!host)return;
    const countries=[...new Set(catalog.map(item=>String(item.country||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ar"));
    const options=["الكل",...countries].slice(0,16);
    if(!options.includes(selectedCountry))selectedCountry="الكل";
    host.innerHTML=options.map(country=>'<button type="button" class="social-filter-chip'+(country===selectedCountry?' active':'')+'" data-country="'+esc(country)+'">'+esc(country)+'</button>').join("");
    renderExplorer();
  }
  function renderDecades(){
    const host=$("decadeExploreChips");
    if(!host)return;
    const decades=[...new Set(catalog.map(item=>decadeOf(item.year)).filter(Boolean))].sort((a,b)=>b-a);
    const options=["الكل",...decades.map(year=>String(year)+"s")];
    host.innerHTML=options.map((decade,index)=>'<button type="button" class="social-filter-chip'+((index===0?selectedDecade=== "الكل":selectedDecade===decade)?' active':'')+'" data-decade="'+esc(decade)+'">'+(decade==="الكل"?"كل السنوات":esc(decade))+'</button>').join("");
    renderExplorer();
  }
  function renderExplorer(){
    const byCountry=catalog.filter(item=>selectedCountry==="الكل"||String(item.country||"").trim()===selectedCountry)
      .sort((a,b)=>Number(b.rating||0)-Number(a.rating||0));
    const byDecade=catalog.filter(item=>{
      const decade=decadeOf(item.year);
      return selectedDecade==="الكل"||String(decade)+"s"===selectedDecade;
    }).sort((a,b)=>Number(b.rating||0)-Number(a.rating||0));
    paint($("socialExploreResults"),byCountry,"مفيش أعمال مسجلة للبلد دي حاليًا.");
    paint($("decadeExploreResults"),byDecade,"مفيش أعمال مسجلة في العقد ده حاليًا.");
  }
  function fallbackCopy(text){
    const field=document.createElement("textarea");
    field.value=text;field.setAttribute("readonly","");field.style.position="fixed";field.style.opacity="0";
    document.body.appendChild(field);field.select();
    let copied=false;try{copied=document.execCommand("copy");}catch{}
    field.remove();return copied;
  }
  async function shareSelected(){
    const id=$("shareTitleSelect")?.value;
    const item=catalog.find(title=>String(title.id)===id);
    const status=$("shareTitleStatus");
    if(!item){if(status)status.textContent="اختار فيلم أو مسلسل الأول.";return;}
    const url=new URL("/title/"+encodeURIComponent(item.id),window.location.origin).href;
    const shareData={title:item.title,text:"اكتشف "+item.title+" على CINEMA PLUS",url};
    try{
      if(navigator.share){await navigator.share(shareData);if(status)status.textContent="تم فتح قائمة المشاركة.";}
      else{
        let copied=false;
        if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);copied=true;}
        else copied=fallbackCopy(url);
        if(status)status.textContent=copied?"تم نسخ رابط العمل. شاركه مع أصحابك!":"تعذر نسخ الرابط تلقائيًا. افتح صفحة العمل وانسخ الرابط من المتصفح.";
      }
    }catch(error){
      if(error?.name==="AbortError")return;
      if(status)status.textContent="المشاركة غير متاحة حاليًا على هذا المتصفح.";
    }
  }
  function init(){
    const root=$("socialDiscovery");if(!root)return;
    fetch("/api/titles?sort=rating",{headers:{Accept:"application/json"}})
      .then(response=>{if(!response.ok)throw new Error("تعذر تحميل مكتبة الأعمال.");return response.json();})
      .then(data=>{
        catalog=Array.isArray(data.titles)?data.titles.filter(item=>item&&item.id):[];
        if(!catalog.length)throw new Error("المكتبة لا تحتوي على أعمال متاحة حاليًا.");
        renderCountries();renderDecades();
        const select=$("shareTitleSelect");
        if(select)select.innerHTML='<option value="">اختار عملًا لمشاركته</option>'+catalog.slice().sort((a,b)=>String(a.title).localeCompare(String(b.title),"ar")).map(item=>'<option value="'+esc(item.id)+'">'+esc(item.title)+'</option>').join("");
      })
      .catch(error=>{
        ["socialExploreResults","shareTitleStatus"].forEach(id=>{if($(id))$(id).textContent=error.message;});
      });
    $("countryExploreChips")?.addEventListener("click",event=>{
      const button=event.target.closest("[data-country]");if(!button)return;
      selectedCountry=button.dataset.country;renderCountries();
    });
    $("decadeExploreChips")?.addEventListener("click",event=>{
      const button=event.target.closest("[data-decade]");if(!button)return;
      selectedDecade=button.dataset.decade;renderDecades();
    });
    $("shareTitleButton")?.addEventListener("click",shareSelected);
  }
  init();
})();
