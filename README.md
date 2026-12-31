# Modul Belajar TWK CPNS

Situs baca statis untuk modul belajar TWK CPNS. Konten hanya berasal dari `bab/*.md`
(`00-panduan.md` menjadi `/panduan`, `bab-01.md` sampai `bab-07.md` menjadi `/bab/01` sampai `/bab/07`).
File Markdown tidak diubah oleh build.

Modul belajar tidak resmi. Video sumber dan kredit: Dedi R Ghazali (lihat tiap bab).

## Pengembangan

```bash
bun install
SITE_URL=https://domain-anda.example bun run build   # hasil di dist/
bun run preview                                       # build + wrangler pages dev dist
bun run typecheck
```

`bun run build` (`scripts/build.ts`) mengurai Markdown dengan `marked`, menyanitasi HTML dengan
`sanitize-html`, lalu menulis HTML statis per halaman:

```
dist/index.html            /
dist/panduan/index.html    /panduan
dist/bab/01..07/index.html /bab/01 .. /bab/07
dist/404.html  robots.txt  sitemap.xml  _headers  favicon.svg  assets/
```

Font (Newsreader dan Instrument Sans) di-host sendiri lewat `@fontsource-variable`; tidak ada
permintaan ke pihak ketiga. Tidak ada server runtime, Workers, database, atau analytics.

### Variabel lingkungan

| Nama | Fungsi |
| --- | --- |
| `SITE_URL` | URL produksi tanpa garis miring akhir (contoh `https://modul.example.com`). Dipakai untuk canonical, `og:url`, `sitemap.xml`, dan baris `Sitemap` di `robots.txt`. Jika kosong, build memberi peringatan dan melewati keempatnya. |

## Deploy ke Cloudflare Pages

### Direct upload (Wrangler)

```bash
SITE_URL=https://domain-anda.example bun run build
bunx wrangler login            # sekali saja
bunx wrangler pages deploy dist --project-name modul-twk
```

Atau `SITE_URL=... bun run deploy` (build lalu deploy). Proyek Pages dibuat otomatis pada deploy pertama.

### Integrasi Git

Di dashboard Cloudflare: Workers & Pages, Create, Pages, Connect to Git, lalu isi:

| Setelan | Nilai |
| --- | --- |
| Framework preset | None |
| Build command | `bun run build` |
| Build output directory | `dist` |
| Environment variable | `SITE_URL` = URL produksi |

Cloudflare Pages mendeteksi Bun dari `bun.lock`. Bila perlu, tetapkan variabel `BUN_VERSION`.

### Catatan

- Alamat tanpa garis miring akhir (`/bab/01`) adalah bentuk kanonik; Pages melayani `bab/01/index.html` dan
  mengarahkan `/bab/01/` ke sana. Refresh dan tautan langsung aman.
- `404.html` dipakai Pages otomatis untuk alamat yang tidak ada.
- `_headers` menambahkan CSP ketat, `nosniff`, dan cache panjang untuk aset ber-hash.
- Jika memakai domain khusus, isi `SITE_URL` dengan domain itu agar canonical dan sitemap benar.

## Struktur

```
bab/            sumber konten (Markdown, tidak diubah)
scripts/build.ts  generator situs statis
src/            style.css, theme.js (inline, mencegah kilatan tema), site.js (toggle tema + drawer), favicon.svg
dist/           hasil build (diabaikan git)
```
