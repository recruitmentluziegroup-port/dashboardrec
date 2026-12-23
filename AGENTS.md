# AGENTS.md

## Architecture

Two run modes sharing one codebase:

- **Local dev** (`npm run dev`): Express monolith (`server.ts`) mounts Vite middleware for HMR. All API routes defined inline in `server.ts`.
- **Production** (Vercel): Serverless functions in `api/` handle APIs. Static SPA served from `dist/`. `server.ts` is **not used** in production.

Google Sheets is the sole database. No SQL/NoSQL.

## Commands

```sh
npm run dev      # local dev (Express + Vite HMR on port 3000)
npm run build    # vite build + esbuild server.ts -> dist/server.cjs
npm run start    # node dist/server.cjs (production, non-Vercel)
npm run lint     # tsc --noEmit only (no ESLint in this repo)
```

There are **no test scripts**.

## Subagent Workflow

For **every** task (planning, building, editing, or refactoring) without exception:

1. **Explore first** — dispatch the `explore` subagent to map relevant files,
   existing patterns, and conventions before touching code. This is required
   even for single-line edits.
2. **Dispatch specialists** — based on the explore findings, dispatch the
   appropriate specialty subagents in parallel where possible:
   - Frontend / React / UI work → `frontend-developer`, `react-specialist`,
     `ui-designer`, `ui-ux-pro-max`
   - Backend / API / Sheets work → `backend-developer`, `fullstack-developer`
   - Database / Sheets schema work → `data-engineer`, `database-administrator`
   - Deployment / CI work → `deployment-engineer`
   - Security-sensitive work → `security-engineer`
3. **Synthesize** — review the subagent outputs, reconcile conflicts, and
   present a unified plan before executing edits.

Do not skip the explore step, even when the change feels trivial. Skipping
explore is a process violation.

## Environment

Copy `.env.example` to `.env` and fill in:

- `GOOGLE_SHEET_ID` — the Google Sheet ID
- `GOOGLE_SERVICE_ACCOUNT_KEY` — the **entire JSON** of the service account key (accepts raw JSON or base64-encoded form)
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `JWT_SECRET` — admin auth
- `GEMINI_API_KEY` — for Gemini AI features
- `DISABLE_HMR` — when `"true"`, Vite disables HMR and file watching (used by AI Studio during agent edits to prevent flickering)

## Vercel serverless import quirk

Serverless functions under `api/` that import from `src/lib/` must use the `.js` extension (e.g. `../../src/lib/sheets.js`). This is required by Vercel's Node.js module resolution at runtime.

Vacancies Vercel functions (`api/admin/vacancies.ts`, `api/vacancies.ts`) are self-contained — all Google Sheets REST logic is inlined using `jsonwebtoken` + `fetch` with no imports from `src/lib/`.

## TypeScript

- Path alias: `@/*` maps to `./*` (root of project)
- `allowImportingTsExtensions: true` and `noEmit: true`
- Module resolution: `bundler`
- JSX: `react-jsx`

## Google Sheets conventions

- Column layout is 67 columns (`HEADERS` array in `sheets.ts`; cols 63–64 `BK`/`BL` are `Sumber Info Lowongan`/`Keterangan Sumber`, cols 65–66 `BM`/`BN` are `Posisi Anak Ke`/`Jumlah Saudara Kandung`, col 67 `BO` is `Catatan / Alasan Tidak Lolos`). Array-type fields (anak, saudara, pendidikanFormal, etc.) are stored as JSON strings.
- The first sheet tab name is dynamically detected at runtime and cached. Do not hardcode `Sheet1`.
- Vacancies are stored in a separate `Vacancies` tab in the same Google Sheet. Local dev fallback reads/writes `src/data/vacancies.json`.
- The Sheets auth client is a module-level singleton — reused across calls for efficiency.

## Laporan Rekrutmen Harian

