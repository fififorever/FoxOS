import { ExternalLink, MapPin, Shuffle, X } from 'lucide-react'
import { categoryOf } from '@/os/fs/mime'
import { fs } from '@/os/fs/service'
import type { Memory } from '@/os/personal/models'
import { formatDay } from '@/lib/dates'
import { Button } from '@/shell/ui/controls'
import { RecordChip, StarRating } from '@/shell/ui/personal'
import { whenPhrase } from './roulette'

/** Full-window reveal for Memory Roulette. Keyed by memory id so each pick animates in. */
export function SurpriseOverlay({
  memory,
  onAnother,
  onOpen,
  onClose,
}: {
  memory: Memory
  onAnother: () => void
  onOpen: () => void
  onClose: () => void
}) {
  const images = memory.images.filter((p) => fs.exists(p) && categoryOf(fs.stat(p)!.mime) === 'image')
  return (
    <div
      className="animate-fade-in absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-black/55 p-6 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div
        key={memory.id}
        className="animate-slide-up relative w-full max-w-xl rounded-3xl bg-elevated p-7 text-center shadow-window ring-1 ring-line"
      >
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute top-4 right-4 rounded-lg p-1 text-faint hover:bg-hover hover:text-fg"
        >
          <X size={16} />
        </button>
        <div className="text-[0.76rem] font-semibold tracking-[0.2em] text-accent uppercase">
          {whenPhrase(memory.date)}
        </div>
        <div className="mt-1 text-[0.82rem] text-faint">{formatDay(memory.date)}</div>
        {images.length > 0 && (
          <div className={images.length === 1 ? 'mt-5' : 'mt-5 grid grid-cols-2 gap-2'}>
            {images.slice(0, 4).map((path) => (
              <img
                key={path}
                src={fs.readSync(path)}
                alt=""
                className="max-h-72 w-full rounded-2xl object-cover ring-1 ring-line"
              />
            ))}
          </div>
        )}
        <h2 className="mt-5 text-[1.5rem] font-semibold">{memory.title || 'Untitled memory'}</h2>
        {memory.description && (
          <p className="selectable mx-auto mt-3 max-w-md text-[0.92rem] leading-relaxed whitespace-pre-line text-muted">
            {memory.description}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-[0.8rem] text-faint">
          <StarRating value={memory.importance} />
          {memory.location && (
            <span className="flex items-center gap-1">
              <MapPin size={13} /> {memory.location}
            </span>
          )}
          {memory.people.length > 0 && <span>with {memory.people.join(', ')}</span>}
        </div>
        {(memory.projectIds.length > 0 || memory.journalIds.length > 0) && (
          <div className="mt-4 flex flex-wrap justify-center gap-1.5">
            {memory.projectIds.map((id) => (
              <RecordChip key={id} refTo={{ kind: 'project', id }} />
            ))}
            {memory.journalIds.map((id) => (
              <RecordChip key={id} refTo={{ kind: 'journal', id }} />
            ))}
          </div>
        )}
        <div className="mt-7 flex justify-center gap-2">
          <Button onClick={onAnother}>
            <Shuffle size={14} /> Another
          </Button>
          <Button variant="primary" onClick={onOpen}>
            <ExternalLink size={14} /> Open
          </Button>
        </div>
      </div>
    </div>
  )
}
