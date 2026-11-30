const root = document.getElementById("titleRoot");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));
const token = localStorage.getItem("cp_token") || "";

async function loadOfficialProviders(titleId) {
  const target = document.getElementById("officialProviders");
  if (!target) return;

  try {
    const response = await fetch("/api/titles/" + encodeURIComponent(titleId) + "/watch-providers");
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "تعذر تحميل منصات المشاهدة.");

    const regions = Array.isArray(data.regions) ? data.regions : [];
    if (!regions.length) {
      target.closest(".title-section")?.remove();
      return;
    }

    const groups = [
      ["flatrate", "اشتراك"],
      ["free", "مجاني"],
      ["ads", "مجاني بإعلانات"],
      ["rent", "استئجار"],
      ["buy", "شراء"]
    ];
    const regionNames = new Intl.DisplayNames(["ar"], { type: "region" });
    const renderRegion = region => {
      const countryName = regionNames.of(region.region) || region.region;
      const providerGroups = groups.map(([key, label]) => ({
        label,
        items: Array.isArray(region.providers?.[key]) ? region.providers[key] : []
      })).filter(group => group.items.length);
      const safeLink = /^https:\/\//i.test(region.link || "") ? region.link : "";
      return '<div class="provider-region" style="margin-bottom:22px">' +
        '<h3 style="margin:0 0 12px">' + esc(countryName) + ' <small class="muted">(' + esc(region.region) + ')</small></h3>' +
        providerGroups.map(group =>
          '<div class="title-credit-list" style="margin-bottom:14px"><strong>' + esc(group.label) + ':</strong><div class="play-links">' +
          group.items.map(provider => {
            const logo = provider.logo_path ? "https://image.tmdb.org/t/p/w92" + provider.logo_path : "";
            const item = (logo ? '<img src="' + esc(logo) + '" alt="" loading="lazy" style="width:36px;height:36px;object-fit:contain;vertical-align:middle;margin-left:8px;border-radius:8px">' : "") +
              '<span>' + esc(provider.provider_name || "منصة مشاهدة") + '</span>';
            return '<span class="title-credit-chip">' + item + '</span>';
          }).join("") +
          '</div></div>'
        ).join("") +
        (safeLink ? '<a class="outline" href="' + esc(safeLink) + '" target="_blank" rel="noopener noreferrer">عرض خيارات المشاهدة الفعلية في ' + esc(countryName) + ' على JustWatch</a>' : '<p class="muted">لا يتوفر رابط خارجي لعرض الخيارات في هذه الدولة.</p>') +
      '</div>';
    };

    const egypt = regions.find(region => region.region === "EG");
    const worldwide = regions.filter(region => region.region !== "EG");
    target.closest(".title-section").hidden = false;
    target.innerHTML =
      '<section class="provider-region-group"><h3>المشاهدة في مصر</h3>' +
      (egypt ? renderRegion(egypt) : '<p class="muted">لا توجد حاليًا بيانات مؤكدة عن منصات توفر هذا العمل في مصر.</p>') +
      '</section>' +
      '<section class="provider-region-group" style="margin-top:24px"><h3>المشاهدة عالميًا</h3>' +
      (worldwide.length ? worldwide.map(renderRegion).join("") : '<p class="muted">لا توجد بيانات توفر لهذا العمل خارج مصر حاليًا.</p>') +
      '</section>' +
      '<p class="muted" style="margin-top:12px;font-size:12px">أسماء المنصات وأنواع التوفر مأخوذة من TMDB عبر JustWatch. الرابط يفتح صفحة خيارات العمل في الدولة، وليس رابط تشغيل مباشرًا داخل المنصة. بيانات التوفر لا تتضمن روابط تنزيل مباشرة. ' +
      esc(data.attribution || "بيانات التوفر مقدمة من JustWatch عبر TMDB.") + '</p>';
  } catch (error) {
    const section = target.closest(".title-section");
    if (section) section.hidden = false;
    target.innerHTML = '<p class="muted">تعذر تحميل منصات المشاهدة حاليًا. ' + esc(error.message || "خطأ غير معروف") + '</p>';
    console.warn("Watch providers lookup failed:", error.message);
  }
}
async function load() {
  const id = decodeURIComponent(location.pathname.split("/").filter(Boolean).pop() || "");
  try {
    const response = await fetch("/api/titles/" + encodeURIComponent(id));
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "تعذر تحميل تفاصيل العمل.");

    const t = data.title;
    const isSeries = t.kind === "series";
    const cast = Array.isArray(t.cast_members) ? t.cast_members : [];
    const people = cast.length
      ? cast.map(p => '<article class="title-person">' +
          (p.profile
            ? '<img loading="lazy" src="' + esc(p.profile) + '" alt="" onerror="this.style.display=\'none\'">'
            : '<div class="title-person-placeholder">—</div>') +
          '<div><strong>' + esc(p.name) + '</strong><small>' + esc(p.character || "") + '</small></div></article>'
        ).join("")
      : '<p class="muted">بيانات الممثلين غير متاحة حاليًا.</p>';

    const list = items => Array.isArray(items) && items.length
      ? items.map(x => '<span class="title-credit-chip">' + esc(typeof x === "string" ? x : x.name || "") + '</span>').join("")
      : "";

    const watchServers = Array.isArray(t.watch_servers) ? t.watch_servers : [];
    const downloadServers = Array.isArray(t.download_servers) ? t.download_servers : [];
    if (!watchServers.length && t.watch_url) watchServers.push({ name: "سيرفر المشاهدة", url: t.watch_url });
    if (!downloadServers.length && t.download_url) downloadServers.push({ name: "سيرفر التحميل", url: t.download_url });

    const serverLinks = (items, kind) => '<div class="play-links">' + items.map((server, index) =>
          '<a class="' + (kind === "watch" ? "primary" : "outline") + '" href="' + esc(server.url || "#") +
          '" target="_blank" rel="noopener noreferrer">' + (kind === "watch" ? "▶ " : "↓ ") +
          esc(server.name || ("السيرفر " + (index + 1))) + '</a>'
        ).join("") + '</div>';

    const watch = watchServers.length ? '<a class="primary" href="#watchSection">▶ مشاهدة العمل</a>' : "";
    const download = downloadServers.length ? '<a class="outline" href="#watchSection">↓ روابط التحميل</a>' : "";

    document.title = esc(t.title) + " | CINEMA PLUS";
    root.innerHTML =
      '<section class="title-hero" style="background-image:url(\'' + esc(t.backdrop || t.poster || "") + '\')">' +
        '<div class="title-hero-inner">' +
          (t.poster ? '<img class="title-poster" src="' + esc(t.poster) + '" alt="' + esc(t.title) + '">' : '<div></div>') +
          '<div class="title-heading">' +
            '<span class="eyebrow">' + (isSeries ? "مسلسل" : "فيلم") + ' · CINEMA PLUS</span>' +
            '<h1>' + esc(t.title) + '</h1>' +
            '<div class="title-meta"><span>★ ' + Number(t.rating || 0).toFixed(1) + '</span><span>' +
              esc(t.year || "—") + '</span><span>' + esc(t.country || "") + '</span><span>' +
              esc(t.category || "") + '</span>' +
              (t.runtime ? '<span>' + esc(t.runtime) + ' دقيقة</span>' : "") +
              (isSeries ? '<span>' + esc(t.seasons_count || "—") + ' مواسم · ' + esc(t.episodes_count || "—") + ' حلقة</span>' : "") +
            '</div>' +
            '<p class="title-overview">' + esc(t.description || "لا يوجد وصف متاح حاليًا.") + '</p>' +
            '<div class="title-actions">' + watch + download + '<button class="outline" id="titleFav">♡ أضف إلى قائمتي</button></div>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<div class="title-content">' +
        (cast.length ? '<section class="title-section"><h2>طاقم <em>التمثيل</em></h2><div class="title-credits">' + people + '</div></section>' : "") +
        ((t.directors?.length || t.writers?.length || t.producers?.length || t.production_companies?.length)
          ? '<section class="title-section"><h2>فريق <em>العمل والإنتاج</em></h2>' +
            (t.directors?.length ? '<div class="title-credit-list"><strong>الإخراج:</strong>' + list(t.directors) + '</div>' : '') +
            (t.writers?.length ? '<div class="title-credit-list" style="margin-top:12px"><strong>التأليف والسيناريو:</strong>' + list(t.writers) + '</div>' : '') +
            (t.producers?.length ? '<div class="title-credit-list" style="margin-top:12px"><strong>الإنتاج:</strong>' + list(t.producers) + '</div>' : '') +
            (t.production_companies?.length ? '<div class="title-credit-list" style="margin-top:12px"><strong>شركات الإنتاج:</strong>' + list(t.production_companies) + '</div>' : '') +
          '</section>' : "") +
        (watchServers.length ? '<section class="title-section" id="watchSection"><h2>سيرفرات <em>المشاهدة</em></h2>' + serverLinks(watchServers, "watch") + '</section>' : "") +
        '<section class="title-section" id="officialProvidersSection" hidden><h2>منصات <em>المشاهدة الرسمية حول العالم</em></h2><div id="officialProviders"></div></section>' +
        (downloadServers.length ? '<section class="title-section"><h2>سيرفرات <em>التحميل القانوني</em></h2>' + serverLinks(downloadServers, "download") + '</section>' : "") +
      '</div>';

    document.getElementById("titleFav").addEventListener("click", async () => {
      if (!token) {
        alert("سجّل الدخول أولاً لإضافة العمل إلى قائمتك.");
        return;
      }
      try {
        const r = await fetch("/api/favorites/" + encodeURIComponent(id), {
          method: "POST",
          headers: { Authorization: "Bearer " + token }
        });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "تعذر تحديث القائمة");
        document.getElementById("titleFav").textContent = d.favorite ? "♥ تمت الإضافة" : "♡ أضف إلى قائمتي";
      } catch (e) {
        alert(e.message);
      }
    });

    loadOfficialProviders(id);
    if (token) fetch("/api/history/" + encodeURIComponent(id), { method: "POST" }).catch(() => {});
  } catch (e) {
    root.innerHTML = '<div class="title-error"><h2>لم نتمكن من فتح العمل</h2><p>' +
      esc(e.message) + '</p><a href="/">العودة إلى المكتبة</a></div>';
  }
}

document.getElementById("yearNow").textContent = new Date().getFullYear();
load();
