# Laporan Akhir Upgrade, Optimasi & Audit Keamanan Lokal (`PROJECT_UPGRADE_AUDIT`)

> **Proyek:** Analyziz F1 Dashboard & Telemetry (`F1-Fullstack-project`)  
> **Branch Eksekusi Terisolasi:** `auto-upgrade-session` (`main` tidak tersentuh)  
> **Arsip Backup Pra-Eksekusi:** `backup_before_autonomous_run.zip` (`321 file`, `4.20 MB`)  
> **Metode Audit Keamanan:** Analisis Kode Statis (SAST) & Verifikasi Lokal/Offline (`127.0.0.1` / `TestClient` / `Vitest`)  
> **Status Penyelesaian:** **30 / 30 Tugas Selesai (100%) - Zero Regression**

---

## 1. Ringkasan Eksekutif & Isolasi Keamanan

Sesi otonom penuh (*Full Autonomous Loop*) telah dijalankan secara menyeluruh pada aplikasi **F1 Dashboard & Telemetry** (`FastAPI` + `FastF1/OpenF1` + `Redis` di sisi Backend, serta `React 19.1` + `Vite 7.3` + `TypeScript 5.7` + `Tailwind CSS v4` di sisi Frontend). Seluruh tahapan dieksekusi berurutan dengan prinsip *defense-in-depth* dan *zero regression*:

- **Tahap 1 (Backup & Isolasi Git):** Seluruh kode sumber proyek telah diarsipkan ke `backup_before_autonomous_run.zip` satu level di luar direktori aplikasi sebelum modifikasi dimulai. Seluruh commit perubahan disimpan secara atomik pada branch khusus `auto-upgrade-session` tanpa menyentuh branch `main`.
- **Tahap 2 (Eksplorasi Mendalam & Perencanaan `TASKS.md`):** Audit menyeluruh terhadap arsitektur backend, frontend, reverse-proxy Nginx, dan konfigurasi kontainer menghasilkan **30 tugas terstruktur** di `TASKS.md` yang mencakup remediasi celah keamanan lokal (OWASP Top 10), peningkatan reliabilitas/konkurensi backend, optimasi bundle & performa 60fps frontend, kepatuhan aksesibilitas WCAG 2.2 AA, serta perluasan unit/integration test suite.
- **Tahap 3 (Eksekusi Loop Otonom & Patching):** Seluruh **30/30 tugas** selesai diimplementasikan, diverifikasi melalui linter, typechecker, unit test, dan production build, lalu di-commit satu per satu ke `auto-upgrade-session`.
- **Kepatuhan Aturan Pen-Testing Lokal:** Seluruh pengujian celah keamanan dilakukan 100% melalui inspeksi statis dan harness pengujian lokal/offline (`FastAPI TestClient` dan `Vitest` terisolasi dengan `ENVIRONMENT=test`). Tidak ada pemindaian (*scanning*), *fuzzing*, atau lalu lintas agresif yang dikirim ke server produksi maupun API pihak ketiga (`formula1.com`, `api.openf1.org`, `livetiming.formula1.com`).

---

## 2. Hasil Local Security Audit & Remediasi Kerentanan (OWASP Top 10)

Audit keamanan lokal mengidentifikasi dan menambal **12 kelompok temuan keamanan** di lapisan konfigurasi, autentikasi, jaringan/proxy, parser aliran biner SignalR, penyimpanan lokal, hingga kebijakan kontainer:

