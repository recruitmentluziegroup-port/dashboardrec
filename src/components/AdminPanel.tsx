import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Search, ChevronDown, Download, Check, X, Edit2, LogOut, LayoutDashboard, ListFilter, User, FileText, ArrowLeft, RefreshCw, Calendar, Eye, Briefcase, Plus, Trash2, Save, Printer, TableProperties, CalendarDays, Inbox, CloudOff, MoreHorizontal, Clock, FileBarChart, Megaphone, Send } from 'lucide-react';
import { Applicant, ApplicationStatus, Anak, PendidikanFormal, Kursus, PengalamanKerja, ReferensiPerusahaan, Organisasi, ReferensiKontak } from '../types';
import { AdminDashboard } from './AdminDashboard';
import { VacancyManager } from './VacancyManager';
import { PrintableDetail } from './dashboard/PrintableDetail';
import { TrackerTable } from './TrackerTable';
import { TrackerModal } from './TrackerModal';
import { CalendarAgenda } from './CalendarAgenda';
import { InterviewModal } from './InterviewModal';
import { LaporanHarian } from './LaporanHarian';
import { BudgetIklan } from './BudgetIklan';
import { KaryawanExportModal } from './KaryawanExportModal';
import { AdminEmptyState } from './dashboard/AdminEmptyState';
import { AdminModal } from './dashboard/AdminModal';
import { AdminSkeleton } from './dashboard/AdminSkeleton';
import { BerkasIdChip } from './dashboard/BerkasIdChip';
import { CommandPalette } from './dashboard/CommandPalette';
import { useToast, ConfirmDialog } from './ui/Toast';
import type { Interview } from '../lib/interview-links';

// Indonesian label for each status (used in list and detail badges)
const STATUS_LABELS: Record<ApplicationStatus, string> = {
  Pending: 'Belum Direview',
  Reviewed: 'Sedang di Review',
  Accepted: 'Lolos Seleksi',
  Rejected: 'Gugur Seleksi',
  'Interview HR': 'Wawancara HR',
  'Interview User': 'Wawancara User',
};

// Tailwind class for the status badge — Direction A semantic (no blue/purple second brand)
const STATUS_BADGE_CLASS: Record<ApplicationStatus, string> = {
  Pending: 'bg-amber-100 text-amber-700 border border-amber-200',
  Reviewed: 'bg-stone-100 text-editorial-navy border border-editorial-border',
  Accepted: 'bg-green-50 text-editorial-green border border-green-200',
  Rejected: 'bg-red-50 text-editorial-red border border-red-200',
  'Interview HR': 'bg-amber-50 text-amber-800 border border-amber-200',
  'Interview User': 'bg-orange-50 text-brand-700 border border-brand-200',
};

const REJECTION_REASON_PRESETS = [
  'Pengalaman belum sesuai',
  'Kualifikasi / skill belum memenuhi',
  'Hasil wawancara kurang sesuai',
  'Domisili / jarak terlalu jauh',
  'Ekspektasi gaji di luar anggaran',
  'Tidak hadir / mengundurkan diri',
] as const;

// Pipeline aging — days waiting in Pending/Reviewed (drives warning chips)
const agingDays = (c: Applicant): number | null => {
  if (c.status !== 'Pending' && c.status !== 'Reviewed') return null;
  const t = new Date(c.submissionDate).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.floor((Date.now() - t) / 86400000);
};

// Aging chip — amber after 7 days in triage, red after 14 (shared table + mobile)
const AgingChip: React.FC<{ c: Applicant }> = ({ c }) => {
  const d = agingDays(c);
  if (d === null || d < 7) return null;
  return (
    <span
      className={`ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-extrabold align-middle ${d >= 14 ? 'bg-red-50 text-editorial-red' : 'bg-amber-100 text-amber-700'}`}
      title={`Berkas menunggu ${d} hari tanpa perubahan status`}
    >
      <Clock className="h-2.5 w-2.5" />
      {d} hari
    </span>
  );
};

interface AdminPanelProps {
  onLogout: () => void;
  adminEmail: string;
}

type AdminTab = 'dashboard' | 'list' | 'vacancies' | 'tracker' | 'calendar' | 'laporan' | 'budget';

const VALID_TABS: AdminTab[] = ['dashboard', 'list', 'vacancies', 'tracker', 'calendar', 'laporan', 'budget'];

