import { Download, LogOut, Moon, Smartphone, Sun, Trash2 } from 'lucide-react';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import type { SupportedLanguage, ThemePreference } from '../../types/app';

export const SettingsView: React.FC = () => {
  const {
    user,
    profile,
    theme,
    setTheme,
    preferredLanguage,
    setPreferredLanguage,
    updatePreferences,
    logOut,
    deleteAccount,
  } = useApp();

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [goalMinutes, setGoalMinutes] = useState(profile?.dailyGoalMinutes || 60);
  const [goalXp, setGoalXp] = useState(profile?.dailyGoalXp || 100);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleSaveName = async () => {
    if (!displayName.trim()) return;
    await updatePreferences({ displayName: displayName.trim() });
  };

  const handleDelete = async () => {
    setDeleteError(null);
    try {
      await deleteAccount();
      setConfirmDelete(false);
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : 'For security, please sign out and sign back in before deleting your account.'
      );
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
          Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Customize language, appearance, PWA installation, privacy, and account settings.
        </p>
      </div>

      {/* Appearance & Language */}
      <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
          Preferences
        </h2>

        <div>
          <label className="mb-2 block text-xs font-semibold text-slate-600 dark:text-slate-400">
            Theme
          </label>
          <div className="grid grid-cols-3 gap-2.5">
            {([
              { id: 'light' as ThemePreference, label: 'Light', icon: Sun },
              { id: 'dark' as ThemePreference, label: 'Dark', icon: Moon },
              { id: 'system' as ThemePreference, label: 'System', icon: Smartphone },
            ]).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setTheme(t.id)}
                  className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition-colors ${
                    theme === t.id
                      ? 'border-blue-700 bg-blue-50 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
            Default Summary &amp; Flashcard Language
          </label>
          <select
            value={preferredLanguage}
            onChange={(e) => setPreferredLanguage(e.target.value as SupportedLanguage)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="English">English</option>
            <option value="Tamil">Tamil (தமிழ்)</option>
            <option value="Simple English">Simple English</option>
          </select>
        </div>

        {user && profile && (
          <>
            <label className="flex cursor-pointer items-center justify-between border-t border-slate-100 pt-4 text-sm dark:border-slate-800">
              <span className="text-slate-700 dark:text-slate-300">Study reminders &amp; streak alerts</span>
              <input
                type="checkbox"
                checked={profile.notificationsEnabled}
                onChange={(e) => void updatePreferences({ notificationsEnabled: e.target.checked })}
                className="h-4 w-4 accent-blue-700"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between text-sm">
              <span className="text-slate-700 dark:text-slate-300">Show my display name on Leaderboard</span>
              <input
                type="checkbox"
                checked={profile.leaderboardVisible}
                onChange={(e) => void updatePreferences({ leaderboardVisible: e.target.checked })}
                className="h-4 w-4 accent-blue-700"
              />
            </label>

            <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Daily Learning Goals
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs text-slate-600 dark:text-slate-400">
                  Daily study minutes
                  <input
                    type="number"
                    min={10}
                    max={720}
                    value={goalMinutes}
                    onChange={(e) => setGoalMinutes(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </label>
                <label className="block text-xs text-slate-600 dark:text-slate-400">
                  Daily XP target
                  <input
                    type="number"
                    min={20}
                    max={2000}
                    value={goalXp}
                    onChange={(e) => setGoalXp(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </label>
              </div>
              <button
                onClick={() => void updatePreferences({ dailyGoalMinutes: goalMinutes, dailyGoalXp: goalXp })}
                className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                Save Daily Goals
              </button>
            </div>
          </>
        )}
      </section>

      {/* PWA Install Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Install AI StudyMate App
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {isInstalled
                ? 'You are running AI StudyMate in installed standalone mode.'
                : isInstallable
                  ? 'Install this web app on your phone, tablet, or desktop for offline access.'
                  : isIOS
                    ? 'On iPhone/iPad Safari, tap Share → Add to Home Screen.'
                    : 'Open this site in Chrome, Edge, or Safari on HTTPS to install it as an app.'}
            </p>
          </div>
          {isInstallable && !isInstalled && (
            <button
              onClick={() => void install()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              Install Now
            </button>
          )}
        </div>
      </section>

      {/* Account Controls */}
      {user && profile && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Account
          </h2>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Display name"
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <button
              onClick={() => void handleSaveName()}
              className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 whitespace-nowrap"
            >
              Save Name
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              onClick={() => void logOut()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
            <button
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/30"
            >
              <Trash2 className="h-4 w-4" />
              Delete Account
            </button>
          </div>

          {confirmDelete && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900/60 dark:bg-red-950/30">
              <p className="text-xs font-semibold text-red-800 dark:text-red-200">
                Are you sure you want to permanently delete your profile and leaderboard entry?
              </p>
              {deleteError && <p className="mt-1.5 text-xs text-red-700">{deleteError}</p>}
              <div className="mt-3 flex items-center gap-2">
                <button
                  onClick={() => void handleDelete()}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                >
                  Yes, Delete Account
                </button>
                <button
                  onClick={() => {
                    setConfirmDelete(false);
                    setDeleteError(null);
                  }}
                  className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-white/60 dark:text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {!user.emailVerified && user.email && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tip: For extra account security, remember to verify your email address ({user.email}).
            </p>
          )}
        </section>
      )}
    </div>
  );
};
