
require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Pool } = require("pg");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET;
const DATABASE_URL = process.env.DATABASE_URL;
const TMDB_ACCESS_TOKEN = process.env.TMDB_ACCESS_TOKEN;

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error("Set JWT_SECRET to a random secret of at least 32 characters in .env");
  process.exit(1);
}

if (!DATABASE_URL) {
  console.error("Set DATABASE_URL to your Neon PostgreSQL connection string in .env");
  process.exit(1);
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

pool.on("error", (err) => {
  console.error("Unexpected PostgreSQL pool error:", err.message);
});

async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS titles (
      id BIGSERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      original_title TEXT DEFAULT '',
      kind TEXT NOT NULL CHECK (kind IN ('movie', 'series')),
      category TEXT NOT NULL DEFAULT 'أخرى',
      country TEXT NOT NULL DEFAULT '',
      year INTEGER,
      description TEXT NOT NULL DEFAULT '',
      poster TEXT DEFAULT '',
      backdrop TEXT DEFAULT '',
      rating DOUBLE PRECISION DEFAULT 0,
      featured BOOLEAN NOT NULL DEFAULT FALSE,
      status TEXT NOT NULL DEFAULT 'published',
      watch_url TEXT DEFAULT '',
      download_url TEXT DEFAULT '',
      watch_servers JSONB NOT NULL DEFAULT '[]'::jsonb,
      download_servers JSONB NOT NULL DEFAULT '[]'::jsonb,
      tmdb_id BIGINT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS favorites (
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title_id BIGINT NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, title_id)
    );

    CREATE TABLE IF NOT EXISTS watch_history (
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title_id BIGINT NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
      watched_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, title_id)
    );

    CREATE INDEX IF NOT EXISTS idx_titles_status_created
      ON titles(status, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_titles_kind
      ON titles(kind);

    CREATE INDEX IF NOT EXISTS idx_favorites_user_created
      ON favorites(user_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_history_user_watched
      ON watch_history(user_id, watched_at DESC);
    CREATE TABLE IF NOT EXISTS member_scores (user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0), updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS club_daily_questions (question_date DATE PRIMARY KEY, title_id BIGINT NOT NULL REFERENCES titles(id) ON DELETE CASCADE, question TEXT NOT NULL, options JSONB NOT NULL, correct_answer TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS club_quiz_attempts (user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, question_date DATE NOT NULL REFERENCES club_daily_questions(question_date) ON DELETE CASCADE, is_correct BOOLEAN NOT NULL, points_awarded INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id, question_date));
    CREATE TABLE IF NOT EXISTS club_draw_entries (user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, draw_month TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id, draw_month));

  `);

  await pool.query(`
    ALTER TABLE titles ADD COLUMN IF NOT EXISTS watch_servers JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE titles ADD COLUMN IF NOT EXISTS download_servers JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE titles ADD COLUMN IF NOT EXISTS tmdb_id BIGINT;
    ALTER TABLE titles ADD COLUMN IF NOT EXISTS cast_members JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE titles ADD COLUMN IF NOT EXISTS directors JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE titles ADD COLUMN IF NOT EXISTS writers JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE titles ADD COLUMN IF NOT EXISTS producers JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE titles ADD COLUMN IF NOT EXISTS production_companies JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE titles ADD COLUMN IF NOT EXISTS runtime INTEGER;
    ALTER TABLE titles ADD COLUMN IF NOT EXISTS seasons_count INTEGER;
    ALTER TABLE titles ADD COLUMN IF NOT EXISTS episodes_count INTEGER;
    ALTER TABLE titles ADD COLUMN IF NOT EXISTS metadata_updated_at TIMESTAMPTZ;
    ALTER TABLE titles ADD COLUMN IF NOT EXISTS discovery_tags TEXT[] NOT NULL DEFAULT '{}';
    ALTER TABLE titles ADD COLUMN IF NOT EXISTS discovery_positions JSONB NOT NULL DEFAULT '{}'::jsonb;
    CREATE INDEX IF NOT EXISTS idx_titles_discovery_tags ON titles USING GIN(discovery_tags);
    CREATE TABLE IF NOT EXISTS tmdb_discovery_cache (
      cache_key TEXT PRIMARY KEY,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS app_migrations (
      name TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_titles_tmdb_unique
      ON titles(tmdb_id, kind) WHERE tmdb_id IS NOT NULL;
  `);

  // Keep the bundled recovery library self-healing: every deployment/startup
  // inserts any missing snapshot records without requiring an admin upload.
  const restoreFile = path.join(__dirname, "restore", "titles-2026-11-30.json");
  let restoredFromBackup = false;
  if (require("fs").existsSync(restoreFile)) {
    const backup = JSON.parse(
      await require("fs").promises.readFile(restoreFile, "utf8")
    );
    if (!Array.isArray(backup.titles) || backup.titles.length !== 891) {
      throw new Error("Recovery snapshot failed validation.");
    }

    const columns = [
      "id", "title", "original_title", "kind", "category", "country",
      "year", "description", "poster", "backdrop", "rating", "featured",
      "watch_url", "download_url"
    ];

    // PostgreSQL allows this batch size (889 x 14 = 12,446 parameters).
    const values = [];
    const tuples = backup.titles.map((item, index) => {
      const record = [
        Number(item.id), String(item.title || ""),
        String(item.original_title || ""), String(item.kind || "movie"),
        String(item.category || "أخرى"), String(item.country || ""),
        Number(item.year) || null, String(item.description || ""),
        String(item.poster || ""), String(item.backdrop || ""),
        Number(item.rating) || 0, Boolean(item.featured),
        String(item.watch_url || ""), String(item.download_url || "")
      ];
      if (!Number.isSafeInteger(record[0]) || !record[1] ||
          !["movie", "series"].includes(record[3])) {
        throw new Error("Recovery snapshot contains an invalid title.");
      }
      values.push(...record);
      const offset = index * columns.length;
      return "(" + record.map((_, i) => "$" + (offset + i + 1)).join(",") + ")";
    });

    const restored = await pool.query(
      `INSERT INTO titles (${columns.join(",")})
       VALUES ${tuples.join(",")}
       ON CONFLICT (id) DO NOTHING`,
      values
    );
    restoredFromBackup = restored.rowCount > 0;

    await pool.query(
      "INSERT INTO app_migrations(name) VALUES ($1) ON CONFLICT DO NOTHING",
      ["restore-titles-backup-2026-11-30-v2-self-healing"]
    );
    await pool.query(
      "SELECT setval(pg_get_serial_sequence('titles', 'id'), " +
      "GREATEST((SELECT COALESCE(MAX(id), 1) FROM titles), 1))"
    );

    const published = await pool.query(
      "SELECT COUNT(*)::int AS count FROM titles WHERE status = 'published'"
    );
    console.log(
      "Recovery library check: " + published.rows[0].count +
      " published titles; inserted " + restored.rowCount +
      " missing snapshot records."
    );
  }

  const { rows } = await pool.query(
    "SELECT COUNT(*)::int AS count FROM titles"
  );

  if (rows[0].count === 0 && !restoredFromBackup) {
    const samples = [
      {
        title: "ليلة في القاهرة",
        original_title: "A Night in Cairo",
        kind: "movie",
        category: "دراما",
        country: "مصر",
        year: 2024,
        description: "مثال تجريبي لبطاقة فيلم.",
        poster: "https://images.unsplash.com/photo-1489599849927-2ee91c9b7c2d",
        backdrop: "",
        rating: 8.1,
        featured: true,
        watch_url: "",
        download_url: ""
      },
      {
        title: "رحلة إلى المجهول",
        original_title: "Journey Unknown",
        kind: "movie",
        category: "مغامرة",
        country: "الولايات المتحدة",
        year: 2023,
        description: "محتوى تجريبي لتوضيح شكل صفحة تفاصيل الفيلم.",
        poster: "https://images.unsplash.com/photo-1440404653325-ab127d49abc1",
        backdrop: "",
        rating: 7.7,
        featured: true,
        watch_url: "",
        download_url: ""
      },
      {
        title: "حكايات المدينة",
        original_title: "City Stories",
        kind: "series",
        category: "اجتماعي",
        country: "مصر",
        year: 2025,
        description: "مسلسل تجريبي.",
        poster: "https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c",
        backdrop: "",
        rating: 8.4,
        featured: true,
        watch_url: "",
        download_url: ""
      },
      {
        title: "الملف الأخير",
        original_title: "The Final File",
        kind: "series",
        category: "غموض",
        country: "المملكة المتحدة",
        year: 2022,
        description: "بيانات عرض توضيحية فقط.",
        poster: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee",
        backdrop: "",
        rating: 7.9,
        featured: false,
        watch_url: "",
        download_url: ""
      }
    ];

    for (const item of samples) {
      await pool.query(
        `INSERT INTO titles
        (title, original_title, kind, category, country, year,
        description, poster, backdrop, rating, featured,
        watch_url, download_url)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          item.title,
          item.original_title,
          item.kind,
          item.category,
          item.country,
          item.year,
          item.description,
          item.poster,
          item.backdrop,
          item.rating,
          item.featured,
          item.watch_url,
          item.download_url
        ]
      );
    }
  }

  const adminEmail = String(process.env.ADMIN_EMAIL || "")
    .trim()
    .toLowerCase();

  const adminPassword = process.env.ADMIN_PASSWORD;

  if (adminEmail && adminPassword) {
    const existing = await pool.query(
      "SELECT id FROM users WHERE email = $1",
      [adminEmail]
    );

    if (existing.rowCount === 0) {
      const hash = await bcrypt.hash(adminPassword, 12);

      await pool.query(
        `INSERT INTO users
        (name, email, password_hash, role)
        VALUES ($1, $2, $3, 'admin')`,
        ["مدير الموقع", adminEmail, hash]
      );

      console.log("Admin account created:", adminEmail);
    }
  }
}

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));
app.get("/google1ba34f5535f197e2.html", (req, res) => {
  res.type("text/plain").send("google-site-verification: google1ba34f5535f197e2.html");
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false
});