// Deep-link (?tab=&status=&id=&q=&pos=&sort=) — shareable + refresh-safe admin state
function readAdminParams(): { tab: AdminTab; id: string | null; q: string; status: string; pos: string; sort: 'newest' | 'oldest' | 'name' } {
  const p = new URLSearchParams(window.location.search);
  const tab = p.get('tab');
  const sort = p.get('sort');
  return {
    tab: VALID_TABS.includes(tab as AdminTab) ? (tab as AdminTab) : 'dashboard',
    id: p.get('id') || null,
    q: p.get('q') || '',
    status: p.get('status') || '',
    pos: p.get('pos') || '',
    sort: sort === 'oldest' || sort === 'name' ? sort : 'newest',
  };
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ onLogout, adminEmail }) => {
  const [candidates, setCandidates] = useState<Applicant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<Date | null>(null);

  // View state tracking (initialized from URL deep-link when present)
  const [viewMode, setViewMode] = useState<AdminTab>(() => readAdminParams().tab);
  const [selectedId, setSelectedId] = useState<string | null>(() => readAdminParams().id);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isNotifOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setIsNotifOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsNotifOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isNotifOpen]);

  // Search & Filter state (initialized from URL deep-link when present)
  const [searchQuery, setSearchQuery] = useState(() => readAdminParams().q);
  const [statusFilter, setStatusFilter] = useState(() => readAdminParams().status);
  const [positionFilter, setPositionFilter] = useState(() => readAdminParams().pos);
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name'>(() => readAdminParams().sort);

  // ⌘K / Ctrl+K command palette
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // URL sync flags (skip push on first render + on browser back/forward)
  const skipPush = useRef(true);
  const suppressPush = useRef(false);

  // State → URL: tab/record changes push history (back-button safe), filters replace
  useEffect(() => {
    const params = new URLSearchParams();
    if (viewMode !== 'dashboard') params.set('tab', viewMode);
    if (selectedId) params.set('id', selectedId);
    if (searchQuery) params.set('q', searchQuery);
    if (statusFilter) params.set('status', statusFilter);
    if (positionFilter) params.set('pos', positionFilter);
    if (sortBy !== 'newest') params.set('sort', sortBy);
    const url = '/admin' + (params.toString() ? `?${params.toString()}` : '');
    if (skipPush.current || suppressPush.current) {
      skipPush.current = false;
      suppressPush.current = false;
      window.history.replaceState(null, '', url);
    } else {
      window.history.pushState(null, '', url);
    }
  }, [viewMode, selectedId]);

  // Filters → URL (replace only, no history spam)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const setOrDel = (k: string, v: string, isDefault: boolean) => {
      if (!v || isDefault) params.delete(k);
      else params.set(k, v);
    };
    setOrDel('q', searchQuery, false);
    setOrDel('status', statusFilter, false);
    setOrDel('pos', positionFilter, false);
    setOrDel('sort', sortBy, sortBy === 'newest');
    const url = '/admin' + (params.toString() ? `?${params.toString()}` : '');
    window.history.replaceState(null, '', url);
  }, [searchQuery, statusFilter, positionFilter, sortBy]);

  // Browser back/forward → state
  useEffect(() => {
    const onPop = () => {
      const s = readAdminParams();
      suppressPush.current = true;
      setViewMode(s.tab);
      setSelectedId(s.id);
      setSearchQuery(s.q);
      setStatusFilter(s.status);
      setPositionFilter(s.pos);
      setSortBy(s.sort);
      setIsPrintMode(false);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Edit Mode state tracking
  const [isEditing, setIsEditing] = useState(false);
  const [editedRecord, setEditedRecord] = useState<Applicant | null>(null);
  const [saving, setSaving] = useState(false);

  // Active section tab inside individual candidate detail view
  const [activeDetailTab, setActiveDetailTab] = useState<number>(1);

  // Print Mode state tracking
  const [isPrintMode, setIsPrintMode] = useState(false);

  // Vacancies manager states
  const [vacancies, setVacancies] = useState<any[]>([]);
  const [vacanciesLoading, setVacanciesLoading] = useState(false);
  const [vacanciesError, setVacanciesError] = useState<string | null>(null);
  const [vacanciesSuccessMsg, setVacanciesSuccessMsg] = useState<string | null>(null);

  // Treker Posisi states — decoupled from vacancies, own store (?store=trackers)
  const [trackers, setTrackers] = useState<any[]>([]);
  const [isTrackerModalOpen, setIsTrackerModalOpen] = useState(false);
  const [editingTracker, setEditingTracker] = useState<any | null>(null);

  // Interviews (tracker calendar agenda)
  const [interviews, setInterviews] = useState<Interview[]>([]);
  const [weekAnchor, setWeekAnchor] = useState<Date>(new Date());
  const [isInterviewModalOpen, setIsInterviewModalOpen] = useState(false);
  const [editingInterview, setEditingInterview] = useState<Interview | null>(null);

  // Non-blocking feedback (replaces native alert/confirm)
  const toast = useToast();
  const [confirmState, setConfirmState] = useState<{
    title: string;
    body: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);

  // Reset all list filters at once (used by empty-state recovery)
  const resetListFilters = () => {
    setSearchQuery('');
    setStatusFilter('');
    setPositionFilter('');
    setSortBy('newest');
    setHealthFilter('');
    setSelectedIds([]);
  };

  // Triage velocity: health filter, bulk selection, saved views
  const [healthFilter, setHealthFilter] = useState<'' | 'overdue' | 'dupe' | 'incomplete'>('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<ApplicationStatus | ''>('');
  const [bulkWorking, setBulkWorking] = useState(false);
  const [savedViews, setSavedViews] = useState<Array<{ name: string; q: string; status: string; pos: string; sort: string }>>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('luzie_saved_views_v1') || '[]');
      return Array.isArray(raw) ? raw.slice(0, 5) : [];
    } catch {
      return [];
    }
  });
  const [showSaveView, setShowSaveView] = useState(false);
  const [saveViewName, setSaveViewName] = useState('');
  // Row overflow menu (single open at a time — keeps Tinjau the only primary CTA)
  const [openRowMenu, setOpenRowMenu] = useState<string | null>(null);
  // Rejection reason note modal (triggered when setting status to Rejected or editing note)
  const [rejectModalState, setRejectModalState] = useState<{
    mode: 'single' | 'bulk' | 'edit-note';
    targetIds: string[];
    candidateName?: string;
    position?: string;
    note: string;
  } | null>(null);
  const [rejectSubmitting, setRejectSubmitting] = useState(false);
  // Resume & export modal for accepted candidates → BANK DATA KARYAWAN
  const [exportKaryawanTarget, setExportKaryawanTarget] = useState<Applicant | null>(null);
  const [exportedKaryawanMap, setExportedKaryawanMap] = useState<
    Record<string, { rowNumber: number; no: number; sheetTab: string }>
  >({});

  const authHeaders = () => {
    const token = localStorage.getItem('luzie_admin_token');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return headers;
  };

  const fetchInterviews = async () => {
    try {
      const token = localStorage.getItem('luzie_admin_token');
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch('/api/admin/interviews', { headers });
      const data = await res.json();
      if (res.ok && Array.isArray(data)) {
        setInterviews(data);
      } else if (res.ok && Array.isArray(data?.data)) {
        setInterviews(data.data);
      }
    } catch (err) {
      console.error('Gagal memuat jadwal wawancara', err);
    }
  };

  useEffect(() => {
    fetchInterviews();
  }, []);

  const fetchVacancies = async () => {
    setVacanciesLoading(true);
    setVacanciesError(null);
    try {
      const token = localStorage.getItem('luzie_admin_token');
      const headers: any = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      // Use the protected admin endpoint — returns ALL vacancies including archived
      const res = await fetch('/api/admin/vacancies', { headers });
      const data = await res.json();
      if (res.ok && Array.isArray(data)) {
        setVacancies(data);
      } else if (!res.ok) {
        setVacanciesError(data?.error || 'Gagal memuat daftar lowongan pekerjaan dari server.');
      } else {
        // Response ok but not array — unexpected server response
        setVacanciesError('Respons server tidak valid. Silakan coba refresh.');
      }
    } catch (err) {
      setVacanciesError('Gagal memuat daftar lowongan pekerjaan dari server.');
    } finally {
      setVacanciesLoading(false);
    }
  };

  const saveVacancies = async (updatedVacancies: any[]) => {
    setVacanciesLoading(true);
    setVacanciesError(null);
    setVacanciesSuccessMsg(null);
    try {
      const token = localStorage.getItem('luzie_admin_token');
      const headers: any = {
        'Content-Type': 'application/json'
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      // Use the protected admin endpoint — persists to Google Sheets
      const res = await fetch('/api/admin/vacancies', {
        method: 'POST',
        headers,
        body: JSON.stringify(updatedVacancies)
      });
      const json = await res.json();
      if (res.ok) {
        setVacancies(updatedVacancies);
        setVacanciesSuccessMsg('Daftar lowongan pekerjaan berhasil diaplikasikan dan diaktifkan langsung!');
        setTimeout(() => setVacanciesSuccessMsg(null), 5000);
      } else {
        setVacanciesError(json.error || 'Gagal mengirim draf daftar lowongan ke server.');
      }
    } catch (err) {
      setVacanciesError('Terjadi kegagalan jaringan saat mengirim data ke server.');
    } finally {
      setVacanciesLoading(false);
    }
  };

  useEffect(() => {
    fetchVacancies();
  }, []);

  const fetchTrackers = async () => {
    try {
      const res = await fetch('/api/admin/vacancies?store=trackers', { headers: authHeaders() });
      const data = await res.json();
      if (res.ok && Array.isArray(data)) {
        setTrackers(data);
      }
    } catch (err) {
      console.error('Gagal memuat data tracker', err);
    }
  };

  useEffect(() => {
    fetchTrackers();
  }, []);

  const saveTrackers = async (next: any[]) => {
    try {
      const res = await fetch('/api/admin/vacancies?store=trackers', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(next)
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        toast('error', json.error || 'Gagal menyimpan data tracker.');
        return;
      }
      setTrackers(next);
      toast('success', 'Data tracker berhasil disimpan.');
    } catch {
      toast('error', 'Kegagalan jaringan saat menyimpan data tracker.');
    }
  };

  // Fetch all rows
  const fetchApplicants = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('luzie_admin_token');
      const headers: any = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch('/api/admin/applications', { headers });
      const json = await res.json();

      if (res.ok && json.data) {
        setCandidates(json.data);
        setLastSyncAt(new Date());
      } else {
        setError(json.error || 'Gagal memuat daftar pelamar dari Google Sheets.');
      }
    } catch (err) {
      setError('Sistem mendeteksi kegagalan koneksi ke API server.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchApplicants();
  }, []);

  // Fetch individual record details if select candidate is triggered
  const fetchSingleApplicant = async (id: string) => {
    try {
      const token = localStorage.getItem('luzie_admin_token');
      const headers: any = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`/api/admin/applications/${id}`, { headers });
      const json = await res.json();
      if (res.ok && json.data) {
        setEditedRecord(json.data);
      }
    } catch (err) {
      console.error('Error fetching details', err);
    }
  };

  useEffect(() => {
    if (selectedId) {
      fetchSingleApplicant(selectedId);
      setIsEditing(false);
      setActiveDetailTab(1);
    } else {
      setEditedRecord(null);
    }
  }, [selectedId]);

  // Map candidate position option based on active vacancies configured on server
  const getOfficialPositionName = (rawTitle: string) => {
    if (!rawTitle) return '';
    const match = vacancies.find(
      (v) => v.title && v.title.toLowerCase().trim() === rawTitle.toLowerCase().trim()
    );
    return match ? match.title : rawTitle;
  };

  // Use vacancies list for position filters instead of form inputs
  const dynamicPositions = useMemo(() => {
    const list = vacancies.map(v => (v.title || '').trim()).filter(Boolean);
    return Array.from(new Set(list));
  }, [vacancies]);

  // Live pipeline counts per position (vacancy ↔ tracker join, keyed by lowercase title)
  const pipelineCounts = useMemo(() => {
    const map: Record<string, { total: number; pending: number }> = {};
    candidates.forEach((c) => {
      const key = getOfficialPositionName(c.jabatanDituju).toLowerCase().trim();
      if (!key) return;
      const e = map[key] || (map[key] = { total: 0, pending: 0 });
      e.total++;
      if (c.status === 'Pending' || c.status === 'Reviewed') e.pending++;
    });
    return map;
  }, [candidates, vacancies]);
  // Triage health sets: overdue review (>3 hari), duplicate KTP, incomplete files
  const healthSets = useMemo(() => {
    const now = Date.now();
    const threeDays = 3 * 24 * 60 * 60 * 1000;
    const overdue = new Set<string>();
    const incomplete = new Set<string>();
    const ktpGroups = new Map<string, string[]>();
    candidates.forEach((c) => {
      if (c.status === 'Pending' || c.status === 'Reviewed') {
        const t = new Date(c.submissionDate).getTime();
        if (!isNaN(t) && now - t > threeDays) overdue.add(c.id);
      }
      if (!c.namaLengkap?.trim() || !c.noTelp?.trim() || !c.jabatanDituju?.trim() || !c.emailPribadi?.trim()) {
        incomplete.add(c.id);
      }
      const ktp = (c.nomorKtp || '').trim();
      if (ktp) {
        const g = ktpGroups.get(ktp) || [];
        g.push(c.id);
        ktpGroups.set(ktp, g);
      }
    });
    const dupe = new Set<string>();
    ktpGroups.forEach((ids) => {
      if (ids.length > 1) ids.forEach((id) => dupe.add(id));
    });
    return { overdue, dupe, incomplete };
  }, [candidates]);

  // Filter & Search logic
  const filteredCandidates = useMemo(() => {
    return candidates
      .filter((c) => {
        const query = searchQuery.toLowerCase();
        const nameMatch = (c.namaLengkap || '').toLowerCase().includes(query);
        const phoneMatch = (c.noTelp || '').toLowerCase().includes(query);
        const idMatch = (c.id || '').toLowerCase().includes(query);
        const positionMatch = (c.jabatanDituju || '').toLowerCase().includes(query);
        const searchOk = nameMatch || phoneMatch || idMatch || positionMatch;

        const statusOk = !statusFilter || c.status === statusFilter;
        const cPosition = getOfficialPositionName(c.jabatanDituju);
        const positionOk = !positionFilter || cPosition.toLowerCase().trim() === positionFilter.toLowerCase().trim();
        const healthOk =
          !healthFilter ||
          (healthFilter === 'overdue' && healthSets.overdue.has(c.id)) ||
          (healthFilter === 'dupe' && healthSets.dupe.has(c.id)) ||
          (healthFilter === 'incomplete' && healthSets.incomplete.has(c.id));

        return searchOk && statusOk && positionOk && healthOk;
      })
      .sort((a, b) => {
        if (sortBy === 'newest') return new Date(b.submissionDate).getTime() - new Date(a.submissionDate).getTime();
        if (sortBy === 'oldest') return new Date(a.submissionDate).getTime() - new Date(b.submissionDate).getTime();
        return (a.namaLengkap || '').localeCompare(b.namaLengkap || '');
      });
  }, [candidates, searchQuery, statusFilter, positionFilter, sortBy, healthFilter, healthSets]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  // Execute bulk status update (used directly for non-Rejected or after rejection note modal)
  const executeBulkStatus = async (ids: string[], targetStatus: ApplicationStatus, reasonNote?: string) => {
    if (ids.length === 0 || bulkWorking) return;
    setBulkWorking(true);
    const token = localStorage.getItem('luzie_admin_token');
    const headers: any = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    let ok = 0;
    const idSet = new Set(ids);
    const prevSnapshot = new Map<string, { status: ApplicationStatus; reason: string }>(
      candidates.filter(c => idSet.has(c.id)).map(c => [c.id, { status: c.status, reason: c.alasanTidakLolos || '' }])
    );
    const cleanedNote = typeof reasonNote === 'string' ? reasonNote.trim().slice(0, 500) : '';
    const updatedIds = new Set<string>();
    for (const id of ids) {
      const prev = prevSnapshot.get(id);
      const payload: Partial<Applicant> = { status: targetStatus };
      if (targetStatus === 'Rejected') {
        payload.alasanTidakLolos = cleanedNote;
      } else if (prev?.status === 'Rejected') {
        payload.alasanTidakLolos = '';
      }
      try {
        const res = await fetch(`/api/admin/applications/${id}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          ok++;
          updatedIds.add(id);
        }
      } catch {
        // counted as failure below
      }
    }
    if (ok > 0) {
      const now = new Date().toISOString();
      setCandidates((prev) =>
        prev.map((c) => {
          if (!updatedIds.has(c.id)) return c;
          const nextReason = targetStatus === 'Rejected' ? cleanedNote : c.status === 'Rejected' ? '' : c.alasanTidakLolos;
          return { ...c, status: targetStatus, alasanTidakLolos: nextReason, lastUpdated: now };
        })
      );
    }
    setBulkWorking(false);
    if (ok === ids.length) {
      toast('success', `${ok} berkas berhasil diubah ke ${STATUS_LABELS[targetStatus]}.`, {
        label: 'Urungkan',
        onClick: () => {
          for (const [id, prev] of prevSnapshot) revertStatus(id, prev.status, prev.reason);
        },
      });
    } else {
      toast('error', `${ok} dari ${ids.length} berkas berhasil diubah. Sisanya gagal tersinkron.`);
    }
    setSelectedIds([]);
    setBulkStatus('');
  };

  // Bulk status change (intercepts Rejected to collect an optional rejection reason)
  const handleBulkStatus = async () => {
    if (!bulkStatus || selectedIds.length === 0 || bulkWorking) return;
    if (bulkStatus === 'Rejected') {
      setRejectModalState({
        mode: 'bulk',
        targetIds: [...selectedIds],
        note: '',
      });
      return;
    }
    await executeBulkStatus(selectedIds, bulkStatus as ApplicationStatus);
  };

  // CSV export of selected rows (triage columns only, not the full 64-col sheet)
  const handleExportSelected = () => {
    const rows = candidates.filter((c) => selectedSet.has(c.id));
    if (rows.length === 0) return;
    const head = ['ID Berkas', 'Nama Lengkap', 'Jabatan Dituju', 'No. HP', 'Email', 'Status', 'Alasan Tidak Lolos', 'Sumber', 'Tanggal Daftar'];
    const esc = (v: unknown) => {
      const raw = String(v ?? '');
      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const lines = [
      head.join(','),
      ...rows.map((c) =>
        [
          c.id,
          c.namaLengkap,
          c.jabatanDituju,
          c.noTelp,
          c.emailPribadi,
          STATUS_LABELS[c.status],
          c.status === 'Rejected' ? (c.alasanTidakLolos || '') : '',
          c.sumberInfoLowongan || 'Belum tercatat',
          c.submissionDate,
        ]
          .map(esc)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `seleksi-pelamar-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
    toast('success', `${rows.length} berkas berhasil diekspor ke CSV.`);
  };

  // Saved filter views (localStorage, max 5)
  const handleSaveView = () => {
    const name = saveViewName.trim();
    if (!name) return;
    const next = [{ name, q: searchQuery, status: statusFilter, pos: positionFilter, sort: sortBy }, ...savedViews].slice(0, 5);
    setSavedViews(next);
    try {
      localStorage.setItem('luzie_saved_views_v1', JSON.stringify(next));
    } catch {
      // storage full/blocked — views simply won't persist
    }
    setSaveViewName('');
    setShowSaveView(false);
    toast('success', `Tampilan "${name}" berhasil disimpan.`);
  };

  const applySavedView = (v: { q: string; status: string; pos: string; sort: string }) => {
    setSearchQuery(v.q);
    setStatusFilter(v.status);
    setPositionFilter(v.pos);
    setSortBy(v.sort as 'newest' | 'oldest' | 'name');
    setHealthFilter('');
  };

  // Revert a single record back to a previous status and note (Undo path)
  const revertStatus = async (targetId: string, prevStatus: ApplicationStatus, prevReason?: string) => {
    try {
      const token = localStorage.getItem('luzie_admin_token');
      const headers: any = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const payload: Partial<Applicant> = { status: prevStatus };
      if (prevReason !== undefined) {
        payload.alasanTidakLolos = prevReason;
      }
      const res = await fetch(`/api/admin/applications/${targetId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setCandidates(prev =>
          prev.map(c =>
            c.id === targetId
              ? {
                  ...c,
                  status: prevStatus,
                  ...(prevReason !== undefined ? { alasanTidakLolos: prevReason } : {}),
                  lastUpdated: new Date().toISOString(),
                }
              : c
          )
        );
        if (editedRecord && editedRecord.id === targetId) {
          setEditedRecord(p =>
            p
              ? {
                  ...p,
                  status: prevStatus,
                  ...(prevReason !== undefined ? { alasanTidakLolos: prevReason } : {}),
                }
              : null
          );
        }
        toast('info', 'Perubahan status dibatalkan — status sebelumnya dipulihkan.');
      } else {
        toast('error', 'Gagal mengembalikan status sebelumnya.');
      }
    } catch {
      toast('error', 'Kegagalan jaringan saat mengembalikan status.');
    }
  };

  // Persist status + optional rejection note
  const executeStatusChange = async (
    targetId: string,
    newStatus: ApplicationStatus,
    alasanTidakLolos?: string,
    noteOnly?: boolean
  ): Promise<boolean> => {
    try {
      const token = localStorage.getItem('luzie_admin_token');
      const headers: any = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const currentCand = candidates.find(c => c.id === targetId);
      const prevStatus = currentCand?.status;
      const prevReason = currentCand?.alasanTidakLolos || '';
      const cleanedNote = typeof alasanTidakLolos === 'string' ? alasanTidakLolos.trim().slice(0, 500) : '';

      const payload: Partial<Applicant> = noteOnly
        ? { alasanTidakLolos: cleanedNote }
        : {
            status: newStatus,
            ...(newStatus === 'Rejected'
              ? { alasanTidakLolos: cleanedNote }
              : prevStatus === 'Rejected'
              ? { alasanTidakLolos: '' }
              : {}),
          };

      const res = await fetch(`/api/admin/applications/${targetId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        const now = new Date().toISOString();
        const nextReason =
          noteOnly || newStatus === 'Rejected'
            ? cleanedNote
            : prevStatus === 'Rejected'
            ? ''
            : currentCand?.alasanTidakLolos;

        setCandidates(prev =>
          prev.map(c =>
            c.id === targetId
              ? { ...c, status: noteOnly ? c.status : newStatus, alasanTidakLolos: nextReason, lastUpdated: now }
              : c
          )
        );
        if (editedRecord && editedRecord.id === targetId) {
          setEditedRecord(prev =>
            prev ? { ...prev, status: noteOnly ? prev.status : newStatus, alasanTidakLolos: nextReason } : null
          );
        }
        if (noteOnly) {
          toast('success', 'Catatan alasan tidak lolos berhasil disimpan.');
        } else if (prevStatus && prevStatus !== newStatus) {
          toast('success', `Status diubah ke ${STATUS_LABELS[newStatus]}.`, {
            label: 'Urungkan',
            onClick: () => revertStatus(targetId, prevStatus, prevReason),
          });
        }
        return true;
      } else {
        toast('error', 'Gagal memperbaharui status pendaftar.');
        return false;
      }
    } catch {
      toast('error', 'Kegagalan jaringan saat mengirim data update status.');
      return false;
    }
  };

  // Handle Quick Status Change (opens rejection reason modal when choosing Rejected)
  const handleStatusChange = async (targetId: string, newStatus: ApplicationStatus) => {
    if (newStatus === 'Rejected') {
      const cand = candidates.find(c => c.id === targetId);
      setRejectModalState({
        mode: 'single',
        targetIds: [targetId],
        candidateName: cand?.namaLengkap || targetId,
        position: cand ? getOfficialPositionName(cand.jabatanDituju) : '',
        note: cand?.alasanTidakLolos || '',
      });
      return;
    }
    const ok = await executeStatusChange(targetId, newStatus);
    if (ok && newStatus === 'Accepted') {
      const cand = candidates.find(c => c.id === targetId);
      if (cand) {
        setExportKaryawanTarget({ ...cand, status: 'Accepted' });
      }
    }
  };

  const openEditRejectNoteModal = (cand: Applicant) => {
    setRejectModalState({
      mode: 'edit-note',
      targetIds: [cand.id],
      candidateName: cand.namaLengkap || cand.id,
      position: getOfficialPositionName(cand.jabatanDituju),
      note: cand.alasanTidakLolos || '',
    });
  };

  const handleConfirmRejectModal = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!rejectModalState || rejectSubmitting) return;
    setRejectSubmitting(true);
    try {
      const { mode, targetIds, note } = rejectModalState;
      if (mode === 'bulk') {
        await executeBulkStatus(targetIds, 'Rejected', note);
        setRejectModalState(null);
      } else {
        const ok = await executeStatusChange(targetIds[0], 'Rejected', note, mode === 'edit-note');
        if (ok) setRejectModalState(null);
      }
    } finally {
      setRejectSubmitting(false);
    }
  };

  // ─── Interview scheduling (calendar agenda) ──────────────────────────
  const pad2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);

  const openNewInterviewModal = (prefill?: Partial<Interview>) => {
    setEditingInterview({
      id: '', applicantId: '', candidateName: '', position: '', stage: 'Interview HR',
      date: new Date().toISOString().slice(0, 10), startTime: '09:00', endTime: '10:00',
      interviewer: '', location: '', link: '', notes: '', ...prefill,
    } as Interview);
    setIsInterviewModalOpen(true);
  };

  const handleSlotClick = (date: string, startHour: number) => {
    openNewInterviewModal({
      date,
      startTime: `${pad2(Math.floor(startHour))}:${startHour % 1 >= 0.5 ? '30' : '00'}`,
      endTime: `${pad2(Math.floor(startHour) + 1)}:${startHour % 1 >= 0.5 ? '30' : '00'}`,
    });
  };

  const handleEventClick = (ev: Interview) => {
    setEditingInterview(ev);
    setIsInterviewModalOpen(true);
  };

  const handleSaveInterview = async (data: Interview) => {
    try {
      const isEdit = Boolean(data.id);
      const url = isEdit ? `/api/admin/interviews/${data.id}` : '/api/admin/interviews';
      const res = await fetch(url, { method: isEdit ? 'PATCH' : 'POST', headers: authHeaders(), body: JSON.stringify(data) });
      const json = await res.json().catch(() => ({}));
      if (res.status === 409) {
        toast('error', json.error || 'Jadwal bentrok dengan agenda lain pewawancara tersebut.');
        return;
      }
      if (!res.ok) {
        toast('error', json.error || 'Gagal menyimpan jadwal wawancara.');
        return;
      }
      const saved = (json.data || data) as Interview;
      setInterviews((prev) => (isEdit ? prev.map((iv) => (iv.id === saved.id ? saved : iv)) : [...prev, saved]));
      setIsInterviewModalOpen(false);
      setEditingInterview(null);
      toast('success', 'Jadwal wawancara berhasil disimpan.');
      // Auto-update candidate stage to Interview HR/User on create
      if (!isEdit && (saved.stage === 'Interview HR' || saved.stage === 'Interview User') && saved.applicantId) {
        const cand = candidates.find((c) => c.id === saved.applicantId);
        if (cand && cand.status !== saved.stage) {
          await handleStatusChange(saved.applicantId, saved.stage as ApplicationStatus);
        }
      }
    } catch {
      toast('error', 'Kegagalan jaringan saat menyimpan jadwal.');
    }
  };

  const handleDeleteInterview = (id: string) => {
    setConfirmState({
      title: 'Hapus jadwal wawancara?',
      body: 'Jadwal yang dihapus tidak dapat dikembalikan. Tahapan pelamar yang terkait tidak ikut berubah.',
      confirmLabel: 'Hapus Jadwal',
      onConfirm: () => doDeleteInterview(id),
    });
  };

  const doDeleteInterview = async (id: string) => {
    setConfirmState(null);
    try {
      const res = await fetch(`/api/admin/interviews/${id}`, { method: 'DELETE', headers: authHeaders() });
      if (!res.ok) {
        toast('error', 'Gagal menghapus jadwal.');
        return;
      }
      setInterviews((prev) => prev.filter((iv) => iv.id !== id));
      setIsInterviewModalOpen(false);
      setEditingInterview(null);
      toast('success', 'Jadwal wawancara berhasil dihapus.');
    } catch {
      toast('error', 'Kegagalan jaringan saat menghapus jadwal.');
    }
  };

  const trackerKeyOf = (r: any) => String(r?.id ?? r?.title ?? '');

  const handleTrackerStatusChange = async (row: any, newStatus: string) => {
    const key = trackerKeyOf(row);
    if (!key) return;
    const updated = trackers.map((t) =>
      trackerKeyOf(t) === key
        ? { ...t, status: newStatus, tanggalSelesai: newStatus === 'Closed-Filled' ? new Date().toISOString().slice(0, 10) : t.tanggalSelesai || '' }
        : t
    );
    await saveTrackers(updated);
  };

  const handleSaveTracker = async (data: any) => {
    const key = data?.id ? String(data.id) : data?.title ? `title:${String(data.title).trim().toLowerCase()}` : '';
    let next: any[];
    if (key && trackers.some((t) => (t.id ? String(t.id) : `title:${String(t.title || '').trim().toLowerCase()}`) === key)) {
      next = trackers.map((t) =>
        ((t.id ? String(t.id) : `title:${String(t.title || '').trim().toLowerCase()}`) === key ? { ...t, ...data } : t)
      );
    } else {
      next = [...trackers, { ...data, id: data.id || `trk-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}` }];
    }
    await saveTrackers(next);
    setIsTrackerModalOpen(false);
    setEditingTracker(null);
  };

  const handleDeleteTracker = (id: string) => {
    setConfirmState({
      title: 'Hapus posisi tracker ini?',
      body: 'Baris treker posisi akan dihapus permanen dari Google Sheets. Data pelamar tidak ikut terhapus.',
      confirmLabel: 'Hapus Posisi',
      onConfirm: () => doDeleteTracker(id),
    });
  };

  const doDeleteTracker = async (id: string) => {
    setConfirmState(null);
    await saveTrackers(trackers.filter((t) => trackerKeyOf(t) !== String(id)));
    setIsTrackerModalOpen(false);
    setEditingTracker(null);
  };

  // Handle Save of Modified Candidate Data
  const handleSaveEditedForm = async () => {
    if (!editedRecord) return;
    setSaving(true);
    try {
      const token = localStorage.getItem('luzie_admin_token');
      const headers: any = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`/api/admin/applications/${editedRecord.id}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(editedRecord)
      });

      if (res.ok) {
        setIsEditing(false);
        // Refresh local items
        await fetchApplicants();
        // Fetch to confirm update
        await fetchSingleApplicant(editedRecord.id);
        toast('success', 'Data personal pelamar berhasil disimpan ke Google Sheets.');
      } else {
        const errorRes = await res.json();
        toast('error', errorRes.error || 'Gagal menyimpan data perubahan.');
      }
    } catch {
      toast('error', 'Gagal menyinkronkan data perubahan ke server.');
    } finally {
      setSaving(false);
    }
  };

  const handleTriggerPdfDownload = async (id: string) => {
    try {
      const token = localStorage.getItem('luzie_admin_token');
      const headers: Record<string, string> = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch(`/api/admin/applications/${id}`, { headers });
      if (!res.ok) throw new Error('Gagal mengambil data pelamar.');
      const { data: applicant } = await res.json();
      if (!applicant) throw new Error('Data pelamar tidak ditemukan.');

      const { pdf } = await import('@react-pdf/renderer');
      const { MyPdfDocument } = await import('../lib/pdf');
      const React = await import('react');
      const blob = await pdf(React.createElement(MyPdfDocument, { applicant })).toBlob();

      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `Data_Personal_${id}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(blobUrl);
      toast('success', 'Dokumen PDF berhasil diunduh.');
    } catch (err) {
      toast('error', 'Sistem gagal mencetak dokumen PDF. Silakan periksa koneksi atau coba masuk kembali.');
    }
  };

  // Multi-fields edit state setters
  const editField = (key: keyof Applicant, val: any) => {
    setEditedRecord(prev => prev ? { ...prev, [key]: val } : null);
  };

  const handleEditNested = (field: 'anak' | 'pendidikanFormal' | 'kursus' | 'pengalamanKerja' | 'referensiPerusahaan' | 'organisasi' | 'referensiKontak', index: number, subField: string, value: any) => {
    setEditedRecord(prev => {
      if (!prev) return null;
      const arr = [...(prev[field] as any[])];
      arr[index] = { ...arr[index], [subField]: value };
      return { ...prev, [field]: arr };
    });
  };

  const handleAddNestedRow = (field: 'anak' | 'pendidikanFormal' | 'kursus' | 'pengalamanKerja' | 'referensiPerusahaan' | 'organisasi' | 'referensiKontak', defaultObj: any) => {
    setEditedRecord(prev => {
      if (!prev) return null;
      const arr = [...(prev[field] as any[])];
      arr.push(defaultObj);
      return { ...prev, [field]: arr };
    });
  };

  const handleRemoveNestedRow = (field: 'anak' | 'pendidikanFormal' | 'kursus' | 'pengalamanKerja' | 'referensiPerusahaan' | 'organisasi' | 'referensiKontak', index: number) => {
    setEditedRecord(prev => {
      if (!prev) return null;
      const arr = [...(prev[field] as any[])];
      arr.splice(index, 1);
      return { ...prev, [field]: arr };
    });
  };

  const notificationList = useMemo(() => {
    return candidates.filter(c =>
      c.status === 'Pending' ||
      c.status === 'Reviewed' ||
      c.status === 'Interview HR' ||
      c.status === 'Interview User'
    );
  }, [candidates]);

  const selectedCandidate = candidates.find(c => c.id === selectedId);

  // Quick tabs toggles referencing recruit screenshot
  const handleNavTabClick = (mode: AdminTab) => {
    setSelectedId(null); // clear individual view to show overview
    setIsPrintMode(false);
    setViewMode(mode);
  };

  return (
    <div className="min-h-screen bg-editorial-cream text-stone-900" id="admin-panel-master">
      {/* Top Navbar — Luzie Trusted HR identity */}
      <nav className="no-print sticky top-0 z-50 overflow-visible bg-white border-b border-editorial-border shadow-xs h-16 flex items-center justify-between px-6 berkas-stripe">
        {/* Left Side: Brand Logo */}
        <div className="flex items-center space-x-8">
          <div className="flex items-center space-x-2.5 select-none">
            <div className="h-8 w-8 rounded-lg bg-editorial-navy flex items-center justify-center text-white shadow-xs">
              <span className="font-serif font-black text-sm tracking-tight leading-none">LG</span>
            </div>
            <span className="leading-none">
              <span className="font-sans font-extrabold text-base text-stone-950 tracking-tight block">Luzie Group</span>
              <span className="text-[10px] font-bold text-stone-500 uppercase tracking-[0.18em] block mt-0.5">Recruitment</span>
            </span>
          </div>

          {/* Navigation Tabs based on Mockup */}
          <div className="hidden lg:flex items-center space-x-1">
            <button
              onClick={() => handleNavTabClick('dashboard')}
              className={`flex items-center space-x-2 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                viewMode === 'dashboard' && !selectedId
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              <LayoutDashboard className="h-4 w-4" />
              <span>Home</span>
            </button>
            <button
              onClick={() => handleNavTabClick('list')}
              className={`flex items-center space-x-2 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                (viewMode === 'list' && !selectedId) || (selectedId && viewMode !== 'vacancies' && viewMode !== 'laporan' && viewMode !== 'budget')
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              <ListFilter className="h-4 w-4" />
              <span>Daftar Pelamar</span>
            </button>
            <button
              onClick={() => handleNavTabClick('vacancies')}
              className={`flex items-center space-x-2 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                viewMode === 'vacancies'
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              <Briefcase className="h-4 w-4" />
              <span>Kelola Lowongan</span>
            </button>
            <button
              onClick={() => handleNavTabClick('tracker')}
              className={`flex items-center space-x-2 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                viewMode === 'tracker'
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              <TableProperties className="h-4 w-4" />
              <span>Treker Posisi</span>
            </button>
            <button
              onClick={() => handleNavTabClick('calendar')}
              className={`flex items-center space-x-2 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                viewMode === 'calendar'
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              <CalendarDays className="h-4 w-4" />
              <span>Agenda</span>
            </button>
            <button
              onClick={() => handleNavTabClick('laporan')}
              className={`flex items-center space-x-2 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                viewMode === 'laporan'
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              <FileBarChart className="h-4 w-4" />
              <span>Laporan Harian</span>
            </button>
            <button
              onClick={() => handleNavTabClick('budget')}
              className={`flex items-center space-x-2 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                viewMode === 'budget'
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              <Megaphone className="h-4 w-4" />
              <span>Budget Iklan</span>
            </button>
          </div>
        </div>

        {/* Center/Right: Interactive Search and Utilities */}
        <div className="flex items-center space-x-6 flex-1 justify-end max-w-4xl">
          {/* Mockup styled rounded search box */}
          <div className="relative w-full max-w-xs hidden sm:block">
            <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-stone-400" />
            <input
              type="text"
              placeholder="Cari nama / ID / jabatan..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (viewMode !== 'list') setViewMode('list');
              }}
              className="w-full bg-stone-100 border-0 rounded-full pl-10 pr-4 py-2 text-xs transition-all focus:bg-white focus:ring-2 focus:ring-brand-200"
            />
          </div>

          {/* Status Indicators & Action Icons */}
          <div ref={notifRef} className="flex items-center space-x-3.5 text-stone-500 relative">
            {/* Interactive Notifications Dial */}
            <button
              type="button"
              onClick={() => setIsNotifOpen((prev) => !prev)}
              aria-expanded={isNotifOpen}
              aria-label="Notifikasi Tindak Lanjut"
              className={`h-9 w-9 rounded-full transition-all flex items-center justify-center relative cursor-pointer ${
                isNotifOpen ? 'bg-brand-50 text-brand-700' : 'hover:bg-stone-100'
              }`} 
              title="Notifikasi Tindak Lanjut"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              {notificationList.length > 0 && (
                <>
                  <span className="absolute -top-1.5 -right-1.5 h-5 w-5 bg-red-500 text-[10px] font-black text-white rounded-full flex items-center justify-center shadow-xs">
                    {notificationList.length}
                  </span>
                  <span className="absolute top-0 right-0 h-2.5 w-2.5 bg-red-400 rounded-full animate-ping"></span>
                </>
              )}
            </button>

            {/* Notifications Dropdown menu */}
            {isNotifOpen && (
              <div className="absolute -right-12 sm:right-0 top-12 w-80 max-w-[calc(100vw-2rem)] bg-white rounded-2xl border border-stone-200 shadow-xl p-4 z-[99] text-xs font-sans space-y-3.5 text-stone-700 animate-scale-in origin-top-right">
                <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                  <div className="flex items-center space-x-2">
                    <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse"></span>
                    <h4 className="font-extrabold text-stone-900">Perlu Tindakan ({notificationList.length})</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsNotifOpen(false)}
                    aria-label="Tutup notifikasi"
                    className="p-1 hover:bg-stone-100 rounded-lg text-stone-400 hover:text-stone-700 transition-colors cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="max-h-80 overflow-y-auto space-y-2.5 divide-y divide-stone-50 pr-1">
                  {notificationList.length === 0 ? (
                    <div className="py-8 flex flex-col items-center justify-center text-center space-y-2">
                      <div className="h-10 w-10 bg-green-50 text-green-600 rounded-full flex items-center justify-center border border-green-100">
                        <Check className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="font-bold text-stone-900">Semua Berkas Bersih</p>
                        <p className="text-[10px] text-stone-500 leading-none mt-1">Sangat bagus! Tidak ada tugas tinjauan pelamar yang tersisa.</p>
                      </div>
                    </div>
                  ) : (
                    notificationList.map((c, idx) => {
                      const status = c.status;
                      const isPending = status === 'Pending';
                      const isReviewed = status === 'Reviewed';
                      const isInterviewHR = status === 'Interview HR';
                      const isInterviewUser = status === 'Interview User';
                      const notifBadgeClass = isPending
                        ? 'bg-amber-50 text-amber-700 border border-amber-100'
                        : isReviewed
                        ? 'bg-brand-50 text-brand-700 border border-brand-200'
                        : isInterviewHR
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : isInterviewUser
                        ? 'bg-brand-50 text-brand-700 border border-brand-200'
                        : 'bg-stone-50 text-stone-700 border border-stone-100';
                      const notifLabel = isPending
                        ? 'Verifikasi'
                        : isReviewed
                        ? 'Shortlisted'
                        : isInterviewHR
                        ? 'Wawancara HR'
                        : isInterviewUser
                        ? 'Wawancara User'
                        : status;
                      return (
                        <div
                          key={c.id || idx}
                          onClick={() => {
                            if (c.id) {
                              setSelectedId(c.id);
                              setIsNotifOpen(false);
                            }
                          }}
                          className="pt-2 flex flex-col text-left space-y-1 hover:bg-stone-50/70 p-2 rounded-xl transition-all cursor-pointer first:pt-0 border-transparent!"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-stone-900 text-xs truncate max-w-[140px]">{c.namaLengkap}</span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${notifBadgeClass}`}>
                              {notifLabel}
                            </span>
                          </div>
                          <p className="text-[10px] text-stone-500 font-semibold">Tujuan: {getOfficialPositionName(c.jabatanDituju) || '-'}</p>
                          <span className="text-[10px] text-brand-700 font-bold hover:underline flex items-center space-x-0.5 mt-1">
                            <span>Lakukan Evaluasi Profil &rarr;</span>
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* User Profile Frame with Green Indicator */}
          <div className="flex items-center space-x-3 pl-3 border-l border-stone-200">
            <div className="relative cursor-pointer group">
              <div className="h-9 w-9 rounded-full bg-brand-700 text-white font-extrabold text-xs flex items-center justify-center border border-brand-200 shadow-xs">
                {adminEmail.substring(0, 2).toUpperCase()}
              </div>
              <span className="absolute bottom-0 right-0 h-2.5 w-2.5 bg-green-500 border-2 border-white rounded-full"></span>
            </div>
            
            <div className="text-left hidden md:block">
              <h4 className="text-xs font-bold text-stone-900 leading-tight">Admin Luzie</h4>
              <p className="text-[10px] text-stone-400 font-medium">{adminEmail}</p>
            </div>

            {/* Logout Action */}
            <button
              onClick={onLogout}
              className="p-2 text-stone-400 hover:text-red-500 transition-colors cursor-pointer"
              title="Keluar / Logout"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </nav>

      {/* Main Body */}
      <main className="grain-overlay w-full py-8 px-6">
        {!selectedId ? (
          <>
            {/* Header Title and Dynamic Filter view selectors */}
            <div className="flex flex-col md:flex-row md:items-center md:justify-between mb-8 space-y-4 md:space-y-0">
              <div className="flex items-center space-x-4 lg:hidden">
                {/* Responsive View Switches on small viewports */}
                <div className="flex items-center space-x-1 bg-stone-200/50 p-1.5 rounded-xl overflow-x-auto max-w-full">
                  <button
                    onClick={() => setViewMode('dashboard')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all shrink-0 ${
                      viewMode === 'dashboard' ? 'bg-white text-brand-700 shadow-xs' : 'text-stone-600'
                    }`}
                  >
                    Ikhtisar
                  </button>
                  <button
                    onClick={() => setViewMode('list')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all shrink-0 ${
                      viewMode === 'list' ? 'bg-white text-brand-700 shadow-xs' : 'text-stone-600'
                    }`}
                  >
                    Daftar ({candidates.length})
                  </button>
                  <button
                    onClick={() => setViewMode('vacancies')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all shrink-0 ${
                      viewMode === 'vacancies' ? 'bg-white text-brand-700 shadow-xs' : 'text-stone-600'
                    }`}
                  >
                    Lowongan ({vacancies.length})
                  </button>
                  <button
                    onClick={() => setViewMode('tracker')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all shrink-0 ${
                      viewMode === 'tracker' ? 'bg-white text-brand-700 shadow-xs' : 'text-stone-600'
                    }`}
                  >
                    Treker ({trackers.length})
                  </button>
                  <button
                    onClick={() => setViewMode('calendar')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all shrink-0 ${
                      viewMode === 'calendar' ? 'bg-white text-brand-700 shadow-xs' : 'text-stone-600'
                    }`}
                  >
                    Agenda
                  </button>
                  <button
                    onClick={() => setViewMode('laporan')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all shrink-0 ${
                      viewMode === 'laporan' ? 'bg-white text-brand-700 shadow-xs' : 'text-stone-600'
                    }`}
                  >
                    Laporan
                  </button>
                  <button
                    onClick={() => setViewMode('budget')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all shrink-0 ${
                      viewMode === 'budget' ? 'bg-white text-brand-700 shadow-xs' : 'text-stone-600'
                    }`}
                  >
                    Budget Iklan
                  </button>
                </div>
              </div>
            </div>

            {viewMode === 'laporan' ? (
              <LaporanHarian />
            ) : viewMode === 'budget' ? (
              <BudgetIklan applicants={candidates} />
            ) : loading ? (
              <AdminSkeleton variant="table" />
            ) : error ? (
              <AdminEmptyState
                tone="error"
                icon={<CloudOff className="h-7 w-7" />}
                title="Gagal memuat data pelamar"
                body={error}
                meta={
                  lastSyncAt
                    ? `Data terakhir tersinkron ${lastSyncAt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} — coba muat ulang sinkronisasi.`
                    : 'Belum ada data tersinkron — coba muat ulang sinkronisasi.'
                }
                actionLabel="Coba Sinkron Ulang"
                onAction={fetchApplicants}
              />
            ) : viewMode === 'dashboard' ? (
              <AdminDashboard
                applicants={candidates}
                onSelectApplicant={(id) => setSelectedId(id)}
                onViewAll={() => setViewMode('list')}
                vacancies={vacancies}
                adminEmail={adminEmail}
                lastSyncAt={lastSyncAt}
                interviews={interviews}
                trackers={trackers}
                onViewCalendar={() => setViewMode('calendar')}
                onOpenTrackers={() => setViewMode('tracker')}
              />
            ) : viewMode === 'tracker' ? (
              <>
                <TrackerTable
                  rows={trackers}
                  pipelineCounts={pipelineCounts}
                  onStatusChange={handleTrackerStatusChange}
                  onSelect={(row) => {
                    if (row?.title) {
                      setPositionFilter(row.title);
                      setViewMode('list');
                    }
                  }}
                  onAdd={() => {
                    setEditingTracker(null);
                    setIsTrackerModalOpen(true);
                  }}
                  onEdit={(row) => {
                    setEditingTracker(row);
                    setIsTrackerModalOpen(true);
                  }}
                  onDelete={handleDeleteTracker}
                />
                <TrackerModal
                  open={isTrackerModalOpen}
                  initial={editingTracker}
                  vacancies={vacancies}
                  onClose={() => {
                    setIsTrackerModalOpen(false);
                    setEditingTracker(null);
                  }}
                  onSave={handleSaveTracker}
                  onDelete={handleDeleteTracker}
                />
              </>
            ) : viewMode === 'calendar' ? (
              <div className="space-y-4">
                <div className="flex items-center justify-end">
                  <button
                    onClick={() => openNewInterviewModal()}
                    className="flex items-center gap-2 px-4 py-2 text-xs font-bold bg-brand-700 text-white rounded-xl hover:bg-brand-800 transition-all cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    Jadwalkan Wawancara
                  </button>
                </div>
                <CalendarAgenda
                  interviews={interviews}
                  onSlotClick={handleSlotClick}
                  onEventClick={handleEventClick}
                  weekAnchor={weekAnchor}
                  setWeekAnchor={setWeekAnchor}
                />
                <InterviewModal
                  open={isInterviewModalOpen}
                  initial={editingInterview}
                  applicants={candidates.map((c) => ({ id: c.id, namaLengkap: c.namaLengkap, jabatanDituju: c.jabatanDituju }))}
                  existingInterviews={interviews}
                  onClose={() => { setIsInterviewModalOpen(false); setEditingInterview(null); }}
                  onSave={handleSaveInterview}
                  onDelete={handleDeleteInterview}
                />
              </div>
            ) : viewMode === 'vacancies' ? (
              <VacancyManager
                vacancies={vacancies}
                pipelineCounts={pipelineCounts}
                onSave={saveVacancies}
                loading={vacanciesLoading}
                successMessage={vacanciesSuccessMsg}
                errorMessage={vacanciesError}
                onRefresh={fetchVacancies}
              />
            ) : (
              // Filter and Listing Space
              <div className="space-y-6">
                <div className="no-print bg-white p-5 rounded-2xl border border-editorial-border shadow-xs grid grid-cols-1 md:grid-cols-4 gap-4 items-end lg:sticky lg:top-20 lg:z-20">
                  {/* Search query field */}
                  <div className="md:col-span-1 space-y-2">
                    <label htmlFor="flt-q" className="text-xs font-bold uppercase tracking-wide text-stone-500">Cari Pelamar</label>
                    <div className="relative">
                      <Search className="absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
                      <input
                        id="flt-q"
                        type="text"
                        placeholder="Cari nama, no. hp, atau ID..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-200 focus:border-brand-700 rounded-xl pl-9 pr-4 py-2 text-xs transition-all outline-hidden"
                      />
                    </div>
                  </div>

                  {/* Status filter select */}
                  <div className="space-y-2">
                    <label htmlFor="flt-status" className="text-xs font-bold uppercase tracking-wide text-stone-500">Filter Status</label>
                    <select
                      id="flt-status"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-brand-700 rounded-xl px-3 py-2 text-xs transition-all outline-hidden cursor-pointer"
                    >
                      <option value="">Semua Status ({candidates.length})</option>
                      <option value="Pending">Belum Direview ({candidates.filter(c => c.status === 'Pending').length})</option>
                      <option value="Reviewed">Sedang Direview ({candidates.filter(c => c.status === 'Reviewed').length})</option>
                      <option value="Interview HR">Wawancara HR ({candidates.filter(c => c.status === 'Interview HR').length})</option>
                      <option value="Interview User">Wawancara User ({candidates.filter(c => c.status === 'Interview User').length})</option>
                      <option value="Accepted">Diterima ({candidates.filter(c => c.status === 'Accepted').length})</option>
                      <option value="Rejected">Ditolak ({candidates.filter(c => c.status === 'Rejected').length})</option>
                    </select>
                  </div>

                  {/* Job/Position filter select */}
                  <div className="space-y-2">
                    <label htmlFor="flt-pos" className="text-xs font-bold uppercase tracking-wide text-stone-500">Filter Posisi / Jabatan</label>
                    <select
                      id="flt-pos"
                      value={positionFilter}
                      onChange={(e) => setPositionFilter(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-brand-700 rounded-xl px-3 py-2 text-xs transition-all outline-hidden cursor-pointer"
                    >
                      <option value="">Semua Posisi</option>
                      {dynamicPositions.map((pos) => (
                        <option key={pos} value={pos}>{pos}</option>
                      ))}
                    </select>
                  </div>

                  {/* Sorting criteria select */}
                  <div className="space-y-2">
                    <label htmlFor="flt-sort" className="text-xs font-bold uppercase tracking-wide text-stone-500">Urutkan</label>
                    <select
                      id="flt-sort"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as any)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-brand-700 rounded-xl px-3 py-2 text-xs transition-all outline-hidden cursor-pointer"
                    >
                      <option value="newest">Terbaru Mendaftar</option>
                      <option value="oldest">Terlama Mendaftar</option>
                      <option value="name">Urutan Abjad Nama</option>
                    </select>
                  </div>
                </div>

                {/* Saved filter views */}
                <div className="flex flex-wrap items-center gap-2">
                  {savedViews.map((v) => (
                    <button
                      key={v.name}
                      onClick={() => applySavedView(v)}
                      title={`Cari: ${v.q || '—'} · Status: ${v.status || 'Semua'} · Posisi: ${v.pos || 'Semua'}`}
                      className="px-3 py-2 min-h-[44px] text-[11px] font-bold rounded-xl bg-white border border-editorial-border text-stone-600 hover:border-brand-700 hover:text-brand-700 transition-all cursor-pointer"
                    >
                      {v.name}
                    </button>
                  ))}
                  {showSaveView ? (
                    <span className="inline-flex items-center gap-1.5">
                      <input
                        value={saveViewName}
                        onChange={(e) => setSaveViewName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveView();
                          if (e.key === 'Escape') setShowSaveView(false);
                        }}
                        placeholder="Nama tampilan…"
                        autoFocus
                        className="px-3 py-2 min-h-[44px] text-[11px] font-bold rounded-xl bg-white border border-brand-300 text-stone-900 w-40"
                        aria-label="Nama tampilan tersimpan"
                      />
                      <button
                        onClick={handleSaveView}
                        disabled={!saveViewName.trim()}
                        className="px-3 py-2 min-h-[44px] text-[11px] font-bold rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-50 text-white transition-all cursor-pointer"
                      >
                        Simpan
                      </button>
                      <button
                        onClick={() => {
                          setShowSaveView(false);
                          setSaveViewName('');
                        }}
                        className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-all cursor-pointer"
                        aria-label="Batal menyimpan tampilan"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ) : (
                    savedViews.length < 5 && (
                      <button
                        onClick={() => setShowSaveView(true)}
                        className="px-3 py-2 min-h-[44px] text-[11px] font-bold rounded-xl border border-dashed border-stone-300 text-stone-500 hover:border-brand-700 hover:text-brand-700 transition-all cursor-pointer"
                      >
                        + Simpan tampilan ini
                      </button>
                    )
                  )}
                  {(searchQuery || statusFilter || positionFilter || sortBy !== 'newest' || healthFilter) && (
                    <button
                      onClick={resetListFilters}
                      className="px-3 py-2 min-h-[44px] text-[11px] font-bold rounded-xl text-stone-500 hover:text-editorial-red transition-all cursor-pointer"
                    >
                      Atur Ulang
                    </button>
                  )}
                </div>

                {/* Triage health strip */}
                {candidates.length > 0 && (
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Kesehatan triase">
                    {(
                      [
                        { key: 'overdue', label: 'Butuh review >3 hari', count: healthSets.overdue.size, cls: 'bg-amber-50 text-amber-800 border-amber-200', onCls: 'bg-amber-100 border-amber-300' },
                        { key: 'dupe', label: 'Duplikat KTP', count: healthSets.dupe.size, cls: 'bg-red-50 text-editorial-red border-red-200', onCls: 'bg-red-100 border-red-300' },
                        { key: 'incomplete', label: 'Berkas tak lengkap', count: healthSets.incomplete.size, cls: 'bg-stone-100 text-editorial-navy border-editorial-border', onCls: 'bg-stone-200 border-stone-300' },
                      ] as const
                    ).map((chip) => (
                      <button
                        key={chip.key}
                        onClick={() => setHealthFilter(healthFilter === chip.key ? '' : chip.key)}
                        aria-pressed={healthFilter === chip.key}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-xl border text-xs font-bold transition-all cursor-pointer ${chip.cls} ${healthFilter === chip.key ? `${chip.onCls} ring-2 ring-brand-200` : ''}`}
                      >
                        <span>{chip.label}</span>
                        <span className="font-mono font-black">{chip.count}</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Candidate List Data Table */}
                {/* Bulk action bar */}
                {selectedIds.length > 0 && (
                  <div className="no-print sticky top-20 lg:top-48 z-30 bg-editorial-navy text-white rounded-2xl px-4 py-3 flex flex-wrap items-center gap-2 shadow-lg berkas-stripe">
                    <span className="text-xs font-bold mr-1">{selectedIds.length} berkas terpilih</span>
                    <select
                      value={bulkStatus}
                      onChange={(e) => setBulkStatus(e.target.value as ApplicationStatus | '')}
                      className="bg-white/10 border border-white/20 rounded-lg px-2.5 py-2 min-h-[44px] text-xs font-bold cursor-pointer"
                      aria-label="Status massal tujuan"
                    >
                      <option value="" className="text-stone-900">Ubah status ke…</option>
                      {(Object.keys(STATUS_LABELS) as ApplicationStatus[]).map((s) => (
                        <option key={s} value={s} className="text-stone-900">
                          {STATUS_LABELS[s]}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={handleBulkStatus}
                      disabled={!bulkStatus || bulkWorking}
                      className="px-3.5 py-2 min-h-[44px] bg-brand-700 hover:bg-brand-800 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition-all cursor-pointer"
                    >
                      {bulkWorking ? 'Memproses…' : 'Terapkan'}
                    </button>
                    <button
                      onClick={handleExportSelected}
                      className="px-3.5 py-2 min-h-[44px] bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold rounded-lg transition-all cursor-pointer"
                    >
                      Ekspor CSV
                    </button>
                    <button
                      onClick={() => {
                        setSelectedIds([]);
                        setBulkStatus('');
                      }}
                      className="px-3 py-2 min-h-[44px] text-stone-300 hover:text-white text-xs font-bold rounded-lg transition-all cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                )}
                <div className="hidden md:block bg-white rounded-2xl border border-editorial-border shadow-sm overflow-hidden berkas-stripe">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 z-10">
                        <tr className="border-b border-editorial-border text-[11px] font-bold uppercase text-stone-500 bg-editorial-cream">
                          <th className="py-4 px-5 w-10">
                            <input
                              type="checkbox"
                              checked={filteredCandidates.length > 0 && filteredCandidates.every((c) => selectedSet.has(c.id))}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedIds(filteredCandidates.map((c) => c.id));
                                } else {
                                  setSelectedIds([]);
                                }
                              }}
                              className="h-4 w-4 accent-brand-700 cursor-pointer"
                              aria-label="Pilih semua pelamar pada tampilan ini"
                            />
                          </th>
                          <th className="py-4 px-5">ID Pelamar</th>
                          <th className="py-4 px-5">Nama Pelamar</th>
                          <th className="py-4 px-5">Jabatan Lengkap</th>
                          <th className="py-4 px-5">Kontak</th>
                          <th className="py-4 px-5">Tanggal Daftar</th>
                          <th className="py-4 px-5">Status</th>
                          <th className="py-4 px-5 text-center">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-editorial-border text-xs text-stone-700">
                        {filteredCandidates.length > 0 ? (
                          filteredCandidates.map((c, idx) => (
                            <tr key={c.id || idx} className="hover:bg-brand-50 transition-colors">
                              <td className="py-4 px-5">
                                <input
                                  type="checkbox"
                                  checked={selectedSet.has(c.id)}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedIds((prev) => [...prev, c.id]);
                                    } else {
                                      setSelectedIds((prev) => prev.filter((id) => id !== c.id));
                                    }
                                  }}
                                  className="h-4 w-4 accent-brand-700 cursor-pointer"
                                  aria-label={`Pilih berkas ${c.namaLengkap || c.id}`}
                                />
                              </td>
                              <td className="py-4 px-5">
                                <BerkasIdChip id={c.id} />
                              </td>
                              <td className="py-4 px-5 font-bold text-stone-900">{c.namaLengkap}</td>
                              <td className="py-4 px-5 font-semibold text-stone-700">{getOfficialPositionName(c.jabatanDituju)}</td>
                              <td className="py-4 px-5 tabular-nums">
                                <span className="block">{c.emailPribadi}</span>
                                <span className="block text-stone-500 text-[10px] mt-0.5">{c.noTelp}</span>
                              </td>
                              <td className="py-4 px-5 text-stone-500 tabular-nums">{new Date(c.submissionDate).toLocaleDateString('id-ID')}<AgingChip c={c} /></td>
                              <td className="py-4 px-5">
                                <span className={`inline-block px-3 py-1 rounded-full text-[10px] font-bold ${STATUS_BADGE_CLASS[c.status]}`}>
                                  {STATUS_LABELS[c.status]}
                                </span>
                                {c.status === 'Rejected' && c.alasanTidakLolos && (
                                  <p
                                    className="text-[11px] text-stone-500 mt-1 max-w-[190px] truncate"
                                    title={c.alasanTidakLolos}
                                  >
                                    {c.alasanTidakLolos}
                                  </p>
                                )}
                              </td>
                              <td className="py-4 px-5 text-center">
                                <div className="flex items-center justify-center space-x-1">
                                  <button
                                    onClick={() => setSelectedId(c.id)}
                                    className="flex items-center space-x-1 border border-stone-200 hover:border-brand-700 hover:text-brand-700 px-2.5 py-1.5 rounded-lg font-bold transition-all cursor-pointer"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    <span>Tinjau</span>
                                  </button>
                                  <div className="relative">
                                    <button
                                      onClick={() => setOpenRowMenu(openRowMenu === c.id ? null : c.id)}
                                      className="flex items-center text-stone-500 hover:text-brand-700 border border-stone-200 hover:border-brand-700 p-1.5 rounded-lg transition-all cursor-pointer"
                                      title="Aksi lainnya"
                                      aria-label={`Aksi lainnya untuk ${c.namaLengkap || c.id}`}
                                      aria-expanded={openRowMenu === c.id}
                                    >
                                      <MoreHorizontal className="h-3.5 w-3.5" />
                                    </button>
                                    {openRowMenu === c.id && (
                                      <>
                                        <div
                                          className="fixed inset-0 z-40"
                                          onClick={() => setOpenRowMenu(null)}
                                          aria-hidden="true"
                                        />
                                        <div className="absolute right-0 top-full mt-1 w-44 bg-white rounded-xl border border-editorial-border shadow-xl p-1.5 z-50 text-left">
                                          <button
                                            onClick={() => {
                                              setOpenRowMenu(null);
                                              handleTriggerPdfDownload(c.id);
                                            }}
                                            className="w-full flex items-center space-x-2 px-3 py-2 min-h-[44px] text-xs font-bold text-stone-700 hover:bg-brand-50 hover:text-brand-700 rounded-lg transition-all cursor-pointer"
                                          >
                                            <Download className="h-3.5 w-3.5" />
                                            <span>Unduh PDF</span>
                                          </button>
                                          <button
                                            onClick={() => {
                                              setOpenRowMenu(null);
                                              navigator.clipboard.writeText(c.id);
                                              toast('info', `ID Berkas ${c.id} disalin ke papan klip.`);
                                            }}
                                            className="w-full flex items-center space-x-2 px-3 py-2 min-h-[44px] text-xs font-bold text-stone-700 hover:bg-brand-50 hover:text-brand-700 rounded-lg transition-all cursor-pointer"
                                          >
                                            <FileText className="h-3.5 w-3.5" />
                                            <span>Salin ID Berkas</span>
                                          </button>
                                        </div>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={8} className="py-8 px-4">
                              <AdminEmptyState
                                compact
                                icon={<Inbox className="h-7 w-7" />}
                                title="Tidak ada pelamar yang cocok"
                                body={positionFilter
                                  ? `Belum ada pelamar untuk posisi "${positionFilter}". Pastikan posisi ini tayang di Kelola Lowongan agar dapat dilamar.`
                                  : 'Tidak ada data pelamar yang cocok dengan kriteria pencarian atau filter Anda. Longgarkan filter untuk melihat berkas lainnya.'}
                                actionLabel="Atur Ulang Filter"
                                onAction={resetListFilters}
                              />
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Mobile card list (<md) — same data, thumb-friendly triage */}
                <div className="md:hidden space-y-3">
                  {filteredCandidates.length > 0 ? (
                    filteredCandidates.map((c, idx) => (
                      <div
                        key={c.id || idx}
                        className="bg-white rounded-2xl border border-editorial-border shadow-sm p-4 space-y-3"
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={selectedSet.has(c.id)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedIds((prev) => [...prev, c.id]);
                              } else {
                                setSelectedIds((prev) => prev.filter((id) => id !== c.id));
                              }
                            }}
                            className="h-5 w-5 mt-1 accent-brand-700 cursor-pointer shrink-0"
                            aria-label={`Pilih berkas ${c.namaLengkap || c.id}`}
                          />
                          <div className="h-10 w-10 rounded-full bg-editorial-navy text-white font-extrabold text-xs flex items-center justify-center shrink-0">
                            {(c.namaLengkap || 'PL').substring(0, 2).toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-bold text-stone-900 truncate">{c.namaLengkap}</p>
                            <p className="text-[11px] text-stone-500 font-semibold truncate">
                              {getOfficialPositionName(c.jabatanDituju)}
                            </p>
                            <div className="mt-1.5">
                              <BerkasIdChip id={c.id} />
                            </div>
                          </div>
                          <span
                            className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold ${STATUS_BADGE_CLASS[c.status]}`}
                          >
                            {STATUS_LABELS[c.status]}
                          </span>
                          <AgingChip c={c} />
                        </div>
                        {c.status === 'Rejected' && c.alasanTidakLolos && (
                          <p className="text-[11px] text-editorial-red bg-red-50/70 border border-red-100 rounded-lg px-2.5 py-1.5 line-clamp-2">
                            Alasan: {c.alasanTidakLolos}
                          </p>
                        )}
                        <button
                          onClick={() => setSelectedId(c.id)}
                          className="w-full flex items-center justify-center space-x-1.5 border border-stone-200 hover:border-brand-700 hover:text-brand-700 px-3 py-2.5 min-h-[44px] rounded-xl text-xs font-bold transition-all cursor-pointer"
                        >
                          <Eye className="h-4 w-4" />
                          <span>Tinjau Berkas</span>
                        </button>
                      </div>
                    ))
                  ) : (
                    <AdminEmptyState
                      compact
                      icon={<Inbox className="h-7 w-7" />}
                      title="Tidak ada pelamar yang cocok"
                      body={positionFilter
                        ? `Belum ada pelamar untuk posisi "${positionFilter}". Pastikan posisi ini tayang di Kelola Lowongan.`
                        : 'Tidak ada data pelamar yang cocok dengan kriteria pencarian atau filter Anda.'}
                      actionLabel="Atur Ulang Filter"
                      onAction={resetListFilters}
                    />
                  )}
                </div>
              </div>
            )}
          </>
        ) : (
          // DETAILED CANDIDATE LAYOUT VIEW
          <div className="space-y-6">
            {/* Top Toolbar */}
            <div className="no-print flex flex-col md:flex-row md:items-center justify-between space-y-4 md:space-y-0 pb-4 border-b border-stone-200">
              <button
                onClick={() => { setSelectedId(null); setIsPrintMode(false); }}
                className="flex items-center space-x-2 text-stone-600 hover:text-stone-900 border border-stone-200 bg-white rounded-xl px-4 py-2.5 text-xs font-bold shadow-xs transition-all cursor-pointer self-start"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Kembali ke Daftar</span>
              </button>

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setIsEditing(!isEditing)}
                  className={`flex items-center space-x-2 border text-xs font-bold rounded-xl px-4 py-2.5 shadow-xs transition-all cursor-pointer ${
                    isEditing
                      ? 'bg-red-50 text-red-600 border-red-200 hover:bg-red-100'
                      : 'bg-white text-stone-700 border-stone-200 hover:border-brand-700 hover:text-brand-700'
                  }`}
                >
                  <Edit2 className="h-4 w-4" />
                  <span>{isEditing ? 'Batal Edit' : 'Edit Formulir'}</span>
                </button>
                <button
                  onClick={() => setIsPrintMode(true)}
                  className="flex items-center justify-center border border-stone-200 bg-white text-stone-700 hover:border-brand-700 hover:text-brand-700 text-xs font-bold rounded-xl px-3 py-2.5 shadow-xs transition-all cursor-pointer"
                  title="Mode Cetak — tampilkan tampilan siap-cetak di layar"
                >
                  <Printer className="h-4 w-4" />
                </button>
                <button
                  onClick={() => handleTriggerPdfDownload(selectedId)}
                  className="flex items-center space-x-2 bg-brand-700 text-white hover:bg-brand-800 text-xs font-bold rounded-xl px-4 py-2.5 shadow-sm transition-all cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>Cetak PDF</span>
                </button>
              </div>
            </div>

            {/* Main Info Card Layout (or printable view) */}
            {isPrintMode && selectedCandidate ? (
              <div className="space-y-4 print-only">
                <div className="no-print flex items-center justify-between sticky top-20 z-10 bg-white p-3 rounded-xl border border-stone-200 shadow-xs">
                  <button
                    onClick={() => setIsPrintMode(false)}
                    className="flex items-center space-x-2 text-stone-600 hover:text-stone-900 border border-stone-200 bg-white rounded-xl px-4 py-2 text-xs font-bold shadow-xs transition-all cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Keluar Mode Cetak</span>
                  </button>
                  <button
                    onClick={() => window.print()}
                    className="flex items-center space-x-2 bg-brand-700 text-white hover:bg-brand-800 text-xs font-bold rounded-xl px-4 py-2 shadow-sm transition-all cursor-pointer"
                  >
                    <Printer className="h-4 w-4" />
                    <span>Cetak (Print Browser)</span>
                  </button>
                </div>
                <PrintableDetail applicant={selectedCandidate} />
              </div>
            ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left detail area: all sections */}
              <div className="lg:col-span-2 space-y-6">
                {/* 8-Steps section tabs nested navigation inside detail panel */}
                <div className="flex border-b border-stone-200 overflow-x-auto bg-white p-2 rounded-t-2xl space-x-1">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((stepNum) => {
                    const stepNames = [
                      'Identitas Pribadi',
                      'Keluarga & Lingkungan',
                      'Riwayat Pendidikan',
                      'Pengalaman Kerja',
                      'Minat & Konsep Diri',
                      'Sosial & Organisasi',
                      'Ekspektasi & Kesehatan',
                      'Referensi'
                    ];
                    return (
                      <button
                        key={stepNum}
                        onClick={() => setActiveDetailTab(stepNum)}
                        className={`whitespace-nowrap px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          activeDetailTab === stepNum
                            ? 'bg-brand-700 text-white shadow-xs'
                            : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                        }`}
                      >
                        {stepNum}. {stepNames[stepNum - 1]}
                      </button>
                    );
                  })}
                </div>

                <div className="bg-white p-6 rounded-b-2xl border-x border-b border-editorial-border shadow-sm space-y-6 berkas-stripe">
                  {editedRecord ? (
                    <>
                      {/* Step 1: Identitas Pribadi */}
                      {activeDetailTab === 1 && (
                        <div className="space-y-4">
                          <h3 className="text-base font-bold text-brand-700 border-b border-stone-100 pb-2">1. Identitas Pribadi</h3>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1">
                              <label htmlFor="dt-nama" className="text-[10px] font-bold text-stone-500 uppercase">Nama Lengkap</label>
                              {isEditing ? (
                                <input id="dt-nama" type="text" value={editedRecord.namaLengkap} onChange={(e) => editField('namaLengkap', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-sm font-semibold text-stone-900">{editedRecord.namaLengkap}</p>
                              )}
                            </div>
                            <div className="space-y-1">
                              <label htmlFor="dt-ktp" className="text-[10px] font-bold text-stone-500 uppercase">Nomor KTP (16 Digit)</label>
                              {isEditing ? (
                                <input id="dt-ktp" type="text" value={editedRecord.nomorKtp} onChange={(e) => editField('nomorKtp', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-sm font-semibold text-stone-900">{editedRecord.nomorKtp}</p>
                              )}
                            </div>
                            <div className="space-y-1">
                              <label htmlFor="dt-tempat-lahir" className="text-[10px] font-bold text-stone-500 uppercase">Tempat Lahir</label>
                              {isEditing ? (
                                <input id="dt-tempat-lahir" type="text" value={editedRecord.tempatLahir} onChange={(e) => editField('tempatLahir', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-sm text-stone-800">{editedRecord.tempatLahir}</p>
                              )}
                            </div>
                            <div className="space-y-1">
                              <label htmlFor="dt-tgl-lahir" className="text-[10px] font-bold text-stone-500 uppercase">Tanggal Lahir</label>
                              {isEditing ? (
                                <input id="dt-tgl-lahir" type="date" value={editedRecord.tanggalLahir} onChange={(e) => editField('tanggalLahir', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-sm text-stone-800">{editedRecord.tanggalLahir}</p>
                              )}
                            </div>
                            <div className="space-y-1">
                              <label htmlFor="dt-email" className="text-[10px] font-bold text-stone-500 uppercase">Email Pribadi</label>
                              {isEditing ? (
                                <input id="dt-email" type="email" value={editedRecord.emailPribadi} onChange={(e) => editField('emailPribadi', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-sm text-stone-800 font-mono">{editedRecord.emailPribadi}</p>
                              )}
                            </div>
                            <div className="space-y-1">
                              <label htmlFor="dt-telp" className="text-[10px] font-bold text-stone-500 uppercase">Nomor HP / Telp</label>
                              {isEditing ? (
                                <input id="dt-telp" type="text" value={editedRecord.noTelp} onChange={(e) => editField('noTelp', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-sm text-stone-800 font-semibold">{editedRecord.noTelp}</p>
                              )}
                            </div>
                            <div className="space-y-1">
                              <label htmlFor="dt-jk" className="text-[10px] font-bold text-stone-500 uppercase">Jenis Kelamin</label>
                              {isEditing ? (
                                <select id="dt-jk" value={editedRecord.jenisKelamin} onChange={(e) => editField('jenisKelamin', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs outline-hidden cursor-pointer">
                                  <option value="Laki-laki">Laki-laki</option>
                                  <option value="Perempuan">Perempuan</option>
                                </select>
                              ) : (
                                <p className="text-sm text-stone-800">{editedRecord.jenisKelamin}</p>
                              )}
                            </div>
                            <div className="space-y-1">
                              <label htmlFor="dt-agama" className="text-[10px] font-bold text-stone-500 uppercase">Agama</label>
                              {isEditing ? (
                                <input id="dt-agama" type="text" value={editedRecord.agama} onChange={(e) => editField('agama', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-sm text-stone-800">{editedRecord.agama}</p>
                              )}
                            </div>
                            <div className="space-y-1">
                              <label htmlFor="dt-nikah" className="text-[10px] font-bold text-stone-500 uppercase">Status Pernikahan</label>
                              {isEditing ? (
                                <select id="dt-nikah" value={editedRecord.statusPernikahan} onChange={(e) => editField('statusPernikahan', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs outline-hidden cursor-pointer">
                                  <option value="Single">Single</option>
                                  <option value="Tunangan">Tunangan</option>
                                  <option value="Menikah">Menikah</option>
                                  <option value="Bercerai">Bercerai</option>
                                </select>
                              ) : (
                                <p className="text-sm text-stone-800">
                                  {editedRecord.statusPernikahan} {editedRecord.tanggalStatusPernikahan ? `(${editedRecord.tanggalStatusPernikahan})` : ''}
                                </p>
                              )}
                            </div>
                            <div className="space-y-1">
                              <label htmlFor="dt-goldar" className="text-[10px] font-bold text-stone-500 uppercase">Golongan Darah</label>
                              {isEditing ? (
                                <input id="dt-goldar" type="text" value={editedRecord.golonganDarah} onChange={(e) => editField('golonganDarah', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-sm text-stone-800">{editedRecord.golonganDarah || '-'}</p>
                              )}
                            </div>
                            <div className="md:col-span-2 space-y-1">
                              <label htmlFor="dt-alamat-tinggal" className="text-[10px] font-bold text-stone-500 uppercase">Alamat Tempat Tinggal</label>
                              {isEditing ? (
                                <textarea id="dt-alamat-tinggal" value={editedRecord.alamatTinggal} onChange={(e) => editField('alamatTinggal', e.target.value)} rows={2} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-sm text-stone-800 whitespace-pre-wrap">{editedRecord.alamatTinggal}</p>
                              )}
                            </div>
                            <div className="md:col-span-2 space-y-1">
                              <label htmlFor="dt-alamat-ktp" className="text-[10px] font-bold text-stone-500 uppercase">Alamat Sesuai KTP</label>
                              {isEditing ? (
                                <textarea id="dt-alamat-ktp" value={editedRecord.alamatKtp} onChange={(e) => editField('alamatKtp', e.target.value)} rows={2} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-sm text-stone-800 whitespace-pre-wrap">{editedRecord.alamatKtp}</p>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Step 2: Keluarga & Lingkungan */}
                      {activeDetailTab === 2 && (
                        <div className="space-y-6">
                          <h3 className="text-base font-bold text-brand-700 border-b border-stone-100 pb-2">2. Keluarga & Lingkungan</h3>

                          {/* Pasangan (If Married or Divorced) */}
                          <div className="space-y-4">
                            <h4 className="text-xs font-bold text-stone-500 uppercase tracking-wide">Data Pasangan</h4>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div className="space-y-1">
                                <label htmlFor="dt-pasangan" className="text-[10px] font-bold text-stone-500 uppercase">Nama Suami / Istri</label>
                                {isEditing ? (
                                  <input id="dt-pasangan" type="text" value={editedRecord.namaPasangan || ''} onChange={(e) => editField('namaPasangan', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                                ) : (
                                  <p className="text-sm text-stone-800">{editedRecord.namaPasangan || '-'}</p>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Children */}
                          <div className="space-y-4">
                            <div className="flex justify-between items-center">
                              <h4 className="text-xs font-bold text-stone-500 uppercase tracking-wide">Anak</h4>
                              {isEditing && (
                                <button type="button" onClick={() => handleAddNestedRow('anak', { nama: '', ttl: '' })} className="text-xs text-brand-700 px-2 py-1 font-bold">
                                  + Tambah Anak
                                </button>
                              )}
                            </div>

                            <div className="space-y-3">
                              {(editedRecord.anak || []).map((ch, idx) => (
                                <div key={idx} className="p-3 bg-stone-50 rounded-xl border border-editorial-border flex items-center space-x-3">
                                  <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-2">
                                    <input type="text" placeholder="Nama Anak" disabled={!isEditing} value={ch.nama} onChange={(e) => handleEditNested('anak', idx, 'nama', e.target.value)} className="bg-white border text-xs p-1.5 rounded-lg" />
                                    <input type="text" placeholder="TTL Anak" disabled={!isEditing} value={ch.ttl} onChange={(e) => handleEditNested('anak', idx, 'ttl', e.target.value)} className="bg-white border text-xs p-1.5 rounded-lg" />
                                  </div>
                                  {isEditing && (
                                    <button onClick={() => handleRemoveNestedRow('anak', idx)} className="text-red-500 p-1">
                                      <X className="h-4 w-4" />
                                    </button>
                                  )}
                                </div>
                              ))}
                              {(!editedRecord.anak || editedRecord.anak.length === 0) && (
                                <p className="text-xs text-stone-500 font-medium italic">Tidak ada data anak dimasukkan.</p>
                              )}
                            </div>
                          </div>

                          {/* Parents */}
                          <div className="space-y-4 pt-4 border-t border-stone-100">
                            <h4 className="text-xs font-bold text-stone-500 uppercase tracking-wide">Data Orang Tua / Wali</h4>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div className="space-y-1">
                                <label htmlFor="dt-ortu" className="text-[10px] font-bold text-stone-500 uppercase">Nama Ayah / Ibu / Wali</label>
                                {isEditing ? (
                                  <input id="dt-ortu" type="text" value={editedRecord.namaOrtu} onChange={(e) => editField('namaOrtu', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                                ) : (
                                  <p className="text-sm font-semibold text-stone-900">{editedRecord.namaOrtu}</p>
                                )}
                              </div>
                              <div className="space-y-1">
                                <label htmlFor="dt-pekerjaan-ortu" className="text-[10px] font-bold text-stone-500 uppercase">Pekerjaan Orang Tua</label>
                                {isEditing ? (
                                  <input id="dt-pekerjaan-ortu" type="text" value={editedRecord.pekerjaanOrtu} onChange={(e) => editField('pekerjaanOrtu', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                                ) : (
                                  <p className="text-sm text-stone-800">{editedRecord.pekerjaanOrtu}</p>
                                )}
                              </div>
                              <div className="space-y-1">
                                <label htmlFor="dt-anak-ke" className="text-[10px] font-bold text-stone-500 uppercase">Anak ke-</label>
                                {isEditing ? (
                                  <input id="dt-anak-ke" type="number" min={1} value={editedRecord.anakKe || ''} onChange={(e) => editField('anakKe', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                                ) : (
                                  <p className="text-sm text-stone-800">{editedRecord.anakKe || '-'}</p>
                                )}
                              </div>
                              <div className="space-y-1">
                                <label htmlFor="dt-jumlah-saudara" className="text-[10px] font-bold text-stone-500 uppercase">Dari Berapa Saudara Kandung?</label>
                                {isEditing ? (
                                  <input id="dt-jumlah-saudara" type="number" min={1} value={editedRecord.jumlahSaudara || ''} onChange={(e) => editField('jumlahSaudara', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                                ) : (
                                  <p className="text-sm text-stone-800">{editedRecord.jumlahSaudara || '-'}</p>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Step 3: Riwayat Pendidikan */}
                      {activeDetailTab === 3 && (
                        <div className="space-y-6">
                          <h3 className="text-base font-bold text-brand-700 border-b border-stone-100 pb-2">3. Riwayat Pendidikan</h3>

                          <div className="space-y-4">
                            <h4 className="text-xs font-bold text-stone-500 uppercase tracking-wide">Pendidikan Formal (Terakhir)</h4>
                            <div className="space-y-3">
                              {(editedRecord.pendidikanFormal || []).map((pf, idx) => (
                                <div key={idx} className="p-4 bg-stone-50 rounded-2xl border border-stone-200 grid grid-cols-1 md:grid-cols-4 gap-3">
                                  <div className="space-y-1">
                                    <label className="text-[10px] text-stone-500 font-semibold">Tahun</label>
                                    <div className="flex items-center space-x-1">
                                      <input type="text" placeholder="Dari" disabled={!isEditing} value={pf.dari} onChange={(e) => handleEditNested('pendidikanFormal', idx, 'dari', e.target.value)} className="w-1/2 bg-white border text-xs p-1.5 rounded-lg" />
                                      <input type="text" placeholder="Sampai" disabled={!isEditing} value={pf.sampai} onChange={(e) => handleEditNested('pendidikanFormal', idx, 'sampai', e.target.value)} className="w-1/2 bg-white border text-xs p-1.5 rounded-lg" />
                                    </div>
                                  </div>
                                  <div className="space-y-1">
                                    <label className="text-[10px] text-stone-500 font-semibold">Sekolah / Universitas</label>
                                    <input type="text" disabled={!isEditing} value={pf.sekolah} onChange={(e) => handleEditNested('pendidikanFormal', idx, 'sekolah', e.target.value)} className="w-full bg-white border text-xs p-1.5 rounded-lg" />
                                  </div>
                                  <div className="space-y-1">
                                    <label className="text-[10px] text-stone-500 font-semibold">Jurusan / Kota</label>
                                    <div className="flex items-center space-x-1">
                                      <input type="text" placeholder="Jurusan" disabled={!isEditing} value={pf.jurusan} onChange={(e) => handleEditNested('pendidikanFormal', idx, 'jurusan', e.target.value)} className="w-1/2 bg-white border text-xs p-1.5 rounded-lg" />
                                      <input type="text" placeholder="Kota" disabled={!isEditing} value={pf.kota} onChange={(e) => handleEditNested('pendidikanFormal', idx, 'kota', e.target.value)} className="w-1/2 bg-white border text-xs p-1.5 rounded-lg" />
                                    </div>
                                  </div>
                                  <div className="space-y-1">
                                    <label className="text-[10px] text-stone-500 font-semibold">Kepemilikan Ijazah</label>
                                    <select disabled={!isEditing} value={pf.ijazah} onChange={(e) => handleEditNested('pendidikanFormal', idx, 'ijazah', e.target.value)} className="w-full bg-white border text-xs p-1.5 rounded-lg outline-hidden cursor-pointer">
                                      <option value="">Pilih</option>
                                      <option value="Ya">Ya (Lulus)</option>
                                      <option value="Tidak">Tidak</option>
                                      <option value="Dalam Proses">Dalam Proses</option>
                                    </select>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-4 pt-4 border-t border-stone-100">
                            <div className="flex justify-between items-center">
                              <h4 className="text-xs font-bold text-stone-500 uppercase tracking-wide">Kursus & Pelatihan</h4>
                              {isEditing && (
                                <button type="button" onClick={() => handleAddNestedRow('kursus', { bidang: '', lamanya: '', tempat: '' })} className="text-xs text-brand-700 px-2 py-1 font-bold">
                                  + Tambah Kursus
                                </button>
                              )}
                            </div>

                            <div className="space-y-3">
                              {(editedRecord.kursus || []).map((ks, idx) => (
                                <div key={idx} className="p-3 bg-stone-50 rounded-xl border border-editorial-border flex items-center space-x-3">
                                  <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-2">
                                    <input type="text" placeholder="Bidang Kursus" disabled={!isEditing} value={ks.bidang} onChange={(e) => handleEditNested('kursus', idx, 'bidang', e.target.value)} className="bg-white border text-xs p-1.5 rounded-lg" />
                                    <input type="text" placeholder="Lamanya (Durasi)" disabled={!isEditing} value={ks.lamanya} onChange={(e) => handleEditNested('kursus', idx, 'lamanya', e.target.value)} className="bg-white border text-xs p-1.5 rounded-lg" />
                                    <input type="text" placeholder="Tempat / Penyelenggara" disabled={!isEditing} value={ks.tempat} onChange={(e) => handleEditNested('kursus', idx, 'tempat', e.target.value)} className="bg-white border text-xs p-1.5 rounded-lg" />
                                  </div>
                                  {isEditing && (
                                    <button onClick={() => handleRemoveNestedRow('kursus', idx)} className="text-red-500 p-1">
                                      <X className="h-4 w-4" />
                                    </button>
                                  )}
                                </div>
                              ))}
                              {(!editedRecord.kursus || editedRecord.kursus.length === 0) && (
                                <p className="text-xs text-stone-500 font-medium italic">Tidak ada data kursus dimasukkan.</p>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Step 4: Riwayat Pekerjaan */}
                      {activeDetailTab === 4 && (
                        <div className="space-y-6">
                          <h3 className="text-base font-bold text-brand-700 border-b border-stone-100 pb-2">4. Pengalaman Kerja</h3>

                          <div className="space-y-4">
                            <div className="flex justify-between items-center">
                              <h4 className="text-xs font-bold text-stone-500 uppercase tracking-wide">Pekerjaan Sebelumnya</h4>
                              {isEditing && (
                                <button type="button" onClick={() => handleAddNestedRow('pengalamanKerja', { perusahaan: '', dari: '', sampai: '', jabatan: '', gaji: '', alasanPindah: '' })} className="text-xs text-brand-700 px-2 py-1 font-bold">
                                  + Riwayat Kerja
                                </button>
                              )}
                            </div>

                            <div className="space-y-3">
                              {(editedRecord.pengalamanKerja || []).map((pk, idx) => (
                                <div key={idx} className="p-4 bg-stone-50 rounded-2xl border border-stone-200 flex space-x-4 items-start">
                                  <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-3">
                                    <div className="space-y-0.5">
                                      <span className="text-[10px] text-stone-500 font-bold uppercase">Perusahaan</span>
                                      <input type="text" disabled={!isEditing} value={pk.perusahaan} onChange={(e) => handleEditNested('pengalamanKerja', idx, 'perusahaan', e.target.value)} className="w-full bg-white border text-xs p-1.5 rounded-lg" />
                                    </div>
                                    <div className="space-y-0.5">
                                      <span className="text-[10px] text-stone-500 font-bold uppercase">Periode</span>
                                      <div className="flex space-x-1">
                                        <input type="text" placeholder="Dari" disabled={!isEditing} value={pk.dari} onChange={(e) => handleEditNested('pengalamanKerja', idx, 'dari', e.target.value)} className="w-1/2 bg-white border text-xs p-1.5 rounded-lg" />
                                        <input type="text" placeholder="Hingga" disabled={!isEditing} value={pk.sampai} onChange={(e) => handleEditNested('pengalamanKerja', idx, 'sampai', e.target.value)} className="w-1/2 bg-white border text-xs p-1.5 rounded-lg" />
                                      </div>
                                    </div>
                                    <div className="space-y-0.5">
                                      <span className="text-[10px] text-stone-500 font-bold uppercase">Jabatan Dituju</span>
                                      <input type="text" disabled={!isEditing} value={pk.jabatan} onChange={(e) => handleEditNested('pengalamanKerja', idx, 'jabatan', e.target.value)} className="w-full bg-white border text-xs p-1.5 rounded-lg" />
                                    </div>
                                    <div className="space-y-0.5">
                                      <span className="text-[10px] text-stone-500 font-bold uppercase">Gaji Akhir</span>
                                      <input type="text" disabled={!isEditing} value={pk.gaji} onChange={(e) => handleEditNested('pengalamanKerja', idx, 'gaji', e.target.value)} className="w-full bg-white border text-xs p-1.5 rounded-lg" />
                                    </div>
                                    <div className="md:col-span-2 space-y-0.5">
                                      <span className="text-[10px] text-stone-500 font-bold uppercase">Alasan Mengundurkan Diri</span>
                                      <input type="text" disabled={!isEditing} value={pk.alasanPindah} onChange={(e) => handleEditNested('pengalamanKerja', idx, 'alasanPindah', e.target.value)} className="w-full bg-white border text-xs p-1.5 rounded-lg" />
                                    </div>
                                  </div>
                                  {isEditing && (
                                    <button onClick={() => handleRemoveNestedRow('pengalamanKerja', idx)} className="text-red-500 mt-5">
                                      <X className="h-4 w-4" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label htmlFor="dt-jobdesk" className="text-[10px] font-bold text-stone-500 uppercase">Uraian Jobdesk Terakhir</label>
                            {isEditing ? (
                              <textarea id="dt-jobdesk" value={editedRecord.jobdeskTerakhir} onChange={(e) => editField('jobdeskTerakhir', e.target.value)} rows={3} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                            ) : (
                              <p className="text-xs text-stone-800 whitespace-pre-wrap">{editedRecord.jobdeskTerakhir || '-'}</p>
                            )}
                          </div>

                          {/* Reference company */}
                          <div className="space-y-4 pt-4 border-t border-stone-100">
                            <div className="flex justify-between items-center">
                              <h4 className="text-xs font-bold text-stone-500 uppercase tracking-wide">Referensi Atasan / Perusahaan Sebelumnya</h4>
                              {isEditing && (
                                <button type="button" onClick={() => handleAddNestedRow('referensiPerusahaan', { perusahaan: '', kontak: '', telp: '', hubungan: '' })} className="text-xs text-brand-700 px-2 py-1 font-bold">
                                  + Referensi Kerja
                                </button>
                              )}
                            </div>

                            <div className="space-y-3">
                              {(editedRecord.referensiPerusahaan || []).map((rf, idx) => (
                                <div key={idx} className="p-3 bg-stone-50 rounded-xl border border-editorial-border flex items-center space-x-3">
                                  <div className="flex-1 grid grid-cols-1 md:grid-cols-4 gap-2">
                                    <input type="text" placeholder="Perusahaan" disabled={!isEditing} value={rf.perusahaan} onChange={(e) => handleEditNested('referensiPerusahaan', idx, 'perusahaan', e.target.value)} className="bg-white border text-xs p-1.5 rounded-lg" />
                                    <input type="text" placeholder="Nama Atasan" disabled={!isEditing} value={rf.kontak} onChange={(e) => handleEditNested('referensiPerusahaan', idx, 'kontak', e.target.value)} className="bg-white border text-xs p-1.5 rounded-lg" />
                                    <input type="text" placeholder="No HP" disabled={!isEditing} value={rf.telp} onChange={(e) => handleEditNested('referensiPerusahaan', idx, 'telp', e.target.value)} className="bg-white border text-xs p-1.5 rounded-lg" />
                                    <input type="text" placeholder="Hubungan Kerja" disabled={!isEditing} value={rf.hubungan} onChange={(e) => handleEditNested('referensiPerusahaan', idx, 'hubungan', e.target.value)} className="bg-white border text-xs p-1.5 rounded-lg" />
                                  </div>
                                  {isEditing && (
                                    <button onClick={() => handleRemoveNestedRow('referensiPerusahaan', idx)} className="text-red-500 p-1">
                                      <X className="h-4 w-4" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Step 5: Minat & Konsep Diri */}
                      {activeDetailTab === 5 && (
                        <div className="space-y-4">
                          <h3 className="text-base font-bold text-brand-700 border-b border-stone-100 pb-2">5. Minat & Konsep Diri</h3>

                          <div className="space-y-4">
                            <div className="space-y-1">
                              <label htmlFor="dt-jabatan" className="text-[10px] font-bold text-stone-500 uppercase">Jabatan yang Dituju</label>
                              {isEditing ? (
                                <input id="dt-jabatan" type="text" value={editedRecord.jabatanDituju} onChange={(e) => editField('jabatanDituju', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-sm font-bold text-brand-700">{getOfficialPositionName(editedRecord.jabatanDituju) || '-'}</p>
                              )}
                            </div>

                            <div className="space-y-1">
                              <label htmlFor="dt-lingkungan" className="text-[10px] font-bold text-stone-500 uppercase">Lingkungan kerja yang disenangi dan sebabnya</label>
                              {isEditing ? (
                                <textarea id="dt-lingkungan" value={editedRecord.lingkunganKerja} onChange={(e) => editField('lingkunganKerja', e.target.value)} rows={3} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-xs text-stone-800 whitespace-pre-wrap">{editedRecord.lingkunganKerja}</p>
                              )}
                            </div>

                            <div className="space-y-1">
                              <label htmlFor="dt-cita" className="text-[10px] font-bold text-stone-500 uppercase">Cita-Cita Hidup</label>
                              {isEditing ? (
                                <textarea id="dt-cita" value={editedRecord.citaCita} onChange={(e) => editField('citaCita', e.target.value)} rows={2} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-xs text-stone-800 whitespace-pre-wrap">{editedRecord.citaCita}</p>
                              )}
                            </div>

                            <div className="space-y-1">
                              <label htmlFor="dt-sulit" className="text-[10px] font-bold text-stone-500 uppercase">Hal paling sulit untuk mengambil keputusan</label>
                              {isEditing ? (
                                <textarea id="dt-sulit" value={editedRecord.kesulitanKeputusan} onChange={(e) => editField('kesulitanKeputusan', e.target.value)} rows={2} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-xs text-stone-800 whitespace-pre-wrap">{editedRecord.kesulitanKeputusan}</p>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Step 6: Sosial & Kegiatan */}
                      {activeDetailTab === 6 && (
                        <div className="space-y-6">
                          <h3 className="text-base font-bold text-brand-700 border-b border-stone-100 pb-2">6. Kegiatan Sosial & Organisasi</h3>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1">
                              <label htmlFor="dt-kuat" className="text-[10px] font-bold text-stone-500 uppercase">Kekuatan Diri</label>
                              {isEditing ? (
                                <textarea id="dt-kuat" value={editedRecord.kekuatanDiri} onChange={(e) => editField('kekuatanDiri', e.target.value)} rows={2} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-xs text-stone-900 whitespace-pre-wrap">{editedRecord.kekuatanDiri}</p>
                              )}
                            </div>
                            <div className="space-y-1">
                              <label htmlFor="dt-lemah" className="text-[10px] font-bold text-stone-500 uppercase">Kelemahan Diri</label>
                              {isEditing ? (
                                <textarea id="dt-lemah" value={editedRecord.kelemahanDiri} onChange={(e) => editField('kelemahanDiri', e.target.value)} rows={2} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-xs text-stone-900 whitespace-pre-wrap">{editedRecord.kelemahanDiri}</p>
                              )}
                            </div>
                            <div className="space-y-1">
                              <label htmlFor="dt-hobi" className="text-[10px] font-bold text-stone-500 uppercase">Hobby</label>
                              {isEditing ? (
                                <input id="dt-hobi" type="text" value={editedRecord.hobby} onChange={(e) => editField('hobby', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-xs text-stone-900">{editedRecord.hobby}</p>
                              )}
                            </div>
                            <div className="space-y-1">
                              <label htmlFor="dt-luang" className="text-[10px] font-bold text-stone-500 uppercase">Mengisi Waktu Luang</label>
                              {isEditing ? (
                                <input id="dt-luang" type="text" value={editedRecord.waktuLuang} onChange={(e) => editField('waktuLuang', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-xs text-stone-900">{editedRecord.waktuLuang}</p>
                              )}
                            </div>
                          </div>

                          <div className="space-y-4 pt-4 border-t border-stone-100">
                            <div className="flex justify-between items-center">
                              <h4 className="text-xs font-bold text-stone-500 uppercase tracking-wide">Organisasi yang Pernah Diikuti</h4>
                              {isEditing && (
                                <button type="button" onClick={() => handleAddNestedRow('organisasi', { nama: '', periode: '', jabatan: '', keterangan: '' })} className="text-xs text-brand-700 px-2 py-1 font-bold">
                                  + Organisasi
                                </button>
                              )}
                            </div>

                            <div className="space-y-3">
                              {(editedRecord.organisasi || []).map((or, idx) => (
                                <div key={idx} className="p-3 bg-stone-50 rounded-xl border border-editorial-border flex items-center space-x-3">
                                  <div className="flex-1 grid grid-cols-1 md:grid-cols-4 gap-2">
                                    <input type="text" placeholder="Nama Organisasi" disabled={!isEditing} value={or.nama} onChange={(e) => handleEditNested('organisasi', idx, 'nama', e.target.value)} className="bg-white border text-xs p-1.5 rounded-lg" />
                                    <input type="text" placeholder="Periode" disabled={!isEditing} value={or.periode} onChange={(e) => handleEditNested('organisasi', idx, 'periode', e.target.value)} className="bg-white border text-xs p-1.5 rounded-lg" />
                                    <input type="text" placeholder="Jabatan" disabled={!isEditing} value={or.jabatan} onChange={(e) => handleEditNested('organisasi', idx, 'jabatan', e.target.value)} className="bg-white border text-xs p-1.5 rounded-lg" />
                                    <input type="text" placeholder="Keterangan" disabled={!isEditing} value={or.keterangan} onChange={(e) => handleEditNested('organisasi', idx, 'keterangan', e.target.value)} className="bg-white border text-xs p-1.5 rounded-lg" />
                                  </div>
                                  {isEditing && (
                                    <button onClick={() => handleRemoveNestedRow('organisasi', idx)} className="text-red-500 p-1">
                                      <X className="h-4 w-4" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Step 7: Ekspektasi & Kesehatan */}
                      {activeDetailTab === 7 && (
                        <div className="space-y-4">
                          <h3 className="text-base font-bold text-brand-700 border-b border-stone-100 pb-2">7. Ekspektasi & Kesehatan</h3>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1">
                              <label htmlFor="dt-gaji" className="text-[10px] font-bold text-stone-500 uppercase">Gaji yang Diinginkan</label>
                              {isEditing ? (
                                <input id="dt-gaji" type="text" value={editedRecord.gajiDiinginkan} onChange={(e) => editField('gajiDiinginkan', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-sm font-semibold text-stone-900">Rp {editedRecord.gajiDiinginkan}</p>
                              )}
                            </div>
                            <div className="space-y-1">
                              <label htmlFor="dt-mulai" className="text-[10px] font-bold text-stone-500 uppercase">Mulai Bisa Bekerja</label>
                              {isEditing ? (
                                <input id="dt-mulai" type="date" value={editedRecord.dapatMulaiBekerja} onChange={(e) => editField('dapatMulaiBekerja', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-xs text-stone-900 font-medium">{editedRecord.dapatMulaiBekerja}</p>
                              )}
                            </div>
                            <div className="space-y-1">
                              <label htmlFor="dt-fasilitas" className="text-[10px] font-bold text-stone-500 uppercase">Fasilitas yang Diharapkan</label>
                              {isEditing ? (
                                <textarea id="dt-fasilitas" value={editedRecord.fasilitasDiharapkan} onChange={(e) => editField('fasilitasDiharapkan', e.target.value)} rows={2} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-xs text-stone-800 whitespace-pre-wrap">{editedRecord.fasilitasDiharapkan || '-'}</p>
                              )}
                            </div>
                            <div className="space-y-1">
                              <label htmlFor="dt-kendaraan" className="text-[10px] font-bold text-stone-500 uppercase">Kendaraan yang Dimiliki</label>
                              {isEditing ? (
                                <input id="dt-kendaraan" type="text" value={editedRecord.kendaraanDimiliki} onChange={(e) => editField('kendaraanDimiliki', e.target.value)} className="w-full bg-stone-50 border border-stone-200 rounded-lg p-2 text-xs" />
                              ) : (
                                <p className="text-xs text-stone-800">{editedRecord.kendaraanDimiliki || '-'}</p>
                              )}
                            </div>
                            <div className="md:col-span-2 space-y-2 border-t border-stone-100 pt-3">
                              <label className="text-xs font-bold text-stone-600 block">Kondisi Medis</label>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-1">
                                  <label className="text-[10px] text-stone-500 font-bold uppercase block">Pernah Sakit Keras / Lama?</label>
                                  <p className="text-xs font-medium text-stone-800">{editedRecord.pernahSakitKeras === 'Ya' ? `Ya (${editedRecord.detailSakitKeras})` : 'Tidak'}</p>
                                </div>
                                <div className="space-y-1">
                                  <label className="text-[10px] text-stone-500 font-bold uppercase block">Kesehatan Keluarga Baik?</label>
                                  <p className="text-xs font-medium text-stone-800">{editedRecord.kesehatanKeluargaBaik === 'Tidak' ? `Tidak (${editedRecord.detailKesehatanKeluarga})` : 'Ya'}</p>
                                </div>
                                <div className="space-y-1 md:col-span-2">
                                  <label className="text-[10px] text-stone-500 font-bold uppercase block">Alamat Media Sosial</label>
                                  <p className="text-xs font-semibold text-brand-700 underline">{editedRecord.alamatMediaSosial || '-'}</p>
                                </div>
                                <div className="space-y-1">
                                  <label className="text-[10px] text-stone-500 font-bold uppercase block">Sumber Info Lowongan</label>
                                  <p className="text-xs font-medium text-stone-800">{editedRecord.sumberInfoLowongan || 'Belum tercatat'}</p>
                                </div>
                                <div className="space-y-1">
                                  <label className="text-[10px] text-stone-500 font-bold uppercase block">Keterangan Sumber</label>
                                  <p className="text-xs font-medium text-stone-800">{editedRecord.keteranganSumber || '-'}</p>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Step 8: Referensi Darurat */}
                      {activeDetailTab === 8 && (
                        <div className="space-y-6">
                          <h3 className="text-base font-bold text-brand-700 border-b border-stone-100 pb-2">8. Referensi</h3>

                          <div className="space-y-4">
                            <h4 className="text-xs font-bold text-stone-500 uppercase tracking-wide">3 Kontak Darurat Terkait (Wajib)</h4>
                            <div className="space-y-3">
                              {(editedRecord.referensiKontak || []).map((co, idx) => (
                                <div key={idx} className="p-3 bg-stone-50 rounded-xl border border-stone-200 flex items-center space-x-3">
                                  <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-2">
                                    <input type="text" placeholder="Nama Lengkap" disabled={!isEditing} value={co.nama} onChange={(e) => handleEditNested('referensiKontak', idx, 'nama', e.target.value)} className="bg-white border text-xs p-1.5 rounded-lg" />
                                    <input type="text" placeholder="Hubungan" disabled={!isEditing} value={co.hubungan} onChange={(e) => handleEditNested('referensiKontak', idx, 'hubungan', e.target.value)} className="bg-white border text-xs p-1.5 rounded-lg" />
                                    <input type="text" placeholder="Nomor HP" disabled={!isEditing} value={co.telp} onChange={(e) => handleEditNested('referensiKontak', idx, 'telp', e.target.value)} className="bg-white border text-xs p-1.5 rounded-lg" />
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="pt-4 border-t border-editorial-border flex flex-col items-end">
                            <span className="text-xs text-stone-500">Mengesahkan Pernyataan Diatas Sebenar-benarnya:</span>
                            <span className="text-[10px] text-stone-400 mt-1">Dibuat di: {editedRecord.kotaTgl}</span>
                            <span className="text-sm font-bold text-stone-900 mt-4">{editedRecord.namaTerang}</span>
                            <span className="text-[10px] text-stone-500 italic mt-0.5">(Tandatangan Digital Pelamar)</span>
                          </div>
                        </div>
                      )}

                      {/* Save Changes button explicitly */}
                      {isEditing && (
                        <div className="flex justify-end pt-4 border-t border-stone-100">
                          <button
                            onClick={handleSaveEditedForm}
                            disabled={saving}
                            className="bg-green-600 hover:bg-green-700 text-white font-bold text-xs rounded-xl px-5 py-3 transition-all cursor-pointer flex items-center space-x-1.5"
                          >
                            {saving ? (
                              <>
                                <RefreshCw className="h-4 w-4 animate-spin" />
                                <span>Menyimpan ke Sheets...</span>
                              </>
                            ) : (
                              <>
                                <Check className="h-4 w-4" />
                                <span>Simpan Perubahan</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="p-12 text-center text-stone-500">Menghubungkan visual data...</div>
                  )}
                </div>
              </div>

              {/* Right sidebar: Actions details */}
              <div className="space-y-6">
                {/* Recruitment Status card workflow */}
                <div className="bg-white p-5 rounded-2xl border border-editorial-border shadow-sm space-y-4 berkas-stripe">
                  <h4 className="text-xs font-bold text-stone-500 uppercase tracking-widest leading-none">Status Rekrutmen</h4>

                  {selectedCandidate && (
                    <div className="space-y-4">
                      {/* Active Status Badge */}
                      <div className="flex items-center space-x-2">
                        <span className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold ${STATUS_BADGE_CLASS[selectedCandidate.status]}`}>
                          {STATUS_LABELS[selectedCandidate.status]}
                        </span>
                      </div>

                      {/* Ekspor ke BANK DATA KARYAWAN block (visible when status is Accepted) */}
                      {selectedCandidate.status === 'Accepted' && (() => {
                        const exportedInfo = exportedKaryawanMap[selectedCandidate.id];
                        return (
                          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-editorial-green">
                                Bank Data Karyawan
                              </span>
                              {exportedInfo && (
                                <span className="text-[10px] font-bold text-editorial-green">
                                  No. {exportedInfo.no} · Baris {exportedInfo.rowNumber}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-stone-600 leading-relaxed">
                              {exportedInfo
                                ? `Sudah terkirim ke ${exportedInfo.sheetTab}. Anda tetap dapat membuka resume untuk melihat atau menyalin baris.`
                                : 'Lengkapi data karyawan yang belum ada di aplikasi lalu kirim langsung ke sheet BANK DATA KARYAWAN.'}
                            </p>
                            <button
                              type="button"
                              onClick={() => setExportKaryawanTarget(selectedCandidate)}
                              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg bg-editorial-green hover:bg-emerald-800 text-white text-xs font-bold transition-colors cursor-pointer"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>{exportedInfo ? 'Lihat Resume / Ekspor Lagi' : 'Ekspor ke Data Karyawan'}</span>
                            </button>
                          </div>
                        );
                      })()}

                      {/* Alasan Tidak Lolos box (visible when status is Rejected) */}
                      {selectedCandidate.status === 'Rejected' && (
                        <div className="bg-red-50/60 border border-red-200/80 rounded-xl p-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-editorial-red">
                              Alasan Tidak Lolos
                            </span>
                            <button
                              type="button"
                              onClick={() => openEditRejectNoteModal(selectedCandidate)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-700 hover:text-brand-800 hover:underline cursor-pointer"
                            >
                              <Edit2 className="h-3 w-3" />
                              <span>{selectedCandidate.alasanTidakLolos ? 'Ubah' : 'Tambah'}</span>
                            </button>
                          </div>
                          {selectedCandidate.alasanTidakLolos ? (
                            <p className="text-xs text-stone-800 whitespace-pre-wrap leading-relaxed">
                              {selectedCandidate.alasanTidakLolos}
                            </p>
                          ) : (
                            <p className="text-[11px] text-stone-500 italic">
                              Belum ada catatan alasan tidak lolos.
                            </p>
                          )}
                        </div>
                      )}

                      {/* Manage status select box */}
                      <div className="space-y-1.5 pt-2 border-t border-stone-100">
                        <label htmlFor="dt-ubah-tahapan" className="text-[10px] font-bold uppercase text-stone-500">Ubah Tahapan Pelamar</label>
                        <select
                          id="dt-ubah-tahapan"
                          value={selectedCandidate.status}
                          onChange={(e) => handleStatusChange(selectedCandidate.id, e.target.value as ApplicationStatus)}
                          className="w-full bg-stone-50 border border-editorial-border focus:border-brand-700 rounded-lg p-2.5 text-xs font-medium cursor-pointer"
                        >
                          <option value="Pending">Belum Direview (Pending)</option>
                          <option value="Reviewed">Sedang Tahap Review (Reviewed)</option>
                          <option value="Interview HR">Wawancara HR (Interview HR)</option>
                          <option value="Interview User">Wawancara User (Interview User)</option>
                          <option value="Accepted">Lolos Seleksi (Accepted)</option>
                          <option value="Rejected">Gugur Seleksi (Rejected)</option>
                        </select>
                        <span className="text-[10px] text-stone-500 block leading-relaxed mt-1">
                          Memilih Gugur Seleksi akan membuka catatan singkat alasan tidak lolos sebelum disimpan ke Google Sheet.
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Meta details card */}
                {selectedCandidate && (
                  <div className="bg-white p-5 rounded-2xl border border-editorial-border shadow-sm space-y-3 berkas-stripe">
                    <h4 className="text-xs font-bold text-stone-500 uppercase tracking-widest leading-none">Berkas Administrasi</h4>
                    <div className="space-y-2 text-xs divide-y divide-stone-100 pt-1">
                      <div className="py-2 flex justify-between items-center gap-2">
                        <span className="text-stone-500">ID Berkas</span>
                        <span className="font-mono font-bold text-[11px] bg-editorial-navy text-white px-2.5 py-1 rounded-md tracking-wide">{selectedCandidate.id}</span>
                      </div>
                      <div className="py-3 flex justify-between">
                        <span className="text-stone-500">Tanggal Pengajuan</span>
                        <span className="text-stone-900 font-semibold">
                          {new Date(selectedCandidate.submissionDate).toLocaleString('id-ID')}
                        </span>
                      </div>
                      <div className="py-3 flex justify-between">
                        <span className="text-stone-500">Terakhir Diupdate</span>
                        <span className="text-stone-900 font-mono">
                          {selectedCandidate.lastUpdated ? new Date(selectedCandidate.lastUpdated).toLocaleString('id-ID') : '-'}
                        </span>
                      </div>
                      <div className="py-3 flex justify-between">
                        <span className="text-stone-500">Posisi Lowongan</span>
                        <span className="text-brand-700 font-bold">{getOfficialPositionName(selectedCandidate.jabatanDituju) || '-'}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
            )}
          </div>
        )}
      </main>

      {/* ⌘K command palette */}
      <CommandPalette
        open={isPaletteOpen}
        onClose={() => setIsPaletteOpen(false)}
        applicants={candidates}
        onSelectApplicant={(id) => { setViewMode('list'); setSelectedId(id); }}
        onSwitchTab={(tab) => { setViewMode(tab); setSelectedId(null); }}
        onRefresh={() => fetchApplicants()}
      />

      {/* Rejection reason note modal */}
      <AdminModal
        open={rejectModalState !== null}
        onClose={() => { if (!rejectSubmitting) setRejectModalState(null); }}
        title={rejectModalState?.mode === 'edit-note' ? 'Ubah Catatan Gugur Seleksi' : 'Catatan Gugur Seleksi'}
        subtitle={
          rejectModalState?.mode === 'bulk'
            ? `${rejectModalState.targetIds.length} berkas pelamar akan ditandai Gugur Seleksi`
            : [rejectModalState?.candidateName, rejectModalState?.position].filter(Boolean).join(' · ')
        }
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={rejectSubmitting}
              onClick={() => setRejectModalState(null)}
              className="px-4 py-2 min-h-[40px] rounded-xl border border-editorial-border text-xs font-bold text-stone-600 hover:bg-stone-100 transition-colors cursor-pointer disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              form="reject-reason-form"
              disabled={rejectSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl bg-editorial-red hover:bg-red-800 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              {rejectSubmitting ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>{rejectModalState?.mode === 'edit-note' ? 'Simpan Catatan' : 'Simpan Gugur Seleksi'}</span>
                </>
              )}
            </button>
          </div>
        }
      >
        <form id="reject-reason-form" onSubmit={handleConfirmRejectModal} className="space-y-4">
          <div className="space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 block">
              Pilih Cepat (Opsional)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {REJECTION_REASON_PRESETS.map((preset) => {
                const currentNote = rejectModalState?.note || '';
                const selected = currentNote.toLowerCase().includes(preset.toLowerCase());
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setRejectModalState((prev) => {
                        if (!prev) return prev;
                        const trimmed = prev.note.trim();
                        if (!trimmed) return { ...prev, note: preset };
                        if (trimmed.toLowerCase().includes(preset.toLowerCase())) return prev;
                        const combined = `${trimmed}, ${preset}`.slice(0, 500);
                        return { ...prev, note: combined };
                      });
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-red-50 text-editorial-red border-red-300'
                        : 'bg-stone-50 text-stone-700 border-editorial-border hover:bg-stone-100'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="reject-note-input" className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                Catatan Alasan Tidak Lolos
              </label>
              <span className="text-[10px] font-mono text-stone-400">
                {(rejectModalState?.note || '').length}/500
              </span>
            </div>
            <textarea
              id="reject-note-input"
              rows={3}
              maxLength={500}
              value={rejectModalState?.note || ''}
              onChange={(e) =>
                setRejectModalState((prev) => (prev ? { ...prev, note: e.target.value } : prev))
              }
              placeholder="Tulis catatan kecil mengapa kandidat tidak lolos seleksi (opsional, catatan internal HR)..."
              className="w-full bg-stone-50 border border-editorial-border focus:border-brand-700 rounded-xl p-3 text-xs text-stone-900 placeholder:text-stone-400 outline-none resize-y"
            />
            <p className="text-[11px] text-stone-500 leading-relaxed">
              Catatan tersimpan di kolom Google Sheet pelamar dan hanya tampil di panel admin HR.
            </p>
          </div>
        </form>
      </AdminModal>

      {/* Export Accepted Candidate → BANK DATA KARYAWAN */}
      <KaryawanExportModal
        open={exportKaryawanTarget !== null}
        applicant={exportKaryawanTarget}
        officialPosition={exportKaryawanTarget ? getOfficialPositionName(exportKaryawanTarget.jabatanDituju) : ''}
        onClose={() => setExportKaryawanTarget(null)}
        onExported={(id, info) => {
          setExportedKaryawanMap((prev) => ({ ...prev, [id]: info }));
        }}
      />

      {/* Destructive confirm (non-blocking, replaces native confirm) */}
      <ConfirmDialog
        open={confirmState !== null}
        title={confirmState?.title ?? ''}
        body={confirmState?.body ?? ''}
        confirmLabel={confirmState?.confirmLabel ?? 'Hapus'}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => confirmState?.onConfirm()}
      />
    </div>
  );
};