# Task: Redesign Driver & Team Pages + Download Official 2026 Assets

> **Reference Design**: Layout terinspirasi dari screenshot referensi (Driver Detail split-hero, 5-column Drivers Portrait Grid, Team F1 Car Card, dan Compact Championship Standings sidebar), **diadaptasi ke tema resmi ANALYZIZ Pit Wall** sesuai `DESIGN.md` (`#08090b` Tarmac Base, `#0b0d10` / `#13161b` Graphite Surfaces, `#eef0f2` Chalk, `#e10600` Kerb Red accent, skewed red kerb mark, `Titillium Web` italic display headings + `tabular-nums`, dan constructor livery glow).

---

## Phase 1 — Asset Sourcing & Script Download Foto 2026
- [x] Buat script downloader idempotent ([fetch_f1_assets.py](scripts/fetch_f1_assets.py)) untuk mengunduh & memvalidasi aset 2026 (WebP transparan resmi ringan dari `media.formula1.com`):
  - [x] **25 Driver Portrait Cutouts** (`frontend/public/assets/drivers/{CODE}.webp`) + digunakan juga sebagai avatar crop di sidebar standings & duo tim:
    - McLaren (`NOR #1`, `PIA #81`)
    - Mercedes (`RUS #63`, `ANT #12`)
    - Red Bull Racing (`VER #3`, `HAD #6`)
    - Ferrari (`LEC #16`, `HAM #44`)
    - Aston Martin (`ALO #14`, `STR #18`)
    - Williams (`SAI #55`, `ALB #23`)
    - Racing Bulls (`LAW #30`, `LIN #41`, `TSU #22`)
    - Alpine (`GAS #10`, `COL #43`)
    - Haas F1 Team (`BEA #87`, `CAM #51`, `OCO #31`, `HIR #50`)
    - Audi (`HUL #27`, `BOR #5`)
    - Cadillac (`PER #11`, `BOT #77`)
  - [x] **11 Team 2026 F1 Car Side-Profile Renders** (`frontend/public/assets/cars/{teamKey}.webp`):
    - `mercedes`, `ferrari`, `red-bull`, `mclaren`, `aston-martin`, `alpine`, `williams`, `racing-bulls`, `haas`, `audi`, `cadillac`
- [x] Tambahkan helper mapping path aset & graceful fallback (`getDriverPortraitUrl`, `getTeamCarUrl`, `resolveDriverCode`, `resolveTeamAssetKey`) di `frontend/src/data/teamData.ts`, metadata bio 2026 di `frontend/src/data/driverBio.ts`, bendera kebangsaan lengkap di `frontend/src/components/ui/CountryFlag.tsx`, dan komponen media fallback (`DriverPortrait`, `TeamCarImage`) di `frontend/src/components/ui/F1Media.tsx`.

---

## Phase 2 — Redesign Drivers Grid (`frontend/src/pages/DriversPage.tsx`)
- [x] Urutkan grid berdasarkan klasemen pembalap 2026 (P1..P25) dengan responsive 5-column layout di desktop (`grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5`).
- [x] Desain ulang setiap kartu pembalap:
  - [x] Watermark nomor balap besar tipis di pojok kanan atas (`opacity-15`, `font-black italic`, `tabular-nums`).
  - [x] Potret pembalap full-height cutout dengan gradient fade bawah agar teks terbaca tajam.
  - [x] Footer kartu: bendera negara + `P{rank} · {pts} pts`, First Name + Bold Last Name, dan vertical team color bar + nama konstruktor.
  - [x] Hover state sesuai `DESIGN.md`: border & top accent bar + radial constructor glow + subtle portrait zoom (`motion-safe`).

---

## Phase 3 — Redesign Driver Detail (`frontend/src/pages/DriverProfilePage.tsx`)
- [x] **Hero Section (Split 2-Column)**:
  - [x] Breadcrumb `Home › Drivers › {Full Name}` + bendera kebangsaan & team color accent bar link.
  - [x] Tipografi judul bertumpuk (`First Name` ringan + `LAST NAME` besar bold italic) + nomor pembalap besar berwarna tim.
  - [x] Grid **6 KPI Cards** sejajar di kiri: `Championship` (`3rd`), `Points` (`262`), `Wins` (`3` + sprint wins note), `Podiums`, `Pole positions`, `Best finish`.
  - [x] Sisi kanan: potret cutout pembalap resolusi tinggi dengan ambient radial glow warna konstruktor di atas tarmac `#08090b`.
- [x] **Main Left Column (8 cols)**:
  - [x] **About {Driver}** panel: 4 metadata box (`Country`, `Born` + usia, `F1 debut`, `World titles`) + ringkasan naratif musim berjalan dari data backend.
  - [x] **2026 Results Table**: kolom `Round`, `Grand Prix` (bendera + link ke `/race/2026/:round`), `Grid`, `Finish` (ikon trofi emas untuk P1 / badge `R` untuk DNF), `Sprint`, `Pts` (`tabular-nums`).
- [x] **Right Sidebar (4 cols)**:
  - [x] **Team Card**: nama konstruktor, render mobil F1 tampak samping (`public/assets/cars/{teamKey}.webp`), glow warna tim, dan CTA `View team ↗` ke `/team/:id`.
  - [x] **Compact Standings Leaderboard**: daftar peringkat pembalap dengan avatar mini, nama, tim, poin, dan highlight row untuk pembalap yang sedang dibuka (termasuk peringkat P11+ di bawah divider).

---

## Phase 4 — Integrasi Render Mobil F1 di Teams (`TeamsPage.tsx` & `TeamProfilePage.tsx`)
- [x] Update `frontend/src/pages/TeamsPage.tsx`: tampilkan render mobil F1 side-profile per konstruktor di kartu tim + badge poin, delta poin balapan terakhir, & duo pembalap berfoto avatar.
- [x] Update `frontend/src/pages/TeamProfilePage.tsx`: tampilkan showcase mobil F1 besar di hero + kartu pembalap berfoto cutout dengan link ke `/driver/:id` & bendera negara di tabel hasil.

---

## Phase 5 — Verifikasi & Optimasi
- [x] Lazy loading (`loading="lazy"`, `decoding="async"`) + `onError` fallback (`DriverPortrait` monogram & `TeamCarImage` team logo) agar tidak pernah tampil broken image.
- [x] Cek responsif grid & `overflow-x-auto` pada tabel agar bersih di viewport mobile hingga desktop ultrawide.
- [x] Verifikasi kontras WCAG AA (`text-chalk`, `text-neutral-300`, `text-neutral-400` di atas `#0b0d10`/`#08090b`) + `motion-safe:` untuk reduced-motion.
- [x] Jalankan `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build` di `frontend/` serta verifikasi aset lokal lewat Vite dev server (`:5173`).