| ID | Kategori OWASP | Keparahan | Komponen / File | Deskripsi Kerentanan | Patch Defensif yang Diterapkan |
| --- | --- | --- | --- | --- | --- |
| SEC-01 | A02 Cryptographic / Secret Exposure | Tinggi | `opencode.json`, `.gitignore`, `.dockerignore` | Kredensial API pihak ketiga tertulis dalam teks biasa pada file konfigurasi lokal dan berisiko ikut tersalin ke konteks build Docker atau repositori. | Mengganti nilai kunci menjadi placeholder `{env:ROUTER_9_API_KEY}` & `{env:SAKELAR_API_KEY}` serta menambahkan aturan blokir `opencode*.json` dan `.env*` pada `.gitignore` serta kedua `.dockerignore`. |
| SEC-02 | A05 Security Misconfiguration | Sedang | `Backend/config/observability.py`, `Backend/warm_cache.py` | Pembacaan `.env` belum menangani UTF-8 BOM di Windows, mode test dapat terpengaruh variabel lokal, kegagalan izin tulis `logs/app.log` dapat menghentikan proses saat startup, dan laju sampling Sentry tidak dibatasi. | Memuat `.env` dengan `encoding="utf-8-sig"`, mengisolasi `ENVIRONMENT=test`, menerapkan fallback aman ke `sys.stderr` jika file log terkunci/read-only, dan membatasi nilai `traces_sample_rate` ke rentang `[0.0, 1.0]`. |
| SEC-03 | A07 Identification & Rate-Limit Bypass | Tinggi | `Backend/config/limiter.py` | `TRUSTED_PROXIES` sebelumnya memakai pencocokan string literal sehingga subnet CIDR Docker (`172.16.0.0/12`) gagal dikenali atau rentan pemalsuan header `X-Forwarded-For` / `X-Real-IP`. | Menulis ulang resolusi IP klien dengan `ipaddress.ip_network`, mengekstrak hop tidak tepercaya paling kanan (*right-to-left traversal*) pada `X-Forwarded-For`, dan memvalidasi format alamat IP secara ketat. |
| SEC-04 | A07 Authentication Failures | Tinggi | `Backend/utils/auth.py` | Endpoint administratif pencuci cache (`/api/clear_cache/*`, `?refresh=true`) berisiko menerima nilai contoh bawaan `.env.example` (`replace_with_*`, `your_*`) atau kunci yang terlalu pendek. | Menolak seluruh nilai placeholder bawaan, membatasi panjang kunci (`8..512` karakter ASCII), mengembalikan `503` bila server salah terkonfigurasi, dan mempertahankan `secrets.compare_digest`. |
| SEC-05 | A04 Insecure Design / DoS | Tinggi | `Backend/routers/livetiming.py` | Batas koneksi WebSocket `/ws/livetiming` per-IP menggunakan IP proxy internal alih-alih IP klien asli, terdapat celah *race condition* sebelum `websocket.accept()`, dan penghitung IP bocor saat koneksi mati. | Menggunakan `resolve_client_ip`, melakukan registrasi slot atomik `_try_register_ws_client` di bawah lock sebelum `accept()`, dan membersihkan penghitung IP pada setiap pelepasan klien. |
| SEC-06 | A04 / A08 Decompression Bomb | Tinggi | `Backend/services/livetiming_service.py`, `routers/livetiming.py` | Koneksi klien SignalR tidak membatasi `max_size` frame dan dekompresi payload `Position.z` / `CarData.z` memakai `zlib.decompress` tanpa batas ukuran output (*zlib bomb* RAM exhaustion). | Menetapkan `max_size=16 MiB` pada `ws_connect`, membatasi input base64 (`2 MiB`), dan mengganti dekompresi ke `zlib.decompressobj` berbatas keras `8 MiB` dengan penghentian instan bila `unconsumed_tail` tersisa. |
| SEC-07 | A01 / A03 Path Traversal & Injection | Tinggi | `canonical_circuits.py`, `standings_db.py`, `config/cache.py`, `scraper.py`, `signalr_parsers.py` | Potensi *path traversal* pada pembacaan sirkuit/DB/cache, koneksi SQLite dibuka dalam mode baca-tulis, karakter wildcard glob pada penghapusan cache, serta ketiadaan validasi host pada URL audio SignalR. | Memvalidasi stem/path dengan containment `is_relative_to`, membuka SQLite secara *read-only* (`?mode=ro`), menormalisasi kunci cache (`_normalize_cache_key`), dan membatasi URL audio SignalR hanya ke `https://livetiming.formula1.com/static/`. |
| SEC-08 | A05 Info Exposure & Cache Poisoning | Sedang | `Backend/main.py`, `routers/championship.py`, `routers/dashboard.py`, `routers/team_radio.py` | Endpoint `/` dan `/health` mengekspos topologi internal di produksi, pesan error mentah OpenF1 dipantulkan ke klien, dan respons HTTP 200 berisi envelope `{"error": ...}` dapat tersimpan oleh proxy cache. | Menyembunyikan detail URL internal saat `ENVIRONMENT=production`, menyanitasi pesan error upstream, dan menyuntikkan `Cache-Control: no-cache, no-store, must-revalidate` pada seluruh respons fallback error. |
| SEC-09 | A05 Proxy & Container Hardening | Tinggi | `frontend/nginx.conf`, `Backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml` | Bypass cache `?refresh=true` di Nginx dapat dipicu tanpa `X-API-Key`, header CSP terduplikasi/kurang sinkron, dan kontainer berjalan tanpa pembatasan hak istimewa serta tanpa batas memori Redis. | Mengunci bypass cache Nginx hanya jika `X-API-Key` tersedia, menyatukan CSP di satu sumber dengan allowlist ketat, menambahkan `no-new-privileges:true`, `cap_drop: ALL`, `pids_limit: 256`, user non-root `appuser`, serta `maxmemory 256mb allkeys-lru` pada Redis. |
| SEC-10 | A03 / A05 Client URL & Error Leakage | Sedang | `frontend/src/config.ts`, `ErrorBoundary.tsx`, `SiteFooter.tsx`, `ComparePage.tsx`, `index.html` | Konstruksi URL API/WebSocket kurang ketat terhadap skema tidak valid, stack trace tampil di produksi pada `GlobalErrorBoundary`, dan nama file ekspor PNG belum disanitasi penuh. | Menambahkan `normalizeApiUrl()` & `buildWebSocketUrl()`, menyembunyikan stack trace saat produksi (`import.meta.env.DEV`), menambahkan `rel="noopener noreferrer"`, menyanitasi nama file unduhan PNG, dan membersihkan inline style `index.html`. |
| SEC-11 | A08 Untrusted Media Origin | Sedang | `frontend/src/components/dashboard/TeamRadioSection.tsx` | Elemen `<audio>` memuat URL langsung tanpa validasi origin HTTPS di sisi klien, mengunduh metadata awal secara agresif, dan beberapa klip dapat berbunyi bersamaan. | Menerapkan `isAllowedRadioUrl()` (`https:` khusus domain resmi `*.formula1.com` / `*.openf1.org` atau `/api/`), `preload="none"`, pembersihan audio saat unmount, dan sinkronisasi klip tunggal lewat event `f1-radio-active-clip`. |
| SEC-12 | A08 Client Storage Integrity | Rendah | `frontend/src/utils/bingo.ts`, `frontend/src/pages/BingoPage.tsx` | Pembacaan `localStorage` pada fitur Race-Day Bingo menerima objek JSON dengan nilai `weight` di luar enum, indeks mark pecahan/di luar batas, varian ekstrem, atau label sangat panjang. | Memvalidasi `VALID_WEIGHTS`, membatasi `MAX_BINGO_LABEL_LENGTH = 120`, `MAX_CUSTOM_EVENTS = 200`, `MAX_BINGO_VARIANT = 10_000`, serta `Number.isInteger` pada `loadMarks`. |

