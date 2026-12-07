import { useRef, useState } from 'react'
import { dialogs } from '@/os/ui/dialogs'
import { download, useSaved } from './foxops'

type Column = { id: string; name: string; type: string; primary: boolean; nullable: boolean }
type Node = { id: string; name: string; detail: string; x: number; y: number; columns: Column[] }
type Edge = { id: string; from: string; to: string; label: string; fromColumn?: string; toColumn?: string }
type Design = { id: string; name: string; nodes: Node[]; edges: Edge[] }
const types = ['TEXT', 'VARCHAR(255)', 'INTEGER', 'BIGINT', 'BOOLEAN', 'UUID', 'TIMESTAMP', 'JSONB', 'NUMERIC(12,2)']

export function Designer({ database = false }: { database?: boolean }) {
  const [designs, setDesigns] = useSaved<Design[]>(database ? 'schemas' : 'diagrams', [])
  const [selectedId, setSelectedId] = useState(designs[0]?.id || '')
  const [nodeId, setNodeId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [edgeLabel, setEdgeLabel] = useState('')
  const [fromColumn, setFromColumn] = useState('')
  const [toColumn, setToColumn] = useState('')
  const [output, setOutput] = useState('')
  const canvas = useRef<HTMLDivElement>(null)
  const design = designs.find((d) => d.id === selectedId) || designs[0]
  const node = design?.nodes.find((n) => n.id === nodeId)
  const change = (patch: Partial<Design>) => {
    if (design) setDesigns(designs.map((d) => (d.id === design.id ? { ...d, ...patch } : d)))
  }
  const patchNode = (patch: Partial<Node>) => {
    if (node) change({ nodes: design.nodes.map((n) => (n.id === node.id ? { ...n, ...patch } : n)) })
  }
  const create = async () => {
    const name = (await dialogs.prompt(database ? 'New database schema' : 'New architecture diagram'))?.trim()
    if (name) {
      const d = { id: crypto.randomUUID(), name, nodes: [], edges: [] }
      setDesigns([...designs, d])
      setSelectedId(d.id)
    }
  }
  const add = () => {
    const id = crypto.randomUUID()
    const n: Node = {
      id,
      name: database ? `table_${design.nodes.length + 1}` : 'New component',
      detail: '',
      x: 30 + (design.nodes.length % 3) * 220,
      y: 30 + Math.floor(design.nodes.length / 3) * 150,
      columns: database ? [{ id: crypto.randomUUID(), name: 'id', type: 'UUID', primary: true, nullable: false }] : [],
    }
    change({ nodes: [...design.nodes, n] })
    setNodeId(id)
  }
  const sql = () => {
    if (
      !design.nodes.length ||
      design.nodes.some(
        (n) =>
          !n.name.trim() ||
          !n.columns.length ||
          n.columns.some((c) => !c.name.trim() || !types.includes(c.type)) ||
          new Set(n.columns.map((c) => c.name)).size !== n.columns.length,
      ) ||
      new Set(design.nodes.map((n) => n.name)).size !== design.nodes.length
    )
      throw new Error('Each table needs a unique name and at least one uniquely named column.')
    const quote = (s: string) => '"' + s.replace(/"/g, '""') + '"'
    const ddl = design.nodes
      .map(
        (n) =>
          `CREATE TABLE ${quote(n.name)} (\n${n.columns
            .map((c) => `  ${quote(c.name)} ${c.type}${c.nullable ? '' : ' NOT NULL'}`)
            .concat(
              n.columns.some((c) => c.primary)
                ? [
                    `  PRIMARY KEY (${n.columns
                      .filter((c) => c.primary)
                      .map((c) => quote(c.name))
                      .join(', ')})`,
                  ]
                : [],
            )
            .join(',\n')}\n);`,
      )
      .join('\n\n')
    return (
      ddl +
      '\n\n' +
      design.edges
        .map((e) => {
          const a = design.nodes.find((n) => n.id === e.from)!,
            b = design.nodes.find((n) => n.id === e.to)!
          const ac = a.columns.find((c) => c.id === e.fromColumn)!,
            bc = b.columns.find((c) => c.id === e.toColumn)!
          if (!ac || !bc || !bc.primary || b.columns.filter((c) => c.primary).length !== 1 || ac.type !== bc.type)
            throw new Error(
              'Foreign keys require matching column types and a single-column primary key on the referenced table.',
            )
          return `ALTER TABLE ${quote(a.name)} ADD FOREIGN KEY (${quote(ac.name)}) REFERENCES ${quote(b.name)} (${quote(bc.name)});`
        })
        .join('\n')
    )
  }
  const exportSvg = () => {
    const escape = (s: string) =>
      s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!)
    const width = Math.max(1000, ...design.nodes.map((n) => n.x + 210)),
      height = Math.max(600, ...design.nodes.map((n) => n.y + 130))
    const lines = design.edges
      .map((e) => {
        const a = design.nodes.find((n) => n.id === e.from)!,
          b = design.nodes.find((n) => n.id === e.to)!
        return `<line x1="${a.x + 90}" y1="${a.y + 40}" x2="${b.x + 90}" y2="${b.y + 40}" stroke="#818cf8" stroke-width="2"/><text x="${(a.x + b.x) / 2 + 90}" y="${(a.y + b.y) / 2 + 35}" fill="#94a3b8" font-size="12">${escape(e.label)}</text>`
      })
      .join('')
    download(
      design.name + '.svg',
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#111827"/>${lines}${design.nodes.map((n) => `<rect x="${n.x}" y="${n.y}" width="180" height="85" rx="10" fill="#1e293b" stroke="#818cf8"/><text x="${n.x + 12}" y="${n.y + 25}" fill="white" font-family="sans-serif" font-size="14">${escape(n.name)}</text><text x="${n.x + 12}" y="${n.y + 50}" fill="#94a3b8" font-family="sans-serif" font-size="11">${escape(n.detail.slice(0, 28))}</text>`).join('')}</svg>`,
    )
  }
  return (
    <div className="foxops">
      <h2>{database ? 'Database Designer' : 'Architecture Designer'}</h2>
      <p>
        {database
          ? 'Design PostgreSQL tables, columns, primary keys and foreign keys. Export DDL for review.'
          : 'Map components and their connections. Drag nodes to arrange your system; export an SVG.'}{' '}
        Designs save automatically.
      </p>
      <div className="ops-row">
        <select
          aria-label="Saved design"
          value={design?.id || ''}
          onChange={(e) => {
            setSelectedId(e.target.value)
            setNodeId('')
            setOutput('')
          }}
        >
          <option value="" disabled>
            Choose design
          </option>
          {designs.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <button onClick={() => void create()}>New design</button>
        {design && (
          <>
            <button
              onClick={() =>
                void dialogs.prompt('Rename design', { defaultValue: design.name }).then((name) => {
                  if (name?.trim()) change({ name: name.trim() })
                })
              }
            >
              Rename
            </button>
            <button
              onClick={() =>
                void dialogs.confirm('Delete this design?').then((ok) => {
                  if (ok) {
                    setDesigns(designs.filter((d) => d.id !== design.id))
                    setSelectedId('')
                    setNodeId('')
                  }
                })
              }
            >
              Delete
            </button>
            <button onClick={add}>Add {database ? 'table' : 'component'}</button>
            <button onClick={() => download(design.name + '.json', JSON.stringify(design, null, 2))}>
              Export JSON
            </button>
            {database ? (
              <button
                onClick={() => {
                  try {
                    const text = sql()
                    setOutput(text)
                    download(design.name + '.sql', text)
                  } catch (e) {
                    setOutput(String(e))
                  }
                }}
              >
                Export PostgreSQL DDL
              </button>
            ) : (
              <button onClick={exportSvg}>Export SVG</button>
            )}
          </>
        )}
      </div>
      {design && (
        <>
          <div className="ops-canvas" ref={canvas}>
            <div
              style={{
                position: 'relative',
                width: Math.max(1000, ...design.nodes.map((n) => n.x + 210)),
                height: Math.max(600, ...design.nodes.map((n) => n.y + 350)),
              }}
            >
              <svg className="absolute inset-0 h-full w-full" aria-label="Relationships">
                {design.edges.map((e) => {
                  const a = design.nodes.find((n) => n.id === e.from)!,
                    b = design.nodes.find((n) => n.id === e.to)!
                  return (
                    <g key={e.id}>
                      <line
                        x1={a.x + 90}
                        y1={a.y + 35}
                        x2={b.x + 90}
                        y2={b.y + 35}
                        stroke="currentColor"
                        strokeWidth="2"
                      />
                      <text x={(a.x + b.x) / 2 + 90} y={(a.y + b.y) / 2 + 28} fill="currentColor" fontSize="12">
                        {e.label}
                      </text>
                    </g>
                  )
                })}
              </svg>
              {design.nodes.map((n) => (
                <div
                  key={n.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Edit ${n.name}`}
                  className="ops-node"
                  style={{
                    left: n.x,
                    top: n.y,
                    outline: n.id === nodeId ? '2px solid var(--color-accent)' : undefined,
                  }}
                  onClick={() => setNodeId(n.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setNodeId(n.id)
                    const delta: Record<string, [number, number]> = {
                      ArrowLeft: [-10, 0],
                      ArrowRight: [10, 0],
                      ArrowUp: [0, -10],
                      ArrowDown: [0, 10],
                    }
                    if (delta[e.key]) {
                      e.preventDefault()
                      const [x, y] = delta[e.key]
                      change({
                        nodes: design.nodes.map((a) =>
                          a.id === n.id ? { ...a, x: Math.max(0, a.x + x), y: Math.max(0, a.y + y) } : a,
                        ),
                      })
                    }
                  }}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId)
                    setNodeId(n.id)
                  }}
                  onPointerMove={(e) => {
                    if (!e.currentTarget.hasPointerCapture(e.pointerId) || !canvas.current) return
                    const rect = canvas.current.getBoundingClientRect()
                    change({
                      nodes: design.nodes.map((a) =>
                        a.id === n.id
                          ? {
                              ...a,
                              x: Math.max(0, e.clientX - rect.left + canvas.current!.scrollLeft - 90),
                              y: Math.max(0, e.clientY - rect.top + canvas.current!.scrollTop - 20),
                            }
                          : a,
                      ),
                    })
                  }}
                  onPointerUp={(e) => {
                    if (e.currentTarget.hasPointerCapture(e.pointerId))
                      e.currentTarget.releasePointerCapture(e.pointerId)
                  }}
                >
                  <strong>{n.name}</strong>
                  {database ? (
                    n.columns.map((c) => (
                      <div key={c.id} className="text-xs">
                        {c.primary ? '◆ ' : ''}
                        {c.name}: {c.type}
                      </div>
                    ))
                  ) : (
                    <div className="text-xs">{n.detail}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
          {node && (
            <section className="ops-card">
              <h3>Edit {database ? 'table' : 'component'}</h3>
              <div className="ops-row">
                <input aria-label="Name" value={node.name} onChange={(e) => patchNode({ name: e.target.value })} />
                <input
                  aria-label="Description"
                  value={node.detail}
                  onChange={(e) => patchNode({ detail: e.target.value })}
                />
                <button
                  onClick={() => {
                    change({
                      nodes: design.nodes.filter((n) => n.id !== node.id),
                      edges: design.edges.filter((e) => e.from !== node.id && e.to !== node.id),
                    })
                    setNodeId('')
                  }}
                >
                  Remove
                </button>
              </div>
              {database && (
                <>
                  {node.columns.map((c) => (
                    <div key={c.id} className="ops-row">
                      <input
                        aria-label="Column name"
                        value={c.name}
                        onChange={(e) =>
                          patchNode({
                            columns: node.columns.map((a) => (a.id === c.id ? { ...a, name: e.target.value } : a)),
                          })
                        }
                      />
                      <select
                        aria-label="Column type"
                        value={c.type}
                        onChange={(e) =>
                          patchNode({
                            columns: node.columns.map((a) => (a.id === c.id ? { ...a, type: e.target.value } : a)),
                          })
                        }
                      >
                        {types.map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                      <label>
                        <input
                          type="checkbox"
                          checked={c.primary}
                          onChange={(e) =>
                            patchNode({
                              columns: node.columns.map((a) =>
                                a.id === c.id
                                  ? { ...a, primary: e.target.checked, nullable: e.target.checked ? false : a.nullable }
                                  : a,
                              ),
                            })
                          }
                        />
                        Primary key
                      </label>
                      <label>
                        <input
                          type="checkbox"
                          checked={c.nullable}
                          disabled={c.primary}
                          onChange={(e) =>
                            patchNode({
                              columns: node.columns.map((a) =>
                                a.id === c.id ? { ...a, nullable: e.target.checked } : a,
                              ),
                            })
                          }
                        />
                        Nullable
                      </label>
                      <button
                        onClick={() => {
                          change({
                            nodes: design.nodes.map((n) =>
                              n.id === node.id ? { ...n, columns: n.columns.filter((a) => a.id !== c.id) } : n,
                            ),
                            edges: design.edges.filter((e) => e.fromColumn !== c.id && e.toColumn !== c.id),
                          })
                        }}
                      >
                        Remove column
                      </button>
                    </div>
                  ))}
                  <button
                    onClick={() =>
                      patchNode({
                        columns: [
                          ...node.columns,
                          {
                            id: crypto.randomUUID(),
                            name: 'column_' + (node.columns.length + 1),
                            type: 'TEXT',
                            primary: false,
                            nullable: true,
                          },
                        ],
                      })
                    }
                  >
                    Add column
                  </button>
                </>
              )}
            </section>
          )}
          <h3>{database ? 'Foreign keys' : 'Connections'}</h3>
          <div className="ops-row">
            <select
              aria-label="From node"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value)
                setFromColumn('')
              }}
            >
              <option value="">From</option>
              {design.nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
            {database && (
              <select aria-label="From column" value={fromColumn} onChange={(e) => setFromColumn(e.target.value)}>
                <option value="">Column</option>
                {design.nodes
                  .find((n) => n.id === from)
                  ?.columns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            )}
            <select
              aria-label="To node"
              value={to}
              onChange={(e) => {
                setTo(e.target.value)
                setToColumn('')
              }}
            >
              <option value="">To</option>
              {design.nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
            {database && (
              <select aria-label="Referenced column" value={toColumn} onChange={(e) => setToColumn(e.target.value)}>
                <option value="">Primary key</option>
                {design.nodes
                  .find((n) => n.id === to)
                  ?.columns.filter(
                    (c) =>
                      c.primary && design.nodes.find((n) => n.id === to)!.columns.filter((v) => v.primary).length === 1,
                  )
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            )}
            <input
              aria-label="Connection label"
              placeholder="Label"
              value={edgeLabel}
              onChange={(e) => setEdgeLabel(e.target.value)}
            />
            <button
              disabled={
                !design.nodes.some((n) => n.id === from) ||
                !design.nodes.some((n) => n.id === to) ||
                (database &&
                  (!design.nodes.find((n) => n.id === from)?.columns.some((c) => c.id === fromColumn) ||
                    !design.nodes.find((n) => n.id === to)?.columns.some((c) => c.id === toColumn && c.primary) ||
                    design.nodes.find((n) => n.id === to)?.columns.filter((c) => c.primary).length !== 1))
              }
              onClick={() =>
                change({
                  edges: [
                    ...design.edges,
                    { id: crypto.randomUUID(), from, to, label: edgeLabel, fromColumn, toColumn },
                  ],
                })
              }
            >
              Connect
            </button>
          </div>
          {design.edges.map((e) => (
            <div key={e.id} className="ops-row">
              <span>
                {design.nodes.find((n) => n.id === e.from)?.name} → {design.nodes.find((n) => n.id === e.to)?.name}{' '}
                {e.label}
              </span>
              <button onClick={() => change({ edges: design.edges.filter((a) => a.id !== e.id) })}>
                Remove connection
              </button>
            </div>
          ))}
          {output && <pre>{output}</pre>}
        </>
      )}
    </div>
  )
}
