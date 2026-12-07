import { useId, useRef, useState, type CSSProperties } from 'react'
import { ArrowUpRight, CircleHelp, X } from 'lucide-react'
import { FoxLogo } from './FoxLogo'
import { previewGroups } from './about-foxos-previews'
import './about-foxos.css'

export function AboutFoxOS() {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const [{ group, selected }, setSelection] = useState(() => ({
    group: previewGroups[0],
    selected: previewGroups[0].previews[0],
  }))
  const imageUrl = `${import.meta.env.BASE_URL}previews/${selected.id}.webp`

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="mt-2 inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-3 text-[0.82rem] text-[#a0a4b3] hover:text-[#e9eaf0] hover:underline underline-offset-4"
      >
        <CircleHelp size={15} aria-hidden="true" /> What is FoxOS Lite?
      </button>

      <dialog
        ref={dialog}
        className="about-foxos"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close()
        }}
      >
        <div className="about-foxos-frame">
          <header className="about-foxos-header">
            <span className="about-foxos-mark" aria-hidden="true">
              <FoxLogo size={30} />
            </span>
            <div>
              <h2 id={`${id}-title`}>What is FoxOS Lite?</h2>
              <p id={`${id}-description`}>
                FoxOS Lite is a self-hosted personal workspace. Plan your day, keep notes and memories, work with code,
                and connect media and infrastructure services. Open it as a desktop on a computer or a touch-friendly
                home screen on a phone.
              </p>
            </div>
            <button
              type="button"
              className="about-foxos-close"
              aria-label="Close about FoxOS"
              onClick={() => dialog.current?.close()}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </header>

          <div className="about-foxos-content" style={{ '--preview-tint': group.tint } as CSSProperties}>
            <div className="about-foxos-topics" role="group" aria-label="Preview topics">
              {previewGroups.map((topic) => (
                <button
                  key={topic.name}
                  type="button"
                  aria-pressed={group === topic}
                  aria-controls={`${id}-apps`}
                  onClick={() => {
                    if (group !== topic) setSelection({ group: topic, selected: topic.previews[0] })
                  }}
                >
                  {topic.name}
                </button>
              ))}
            </div>

            <div id={`${id}-apps`} className="about-foxos-apps" role="group" aria-label={`${group.name} previews`}>
              {group.previews.map((preview) => (
                <button
                  key={preview.id}
                  type="button"
                  aria-pressed={selected === preview}
                  aria-controls={`${id}-preview`}
                  onClick={() => setSelection({ group, selected: preview })}
                >
                  <preview.icon size={17} aria-hidden="true" />
                  {preview.name}
                </button>
              ))}
            </div>

            <div id={`${id}-preview`} className="about-foxos-showcase">
              <figure className="about-foxos-preview">
                <div className="about-foxos-screenshot">
                  <img src={imageUrl} alt={selected.alt} width={1120} height={630} loading="lazy" decoding="async" />
                </div>
                <figcaption>
                  <span>Sample data</span>
                  <a
                    href={imageUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Open full-size ${selected.name} preview in a new tab`}
                  >
                    Full size <ArrowUpRight size={14} aria-hidden="true" />
                  </a>
                </figcaption>
              </figure>

              <div className="about-foxos-detail" aria-live="polite" aria-atomic="true">
                <span className="about-foxos-app-icon">
                  <selected.icon size={22} aria-hidden="true" />
                </span>
                <h3>{selected.name}</h3>
                <p>{selected.summary}</p>
                {selected.details && <p>{selected.details}</p>}
              </div>
            </div>

            <p className="about-foxos-availability">
              App availability depends on workspace access, server permissions, and connected services.
            </p>
          </div>
        </div>
      </dialog>
    </>
  )
}