> **Rekomendasi Operasional Pasca-Audit:** Apabila kunci API eksternal yang sebelumnya tercatat di file lokal `opencode.json` pernah dipakai secara aktif, lakukan rotasi kunci pada dashboard penyedia terkait dan simpan nilai barunya hanya di variabel lingkungan sistem operasi. Pastikan pula variabel `API_KEY` pada `Backend/.env` di lingkungan produksi diisi nilai acak kriptografis minimal 32 byte (`python -c "import secrets; print(secrets.token_hex(32))"`).

---

## 3. Upgrade Reliabilitas, Konkurensi & Integritas Data Backend

Delapan paket peningkatan arsitektur backend (**Tugas 13 s/d 20**) serta perluasan pengujian regresi (**Tugas 29**) telah diterapkan untuk menghilangkan *cache stampede*, *thread/lock contention*, kebocoran koneksi, dan ketidakakuratan poin:

1. **Single-Flight Hydration & Penutupan Sesi HTTP (`routers/livetiming.py` - Tugas 13):** Endpoint `GET /api/livetiming/previous` dan background hydrator disatukan di balik `_get_async_hydration_lock()` dan `_hydrate_previous_session_coalesced_sync()` dengan masa jeda (*cooldown*) `60 detik`, serta menjamin penutupan `requests.Session` / respons di blok `finally:`.
2. **Non-Destructive Lock Eviction & Kanonikalisasi Kunci Cache (`config/cache.py`, `routers/telemetry.py` - Tugas 14):** Mengganti pembersihan massal `_cache_locks.clear()` yang berisiko merusak mutual exclusion aktif menjadi eviksi selektif hanya pada lock yang sedang tidak terkunci (`not lk.locked()`). Menambahkan `skip_initial_read=True` untuk memangkas pembacaan disk ganda, serta mengkanonikalisasi urutan pembalap pembanding (`[driver_list[0], *sorted(driver_list[1:])]`) lengkap dengan pemulihan urutan respons via `_restore_driver_order()`.
3. **Cache-First Standings Fallback, Pooled AsyncClient & Microcache Radio (`services/scraper.py`, `routers/team_radio.py`, `main.py` - Tugas 15):** Mengutamakan pembacaan file fallback klasemen lokal sebelum memanggil jaringan, mengelola satu `httpx.AsyncClient` bersama sepanjang siklus hidup FastAPI (`close_scraper_client()` saat shutdown) dengan batas respons `2 MB`, serta menambahkan single-flight lock + microcache `12 detik` pada `/api/team_radio`.
4. **Fine-Grained FastF1 Locking & Deteksi Pekan Sprint (`services/fastf1_safe.py`, `championship_service.py`, `dashboard_service.py` - Tugas 16):** Mengganti satu lock global FastF1 yang memblokir lintas ronde dengan lock spesifik per `(year, round, session_type)` dan `(year, include_testing)`, serta menambahkan helper `event_has_sprint()` sehingga penghitungan klasemen dan dashboard tidak lagi membuang waktu memuat sesi `"Sprint"` pada seri balap konvensional.
5. **Ketahanan Broadcast WebSocket & Vektorisasi Proyeksi Mobil (`routers/livetiming.py`, `circuit_map_service.py`, `livetiming_service.py` - Tugas 17):** Membungkus pengiriman pesan tiap klien WebSocket dengan `asyncio.wait_for(..., timeout=3.0)` agar satu koneksi lambat tidak menahan seluruh klien lain, mengamankan start/stop worker SignalR dengan `_signalr_lifecycle_lock` + `threading.Event`, men-cache hasil resolusi geometri SVG sirkuit, dan memvektorisasi proyeksi titik terdekat mobil di lintasan menggunakan array NumPy.
6. **Koordinasi SWR Race Details & Vektorisasi Payload Telemetri (`routers/race_details.py`, `telemetry_service.py`, `canonical_circuits.py` - Tugas 18):** Menserialisasi komputasi `compute_fastf1_race_details` antara request foreground dan revalidasi SWR background menggunakan lock per-kunci cache, memvektorisasi perakitan ribuan sampel telemetri dengan NumPy di `_assemble_payload`, serta membatasi `_CIRCUIT_CACHE` (`256` entri) lengkap dengan salinan defensif (*shallow copy*).
7. **Perbaikan CLI Cache Warmer & Seeding SQLite Atomik (`warm_cache.py`, `scripts/seed_standings.py` - Tugas 19):** Memperbaiki crash `TypeError` pada `_extract_driver_codes()` ketika menerima `list[dict]`, serta menulis ulang `seed_standings.py` agar membuka bungkus envelope `_payload`, menolak menimpa database bila data kosong, dan menjalankan transaksi SQLite secara atomik tanpa `DROP TABLE` destruktif.
8. **Presisi Poin Setengah FIA & Isolasi Offline Test (`services/race_details_service.py`, `tests_chaos_probe.py`, `pyproject.toml` - Tugas 20):** Menambahkan `_format_points()` yang mempertahankan poin pecahan resmi FIA (`12.5`, `0.5`) sekaligus menjaga poin bulat tetap `int`, melindungi `tests_chaos_probe.py` dengan guard `if __name__ == "__main__":`, menyelaraskan `pythonVersion = "3.11"`, dan mengunci isolasi `ENVIRONMENT="test"` di seluruh pengujian backend.

