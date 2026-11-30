module.exports = async function registerMagazine(app, pool, auth, admin, asyncRoute, path) {
  const categories = ["مراجعات","ترشيحات","أخبار سينمائية","مقارنات","ممثلون ومخرجون","قوائم سينمائية"];
  const siteUrl = "https://cinema-plus-silk.vercel.app";
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const slugify = value => String(value || "").toLowerCase().trim().replace(/[^a-z0-9\u0600-\u06ff]+/g,"-").replace(/^-+|-+$/g,"").slice(0,180);
  const validImage = value => {
    if (!value) return true;
    try { return ["http:","https:"].includes(new URL(value).protocol); } catch { return false; }
  };
  function clean(body) {
    const title=String(body.title||"").trim().slice(0,180);
    const excerpt=String(body.excerpt||"").trim().slice(0,300);
    const category=String(body.category||"ترشيحات").trim();
    const content=String(body.content||"").trim().slice(0,50000);
    const cover_image=String(body.cover_image||"").trim();
    const slug=slugify(body.slug||title)||("article-"+Date.now());
    if(title.length<5||excerpt.length<30||content.length<100) throw Object.assign(new Error("أدخل عنوانًا واضحًا ووصفًا لا يقل عن 30 حرفًا ومحتوى لا يقل عن 100 حرف."),{status:400});
    if(!categories.includes(category)) throw Object.assign(new Error("تصنيف المقال غير صالح."),{status:400});
    if(!validImage(cover_image)) throw Object.assign(new Error("رابط صورة الغلاف غير صالح."),{status:400});
    return {title,excerpt,category,content,cover_image,slug,status:body.published===true||body.status==="published"?"published":"draft"};
  }
  function metadata(title, description, canonical, image, type) {
    return '<meta name="description" content="'+esc(description)+'"><link rel="canonical" href="'+esc(canonical)+'"><meta name="robots" content="index,follow,max-image-preview:large"><meta property="og:type" content="'+esc(type||"website")+'"><meta property="og:site_name" content="CINEMA PLUS"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(description)+'"><meta property="og:url" content="'+esc(canonical)+'">'+(image?'<meta property="og:image" content="'+esc(image)+'">':"");
  }
  function contentHtml(content) {
    return String(content||"").split(/\n\s*\n/).map(block=>{
      const value=block.trim(); if(!value)return "";
      if(value.startsWith("## "))return "<h2>"+esc(value.slice(3))+"</h2>";
      return "<p>"+esc(value).replace(/\n/g,"<br>")+"</p>";
    }).join("\n");
  }
  async function baseHtml() {
    return require("fs").promises.readFile(path.join(__dirname,"public","index.html"),"utf8");
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS articles (
      id BIGSERIAL PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      excerpt TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'ترشيحات',
      cover_image TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      published_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS idx_articles_status_published ON articles(status,published_at DESC);
  `);
  const starter = [
    ["how-to-choose-your-next-film","كيف تختار فيلمك القادم؟ دليل بسيط بعيدًا عن الحيرة","ترشيحات","طريقة عملية لاختيار فيلم يناسب وقتك ومزاجك باستخدام النوع والمدة والوصف والتقييم بدل التمرير الطويل.","اختيار فيلم جديد قد يتحول أحيانًا إلى رحلة أطول من الفيلم نفسه. بدل التنقل العشوائي بين العناوين، حدد أولًا نوع التجربة التي تريدها: قصة خفيفة، تشويق، كوميديا، دراما أو مغامرة.\n\n## ابدأ بالمزاج لا بالتريند\nاسأل نفسك إن كنت تريد فيلمًا سريع الإيقاع أم حكاية هادئة. الترشيح الشائع ليس بالضرورة الاختيار الأنسب لكل ليلة؛ الأهم أن يناسب العمل ما تبحث عنه الآن.\n\n## اقرأ الوصف وتحقق من المدة\nالوصف الجيد يمنحك فكرة عن الفكرة الأساسية دون كشف الأحداث المهمة. راجع كذلك مدة الفيلم وسنة إنتاجه ولغته قبل اتخاذ القرار.\n\n## استخدم التقييم كإشارة لا كحكم نهائي\nالتقييم يساعدك على تكوين انطباع أولي، لكنه لا يضمن أن يعجبك العمل. اختلاف الأذواق أمر طبيعي، لذلك اقرأ أكثر من رأي مستقل.\n\n## اصنع قائمة قصيرة\nاحتفظ بثلاثة اختيارات: اختيار مضمون، واختيار خارج المعتاد، وفيلم من بلد أو فترة لم تكتشفها من قبل. هكذا يصبح القرار أسهل وتتحول المشاهدة إلى فرصة لاكتشاف شيء جديد."],
    ["egyptian-cinema-discoveries","رحلة اكتشاف في السينما المصرية: كيف توسّع اختياراتك؟","قوائم سينمائية","اقتراحات لاكتشاف تنوع السينما المصرية عبر الأجيال والأنواع وبناء قائمة مشاهدة شخصية.","السينما المصرية مساحة واسعة من الحكايات والأساليب والمدارس الفنية. ومن الممتع ألا تقتصر رحلة المشاهدة على أحدث الأعمال أو أشهر العناوين فقط.\n\n## شاهد من أكثر من فترة\nاختر عملًا من حقبة قديمة وآخر من فترة أحدث، ثم قارن طريقة الحكي والإيقاع والصورة. الهدف ملاحظة كيف تتغير لغة السينما مع الزمن، لا إعلان فائز.\n\n## نوّع الأنواع\nضع في قائمتك كوميديا ودراما وتشويقًا وفيلمًا اجتماعيًا. تنويع النوع يمنحك صورة أوسع من متابعة لون واحد طوال الوقت.\n\n## تابع صناع العمل\nإذا أعجبك فيلم، دوّن اسم المخرج أو الكاتب أو أحد الممثلين، ثم ابحث عن عمل آخر شارك فيه. أحيانًا تكون متابعة مسيرة صانع أفلام مدخلًا لاكتشاف عناوين جديدة.\n\n## كوّن قائمتك بنفسك\nلا توجد قائمة واحدة تناسب الجميع. سجّل سبب اختيار كل فيلم وما الذي لفت انتباهك بعد المشاهدة، وستصبح لديك خريطة ذوق سينمائي خاصة بك."],
    ["film-review-without-spoilers","كيف تكتب مراجعة فيلم مفيدة من غير حرق؟","مراجعات","قالب واضح لمراجعة تحترم تجربة المشاهد: الفكرة والأداء والإخراج والإيقاع دون كشف المفاجآت.","المراجعة الجيدة لا تحتاج إلى كشف النهاية أو سرد كل الأحداث. هدفها أن تساعد القارئ على فهم طبيعة التجربة وتحديد ما إذا كانت تناسب ذوقه.\n\n## ابدأ بالفكرة العامة\nقدّم فكرة الفيلم في جملتين، وابتعد عن التفاصيل التي تكشف تطور الأحداث أو المفاجآت.\n\n## ناقش عناصر محددة\nتحدث عن أداء الممثلين وطريقة الإخراج والصورة والموسيقى والإيقاع. اختر عنصرين أو ثلاثة لهما أثر واضح بدل إطلاق أحكام عامة.\n\n## اذكر لمن قد يناسب الفيلم\nهل يناسب محبي الإيقاع الهادئ؟ هل يعتمد على الحوار؟ هل يقدم تشويقًا مستمرًا؟ وصف الجمهور المحتمل أكثر فائدة من الادعاء أن الفيلم مناسب للجميع.\n\n## اختم برأي متوازن\nاذكر نقطة قوة ونقطة كان يمكن تحسينها، ثم قدّم خلاصة قصيرة. واحرص على وضع تحذير واضح قبل أي تفصيل قد يُعد حرقًا للأحداث."],
    ["actor-director-collaboration","الممثل والمخرج: كيف تصنع الشراكة بصمة الفيلم؟","ممثلون ومخرجون","نظرة مبسطة إلى التعاون الإبداعي بين الممثل والمخرج وكيف ينعكس على الأداء والإيقاع والرؤية البصرية.","الفيلم عمل جماعي، لكن العلاقة بين الممثل والمخرج تظل من أكثر العلاقات تأثيرًا في النتيجة النهائية. المخرج يضع الرؤية العامة، بينما يمنح الممثل الشخصية حضورها وتفاصيلها.\n\n## رؤية مشتركة للشخصية\nتبدأ الشراكة من فهم دوافع الشخصية وعلاقاتها وتطورها. كلما اتضحت الرؤية، أصبح الأداء أكثر اتساقًا مع عالم الفيلم.\n\n## مساحة للتجربة\nقد يوجه المخرج الممثل نحو أداء هادئ أو سريع أو مقتصد في التعبير. وفي المقابل، قد يقترح الممثل تفصيلة صغيرة تجعل الشخصية أكثر إقناعًا. التعاون الجيد يوازن بين التوجيه والمرونة.\n\n## أثر الشراكة على المشاهد\nنلاحظ نتيجة هذا التعاون في إيقاع المشاهد وطريقة استخدام الصمت والحوار ومدى انسجام الأداء مع الصورة والموسيقى. لا يوجد أسلوب واحد صحيح؛ المهم أن تخدم الاختيارات الحكاية.\n\n## شاهد بعين مختلفة\nفي مشاهدتك القادمة، انتبه إلى حركة الممثل داخل الكادر وطريقة الانتقال بين ردود الأفعال وما إذا كان الأداء يخدم نبرة الفيلم."]
  ];
  for(const item of starter) await pool.query(
    "INSERT INTO articles(slug,title,category,excerpt,content,status,published_at) VALUES($1,$2,$3,$4,$5,'published',CURRENT_TIMESTAMP) ON CONFLICT(slug) DO NOTHING",
    item
  );

  app.get("/api/articles",asyncRoute(async(req,res)=>{
    const limit=Math.min(30,Math.max(1,Number(req.query.limit)||12));
    const values=[]; let where="status='published'";
    if(req.query.category&&categories.includes(String(req.query.category))){values.push(String(req.query.category));where+=" AND category=$1";}
    const result=await pool.query("SELECT id,slug,title,excerpt,category,cover_image,published_at FROM articles WHERE "+where+" ORDER BY published_at DESC NULLS LAST,created_at DESC LIMIT "+limit,values);
    res.set("Cache-Control","public, max-age=120, stale-while-revalidate=600");
    res.json({articles:result.rows,categories});
  }));
  app.get("/api/articles/:slug",asyncRoute(async(req,res)=>{
    const result=await pool.query("SELECT id,slug,title,excerpt,category,cover_image,content,published_at FROM articles WHERE slug=$1 AND status='published'",[req.params.slug]);
    if(!result.rowCount)return res.status(404).json({error:"المقال غير موجود."});
    res.set("Cache-Control","public, max-age=120, stale-while-revalidate=600"); res.json({article:result.rows[0]});
  }));
  app.get("/api/admin/articles",auth,admin,asyncRoute(async(req,res)=>{
    const result=await pool.query("SELECT * FROM articles ORDER BY updated_at DESC");res.json({articles:result.rows});
  }));
  app.post("/api/admin/articles",auth,admin,asyncRoute(async(req,res)=>{
    const a=clean(req.body);
    const result=await pool.query("INSERT INTO articles(slug,title,excerpt,category,cover_image,content,status,published_at) VALUES($1,$2,$3,$4,$5,$6,$7,CASE WHEN $7='published' THEN CURRENT_TIMESTAMP ELSE NULL END) RETURNING id,slug",[a.slug,a.title,a.excerpt,a.category,a.cover_image,a.content,a.status]);
    res.status(201).json({ok:true,...result.rows[0]});
  }));
  app.put("/api/admin/articles/:id",auth,admin,asyncRoute(async(req,res)=>{
    const a=clean(req.body);
    const result=await pool.query("UPDATE articles SET slug=$1,title=$2,excerpt=$3,category=$4,cover_image=$5,content=$6,status=$7,published_at=CASE WHEN $7='published' THEN COALESCE(published_at,CURRENT_TIMESTAMP) ELSE NULL END,updated_at=CURRENT_TIMESTAMP WHERE id=$8 RETURNING id,slug",[a.slug,a.title,a.excerpt,a.category,a.cover_image,a.content,a.status,req.params.id]);
    if(!result.rowCount)return res.status(404).json({error:"المقال غير موجود."});res.json({ok:true,...result.rows[0]});
  }));
  app.delete("/api/admin/articles/:id",auth,admin,asyncRoute(async(req,res)=>{
    const result=await pool.query("DELETE FROM articles WHERE id=$1 RETURNING id",[req.params.id]);
    if(!result.rowCount)return res.status(404).json({error:"المقال غير موجود."});res.json({ok:true});
  }));
  app.get("/magazine",asyncRoute(async(req,res)=>{
    const result=await pool.query("SELECT slug,title,excerpt,category,cover_image,published_at FROM articles WHERE status='published' ORDER BY published_at DESC NULLS LAST LIMIT 30");
    const base=await baseHtml();
    const cards=result.rows.map(a=>'<a class="magazine-card" href="/magazine/'+encodeURIComponent(a.slug)+'">'+(a.cover_image?'<img src="'+esc(a.cover_image)+'" alt="'+esc(a.title)+'">':'<div class="magazine-card-placeholder">C+</div>')+'<div class="magazine-card-body"><span>'+esc(a.category)+'</span><h3>'+esc(a.title)+'</h3><p>'+esc(a.excerpt)+'</p></div></a>').join("");
    const description="مراجعات وترشيحات ومقارنات وملفات أصلية عن الأفلام وصناع السينما.";
    const tags=metadata("مجلة CINEMA PLUS | مقالات سينمائية",description,siteUrl+"/magazine","","website");
    const page=base.replace('<title>CINEMA PLUS | عالم السينما</title>','<title>مجلة CINEMA PLUS | مقالات سينمائية</title>').replace(/<meta name="description"[^>]*>/,"").replace(/<meta property="og:type"[^>]*>/,"").replace(/<meta property="og:title"[^>]*>/,"").replace(/<meta property="og:description"[^>]*>/,"").replace("</head>",tags+"</head>").replace('<div class="magazine-grid" id="magazineLatest"><p class="loading">جاري تحميل المقالات...</p></div>','<div class="magazine-grid" id="magazineLatest">'+cards+'</div>');
    res.type("html").send(page);
  }));
  app.get("/magazine/:slug",asyncRoute(async(req,res)=>{
    const result=await pool.query("SELECT * FROM articles WHERE slug=$1 AND status='published'",[req.params.slug]);
    const article=result.rows[0];
    if(!article)return res.status(404).type("text/plain; charset=utf-8").send("المقال غير موجود");
    const canonical=siteUrl+"/magazine/"+encodeURIComponent(article.slug);
    const title=article.title+" | مجلة CINEMA PLUS";
    const tags=metadata(title,article.excerpt,canonical,article.cover_image,"article")+'<meta property="og:locale" content="ar_EG"><script type="application/ld+json">'+JSON.stringify({"@context":"https://schema.org","@type":"Article","headline":article.title,"description":article.excerpt,"datePublished":article.published_at?new Date(article.published_at).toISOString():undefined,"dateModified":article.updated_at?new Date(article.updated_at).toISOString():undefined,"image":article.cover_image||undefined,"mainEntityOfPage":canonical,"author":{"@type":"Organization","name":"CINEMA PLUS"},"publisher":{"@type":"Organization","name":"CINEMA PLUS"},"inLanguage":"ar"}).replace(/</g,"\\u003c")+'</script>';
    const body='<body class="magazine-article-view">';
    const articleHtml='<section class="magazine-article-page content-section"><a class="text-link" href="/magazine">← العودة إلى المجلة</a><article><span class="eyebrow">'+esc(article.category)+'</span><h1>'+esc(article.title)+'</h1><p class="magazine-article-excerpt">'+esc(article.excerpt)+'</p>'+(article.cover_image?'<img class="magazine-article-cover" src="'+esc(article.cover_image)+'" alt="'+esc(article.title)+'">':'')+'<div class="magazine-article-content">'+contentHtml(article.content)+'</div><p class="magazine-article-date">نُشر في '+esc(article.published_at?new Date(article.published_at).toLocaleDateString("ar-EG"):"")+'</p></article></section>';
    const base=await baseHtml();
    const page=base.replace('<title>CINEMA PLUS | عالم السينما</title>','<title>'+esc(title)+'</title>').replace(/<meta name="description"[^>]*>/,"").replace(/<meta property="og:type"[^>]*>/,"").replace(/<meta property="og:title"[^>]*>/,"").replace(/<meta property="og:description"[^>]*>/,"").replace("</head>",tags+"</head>").replace("<body>",body).replace("</main>",articleHtml+"</main>");
    res.type("html").send(page);
  }));
};
