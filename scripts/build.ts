import { createHash } from "node:crypto";
import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { MIN_AMOUNT, QUICK_AMOUNTS } from "../src/config";
import { Marked } from "marked";
import sanitizeHtml from "sanitize-html";

const ROOT = join(import.meta.dir, "..");
const DIST = join(ROOT, "dist");
const SITE_NAME = "Modul Belajar TWK CPNS";
const AUTHOR = "Dedi R Ghazali";

const siteUrl = (process.env.SITE_URL ?? "").trim().replace(/\/+$/, "");
if (siteUrl && !/^https?:\/\/[^\s/]+/.test(siteUrl)) {
  throw new Error(`SITE_URL tidak valid: "${siteUrl}" (contoh: https://modul.example.com)`);
}
if (!siteUrl) {
  console.warn("PERINGATAN: SITE_URL belum diisi. canonical, og:url, sitemap.xml dan baris Sitemap di robots.txt dilewati.");
}

type TocItem = { id: string; text: string };
type Page = {
  path: string;
  file: string;
  label: string;
  number: number | null;
  title: string;
  shortTitle: string;
  html: string;
  toc: TocItem[];
  description: string;
  modified: Date;
};

const SOURCES = [
  { file: "00-panduan.md", path: "/panduan", number: null },
  ...Array.from({ length: 7 }, (_, i) => ({
    file: `bab-0${i + 1}.md`,
    path: `/bab/0${i + 1}`,
    number: i + 1,
  })),
];

// ---------- util ----------

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const decode = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

const plain = (html: string) => decode(sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })).replace(/\s+/g, " ").trim();

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const truncate = (s: string, max: number) => {
  if (s.length <= max) return s;
  const cut = s.slice(0, max).replace(/\s+\S*$/, "");
  return `${cut.replace(/[,;:.\-–—]+$/, "")}…`;
};

const hash = (data: string | Uint8Array) => createHash("sha256").update(data);

// ---------- markdown ----------