---

## 4. Optimasi Performa, Bundle, Aset, UX & Aksesibilitas Frontend

Sepuluh rangkaian peningkatan menyeluruh di sisi frontend (**Tugas 21 s/d 28** dan **Tugas 30**) memangkas beban unduhan awal, menstabilkan frame rate 60fps pada komponen interaktif, dan menaikkan standar aksesibilitas serta keamanan tipe TypeScript:

### 4.1 Optimasi Bundle, Jaringan & Rendering 60fps
- **Lazy-Loading Komponen Grafik Berat & Build Hardening (Tugas 21):** Memisahkan `WeatherChart` ke modul mandiri `frontend/src/components/race/WeatherChart.tsx` (dimuat secara `React.lazy` saat tab cuaca dibuka di `RaceDetailPage`), memisahkan kanvas Recharts ke `ChampionshipWormCanvas.tsx` pada `StatsPage`, dan menonaktifkan sourcemap produksi (`sourcemap: false`) di `vite.config.js`.
- **Pembatalan Request Otomatis (`AbortSignal`) & Penyatuan Cache Query (Tugas 22):** Meneruskan `AbortSignal` di seluruh pemanggil TanStack Query dan `AbortController` manual pada `TelemetryTab` & `DashboardPage`, mengubah `CommandPalette` agar hanya memuat data saat palet dibuka (`enabled: isOpen`), serta memigrasikan `DriversPage` dan `TeamsPage` ke kunci cache bersama `['championship', year]`.
- **Memoisasi Peta Dominasi Lintasan & Throttling `requestAnimationFrame` (Tugas 23):** Mememoisasi segmen polyline dan string koordinat SVG pada `TrackDominationMap.tsx`, membungkus `TelemetryChart`, `SpeedChart`, `ThrottleChart`, dan `TimeDeltaChart` dengan `React.memo`, serta membatasi pembaruan `activeDistance` saat kursor bergerak di atas grafik menggunakan `requestAnimationFrame`.
- **Dekopel Geometri Statis SVG dari Loop 60fps (Tugas 24):** Memisahkan kalkulasi `viewBox` dan `trackPathStr` dari state `progress` 60fps di `GhostRacePage.tsx`, menyimpan `getTotalLength()` dan vektor garis start/finish pada `LiveCircuitMap.tsx` hanya saat path berubah, serta menstabilkan dependensi primitif `targetTimestamp` pada `CountdownTimer.tsx`.