function tokenFor(user) {
  return jwt.sign(
    {
      id: user.id,
      role: user.role,
      name: user.name
    },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
}

function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ")
    ? header.slice(7)
    : "";

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({
      error: "سجّل الدخول أولاً."
    });
  }
}

function admin(req, res, next) {
  if (req.user?.role !== "admin") {
    return res.status(403).json({
      error: "هذه الخاصية للمدير فقط."
    });
  }

  next();
}

function validHttpUrl(value) {
  if (!value) return true;

  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function cleanTitle(body = {}) {
  const fields = [
    "title",
    "original_title",
    "kind",
    "category",
    "country",
    "description",
    "poster",
    "backdrop",
    "watch_url",
    "download_url"
  ];

  const out = {};
  for (const field of fields) out[field] = String(body[field] ?? "").trim();
  const parseServers = (value, legacy, label) => {
    const lines = String(value || "").split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    const list = lines.map((line, i) => {
      const parts = line.split("|");
      const url = (parts.length > 1 ? parts.slice(1).join("|") : parts[0]).trim();
      const name = (parts.length > 1 ? parts[0] : "").trim() || (label + " " + (i + 1));
      if (!validHttpUrl(url)) throw new Error("تأكد من روابط السيرفرات؛ يجب أن تبدأ بـ http أو https.");
      return { name, url };
    });
    if (!list.length && legacy) list.push({ name: label, url: legacy });
    return list;
  };
  out.watch_servers = parseServers(body.watch_servers, out.watch_url, "سيرفر مشاهدة");
  out.download_servers = parseServers(body.download_servers, out.download_url, "سيرفر تحميل");
  out.year = Number(body.year) || null;
  out.rating = Math.max(0, Math.min(10, Number(body.rating) || 0));
  out.featured = Boolean(body.featured);

  if (!out.title || !["movie", "series"].includes(out.kind)) {
    throw new Error("العنوان ونوع المحتوى مطلوبان.");
  }

  for (const field of [
    "poster",
    "backdrop",
    "watch_url",
    "download_url"
  ]) {
    if (!validHttpUrl(out[field])) {
      throw new Error("يجب أن يبدأ الرابط بـ http أو https.");
    }
  }

  return out;
}

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

// تسجيل حساب جديد
app.post("/api/auth/register", authLimiter, asyncRoute(async (req, res) => {
  const { name, email, password } = req.body || {};

  const cleanEmail = String(email || "").trim().toLowerCase();

  if (
    !name ||
    String(name).trim().length < 2 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ||
    !password ||
    String(password).length < 8
  ) {
    return res.status(400).json({
      error: "أدخل اسمًا وبريدًا صحيحًا وكلمة مرور من 8 أحرف على الأقل."
    });
  }

  try {
    const hash = await bcrypt.hash(String(password), 12);

    const result = await pool.query(
      `INSERT INTO users(name, email, password_hash)
       VALUES($1, $2, $3)
       RETURNING id, name, email, role`,
      [String(name).trim(), cleanEmail, hash]
    );

    const user = result.rows[0];

    res.json({
      token: tokenFor(user),
      user
    });

  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        error: "هذا البريد مسجل بالفعل."
      });
    }

    throw error;
  }
}));

// تسجيل الدخول
app.post("/api/auth/login", authLimiter, asyncRoute(async (req, res) => {
  const { email, password } = req.body || {};

  const result = await pool.query(
    "SELECT * FROM users WHERE email = $1",
    [String(email || "").trim().toLowerCase()]
  );

  const user = result.rows[0];

  if (!user || !(await bcrypt.compare(
    String(password || ""),
    user.password_hash
  ))) {
    return res.status(401).json({
      error: "البريد الإلكتروني أو كلمة المرور غير صحيحة."
    });
  }

  res.json({
    token: tokenFor(user),
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role
    }
  });
}));


app.get("/api/club/random", auth, asyncRoute(async (req, res) => {
  const values=[], conditions=["status='published'"];
  if (["movie","series"].includes(String(req.query.kind||""))) { values.push(String(req.query.kind)); conditions.push("kind=$"+values.length); }
  if (req.query.category) { values.push(String(req.query.category).slice(0,80)); conditions.push("category=$"+values.length); }
  const result=await pool.query("SELECT id,title,kind,category,year,poster,rating FROM titles WHERE "+conditions.join(" AND ")+" ORDER BY RANDOM() LIMIT 1",values);
  if(!result.rowCount)return res.status(404).json({error:"مفيش أعمال مطابقة للاختيارات دي حاليًا."});
  res.json({title:result.rows[0]});
}));

