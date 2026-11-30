(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const token = () => localStorage.getItem("cp_token") || "";
  const categories = ["الكل","مراجعات","ترشيحات","أخبار سينمائية","مقارنات","ممثلون ومخرجون","قوائم سينمائية"];
  let activeCategory = "الكل";
  let adminArticles = [];
  function dateLabel(value) {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("ar-EG",{year:"numeric",month:"long",day:"numeric"});
  }
  function articleCard(article) {
    const image = /^https?:\/\//i.test(article.cover_image || "") ? '<img loading="lazy" src="'+esc(article.cover_image)+'" alt="'+esc(article.title)+'">' : '<div class="magazine-card-placeholder">C+</div>';
    return '<a class="magazine-card" href="/magazine/'+encodeURIComponent(article.slug)+'">'+image+'<div class="magazine-card-body"><span>'+esc(article.category)+'</span><h3>'+esc(article.title)+'</h3><p>'+esc(article.excerpt)+'</p><small>'+esc(dateLabel(article.published_at))+'</small></div></a>';
  }
  async function getArticles() {
    const section = $("magazineLatest");
    if (!section) return;
    try {
      const response = await fetch("/api/articles?limit=12"+(activeCategory !== "الكل" ? "&category="+encodeURIComponent(activeCategory) : ""));
      if (!response.ok) throw new Error("تعذر تحميل المقالات حاليًا.");
      const data = await response.json();
      section.innerHTML = data.articles.length ? data.articles.map(articleCard).join("") : '<p class="magazine-empty">لسه مفيش مقالات في التصنيف ده.</p>';
    } catch (error) {
      section.innerHTML = '<p class="magazine-empty">'+esc(error.message)+'</p>';
    }
  }
  function renderFilters() {
    const host = $("magazineCategoryFilters");
    if (!host) return;
    host.innerHTML = categories.map(category => '<button type="button" class="magazine-filter'+(category===activeCategory?' active':'')+'" data-magazine-category="'+esc(category)+'">'+esc(category)+'</button>').join("");
    host.addEventListener("click", event => {
      const button = event.target.closest("[data-magazine-category]");
      if (!button) return;
      activeCategory = button.dataset.magazineCategory;
      renderFilters();
      getArticles();
    }, {once:true});
  }
  async function adminRequest(url, options) {
    const response = await fetch(url,{...options,headers:{"Content-Type":"application/json","Authorization":"Bearer "+token(),...(options?.headers||{})}});
    const data = await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(data.error || "تعذر تنفيذ العملية.");
    return data;
  }
  function formValues(form) {
    const data = new FormData(form);
    return {title:data.get("title"),slug:data.get("slug"),category:data.get("category"),cover_image:data.get("cover_image"),excerpt:data.get("excerpt"),content:data.get("content"),published:data.get("published")==="on"};
  }
  function resetForm() {
    const form=$("magazineArticleForm");
    if(form) { form.reset(); form.elements.id.value=""; }
    const status=$("magazineAdminStatus");
    if(status) status.textContent="مقال جديد";
  }
  function fillForm(article) {
    const form=$("magazineArticleForm");
    if(!form)return;
    form.elements.id.value=article.id;
    ["title","slug","category","cover_image","excerpt","content"].forEach(key=>{form.elements[key].value=article[key]||"";});
    form.elements.published.checked=article.status==="published";
    $("magazineAdminStatus").textContent="تعديل المقال: "+article.title;
    form.scrollIntoView({behavior:"smooth",block:"start"});
  }
  async function loadAdmin() {
    const host=$("magazineAdminList");
    if(!host)return;
    try {
      const data=await adminRequest("/api/admin/articles");
      adminArticles=data.articles||[];
      host.innerHTML=adminArticles.length?adminArticles.map(article=>'<div class="admin-row"><span><strong>'+esc(article.title)+'</strong><small> · '+esc(article.category)+' · '+(article.status==="published"?"منشور":"مسودة")+'</small></span><span class="magazine-admin-actions"><button type="button" data-edit-article="'+article.id+'">تعديل</button><button type="button" class="delete" data-delete-article="'+article.id+'">حذف</button>'+(article.status==="published"?'<a href="/magazine/'+encodeURIComponent(article.slug)+'" target="_blank" rel="noopener">عرض</a>':'')+'</span></div>').join(""):'<p class="sub">لا توجد مقالات بعد.</p>';
    } catch(error) {
      host.innerHTML='<p class="form-error">'+esc(error.message)+'</p>';
    }
  }
  function initAdmin() {
    const form=$("magazineArticleForm");
    if(!form)return;
    form.addEventListener("submit",async event=>{
      event.preventDefault();
      const status=$("magazineAdminStatus");
      try {
        const id=form.elements.id.value;
        const data=formValues(form);
        await adminRequest(id?"/api/admin/articles/"+encodeURIComponent(id):"/api/admin/articles",{method:id?"PUT":"POST",body:JSON.stringify(data)});
        status.textContent="تم حفظ المقال بنجاح.";
        resetForm();
        await loadAdmin();
        await getArticles();
      } catch(error) { status.textContent=error.message; }
    });
    $("magazineArticleReset")?.addEventListener("click",resetForm);
    $("magazineAdminList")?.addEventListener("click",async event=>{
      const edit=event.target.closest("[data-edit-article]");
      if(edit) {
        const article=adminArticles.find(item=>String(item.id)===edit.dataset.editArticle);
        if(article)fillForm(article);
        return;
      }
      const remove=event.target.closest("[data-delete-article]");
      if(remove&&confirm("هل تريد حذف هذا المقال نهائيًا؟")) {
        try {
          await adminRequest("/api/admin/articles/"+encodeURIComponent(remove.dataset.deleteArticle),{method:"DELETE"});
          $("magazineAdminStatus").textContent="تم حذف المقال.";
          await loadAdmin(); await getArticles();
        } catch(error) {$("magazineAdminStatus").textContent=error.message;}
      }
    });
    loadAdmin();
  }
  function initMagazineLanding() {
    const isLanding=location.pathname==="/magazine";
    const section=$("magazine");
    if(!section)return;
    if(isLanding) {
      section.querySelector("h2").innerHTML='مجلة <em>CINEMA PLUS</em>';
      section.querySelector(".magazine-intro").textContent="كل المقالات والمراجعات والترشيحات السينمائية.";
      section.querySelector(".text-link").remove();
      section.scrollIntoView({block:"start"});
    }
    renderFilters();
    getArticles();
  }
  document.addEventListener("DOMContentLoaded",()=>{initMagazineLanding();initAdmin();});
})();