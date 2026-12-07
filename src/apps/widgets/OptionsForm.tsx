import { useEffect, useState } from 'react'
import { Loader2, MapPin, Plus, Search, X } from 'lucide-react'
import { INTEGRATION_DEFS } from '@shared/widgets'
import { launchApp } from '@/os/launch'
import { useIntegrations } from '@/os/widgets/api'
import { IconButton, Select, Switch, TextInput } from '@/shell/ui/controls'
import { Field, TextArea } from '@/shell/ui/personal'
import { searchPlaces } from '@/widgets/weather/openMeteo'
import type { Place } from '@/widgets/weather'
import type { AnyWidgetDefinition, Choice, OptionSpec } from '@/widgets/types'

type Values = Record<string, unknown>
type Spec = OptionSpec<Values>

const TIME_ZONES = (() => {
  try {
    return Intl.supportedValuesOf('timeZone')
  } catch {
    return []
  }
})()

function DynamicSelect({
  spec,
  value,
  onChange,
}: {
  spec: Extract<Spec, { type: 'dynamic-select' }>
  value: string
  onChange: (v: string) => void
}) {
  const [choices, setChoices] = useState<Choice[] | null>(null)
  useEffect(() => {
    let cancelled = false
    spec.load().then(
      (c) => !cancelled && setChoices(c),
      () => !cancelled && setChoices([]),
    )
    return () => {
      cancelled = true
    }
  }, [spec])
  if (!choices)
    return (
      <div className="flex h-8 items-center gap-2 text-[0.8rem] text-faint">
        <Loader2 size={14} className="animate-spin" /> Loading...
      </div>
    )
  if (!choices.length) return <div className="text-[0.8rem] text-faint">{spec.empty ?? 'Nothing to choose from.'}</div>
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className="w-full">
      <option value="">Choose...</option>
      {choices.map((c) => (
        <option key={c.value} value={c.value}>
          {c.label}
        </option>
      ))}
    </Select>
  )
}