app.get("/api/club/quiz", auth, asyncRoute(async (req,res)=>{
  const day=(await pool.query("SELECT CURRENT_DATE::text AS day")).rows[0].day;
  let result=await pool.query("SELECT question_date,question,options FROM club_daily_questions WHERE question_date=$1",[day]);
  if(!result.rowCount){
    const titles=await pool.query("SELECT id,title,year FROM titles WHERE status='published' AND year IS NOT NULL ORDER BY RANDOM() LIMIT 1");
    if(!titles.rowCount)return res.status(404).json({error:"لا توجد بيانات كافية لتحدي اليوم."});
    const target=titles.rows[0];
    const years=await pool.query("SELECT DISTINCT year FROM titles WHERE status='published' AND year IS NOT NULL ORDER BY year DESC LIMIT 12");
    const options=[...new Set([String(target.year),...years.rows.map(r=>String(r.year))])].sort(()=>Math.random()-.5).slice(0,4);
    await pool.query("INSERT INTO club_daily_questions(question_date,title_id,question,options,correct_answer) VALUES($1,$2,$3,$4::jsonb,$5) ON CONFLICT(question_date) DO NOTHING",[day,target.id,"في أي سنة صدر العمل: «"+target.title+"»؟",JSON.stringify(options),String(target.year)]);
    result=await pool.query("SELECT question_date,question,options FROM club_daily_questions WHERE question_date=$1",[day]);
  }
  const attempted=await pool.query("SELECT is_correct,points_awarded FROM club_quiz_attempts WHERE user_id=$1 AND question_date=$2",[req.user.id,day]);
  res.json({day:result.rows[0].question_date,question:result.rows[0].question,options:result.rows[0].options,attempted:!!attempted.rowCount,result:attempted.rows[0]||null});
}));

app.post("/api/club/quiz/answer", auth, asyncRoute(async(req,res)=>{
  const answer=String(req.body?.answer||"").slice(0,40);
  const q=await pool.query("SELECT question_date,correct_answer FROM club_daily_questions WHERE question_date=CURRENT_DATE");
  if(!q.rowCount)return res.status(404).json({error:"تحدي اليوم غير جاهز. افتح قسم التحدي أولًا."});
  const correct=answer===q.rows[0].correct_answer, points=correct?10:0, client=await pool.connect();
  try{
    await client.query("BEGIN");
    const inserted=await client.query("INSERT INTO club_quiz_attempts(user_id,question_date,is_correct,points_awarded) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,question_date) DO NOTHING RETURNING user_id",[req.user.id,q.rows[0].question_date,correct,points]);
    if(!inserted.rowCount){await client.query("ROLLBACK");return res.status(409).json({error:"جاوبت على تحدي النهارده بالفعل."});}
    if(points)await client.query("INSERT INTO member_scores(user_id,points) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET points=member_scores.points+EXCLUDED.points,updated_at=CURRENT_TIMESTAMP",[req.user.id,points]);
    await client.query("COMMIT");
  }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
  res.json({correct,points,message:correct?"إجابة صحيحة! كسبت 10 نقاط.":"إجابة غير صحيحة. حاول في تحدي بكرة."});
}));

app.get("/api/club/leaderboard", auth, asyncRoute(async(req,res)=>{
  const result=await pool.query("SELECT u.name,COALESCE(s.points,0)::int AS points FROM users u LEFT JOIN member_scores s ON s.user_id=u.id WHERE u.role<>'admin' ORDER BY points DESC,u.created_at ASC LIMIT 20");
  const mine=await pool.query("SELECT COALESCE(points,0)::int AS points FROM member_scores WHERE user_id=$1",[req.user.id]);
  res.json({leaders:result.rows,myPoints:mine.rows[0]?.points||0});
}));

app.post("/api/club/draw/enter", auth, asyncRoute(async(req,res)=>{
  const month=(await pool.query("SELECT TO_CHAR(CURRENT_DATE,'YYYY-MM') AS month")).rows[0].month;
  const result=await pool.query("INSERT INTO club_draw_entries(user_id,draw_month) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING user_id",[req.user.id,month]);
  res.json({entered:!!result.rowCount,month,message:result.rowCount?"تم تسجيل اشتراكك المجاني في سحب الشهر.":"أنت مشترك بالفعل في سحب الشهر."});
}));

app.get("/api/club/profile", auth, asyncRoute(async(req,res)=>{
  const result=await pool.query("SELECT u.name,u.email,u.created_at,COALESCE(s.points,0)::int AS points,CASE WHEN COALESCE(s.points,0)>=250 THEN 'أسطورة السينما' WHEN COALESCE(s.points,0)>=100 THEN 'ناقد سينمائي' WHEN COALESCE(s.points,0)>=30 THEN 'مستكشف السينما' ELSE 'عضو جديد' END AS level,(SELECT COUNT(*)::int FROM club_quiz_attempts a WHERE a.user_id=u.id AND a.is_correct) AS correct_answers,(SELECT COUNT(*)::int FROM club_draw_entries d WHERE d.user_id=u.id) AS draw_entries FROM users u LEFT JOIN member_scores s ON s.user_id=u.id WHERE u.id=$1",[req.user.id]);
  res.json({profile:result.rows[0]});
}));

// بيانات المستخدم الحالي
app.get("/api/me", auth, asyncRoute(async (req, res) => {
  const result = await pool.query(
    "SELECT id, name, email, role FROM users WHERE id = $1",
    [req.user.id]
  );

  if (!result.rows[0]) {
    return res.status(404).json({
      error: "المستخدم غير موجود."
    });
  }

  res.json({ user: result.rows[0] });
}));

// عرض الأفلام والمسلسلات
app.get("/api/titles", asyncRoute(async (req, res) => {
  const {
    q = "",
    kind = "",
    category = "",
    sort = "new"
  } = req.query;

  const conditions = ["status = 'published'"];
  const values = [];

  if (q) {
    values.push(`%${String(q)}%`);
    const n = values.length;

    conditions.push(
      `(title ILIKE $${n} OR original_title ILIKE $${n} OR description ILIKE $${n})`
    );
  }

  if (kind && ["movie", "series"].includes(kind)) {
    values.push(kind);
    conditions.push(`kind = $${values.length}`);
  }

  if (category) {
    values.push(String(category));
    conditions.push(`category = $${values.length}`);
  }

  let orderBy = "featured DESC, created_at DESC";

  if (sort === "rating") {
    orderBy = "rating DESC, created_at DESC";
  } else if (sort === "old") {
    orderBy = "year ASC NULLS LAST, created_at ASC";
  }

  const result = await pool.query(
    `SELECT id, title, original_title, kind, category,
      country, year, description, poster, backdrop,
      rating, featured, watch_url, download_url
     FROM titles
     WHERE ${conditions.join(" AND ")}
     ORDER BY ${orderBy}`,
    values
  );

  res.json({ titles: result.rows });
}));

