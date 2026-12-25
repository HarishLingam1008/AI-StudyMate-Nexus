import { Trophy } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { loadLeaderboard } from '../../lib/firestoreStore';
import type { LeaderboardEntry } from '../../types/app';

type SortKey = 'totalXp' | 'weeklyXp' | 'accuracy' | 'streakDays';

export const LeaderboardView: React.FC = () => {
  const { user, profile, updatePreferences, openAuthModal } = useApp();
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<SortKey>('totalXp');

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadLeaderboard()
      .then((rows) => {
        if (active) setEntries(rows);
      })
      .catch(() => {
        if (active) setEntries([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [profile?.leaderboardVisible, profile?.totalXp]);

  const sorted = useMemo(() => {
    return [...entries].sort((a, b) => b[sortBy] - a[sortBy]);
  }, [entries, sortBy]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            Leaderboard
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Opt-in rankings showing display names only. Email addresses and private records are never exposed.
          </p>
        </div>

        {user && profile ? (
          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <input
              type="checkbox"
              checked={profile.leaderboardVisible}
              onChange={(e) => void updatePreferences({ leaderboardVisible: e.target.checked })}
              className="h-4 w-4 accent-blue-700"
            />
            Show my rank publicly
          </label>
        ) : (
          <button
            onClick={() => openAuthModal('Sign in to join the opt-in learner leaderboard.')}
            className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
          >
            Sign in to Compete
          </button>
        )}
      </div>

      {/* Sort segmented control */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
        {[
          { id: 'totalXp' as const, label: 'Total XP' },
          { id: 'weeklyXp' as const, label: 'Weekly XP' },
          { id: 'accuracy' as const, label: 'Accuracy' },
          { id: 'streakDays' as const, label: 'Streak' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSortBy(t.id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              sortBy === t.id
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="py-16 text-center text-sm text-slate-500">Loading rankings…</div>
        ) : sorted.length === 0 ? (
          <div className="py-16 text-center">
            <Trophy className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
            <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
              No visible rankings yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Complete a quiz while opted in to appear on the leaderboard.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3">Rank</th>
                  <th className="px-5 py-3">Learner</th>
                  <th className="px-5 py-3">Level</th>
                  <th className="px-5 py-3 text-right">Total XP</th>
                  <th className="px-5 py-3 text-right">Weekly XP</th>
                  <th className="px-5 py-3 text-right">Accuracy</th>
                  <th className="px-5 py-3 text-right">Streak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sorted.map((row, i) => {
                  const isMe = user?.uid === row.uid;
                  return (
                    <tr
                      key={row.uid}
                      className={
                        isMe
                          ? 'bg-blue-50/60 dark:bg-blue-950/25'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      }
                    >
                      <td className="px-5 py-3.5 font-mono text-xs font-bold tabular-nums text-slate-700 dark:text-slate-300">
                        #{i + 1}
                      </td>
                      <td className="px-5 py-3.5 font-semibold text-slate-900 dark:text-white">
                        {row.displayName} {isMe ? '(You)' : ''}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600 tabular-nums dark:text-slate-400">
                        Lv. {row.level}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                        {row.totalXp.toLocaleString()}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                        {row.weeklyXp.toLocaleString()}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                        {row.accuracy}%
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                        {row.streakDays}d
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
