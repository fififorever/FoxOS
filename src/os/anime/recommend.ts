import { anilist, CARD, viewerLists, type ListItem, type ListStatus, type MediaCard } from './anilist'

/**
 * "For you": AniList's community recommendations, seeded from the user's own list.
 *
 * Each show on the list is a seed weighted by how the user felt about it (score relative to their
 * own mean), where it sits (watching > completed > paused > planning; dropped never seeds) and how
 * recently it was touched. A candidate collects (seed weight x community rating) from every seed
 * that recommends it, then gets nudged by how well its genres match the user's taste and by its
 * overall AniList score. Anything already on the list, in any status, is left out.
 */

export type Recommendation = {
  media: MediaCard
  score: number
  /** The seeds that contributed most, strongest first. */
  because: MediaCard[]
}

const STATUS_WEIGHT: Record<ListStatus, number> = {
  CURRENT: 1.2,
  REPEATING: 1.2,
  COMPLETED: 1,
  PAUSED: 0.6,
  PLANNING: 0.25,
  DROPPED: 0,
}
const MAX_SEEDS = 50
const SEEDS_PER_REQUEST = 25
const YEAR = 365 * 86_400

type RecNode = { rating: number; mediaRecommendation: MediaCard | null }

async function recommendationsFor(ids: number[]): Promise<Map<number, RecNode[]>> {
  const out = new Map<number, RecNode[]>()
  for (let i = 0; i < ids.length; i += SEEDS_PER_REQUEST) {
    const data = await anilist<{ Page: { media: { id: number; recommendations: { nodes: RecNode[] } }[] } }>(
      `query ($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids, type: ANIME) { id recommendations(sort: RATING_DESC, perPage: 10) { nodes { rating mediaRecommendation { ${CARD} } } } } } }`,
      { ids: ids.slice(i, i + SEEDS_PER_REQUEST) },
    )
    for (const m of data.Page.media) out.set(m.id, m.recommendations.nodes)
  }
  return out
}

function seedWeights(items: ListItem[], now: number): Map<number, { item: ListItem; weight: number }> {
  const scored = items.filter((i) => i.score > 0)
  const mean = scored.length ? scored.reduce((s, i) => s + i.score, 0) / scored.length : 7
  const seeds = new Map<number, { item: ListItem; weight: number }>()
  for (const item of items) {
    // Unscored shows count as average; each point above or below the user's mean moves it a third.
    const liking = item.score > 0 ? Math.min(2, Math.max(0, 1 + (item.score - mean) / 3)) : 1
    const recency = 0.5 + 0.5 * Math.exp(-(now - item.updatedAt) / YEAR)
    const weight = STATUS_WEIGHT[item.status] * liking * recency
    if (weight > 0) seeds.set(item.media.id, { item, weight })
  }
  return seeds
}

/** 0..1 per genre, from the seed weights of the shows carrying it. */
function genreTaste(seeds: Iterable<{ item: ListItem; weight: number }>): Map<string, number> {
  const taste = new Map<string, number>()
  for (const { item, weight } of seeds) for (const g of item.media.genres) taste.set(g, (taste.get(g) ?? 0) + weight)
  const top = Math.max(1e-9, ...taste.values())
  for (const [g, w] of taste) taste.set(g, w / top)
  return taste
}

export async function recommendFor(userId: number, options: { showAdult: boolean }): Promise<Recommendation[]> {
  const items = await viewerLists(userId)
  const now = Date.now() / 1000
  const seeds = seedWeights(items, now)
  const taste = genreTaste(seeds.values())
  const onList = new Set(items.map((i) => i.media.id))
  const chosen = [...seeds.values()].sort((a, b) => b.weight - a.weight).slice(0, MAX_SEEDS)
  const recs = await recommendationsFor(chosen.map((s) => s.item.media.id))

  const candidates = new Map<number, { media: MediaCard; raw: number; from: { seed: MediaCard; part: number }[] }>()
  for (const { item, weight } of chosen) {
    for (const node of recs.get(item.media.id) ?? []) {
      const media = node.mediaRecommendation
      if (!media || node.rating <= 0 || onList.has(media.id) || (media.isAdult && !options.showAdult)) continue
      const part = weight * Math.log2(1 + node.rating)
      const entry = candidates.get(media.id) ?? { media, raw: 0, from: [] }
      entry.raw += part
      entry.from.push({ seed: item.media, part })
      candidates.set(media.id, entry)
    }
  }

  return [...candidates.values()]
    .map(({ media, raw, from }) => {
      const genreFit = media.genres.length
        ? media.genres.reduce((s, g) => s + (taste.get(g) ?? 0), 0) / media.genres.length
        : 0.5
      const quality = (media.averageScore ?? 60) / 100
      return {
        media,
        score: raw * (0.75 + 0.5 * genreFit) * (0.7 + 0.3 * quality),
        because: from
          .sort((a, b) => b.part - a.part)
          .slice(0, 3)
          .map((f) => f.seed),
      }
    })
    .sort((a, b) => b.score - a.score)
}