// جلب وتوحيد بيانات طاقم العمل من TMDB للأفلام والمسلسلات
async function fetchTitleCredits(title) {
  const endpoint = title.kind === "movie" ? `movie/${title.tmdb_id}` : `tv/${title.tmdb_id}`;
  const detail = await tmdbRequest(`${endpoint}?language=ar-SA&append_to_response=credits`);
  let castSource = detail.credits?.cast || [];
  let crewSource = detail.credits?.crew || [];

  // بيانات المسلسلات المجمعة أدق في الأدوار المتكررة عبر المواسم.
  if (title.kind === "series") {
    try {
      const aggregate = await tmdbRequest(`tv/${title.tmdb_id}/aggregate_credits?language=ar-SA`);
      if (Array.isArray(aggregate.cast) && aggregate.cast.length) castSource = aggregate.cast;
      if (Array.isArray(aggregate.crew) && aggregate.crew.length) crewSource = aggregate.crew;
    } catch (error) {
      console.warn("TMDB aggregate credits unavailable:", error.message);
    }
  }

  const cast = castSource.slice(0, 100).map(person => {
    const role = person.character ||
      (Array.isArray(person.roles) ? person.roles.map(item => item.character).filter(Boolean).join(" / ") : "");
    return {
      name: person.name || "",
      character: role,
      profile: person.profile_path ? `https://image.tmdb.org/t/p/w185${person.profile_path}` : ""
    };
  }).filter(person => person.name);

  const jobsFor = person => person.job ? [person.job] : (person.jobs || []).map(item => item.job).filter(Boolean);
  const directors = crewSource
    .filter(person => jobsFor(person).some(job => ["Director", "Series Director"].includes(job)))
    .map(person => person.name).filter(Boolean);
  if (title.kind === "series" && Array.isArray(detail.created_by)) {
    directors.push(...detail.created_by.map(person => person.name).filter(Boolean));
  }

  const writers = crewSource
    .filter(person => jobsFor(person).some(job => ["Writer", "Screenplay", "Story", "Teleplay", "Creator"].includes(job)))
    .map(person => person.name).filter(Boolean);
  const producers = crewSource
    .filter(person => jobsFor(person).some(job => ["Producer", "Executive Producer", "Co-Producer"].includes(job)))
    .map(person => person.name).filter(Boolean);
  const companies = (detail.production_companies || []).map(company => company.name).filter(Boolean);

  const updated = await pool.query(
    `UPDATE titles SET cast_members=$1::jsonb, directors=$2::jsonb, writers=$3::jsonb,
      producers=$4::jsonb, production_companies=$5::jsonb, runtime=$6,
      seasons_count=$7, episodes_count=$8, metadata_updated_at=CURRENT_TIMESTAMP
     WHERE id=$9 RETURNING *`,
    [
      JSON.stringify(cast),
      JSON.stringify([...new Set(directors)]),
      JSON.stringify([...new Set(writers)]),
      JSON.stringify([...new Set(producers)]),
      JSON.stringify([...new Set(companies)]),
      title.kind === "movie" ? (detail.runtime || null) : (detail.episode_run_time?.[0] || null),
      title.kind === "series" ? (detail.number_of_seasons || null) : null,
      title.kind === "series" ? (detail.number_of_episodes || null) : null,
      title.id
    ]
  );
  return updated.rows[0];
}

// تفاصيل فيلم أو مسلسل: تحميل بيانات الطاقم تلقائيًا عند الحاجة
app.get("/api/titles/:id", asyncRoute(async (req, res) => {
  const result = await pool.query(
    "SELECT * FROM titles WHERE id = $1 AND status = 'published'",
    [req.params.id]
  );
  if (!result.rows[0]) return res.status(404).json({ error: "المحتوى غير موجود." });

  let title = result.rows[0];
  const hasCredits = (Array.isArray(title.cast_members) && title.cast_members.length) ||
    (Array.isArray(title.directors) && title.directors.length) ||
    (Array.isArray(title.writers) && title.writers.length) ||
    (Array.isArray(title.producers) && title.producers.length);

  if (title.tmdb_id && TMDB_ACCESS_TOKEN && (!title.metadata_updated_at || !hasCredits)) {
    try {
      title = await fetchTitleCredits(title);
    } catch (error) {
      console.error("TMDB credits lookup failed:", error.message);
    }
  }
  res.json({ title });
}));