function PlacePicker({ value, onChange }: { value: Place | null; onChange: (place: Place | null) => void }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Place[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const search = async () => {
    if (!query.trim()) return
    setError(null)
    try {
      setResults(await searchPlaces(query.trim()))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="space-y-1.5">
      {value && (
        <div className="flex items-center gap-2 rounded-lg bg-hover px-2.5 py-1.5 text-[0.84rem]">
          <MapPin size={14} className="shrink-0 text-accent" />
          <span className="min-w-0 flex-1 truncate">{value.name}</span>
          <IconButton aria-label="Clear location" onClick={() => onChange(null)}>
            <X size={14} />
          </IconButton>
        </div>
      )}
      <form
        className="flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault()
          void search()
        }}
      >
        <TextInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search for a city" />
        <IconButton type="submit" aria-label="Search" className="h-8 w-8">
          <Search size={15} />
        </IconButton>
      </form>
      {error && <div className="text-[0.76rem] text-red-400">{error}</div>}
      {results && (
        <div className="rounded-lg ring-1 ring-line">
          {results.length === 0 && <div className="px-2.5 py-1.5 text-[0.8rem] text-faint">No places found.</div>}
          {results.map((place) => (
            <button
              key={`${place.lat},${place.lon}`}
              type="button"
              className="block w-full truncate px-2.5 py-1.5 text-left text-[0.82rem] hover:bg-hover"
              onClick={() => {
                onChange(place)
                setResults(null)
                setQuery('')
              }}
            >
              {place.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

type Link = { label: string; url: string }

function LinksEditor({
  value,
  onChange,
  urlPlaceholder,
}: {
  value: Link[]
  onChange: (v: Link[]) => void
  urlPlaceholder?: string
}) {
  const set = (i: number, patch: Partial<Link>) => onChange(value.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  return (
    <div className="space-y-1.5">
      {value.map((link, i) => (
        <div key={i} className="flex gap-1.5">
          {/* TextInput is w-full, so widths go on wrappers rather than competing classes. */}
          <div className="w-36 shrink-0">
            <TextInput value={link.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="Label" />
          </div>
          <div className="min-w-0 flex-1">
            <TextInput
              value={link.url}
              onChange={(e) => set(i, { url: e.target.value })}
              placeholder={urlPlaceholder ?? 'https://...'}
              spellCheck={false}
            />
          </div>
          <IconButton
            aria-label="Remove"
            className="h-8 w-8 shrink-0"
            onClick={() => onChange(value.filter((_, j) => j !== i))}
          >
            <X size={14} />
          </IconButton>
        </div>
      ))}
      <button
        type="button"
        className="flex items-center gap-1 text-[0.8rem] text-accent hover:underline"
        onClick={() => onChange([...value, { label: '', url: '' }])}
      >
        <Plus size={13} /> Add
      </button>
    </div>
  )
}

function UrlsEditor({
  value,
  onChange,
  placeholder,
}: {
  value: string[]
  onChange: (v: string[]) => void
  placeholder?: string
}) {
  return (
    <div className="space-y-1.5">
      {value.map((url, i) => (
        <div key={i} className="flex gap-1.5">
          <div className="min-w-0 flex-1">
            <TextInput
              value={url}
              onChange={(e) => onChange(value.map((u, j) => (j === i ? e.target.value : u)))}
              placeholder={placeholder}
              spellCheck={false}
            />
          </div>
          <IconButton
            aria-label="Remove"
            className="h-8 w-8 shrink-0"
            onClick={() => onChange(value.filter((_, j) => j !== i))}
          >
            <X size={14} />
          </IconButton>
        </div>
      ))}
      <button
        type="button"
        className="flex items-center gap-1 text-[0.8rem] text-accent hover:underline"
        onClick={() => onChange([...value, ''])}
      >
        <Plus size={13} /> Add
      </button>
    </div>
  )
}

function IntegrationSelect({
  spec,
  value,
  onChange,
}: {
  spec: Extract<Spec, { type: 'integration' }>
  value: string
  onChange: (v: string) => void
}) {
  const { items, loaded, error, load } = useIntegrations()
  useEffect(() => void (!loaded && load()), [loaded, load])
  const usable = items.filter((i) => INTEGRATION_DEFS[i.kind].capabilities.includes(spec.capability))
  const manage = (
    <button
      type="button"
      className="text-[0.78rem] text-accent hover:underline"
      onClick={() => launchApp('widgets', { section: 'integrations' })}
    >
      Manage integrations
    </button>
  )
  if (!loaded) return <div className="text-[0.8rem] text-faint">Loading...</div>
  if (error) return <div className="text-[0.8rem] text-faint">{error}</div>
  if (!usable.length)
    return <div className="flex items-center gap-2 text-[0.8rem] text-faint">No integrations yet. {manage}</div>
  return (
    <div className="flex items-center gap-3">
      <Select value={value} onChange={(e) => onChange(e.target.value)} className="min-w-0 flex-1">
        <option value="">Choose...</option>
        {usable.map((i) => (
          <option key={i.id} value={i.id}>
            {i.name} ({INTEGRATION_DEFS[i.kind].name})
          </option>
        ))}
      </Select>
      {manage}
    </div>
  )
}

function Input({ spec, value, onChange }: { spec: Spec; value: unknown; onChange: (value: unknown) => void }) {
  switch (spec.type) {
    case 'text':
      return (
        <TextInput
          value={String(value ?? '')}
          onChange={(e) => onChange(e.target.value)}
          placeholder={spec.placeholder}
        />
      )
    case 'textarea':
      return (
        <TextArea
          value={String(value ?? '')}
          onChange={(e) => onChange(e.target.value)}
          placeholder={spec.placeholder}
          rows={spec.rows ?? 4}
          className="font-mono text-[0.82rem]"
        />
      )
    case 'number':
      return (
        <div className="w-28">
          <TextInput
            type="number"
            value={Number(value ?? 0)}
            min={spec.min}
            max={spec.max}
            step={spec.step ?? 1}
            onChange={(e) => {
              const n = Number(e.target.value)
              if (Number.isFinite(n)) onChange(Math.min(spec.max ?? Infinity, Math.max(spec.min ?? -Infinity, n)))
            }}
          />
        </div>
      )
    case 'switch':
      return <Switch label={spec.label} checked={Boolean(value)} onChange={onChange} />
    case 'select':
      return (
        <Select value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} className="w-full">
          {spec.choices.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </Select>
      )
    case 'dynamic-select':
      return <DynamicSelect spec={spec} value={String(value ?? '')} onChange={onChange} />
    case 'datetime':
      return (
        <div className="w-60">
          <TextInput type="datetime-local" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
        </div>
      )
    case 'timezone':
      return (
        <Select value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} className="w-full">
          <option value="">This computer's time zone</option>
          {TIME_ZONES.map((tz) => (
            <option key={tz} value={tz}>
              {tz.replace(/_/g, ' ')}
            </option>
          ))}
        </Select>
      )
    case 'location':
      return <PlacePicker value={(value as Place | null) ?? null} onChange={onChange} />
    case 'links':
      return <LinksEditor value={(value as Link[]) ?? []} onChange={onChange} urlPlaceholder={spec.urlPlaceholder} />
    case 'urls':
      return <UrlsEditor value={(value as string[]) ?? []} onChange={onChange} placeholder={spec.placeholder} />
    case 'integration':
      return <IntegrationSelect spec={spec} value={String(value ?? '')} onChange={onChange} />
  }
}

/** The settings form for a widget, built from its definition's option specs. Changes apply live. */
export function OptionsForm({
  def,
  values,
  onChange,
}: {
  def: AnyWidgetDefinition
  values: Values
  onChange: (patch: Values) => void
}) {
  const specs = (def.options as Spec[]).filter((spec) => !spec.hidden?.(values))
  if (!specs.length) return <p className="text-[0.82rem] text-faint">This widget has no settings.</p>
  return (
    <div className="space-y-4">
      {specs.map((spec) =>
        spec.type === 'switch' ? (
          <label key={spec.key} className="flex items-center justify-between gap-4">
            <span>
              <span className="block text-[0.86rem]">{spec.label}</span>
              {spec.hint && <span className="block text-[0.74rem] text-faint">{spec.hint}</span>}
            </span>
            <Input spec={spec} value={values[spec.key]} onChange={(v) => onChange({ [spec.key]: v })} />
          </label>
        ) : (
          <Field key={spec.key} label={spec.label} hint={spec.hint}>
            <Input spec={spec} value={values[spec.key]} onChange={(v) => onChange({ [spec.key]: v })} />
          </Field>
        ),
      )}
    </div>
  )
}