- **Spreadsheet ID**: Dibaca dari environment variable `LAPORAN_SHEET_ID` dengan fallback ke `1ef0gwvtYYMbOMG6Pt7D2rBnMJ2MTdnpaKrZsaP9B9TA`.
- **Nama Tab**: Wajib dinamai persis `"Rekap Harian"` dan `"Detail Kandidat"`, serta tab opsional `"Ringkasan Psikotes"`. Seluruh tab dibaca secara read-only.
- **Endpoint**: Dilayani oleh multi-store endpoint `GET /api/admin/vacancies?store=laporan` di `api/admin/vacancies.ts` (tidak menambah file fungsi Vercel baru) dan `server.ts` untuk dev lokal (mengimpor modul berat seperti `sheets`/`pdf`/`vite` secara lazy agar port 3000 langsung terikat). Memerlukan autentikasi admin (`Bearer <token>`).
- **Sifat Data**: Read-only (tanpa operasi tulis/edit/hapus).
- **Penanganan Kolom F-I (Rekap Harian)**: Sel kosong pada kolom F-I (tanggal 1–4 Oktober 2026) diperlakukan sebagai `dinilai: false` ("Belum dinilai", sebelum penilaian CV dimulai), BUKAN angka 0 penilaian. Dari 5 Oktober 2026 dan seterusnya bernilai angka (`dinilai: true`).
- **Legenda**: Dibaca secara dinamis dari sel `K2:L6` pada tab "Rekap Harian".
- **Detail Kandidat (Kolom A–I)**: A: Tanggal, B: Nama Kandidat, C: Posisi Dilamar, D: Status Pengalaman, E: Alasan/Bukti, F: Email Pengirim, G: Lamaran Ulang, H: Rekomendasi Posisi, I: Link Email (`=HYPERLINK(...)`). Ekstraksi URL email menggunakan `valueRenderOption=FORMULA` dengan fallback otomatis untuk kompatibilitas data lama.
- **Ringkasan Psikotes (Kolom A–P + Kolom R)**: Tab opsional (dibaca bila ada di spreadsheet) mencakup A: No, B: Tanggal & Jam Submit (WIB), C: Nama Lengkap, D: Email, E: No. HP/WA, F: Posisi Dilamar, G: Kelengkapan Jawaban, H–K: Skor D/I/S/C, L–M: Gaya Dominan & Pendukung (DISC), N–O: Aspek Tertinggi & Terendah (PAPI Kostick), P: Catatan, serta Kolom R (`KETERANGAN SINGKAT`) sebagai `psikotesPanduan`. Baris tanpa nama/email/tanggal (khusus baris keterangan) diabaikan dari daftar kandidat.

## Bank Data Karyawan (Ekspor Lintas Drive)

- **Spreadsheet ID & Tab**: Dibaca dari `KARYAWAN_SHEET_ID` (fallback `1AMncNDw-3Z-xmsbQnn51KyBfJFWa7JAgEBQ04jo_zSc`) dan `KARYAWAN_SHEET_TAB` (fallback `"BANK DATA KARYAWAN"`).
- **Endpoint**: Multi-store `?store=karyawan` (`GET` metadata/saran dropdown/cek duplikat tunggal, `POST` tambah baris baru) pada `api/admin/vacancies.ts` dan `server.ts` tanpa menambah file fungsi serverless Vercel baru. Memerlukan autentikasi admin (`Bearer <token>`).
- **Tanpa Mengubah Data Pelamar**: Data di tab utama pelamar (67 kolom) tidak disentuh; field yang tidak ada di aplikasi dilengkapi melalui modal resume sebelum ekspor (`KaryawanExportModal.tsx`).
- **Keamanan & Preservasi Rumus**: Pengecekan duplikat (`NO KTP` / `EMAIL`) dilakukan di server tanpa mengekspos PII karyawan lain ke klien; sel rumus eksisting (mis. `K`, `M`, `R`) dan kolom `Y–AB` tidak ditimpa.

## Budget Iklan Lowongan Kerja

- **Spreadsheet Tab**: Disimpan pada tab `"BudgetIklan"` di Google Spreadsheet utama (`GOOGLE_SHEET_ID`). Bila tab belum ada, sistem membuatnya otomatis (`ensureBudgetTab`). Dev lokal fallback membaca/menulis `src/data/budget.json`.
- **Skema Kolom (A–P, Urutan Tetap — Jangan Diubah)**:
  - `A`: ID (`BDG-<timestamp>-<random>`)
  - `B`: Tanggal Mulai (`YYYY-MM-DD`)
  - `C`: Tanggal Selesai (`YYYY-MM-DD`)
  - `D`: Posisi (JSON array string, mis. `["Content Creator", "Staff Admin"]`)
  - `E`: Channel (wajib dari taksonomi `SUMBER_OPTIONS`)
  - `F`: Nama Media/Mitra
  - `G`: Jenis Biaya (`Berbayar` | `Gratis` | `Barter`)
  - `H`: Biaya (Rp integer bulat $\ge 0$)
  - `I`: Jumlah Postingan (integer $\ge 1$)
  - `J`: Link Postingan (`http(s)://...`)
  - `K`: Kode Lacak (opsional, maks 50 karakter)
  - `L`: Catatan (opsional, maks 500 karakter)
  - `M`: Dibuat Oleh (email admin)
  - `N`: Dibuat Pada (ISO 8601)
  - `O`: Diubah Pada (ISO 8601)
  - `P`: Diarsipkan (`TRUE` | `FALSE`, soft delete)