### 4.2 Reduksi Ukuran Aset Vektor SVG Konstruktor (Tugas 25)
Optimasi presisi koordinat dan pembersihan metadata path pada logo konstruktor berukuran besar berhasil memangkas ukuran aset secara drastis tanpa perubahan kualitas visual, ditambah atribut `loading="lazy" decoding="async"` pada gambar kartu non-hero:

| File Aset Logo | Ukuran Sebelum | Ukuran Sesudah | Penghematan |
| --- | --- | --- | --- |
| `frontend/src/assets/logos/haas.svg` | 173,056 bytes (169.0 KB) | 10,046 bytes (9.8 KB) | **-94.2%** |
| `frontend/src/assets/logos/aston-martin.svg` | 76,520 bytes (74.7 KB) | 8,338 bytes (8.1 KB) | **-89.1%** |
| `frontend/src/assets/logos/mercedes-star.svg` | 141,412 bytes (138.1 KB) | 125,506 bytes (122.6 KB) | **-11.2%** |

### 4.3 Ketahanan UI, Aksesibilitas WCAG 2.2 AA & Type Safety (Tugas 26 - 28)
- **Navigasi Keyboard & Struktur WAI-ARIA (Tugas 26):** Membatasi pintasan tombol panah kiri/kanan pada `RaceDetailPage.tsx` agar tidak membajak fokus saat `CornerDetailCard`, tabel hasil, atau elemen kontrol di dalam `#race-active-panel` sedang digunakan; memperbaiki hierarki `role="grid"` > `role="row"` > `role="gridcell"` > `<button aria-pressed>` pada `BingoPage.tsx`; serta melengkapi `role="group"` dan `aria-pressed` pada tombol filter `LiveTimingPage` dan `OverlayLivePage`.
- **Isolasi Crash Rute (`RouteErrorBoundary`) & Kontras Warna (Tugas 27):** Menambahkan `RouteErrorBoundary` dengan tombol `"Retry View"` dan reset otomatis saat berpindah rute di dalam `Layout.tsx` sehingga gangguan pada satu halaman tidak meruntuhkan sidebar Pit Wall; memperbaiki duplikasi `key={0}` pada pembalap DNF ganda dan menambahkan `<th scope="col">` di seluruh tabel `RaceTables.tsx`; serta menaikkan rasio kontras pil pembalap non-aktif ke standar WCAG 2.2 AA (`text-neutral-300 bg-neutral-950/60`).
- **Pembersihan Type Cast, Parser Tanggal ISO & Judul Dokumen (Tugas 28):** Menghapus cast tidak aman `as unknown as DriverProfile` di `SimulatorPage.tsx` menggunakan tipe eksplisit `SimulatedConstructorStanding`, mendefinisikan interface lengkap `RaceDetailsPayload` di `services/api.ts`, membuat helper terpusat `parseRaceDate()` & `formatRaceDay()` di `utils/data.ts` untuk mencegah munculnya `"Invalid Date"` pada format tanggal ISO penuh, serta memasang `useDocumentTitle()` di seluruh 12 halaman rute yang sebelumnya belum memiliki judul tab dinamis.

