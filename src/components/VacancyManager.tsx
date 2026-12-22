import React, { useMemo, useState } from 'react';
import { Briefcase, Plus, Trash2, Save, RefreshCw, Layers, MapPin, DollarSign, ListChecks, Check, X, Eye, EyeOff, Search } from 'lucide-react';
import { AdminEmptyState } from './dashboard/AdminEmptyState';
import { useToast, ConfirmDialog } from './ui/Toast';

interface Vacancy {
  title: string;
  category: string;
  location: string;
  salary: string;
  description: string;
  requirements: string[];
  archived?: boolean;
  status?: string;
  priority?: string;
  user?: string;
  recruiter?: string;
  tanggalDibuka?: string;
  tanggalTerakhir?: string;
  tanggalSelesai?: string;
  jumlah?: string;
  gender?: string;
}

interface VacancyManagerProps {
  vacancies: Vacancy[];
  pipelineCounts?: Record<string, { total: number; pending: number }>;
  onSave: (updatedVacancies: Vacancy[]) => Promise<void>;
  loading: boolean;
  successMessage: string | null;
  errorMessage: string | null;
  onRefresh: () => void;
}

export const VacancyManager: React.FC<VacancyManagerProps> = ({
  vacancies,
  pipelineCounts,
  onSave,
  loading,
  successMessage,
  errorMessage,
  onRefresh
}) => {
  const [localVacancies, setLocalVacancies] = useState<Vacancy[]>([]);
  const [isEditingList, setIsEditingList] = useState(false);
  const [activeTab, setActiveTab] = useState<number | null>(null);
  const [pendingDeleteIdx, setPendingDeleteIdx] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('all');
  const toast = useToast();

  const isItemArchived = (v: Vacancy) => {
    return v.archived === true || String(v.archived).toLowerCase() === 'true' || v.status === 'Closed-Filled' || v.status === 'Closed-Unfilled';
  };

  // Sync with prop when edit mode is first clicked
  const startEditing = () => {
    setLocalVacancies(JSON.parse(JSON.stringify(vacancies)));
    setIsEditingList(true);
    if (vacancies.length > 0) {
      setActiveTab(0);
    } else {
      setActiveTab(null);
    }
  };

  const cancelEditing = () => {
    setIsEditingList(false);
    setActiveTab(null);
  };

  const handleFieldChange = (index: number, field: keyof Vacancy, value: any) => {
    const updated = [...localVacancies];
    updated[index] = { ...updated[index], [field]: value };
    setLocalVacancies(updated);
  };

  const handleRequirementsChange = (index: number, requirementsText: string) => {
    const updated = [...localVacancies];
    updated[index] = { ...updated[index], requirements: requirementsText.split('\n') };
    setLocalVacancies(updated);
  };

  // Toggle active / archived state.
  // Activating (archived: false) ALWAYS sets status: 'Open' so it immediately shows up in candidate portal!
  // Archiving (archived: true) sets status: 'Closed-Filled'.
  const handleToggleArchive = async (index: number) => {
    if (isEditingList) {
      const current = localVacancies[index];
      const currentlyArchived = isItemArchived(current);
      const willBeArchived = !currentlyArchived;
      const updated = [...localVacancies];
      updated[index] = {
        ...current,
        archived: willBeArchived,
        status: willBeArchived ? 'Closed-Filled' : 'Open'
      };
      setLocalVacancies(updated);
      toast('info', willBeArchived
        ? `Lowongan "${current.title}" ditandai untuk diarsipkan (klik Terapkan Perubahan untuk menyimpan).`
        : `Lowongan "${current.title}" diaktifkan (klik Terapkan Perubahan untuk menyimpan).`);
    } else {
      const current = vacancies[index];
      const currentlyArchived = isItemArchived(current);
      const willBeArchived = !currentlyArchived;
      const updated = vacancies.map((v, i) =>
        i === index
          ? {
              ...v,
              archived: willBeArchived,
              status: willBeArchived ? 'Closed-Filled' : 'Open'
            }
          : v
      );
      try {
        await onSave(updated);
        toast('success', willBeArchived
          ? `Lowongan "${current.title}" berhasil diarsipkan.`
          : `Lowongan "${current.title}" berhasil diaktifkan dan langsung tayang di menu pelamar!`);
      } catch {
        toast('error', 'Gagal memperbarui status lowongan.');
      }
    }
  };

  const addVacancy = () => {
    const newVac: Vacancy = {
      title: 'Posisi Baru',
      category: 'Pilih Kategori',
      location: 'Kota / Hub kerja',
      salary: 'Rentang Gaji',
      description: 'Deskripsi pekerjaan singkat di sini...',
      requirements: ['Persyaratan Utama 1'],
      archived: false,
      status: 'Open',
      priority: 'Normal',
      jumlah: '1'
    };
    const updated = [...localVacancies, newVac];
    setLocalVacancies(updated);
    setSearchQuery('');
    setStatusFilter('all');
    setActiveTab(updated.length - 1);
  };

  const deleteVacancy = (index: number) => {
    const updated = localVacancies.filter((_, i) => i !== index);
    setLocalVacancies(updated);
    if (updated.length > 0) {
      setActiveTab(Math.max(0, index - 1));
    } else {
      setActiveTab(null);
    }
  };

  const handleSave = async () => {
    const invalid = localVacancies.some(v => !v.title.trim());
    if (invalid) {
      toast('error', 'Nama Posisi / Jabatan tidak boleh kosong.');
      return;
    }
    const cleaned = localVacancies.map(v => {
      const isArchived = isItemArchived(v);
      return {
        ...v,
        archived: isArchived,
        status: isArchived ? (v.status === 'Closed-Unfilled' ? 'Closed-Unfilled' : 'Closed-Filled') : 'Open',
        requirements: v.requirements.map(r => r.trim()).filter(r => r.length > 0)
      };
    });
    await onSave(cleaned);
    setIsEditingList(false);
  };

  // If not editing, display read-only view
  const displayList = isEditingList ? localVacancies : vacancies;
  const activeCount = useMemo(
    () => displayList.filter((v) => !isItemArchived(v)).length,
    [displayList]
  );
  const archivedCount = displayList.length - activeCount;

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return displayList
      .map((vac, idx) => ({ vac, idx, isArchived: isItemArchived(vac) }))
      .filter(({ vac, isArchived }) => {
        if (statusFilter === 'active' && isArchived) return false;
        if (statusFilter === 'archived' && !isArchived) return false;
        if (!q) return true;
        return (
          (vac.title || '').toLowerCase().includes(q) ||
          (vac.category || '').toLowerCase().includes(q) ||
          (vac.location || '').toLowerCase().includes(q)
        );
      });
  }, [displayList, searchQuery, statusFilter]);

  const isFiltered = searchQuery.trim().length > 0 || statusFilter !== 'all';
  const selectedIdx = activeTab !== null ? activeTab : (displayList.length > 0 ? 0 : null);
  const selectedVacancy = selectedIdx !== null ? displayList[selectedIdx] : null;
  const selectedIsArchived = selectedVacancy ? isItemArchived(selectedVacancy) : false;

  return (
    <div className="bg-white rounded-2xl border border-editorial-border shadow-xl overflow-hidden font-sans berkas-stripe" id="vacancy-manager-card">
      {/* Top action header info — Luzie Trusted HR ink */}
      <div className="bg-editorial-navy px-6 py-6 text-white flex flex-col md:flex-row md:items-center justify-between gap-4 select-none relative overflow-hidden rounded-t-2xl">
        {/* Abstract design elements underlay */}
        <div className="absolute inset-0 opacity-10 mix-blend-overlay pointer-events-none select-none">
          <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <pattern id="admin-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                <path d="M 20 0 L 0 0 0 20" fill="none" stroke="white" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#admin-grid)" />
          </svg>
        </div>
        <div className="absolute -top-10 -right-10 w-40 h-40 bg-brand-700/25 rounded-full blur-2xl pointer-events-none"></div>
        <div className="absolute -bottom-12 -left-12 w-44 h-44 bg-amber-500/20 rounded-full blur-2xl pointer-events-none"></div>

        <div className="space-y-1.5 relative z-10">
          <div className="flex items-center space-x-2">
            <span className="p-1.5 bg-brand-700/20 text-brand-200 rounded-lg border border-brand-700/40">
              <Briefcase className="h-5 w-5" />
            </span>
            <h2 className="text-xl font-black tracking-tight leading-none text-white">Kelola Lowongan Aktif</h2>
          </div>
          <p className="text-xs text-stone-300 font-medium">
            Atur formasi jabatan lowongan kerja. Posisi yang berstatus <strong>Aktif</strong> otomatis muncul di menu pelamar.
          </p>
        </div>

        <div className="flex items-center space-x-2 relative z-10">
          <button
            onClick={onRefresh}
            className="p-2.5 bg-white/10 hover:bg-white/20 text-white rounded-xl transition-all border border-white/20 cursor-pointer"
            title="Refresh Data"
            disabled={loading}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {!isEditingList ? (
            <button
               onClick={startEditing}
              className="px-4 py-2.5 bg-brand-700 hover:bg-brand-800 text-white font-extrabold text-xs rounded-xl shadow-md transition-all cursor-pointer flex items-center space-x-1.5"
            >
              <Plus className="h-4 w-4" />
              <span>Edit Formasi Lowongan</span>
            </button>
          ) : (
            <div className="flex items-center space-x-2">
              <button
                onClick={cancelEditing}
                className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl transition-all cursor-pointer"
              >
                Batal
              </button>
              <button
                onClick={handleSave}
                disabled={loading}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-xl shadow-md transition-all cursor-pointer flex items-center space-x-1.5"
              >
                {loading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span>Terapkan Perubahan</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Messages */}
      {successMessage && (
        <div className="bg-emerald-50 border-b border-emerald-100 px-6 py-3.5 text-xs text-emerald-800 font-bold flex items-center space-x-2 animate-pulse">
          <Check className="h-4 w-4 text-emerald-600" />
          <span>{successMessage}</span>
        </div>
      )}
      {errorMessage && (
        <div className="bg-rose-50 border-b border-rose-100 px-6 py-3.5 text-xs text-rose-800 font-bold flex items-center space-x-2">
          <X className="h-4 w-4 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      {displayList.length === 0 ? (
        <div className="p-6">
          <AdminEmptyState
            icon={<Briefcase className="h-7 w-7" />}
            title="Belum Ada Lowongan Terdaftar"
            body="Belum ada formasi terdaftar. Buat formasi lowongan aktif yang pertama agar muncul di portal pelamar."
            actionLabel={isEditingList ? 'Tambah Lowongan Perdana' : undefined}
            onAction={isEditingList ? addVacancy : undefined}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-0 border-t border-stone-100">
          {/* Left Navigation Sidepanel */}
          <div className="lg:col-span-4 border-r border-stone-100 bg-stone-50/50 flex flex-col max-h-[550px]">
            <div className="p-4 pb-3 space-y-2.5 border-b border-stone-100 bg-stone-50/80 shrink-0">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold text-stone-500 uppercase tracking-widest block">
                  Daftar Lowongan ({isFiltered ? `${filteredItems.length} / ${displayList.length}` : displayList.length})
                </span>
                {isEditingList && (
                  <button
                    onClick={addVacancy}
                    className="p-1 hover:bg-stone-200 rounded text-brand-700 font-bold text-[10px] flex items-center space-x-0.5 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Tambah</span>
                  </button>
                )}
              </div>

              <div className="relative">
                <Search className="h-3.5 w-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && searchQuery) {
                      setSearchQuery('');
                    }
                  }}
                  placeholder="Cari posisi, kategori, lokasi..."
                  aria-label="Cari lowongan"
                  className="w-full bg-white border border-editorial-border focus:border-brand-700 focus:ring-2 focus:ring-brand-100 rounded-xl pl-9 pr-8 py-2 text-xs font-medium text-stone-800 placeholder:text-stone-400 outline-hidden transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Hapus pencarian"
                    className="p-1 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-md absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5" role="group" aria-label="Filter status lowongan">
                {(
                  [
                    { key: 'all', label: `Semua (${displayList.length})` },
                    { key: 'active', label: `Aktif (${activeCount})` },
                    { key: 'archived', label: `Arsip (${archivedCount})` },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setStatusFilter(opt.key)}
                    className={`flex-1 px-2 py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer whitespace-nowrap tabular-nums ${
                      statusFilter === opt.key
                        ? 'bg-brand-50 text-brand-700 border-brand-200'
                        : 'bg-white text-stone-600 border-editorial-border hover:bg-stone-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 pt-3 space-y-1.5 overflow-y-auto flex-1 min-h-0">
              {filteredItems.length === 0 ? (
                <div className="py-10 px-3 text-center space-y-2.5">
                  <div className="mx-auto h-9 w-9 rounded-full bg-stone-100 text-stone-400 flex items-center justify-center">
                    <Search className="h-4 w-4" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-stone-700">Lowongan tidak ditemukan</p>
                    <p className="text-[11px] text-stone-500">
                      {searchQuery.trim()
                        ? `Tidak ada kecocokan untuk "${searchQuery.trim()}".`
                        : 'Tidak ada lowongan pada filter status ini.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('all');
                    }}
                    className="inline-flex items-center px-3 py-1.5 rounded-lg border border-editorial-border bg-white hover:bg-stone-100 text-[11px] font-bold text-brand-700 transition-colors cursor-pointer"
                  >
                    Reset pencarian
                  </button>
                </div>
              ) : (
                filteredItems.map(({ vac, idx, isArchived }) => (
                  <div
                    key={idx}
                    onClick={() => setActiveTab(idx)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer text-left flex items-start justify-between space-x-3 ${
                      selectedIdx === idx
                        ? 'bg-brand-50 border-brand-200 text-editorial-navy shadow-xs ring-1 ring-brand-100'
                        : 'bg-white hover:bg-stone-100 border-editorial-border text-stone-700'
                    }`}
                  >
                    <div className="space-y-1 truncate flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-black truncate leading-tight block">{vac.title || '(Tanpa Nama)'}</span>
                        {isArchived ? (
                          <span className="shrink-0 text-[10px] bg-amber-100 text-amber-800 border border-amber-200 font-extrabold px-1.5 py-0.2 rounded uppercase tracking-wider">Arsip</span>
                        ) : (
                          <span className="shrink-0 text-[10px] bg-emerald-100 text-emerald-800 border border-emerald-200 font-extrabold px-1.5 py-0.2 rounded uppercase tracking-wider">Aktif</span>
                        )}
                      </div>
                      <span className="text-[10px] font-semibold text-stone-500 block truncate">{vac.category || 'Belum diisi'}</span>
                      {(() => {
                        const pipe = pipelineCounts?.[String(vac.title || '').toLowerCase().trim()];
                        return pipe && pipe.total > 0 ? (
                          <span className="text-[10px] font-bold text-brand-700 block tabular-nums">
                            {pipe.total} pelamar · {pipe.pending} menunggu
                          </span>
                        ) : null;
                      })()}
                    </div>
                    {isEditingList && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setPendingDeleteIdx(idx);
                        }}
                        className="p-1 bg-stone-50 hover:bg-rose-50 text-stone-500 hover:text-rose-600 rounded-md transition-colors min-h-[32px] min-w-[32px] flex items-center justify-center cursor-pointer"
                        title="Hapus Lowongan"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Right Detail / Edit Panel */}
          <div className="lg:col-span-8 p-6 space-y-6">
            {selectedVacancy ? (
              <div className="space-y-5">
                <div className="border-b border-stone-100 pb-4">
                  <span className="text-[10px] font-black text-brand-700 bg-brand-50 rounded-md px-2.5 py-1 uppercase tracking-wide inline-block mb-2">
                    Evaluasi & Atur Kriteria Detail
                  </span>
                  
                  {isEditingList ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <label className="text-[10px] font-black text-stone-500 uppercase tracking-widest">Jabatan Posisi</label>
                          <input
                            type="text"
                            value={selectedVacancy.title}
                            onChange={(e) => handleFieldChange(selectedIdx!, 'title', e.target.value)}
                            className="w-full bg-stone-50 border border-editorial-border focus:border-brand-700 rounded-xl p-2.5 text-xs font-extrabold outline-hidden shadow-xs"
                            placeholder="Contoh: Senior Full Stack Developer"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-black text-stone-500 uppercase tracking-widest">Kategori</label>
                          <input
                            type="text"
                            value={selectedVacancy.category}
                            onChange={(e) => handleFieldChange(selectedIdx!, 'category', e.target.value)}
                            className="w-full bg-stone-50 border border-editorial-border focus:border-brand-700 rounded-xl p-2.5 text-xs font-bold outline-hidden shadow-xs"
                            placeholder="Contoh: IT / Engineering"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <h3 className="text-xl font-black text-slate-900 tracking-tight leading-relaxed">
                      {selectedVacancy.title}
                    </h3>
                  )}

                  {/* Status & Archival Control Panel */}
                  <div className="mt-4 p-4 bg-stone-50 border border-stone-200 rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-left">
                    <div className="flex items-center space-x-3">
                      <span className={`h-3 w-3 rounded-full shrink-0 ${selectedIsArchived ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`}></span>
                      <div>
                        <div className="flex items-center space-x-2">
                          <p className="text-xs font-black text-stone-900">
                            Status: {selectedIsArchived ? 'Diarsipkan (Nonaktif)' : 'Aktif / Terbuka'}
                          </p>
                          {selectedIsArchived ? (
                            <span className="text-[10px] bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded-full border border-amber-200">
                              Tidak Tayang di Pelamar
                            </span>
                          ) : (
                            <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full border border-emerald-200">
                              Tayang di Menu Pelamar
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-stone-500 font-medium leading-normal mt-0.5">
                          {selectedIsArchived 
                            ? 'Posisinya disembunyikan dari daftar portal lamaran pelamar. Klik "Aktifkan Lowongan" untuk menayangkannya kembali.' 
                            : 'Posisinya aktif dan tampil di halaman formulir pelamar agar kandidat dapat langsung memilih dan melamar.'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleArchive(selectedIdx!)}
                      disabled={loading}
                      className={`text-xs font-bold px-4 py-2 rounded-xl border shadow-xs transition-all cursor-pointer shrink-0 flex items-center space-x-1.5 ${
                        selectedIsArchived 
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-emerald-600/20' 
                          : 'bg-white hover:bg-amber-50 text-amber-800 border-amber-300'
                      }`}
                    >
                      {selectedIsArchived ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Aktifkan Lowongan ini</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          <span>Arsipkan Lowongan ini</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Grid criteria parameters */}
                <div className="grid grid-cols-1 gap-4">
                  {/* Location field */}
                  <div className="bg-stone-50 border border-editorial-border rounded-xl p-3.5 flex items-start space-x-3">
                    <div className="p-2 bg-brand-50 text-brand-700 rounded-lg">
                      <MapPin className="h-4 w-4" />
                    </div>
                    <div className="flex-1 space-y-1">
                      <span className="text-[10px] font-black uppercase tracking-wider text-stone-500 block">Penempatan Kerja</span>
                      {isEditingList ? (
                        <input
                          type="text"
                          value={selectedVacancy.location}
                          onChange={(e) => handleFieldChange(selectedIdx!, 'location', e.target.value)}
                          className="w-full bg-white border border-stone-200 focus:border-brand-700 rounded-lg px-2 py-1 text-xs font-bold outline-hidden"
                          placeholder="Solo / Remote"
                        />
                      ) : (
                        <span className="text-xs font-bold text-stone-800 block">{selectedVacancy.location || 'Belum dikonfigurasi'}</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Job Description row */}
                <div className="bg-stone-50 border border-editorial-border rounded-xl p-4 space-y-2">
                  <div className="flex items-center space-x-2 text-stone-500">
                    <Layers className="h-3.5 w-3.5" />
                    <span className="text-[10px] font-black uppercase tracking-widest">Deskripsi Formasi Jabatan / Tugas Pokok</span>
                  </div>
                  {isEditingList ? (
                    <textarea
                      rows={3}
                      value={selectedVacancy.description}
                      onChange={(e) => handleFieldChange(selectedIdx!, 'description', e.target.value)}
                      className="w-full bg-white border border-stone-200 focus:border-brand-700 rounded-xl p-2.5 text-xs font-medium outline-hidden"
                      placeholder="Masukkan deskripsi penawaran / tugas ringkas untuk posisi..."
                    />
                  ) : (
                    <p className="text-xs text-stone-500 font-semibold leading-relaxed whitespace-pre-line text-left">
                      {selectedVacancy.description || 'Tidak ada deskripsi rinci untuk jabatan ini.'}
                    </p>
                  )}
                </div>

                {/* Primary Qualifications bullet lists mapping */}
                <div className="bg-stone-50 border border-editorial-border rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-editorial-border pb-2">
                    <div className="flex items-center space-x-2 text-stone-500">
                      <ListChecks className="h-3.5 w-3.5" />
                      <span className="text-[10px] font-black uppercase tracking-widest">Kualifikasi & Persyaratan Khusus</span>
                    </div>
                    {isEditingList && (
                      <span className="text-[10px] text-brand-700 font-black">Satu kualifikasi per baris</span>
                    )}
                  </div>

                  {isEditingList ? (
                    <textarea
                      rows={5}
                      value={selectedVacancy.requirements.join('\n')}
                      onChange={(e) => handleRequirementsChange(selectedIdx!, e.target.value)}
                      className="w-full bg-white border border-stone-200 focus:border-brand-700 rounded-xl p-2.5 text-xs font-mono outline-hidden"
                      placeholder="Satu baris berisi satu poin persyaratan kualifikasi..."
                    />
                  ) : (
                    <ul className="space-y-2 text-left text-xs text-stone-600 font-semibold list-disc pl-4.5 leading-relaxed">
                      {selectedVacancy.requirements && selectedVacancy.requirements.filter(r => r.trim()).length > 0 ? (
                        selectedVacancy.requirements.filter(r => r.trim()).map((req, rIdx) => (
                          <li key={rIdx}>{req}</li>
                        ))
                      ) : (
                        <p className="text-stone-500 font-medium">Bebas kualifikasi khusus.</p>
                      )}
                    </ul>
                  )}
                </div>
              </div>
            ) : (
              <div className="py-24 text-center text-stone-500 font-medium">
                Pilih lowongan di panel kiri untuk melihat kriteria selengkapnya.
              </div>
            )}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={pendingDeleteIdx !== null}
        title="Hapus formasi lowongan?"
        body={`Formasi "${pendingDeleteIdx !== null ? localVacancies[pendingDeleteIdx]?.title || 'ini' : 'ini'}" akan dihapus dari daftar edit. Perubahan tersimpan saat Anda menekan Terapkan Perubahan.`}
        confirmLabel="Hapus Formasi"
        onCancel={() => setPendingDeleteIdx(null)}
        onConfirm={() => {
          if (pendingDeleteIdx !== null) deleteVacancy(pendingDeleteIdx);
          setPendingDeleteIdx(null);
        }}
      />
    </div>
  );
};
