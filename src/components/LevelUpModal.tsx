import { Award, Trophy, X } from 'lucide-react';
import React from 'react';
import { useApp } from '../context/AppContext';
import { BADGES } from '../data/gamification';

export const LevelUpModal: React.FC = () => {
  const { levelUpEvent, clearLevelUpEvent } = useApp();
  if (!levelUpEvent) return null;

  const unlockedBadgeDefs = BADGES.filter((b) => levelUpEvent.newBadges.includes(b.id));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="relative w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-2xl dark:border-slate-800 dark:bg-slate-900 animate-scale-pop">
        <button
          onClick={clearLevelUpEvent}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Close celebration"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-700 text-white shadow-lg">
          <Trophy className="h-8 w-8" />
        </div>

        <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
          +{levelUpEvent.xpEarned} XP Earned
        </p>
        <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
          Level {levelUpEvent.newLevel}: {levelUpEvent.title}
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Consistent effort pays off. Keep exploring new topics to reach the next milestone.
        </p>

        {unlockedBadgeDefs.length > 0 && (
          <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-left dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Achievements Unlocked
            </p>
            {unlockedBadgeDefs.map((badge) => (
              <div
                key={badge.id}
                className="flex items-center gap-3 rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/70"
              >
                <Award className="h-5 w-5 shrink-0 text-amber-500" />
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {badge.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{badge.description}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        <button
          onClick={clearLevelUpEvent}
          className="mt-6 w-full rounded-xl bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
        >
          Continue Learning
        </button>
      </div>
    </div>
  );
};