- **Endpoint**: Dilayani oleh endpoint `api/admin/vacancies.ts?store=budget` (GET, POST, PUT, DELETE) di Vercel tanpa menambah file fungsi serverless baru, dan `server.ts` pada dev lokal. Memerlukan autentikasi admin (`Bearer <token>`).
- **Definisi Metrik**:
  - *Pelamar Masuk*: Dihitung dari baris di tab pelamar dengan `submissionDate` (zona Asia/Jakarta) pada bulan terkait.
  * *Kandidat Potensial*: Berstatus `Reviewed`, `Interview HR`, `Interview User`, atau `Accepted`.
  * *Tidak Potensial*: Berstatus `Rejected`.
  * *Diterima*: Berstatus `Accepted`.
  * *Pending*: Pelamar baru yang belum diproses/dinilai.
  - *Alokasi Lintas Bulan*: Iklan yang berjalan melintasi batas bulan dibagi harian secara proporsional berdasarkan jumlah hari kalender di masing-masing bulan. Untuk iklan multi-posisi, biaya dibagi rata ke tiap posisi. Total alokasi selalu sama persis dengan total biaya input.
  - *Atribusi Media*: Atribusi langsung diprioritaskan bila `keteranganSumber` atau `kodeLacak` pada pendaftaran cocok dengan media/kode iklan. Sisanya dialokasikan proporsional berdasarkan biaya iklan di channel + divisi lowongan tersebut.
- **Lokasi Konstanta**: Terpusat di `src/lib/budget-analytics.ts` (`POTENSIAL_STATUSES`, `TIDAK_POTENSIAL_STATUSES`, `DITERIMA_STATUSES`, `TIMEZONE`, `BOBOT_SKOR_MITRA`, `AMBANG_DATA_CUKUP`).
- **Keterbatasan Sistem**:
  - *Status Snapshot*: Metrik mencerminkan status kandidat saat ini di database rekrutmen. Jika kandidat baru berstatus Pending kemudian diubah menjadi Reviewed oleh tim HR, metrik efisiensi dan rasio potensial akan otomatis meningkat.
  * *Atribusi Estimasi*: Pelamar yang hanya memilih channel (mis. "Instagram") tanpa menyebutkan nama akun media atau kode lacak spesifik diatribusikan secara estimasi proporsional biaya. Formulir pendaftaran disarankan selalu mendorong pelamar mengisi keterangan detail asal info lowongan.

## Key directories

| Directory | Purpose |
|-----------|---------|
| `src/` | React frontend (Vite + React 19 + Tailwind v4) |
| `src/components/` | Page/feature components: `FormWizard`, `AdminPanel`, `AdminDashboard`, `VacancyManager` |
| `src/lib/` | Shared libraries: `sheets.ts` (Google Sheets CRUD, server.ts only), `pdf.tsx` (React-PDF document) |
| `src/data/` | `vacancies.json` — local fallback vacancy data |
| `api/` | Vercel serverless API routes |
| `api/auth/` | Login, logout, session check |
| `api/admin/` | Protected admin endpoints (applications CRUD, vacancies, PDF export) |

## Frontend conventions

- React 19 + React Router v7 + Tailwind CSS v4 (via `@tailwindcss/vite` plugin)
- Lucide React icons (`lucide-react`)
- `motion` library for animations
- `recharts` for dashboard charts
- `@react-pdf/renderer` for server-side PDF generation
- Auth token stored in `localStorage` as `luzie_admin_token`; session cookie is `luzie_session`

## Progress Tracking

- A `progress.md` file at the project root is the **single source of truth**
  for what changed in the project, session by session.
- The file is **gitignored** (local-only, not committed to the repo).
- After every change (add, edit, removal) within a session, append a new
  entry to `progress.md` **before** finishing the task.
- Format: session-grouped, newest session on top. See the file's header
  comment for the exact template.

### progress.md template

```md
# Progress Log

> Append-only session log. Newest session on top. Do not edit past entries.

## Session YYYY-MM-DD

### Added
- `<file/path>` — short description

### Changed
- `<file:line>` — short description

### Removed
- `<file/path>` — short description
```


