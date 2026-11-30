/* CINEMA PLUS weekly challenge and personal journal — batch 06
 * Uses public catalog data and browser-local storage only. No server writes.
 */
(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const fallback="https://images.unsplash.com/photo-1489599849927-2ee91c9b7c2d?auto=format&fit=crop&w=400&q=75";
  const CHALLENGE_KEY="cp_weekly_challenge_v1";
  const JOURNAL_KEY="cp_personal_journal_v1";
  let titles=[];
  let challenge=[];
  let reviews=[];
  function poster(item){return /^https?:\/\//i.test(String(item?.poster||""))?item.poster:fallback;}
  function card(item){return '<a class="journal-title-card" href="/title/'+encodeURIComponent(item.id)+'"><img loading="lazy" src="'+esc(poster(item))+'" alt="'+esc(item.title)+'"><span><strong>'+esc(item.title)+'</strong><small>★ '+Number(item.rating||0).toFixed(1)+' · '+esc(item.year||"—")+'</small></span></a>';}
  function weekId(){
    const date=new Date(),utc=new Date(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()));
    const day=utc.getUTCDay()||7;utc.setUTCDate(utc.getUTCDate()+4-day);
    const yearStart=new Date(Date.UTC(utc.getUTCFullYear(),0,1));
    const week=Math.ceil((((utc-yearStart)/86400000)+1)/7);
    return utc.getUTCFullYear()+"-W"+String(week).padStart(2,"0");
  }
  function loadLocal(key,fallbackValue){
    try{const raw=localStorage.getItem(key);return raw?JSON.parse(raw):fallbackValue;}catch{return fallbackValue;}
  }
  function saveLocal(key,value){
    try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}
  }
  function makeChallenge(){
    const sorted=titles.slice().sort((a,b)=>Number(a.id)-Number(b.id));
    const specs=[
      {label:"اختار فيلمًا من المكتبة",hint:"خلي اختيارك المرة دي فيلمًا.",test:item=>item.kind==="movie"},
      {label:"جرّب حلقة من مسلسل",hint:"اكتشف مسلسلًا جديدًا.",test:item=>item.kind==="series"},
      {label:"شاهد عملًا مصريًا",hint:"رحلة صغيرة في السينما المصرية.",test:item=>String(item.country||"").includes("مصر")},
      {label:"ارجع لعمل من قبل 2000",hint:"اختار حكاية من زمن أقدم.",test:item=>Number(item.year)>0&&Number(item.year)<2000},
      {label:"اختار عملًا بتقييم 7.5 أو أعلى",hint:"جرّب عملًا من الأعمال الأعلى تقييمًا.",test:item=>Number(item.rating)>=7.5},
      {label:"اكتشف عملًا من 2010 أو أحدث",hint:"شوف حكاية من السنوات الحديثة.",test:item=>Number(item.year)>=2010},
      {label:"امنح تصنيفًا جديدًا فرصة",hint:"اختار عملًا من أي تصنيف تحبه أو لم تجربه.",test:item=>Boolean(String(item.category||"").trim())}
    ];
    const state=loadLocal(CHALLENGE_KEY,{});
    const current=state.week===weekId()&&Array.isArray(state.tasks)?state.tasks:null;
    challenge=specs.map((spec,index)=>{
      const matches=sorted.filter(spec.test);
      const candidates=matches.length?matches:sorted;
      const chosen=candidates.length?candidates[(index*7+new Date().getFullYear())%candidates.length]:null;
      return {id:String(index),label:spec.label,hint:spec.hint,title:chosen,done:Boolean(current?.[index]?.done)};
    });
    persistChallenge();
    renderChallenge();
  }
  function persistChallenge(){saveLocal(CHALLENGE_KEY,{week:weekId(),tasks:challenge.map(task=>({done:task.done}))});}
  function renderChallenge(){
    const host=$("weeklyChallengeTasks");if(!host)return;
    const completed=challenge.filter(task=>task.done).length;
    $("weeklyChallengeCount").textContent=completed+" من 7 مهام";
    $("weeklyChallengeBar").style.width=(completed/7*100)+"%";
    host.innerHTML=challenge.map(task=>'<article class="weekly-task'+(task.done?' is-done':'')+'"><label><input type="checkbox" data-challenge-task="'+task.id+'" '+(task.done?'checked':'')+'><span><strong>'+esc(task.label)+'</strong><small>'+esc(task.hint)+'</small></span></label>'+(task.title?card(task.title):'<small class="discovery-message">المكتبة لا تحتوي حاليًا على عمل مناسب للمهمة.</small>')+'</article>').join("");
  }
  function loadReviews(){
    const data=loadLocal(JOURNAL_KEY,[]);
    reviews=Array.isArray(data)?data.filter(item=>item&&item.id&&item.title).slice(0,30):[];
    renderReviews();
  }
  function renderReviews(){
    const host=$("journalSavedReviews");if(!host)return;
    host.innerHTML=reviews.length?reviews.map(review=>'<article class="journal-review"><div class="journal-review-head"><strong>'+esc(review.title)+'</strong><span>★ '+Number(review.rating||0)+'/5</span></div>'+(review.note?'<p>'+esc(review.note)+'</p>':'<p class="journal-empty-note">لم تضف ملاحظة.</p>')+'<div class="journal-review-actions"><button type="button" data-share-review="'+esc(review.id)+'">شارك رأيي ↗</button><button type="button" data-delete-review="'+esc(review.id)+'">حذف</button></div></article>').join(""):'<p class="discovery-message">لسه مفيش مراجعات محفوظة. أول رأي تكتبه هيظهر هنا.</p>';
  }
  function saveReview(){
    const id=$("journalTitleSelect")?.value;
    const item=titles.find(entry=>String(entry.id)===id);
    const status=$("journalStatus");
    if(!item){if(status)status.textContent="اختار العمل اللي عايز تكتب عنه.";return;}
    const note=String($("journalNote")?.value||"").trim().slice(0,300);
    reviews=reviews.filter(review=>String(review.id)!==id);
    reviews.unshift({id,title:item.title,rating:Number($("journalRating")?.value||5),note,updatedAt:new Date().toISOString()});
    reviews=reviews.slice(0,30);
    const saved=saveLocal(JOURNAL_KEY,reviews);
    if(status)status.textContent=saved?"اتحفظت مراجعتك على جهازك. تقدر تعدّلها بحفظ مراجعة جديدة لنفس العمل.":"المتصفح منع التخزين؛ راجع إعدادات مساحة التخزين وجرب تاني.";
    if(saved){$("journalNote").value="";renderReviews();}
  }
  async function shareReview(id){
    const review=reviews.find(item=>String(item.id)===id);if(!review)return;
    const url=new URL("/title/"+encodeURIComponent(review.id),window.location.origin).href;
    const text="رأيي في "+review.title+": "+("★".repeat(Math.max(1,Math.min(5,Number(review.rating)||1))))+"/5"+(review.note?"\n"+review.note:"")+"\n"+url;
    const status=$("journalStatus");
    try{
      if(navigator.share){await navigator.share({title:"مراجعتي على CINEMA PLUS",text,url});if(status)status.textContent="اتفتحت خيارات مشاركة مراجعتك.";}
      else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);if(status)status.textContent="تم نسخ مراجعتك ورابط العمل.";}
      else{
        const field=document.createElement("textarea");field.value=text;field.setAttribute("readonly","");field.style.position="fixed";field.style.opacity="0";document.body.appendChild(field);field.select();
        const copied=document.execCommand("copy");field.remove();if(status)status.textContent=copied?"تم نسخ المراجعة.":"تعذر النسخ تلقائيًا.";
      }
    }catch(error){if(error?.name!=="AbortError"&&status)status.textContent="تعذرت المشاركة من المتصفح حاليًا.";}
  }
  function init(){
    const root=$("cinemaJournal");if(!root)return;
    $("weeklyChallengeTasks")?.addEventListener("change",event=>{
      const input=event.target.closest("[data-challenge-task]");if(!input)return;
      const task=challenge.find(item=>item.id===input.dataset.challengeTask);if(!task)return;
      task.done=input.checked;persistChallenge();renderChallenge();
    });
    $("weeklyChallengeReset")?.addEventListener("click",()=>{challenge.forEach(task=>task.done=false);persistChallenge();renderChallenge();});
    $("journalSaveReview")?.addEventListener("click",saveReview);
    $("journalSavedReviews")?.addEventListener("click",event=>{
      const share=event.target.closest("[data-share-review]");
      if(share){shareReview(share.dataset.shareReview);return;}
      const remove=event.target.closest("[data-delete-review]");
      if(remove){reviews=reviews.filter(item=>String(item.id)!==remove.dataset.deleteReview);saveLocal(JOURNAL_KEY,reviews);renderReviews();if($("journalStatus"))$("journalStatus").textContent="اتحذفت المراجعة من جهازك.";}
    });
    fetch("/api/titles?sort=rating",{headers:{Accept:"application/json"}})
      .then(response=>{if(!response.ok)throw new Error("تعذر تحميل مكتبة الأعمال.");return response.json();})
      .then(data=>{
        titles=Array.isArray(data.titles)?data.titles.filter(item=>item&&item.id):[];
        if(!titles.length)throw new Error("المكتبة لا تحتوي على أعمال متاحة حاليًا.");
        const select=$("journalTitleSelect");
        if(select)select.innerHTML='<option value="">اختار عملًا لمراجعته</option>'+titles.slice().sort((a,b)=>String(a.title).localeCompare(String(b.title),"ar")).map(item=>'<option value="'+esc(item.id)+'">'+esc(item.title)+'</option>').join("");
        makeChallenge();
      })
      .catch(error=>{
        if($("weeklyChallengeTasks"))$("weeklyChallengeTasks").innerHTML='<p class="discovery-message">'+esc(error.message)+'</p>';
        if($("journalStatus"))$("journalStatus").textContent=error.message;
      });
    loadReviews();
  }
  init();
})();
