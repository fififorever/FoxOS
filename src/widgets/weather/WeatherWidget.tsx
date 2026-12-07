import { CloudSun } from 'lucide-react'
import { usePolled } from '@/os/widgets/api'
import type { WidgetProps } from '../types'
import { WidgetMessage } from '../ui'
import { describeWeather, fetchForecast } from './openMeteo'
import type { WeatherOptions } from '.'

export function WeatherWidget({ options, size }: WidgetProps<WeatherOptions>) {
  const { place, unit } = options
  const { data, error } = usePolled(
    place ? `weather|${place.lat},${place.lon}|${unit}` : null,
    () => fetchForecast(place!, unit),
    15 * 60_000,
  )

  if (!place)
    return (
      <WidgetMessage
        icon={<CloudSun size={22} />}
        title="Where are you?"
        hint="Pick a location in the widget settings."
      />
    )
  if (!data)
    return <WidgetMessage title={error ? 'Weather unavailable' : 'Loading weather...'} hint={error ?? undefined} />

  const now = describeWeather(data.current.code, data.current.isDay)
  const days = data.daily.slice(1, Math.max(0, Math.floor(size.width / 64)))
  const showForecast = options.showForecast && size.h >= 2 && days.length > 0
  const deg = (t: number) => `${Math.round(t)}°`

  return (
    <div className="flex h-full flex-col justify-center gap-2 px-4 py-3">
      <div className="flex items-center gap-3">
        <now.icon size={Math.min(48, size.height / 2.2)} className="shrink-0 text-accent" />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[1.8rem] font-semibold tabular-nums">{deg(data.current.temperature)}</div>
          <div className="truncate text-[0.76rem] text-muted">
            {now.label} · feels {deg(data.current.feelsLike)}
          </div>
        </div>
        {size.w >= 3 && (
          <div className="min-w-0 text-right text-[0.72rem] leading-tight text-faint">
            <div className="max-w-32 truncate" title={place.name}>
              {place.name.split(',')[0]}
            </div>
            <div className="tabular-nums">
              {deg(data.daily[0].max)} / {deg(data.daily[0].min)}
            </div>
          </div>
        )}
      </div>
      {showForecast && (
        <div className="flex justify-between gap-1 border-t border-line pt-2">
          {days.map((day) => {
            const d = describeWeather(day.code)
            return (
              <div
                key={day.date}
                className="flex min-w-0 flex-1 flex-col items-center gap-0.5 text-[0.7rem]"
                title={d.label}
              >
                <span className="text-faint">
                  {new Date(`${day.date}T12:00`).toLocaleDateString(undefined, { weekday: 'short' })}
                </span>
                <d.icon size={16} className="text-muted" />
                <span className="tabular-nums">
                  {deg(day.max)} <span className="text-faint">{deg(day.min)}</span>
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