function render(md: string): { html: string; toc: TocItem[] } {
  const toc: TocItem[] = [];
  const used = new Set<string>();
  const marked = new Marked({ gfm: true, breaks: true });
  marked.use({
    renderer: {
      heading(token) {
        const inner = this.parser.parseInline(token.tokens);
        if (token.depth < 2 || token.depth > 4) return `<h${token.depth}>${inner}</h${token.depth}>\n`;
        const text = plain(inner);
        const base = slugify(text) || "bagian";
        let id = base;
        for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
        used.add(id);
        if (token.depth === 2) toc.push({ id, text });
        return `<h${token.depth} id="${id}">${inner}</h${token.depth}>\n`;
      },
    },
  });

  const raw = marked.parse(md, { async: false });
  const clean = sanitizeHtml(raw, {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, "h1", "h2", "del", "details", "summary"],
    allowedAttributes: {
      a: ["href", "title", "rel"],
      h2: ["id"],
      h3: ["id"],
      h4: ["id"],
      ol: ["start"],
      th: ["align"],
      td: ["align"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    transformTags: {
      a: (tag, attribs) => {
        const external = /^https?:/i.test(attribs.href ?? "");
        return { tagName: tag, attribs: external ? { ...attribs, rel: "noopener noreferrer" } : attribs };
      },
    },
  });

  const html = clean
    .replace(/<table>/g, '<div class="table-wrap" role="region" aria-label="Tabel" tabindex="0"><table>')
    .replace(/<\/table>/g, "</table></div>");
  return { html, toc };
}

function describe(html: string): string {
  const afterH2 = html.split(/<h2[\s>]/)[1] ?? html;
  const m = afterH2.match(/<(?:p|li)>([\s\S]*?)<\/(?:p|li)>/);
  return truncate(plain(m?.[1] ?? ""), 155);
}

async function loadPage(src: (typeof SOURCES)[number]): Promise<Page> {
  const fullPath = join(ROOT, "bab", src.file);
  let md = (await readFile(fullPath, "utf8")).replace(/\r\n?/g, "\n");
  const h1 = md.match(/^# (.+)\n/);
  if (!h1?.[1]) throw new Error(`${src.file}: H1 tidak ditemukan`);
  const title = h1[1].trim();
  md = md.slice(h1[0].length);
  // daftar isi di Panduan memakai anchor internal; arahkan ke halaman bab.
  md = md.replace(/\]\(#bab-(\d)--[^)]*\)/g, (_, n: string) => `](/bab/0${n})`);

  const { html, toc } = render(md);
  const shortTitle = title.replace(/^Bab \d+\s+—\s+/, "");
  return {
    path: src.path,
    file: src.file,
    label: src.number ? `Bab ${src.number}` : "Panduan",
    number: src.number,
    title,
    shortTitle,
    html,
    toc,
    description: describe(html),
    modified: (await stat(fullPath)).mtime,
  };
}

// ---------- template ----------

type Assets = { css: string; js: string; themeHash: string; themeScript: string; dukung: string };

const abs = (path: string) => `${siteUrl}${path === "/" ? "/" : path}`;

function shell(
  assets: Assets,
  opts: { title: string; description: string; path: string; body: string; noindex?: boolean; menu?: boolean; script?: string },
): string {
  const fullTitle = opts.path === "/" ? `${SITE_NAME} — catatan belajar dari video Dedi R Ghazali` : `${opts.title} · ${SITE_NAME}`;
  const url = siteUrl && !opts.noindex ? abs(opts.path) : "";
  const meta = [
    `<meta name="description" content="${esc(opts.description)}">`,
    opts.noindex ? `<meta name="robots" content="noindex">` : "",
    url ? `<link rel="canonical" href="${esc(url)}">` : "",
    `<meta property="og:type" content="${opts.path === "/" ? "website" : "article"}">`,
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:locale" content="id_ID">`,
    `<meta property="og:title" content="${esc(fullTitle)}">`,
    `<meta property="og:description" content="${esc(opts.description)}">`,
    url ? `<meta property="og:url" content="${esc(url)}">` : "",
    `<meta name="twitter:card" content="summary">`,
    `<meta name="twitter:title" content="${esc(fullTitle)}">`,
    `<meta name="twitter:description" content="${esc(opts.description)}">`,
  ]
    .filter(Boolean)
    .join("\n  ");

  const menuButton = opts.menu
    ? `<button type="button" class="btn menu-btn" id="menu-toggle" aria-expanded="false" aria-controls="sidebar">Daftar bab</button>`
    : "";

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(fullTitle)}</title>
  ${meta}
  <meta name="color-scheme" content="light dark">
  <meta name="theme-color" media="(prefers-color-scheme: light)" content="#f7f4ee">
  <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#171614">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="preload" href="/assets/fonts/newsreader-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
  <script>${assets.themeScript}</script>
  <link rel="stylesheet" href="/assets/${assets.css}">
  <script src="/assets/${assets.js}" defer></script>
  ${opts.script ? `<script type="module" src="/assets/${opts.script}"></script>` : ""}
</head>
<body>
  <a class="skip-link" href="#isi">Lewati ke isi</a>
  <header class="bar">
    <a class="wordmark" href="/" aria-label="${SITE_NAME}">Modul <span class="opt">Belajar </span>TWK CPNS</a>
    <div class="bar-actions">
      ${menuButton}
      <button type="button" class="btn" id="theme-toggle" aria-label="Ganti tema">
        <span class="to-dark">Gelap</span><span class="to-light">Terang</span>
      </button>
    </div>
  </header>
${opts.body}
</body>
</html>
`;
}

const chapterNo = (p: Page) => String(p.number).padStart(2, "0");

function sidebar(pages: Page[], current: Page): string {
  const item = (p: Page) => {
    const active = p === current;
    const sub =
      active && p.toc.length
        ? `<ol class="sub" aria-label="Isi ${esc(p.label)}">${p.toc
            .map((t) => `<li><a href="#${t.id}">${esc(t.text)}</a></li>`)
            .join("")}</ol>`
        : "";
    const num = p.number ? `<span class="num">${p.number}</span>` : "";
    const name = p.number ? p.shortTitle : "Panduan";
    return `<li><a href="${p.path}"${active ? ' aria-current="page"' : ""}>${num}<span>${esc(name)}</span></a>${sub}</li>`;
  };
  const [guide, ...chapters] = pages;
  if (!guide) throw new Error("Panduan tidak ada");
  return `<nav class="sidebar" id="sidebar" aria-label="Daftar bab">
      <ul class="guide">${item(guide)}</ul>
      <p class="side-label" id="side-bab">Bab</p>
      <ol class="chapters" aria-labelledby="side-bab">${chapters.map(item).join("")}</ol>
    </nav>
    <div class="scrim" id="scrim" hidden></div>`;
}

function readingPage(assets: Assets, pages: Page[], i: number): string {
  const page = pages[i]!;
  const prev = pages[i - 1];
  const next = pages[i + 1];
  const h1 = page.number
    ? esc(page.title).replace(/^(Bab \d+) — /, '<span class="h1-num">$1<span class="sr"> — </span></span>')
    : esc(page.title);
  const pagerLink = (p: Page | undefined, dir: "prev" | "next") =>
    p
      ? `<a class="${dir}" href="${p.path}" rel="${dir}"><span class="pager-dir">${dir === "prev" ? "Sebelumnya" : "Berikutnya"}</span><span class="pager-title">${esc(p.number ? `${p.label} — ${p.shortTitle}` : p.title)}</span></a>`
      : `<span></span>`;
  const body = `<div class="layout">
    ${sidebar(pages, page)}
    <main id="isi" tabindex="-1">
      <article class="prose">
        <header class="article-head"><h1>${h1}</h1></header>
        ${page.html}
      </article>
      <nav class="pager" aria-label="Navigasi bab">
        ${pagerLink(prev, "prev")}${pagerLink(next, "next")}
      </nav>
      ${supportBlock()}
      ${footer()}
    </main>
  </div>`;
  return shell(assets, { title: page.title, description: page.description, path: page.path, body, menu: true });
}

let playlistUrl = "";

function supportBlock(): string {
  return `<aside class="support" aria-labelledby="support-h">
        <p id="support-h" class="support-text">Modul ini gratis. Kalau terasa bermanfaat, kamu bisa mendukungnya lewat QRIS, berapa pun nominalnya.</p>
        <a class="btn-primary" href="/dukung">Dukung lewat QRIS</a>
      </aside>`;
}

function dukungPage(assets: Assets): string {
  const chips = QUICK_AMOUNTS.map(
    (n) => `<button type="button" class="chip" data-amount="${n}" aria-pressed="false">Rp${n.toLocaleString("id-ID")}</button>`,
  ).join("");
  const body = `<main id="isi" tabindex="-1" class="support-page">
    <p class="back"><a href="/">Kembali ke daftar isi</a></p>
    <h1>Dukung modul ini</h1>
    <noscript><p class="error">Halaman ini memerlukan JavaScript untuk membuat kode QRIS.</p></noscript>

    <section id="step-form" aria-label="Isi nominal">
      <form id="support-form" novalidate>
        <div class="field">
          <label for="name">Nama <span class="muted">(opsional)</span></label>
          <input id="name" name="name" type="text" maxlength="40" autocomplete="given-name">
        </div>
        <fieldset class="field">
          <legend>Nominal</legend>
          <div class="chips">${chips}</div>
          <label for="amount" class="muted">Atau tulis nominal sendiri</label>
          <div class="money"><span aria-hidden="true">Rp</span><input id="amount" name="amount" type="text" inputmode="numeric" autocomplete="off" placeholder="1.000" aria-describedby="amount-hint amount-error"></div>
          <p id="amount-error" class="error" role="alert"></p>
        </fieldset>
        <button type="submit" class="btn-primary wide">Tampilkan QRIS</button>
      </form>
    </section>

    <section id="step-pay" aria-label="Bayar" hidden>
      <h2 tabindex="-1">Scan untuk membayar <span id="pay-amount"></span></h2>
      <div class="qr-card">
        <div class="qr-brands">
          <img src="/assets/qris.svg" alt="QRIS" class="logo-qris" width="90" height="34">
          <img src="/assets/gpn.svg" alt="GPN" class="logo-gpn" width="28" height="36">
        </div>
        <div id="qr" class="qr"></div>
      </div>
      <ol class="how">
        <li>Buka e-wallet atau m-banking, lalu scan kode di atas.</li>
        <li>HP sama? Simpan gambar QR, lalu unggah dari galeri.</li>
      </ol>
      <div class="actions">
        <button type="button" id="save-qr" class="btn wide">Simpan gambar QR</button>
        <button type="button" id="paid" class="btn-primary wide">Saya sudah membayar</button>
        <button type="button" id="edit-amount" class="link-btn">Ubah nominal</button>
      </div>
    </section>

    <section id="step-thanks" aria-label="Terima kasih" hidden>
      <h2 tabindex="-1">Terima kasih<span id="thanks-name"></span>, atas dukunganmu!</h2>
      <p>Dukungan <span id="thanks-amount"></span> sangat berarti. Selamat belajar dan semoga lolos seleksi.</p>
      <p><a href="/">Kembali ke daftar isi</a></p>
    </section>
    ${footer()}
  </main>`;
  return shell(assets, {
    title: "Dukung modul ini",
    description: "Dukung Modul Belajar TWK CPNS lewat QRIS. Pilih nominal mulai Rp1.000, scan, selesai.",
    path: "/dukung",
    body,
    script: assets.dukung,
  });
}

function footer(): string {
  return `<footer class="site-foot">
        <p>Modul belajar tidak resmi. Video sumber oleh ${AUTHOR}. <a href="${playlistUrl}" rel="noopener noreferrer">Playlist lengkap di YouTube</a>.</p>
      </footer>`;
}

function homePage(assets: Assets, pages: Page[]): string {
  const [guide, ...chapters] = pages;
  const rows = chapters
    .map(
      (c) =>
        `<li><a href="${c.path}"><span class="toc-num">${chapterNo(c)}</span><span class="toc-title">${esc(c.shortTitle)}</span></a></li>`,
    )
    .join("");
  const body = `<main id="isi" tabindex="-1" class="cover">
    <header class="cover-head">
      <h1>${SITE_NAME}</h1>
      <p class="lede">Tujuh bab Tes Wawasan Kebangsaan, dari Pancasila dan UUD 1945 sampai integritas dan Bahasa Indonesia, disusun sebagai catatan belajar.</p>
      <p class="credit">Bahan: video latihan TWK oleh ${AUTHOR}. <a href="${playlistUrl}" rel="noopener noreferrer">Playlist lengkap</a>.</p>
      <p class="credit">Modul belajar tidak resmi; pembahasan lengkap ada di video aslinya.</p>
    </header>
    <section aria-labelledby="toc-h">
      <h2 id="toc-h">Daftar isi</h2>
      <p class="toc-guide"><a href="${guide!.path}">Baca dulu: ${esc(guide!.title)}</a></p>
      <ol class="toc">${rows}</ol>
    </section>
    ${supportBlock()}
    ${footer()}
  </main>`;
  return shell(assets, {
    title: SITE_NAME,
    description: `Modul belajar TWK CPNS dalam tujuh bab, disusun dari video latihan ${AUTHOR}. Modul belajar tidak resmi.`,
    path: "/",
    body,
  });
}

function notFoundPage(assets: Assets): string {
  const body = `<main id="isi" tabindex="-1" class="cover">
    <header class="cover-head">
      <h1>Halaman tidak ditemukan</h1>
      <p class="lede">Alamat yang Anda buka tidak ada di modul ini. Kembali ke <a href="/">daftar isi</a> atau mulai dari <a href="/panduan">Panduan</a>.</p>
    </header>
  </main>`;
  return shell(assets, {
    title: "Halaman tidak ditemukan",
    description: "Halaman yang Anda cari tidak ditemukan.",
    path: "/404",
    body,
    noindex: true,
  });
}

// ---------- build ----------

async function write(rel: string, content: string | Uint8Array) {
  const target = join(DIST, rel);
  await mkdir(join(target, ".."), { recursive: true });
  await writeFile(target, content);
}

async function main() {
  await rm(DIST, { recursive: true, force: true });

  const pages = await Promise.all(SOURCES.map(loadPage));
  const panduan = await readFile(join(ROOT, "bab", "00-panduan.md"), "utf8");
  playlistUrl = panduan.match(/https:\/\/www\.youtube\.com\/playlist\?list=[\w-]+/)?.[0] ?? "";
  if (!playlistUrl) throw new Error("URL playlist tidak ditemukan di 00-panduan.md");

  // aset
  const fontDir = (pkg: string) => join(ROOT, "node_modules", "@fontsource-variable", pkg, "files");
  const fonts = [
    ["newsreader", "newsreader-latin-wght-normal.woff2"],
    ["newsreader", "newsreader-latin-wght-italic.woff2"],
    ["instrument-sans", "instrument-sans-latin-wght-normal.woff2"],
  ] as const;
  for (const [pkg, f] of fonts) {
    await mkdir(join(DIST, "assets", "fonts"), { recursive: true });
    await cp(join(fontDir(pkg), f), join(DIST, "assets", "fonts", f));
  }

  const cssRaw = await readFile(join(ROOT, "src", "style.css"), "utf8");
  const jsRaw = await readFile(join(ROOT, "src", "site.js"), "utf8");
  const themeScript = (await readFile(join(ROOT, "src", "theme.js"), "utf8")).trim();
  const short = (s: string) => hash(s).digest("hex").slice(0, 10);
  const assets: Assets = {
    css: `style.${short(cssRaw)}.css`,
    js: `site.${short(jsRaw)}.js`,
    themeScript,
    themeHash: hash(themeScript).digest("base64"),
    dukung: "",
  };
  const bundle = await Bun.build({
    entrypoints: [join(ROOT, "src", "dukung.ts")],
    outdir: join(DIST, "assets"),
    target: "browser",
    minify: true,
    naming: "[name].[hash].[ext]",
  });
  if (!bundle.success) throw new Error(bundle.logs.join("\n"));
  assets.dukung = basename(bundle.outputs[0]!.path);
  await write(`assets/${assets.css}`, cssRaw);
  await write(`assets/${assets.js}`, jsRaw);
  await cp(join(ROOT, "src", "favicon.svg"), join(DIST, "favicon.svg"));
  await cp(join(ROOT, "src", "assets", "qris.svg"), join(DIST, "assets", "qris.svg"));
  await cp(join(ROOT, "src", "assets", "gpn.svg"), join(DIST, "assets", "gpn.svg"));

  // halaman
  await write("index.html", homePage(assets, pages));
  for (const [i, p] of pages.entries()) await write(`${p.path.slice(1)}/index.html`, readingPage(assets, pages, i));
  await write("dukung/index.html", dukungPage(assets));
  await write("404.html", notFoundPage(assets));

  // SEO
  const robots = ["User-agent: *", "Allow: /", ...(siteUrl ? [`Sitemap: ${siteUrl}/sitemap.xml`] : [])].join("\n") + "\n";
  await write("robots.txt", robots);
  if (siteUrl) {
    const day = (d: Date) => d.toISOString().slice(0, 10);
    const latest = new Date(Math.max(...pages.map((p) => p.modified.getTime())));
    const urls = [
      { loc: abs("/"), mod: latest },
      ...pages.map((p) => ({ loc: abs(p.path), mod: p.modified })),
      { loc: abs("/dukung"), mod: latest },
    ];
    await write(
      "sitemap.xml",
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
        .map((u) => `  <url><loc>${esc(u.loc)}</loc><lastmod>${day(u.mod)}</lastmod></url>`)
        .join("\n")}\n</urlset>\n`,
    );
  }

  // header Cloudflare Pages
  await write(
    "_headers",
    `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Content-Security-Policy: default-src 'self'; script-src 'self' 'sha256-${assets.themeHash}'; style-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'

/assets/fonts/*
  Cache-Control: public, max-age=31536000, immutable

/assets/style.*
  Cache-Control: public, max-age=31536000, immutable

/assets/site.*
  Cache-Control: public, max-age=31536000, immutable
`,
  );

  console.log(`Selesai: ${pages.length + 3} halaman HTML di dist/${siteUrl ? ` (SITE_URL=${siteUrl})` : ""}`);
}

await main();
