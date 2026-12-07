import type { Mood } from '@/os/personal/models'

export const MOODS: { value: Mood; emoji: string; label: string }[] = [
  { value: 'great', emoji: '😄', label: 'Great' },
  { value: 'good', emoji: '🙂', label: 'Good' },
  { value: 'okay', emoji: '😐', label: 'Okay' },
  { value: 'low', emoji: '😕', label: 'Low' },
  { value: 'bad', emoji: '😞', label: 'Bad' },
]

export const moodEmoji = (mood: Mood | null) => MOODS.find((m) => m.value === mood)?.emoji ?? null
