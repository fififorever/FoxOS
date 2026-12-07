export type Wallpaper = { id: string; name: string; background: string }

const svg = (markup: string) => `url("data:image/svg+xml;utf8,${encodeURIComponent(markup)}")`

/** Large, faint geometric fox mark used by the default wallpaper. */
const foxLines =
  svg(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 1000' preserveAspectRatio='xMidYMid slice'>
<g fill='none' stroke='#ff7a3d' stroke-linejoin='round' stroke-linecap='round'>
<path d='M1010 250 L1140 470 L1250 400 L1360 470 L1490 250 L1440 560 L1250 720 L1060 560 Z' stroke-opacity='0.16' stroke-width='2'/>
<path d='M1140 470 L1250 610 L1360 470' stroke-opacity='0.12' stroke-width='2'/>
<path d='M1060 560 L1250 610 L1440 560' stroke-opacity='0.08' stroke-width='1.5'/>
<path d='M1010 250 L1060 560 M1490 250 L1440 560' stroke-opacity='0.06' stroke-width='1.5'/>
</g>
<g fill='#ff7a3d' fill-opacity='0.35'><circle cx='1195' cy='520' r='5'/><circle cx='1305' cy='520' r='5'/></g>
</svg>`)

const grid = svg(
  `<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48'><path d='M48 0H0V48' fill='none' stroke='#ffffff' stroke-opacity='0.025'/></svg>`,
)

export const WALLPAPERS: Wallpaper[] = [
  {
    id: 'ember',
    name: 'Ember',
    background: `${foxLines} center / cover no-repeat, radial-gradient(1200px 700px at 78% 70%, rgba(255,122,61,0.16), transparent 60%), radial-gradient(900px 600px at 10% 0%, rgba(80,96,160,0.18), transparent 60%), ${grid}, linear-gradient(160deg, #0c0e14 0%, #10131b 55%, #151019 100%)`,
  },
  {
    id: 'midnight',
    name: 'Midnight',
    background: `radial-gradient(1000px 600px at 20% 20%, rgba(70,110,255,0.20), transparent 60%), radial-gradient(800px 600px at 85% 85%, rgba(140,80,255,0.16), transparent 60%), ${grid}, linear-gradient(180deg, #080a12, #0d1020)`,
  },
  {
    id: 'aurora',
    name: 'Aurora',
    background: `radial-gradient(900px 500px at 30% 100%, rgba(40,200,160,0.22), transparent 65%), radial-gradient(800px 500px at 80% 0%, rgba(60,140,255,0.18), transparent 60%), linear-gradient(180deg, #071216, #0a1a1d)`,
  },
  {
    id: 'dusk',
    name: 'Dusk',
    background: `radial-gradient(1100px 600px at 50% 110%, rgba(255,110,80,0.30), transparent 60%), radial-gradient(900px 500px at 50% -10%, rgba(120,70,170,0.30), transparent 60%), linear-gradient(180deg, #140d1c, #1d1218)`,
  },
  {
    id: 'graphite',
    name: 'Graphite',
    background: `${grid}, linear-gradient(180deg, #16171b, #1d1f24)`,
  },
  {
    id: 'paper',
    name: 'Paper',
    background: `radial-gradient(900px 600px at 80% 80%, rgba(255,122,61,0.14), transparent 60%), linear-gradient(180deg, #eceae6, #dedbd5)`,
  },
]

export function wallpaperBackground(id: string, custom: string | null): string {
  if (id === 'custom' && custom) return `url("${custom}") center / cover no-repeat, #111`
  return (WALLPAPERS.find((w) => w.id === id) ?? WALLPAPERS[0]).background
}

export const ACCENTS = ['#ff7a3d', '#f5b342', '#f25f7a', '#a77bf3', '#5b8cff', '#2fc4b2', '#5ccf6e']
