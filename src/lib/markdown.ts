/**
 * Minimal, safe Markdown renderer for the Notes preview.
 * Input is HTML-escaped first, so only the markup generated here reaches the DOM.
 */
function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function inline(text: string): string {
  return text
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer noopener">$1</a>')
}

export function renderMarkdown(source: string): string {
  const lines = escapeHtml(source).split('\n')
  const out: string[] = []
  let list: 'ul' | 'ol' | null = null
  let inCode = false
  let paragraph: string[] = []

  const flushParagraph = () => {
    if (paragraph.length) out.push(`<p>${inline(paragraph.join('<br>'))}</p>`)
    paragraph = []
  }
  const closeList = () => {
    if (list) out.push(`</${list}>`)
    list = null
  }

  for (const line of lines) {
    if (line.startsWith('```')) {
      flushParagraph()
      closeList()
      out.push(inCode ? '</code></pre>' : '<pre class="rounded-lg bg-black/20 p-3 overflow-x-auto"><code>')
      inCode = !inCode
      continue
    }
    if (inCode) {
      out.push(line + '\n')
      continue
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line)
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line)
    const ordered = /^\s*\d+\.\s+(.*)$/.exec(line)
    if (heading) {
      flushParagraph()
      closeList()
      out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`)
    } else if (bullet || ordered) {
      flushParagraph()
      const kind = bullet ? 'ul' : 'ol'
      if (list !== kind) {
        closeList()
        out.push(`<${kind}>`)
        list = kind
      }
      const content = (bullet ?? ordered)![1]
      const task = /^\[( |x)\]\s+(.*)$/i.exec(content)
      out.push(
        task
          ? `<li style="list-style:none;margin-left:-1.2em"><input type="checkbox" disabled ${task[1] !== ' ' ? 'checked' : ''}> ${inline(task[2])}</li>`
          : `<li>${inline(content)}</li>`,
      )
    } else if (/^&gt;\s?/.test(line)) {
      flushParagraph()
      closeList()
      out.push(`<blockquote>${inline(line.replace(/^&gt;\s?/, ''))}</blockquote>`)
    } else if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      flushParagraph()
      closeList()
      out.push('<hr>')
    } else if (line.trim() === '') {
      flushParagraph()
      closeList()
    } else {
      closeList()
      paragraph.push(line)
    }
  }
  flushParagraph()
  closeList()
  if (inCode) out.push('</code></pre>')
  return out.join('')
}
