import type { StreakTierId } from '@shared/care/stats'
import type { Adherence } from './adherence'

/** Evolving streak badge; presentation ported from MedReminder's StreakCard. */
export const TIER_PRESENTATION: Record<
  StreakTierId,
  { emoji: string; label: string; gradient: string; nextAt: number | null; nextLabel: string | null }
> = {
  spark: {
    emoji: '✨',
    label: 'Spark',
    gradient: 'linear-gradient(90deg, #db2777, #ec4899)',
    nextAt: 3,
    nextLabel: 'Seedling',
  },
  seedling: {
    emoji: '🌱',
    label: 'Seedling',
    gradient: 'linear-gradient(90deg, #059669, #ec4899)',
    nextAt: 7,
    nextLabel: 'Ember',
  },
  ember: {
    emoji: '🔥',
    label: 'Ember',
    gradient: 'linear-gradient(90deg, #db2777, #f97316)',
    nextAt: 14,
    nextLabel: 'Flame',
  },
  flame: {
    emoji: '🔥',
    label: 'Flame',
    gradient: 'linear-gradient(90deg, #ea580c, #f59e0b)',
    nextAt: 30,
    nextLabel: 'Bonfire',
  },
  bonfire: {
    emoji: '🎇',
    label: 'Bonfire',
    gradient: 'linear-gradient(90deg, #ea580c, #f43f5e)',
    nextAt: 60,
    nextLabel: 'Blaze',
  },
  blaze: {
    emoji: '☄️',
    label: 'Blaze',
    gradient: 'linear-gradient(90deg, #e11d48, #f97316)',
    nextAt: 100,
    nextLabel: 'Inferno',
  },
  inferno: {
    emoji: '🌋',
    label: 'Inferno',
    gradient: 'linear-gradient(90deg, #dc2626, #f59e0b)',
    nextAt: 365,
    nextLabel: 'Phoenix',
  },
  phoenix: {
    emoji: '🐦‍🔥',
    label: 'Phoenix',
    gradient: 'linear-gradient(90deg, #7c3aed, #f43f5e)',
    nextAt: null,
    nextLabel: null,
  },
}

export function StreakCard({ adherence, milestone }: { adherence: Adherence; milestone: number | null }) {
  const tier = adherence.streakTier ? TIER_PRESENTATION[adherence.streakTier] : null
  return (
    <div
      className="flex items-center gap-3 rounded-xl px-4 py-3 text-white"
      style={{ background: tier?.gradient ?? 'linear-gradient(90deg, #db2777, #ec4899)' }}
    >
      <span className="text-[1.6rem]">{milestone !== null ? '🎉' : (tier?.emoji ?? '🔥')}</span>
      <div className="min-w-0">
        <p className="font-semibold">
          {adherence.streakDays}-day streak
          {tier && ` · ${tier.label}`}
          {milestone !== null && `: ${milestone}-day milestone!`}
        </p>
        <p className="text-[0.76rem] text-white/80">
          {adherence.taken} doses taken in the last {adherence.windowDays} days
          {adherence.bestStreakDays > adherence.streakDays && ` · longest: ${adherence.bestStreakDays} days`}
        </p>
        {tier?.nextAt != null && (
          <p className="text-[0.76rem] text-white/70">
            {tier.nextLabel} at {tier.nextAt} days
          </p>
        )}
        {adherence.bridgedDays.length > 0 && (
          <p className="mt-1 text-[0.76rem] text-white/90">
            You missed a day, we've got it. Your streak's still going.
          </p>
        )}
        {adherence.bridgedDays.length === 0 && !adherence.graceAvailable && (
          <p className="mt-1 text-[0.72rem] text-white/70">
            Grace was used recently; the next missed day ends the streak.
          </p>
        )}
      </div>
    </div>
  )
}
