import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
  type LucideIcon,
} from 'lucide-react'
import type { Place } from '.'

/** Open-Meteo is free, keyless and allows browser requests, so weather never touches the FoxOS server. */
export type Forecast = {
  current: { temperature: number; feelsLike: number; code: number; wind: number; isDay: boolean }
  daily: { date: string; code: number; max: number; min: number }[]
}

type ForecastResponse = {
  current: {
    temperature_2m: number
    apparent_temperature: number
    weather_code: number
    wind_speed_10m: number
    is_day: number
  }
  daily: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[] }
}

export async function fetchForecast(place: Place, unit: 'c' | 'f'): Promise<Forecast> {
  const params = new URLSearchParams({
    latitude: String(place.lat),
    longitude: String(place.lon),
    current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min',
    timezone: 'auto',
    forecast_days: '6',
    temperature_unit: unit === 'f' ? 'fahrenheit' : 'celsius',
    wind_speed_unit: unit === 'f' ? 'mph' : 'kmh',
  })
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`)
  if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}.`)
  const body = (await response.json()) as ForecastResponse
  return {
    current: {
      temperature: body.current.temperature_2m,
      feelsLike: body.current.apparent_temperature,
      code: body.current.weather_code,
      wind: body.current.wind_speed_10m,
      isDay: body.current.is_day === 1,
    },
    daily: body.daily.time.map((date, i) => ({
      date,
      code: body.daily.weather_code[i],
      max: body.daily.temperature_2m_max[i],
      min: body.daily.temperature_2m_min[i],
    })),
  }
}

type GeocodingResponse = {
  results?: { name: string; latitude: number; longitude: number; admin1?: string; country?: string }[]
}

export async function searchPlaces(query: string): Promise<Place[]> {
  const response = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&name=${encodeURIComponent(query)}`,
  )
  if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}.`)
  const body = (await response.json()) as GeocodingResponse
  return (body.results ?? []).map((r) => ({
    name: [r.name, r.admin1, r.country].filter(Boolean).join(', '),
    lat: r.latitude,
    lon: r.longitude,
  }))
}

/** WMO weather interpretation codes, as used by Open-Meteo. */
export function describeWeather(code: number, isDay = true): { label: string; icon: LucideIcon } {
  if (code === 0) return { label: 'Clear', icon: isDay ? Sun : Moon }
  if (code <= 2) return { label: 'Partly cloudy', icon: isDay ? CloudSun : CloudMoon }
  if (code === 3) return { label: 'Overcast', icon: Cloud }
  if (code === 45 || code === 48) return { label: 'Fog', icon: CloudFog }
  if (code >= 51 && code <= 57) return { label: 'Drizzle', icon: CloudDrizzle }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: 'Rain', icon: CloudRain }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: 'Snow', icon: CloudSnow }
  if (code >= 95) return { label: 'Thunderstorm', icon: CloudLightning }
  return { label: 'Unknown', icon: Cloud }
}
