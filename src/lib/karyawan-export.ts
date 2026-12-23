import type { Applicant, KaryawanExportPayload } from '../types';

const BULAN_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

/** Format ISO YYYY-MM-DD (or parsable date string) into Indonesian long date, e.g. "5 Mei 1984". */
export function formatTanggalIndo(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    const year = parseInt(iso[1], 10);
    const month = parseInt(iso[2], 10);
    const day = parseInt(iso[3], 10);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${day} ${BULAN_ID[month - 1]} ${year}`;
    }
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return `${d.getDate()} ${BULAN_ID[d.getMonth()]} ${d.getFullYear()}`;
  }
  return s;
}

/** Calculate full age in years from a date string (returns '' if invalid). */
export function hitungUmur(raw?: string): number | '' {
  const s = String(raw || '').trim();
  if (!s) return '';
  let birth: Date | null = null;
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    birth = new Date(parseInt(iso[1], 10), parseInt(iso[2], 10) - 1, parseInt(iso[3], 10));
  } else {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) birth = d;
  }
  if (!birth || Number.isNaN(birth.getTime())) return '';
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
  return age >= 0 && age <= 120 ? age : '';
}

/** Pick the highest / latest formal education entry into a single concise line (e.g. "S1 Manajemen"). */
function extractPendidikanTerakhir(app: Applicant): string {
  const list = Array.isArray(app.pendidikanFormal) ? app.pendidikanFormal : [];
  const filled = list.filter((p) => (p?.sekolah || '').trim() || (p?.jurusan || '').trim());
  if (filled.length === 0) return '';
  const last = filled[filled.length - 1];
  const sekolah = (last.sekolah || '').trim();
  const jurusan = (last.jurusan || '').trim();
  if (sekolah && jurusan && !sekolah.toLowerCase().includes(jurusan.toLowerCase())) {
    return `${sekolah} - ${jurusan}`;
  }
  return sekolah || jurusan;
}

/** Format emergency contact references from Step 8 ("8. Referensi") into a concise single-line string. */
function extractReferensiKontak(app: Applicant): string {
  const list = Array.isArray(app.referensiKontak) ? app.referensiKontak : [];
  const entries = list
    .map((k) => {
      const nama = (k?.nama || '').trim();
      const hubungan = (k?.hubungan || '').trim();
      const telp = (k?.telp || '').trim();
      if (!nama && !hubungan && !telp) return '';
      const head = nama && hubungan ? `${nama} (${hubungan})` : nama || (hubungan ? `(${hubungan})` : '');
      if (head && telp) return `${head} - ${telp}`;
      return head || telp;
    })
    .filter(Boolean);
  return entries.join('; ');
}

/** Official Divisi dropdown values matching Google Sheets data validation rules. */
export const DEFAULT_DIVISI_OPTIONS: readonly string[] = [
  'Management',
  'CS H1',
  'ADV H2',
  'Operasional H1',
  'IT&Data',
  'Marketplace',
  'Keuangan',
  'HRGA',
  'MJO',
  'Umum',
  'CRM H2',
  'Livestream',
  'Digital Investment',
  'Tukugawanet',
];

/** Build a prefilled export resume payload from an Applicant without mutating the Applicant record. */
export function buildInitialKaryawanPayload(
  app: Applicant,
  officialPosition: string,
  nextNo: number | '' = ''
): KaryawanExportPayload {
  const jk: 'L' | 'P' | '' =
    app.jenisKelamin === 'Laki-laki' ? 'L' : app.jenisKelamin === 'Perempuan' ? 'P' : '';

  const alamatTinggal = (app.alamatTinggal || '').trim();
  const rawAlamatKtp = (app.alamatKtp || '').trim();
  const sameAddress =
    app.alamatKtpSama ||
    (alamatTinggal && rawAlamatKtp && alamatTinggal.toLowerCase() === rawAlamatKtp.toLowerCase());
  const alamatKtp = sameAddress ? 'IDEM' : rawAlamatKtp;

  const candidatePos = (officialPosition || app.jabatanDituju || '').trim().toLowerCase();
  const matchedDivisi = DEFAULT_DIVISI_OPTIONS.find((d) => d.toLowerCase() === candidatePos) || '';

  const referensi = extractReferensiKontak(app);

  return {
    no: nextNo,
    nama: (app.namaLengkap || '').trim(),
    nik: '',
    jk,
    posisi: 'STAFF',
    divisi: matchedDivisi,
    liniBisnis: '',
    tanggalMasuk: formatTanggalIndo(app.dapatMulaiBekerja),
    statusKaryawan: '',
    tanggalHabisKontrak: '',
    keaktifan: 'Aktif',
    pendidikan: extractPendidikanTerakhir(app),
    holding: '',
    tempatLahir: (app.tempatLahir || '').trim(),
    tanggalLahir: formatTanggalIndo(app.tanggalLahir),
    umur: hitungUmur(app.tanggalLahir),
    alamatTinggal,
    alamatKtp,
    noKtp: (app.nomorKtp || '').trim(),
    noTelp: (app.noTelp || '').trim(),
    email: (app.emailPribadi || '').trim(),
    emailLeader: '',
    statusPernikahan: (app.statusPernikahan || '').trim(),
    referensi,
  };
}

/** Build a single tab-separated row matching columns A..AD for manual paste fallback into Google Sheets. */
export function buildKaryawanTsvRow(p: KaryawanExportPayload): string {
  const esc = (v: unknown) => {
    const s = String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim();
    return /^[=+@]/.test(s) || /^-[^\s]/.test(s) ? `'${s}` : s;
  };
  const cells = [
    p.no ?? '',                                    // A: NO
    p.nama,                                        // B: NAMA
    p.nik,                                         // C: NIK
    p.jk,                                          // D: JK
    p.posisi,                                      // E: POSISI
    p.divisi,                                      // F: DIVISI
    p.liniBisnis,                                  // G: LINI BISNIS
    p.tanggalMasuk,                                // H: TANGGAL MASUK
    p.statusKaryawan,                              // I: STATUS KARYAWAN
    p.tanggalHabisKontrak || (p.statusKaryawan.toUpperCase() === 'PKWTT' ? '-' : ''), // J: TANGGAL HABIS KONTRAK
    '',                                            // K: Sisa Kontrak Hitungan Hari
    p.keaktifan,                                   // L: KEAKTIFAN
    '',                                            // M: MASA KERJA
    p.pendidikan,                                  // N: PENDIDIKAN
    p.holding,                                     // O: HOLDING
    p.tempatLahir,                                 // P: TEMPAT LAHIR
    p.tanggalLahir,                                // Q: TANGGAL LAHIR
    p.umur ?? '',                                  // R: UMUR
    p.alamatTinggal,                               // S: ALAMAT TINGGAL
    p.alamatKtp,                                   // T: ALAMAT KTP
    p.noKtp,                                       // U: NO KTP
    p.noTelp,                                      // V: NO TELP
    p.email,                                       // W: EMAIL
    p.emailLeader,                                 // X: EMAIL LEADER
    '',                                            // Y: RESPON KONTRAK KARYAWAN
    '',                                            // Z: TANGGAL RESPON KARYAWAN
    '',                                            // AA: RESPON KONTRAK LEADER
    '',                                            // AB: TANGGAL RESPON LEADER
    p.statusPernikahan,                            // AC: STATUS
    p.referensi,                                   // AD: REFERENSI
  ];
  return cells.map(esc).join('\t');
}
