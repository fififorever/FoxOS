export type FeedItem = { title: string; link: string | null; at: number | null; source: string }

const text = (el: Element | null | undefined) => el?.textContent?.trim() ?? ''

/**
 * RSS 2.0, RSS 1.0 (RDF) and Atom, parsed with the browser's XML parser. Only text is kept,
 * so markup inside a feed can never reach the DOM.
 */
export function parseFeed(xml: string): FeedItem[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('That is not a valid RSS or Atom feed.')
  const source = text(doc.querySelector('channel > title, feed > title')) || 'Feed'
  const nodes = Array.from(doc.querySelectorAll('item, entry'))
  return nodes.map((node) => {
    const linkEl = node.querySelector('link')
    const link = linkEl?.getAttribute('href') || text(linkEl) || null
    const date =
      text(node.querySelector('pubDate, published, updated')) || text(node.getElementsByTagName('dc:date')[0])
    const at = date ? Date.parse(date) : NaN
    return { title: text(node.querySelector('title')) || '(untitled)', link, at: Number.isNaN(at) ? null : at, source }
  })
}