// مطابقة العمل مع TMDB عند غياب المعرّف، مع قبول التطابق الدقيق فقط لتجنب ربط فيلم خاطئ.
function normalizeTitleForMatch(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

async function resolveMissingTmdbId(title) {
  if (title.tmdb_id) return Number(title.tmdb_id);
  const mediaPath = title.kind === "movie" ? "movie" : "tv";
  const candidates = [...new Set([title.original_title, title.title].filter(Boolean))];

  for (const query of candidates) {
    const yearParam = title.year
      ? (title.kind === "movie" ? `&year=${encodeURIComponent(title.year)}` : `&first_air_date_year=${encodeURIComponent(title.year)}`)
      : "";
    const data = await tmdbRequest(`search/${mediaPath}?query=${encodeURIComponent(query)}&language=ar-SA&page=1&include_adult=false${yearParam}`);
    const wanted = normalizeTitleForMatch(query);
    const match = (data.results || []).find(item => {
      const names = [item.title, item.name, item.original_title, item.original_name]
        .map(normalizeTitleForMatch).filter(Boolean);
      if (!names.includes(wanted)) return false;
      const date = item.release_date || item.first_air_date || "";
      const foundYear = Number(date.slice(0, 4)) || null;
      return !title.year || !foundYear || Number(title.year) === foundYear;
    });
    if (match?.id) {
      const saved = await pool.query(
        "UPDATE titles SET tmdb_id = $1 WHERE id = $2 AND (tmdb_id IS NULL OR tmdb_id <> $1) RETURNING tmdb_id",
        [match.id, title.id]
      );
      return Number(saved.rows[0]?.tmdb_id || match.id);
    }
  }
  return null;
}

// منصات المشاهدة الرسمية: بيانات التوفر من TMDB/JustWatch، وروابط العروض حسب الدولة.
const watchProvidersCache = new Map();
app.get("/api/titles/:id/watch-providers", asyncRoute(async (req, res) => {
  const result = await pool.query(
    "SELECT id, title, original_title, year, kind, tmdb_id FROM titles WHERE id = $1 AND status = 'published'",
    [req.params.id]
  );
  const title = result.rows[0];
  if (!title) return res.status(404).json({ error: "المحتوى غير موجود." });

  let tmdbId = Number(title.tmdb_id) || null;
  if (!tmdbId) tmdbId = await resolveMissingTmdbId(title);
  if (!tmdbId) {
    return res.json({
      available: false, regions: [], matched: false,
      message: "تعذر مطابقة هذا العمل بدقة مع قاعدة TMDB؛ لم نعرض روابط قد تخص عملًا آخر.",
      attribution: "بيانات التوفر مقدمة من JustWatch عبر TMDB."
    });
  }

  const cacheKey = title.kind + ":" + tmdbId + ":ALL";
  const cached = watchProvidersCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return res.json(cached.data);

  const mediaPath = title.kind === "movie" ? "movie" : "tv";
  let data = await tmdbRequest(`${mediaPath}/${tmdbId}/watch/providers`);
  let groups = data.results || {};

  // لو المعرّف القديم لا يعيد أي عروض، أعد المطابقة بالاسم والسنة مرة واحدة.
  const hasProviders = Object.values(groups).some(p =>
    ["flatrate", "free", "ads", "rent", "buy"].some(key => Array.isArray(p?.[key]) && p[key].length)
  );
  if (!hasProviders && title.tmdb_id) {
    const matchedId = await resolveMissingTmdbId({ ...title, tmdb_id: null });
    if (matchedId && matchedId !== tmdbId) {
      tmdbId = matchedId;
      data = await tmdbRequest(`${mediaPath}/${tmdbId}/watch/providers`);
      groups = data.results || {};
    }
  }

  const regions = Object.entries(groups).map(([region, providers]) => ({
    region,
    providers,
    link: providers?.link || ""
  })).filter(item => {
    const p = item.providers || {};
    return ["flatrate", "free", "ads", "rent", "buy"].some(key => Array.isArray(p[key]) && p[key].length);
  }).sort((a, b) => a.region.localeCompare(b.region));

  const response = {
    available: regions.length > 0,
    regions,
    matched: true,
    message: regions.length ? "" : "لم تُسجّل TMDB/JustWatch عروض مشاهدة لهذا العمل حاليًا. هذا لا يؤكد عدم توفره على جميع المنصات.",
    attribution: "بيانات التوفر مقدمة من JustWatch عبر TMDB."
  };
  watchProvidersCache.set(cacheKey, { data: response, expiresAt: Date.now() + 6 * 60 * 60 * 1000 });
  res.json(response);
}));

// تحديث دفعة من بيانات الطاقم للأعمال الموجودة مسبقًا دون إعادة استيرادها
app.post("/api/admin/tmdb/refresh-credits", auth, admin, asyncRoute(async (req, res) => {
  const afterId = Math.max(0, Number(req.body?.after_id) || 0);
  const limit = Math.min(10, Math.max(1, Number(req.body?.limit) || 10));
  const result = await pool.query(
    `SELECT * FROM titles
     WHERE tmdb_id IS NOT NULL AND id > $1
     ORDER BY id ASC LIMIT $2`,
    [afterId, limit + 1]
  );
  const batch = result.rows.slice(0, limit);
  let updated = 0;
  let failed = 0;
  for (const title of batch) {
    try {
      await fetchTitleCredits(title);
      updated++;
    } catch (error) {
      failed++;
      console.error(`Credits refresh failed for title ${title.id}:`, error.message);
    }
  }
  res.json({
    updated, failed,
    next_after_id: batch.length ? Number(batch[batch.length - 1].id) : afterId,
    has_more: result.rows.length > limit
  });
}));

// التصنيفات
app.get("/api/categories", asyncRoute(async (req, res) => {
  const result = await pool.query(
    `SELECT DISTINCT category
     FROM titles
     WHERE status = 'published'
     ORDER BY category`
  );

  res.json({
    categories: result.rows.map(row => row.category)
  });
}));

// عرض المفضلة
app.get("/api/favorites", auth, asyncRoute(async (req, res) => {
  const result = await pool.query(
    `SELECT t.*
     FROM titles t
     JOIN favorites f ON f.title_id = t.id
     WHERE f.user_id = $1
     ORDER BY f.created_at DESC`,
    [req.user.id]
  );

  res.json({ titles: result.rows });
}));

// إضافة أو إزالة المفضلة
app.post("/api/favorites/:id", auth, asyncRoute(async (req, res) => {
  const existing = await pool.query(
    `SELECT 1 FROM favorites
     WHERE user_id = $1 AND title_id = $2`,
    [req.user.id, req.params.id]
  );

  if (existing.rowCount) {
    await pool.query(
      `DELETE FROM favorites
       WHERE user_id = $1 AND title_id = $2`,
      [req.user.id, req.params.id]
    );

    return res.json({ favorite: false });
  }

  const inserted = await pool.query(
    `INSERT INTO favorites(user_id, title_id)
     SELECT $1, id FROM titles WHERE id = $2
     ON CONFLICT(user_id, title_id) DO NOTHING
     RETURNING title_id`,
    [req.user.id, req.params.id]
  );

  if (!inserted.rowCount) {
    const titleExists = await pool.query(
      "SELECT 1 FROM titles WHERE id = $1",
      [req.params.id]
    );

    if (!titleExists.rowCount) {
      return res.status(404).json({
        error: "المحتوى غير موجود."
      });
    }
  }

  res.json({ favorite: true });
}));

// تسجيل المشاهدة
app.post("/api/history/:id", auth, asyncRoute(async (req, res) => {
  const result = await pool.query(
    `INSERT INTO watch_history(user_id, title_id, watched_at)
     SELECT $1, id, CURRENT_TIMESTAMP
     FROM titles
     WHERE id = $2
     ON CONFLICT(user_id, title_id)
     DO UPDATE SET watched_at = CURRENT_TIMESTAMP
     RETURNING title_id`,
    [req.user.id, req.params.id]
  );

  if (!result.rowCount) {
    return res.status(404).json({
      error: "المحتوى غير موجود."
    });
  }

  res.json({ ok: true });
}));

// سجل المشاهدة
app.get("/api/history", auth, asyncRoute(async (req, res) => {
  const result = await pool.query(
    `SELECT t.*, h.watched_at
     FROM titles t
     JOIN watch_history h ON h.title_id = t.id
     WHERE h.user_id = $1
     ORDER BY h.watched_at DESC`,
    [req.user.id]
  );

  res.json({ titles: result.rows });
}));

// لوحة المدير: عرض المحتوى
app.get("/api/admin/titles", auth, admin, asyncRoute(async (req, res) => {
  const result = await pool.query(
    "SELECT * FROM titles ORDER BY created_at DESC"
  );

  res.json({ titles: result.rows });
}));


// TMDB: طلب آمن من الخادم باستخدام Read Access Token
async function tmdbRequest(endpoint) {
  if (!TMDB_ACCESS_TOKEN) {
    const error = new Error("أضف TMDB_ACCESS_TOKEN في إعدادات Vercel أولاً.");
    error.status = 503;
    throw error;
  }

  const response = await fetch(`https://api.themoviedb.org/3/${endpoint}`, {
    headers: {
      Authorization: `Bearer ${TMDB_ACCESS_TOKEN}`,
      accept: "application/json"
    }
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.status_message || "تعذر الاتصال بخدمة TMDB.");
    error.status = response.status === 401 ? 502 : 502;
    throw error;
  }
  return data;
}

// مزامنة أقسام التريند والأحدث تلقائيًا من TMDB إلى Neon كل 6 ساعات.
async function syncDiscoveryData() {
  const client = await pool.connect();
  let locked = false;
  try {
    const lockResult = await client.query(
      "SELECT pg_try_advisory_lock(927451) AS locked"
    );
    locked = Boolean(lockResult.rows[0]?.locked);
    if (!locked) return;

    const cached = await client.query(
      "SELECT updated_at FROM tmdb_discovery_cache WHERE cache_key = 'homepage'"
    );
    const lastUpdated = cached.rows[0]?.updated_at
      ? new Date(cached.rows[0].updated_at).getTime()
      : 0;
    if (lastUpdated && Date.now() - lastUpdated < 6 * 60 * 60 * 1000) return;

    const feeds = [
      { tag: "trending_movies", kind: "movie", endpoint: "trending/movie/week?language=ar-SA" },
      { tag: "latest_movies", kind: "movie", endpoint: "movie/now_playing?language=ar-SA&region=EG&page=1" },
      { tag: "trending_series", kind: "series", endpoint: "trending/tv/week?language=ar-SA" },
      { tag: "latest_series", kind: "series", endpoint: "tv/on_the_air?language=ar-SA&page=1" }
    ];
    const responses = await Promise.all(feeds.map(feed => tmdbRequest(feed.endpoint)));

    for (let index = 0; index < feeds.length; index++) {
      const feed = feeds[index];
      const items = (responses[index].results || []).slice(0, 20);

      await client.query(
        "UPDATE titles SET discovery_tags = array_remove(discovery_tags, $1) WHERE $1 = ANY(discovery_tags)",
        [feed.tag]
      );

      for (let rank = 0; rank < items.length; rank++) {
        const item = items[rank];
        const title = item.title || item.name || "";
        if (!title || !item.id) continue;
        const releaseDate = item.release_date || item.first_air_date || "";
        const poster = item.poster_path
          ? "https://image.tmdb.org/t/p/w500" + item.poster_path : "";
        const backdrop = item.backdrop_path
          ? "https://image.tmdb.org/t/p/w1280" + item.backdrop_path : "";
        const country = Array.isArray(item.origin_country)
          ? item.origin_country.join("، ") : "";

        await client.query(
          `INSERT INTO titles
            (title, original_title, kind, category, country, year, description,
             poster, backdrop, rating, featured, tmdb_id, discovery_tags, discovery_positions)
           VALUES ($1,$2,$3,'أخرى',$4,$5,$6,$7,$8,$9,FALSE,$10,ARRAY[$11]::text[],jsonb_build_object($11,$12))
           ON CONFLICT (tmdb_id, kind) WHERE tmdb_id IS NOT NULL
           DO UPDATE SET
             discovery_tags = CASE
               WHEN $11 = ANY(titles.discovery_tags) THEN titles.discovery_tags
               ELSE array_append(titles.discovery_tags, $11)
             END,
             discovery_positions = jsonb_set(
               COALESCE(titles.discovery_positions, '{}'::jsonb),
               ARRAY[$11]::text[], to_jsonb($12::integer), true
             )`,
          [
            title,
            item.original_title || item.original_name || title,
            feed.kind,
            country,
            Number(releaseDate.slice(0, 4)) || null,
            item.overview || "",
            poster,
            backdrop,
            Math.max(0, Math.min(10, Number(item.vote_average) || 0)),
            item.id,
            feed.tag,
            rank + 1
          ]
        );
      }
    }

    await client.query(
      `INSERT INTO tmdb_discovery_cache(cache_key, updated_at)
       VALUES ('homepage', CURRENT_TIMESTAMP)
       ON CONFLICT (cache_key) DO UPDATE SET updated_at = CURRENT_TIMESTAMP`
    );
  } finally {
    if (locked) {
      await client.query("SELECT pg_advisory_unlock(927451)").catch(() => {});
    }
    client.release();
  }
}

app.get("/api/discovery", asyncRoute(async (req, res) => {
  try {
    await syncDiscoveryData();
  } catch (error) {
    console.warn("TMDB discovery refresh failed; serving cached titles:", error.message);
  }

  const groups = {};
  const feeds = [
    ["trending_movies", "movie"],
    ["latest_movies", "movie"],
    ["trending_series", "series"],
    ["latest_series", "series"]
  ];
  for (const [tag, kind] of feeds) {
    const result = await pool.query(
      `SELECT id, title, original_title, kind, category, country, year,
              description, poster, backdrop, rating, featured, watch_url, download_url
       FROM titles
       WHERE status = 'published' AND kind = $2 AND $1 = ANY(discovery_tags)
       ORDER BY (discovery_positions->>$1)::integer ASC NULLS LAST, rating DESC
       LIMIT 20`,
      [tag, kind]
    );
    groups[tag] = result.rows;
  }

  const cache = await pool.query(
    "SELECT updated_at FROM tmdb_discovery_cache WHERE cache_key = 'homepage'"
  );
  res.set("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
  res.json({
    groups,
    updated_at: cache.rows[0]?.updated_at || null,
    source: "TMDB"
  });
}));

// البحث عن فيلم أو مسلسل من داخل لوحة الأدمن
app.get("/api/admin/tmdb/search", auth, admin, asyncRoute(async (req, res) => {
  const query = String(req.query.q || "").trim();
  const kind = String(req.query.kind || "movie");
  if (query.length < 2 || !["movie", "series"].includes(kind)) {
    return res.status(400).json({ error: "اكتب اسمًا من حرفين على الأقل واختر نوع المحتوى." });
  }

  const endpoint = kind === "movie" ? "search/movie" : "search/tv";
  const data = await tmdbRequest(`${endpoint}?query=${encodeURIComponent(query)}&language=ar-SA&page=1&include_adult=false`);
  res.json({
    results: (data.results || []).slice(0, 10).map(item => ({
      tmdb_id: item.id,
      title: item.title || item.name || "",
      original_title: item.original_title || item.original_name || "",
      year: (item.release_date || item.first_air_date || "").slice(0, 4),
      rating: item.vote_average || 0,
      description: item.overview || "",
      poster: item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : "",
      kind
    }))
  });
}));

// استيراد جماعي مصنّف حسب بلد الإنتاج (20 عملاً في كل صفحة)
app.post("/api/admin/tmdb/import-page", auth, admin, asyncRoute(async (req, res) => {
  const kind = String(req.body?.kind || "movie");
  const list = String(req.body?.list || "popular");
  const region = String(req.body?.region || "all");
  const page = Number(req.body?.page || 1);
  const allowedLists = kind === "movie"
    ? ["popular", "top_rated", "now_playing", "upcoming"]
    : ["popular", "top_rated", "on_the_air", "airing_today"];
  if (!["movie", "series"].includes(kind) ||
      !["all", "egypt", "foreign"].includes(region) ||
      !allowedLists.includes(list) ||
      (region !== "all" && !["popular", "top_rated"].includes(list)) ||
      !Number.isInteger(page) || page < 1 || page > 500) {
    return res.status(400).json({ error: "اختيارات الاستيراد غير صحيحة." });
  }

  const endpointKind = kind === "movie" ? "movie" : "tv";
  let endpoint;
  if (region === "all") {
    endpoint = `${endpointKind}/${list}?language=ar-SA&page=${page}&include_adult=false`;
  } else {
    const sort = list === "top_rated" ? "vote_average.desc" : "popularity.desc";
    const countryFilter = region === "egypt"
      ? "EG"
      : "US|GB|CA|AU|NZ|FR|DE|IT|ES|IN|JP|KR|TR|BR|MX|CN|HK|TH|ID|PL|SE|NO|DK|NL|BE|CH|AT|IE|ZA|NG|AR|CL|CO|PT|GR|SA|AE|MA|TN|LB|SY|IQ|JO";
    const minimumVotes = list === "top_rated" ? "&vote_count.gte=50" : "";
    endpoint = `discover/${endpointKind}?language=ar-SA&page=${page}&include_adult=false&sort_by=${sort}&with_origin_country=${encodeURIComponent(countryFilter)}${minimumVotes}`;
  }

  const data = await tmdbRequest(endpoint);
  let imported = 0;
  let skipped = 0;
  for (const item of (data.results || [])) {
    const title = item.title || item.name || "";
    if (!title || !item.id) { skipped++; continue; }
    const releaseDate = item.release_date || item.first_air_date || "";
    const poster = item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : "";
    const backdrop = item.backdrop_path ? `https://image.tmdb.org/t/p/w1280${item.backdrop_path}` : "";
    const country = region === "egypt" ? "مصر" : region === "foreign" ? "أجنبي" : (item.origin_country || []).join("، ");
    const result = await pool.query(
      `INSERT INTO titles
        (title, original_title, kind, category, country, year, description,
         poster, backdrop, rating, featured, tmdb_id)
       VALUES ($1,$2,$3,'أخرى',$4,$5,$6,$7,$8,$9,FALSE,$10)
       ON CONFLICT (tmdb_id, kind) WHERE tmdb_id IS NOT NULL DO NOTHING
       RETURNING id`,
      [title, item.original_title || item.original_name || title, kind, country,
       Number(releaseDate.slice(0, 4)) || null, item.overview || "",
       poster, backdrop, Math.max(0, Math.min(10, Number(item.vote_average) || 0)),
       item.id]
    );
    if (result.rowCount) imported++;
    else skipped++;
  }
  res.json({ ok: true, page, total: (data.results || []).length, imported, skipped,
    total_pages: Math.min(Number(data.total_pages) || 1, 500) });
}));

// استيراد بيانات العمل المختار إلى مكتبة CINEMA PLUS
app.post("/api/admin/tmdb/import", auth, admin, asyncRoute(async (req, res) => {
  const tmdbId = Number(req.body?.tmdb_id);
  const kind = String(req.body?.kind || "");
  if (!Number.isSafeInteger(tmdbId) || tmdbId < 1 || !["movie", "series"].includes(kind)) {
    return res.status(400).json({ error: "بيانات العمل غير صحيحة." });
  }

  const duplicate = await pool.query(
    "SELECT id FROM titles WHERE tmdb_id = $1 AND kind = $2",
    [tmdbId, kind]
  );
  if (duplicate.rowCount) {
    return res.status(409).json({ error: "هذا العمل موجود بالفعل في مكتبتك." });
  }

  const endpoint = kind === "movie" ? `movie/${tmdbId}` : `tv/${tmdbId}`;
  const detail = await tmdbRequest(`${endpoint}?language=ar-SA`);
  const title = detail.title || detail.name || "";
  if (!title) return res.status(404).json({ error: "لم يتم العثور على بيانات العمل." });

  const releaseDate = detail.release_date || detail.first_air_date || "";
  const country = detail.production_countries?.[0]?.name || detail.origin_country?.[0] || "";
  const category = (detail.genres || []).map(genre => genre.name).filter(Boolean).join("، ") || "أخرى";
  const poster = detail.poster_path ? `https://image.tmdb.org/t/p/w500${detail.poster_path}` : "";
  const backdrop = detail.backdrop_path ? `https://image.tmdb.org/t/p/w1280${detail.backdrop_path}` : "";

  const inserted = await pool.query(
    `INSERT INTO titles
      (title, original_title, kind, category, country, year, description,
       poster, backdrop, rating, featured, tmdb_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,FALSE,$11)
     RETURNING id`,
    [
      title,
      detail.original_title || detail.original_name || title,
      kind,
      category,
      country,
      Number(releaseDate.slice(0, 4)) || null,
      detail.overview || "",
      poster,
      backdrop,
      Math.max(0, Math.min(10, Number(detail.vote_average) || 0)),
      tmdbId
    ]
  );

  res.status(201).json({ ok: true, id: inserted.rows[0].id, title });
}));

// استعادة نسخة المكتبة الاحتياطية بأمان دون حذف أو استبدال بيانات موجودة.
app.post("/api/admin/restore-library", auth, admin, asyncRoute(async (req, res) => {
  const source = req.body?.titles;
  if (!Array.isArray(source) || source.length === 0 || source.length > 1000) {
    return res.status(400).json({ error: "ملف النسخة الاحتياطية غير صالح أو لا يحتوي على أعمال." });
  }

  const client = await pool.connect();
  let imported = 0;
  let merged = 0;
  let skipped = 0;
  try {
    await client.query("BEGIN");
    for (const raw of source) {
      const title = String(raw?.title || "").trim().slice(0, 500);
      const kind = String(raw?.kind || "");
      if (!title || !["movie", "series"].includes(kind)) { skipped++; continue; }

      const yearValue = Number(raw.year);
      const year = Number.isInteger(yearValue) && yearValue >= 1800 && yearValue <= 2200 ? yearValue : null;
      const ratingValue = Number(raw.rating);
      const rating = Number.isFinite(ratingValue) ? Math.max(0, Math.min(10, ratingValue)) : 0;
      const urlOrEmpty = value => {
        const valueText = String(value || "").trim();
        if (!valueText) return "";
        try {
          const parsed = new URL(valueText);
          return ["http:", "https:"].includes(parsed.protocol) ? valueText : "";
        } catch { return ""; }
      };
      const values = [
        title,
        String(raw.original_title || title).trim().slice(0, 500),
        kind,
        String(raw.category || "أخرى").trim().slice(0, 120) || "أخرى",
        String(raw.country || "").trim().slice(0, 160),
        year,
        String(raw.description || "").trim().slice(0, 12000),
        urlOrEmpty(raw.poster),
        urlOrEmpty(raw.backdrop),
        rating,
        raw.featured === true,
        urlOrEmpty(raw.watch_url),
        urlOrEmpty(raw.download_url)
      ];

      const existing = await client.query(
        `SELECT id FROM titles
         WHERE kind = $1 AND lower(title) = lower($2)
           AND year IS NOT DISTINCT FROM $3
         ORDER BY id LIMIT 1`,
        [kind, title, year]
      );

      if (existing.rowCount) {
        const update = await client.query(
          `UPDATE titles SET
             original_title = CASE WHEN COALESCE(original_title,'') = '' THEN $1 ELSE original_title END,
             category = CASE WHEN COALESCE(category,'أخرى') = 'أخرى' AND $2 <> 'أخرى' THEN $2 ELSE category END,
             country = CASE WHEN COALESCE(country,'') = '' THEN $3 ELSE country END,
             description = CASE WHEN COALESCE(description,'') = '' THEN $4 ELSE description END,
             poster = CASE WHEN COALESCE(poster,'') = '' THEN $5 ELSE poster END,
             backdrop = CASE WHEN COALESCE(backdrop,'') = '' THEN $6 ELSE backdrop END,
             rating = CASE WHEN COALESCE(rating,0) = 0 THEN $7 ELSE rating END,
             featured = featured OR $8,
             watch_url = CASE WHEN COALESCE(watch_url,'') = '' THEN $9 ELSE watch_url END,
             download_url = CASE WHEN COALESCE(download_url,'') = '' THEN $10 ELSE download_url END
           WHERE id = $11`,
          [values[1],values[3],values[4],values[6],values[7],values[8],values[9],values[10],values[11],values[12],existing.rows[0].id]
        );
        merged += update.rowCount ? 1 : 0;
      } else {
        const legacyIdValue = Number(raw.id);
        const legacyId = Number.isSafeInteger(legacyIdValue) && legacyIdValue > 0 ? legacyIdValue : null;
        const idAvailable = legacyId
          ? await client.query("SELECT 1 FROM titles WHERE id = $1", [legacyId])
          : { rowCount: 1 };
        if (legacyId && !idAvailable.rowCount) {
          await client.query(
            `INSERT INTO titles
             (id, title, original_title, kind, category, country, year, description,
              poster, backdrop, rating, featured, watch_url, download_url)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
            [legacyId, ...values]
          );
        } else {
          await client.query(
            `INSERT INTO titles
             (title, original_title, kind, category, country, year, description,
              poster, backdrop, rating, featured, watch_url, download_url)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
            values
          );
        }
        imported++;
      }
    }
    await client.query(
      "SELECT setval(pg_get_serial_sequence('titles','id'), GREATEST(COALESCE((SELECT MAX(id) FROM titles), 1), 1), true)"
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
  res.json({ ok: true, received: source.length, imported, merged, skipped });
}));

// لوحة المدير: إضافة فيلم أو مسلسل
app.post("/api/admin/titles", auth, admin, asyncRoute(async (req, res) => {
  const t = cleanTitle(req.body);

  const result = await pool.query(
    `INSERT INTO titles
    (title, original_title, kind, category, country, year,
     description, poster, backdrop, rating, featured,
     watch_url, download_url, watch_servers, download_servers)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
     RETURNING id`,
    [
      t.title,
      t.original_title,
      t.kind,
      t.category,
      t.country,
      t.year,
      t.description,
      t.poster,
      t.backdrop,
      t.rating,
      t.featured,
      t.watch_url,
      t.download_url,
      JSON.stringify(t.watch_servers),
      JSON.stringify(t.download_servers)
    ]
  );

  res.status(201).json({
    id: result.rows[0].id
  });
}));

// لوحة المدير: تعديل المحتوى
app.put("/api/admin/titles/:id", auth, admin, asyncRoute(async (req, res) => {
  const t = cleanTitle(req.body);

  const result = await pool.query(
    `UPDATE titles SET
      title=$1,
      original_title=$2,
      kind=$3,
      category=$4,
      country=$5,
      year=$6,
      description=$7,
      poster=$8,
      backdrop=$9,
      rating=$10,
      featured=$11,
      watch_url=$12,
      download_url=$13,
      watch_servers=$14::jsonb,
      download_servers=$15::jsonb
     WHERE id=$16
     RETURNING id`,
    [
      t.title,
      t.original_title,
      t.kind,
      t.category,
      t.country,
      t.year,
      t.description,
      t.poster,
      t.backdrop,
      t.rating,
      t.featured,
      t.watch_url,
      t.download_url,
      JSON.stringify(t.watch_servers),
      JSON.stringify(t.download_servers),
      req.params.id
    ]
  );

  if (!result.rowCount) {
    return res.status(404).json({
      error: "المحتوى غير موجود."
    });
  }

  res.json({ ok: true });
}));

// لوحة المدير: حذف المحتوى
app.delete("/api/admin/titles/:id", auth, admin, asyncRoute(async (req, res) => {
  const result = await pool.query(
    "DELETE FROM titles WHERE id = $1 RETURNING id",
    [req.params.id]
  );

  if (!result.rowCount) {
    return res.status(404).json({
      error: "المحتوى غير موجود."
    });
  }

  res.json({ ok: true });
}));

// صفحات تفاصيل مستقلة مع بيانات SEO تُرسل من الخادم حتى تقرأها محركات البحث مباشرة.
app.get(["/title/:id", "/movie/:id"], asyncRoute(async (req, res) => {
  const result = await pool.query(
    "SELECT id, title, original_title, kind, category, year, description, poster FROM titles WHERE id = $1 AND status = 'published'",
    [req.params.id]
  );
  const title = result.rows[0];
  if (!title) {
    return res.status(404).type("text/plain; charset=utf-8").send("المحتوى غير موجود");
  }

  const siteUrl = "https://cinema-plus-silk.vercel.app";
  const canonical = siteUrl + "/title/" + encodeURIComponent(title.id);
  const pageTitle = String(title.title || "CINEMA PLUS").trim() +
    (title.year ? " (" + title.year + ")" : "") + " | CINEMA PLUS";
  const description = String(title.description || "").replace(/\s+/g, " ").trim().slice(0, 300) ||
    "اكتشف تفاصيل " + (title.kind === "movie" ? "الفيلم" : "المسلسل") + " على CINEMA PLUS.";
  const imageUrl = /^https?:\/\//i.test(title.poster || "") ? title.poster : "";
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const schema = {
    "@context": "https://schema.org",
    "@type": title.kind === "movie" ? "Movie" : "TVSeries",
    "name": title.title,
    "alternateName": title.original_title || undefined,
    "url": canonical,
    "description": description,
    "inLanguage": "ar",
    "image": imageUrl || undefined,
    "datePublished": title.year ? String(title.year) : undefined,
    "genre": title.category || undefined
  };
  const jsonLd = JSON.stringify(schema, null, 2).replace(/</g, "\\u003c");
  const headTags = [
    '<title>' + escapeHtml(pageTitle) + '</title>',
    '<meta name="description" content="' + escapeHtml(description) + '">',
    '<link rel="canonical" href="' + escapeHtml(canonical) + '">',
    '<meta name="robots" content="index,follow,max-image-preview:large">',
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="CINEMA PLUS">',
    '<meta property="og:locale" content="ar_EG">',
    '<meta property="og:title" content="' + escapeHtml(pageTitle) + '">',
    '<meta property="og:description" content="' + escapeHtml(description) + '">',
    '<meta property="og:url" content="' + escapeHtml(canonical) + '">',
    imageUrl ? '<meta property="og:image" content="' + escapeHtml(imageUrl) + '">' : '',
    '<meta name="twitter:card" content="' + (imageUrl ? 'summary_large_image' : 'summary') + '">',
    '<meta name="twitter:title" content="' + escapeHtml(pageTitle) + '">',
    '<meta name="twitter:description" content="' + escapeHtml(description) + '">',
    imageUrl ? '<meta name="twitter:image" content="' + escapeHtml(imageUrl) + '">' : '',
    '<script type="application/ld+json">' + jsonLd + '</script>'
  ].filter(Boolean).join("\n  ");

  const html = await require("fs").promises.readFile(
    path.join(__dirname, "public", "index.html"), "utf8"
  );
  res.status(200).type("html").send(html.replace("</head>", "  " + headTags + "\n</head>"));
}));

// خريطة الموقع الديناميكية لمحركات البحث
app.get("/sitemap.xml", asyncRoute(async (req, res) => {
  const siteUrl = "https://cinema-plus-silk.vercel.app";
  const result = await pool.query(
    "SELECT id, created_at FROM titles WHERE status = 'published' ORDER BY created_at DESC"
  );

  const escapeXml = value => String(value).replace(/[<>&"']/g, char => ({
    "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;"
  })[char]);

  const entries = [
    { loc: siteUrl + "/", lastmod: new Date().toISOString().slice(0, 10) },
    ...result.rows.map(row => ({
      loc: siteUrl + "/title/" + encodeURIComponent(row.id),
      lastmod: row.created_at ? new Date(row.created_at).toISOString().slice(0, 10) : ""
    }))
  ];

  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    entries.map(entry =>
      "  <url><loc>" + escapeXml(entry.loc) + "</loc>" +
      (entry.lastmod ? "<lastmod>" + escapeXml(entry.lastmod) + "</lastmod>" : "") +
      "</url>"
    ).join("\n") +
    "\n</urlset>";

  res.status(200);
  res.set("Content-Type", "application/xml; charset=utf-8");
  res.set("Cache-Control", "public, max-age=300");
  res.send(xml);
}));

// تعليمات الزحف لمحركات البحث
app.get("/robots.txt", (req, res) => {
  res.type("text/plain").send(
    "User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: https://cinema-plus-silk.vercel.app/sitemap.xml\n"
  );
});

// الصفحة الرئيسية وباقي المسارات العامة
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// معالجة الأخطاء
app.use((err, req, res, next) => {
  console.error("Request error:", err);

  if (res.headersSent) {
    return next(err);
  }

  const status = Number(err.status) || 500;
  res.status(status).json({
    error: status < 500 || status === 502 || status === 503
      ? err.message
      : "حدث خطأ في الخادم. حاول مرة أخرى."
  });
});

// تشغيل السيرفر
async function start() {
  try {
    await pool.query("SELECT 1");

    await initializeDatabase();

    app.listen(PORT, () => {
      console.log(`CINEMA PLUS running on port ${PORT}`);
    });

  } catch (error) {
    console.error(
      "Could not connect to PostgreSQL or initialize database:",
      error.message
    );

    process.exit(1);
  }
}

start();
