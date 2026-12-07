import { AppWindow } from 'lucide-react'
import type { WidgetProps } from '../types'
import { safeHref, WidgetMessage } from '../ui'
import type { IframeOptions } from '.'

export function IframeWidget({ options }: WidgetProps<IframeOptions>) {
  const src = safeHref(options.url.trim())
  if (!src)
    return (
      <WidgetMessage
        icon={<AppWindow size={22} />}
        title="No page set"
        hint="Add an http(s) URL in the widget settings."
      />
    )
  return (
    <iframe
      src={src}
      title={src}
      className="h-full w-full border-0"
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
      referrerPolicy="no-referrer"
    />
  )
}