---

## 5. Verifikasi Akhir, Cakupan Pengujian & Daftar Tugas yang Dilewati

Seluruh perubahan pada Tahap 3 telah diverifikasi menggunakan rangkaian pemeriksaan kualitas berlapis:

| Suite Verifikasi | Perintah / Target | Hasil Akhir |
| --- | --- | --- |
| Backend Bytecode & Syntax | `python -m compileall -q -x "venv\|cache" .` | **LULUS (Exit Code 0)** |
| Backend Static Linter | `python -m ruff check --no-cache .` | **LULUS - All checks passed!** |
| Backend Unit & Security Suite | `python -m unittest discover -s tests -v` | **LULUS - 81 / 81 pengujian (2.68s)** |
| Frontend Strict TypeScript | `npm run typecheck` (`tsc --noEmit`) | **LULUS (0 error)** |
| Frontend ESLint (`react-hooks`) | `npm run lint` (`eslint .`) | **LULUS (0 error, 0 warning)** |
| Frontend Unit & Integration Suite | `vitest run` (`44` file pengujian termasuk `securityAndResilience.test.tsx`) | **LULUS - 44 / 44 file, 293 / 293 pengujian** |
| Frontend Production Build | `vite build` (`2,866` modul ditransformasi) | **LULUS (sourcemap nonaktif, chunk terpisah rapi)** |

### Daftar Tugas yang Dilewati
- **Tidak ada tugas yang dilewati (`0` dari `30` tugas dilewati).** Seluruh 30 butir tugas pada `TASKS.md` berhasil diimplementasikan hingga tuntas, lulus verifikasi regresi penuh, dan telah di-commit ke branch `auto-upgrade-session`.
