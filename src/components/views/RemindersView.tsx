import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Circle,
  Pencil,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  REMINDER_CATEGORIES,
  REMINDER_REPEAT_OPTIONS,
  deliverBrowserNotification,
  formatReminderIst,
  formatRepeatLabel,
  getBlockedNotificationInstructions,
  getDefaultFutureIstParts,
  getNotificationPermissionState,
  getNowIstParts,
  getReminderBucket,
  parseIstDateTimeToIso,
  requestNotificationPermission,
  type BrowserNotificationSupportState,
} from '../../lib/reminders';
import type { ReminderCategory, ReminderRepeat, StudyReminder } from '../../types/app';

export const RemindersView: React.FC = () => {
  const {
    user,
    reminders,
    remindersLoading,
    remindersError,
    reminderDraft,
    setReminderDraft,
    saveReminder,
    removeReminder,
    toggleReminderCompleted,
    toggleReminderEnabled,
    openAuthModal,
    setActiveNav,
    showToast,
  } = useApp();

  const safeReminders = useMemo(
    () => (Array.isArray(reminders) ? reminders : []),
    [reminders]
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ReminderCategory>('Study Session');
  const [dateKey, setDateKey] = useState(() => getDefaultFutureIstParts(30).dateKey);
  const [timeKey, setTimeKey] = useState(() => getDefaultFutureIstParts(30).timeKey);
  const [repeat, setRepeat] = useState<ReminderRepeat>('none');
  const [customIntervalDays, setCustomIntervalDays] = useState(3);
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingNotif, setTestingNotif] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [permState, setPermState] = useState<BrowserNotificationSupportState>(() =>
    getNotificationPermissionState()
  );

  const resetForm = (prefillTime?: string, prefillTitle?: string) => {
    const def = getDefaultFutureIstParts(30);
    setEditingId(null);
    setTitle(prefillTitle || '');
    setDescription('');
    setCategory('Study Session');
    setDateKey(def.dateKey);
    if (prefillTime && /^\d{2}:\d{2}$/.test(prefillTime)) {
      const candidateIso = parseIstDateTimeToIso(def.dateKey, prefillTime);
      if (candidateIso && new Date(candidateIso).getTime() > Date.now()) {
        setTimeKey(prefillTime);
      } else {
        const tomorrowParts = getNowIstParts(new Date(Date.now() + 24 * 60 * 60 * 1000));
        setDateKey(tomorrowParts.dateKey);
        setTimeKey(prefillTime);
      }
    } else {
      setTimeKey(def.timeKey);
    }
    setRepeat('none');
    setCustomIntervalDays(3);
    setEnabled(true);
    setFormError(null);
    setFormSuccess(null);
  };

  const loadIntoForm = (r: StudyReminder) => {
    setEditingId(r.id);
    setTitle(r.title);
    setDescription(r.description || '');
    setCategory(r.category);
    setDateKey(r.dateKey || getDefaultFutureIstParts(30).dateKey);
    setTimeKey(r.timeKey || '18:00');
    setRepeat(r.repeat || 'none');
    setCustomIntervalDays(r.customIntervalDays || 3);
    setEnabled(Boolean(r.enabled));
    setFormError(null);
    setFormSuccess(null);
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Consume optional navigation draft passed from Study Planner ("Set Reminder" / "Edit")
  useEffect(() => {
    if (!reminderDraft) return;
    if (reminderDraft.editId) {
      const match = safeReminders.find((r) => r.id === reminderDraft.editId);
      if (match) {
        loadIntoForm(match);
      } else {
        resetForm(reminderDraft.timeKey, reminderDraft.title);
        setFormOpen(true);
      }
    } else if (reminderDraft.openForm) {
      resetForm(reminderDraft.timeKey, reminderDraft.title);
      setFormOpen(true);
    }
    setReminderDraft(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminderDraft]);

  const sections = useMemo(() => {
    const now = Date.now();
    const todayIstKey = getNowIstParts(new Date(now)).dateKey;

    const today: StudyReminder[] = [];
    const upcoming: StudyReminder[] = [];
    const overdue: StudyReminder[] = [];
    const completed: StudyReminder[] = [];

    for (const r of safeReminders) {
      const bucket = getReminderBucket(r, now);
      if (bucket === 'completed') {
        completed.push(r);
      } else if (bucket === 'overdue') {
        overdue.push(r);
      } else if (r.dateKey === todayIstKey) {
        today.push(r);
      } else {
        upcoming.push(r);
      }
    }

    today.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
    upcoming.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
    overdue.sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt));
    completed.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    return { today, upcoming, overdue, completed };
  }, [safeReminders]);

  const handleRequestPermission = async () => {
    const res = await requestNotificationPermission();
    setPermState(res);
    if (res === 'granted') {
      showToast('Browser notifications enabled.');
    } else if (res === 'denied') {
      setFormError(getBlockedNotificationInstructions());
    } else if (res === 'unsupported') {
      showToast('Browser notifications are not supported on this device.');
    }
  };

  const handleTestNotification = async () => {
    setTestingNotif(true);
    setFormError(null);
    try {
      let current = getNotificationPermissionState();
      if (current === 'default') {
        current = await requestNotificationPermission();
        setPermState(current);
      }
      const res = await deliverBrowserNotification({
        title: 'AI StudyMate Test Notification',
        body: 'Notifications are active. Study reminders fire here while AI StudyMate is open.',
        tag: `studymate-test-${Date.now()}`,
      });
      if (res.delivered) {
        showToast(
          res.via === 'sw'
            ? 'Test notification delivered via Service Worker.'
            : 'Test notification delivered via Notifications API.'
        );
      } else if (res.via === 'unsupported') {
        showToast('Browser notifications are not supported on this device.');
      } else {
        setFormError(getBlockedNotificationInstructions());
      }
    } finally {
      setTestingNotif(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError('Please enter a reminder title.');
      return;
    }
    const iso = parseIstDateTimeToIso(dateKey, timeKey);
    if (!iso) {
      setFormError('Please select a valid date and time.');
      return;
    }
    if (new Date(iso).getTime() <= Date.now()) {
      setFormError('Please choose a future date and time (Asia/Kolkata IST).');
      return;
    }

    const interval =
      repeat === 'custom'
        ? Math.max(1, Math.min(365, Math.round(Number(customIntervalDays) || 1)))
        : undefined;

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const existing = editingId ? safeReminders.find((r) => r.id === editingId) : undefined;
      const reminder: StudyReminder = {
        id: editingId || `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle.slice(0, 120),
        description: description.trim().slice(0, 600),
        category,
        scheduledAt: iso,
        dateKey,
        timeKey,
        repeat,
        ...(repeat === 'custom' ? { customIntervalDays: interval } : {}),
        enabled,
        completed: false,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      await saveReminder(reminder, !existing);
      setFormSuccess(
        existing
          ? `Updated "${reminder.title}" (${user ? 'Firestore' : 'Local storage'}).`
          : `Saved "${reminder.title}" for ${formatReminderIst(iso)} (${user ? 'Firestore' : 'Local storage'}).`
      );
      setEditingId(null);
      setTitle('');
      setDescription('');
      const nextDefault = getDefaultFutureIstParts(30);
      setDateKey(nextDefault.dateKey);
      setTimeKey(nextDefault.timeKey);
      setRepeat('none');
      setCustomIntervalDays(3);
      setEnabled(true);

      if (permState === 'default') {
        const nextPerm = await requestNotificationPermission();
        setPermState(nextPerm);
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save reminder right now. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setFormError(null);
    setFormSuccess(null);
    try {
      await removeReminder(id);
      setConfirmDeleteId(null);
      if (editingId === id) {
        resetForm();
        setFormOpen(false);
      }
      setFormSuccess('Reminder deleted.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to delete reminder.');
    }
  };

  const renderSection = (
    heading: string,
    items: StudyReminder[],
    accent: 'green' | 'red' | 'slate',
    emptyText: string
  ) => (
    <section className="rounded-2xl border border-[#0F5132]/15 bg-[#F8F6F0] p-5 dark:border-slate-700/70 dark:bg-[#182235]">
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#0F5132]/10 pb-2.5 dark:border-slate-700/60">
        <h2
          className={`font-display text-base font-bold ${
            accent === 'red'
              ? 'text-[#E34234]'
              : accent === 'green'
                ? 'text-[#0F5132] dark:text-emerald-300'
                : 'text-slate-700 dark:text-slate-200'
          }`}
        >
          {heading}
        </h2>
        <span
          className={`font-mono text-xs font-semibold tabular-nums ${
            accent === 'red'
              ? 'text-[#E34234]'
              : accent === 'green'
                ? 'text-[#0F5132] dark:text-emerald-300'
                : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {items.length}
        </span>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-slate-600 dark:text-slate-400">{emptyText}</p>
      ) : (
        <ul className="divide-y divide-[#0F5132]/10 rounded-xl border border-[#0F5132]/12 bg-white dark:divide-slate-700/60 dark:border-slate-700/70 dark:bg-[#131B2A]">
          {items.map((r) => (
            <li key={r.id} className="p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <button
                  type="button"
                  onClick={() => void toggleReminderCompleted(r.id)}
                  className="flex min-w-0 flex-1 items-start gap-3 text-left"
                  aria-label={r.completed ? 'Reopen reminder' : 'Mark as completed'}
                >
                  {r.completed ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0F5132] dark:text-emerald-400" />
                  ) : (
                    <Circle
                      className={`mt-0.5 h-5 w-5 shrink-0 ${
                        accent === 'red'
                          ? 'text-[#E34234]'
                          : 'text-[#0F5132]/40 hover:text-[#0F5132] dark:text-slate-500'
                      }`}
                    />
                  )}
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-semibold ${
                        r.completed
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : !r.enabled
                            ? 'text-slate-500 dark:text-slate-400'
                            : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {r.title}
                    </p>
                    {r.description && (
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {r.description}
                      </p>
                    )}
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                      <span className="font-medium text-[#0F5132] dark:text-emerald-300">
                        {r.category}
                      </span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        {formatReminderIst(r.scheduledAt)}
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Repeat className="h-3 w-3" />
                        {formatRepeatLabel(r.repeat, r.customIntervalDays)}
                      </span>
                      {!r.enabled && !r.completed && (
                        <>
                          <span>·</span>
                          <span className="font-semibold text-[#E34234]">Disabled</span>
                        </>
                      )}
                    </p>
                  </div>
                </button>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-8 sm:pl-0">
                  <button
                    type="button"
                    onClick={() => void toggleReminderCompleted(r.id)}
                    className="rounded-lg border border-[#0F5132]/20 bg-[#F8F6F0] px-2.5 py-1.5 text-[11px] font-semibold text-[#0F5132] hover:bg-[#0F5132] hover:text-white dark:border-slate-700 dark:bg-slate-800 dark:text-emerald-300 dark:hover:bg-emerald-700 dark:hover:text-white"
                  >
                    {r.completed ? 'Reopen' : 'Complete'}
                  </button>
                  {!r.completed && (
                    <button
                      type="button"
                      onClick={() => void toggleReminderEnabled(r.id)}
                      aria-label={r.enabled ? 'Disable reminder' : 'Enable reminder'}
                      title={r.enabled ? 'Disable reminder' : 'Enable reminder'}
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {r.enabled ? (
                        <Bell className="h-3.5 w-3.5 text-[#0F5132] dark:text-emerald-400" />
                      ) : (
                        <BellOff className="h-3.5 w-3.5 text-[#E34234]" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => loadIntoForm(r)}
                    aria-label="Edit reminder"
                    title="Edit reminder"
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-[#0F5132]/40 hover:text-[#0F5132] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDeleteId((prev) => (prev === r.id ? null : r.id))
                    }
                    aria-label="Delete reminder"
                    title="Delete reminder"
                    className="rounded-lg border border-[#E34234]/25 bg-white p-1.5 text-[#E34234] hover:bg-[#E34234]/10 dark:border-[#E34234]/40 dark:bg-slate-800"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {confirmDeleteId === r.id && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E34234]/30 bg-[#E34234]/10 px-3.5 py-2.5 text-xs text-slate-900 dark:text-red-100">
                  <span>Delete &ldquo;{r.title}&rdquo; permanently?</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-lg px-2.5 py-1 font-medium text-slate-700 hover:bg-white/70 dark:text-slate-200"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(r.id)}
                      className="rounded-lg bg-[#E34234] px-3 py-1 font-semibold text-white hover:opacity-90"
                    >
                      Confirm Delete
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-[#0F5132]/20 bg-[#F8F6F0] p-5 sm:p-6 dark:border-slate-700/70 dark:bg-[#182235]">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#0F5132] dark:text-emerald-400">
              Asia/Kolkata (IST) · {user ? 'Synced to Firestore' : 'Local Storage'}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F5132] sm:text-3xl dark:text-white">
              Manage Reminders
            </h1>
            <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
              Create, schedule, repeat, and track your study reminders across Today, Upcoming, Overdue, and Completed lists.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveNav('planner')}
              className="rounded-xl border border-[#0F5132]/25 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0F5132] hover:bg-[#0F5132]/5 dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-200 whitespace-nowrap"
            >
              Back to Planner
            </button>
            <button
              type="button"
              onClick={() => {
                if (formOpen && !editingId) {
                  setFormOpen(false);
                } else {
                  resetForm();
                  setFormOpen(true);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F5132] px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95 whitespace-nowrap"
            >
              {formOpen && !editingId ? (
                <>
                  <X className="h-4 w-4" />
                  Close Form
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  Create New Reminder
                </>
              )}
            </button>
          </div>
        </div>

        {/* Summary Counters */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "Today's", count: sections.today.length, color: 'text-[#0F5132] dark:text-emerald-300' },
            { label: 'Upcoming', count: sections.upcoming.length, color: 'text-[#0F5132] dark:text-emerald-300' },
            { label: 'Overdue', count: sections.overdue.length, color: 'text-[#E34234]' },
            { label: 'Completed', count: sections.completed.length, color: 'text-slate-700 dark:text-slate-300' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-[#0F5132]/12 bg-white px-4 py-3 dark:border-slate-700/60 dark:bg-[#131B2A]"
            >
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {stat.label}
              </p>
              <p className={`mt-0.5 font-mono text-2xl font-bold tabular-nums ${stat.color}`}>
                {stat.count}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Browser Notification Permission Bar */}
      <div
        className={`rounded-2xl border px-5 py-4 text-xs ${
          permState === 'granted'
            ? 'border-[#0F5132]/25 bg-[#F8F6F0] text-[#0F5132] dark:border-emerald-900/60 dark:bg-emerald-950/25 dark:text-emerald-200'
            : permState === 'denied'
              ? 'border-[#E34234]/35 bg-[#E34234]/10 text-[#E34234] dark:text-red-200'
              : 'border-amber-300 bg-[#F8F6F0] text-slate-800 dark:border-amber-900/60 dark:bg-amber-950/25 dark:text-amber-200'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            {permState === 'granted' ? (
              <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-[#0F5132] dark:text-emerald-400" />
            ) : permState === 'denied' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E34234]" />
            ) : (
              <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[#0F5132] dark:text-amber-300" />
            )}
            <div className="min-w-0">
              <p className="font-semibold">
                {permState === 'granted'
                  ? 'Browser notifications enabled'
                  : permState === 'denied'
                    ? 'Browser notifications are blocked'
                    : permState === 'unsupported'
                      ? 'Browser notifications not supported on this device'
                      : 'Enable browser notifications for live alerts'}
              </p>
              <p className="mt-0.5 text-slate-700 dark:text-slate-300">
                {permState === 'denied'
                  ? getBlockedNotificationInstructions()
                  : 'Reminders notify via the Service Worker & Notifications API while AI StudyMate is open. For closed-browser alarms, export an .ics file from Study Planner.'}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {permState === 'default' && (
              <button
                type="button"
                onClick={() => void handleRequestPermission()}
                className="rounded-xl bg-[#0F5132] px-3.5 py-2 font-semibold text-white hover:opacity-95"
              >
                Enable Notifications
              </button>
            )}
            {permState === 'granted' && (
              <button
                type="button"
                disabled={testingNotif}
                onClick={() => void handleTestNotification()}
                className="rounded-xl border border-[#0F5132]/30 bg-white px-3.5 py-2 font-semibold text-[#0F5132] hover:bg-[#0F5132] hover:text-white disabled:opacity-50 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-300"
              >
                {testingNotif ? 'Sending…' : 'Send Test Notification'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Inline Create / Edit Reminder Form */}
      {formOpen && (
        <section className="rounded-2xl border-2 border-[#0F5132]/30 bg-[#F8F6F0] p-5 sm:p-6 dark:border-emerald-700/50 dark:bg-[#182235]">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#0F5132] dark:text-white">
              {editingId ? 'Edit Reminder' : 'Create New Reminder'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
              aria-label="Close reminder form"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-white dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-[1.4fr_1fr]">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Reminder Title *
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Revise Differential Equations"
                  className="w-full rounded-xl border border-[#0F5132]/20 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F5132] dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ReminderCategory)}
                  className="w-full rounded-xl border border-[#0F5132]/20 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#0F5132] dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
                >
                  {REMINDER_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Description (Optional)
              </label>
              <textarea
                rows={2}
                maxLength={600}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Notes, chapters, or study targets for this reminder…"
                className="w-full resize-none rounded-xl border border-[#0F5132]/20 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#0F5132] dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Date (IST) *
                </label>
                <input
                  type="date"
                  value={dateKey}
                  onChange={(e) => setDateKey(e.target.value)}
                  className="w-full rounded-xl border border-[#0F5132]/20 bg-white px-3.5 py-2.5 text-xs text-slate-900 outline-none focus:border-[#0F5132] dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Time (Asia/Kolkata) *
                </label>
                <input
                  type="time"
                  value={timeKey}
                  onChange={(e) => setTimeKey(e.target.value)}
                  className="w-full rounded-xl border border-[#0F5132]/20 bg-white px-3.5 py-2.5 text-xs text-slate-900 outline-none focus:border-[#0F5132] dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Repeat
                </label>
                <select
                  value={repeat}
                  onChange={(e) => setRepeat(e.target.value as ReminderRepeat)}
                  className="w-full rounded-xl border border-[#0F5132]/20 bg-white px-3.5 py-2.5 text-xs text-slate-900 outline-none focus:border-[#0F5132] dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
                >
                  {REMINDER_REPEAT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {repeat === 'custom' && (
              <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <span>Repeat every</span>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={customIntervalDays}
                  onChange={(e) => setCustomIntervalDays(Number(e.target.value))}
                  className="w-20 rounded-lg border border-[#0F5132]/20 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
                />
                <span>day(s)</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#0F5132]"
                />
                Enable reminder notifications
              </label>
              <div className="flex items-center gap-2">
                {!user && (
                  <button
                    type="button"
                    onClick={() => openAuthModal('Sign in to sync your study reminders to Firestore.')}
                    className="text-xs font-semibold text-[#0F5132] hover:underline dark:text-emerald-400"
                  >
                    Sign in to sync
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setFormOpen(false);
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F5132] px-5 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {saving ? 'Saving…' : editingId ? 'Update Reminder' : 'Save Reminder'}
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* Status & Error Messages */}
      {remindersError && (
        <div className="rounded-xl border border-[#E34234]/40 bg-[#E34234]/10 px-4 py-3 text-xs font-medium text-[#E34234] dark:text-red-200">
          {remindersError}
        </div>
      )}
      {formError && (
        <div className="rounded-xl border border-[#E34234]/40 bg-[#E34234]/10 px-4 py-3 text-xs font-medium text-[#E34234] dark:text-red-200">
          {formError}
        </div>
      )}
      {formSuccess && (
        <div className="rounded-xl border border-[#0F5132]/30 bg-[#0F5132]/10 px-4 py-3 text-xs font-medium text-[#0F5132] dark:border-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-200">
          {formSuccess}
        </div>
      )}

      {/* Loading / Empty / Four Sections */}
      {remindersLoading ? (
        <div className="rounded-2xl border border-[#0F5132]/15 bg-[#F8F6F0] px-6 py-14 text-center dark:border-slate-700/70 dark:bg-[#182235]">
          <CalendarClock className="mx-auto h-8 w-8 text-[#0F5132] dark:text-emerald-400" />
          <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
            Loading your reminders…
          </p>
        </div>
      ) : safeReminders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#0F5132]/30 bg-[#F8F6F0] px-6 py-16 text-center dark:border-slate-700 dark:bg-[#182235]">
          <Bell className="mx-auto h-10 w-10 text-[#0F5132]/50 dark:text-slate-500" />
          <h2 className="mt-3 font-display text-lg font-bold text-[#0F5132] dark:text-white">
            No reminders yet. Create your first study reminder!
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-600 dark:text-slate-400">
            Schedule study sessions, exam countdowns, revisions, or daily quiz alerts in Asia/Kolkata (IST) time.
          </p>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setFormOpen(true);
            }}
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#0F5132] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95"
          >
            <Plus className="h-4 w-4" />
            Create New Reminder
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {renderSection(
            "Today's Reminders",
            sections.today,
            'green',
            'No remaining reminders scheduled for today in IST.'
          )}
          {renderSection(
            'Upcoming Reminders',
            sections.upcoming,
            'green',
            'No upcoming reminders scheduled for future dates.'
          )}
          {renderSection(
            'Overdue Reminders',
            sections.overdue,
            'red',
            'No overdue reminders — you are on track.'
          )}
          {renderSection(
            'Completed Reminders',
            sections.completed,
            'slate',
            'Completed reminders will appear here.'
          )}
        </div>
      )}
    </div>
  );
};
