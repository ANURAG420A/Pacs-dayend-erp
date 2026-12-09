import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  Edit3,
  KeyRound,
  LogOut,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { ADMIN_EMAIL, auth, googleProvider } from '@/src/firebase';
import { useLang } from '@/src/i18n/LanguageContext';
import {
  deleteAdminSubscription,
  fetchAdminSubscriptions,
  getTodayIsoIst,
  isSubscriptionRecordActive,
  toggleAdminSubscriptionActive,
  upsertAdminSubscription,
  type SubscriptionEntry,
} from '@/src/utils/subscription';

interface SubscriptionAdminViewProps {
  onBack?: () => void;
}

export function SubscriptionAdminView({ onBack }: SubscriptionAdminViewProps) {
  const { t, lang, setLang } = useLang();

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [entries, setEntries] = useState<SubscriptionEntry[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [searchText, setSearchText] = useState('');

  // Form state
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [pacsName, setPacsName] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [notes, setNotes] = useState('');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const isAuthorizedAdmin =
    Boolean(user) &&
    user?.emailVerified === true &&
    user?.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();

  const loadList = useCallback(async () => {
    if (!isAuthorizedAdmin) return;
    setLoadingList(true);
    setFeedback(null);
    try {
      const list = await fetchAdminSubscriptions();
      setEntries(list);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : t.admin.loadFailed,
      });
    } finally {
      setLoadingList(false);
    }
  }, [isAuthorizedAdmin, t.admin.loadFailed]);

  useEffect(() => {
    if (authReady && isAuthorizedAdmin) {
      void loadList();
    }
  }, [authReady, isAuthorizedAdmin, loadList]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : t.admin.signInFailed);
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOut(auth);
    setEntries([]);
    setEditingKey(null);
  };

  const resetForm = () => {
    setEditingKey(null);
    setUsername('');
    setPacsName('');
    setExpiresAt('');
    setNotes('');
    setActive(true);
  };

  const handleEdit = (entry: SubscriptionEntry) => {
    setEditingKey(entry.usernameKey);
    setUsername(entry.username);
    setPacsName(entry.pacsName);
    setExpiresAt(entry.expiresAt);
    setNotes(entry.notes);
    setActive(entry.active);
    setFeedback(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !isAuthorizedAdmin) return;
    setFeedback(null);
    setSaving(true);
    try {
      await upsertAdminSubscription({
        username,
        active,
        expiresAt,
        pacsName,
        notes,
        adminUid: user.uid,
        isExisting: editingKey !== null,
      });
      setFeedback({
        kind: 'ok',
        text: editingKey ? t.admin.updatedMsg : t.admin.createdMsg,
      });
      resetForm();
      await loadList();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : t.admin.saveFailed,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (entry: SubscriptionEntry) => {
    setBusyKey(entry.usernameKey);
    setFeedback(null);
    try {
      await toggleAdminSubscriptionActive(entry.usernameKey, !entry.active);
      setEntries((prev) =>
        prev.map((row) =>
          row.usernameKey === entry.usernameKey ? { ...row, active: !entry.active } : row,
        ),
      );
      setFeedback({
        kind: 'ok',
        text: !entry.active ? t.admin.enabledMsg : t.admin.pausedMsg,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : t.admin.saveFailed,
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (usernameKey: string) => {
    setBusyKey(usernameKey);
    setFeedback(null);
    try {
      await deleteAdminSubscription(usernameKey);
      setConfirmDeleteKey(null);
      if (editingKey === usernameKey) resetForm();
      setEntries((prev) => prev.filter((row) => row.usernameKey !== usernameKey));
      setFeedback({ kind: 'ok', text: t.admin.deletedMsg });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : t.admin.saveFailed,
      });
    } finally {
      setBusyKey(null);
    }
  };

  const todayIso = getTodayIsoIst();

  const filteredEntries = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.username.toLowerCase().includes(q) ||
        e.pacsName.toLowerCase().includes(q) ||
        e.notes.toLowerCase().includes(q),
    );
  }, [entries, searchText]);

  const activeCount = useMemo(
    () => entries.filter((e) => isSubscriptionRecordActive(e.active, e.expiresAt, todayIso)).length,
    [entries, todayIso],
  );

  return (
    <div className={onBack ? 'min-h-screen bg-[#101827] text-[#F8FAFC] flex flex-col' : 'space-y-6'}>
      {onBack ? (
        <header className="h-16 border-b border-[#334155] bg-[#1E293B] px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0F172A] border border-[#334155] text-xs font-semibold text-[#F8FAFC] hover:border-[#475569] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t.common.back}</span>
            </button>
            <span className="text-sm font-bold text-[#F8FAFC] truncate">{t.admin.title}</span>
          </div>
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
            className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0F172A] border border-[#334155] text-[#60A5FA] hover:border-[#475569] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {lang === 'en' ? 'हिंदी' : 'English'}
          </button>
        </header>
      ) : null}

      <div className={onBack ? 'flex-1 p-6 max-w-5xl w-full mx-auto space-y-6' : 'max-w-5xl space-y-6'}>
        {!authReady ? (
          <div className="rounded-2xl border border-[#334155] bg-[#1E293B] p-8 text-center text-sm text-[#94A3B8]">
            {t.common.loading}
          </div>
        ) : !user ? (
          <div className="rounded-2xl border border-[#334155] bg-[#1E293B] p-8 max-w-lg mx-auto space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#0F172A] border border-[#334155] flex items-center justify-center">
                <KeyRound className="w-5 h-5 text-[#60A5FA]" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#F8FAFC]">{t.admin.title}</h2>
                <p className="text-xs text-[#94A3B8]">{t.admin.subtitle}</p>
              </div>
            </div>

            <p className="text-sm text-[#94A3B8] leading-relaxed">{t.admin.signInHint}</p>

            {authError ? (
              <div className="rounded-xl border border-[#F87171]/60 bg-[#450A0A] px-4 py-3 text-xs text-[#F8FAFC]">
                {authError}
              </div>
            ) : null}

            <button
              type="button"
              disabled={signingIn}
              onClick={handleGoogleSignIn}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 px-5 py-3 text-sm font-bold text-white transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{signingIn ? t.common.loading : t.admin.signInGoogle}</span>
            </button>
          </div>
        ) : !isAuthorizedAdmin ? (
          <div className="rounded-2xl border border-[#F87171]/50 bg-[#1E293B] p-8 max-w-lg mx-auto space-y-4">
            <div className="flex items-center gap-3 text-[#F87171]">
              <ShieldAlert className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-bold">{t.admin.accessDeniedTitle}</h2>
            </div>
            <p className="text-sm text-[#94A3B8]">
              {t.admin.accessDeniedBody} ({user.email})
            </p>
            <button
              type="button"
              onClick={handleGoogleSignOut}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F172A] border border-[#334155] text-xs font-semibold text-[#F8FAFC] hover:border-[#475569] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{t.admin.signOut}</span>
            </button>
          </div>
        ) : (
          <>
            {/* Admin Header Summary */}
            <div className="rounded-2xl border border-[#334155] bg-[#1E293B] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-[#86EFAC]" />
                  <h2 className="text-lg font-bold text-[#F8FAFC]">{t.admin.title}</h2>
                </div>
                <p className="text-xs text-[#94A3B8] mt-1">
                  {t.admin.signedInAs}: <span className="font-mono-tabular text-[#F8FAFC]">{user.email}</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="px-3.5 py-2 rounded-xl bg-[#0F172A] border border-[#334155] text-xs">
                  <span className="text-[#94A3B8]">{t.admin.activeCount}: </span>
                  <strong className="font-mono-tabular text-[#86EFAC]">
                    {activeCount} / {entries.length}
                  </strong>
                </div>
                <button
                  type="button"
                  onClick={() => void loadList()}
                  disabled={loadingList}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0F172A] border border-[#334155] text-xs font-semibold text-[#60A5FA] hover:border-[#475569] cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
                  <span>{t.common.refresh}</span>
                </button>
                <button
                  type="button"
                  onClick={handleGoogleSignOut}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0F172A] border border-[#334155] text-xs font-semibold text-[#94A3B8] hover:text-[#F8FAFC] cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t.admin.signOut}</span>
                </button>
              </div>
            </div>

            {feedback ? (
              <div
                className={`rounded-xl border px-4 py-3 text-sm font-medium flex items-center gap-2 ${
                  feedback.kind === 'ok'
                    ? 'border-[#86EFAC]/50 bg-[#064E3B] text-[#F8FAFC]'
                    : 'border-[#F87171]/60 bg-[#450A0A] text-[#F8FAFC]'
                }`}
              >
                {feedback.kind === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#86EFAC] shrink-0" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-[#F87171] shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
            ) : null}

            {/* Add / Edit Username Form */}
            <form
              onSubmit={handleSubmit}
              className="rounded-2xl border border-[#334155] bg-[#1E293B] p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#F8FAFC]">
                  {editingKey ? `${t.admin.editTitle}: ${editingKey}` : t.admin.addTitle}
                </h3>
                {editingKey ? (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="text-xs font-semibold text-[#94A3B8] hover:text-[#F8FAFC] cursor-pointer"
                  >
                    {t.common.cancel}
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="admin-username" className="block text-xs font-semibold text-[#94A3B8] mb-1.5">
                    {t.admin.usernameLabel} *
                  </label>
                  <input
                    id="admin-username"
                    type="text"
                    required
                    disabled={editingKey !== null}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. PACS_SEC_01"
                    className="w-full rounded-xl bg-[#0F172A] border border-[#334155] px-3.5 py-2.5 text-sm font-mono-tabular text-[#F8FAFC] disabled:opacity-60 focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div>
                  <label htmlFor="admin-pacs" className="block text-xs font-semibold text-[#94A3B8] mb-1.5">
                    {t.admin.pacsLabel}
                  </label>
                  <input
                    id="admin-pacs"
                    type="text"
                    value={pacsName}
                    onChange={(e) => setPacsName(e.target.value)}
                    placeholder={t.admin.pacsPlaceholder}
                    className="w-full rounded-xl bg-[#0F172A] border border-[#334155] px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div>
                  <label htmlFor="admin-expiry" className="block text-xs font-semibold text-[#94A3B8] mb-1.5">
                    {t.admin.expiryLabel}
                  </label>
                  <input
                    id="admin-expiry"
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="w-full rounded-xl bg-[#0F172A] border border-[#334155] px-3.5 py-2.5 text-sm font-mono-tabular text-[#F8FAFC] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                <div className="md:col-span-2">
                  <label htmlFor="admin-notes" className="block text-xs font-semibold text-[#94A3B8] mb-1.5">
                    {t.admin.notesLabel}
                  </label>
                  <input
                    id="admin-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={t.admin.notesPlaceholder}
                    className="w-full rounded-xl bg-[#0F172A] border border-[#334155] px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <label className="inline-flex items-center gap-2 text-sm text-[#F8FAFC] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={(e) => setActive(e.target.checked)}
                      className="w-4 h-4 rounded border-[#334155] bg-[#0F172A] accent-[#2563EB]"
                    />
                    <span>{t.admin.allowLoginToggle}</span>
                  </label>

                  <button
                    type="submit"
                    disabled={saving || !username.trim()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-sm font-bold text-white transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{saving ? t.common.loading : editingKey ? t.admin.updateBtn : t.admin.addBtn}</span>
                  </button>
                </div>
              </div>
            </form>

            {/* Allowlist Table */}
            <div className="rounded-2xl border border-[#334155] bg-[#1E293B] overflow-hidden">
              <div className="p-5 border-b border-[#334155] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="text-base font-bold text-[#F8FAFC]">{t.admin.listTitle}</h3>
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder={t.admin.searchPlaceholder}
                    className="w-full rounded-xl bg-[#0F172A] border border-[#334155] pl-9 pr-3 py-2 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              {filteredEntries.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#94A3B8]">
                  {loadingList ? t.common.loading : t.admin.emptyList}
                </div>
              ) : (
                <div className="divide-y divide-[#334155]">
                  {filteredEntries.map((entry) => {
                    const effectiveActive = isSubscriptionRecordActive(
                      entry.active,
                      entry.expiresAt,
                      todayIso,
                    );
                    const isExpired =
                      entry.active && Boolean(entry.expiresAt) && todayIso > entry.expiresAt;
                    const rowBusy = busyKey === entry.usernameKey;

                    return (
                      <div
                        key={entry.usernameKey}
                        className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#0F172A]/40 transition-colors"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="font-mono-tabular text-sm font-bold text-[#F8FAFC]">
                              {entry.username}
                            </span>
                            <span
                              className={`text-xs font-semibold px-2 py-0.5 rounded-md border ${
                                effectiveActive
                                  ? 'bg-[#064E3B] border-[#86EFAC]/40 text-[#86EFAC]'
                                  : isExpired
                                    ? 'bg-[#451A03] border-[#FBBF24]/40 text-[#FBBF24]'
                                    : 'bg-[#450A0A] border-[#F87171]/40 text-[#F87171]'
                              }`}
                            >
                              {effectiveActive
                                ? t.admin.statusActive
                                : isExpired
                                  ? t.admin.statusExpired
                                  : t.admin.statusPaused}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#94A3B8]">
                            {entry.pacsName ? <span>{entry.pacsName}</span> : null}
                            <span className="font-mono-tabular">
                              {t.admin.expiryLabel}: {entry.expiresAt || t.admin.noExpiry}
                            </span>
                            {entry.notes ? <span className="truncate max-w-xs">{entry.notes}</span> : null}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={rowBusy}
                            onClick={() => void handleToggleActive(entry)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                              entry.active
                                ? 'bg-[#0F172A] border-[#FBBF24]/40 text-[#FBBF24] hover:border-[#FBBF24]'
                                : 'bg-[#0F172A] border-[#86EFAC]/40 text-[#86EFAC] hover:border-[#86EFAC]'
                            }`}
                          >
                            {entry.active ? (
                              <>
                                <PauseCircle className="w-3.5 h-3.5" />
                                <span>{t.admin.pauseBtn}</span>
                              </>
                            ) : (
                              <>
                                <PlayCircle className="w-3.5 h-3.5" />
                                <span>{t.admin.enableBtn}</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={rowBusy}
                            onClick={() => handleEdit(entry)}
                            aria-label={`Edit ${entry.username}`}
                            className="p-2 rounded-lg bg-[#0F172A] border border-[#334155] text-[#60A5FA] hover:border-[#475569] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          {confirmDeleteKey === entry.usernameKey ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={rowBusy}
                                onClick={() => void handleDelete(entry.usernameKey)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#7F1D1D] text-xs font-bold text-white cursor-pointer"
                              >
                                {t.admin.confirmRemoveBtn}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(null)}
                                className="px-2 py-1.5 rounded-lg bg-[#0F172A] border border-[#334155] text-xs text-[#94A3B8] cursor-pointer"
                              >
                                {t.common.cancel}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={rowBusy}
                              onClick={() => setConfirmDeleteKey(entry.usernameKey)}
                              aria-label={`Delete ${entry.username}`}
                              className="p-2 rounded-lg bg-[#0F172A] border border-[#334155] text-[#F87171] hover:border-[#F87171]/60 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
