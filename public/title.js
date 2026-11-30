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

    const providers = data.providers;
    const groups = [
      ["flatrate", "اشتراك"],
      ["free", "مجاني"],
      ["ads", "مجاني بإعلانات"],
      ["rent", "استئجار"],
      ["buy", "شراء"]
    ];

    const availableGroups = groups
      .map(([key, label]) => ({
        label,
        items: Array.isArray(providers?.[key]) ? providers[key] : []
      }))
      .filter(group => group.items.length);

    if (!data.available || !availableGroups.length) {
      target.innerHTML = '<div class="play-placeholder">لا توجد حاليًا منصات مشاهدة رسمية مسجلة لهذا العمل في مصر.</div><small class="muted">قد تختلف الإتاحة حسب البلد وتتغير بمرور الوقت.</small>';
      return;
    }

    const watchLink = providers.link || data.link || "";
    const safeLink = /^https:\/\//i.test(watchLink) ? watchLink : "";
    target.innerHTML = availableGroups.map(group =>
      '<div class="title-credit-list" style="margin-bottom:16px"><strong>' + esc(group.label) + ':</strong><div class="play-links">' +
      group.items.map(provider => {
        const logo = provider.logo_path ? "https://image.tmdb.org/t/p/w92" + provider.logo_path : "";
        const name = esc(provider.provider_name || "منصة مشاهدة");
        const item = (logo ? '<img src="' + esc(logo) + '" alt="" loading="lazy" style="width:36px;height:36px;object-fit:contain;vertical-align:middle;margin-left:8px;border-radius:8px">' : "") + name;
        return safeLink
          ? '<a class="outline" href="' + esc(safeLink) + '" target="_blank" rel="noopener noreferrer">' + item + '</a>'
          : '<span class="title-credit-chip">' + item + '</span>';
      }).join("") +
      '</div></div>'
    ).join("") +
    (safeLink ? '<a class="primary" href="' + esc(safeLink) + '" target="_blank" rel="noopener noreferrer">عرض خيارات المشاهدة على TMDB</a>' : '') +
    '<p class="muted" style="margin-top:12px;font-size:12px">بيانات التوفر مقدمة من JustWatch عبر TMDB.</p>';
  } catch (error) {
    target.innerHTML = '<div class="play-placeholder">تعذر تحميل منصات المشاهدة الآن. يمكنك المحاولة مرة أخرى لاحقًا.</div>';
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
      : '<span class="muted">غير متوفر حاليًا</span>';

    const watchServers = Array.isArray(t.watch_servers) ? t.watch_servers : [];
    const downloadServers = Array.isArray(t.download_servers) ? t.download_servers : [];
    if (!watchServers.length && t.watch_url) watchServers.push({ name: "سيرفر المشاهدة", url: t.watch_url });
    if (!downloadServers.length && t.download_url) downloadServers.push({ name: "سيرفر التحميل", url: t.download_url });

    const serverLinks = (items, kind) => items.length
      ? '<div class="play-links">' + items.map((server, index) =>
          '<a class="' + (kind === "watch" ? "primary" : "outline") + '" href="' + esc(server.url || "#") +
          '" target="_blank" rel="noopener noreferrer">' + (kind === "watch" ? "▶ " : "↓ ") +
          esc(server.name || ("السيرفر " + (index + 1))) + '</a>'
        ).join("") + '</div>'
      : '<div class="play-placeholder">لم تتم إضافة سيرفرات ' +
        (kind === "watch" ? "للمشاهدة" : "للتحميل") + ' لهذا العمل حتى الآن.</div>';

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
        '<section class="title-section"><h2>طاقم <em>التمثيل</em></h2><div class="title-credits">' + people + '</div></section>' +
        '<section class="title-section"><h2>فريق <em>العمل والإنتاج</em></h2>' +
          '<div class="title-credit-list"><strong>الإخراج:</strong>' + list(t.directors) + '</div>' +
          '<div class="title-credit-list" style="margin-top:12px"><strong>التأليف والسيناريو:</strong>' + list(t.writers) + '</div>' +
          '<div class="title-credit-list" style="margin-top:12px"><strong>الإنتاج:</strong>' + list(t.producers) + '</div>' +
          '<div class="title-credit-list" style="margin-top:12px"><strong>شركات الإنتاج:</strong>' + list(t.production_companies) + '</div>' +
        '</section>' +
        '<section class="title-section" id="watchSection"><h2>سيرفرات <em>المشاهدة</em></h2>' + serverLinks(watchServers, "watch") + '</section>' +
        '<section class="title-section" id="officialProvidersSection"><h2>منصات <em>المشاهدة الرسمية في مصر</em></h2><div id="officialProviders" class="play-placeholder">جارٍ تحميل المنصات المتاحة في مصر...</div></section>' +
        '<section class="title-section"><h2>سيرفرات <em>التحميل</em></h2>' + serverLinks(downloadServers, "download") + '</section>' +
        (isSeries
          ? '<section class="title-section"><h2>المواسم <em>والحلقات</em></h2><div class="play-placeholder">سيتم تخصيص قائمة للمواسم والحلقات، مع إمكانية ربط سيرفر مشاهدة وتحميل بكل حلقة في مرحلة إدارة السيرفرات.</div></section>'
          : "") +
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
