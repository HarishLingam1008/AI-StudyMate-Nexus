import { Award, Lock, User } from 'lucide-react';
import React from 'react';
import { useApp } from '../../context/AppContext';
import { BADGES, LEVELS, getLevelInfo } from '../../data/gamification';

export const ProfileView: React.FC = () => {
  const { user, profile, allSubjects, quizAttempts, openAuthModal } = useApp();

  if (!user || !profile) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-slate-900">
        <User className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
        <h1 className="mt-3 font-display text-2xl font-bold text-slate-900 dark:text-white">
          Sign in to view your profile
        </h1>
        <p className="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
          Track your level ladder, earned achievements, saved subjects, and full quiz history across devices.
        </p>
        <button
          onClick={() => openAuthModal()}
          className="mt-5 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
        >
          Sign In / Create Account
        </button>
      </div>
    );
  }

  const levelInfo = getLevelInfo(profile.totalXp);

  return (
    <div className="space-y-6">
      {/* Header card */}
      <div className="flex flex-col gap-5 rounded-2xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-blue-700 font-display text-2xl font-bold text-white">
            {profile.displayName.charAt(0).toUpperCase()}
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              {profile.displayName}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">{profile.email}</p>
            <p className="mt-1 text-xs font-medium text-blue-700 dark:text-blue-400">
              Level {levelInfo.level} ({levelInfo.title}) · {profile.totalXp.toLocaleString()} XP · {profile.badges.length} Badges
            </p>
          </div>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-xs text-slate-500 dark:text-slate-400">Selected Focus Subjects</p>
          <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">
            {profile.selectedSubjects.length
              ? profile.selectedSubjects
                  .map((id) => allSubjects.find((s) => s.id === id)?.name || id)
                  .slice(0, 4)
                  .join(' · ')
              : 'None selected yet'}
          </p>
        </div>
      </div>

      {/* Achievements Grid */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Achievements &amp; Badges ({profile.badges.length}/{BADGES.length})
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {BADGES.map((badge) => {
            const unlocked = profile.badges.includes(badge.id);
            return (
              <div
                key={badge.id}
                className={`flex items-start gap-3 rounded-xl border p-4 ${
                  unlocked
                    ? 'border-blue-200 bg-blue-50/50 dark:border-blue-900/50 dark:bg-blue-950/20'
                    : 'border-slate-100 bg-slate-50/50 opacity-65 dark:border-slate-800 dark:bg-slate-800/30'
                }`}
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    unlocked
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400'
                  }`}
                >
                  {unlocked ? <Award className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{badge.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {badge.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Level Ladder */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Level Progression
        </h2>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          {LEVELS.map((l) => {
            const reached = profile.totalXp >= l.minXp;
            return (
              <div
                key={l.level}
                className={`rounded-xl border p-3 text-center ${
                  reached
                    ? 'border-blue-600/40 bg-blue-50/50 dark:border-blue-500/40 dark:bg-blue-950/20'
                    : 'border-slate-100 bg-slate-50/40 dark:border-slate-800 dark:bg-slate-800/20'
                }`}
              >
                <p className="font-mono text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400">
                  Lv. {l.level}
                </p>
                <p className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-white">
                  {l.title}
                </p>
                <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {l.minXp.toLocaleString()} XP
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Quiz History */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Quiz History
          </h2>
        </div>
        {quizAttempts.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No completed quizzes yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                <tr>
                  <th className="px-6 py-3">Subject</th>
                  <th className="px-6 py-3">Difficulty</th>
                  <th className="px-6 py-3 text-right">Score</th>
                  <th className="px-6 py-3 text-right">Accuracy</th>
                  <th className="px-6 py-3 text-right">XP</th>
                  <th className="px-6 py-3 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {quizAttempts.slice(0, 20).map((q) => (
                  <tr key={q.id}>
                    <td className="px-6 py-3 font-medium text-slate-900 dark:text-white">
                      {q.subject}
                    </td>
                    <td className="px-6 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {q.difficulty}
                    </td>
                    <td className="px-6 py-3 text-right font-mono text-xs tabular-nums">
                      {q.correctCount}/{q.totalQuestions}
                    </td>
                    <td className="px-6 py-3 text-right font-mono text-xs tabular-nums">
                      {q.accuracy}%
                    </td>
                    <td className="px-6 py-3 text-right font-mono text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      +{q.xpEarned}
                    </td>
                    <td className="px-6 py-3 text-right text-xs text-slate-500 tabular-nums">
                      {q.createdAt.slice(0, 10)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
