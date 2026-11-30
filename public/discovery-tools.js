/* CINEMA PLUS discovery tools — batch 03
 * Reads the public titles endpoint; does not mutate catalog records or account data.
 */
(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const fallback="https://images.unsplash.com/photo-1489599849927-2ee91c9b7c2d?auto=format&fit=crop&w=400&q=75";
  const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let titles=[];
  const moods=[
    {label:"أكشن",keys:["أكشن","action"]},
    {label:"كوميديا",keys:["كوميديا","comedy"]},
    {label:"رعب",keys:["رعب","horror"]},
    {label:"دراما",keys:["دراما","drama"]},
    {label:"رومانسي",keys:["رومانسي","رومانسية","romance"]},
    {label:"خيال علمي",keys:["خيال علمي","science fiction","sci-fi"]}
  ];
  function categoryText(item){return String(item.category||"").toLocaleLowerCase("ar");}
  function matchesMood(item,mood){const category=categoryText(item);return mood.keys.some(key=>category.includes(key.toLocaleLowerCase("ar")));}
  function poster(item){return /^https?:\/\//i.test(String(item?.poster||""))?item.poster:fallback;}
  function card(item){return '<a class="discovery-result" href="/title/'+encodeURIComponent(item.id)+'"><img loading="lazy" src="'+esc(poster(item))+'" alt="'+esc(item.title)+'"><strong>'+esc(item.title)+'</strong><small>★ '+Number(item.rating||0).toFixed(1)+' · '+esc(item.year||"—")+'</small></a>';}
  function showResults(host,items,emptyText){
    if(!host)return;
    host.innerHTML=items.length?items.slice(0,8).map(card).join(""):'<div class="discovery-message">'+esc(emptyText)+'</div>';
  }
  function renderMood(moodIndex){
    const mood=moods[moodIndex];
    document.querySelectorAll("[data-mood-index]").forEach(button=>button.classList.toggle("active",Number(button.dataset.moodIndex)===moodIndex));
    const matches=titles.filter(item=>matchesMood(item,mood)).sort((a,b)=>Number(b.rating||0)-Number(a.rating||0));
    showResults($("moodResults"),matches,"لسه مفيش أعمال مسجلة بتصنيف "+mood.label+" في المكتبة.");
  }
  function renderCollections(collectionIndex=0){
    document.querySelectorAll("[data-collection-index]").forEach(button=>button.classList.toggle("active",Number(button.dataset.collectionIndex)===collectionIndex));
    const collections=[
      {label:"الأعلى تقييمًا",filter:items=>items},
      {label:"أفلام السهرة",filter:items=>items.filter(item=>item.kind==="movie")},
      {label:"مسلسلات تستحق المتابعة",filter:items=>items.filter(item=>item.kind==="series")},
      {label:"أعمال تستحق الاكتشاف",filter:items=>items.filter(item=>Number(item.rating||0)>=7)}
    ];
    const chosen=collections[collectionIndex]||collections[0];
    const results=chosen.filter(titles).sort((a,b)=>Number(b.rating||0)-Number(a.rating||0));
    showResults($("collectionResults"),results,"لا توجد أعمال كافية في هذه القائمة حاليًا.");
  }
  function compareItem(item){
    return '<div class="compare-side"><img src="'+esc(poster(item))+'" alt="'+esc(item.title)+'">'+
      '<strong>'+esc(item.title)+'</strong><p class="compare-rating">★ '+Number(item.rating||0).toFixed(1)+' / 10</p>'+
      '<p>'+esc(item.kind==="series"?"مسلسل":"فيلم")+' · '+esc(item.year||"غير محدد")+'</p>'+
      '<p>'+esc(item.category||"تصنيف غير محدد")+'</p></div>';
  }
  function renderCompare(){
    const left=$("compareFirst")?.value,right=$("compareSecond")?.value,host=$("compareResults");
    if(!host)return;
    if(!left||!right){host.innerHTML='<div class="discovery-message">اختار عملين علشان تشوف المقارنة.</div>';return;}
    if(left===right){host.innerHTML='<div class="discovery-message">اختار عملين مختلفين للمقارنة.</div>';return;}
    const a=titles.find(item=>String(item.id)===left),b=titles.find(item=>String(item.id)===right);
    if(!a||!b){host.innerHTML='<div class="discovery-message">تعذر العثور على العملين.</div>';return;}
    host.innerHTML=compareItem(a)+compareItem(b);
  }
  function init(){
    const root=$("discoveryTools");
    if(!root)return;
    const moodsHost=$("moodChips"),collectionsHost=$("collectionChips");
    if(moodsHost)moodsHost.innerHTML=moods.map((mood,index)=>'<button type="button" class="mood-chip'+(index===0?' active':'')+'" data-mood-index="'+index+'">'+esc(mood.label)+'</button>').join("");
    const collectionLabels=["الأعلى تقييمًا","أفلام السهرة","مسلسلات تستحق المتابعة","أعمال تستحق الاكتشاف"];
    if(collectionsHost)collectionsHost.innerHTML=collectionLabels.map((label,index)=>'<button type="button" class="collection-chip'+(index===0?' active':'')+'" data-collection-index="'+index+'">'+esc(label)+'</button>').join("");
    fetch("/api/titles?sort=rating",{headers:{Accept:"application/json"}})
      .then(response=>{if(!response.ok)throw new Error("تعذر تحميل المكتبة");return response.json();})
      .then(data=>{
        titles=Array.isArray(data.titles)?data.titles.filter(item=>item&&item.id):[];
        if(!titles.length)throw new Error("مكتبة الأفلام غير متاحة حاليًا.");
        const options=titles.slice().sort((a,b)=>String(a.title).localeCompare(String(b.title),"ar")).map(item=>'<option value="'+esc(item.id)+'">'+esc(item.title)+'</option>').join("");
        $("compareFirst").innerHTML='<option value="">اختار العمل الأول</option>'+options;
        $("compareSecond").innerHTML='<option value="">اختار العمل الثاني</option>'+options;
        renderMood(0);renderCollections(0);renderCompare();
      })
      .catch(error=>{
        ["moodResults","collectionResults","compareResults"].forEach(id=>{if($(id))$(id).innerHTML='<div class="discovery-message">'+esc(error.message)+'</div>';});
      });
    moodsHost?.addEventListener("click",event=>{const button=event.target.closest("[data-mood-index]");if(button)renderMood(Number(button.dataset.moodIndex));});
    collectionsHost?.addEventListener("click",event=>{const button=event.target.closest("[data-collection-index]");if(button)renderCollections(Number(button.dataset.collectionIndex));});
    $("compareFirst")?.addEventListener("change",renderCompare);
    $("compareSecond")?.addEventListener("change",renderCompare);
  }
  init();
})();
