import { LoadingFeedback } from './Feedback'
import { useEffect, useMemo, useState } from 'react'
import { fs, useFsVersion } from '@/os/fs/service'
import { useRecords } from '@/os/personal/recordStore'
import { devNoteStore } from '@/os/personal/stores'
import { renderMarkdown } from '@/lib/markdown'
import { explore, errorText } from './foxops'

type Doc = { path: string; body: string }
export function Documentation({ repo, branch }: { repo: string; branch: string }) {
  const notes = useRecords(devNoteStore)
  const version = useFsVersion((s) => s.version)
  const [local, setLocal] = useState<Doc[]>([])
  const [remote, setRemote] = useState<Doc[]>([])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const [status, setStatus] = useState('')
  const [indexing, setIndexing] = useState(!!repo && !!branch)
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    let active = true
    const docs: Doc[] = []
    const walk = async (dir: string) => {
      for (const entry of fs.listSync(dir)) {
        if (entry.path === '/Trash') continue
        if (entry.kind === 'dir') await walk(entry.path)
        else if (/\.(md|mdx|txt)$|(?:openapi|swagger).*\.(json|ya?ml)$/i.test(entry.name) && entry.size < 500000)
          docs.push({ path: entry.path, body: await fs.read(entry.path) })
      }
    }
    void walk('/')
      .then(() => {
        if (active) setLocal(docs)
      })
      .catch((e) => {
        if (active) setStatus(errorText(e))
      })
    return () => {
      active = false
    }
  }, [version])
  useEffect(() => {
    let active = true
    setRemote([])
    setIndexing(!!repo && !!branch)
    if (!repo || !branch) {
      setStatus('')
      return
    }
    setStatus('Indexing repository documentation…')
    void (async () => {
      const tree = await explore<{ tree: { path: string; type: string; size: number }[]; truncated?: boolean }>(
        repo,
        'tree',
        { ref: branch },
      )
      const paths = tree.tree.filter(
        (f) =>
          f.type === 'blob' &&
          f.size < 500000 &&
          (/\.(md|mdx)$/i.test(f.path) || /(?:openapi|swagger).*\.(json|ya?ml)$/i.test(f.path)),
      )
      const docs: Doc[] = []
      let failed = 0
      // Bound server load and report partial indexes instead of hiding failures.
      for (let i = 0; i < Math.min(paths.length, 100); i += 5) {
        if (!active) return
        const batch = await Promise.allSettled(
          paths.slice(i, Math.min(i + 5, 100)).map(async (f) => ({
            path: `${repo}/${f.path}`,
            body: (await explore<{ content: string }>(repo, 'file', { path: f.path, ref: branch })).content,
          })),
        )
        for (const result of batch)
          if (result.status === 'fulfilled') docs.push(result.value)
          else failed++
        if (active) {
          setRemote([...docs])
          setStatus(
            `Indexing repository documentation: ${Math.min(i + 5, paths.length, 100)} / ${Math.min(paths.length, 100)} files processed`,
          )
        }
      }
      if (active) {
        setRemote(docs)
        setStatus(
          `Indexed ${docs.length} repository documents on ${branch}${paths.length > 100 || tree.truncated ? ' (partial: first 100 documents / available tree)' : ''}${failed ? `; ${failed} files could not be read` : ''}.`,
        )
      }
    })()
      .catch((e) => {
        if (active) setStatus(errorText(e))
      })
      .finally(() => {
        if (active) setIndexing(false)
      })
    return () => {
      active = false
    }
  }, [repo, branch, refresh])
  const docs = useMemo(
    () => [
      ...remote,
      ...local,
      ...notes.map((n) => ({ path: `Notes/${n.title || 'Untitled'} [${n.id}]`, body: n.body })),
    ],
    [remote, local, notes],
  )
  const results = docs.filter((d) => !query || (d.path + '\n' + d.body).toLowerCase().includes(query.toLowerCase()))
  const doc = results.find((d) => d.path === selected) || results[0]
  return (
    <div className="foxops">
      <h2>Documentation Center</h2>
      <p>
        Automatically indexes repository READMEs, architecture documents, API schemas, FoxOS text files and developer
        notes.
      </p>
      <div className="ops-row">
        <input
          className="flex-1"
          aria-label="Search documentation"
          placeholder="Search titles and content"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          disabled={indexing || !repo || !branch}
          onClick={() => {
            setIndexing(true)
            setRefresh((n) => n + 1)
          }}
        >
          {indexing ? 'Indexing...' : 'Reindex repository'}
        </button>
        <span>{results.length} documents</span>
      </div>
      {indexing && <LoadingFeedback label={status || 'Indexing repository documentation...'} />}
      <p role="status">{!indexing && (status || 'Select a repository to include its documentation.')}</p>
      <div className="ops-grid">
        <div className="ops-card max-h-[550px] overflow-auto">
          {results.map((d) => (
            <div key={d.path}>
              <button className="my-1 w-full text-left break-all" onClick={() => setSelected(d.path)}>
                {d.path}
              </button>
            </div>
          ))}
        </div>
        <article className="ops-card min-w-0">
          <h3 className="break-all">
            {doc?.path || (indexing ? 'Building documentation index...' : 'No matching documents')}
          </h3>
          {doc && (
            <div
              className="prose prose-invert max-w-none break-words"
              dangerouslySetInnerHTML={{ __html: renderMarkdown(doc.body) }}
            />
          )}
        </article>
      </div>
    </div>
  )
}
