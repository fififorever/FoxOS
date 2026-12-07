import { Router } from 'express'
import { requireAuth } from './auth.ts'
import { requireApp } from './appAccess.ts'
import { olderThan, type Dependency } from '../shared/dependencies.ts'

export const foxopsRouter = Router()
foxopsRouter.use(requireAuth, requireApp('developer'))
foxopsRouter.post('/dependencies', async (req, res) => {
  const entries: unknown = req.body.dependencies
  if (
    !Array.isArray(entries) ||
    entries.length > 100 ||
    entries.some(
      (d) =>
        !d ||
        typeof d.name !== 'string' ||
        !/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(d.name) ||
        typeof d.version !== 'string' ||
        d.version.length > 150,
    )
  )
    return void res.status(400).json({ error: 'Provide up to 100 valid npm dependencies.' })
  const dependencies = (entries as Dependency[]).map((d) => ({
    name: d.name,
    version: d.version,
    exact: /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(d.version),
  }))
  try {
    const exact = dependencies.filter((d) => d.exact)
    let advisories: { vulns?: { id: string; modified: string }[] }[] = []
    let advisoryError = ''
    if (exact.length) {
      try {
        const response = await fetch('https://api.osv.dev/v1/querybatch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            queries: exact.map((d) => ({ package: { name: d.name, ecosystem: 'npm' }, version: d.version })),
          }),
          signal: AbortSignal.timeout(20000),
          redirect: 'error',
        })
        if (!response.ok) throw new Error('OSV returned ' + response.status)
        advisories = ((await response.json()) as { results: typeof advisories }).results
        if (!Array.isArray(advisories) || advisories.length !== exact.length) throw new Error('Incomplete OSV response')
      } catch {
        advisoryError = 'Vulnerability lookup unavailable; results are not a clean scan.'
      }
    }
    const results = []
    for (let i = 0; i < dependencies.length; i += 8) {
      results.push(
        ...(await Promise.all(
          dependencies.slice(i, i + 8).map(async (d) => {
            let latest: string | null = null
            try {
              const r = await fetch('https://registry.npmjs.org/' + encodeURIComponent(d.name) + '/latest', {
                signal: AbortSignal.timeout(8000),
                redirect: 'error',
              })
              if (r.ok) latest = ((await r.json()) as { version: string }).version
            } catch {
              /* report unavailable per package */
            }
            return {
              ...d,
              latest,
              outdated: latest && d.exact ? olderThan(d.version, latest) : null,
              vulnerabilities:
                d.exact && !advisoryError
                  ? advisories[exact.findIndex((e) => e.name === d.name && e.version === d.version)]?.vulns?.map(
                      (v) => v.id,
                    ) || []
                  : null,
            }
          }),
        )),
      )
    }
    res.json({ results, advisoryError, checkedAt: Date.now() })
  } catch {
    res.status(502).json({ error: 'Dependency services could not be reached.' })
  }
})
