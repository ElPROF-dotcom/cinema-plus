/* CINEMA PLUS interactive features — batch 01
 * Uses the existing public titles API. No database schema or existing app flow is changed.
 */
(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const safeText = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[char]));
  const todayKey = () => new Date().toISOString().slice(0,10);
  const fallbackPoster = "https://images.unsplash.com/photo-1489599849927-2ee91c9b7c2d?auto=format&fit=crop&w=500&q=80";
  let library = [];
  let quizAnswerId = null;
  let quizAnswered = false;
  let quizScore = Number(localStorage.getItem("cp_quiz_score") || 0);

  function shuffled(items) {
    const copy = [...items];
    for (let i=copy.length-1;i>0;i--) {
      const j=Math.floor(Math.random()*(i+1));
      [copy[i],copy[j]]=[copy[j],copy[i]];
    }
    return copy;
  }
  function posterOf(title) {
    const value = String(title?.poster || "");
    return /^https?:\/\//i.test(value) ? value : fallbackPoster;
  }
  function openTitle(title) {
    if (title?.id) window.location.href = "/title/" + encodeURIComponent(title.id);
  }
  function setFeedback(id, message, kind="") {
    const node=byId(id);
    if (!node) return;
    node.textContent=message;
    node.className="feature-feedback"+(kind?" "+kind:"");
  }

  function renderPicker() {
    const result=byId("pickerResult");
    const button=byId("pickMovieButton");
    if (!result || !button) return;
    button.disabled=library.length===0;
    if (!library.length) {
      result.innerHTML='<p>لم نتمكن من تحميل المكتبة الآن. حدّث الصفحة وحاول مرة أخرى.</p>';
      return;
    }
    const item=library[Math.floor(Math.random()*library.length)];
    result.innerHTML='<img src="'+safeText(posterOf(item))+'" alt="'+safeText(item.title)+'" loading="lazy">'+
      '<div><strong>'+safeText(item.title)+'</strong>'+
      '<small>'+safeText(item.kind==="series"?"مسلسل":"فيلم")+' · '+safeText(item.year||"سنة غير محددة")+' · ★ '+Number(item.rating||0).toFixed(1)+'</small>'+
      '<a href="/title/'+encodeURIComponent(item.id)+'">اعرف التفاصيل ←</a></div>';
  }

  function buildQuiz() {
    const available=library.filter(item=>item.poster);
    if (available.length<4) {
      setFeedback("quizFeedback","نحتاج إلى 4 أعمال على الأقل بصور بوستر لبدء التحدي.");
      return;
    }
    const answer=shuffled(available)[0];
    const choices=[answer,...shuffled(available.filter(item=>String(item.id)!==String(answer.id))).slice(0,3)];
    quizAnswerId=String(answer.id);
    quizAnswered=false;
    const image=byId("quizPoster");
    if (image) {
      image.src=posterOf(answer);
      image.alt="ملصق العمل المطلوب تخمينه";
      image.onerror=()=>{image.src=fallbackPoster;};
    }
    const options=byId("quizOptions");
    if (options) options.innerHTML=shuffled(choices).map(item=>
      '<button type="button" class="quiz-option" data-quiz-id="'+safeText(item.id)+'">'+safeText(item.title)+'</button>'
    ).join("");
    const next=byId("nextQuizButton");
    if (next) next.disabled=true;
    setFeedback("quizFeedback","اختار اسم العمل الصحيح. نتيجتك الحالية: "+quizScore+" نقطة.");
  }

  function answerQuiz(button) {
    if (quizAnswered) return;
    quizAnswered=true;
    const correct=button.dataset.quizId===quizAnswerId;
    const options=byId("quizOptions");
    options?.querySelectorAll("button").forEach(option=>{
      option.disabled=true;
      if (option.dataset.quizId===quizAnswerId) option.classList.add("correct");
      else if (option===button) option.classList.add("wrong");
    });
    if (correct) {
      quizScore+=1;
      localStorage.setItem("cp_quiz_score",String(quizScore));
      setFeedback("quizFeedback","إجابة صحيحة! رصيدك: "+quizScore+" نقطة.","success");
    } else {
      const answer=library.find(item=>String(item.id)===quizAnswerId);
      setFeedback("quizFeedback","مش هي دي! الإجابة الصحيحة: "+(answer?.title||"العمل المعروض")+". رصيدك: "+quizScore+" نقطة.","error");
    }
    const next=byId("nextQuizButton");
    if (next) next.disabled=false;
  }

  function readPoll() {
    const key="cp_daily_poll_"+todayKey();
    try {
      const stored=JSON.parse(localStorage.getItem(key)||"null");
      if (stored && Array.isArray(stored.options) && stored.options.length===2 &&
          stored.options.every(id=>library.some(item=>String(item.id)===String(id)))) return stored;
    } catch {}
    if (library.length<2) return null;
    const pair=shuffled(library).slice(0,2);
    const fresh={options:pair.map(item=>String(item.id)),votes:[0,0],selected:null};
    localStorage.setItem(key,JSON.stringify(fresh));
    return fresh;
  }

  function renderPoll() {
    const host=byId("dailyPollOptions");
    const results=byId("dailyPollResults");
    const poll=readPoll();
    if (!host || !results) return;
    if (!poll) {
      host.innerHTML='<p>التصويت غير متاح حاليًا.</p>';
      return;
    }
    const items=poll.options.map(id=>library.find(item=>String(item.id)===String(id)));
    const total=poll.votes.reduce((sum,value)=>sum+Number(value||0),0);
    host.innerHTML=items.map((item,index)=>
      '<button type="button" class="poll-option" data-poll-index="'+index+'" '+(poll.selected!==null?"disabled":"")+'>'+
      safeText(item?.title||"عمل سينمائي")+'</button>'
    ).join("");
    if (poll.selected===null) {
      results.innerHTML="";
      setFeedback("pollFeedback","اختار العمل اللي تفضله في تصويت اليوم.");
      return;
    }
    results.innerHTML=items.map((item,index)=>{
      const votes=Number(poll.votes[index]||0);
      const percent=total?Math.round(votes/total*100):0;
      return '<div class="poll-result-row"><div class="poll-result-label"><span>'+safeText(item?.title||"عمل سينمائي")+'</span><span>'+percent+'%</span></div>'+
        '<div class="poll-track"><span style="width:'+percent+'%"></span></div></div>';
    }).join("");
    setFeedback("pollFeedback","سجلت اختيارك على هذا الجهاز. إجمالي الأصوات هنا: "+total+".","success");
  }

  function castVote(index) {
    const key="cp_daily_poll_"+todayKey();
    const poll=readPoll();
    if (!poll || poll.selected!==null || ![0,1].includes(index)) return;
    poll.votes[index]=Number(poll.votes[index]||0)+1;
    poll.selected=index;
    localStorage.setItem(key,JSON.stringify(poll));
    renderPoll();
  }

  async function init() {
    const section=byId("interactiveHub");
    if (!section) return;
    try {
      const response=await fetch("/api/titles?sort=rating",{headers:{Accept:"application/json"}});
      if (!response.ok) throw new Error("تعذر الوصول إلى المكتبة");
      const data=await response.json();
      library=Array.isArray(data.titles)?data.titles.filter(item=>item&&item.id):[];
      renderPicker();
      buildQuiz();
      renderPoll();
    } catch (error) {
      setFeedback("pickerFeedback","تعذر تحميل مكتبة الأفلام الآن. بقية الموقع تعمل بشكل مستقل.");
      setFeedback("quizFeedback","تعذر تحميل أسئلة التحدي الآن.");
      setFeedback("pollFeedback","تعذر تحميل تصويت اليوم الآن.");
      const button=byId("pickMovieButton");
      if (button) button.disabled=true;
    }
  }

  byId("pickMovieButton")?.addEventListener("click",renderPicker);
  byId("quizOptions")?.addEventListener("click",event=>{
    const button=event.target.closest("[data-quiz-id]");
    if (button) answerQuiz(button);
  });
  byId("nextQuizButton")?.addEventListener("click",buildQuiz);
  byId("dailyPollOptions")?.addEventListener("click",event=>{
    const button=event.target.closest("[data-poll-index]");
    if (button) castVote(Number(button.dataset.pollIndex));
  });
  init();
})();
