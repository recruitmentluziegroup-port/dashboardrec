import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  RefreshCw,
  Send,
  UserCheck,
} from 'lucide-react';
import type { Applicant, KaryawanExportPayload, KaryawanMetaResponse } from '../types';
import { AdminModal } from './dashboard/AdminModal';
import { buildInitialKaryawanPayload, buildKaryawanTsvRow, formatTanggalIndo, hitungUmur } from '../lib/karyawan-export';
import { useToast } from './ui/Toast';

interface KaryawanExportModalProps {
  open: boolean;
  applicant: Applicant | null;
  officialPosition: string;
  onClose: () => void;
  onExported?: (applicantId: string, info: { rowNumber: number; no: number; sheetTab: string }) => void;
}

const inputCls =
  'w-full bg-stone-50 border border-editorial-border focus:border-brand-700 focus:bg-white rounded-lg px-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 outline-none transition-colors';
const labelCls = 'block text-[10px] font-bold uppercase tracking-wider text-stone-500 mb-1';
const missingBadgeCls =
  'ml-1.5 text-[9px] font-extrabold uppercase tracking-wider text-amber-800 bg-amber-100 border border-amber-200 px-1.5 py-0.5 rounded';

export const KaryawanExportModal: React.FC<KaryawanExportModalProps> = ({
  open,
  applicant,
  officialPosition,
  onClose,
  onExported,
}) => {
  const toast = useToast();
  const [form, setForm] = useState<KaryawanExportPayload | null>(null);
  const [meta, setMeta] = useState<KaryawanMetaResponse | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [duplicateInfo, setDuplicateInfo] = useState<{
    existingNo?: string;
    existingNama?: string;
    matchedBy?: 'ktp' | 'email';
  } | null>(null);
  const [forceDuplicate, setForceDuplicate] = useState(false);
  const [copiedTsv, setCopiedTsv] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [serviceEmail, setServiceEmail] = useState<string | null>(null);
  const [tanggalMasukDate, setTanggalMasukDate] = useState('');
  const [tanggalHabisDate, setTanggalHabisDate] = useState('');
  const duplicateRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || !applicant) {
      return;
    }
    setForm(buildInitialKaryawanPayload(applicant, officialPosition, ''));
    setSubmitError(null);
    setDuplicateInfo(null);
    setForceDuplicate(false);
    setCopiedTsv(false);
    setTanggalMasukDate(
      /^\d{4}-\d{2}-\d{2}/.test(applicant.dapatMulaiBekerja || '')
        ? applicant.dapatMulaiBekerja.slice(0, 10)
        : ''
    );
    setTanggalHabisDate('');

    let cancelled = false;
    setLoadingMeta(true);
    const token = localStorage.getItem('luzie_admin_token');
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const qs = new URLSearchParams({
      store: 'karyawan',
      noKtp: applicant.nomorKtp || '',
      email: applicant.emailPribadi || '',
    });

    fetch(`/api/admin/vacancies?${qs.toString()}`, { headers })
      .then((r) => r.json())
      .then((data: KaryawanMetaResponse) => {
        if (cancelled) return;
        setMeta(data);
        if (data.serviceAccountEmail) setServiceEmail(data.serviceAccountEmail);
        if (data.connected && data.nextNo) {
          setForm((prev) => (prev && prev.no === '' ? { ...prev, no: data.nextNo } : prev));
        }
        if (data.alreadyExists) {
          setDuplicateInfo({
            existingNo: data.existingNo,
            existingNama: data.existingNama,
            matchedBy: data.matchedBy,
          });
        }
      })
      .catch(() => {
        if (cancelled) return;
        setMeta({
          connected: false,
          sheetTab: 'BANK DATA KARYAWAN',
          nextNo: 1,
          existingCount: 0,
          options: {
            posisi: ['STAFF', 'SUPERVISOR', 'MANAGER', 'LEADER'],
            divisi: [],
            liniBisnis: [],
            statusKaryawan: ['PKWT', 'PKWTT', 'Probation', 'Magang'],
            keaktifan: ['Aktif', 'Nonaktif'],
            holding: [],
            statusPernikahan: ['Single', 'Tunangan', 'Menikah', 'Bercerai'],
          },
          error: 'Gagal memeriksa koneksi ke spreadsheet BANK DATA KARYAWAN.',
        });
      })
      .finally(() => {
        if (!cancelled) setLoadingMeta(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, applicant, officialPosition]);

  if (!open || !applicant || !form) return null;

  const update = <K extends keyof KaryawanExportPayload>(key: K, value: KaryawanExportPayload[K]) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const handleStatusKaryawanChange = (val: string) => {
    setForm((prev) => {
      if (!prev) return prev;
      const isPkwtt = val.trim().toUpperCase() === 'PKWTT';
      return {
        ...prev,
        statusKaryawan: val,
        tanggalHabisKontrak: isPkwtt ? '-' : prev.tanggalHabisKontrak === '-' ? '' : prev.tanggalHabisKontrak,
      };
    });
    if (val.trim().toUpperCase() === 'PKWTT') {
      setTanggalHabisDate('');
    }
  };

  const handleCopyTsv = async () => {
    try {
      await navigator.clipboard.writeText(buildKaryawanTsvRow(form));
      setCopiedTsv(true);
      toast('success', 'Baris A–AD disalin. Tinggal tempel (Ctrl+V) di sheet BANK DATA KARYAWAN.');
      window.setTimeout(() => setCopiedTsv(false), 2500);
    } catch {
      toast('error', 'Gagal menyalin ke papan klip.');
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submitting) return;
    if (!form.nama.trim()) {
      setSubmitError('Nama lengkap wajib diisi.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const token = localStorage.getItem('luzie_admin_token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch('/api/admin/vacancies?store=karyawan', {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...form, forceDuplicate }),
      });
      const json = await res.json().catch(() => ({}));
      if (json?.serviceAccountEmail) {
        setServiceEmail(json.serviceAccountEmail);
      }

      if (res.status === 409 && json?.duplicate) {
        setDuplicateInfo({
          existingNo: json.existingNo,
          existingNama: json.existingNama,
          matchedBy: json.matchedBy,
        });
        const dupMsg = json.error || 'Kandidat sudah tercatat di BANK DATA KARYAWAN.';
        setSubmitError(dupMsg);
        toast('error', dupMsg);
        window.setTimeout(() => duplicateRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
        return;
      }

      if (!res.ok || !json?.ok) {
        const errMsg = json?.error || 'Gagal mengirim data ke BANK DATA KARYAWAN.';
        setSubmitError(errMsg);
        toast('error', errMsg);
        return;
      }

      toast(
        'success',
        `Data "${form.nama}" berhasil masuk ke ${json.sheetTab || 'BANK DATA KARYAWAN'} (Baris ${json.rowNumber}, No. ${json.no}).`
      );
      onExported?.(applicant.id, {
        rowNumber: json.rowNumber,
        no: json.no,
        sheetTab: json.sheetTab || 'BANK DATA KARYAWAN',
      });
      onClose();
    } catch {
      const netMsg = 'Terjadi gangguan jaringan saat mengirim data ke spreadsheet tujuan.';
      setSubmitError(netMsg);
      toast('error', netMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyServiceEmail = async () => {
    if (!serviceEmail) return;
    try {
      await navigator.clipboard.writeText(serviceEmail);
      setCopiedEmail(true);
      toast('success', 'Email service account disalin. Bagikan sheet sebagai Editor ke email tersebut.');
      window.setTimeout(() => setCopiedEmail(false), 2500);
    } catch {
      toast('error', 'Gagal menyalin email.');
    }
  };

  const isPkwtt = form.statusKaryawan.trim().toUpperCase() === 'PKWTT';
  const opts = meta?.options;

  return (
    <AdminModal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      maxWidthClass="max-w-3xl"
      title="Resume & Ekspor ke BANK DATA KARYAWAN"
      subtitle={`${applicant.id} · ${applicant.namaLengkap} · Data pelamar di aplikasi tidak diubah`}
      footer={
        <div className="space-y-2.5">
          {submitError && (
            <div
              role="alert"
              className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-editorial-red"
            >
              <span className="font-semibold leading-relaxed">{submitError}</span>
              {serviceEmail && submitError.includes(serviceEmail) && (
                <button
                  type="button"
                  onClick={handleCopyServiceEmail}
                  className="shrink-0 inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 bg-white hover:bg-red-100 text-[11px] font-bold text-editorial-red cursor-pointer"
                >
                  {copiedEmail ? <Check className="h-3 w-3" /> : <ClipboardCopy className="h-3 w-3" />}
                  <span>{copiedEmail ? 'Disalin' : 'Salin Email'}</span>
                </button>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <button
              type="button"
              onClick={handleCopyTsv}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl border border-editorial-border bg-white hover:bg-stone-100 text-xs font-bold text-stone-700 transition-colors cursor-pointer"
            >
              {copiedTsv ? <Check className="h-3.5 w-3.5 text-editorial-green" /> : <ClipboardCopy className="h-3.5 w-3.5" />}
              <span>{copiedTsv ? 'Baris Tersalin' : 'Salin Baris (Tab)'}</span>
            </button>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="px-4 py-2 min-h-[40px] rounded-xl border border-editorial-border text-xs font-bold text-stone-600 hover:bg-stone-100 transition-colors cursor-pointer disabled:opacity-50"
              >
                Nanti Saja
              </button>
              <button
                type="submit"
                form="karyawan-export-form"
                disabled={submitting || (duplicateInfo !== null && !forceDuplicate)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl bg-editorial-green hover:bg-emerald-800 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submitting ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    <span>Mengirim...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    <span>Kirim ke Bank Data Karyawan</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      }
    >
      <form id="karyawan-export-form" onSubmit={handleSubmit} className="space-y-5">
        {/* Connection status banner */}
        {loadingMeta ? (
          <div className="flex items-center gap-2 rounded-xl border border-editorial-border bg-stone-50 px-3.5 py-2.5 text-xs text-stone-600">
            <RefreshCw className="h-3.5 w-3.5 animate-spin text-brand-700" />
            <span>Memeriksa koneksi ke tab BANK DATA KARYAWAN & mengambil pilihan dropdown...</span>
          </div>
        ) : meta?.connected ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
            <CheckCircle2 className="h-4 w-4 text-editorial-green shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Terhubung ke tab &ldquo;{meta.sheetTab}&rdquo;</p>
              <p className="text-[11px] text-emerald-800/90 mt-0.5">
                {meta.existingCount} karyawan tercatat · No. urut berikutnya disarankan: <strong>{meta.nextNo}</strong>.
                Kolom rumus (<em>Sisa Kontrak</em>, <em>Masa Kerja</em>) tidak ditimpa.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1.5 min-w-0 flex-1">
              <p className="font-bold">Sheet tujuan belum terhubung</p>
              <p className="text-[11px] text-amber-800 leading-relaxed break-words">{meta?.error}</p>
              {serviceEmail && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <code className="text-[11px] font-mono bg-white border border-amber-200 rounded px-2 py-0.5 text-amber-950 break-all">
                    {serviceEmail}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyServiceEmail}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-[11px] font-bold text-amber-900 cursor-pointer"
                  >
                    {copiedEmail ? <Check className="h-3 w-3 text-editorial-green" /> : <ClipboardCopy className="h-3 w-3" />}
                    <span>{copiedEmail ? 'Email Disalin' : 'Salin Email'}</span>
                  </button>
                </div>
              )}
              <p className="text-[11px] text-amber-800">
                Sementara itu, Anda tetap bisa melengkapi form di bawah lalu klik <strong>Salin Baris (Tab)</strong> untuk langsung menempel di Google Sheets.
              </p>
            </div>
          </div>
        )}

        {/* Duplicate warning */}
        {duplicateInfo && (
          <div ref={duplicateRef} className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-xs text-amber-950 space-y-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Data terdeteksi sudah ada di BANK DATA KARYAWAN</p>
                <p className="text-[11px] text-amber-900 mt-0.5">
                  Cocok berdasarkan {duplicateInfo.matchedBy === 'ktp' ? 'No. KTP' : 'Email'} dengan karyawan{' '}
                  <strong>{duplicateInfo.existingNama || '-'}</strong>
                  {duplicateInfo.existingNo ? ` (No. ${duplicateInfo.existingNo})` : ''}.
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-amber-900 cursor-pointer pl-6">
              <input
                type="checkbox"
                checked={forceDuplicate}
                onChange={(e) => setForceDuplicate(e.target.checked)}
                className="h-4 w-4 accent-brand-700 cursor-pointer"
              />
              <span>Saya yakin ingin tetap menambahkan sebagai baris baru</span>
            </label>
          </div>
        )}

        {/* Section 1: Missing HR fields */}
        <section className="space-y-3">
          <div className="flex items-center gap-2 border-b border-editorial-border pb-2">
            <UserCheck className="h-4 w-4 text-brand-700" />
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-stone-800">
              1. Lengkapi Data Karyawan (Manual)
            </h4>
          </div>
          <p className="text-[11px] text-stone-500 -mt-1">
            Kolom ini belum tersedia di formulir pelamar. Isi sebelum dikirim agar langsung rapi di spreadsheet (boleh dikosongkan bila belum ada).
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label htmlFor="ky-no" className={labelCls}>No. Urut (Kol. A)</label>
              <input
                id="ky-no"
                type="number"
                min={1}
                value={form.no}
                onChange={(e) => update('no', e.target.value === '' ? '' : parseInt(e.target.value, 10))}
                className={`${inputCls} tabular-nums`}
                placeholder="Otomatis"
              />
            </div>

            <div>
              <label htmlFor="ky-nik" className={labelCls}>
                NIK Karyawan (Kol. C)
                <span className={missingBadgeCls}>Manual</span>
              </label>
              <input
                id="ky-nik"
                type="text"
                maxLength={50}
                value={form.nik}
                onChange={(e) => update('nik', e.target.value)}
                className={inputCls}
                placeholder="Contoh: 26.12.01"
              />
            </div>

            <div>
              <label htmlFor="ky-keaktifan" className={labelCls}>Keaktifan (Kol. L)</label>
              <select
                id="ky-keaktifan"
                value={form.keaktifan}
                onChange={(e) => update('keaktifan', e.target.value)}
                className={`${inputCls} cursor-pointer`}
              >
                {(opts?.keaktifan?.length ? opts.keaktifan : ['Aktif', 'Nonaktif']).map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ky-posisi" className={labelCls}>
                Posisi (Kol. E)
                <span className={missingBadgeCls}>Manual</span>
              </label>
              <input
                id="ky-posisi"
                type="text"
                list="ky-posisi-opts"
                value={form.posisi}
                onChange={(e) => update('posisi', e.target.value)}
                className={inputCls}
                placeholder="STAFF"
              />
              <datalist id="ky-posisi-opts">
                {(opts?.posisi || []).map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="ky-divisi" className={labelCls}>Divisi (Kol. F)</label>
              <input
                id="ky-divisi"
                type="text"
                list="ky-divisi-opts"
                value={form.divisi}
                onChange={(e) => update('divisi', e.target.value)}
                className={inputCls}
                placeholder="Contoh: Operasional / Umum"
              />
              <datalist id="ky-divisi-opts">
                {(opts?.divisi || []).map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="ky-lini" className={labelCls}>
                Lini Bisnis (Kol. G)
                <span className={missingBadgeCls}>Manual</span>
              </label>
              <input
                id="ky-lini"
                type="text"
                list="ky-lini-opts"
                value={form.liniBisnis}
                onChange={(e) => update('liniBisnis', e.target.value)}
                className={inputCls}
                placeholder="Contoh: LBM / NUMETA"
              />
              <datalist id="ky-lini-opts">
                {(opts?.liniBisnis || []).map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="ky-holding" className={labelCls}>
                Holding (Kol. O)
                <span className={missingBadgeCls}>Manual</span>
              </label>
              <input
                id="ky-holding"
                type="text"
                list="ky-holding-opts"
                value={form.holding}
                onChange={(e) => update('holding', e.target.value)}
                className={inputCls}
                placeholder="Contoh: BASYIROH 2 / DUA"
              />
              <datalist id="ky-holding-opts">
                {(opts?.holding || []).map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="ky-status-karyawan" className={labelCls}>
                Status Karyawan (Kol. I)
                <span className={missingBadgeCls}>Manual</span>
              </label>
              <input
                id="ky-status-karyawan"
                type="text"
                list="ky-status-karyawan-opts"
                value={form.statusKaryawan}
                onChange={(e) => handleStatusKaryawanChange(e.target.value)}
                className={inputCls}
                placeholder="PKWT / PKWTT / Probation"
              />
              <datalist id="ky-status-karyawan-opts">
                {(opts?.statusKaryawan || []).map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="ky-email-leader" className={labelCls}>
                Email Leader (Kol. X)
                <span className={missingBadgeCls}>Manual</span>
              </label>
              <input
                id="ky-email-leader"
                type="email"
                value={form.emailLeader}
                onChange={(e) => update('emailLeader', e.target.value)}
                className={inputCls}
                placeholder="leader@perusahaan.com"
              />
            </div>

            <div className="sm:col-span-1 lg:col-span-1">
              <label htmlFor="ky-tgl-masuk" className={labelCls}>Tanggal Masuk (Kol. H)</label>
              <input
                id="ky-tgl-masuk"
                type="date"
                value={tanggalMasukDate}
                onChange={(e) => {
                  setTanggalMasukDate(e.target.value);
                  update('tanggalMasuk', formatTanggalIndo(e.target.value));
                }}
                className={inputCls}
              />
              {form.tanggalMasuk && (
                <span className="block text-[10px] text-stone-500 mt-0.5">Tulis: {form.tanggalMasuk}</span>
              )}
            </div>

            <div className="sm:col-span-1 lg:col-span-2">
              <label htmlFor="ky-tgl-habis" className={labelCls}>Tanggal Habis Kontrak (Kol. J)</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  id="ky-tgl-habis"
                  type="date"
                  disabled={isPkwtt}
                  value={tanggalHabisDate}
                  onChange={(e) => {
                    setTanggalHabisDate(e.target.value);
                    update('tanggalHabisKontrak', formatTanggalIndo(e.target.value));
                  }}
                  className={`${inputCls} disabled:opacity-50`}
                />
                <input
                  type="text"
                  aria-label="Format teks tanggal habis kontrak"
                  value={form.tanggalHabisKontrak}
                  disabled={isPkwtt}
                  onChange={(e) => update('tanggalHabisKontrak', e.target.value)}
                  className={`${inputCls} disabled:opacity-50`}
                  placeholder={isPkwtt ? '-' : 'Teks tanggal / "-"'}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Prefilled summary from applicant record */}
        <section className="space-y-3 pt-1">
          <div className="border-b border-editorial-border pb-2">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-stone-800">
              2. Resume Otomatis dari Berkas Pelamar
            </h4>
            <p className="text-[11px] text-stone-500 mt-0.5">
              Perubahan di sini hanya berlaku untuk data yang dikirim ke BANK DATA KARYAWAN (tidak mengubah berkas pelamar asli).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="ky-nama" className={labelCls}>Nama Lengkap (Kol. B) *</label>
              <input
                id="ky-nama"
                type="text"
                required
                value={form.nama}
                onChange={(e) => update('nama', e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="ky-jk" className={labelCls}>Jenis Kelamin (Kol. D)</label>
              <select
                id="ky-jk"
                value={form.jk}
                onChange={(e) => update('jk', e.target.value as 'L' | 'P' | '')}
                className={`${inputCls} cursor-pointer`}
              >
                <option value="">-</option>
                <option value="L">L (Laki-laki)</option>
                <option value="P">P (Perempuan)</option>
              </select>
            </div>

            <div>
              <label htmlFor="ky-tempat-lahir" className={labelCls}>Tempat Lahir (Kol. P)</label>
              <input
                id="ky-tempat-lahir"
                type="text"
                value={form.tempatLahir}
                onChange={(e) => update('tempatLahir', e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="ky-tgl-lahir" className={labelCls}>Tanggal Lahir (Kol. Q)</label>
              <input
                id="ky-tgl-lahir"
                type="text"
                value={form.tanggalLahir}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm((prev) => {
                    if (!prev) return prev;
                    const calc = hitungUmur(val);
                    return { ...prev, tanggalLahir: val, ...(calc !== '' ? { umur: calc } : {}) };
                  });
                }}
                className={inputCls}
                placeholder="Contoh: 14 Maret 1998"
              />
            </div>

            <div>
              <label htmlFor="ky-umur" className={labelCls}>Umur (Kol. R)</label>
              <input
                id="ky-umur"
                type="number"
                min={0}
                max={120}
                value={form.umur}
                onChange={(e) => update('umur', e.target.value === '' ? '' : parseInt(e.target.value, 10))}
                className={`${inputCls} tabular-nums`}
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="ky-pendidikan" className={labelCls}>Pendidikan Terakhir (Kol. N)</label>
              <input
                id="ky-pendidikan"
                type="text"
                value={form.pendidikan}
                onChange={(e) => update('pendidikan', e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="ky-status-nikah" className={labelCls}>Status Pernikahan (Kol. AC)</label>
              <input
                id="ky-status-nikah"
                type="text"
                list="ky-status-nikah-opts"
                value={form.statusPernikahan}
                onChange={(e) => update('statusPernikahan', e.target.value)}
                className={inputCls}
              />
              <datalist id="ky-status-nikah-opts">
                {(opts?.statusPernikahan || []).map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="ky-alamat-tinggal" className={labelCls}>Alamat Tinggal (Kol. S)</label>
              <input
                id="ky-alamat-tinggal"
                type="text"
                value={form.alamatTinggal}
                onChange={(e) => update('alamatTinggal', e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="ky-alamat-ktp" className={labelCls}>Alamat KTP (Kol. T)</label>
              <input
                id="ky-alamat-ktp"
                type="text"
                value={form.alamatKtp}
                onChange={(e) => update('alamatKtp', e.target.value)}
                className={inputCls}
                placeholder="IDEM jika sama"
              />
            </div>

            <div>
              <label htmlFor="ky-ktp" className={labelCls}>No. KTP (Kol. U)</label>
              <input
                id="ky-ktp"
                type="text"
                value={form.noKtp}
                onChange={(e) => update('noKtp', e.target.value)}
                className={`${inputCls} font-mono`}
              />
            </div>

            <div>
              <label htmlFor="ky-telp" className={labelCls}>No. Telp (Kol. V)</label>
              <input
                id="ky-telp"
                type="text"
                value={form.noTelp}
                onChange={(e) => update('noTelp', e.target.value)}
                className={`${inputCls} font-mono`}
              />
            </div>

            <div>
              <label htmlFor="ky-email" className={labelCls}>Email Pribadi (Kol. W)</label>
              <input
                id="ky-email"
                type="email"
                value={form.email}
                onChange={(e) => update('email', e.target.value)}
                className={inputCls}
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor="ky-referensi" className={labelCls}>Referensi / Kontak Darurat (Kol. AD)</label>
              <input
                id="ky-referensi"
                type="text"
                value={form.referensi}
                onChange={(e) => update('referensi', e.target.value)}
                className={inputCls}
                placeholder="Contoh: Nofi Setiabudi (Suami) - 085291161423"
              />
            </div>
          </div>
        </section>

        <p className="text-[11px] text-stone-500 border-t border-stone-100 pt-3">
          Kolom <strong>K</strong> (<em>Sisa Kontrak</em>), <strong>M</strong> (<em>Masa Kerja</em>), dan <strong>Y–AB</strong> (<em>Respon Kontrak</em>) dibiarkan kosong/mengikuti rumus sheet.
        </p>
      </form>
    </AdminModal>
  );
};
