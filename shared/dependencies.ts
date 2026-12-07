export type Dependency = { name: string; version: string; exact: boolean }
export function npmDependencies(text: string): Dependency[] {
  const data = JSON.parse(text)
  if (!data || typeof data !== 'object') throw new Error('Expected a package.json or package-lock.json object.')
  const found = new Map<string, Dependency>()
  const add = (name: string, version: unknown) => {
    if (typeof version !== 'string' || !/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(name)) return
    found.set(`${name}@${version}`, {
      name,
      version,
      exact: /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(version),
    })
  }
  if (data.packages && typeof data.packages === 'object') {
    for (const [path, entry] of Object.entries(data.packages)) {
      if (!path || !entry || typeof entry !== 'object') continue
      add(path.split('node_modules/').at(-1)!, (entry as { version?: unknown }).version)
    }
  } else if (data.lockfileVersion) {
    const walk = (deps: Record<string, { version?: unknown; dependencies?: unknown }>) => {
      for (const [name, entry] of Object.entries(deps || {})) {
        add(name, entry.version)
        if (entry.dependencies) walk(entry.dependencies as typeof deps)
      }
    }
    walk(data.dependencies)
  } else {
    for (const group of ['dependencies', 'devDependencies', 'optionalDependencies'])
      for (const [name, version] of Object.entries(data[group] || {})) add(name, version)
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function olderThan(version: string, latest: string): boolean | null {
  if (!/^\d+\.\d+\.\d+$/.test(version) || !/^\d+\.\d+\.\d+$/.test(latest)) return null
  const a = version.split('.').map(Number),
    b = latest.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] < b[i]
  }
  return false
}
