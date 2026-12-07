import { create } from 'zustand'
import { fs } from './service'
import { basename, dirname, joinPath } from './path'

type FileClipboard = {
  paths: string[]
  mode: 'copy' | 'cut'
  set: (paths: string[], mode: 'copy' | 'cut') => void
  clear: () => void
}

/** Shared file clipboard so copy in one Files window can be pasted in another, or on the desktop. */
export const useFileClipboard = create<FileClipboard>((set) => ({
  paths: [],
  mode: 'copy',
  set: (paths, mode) => set({ paths, mode }),
  clear: () => set({ paths: [] }),
}))

export async function pasteInto(targetDir: string): Promise<string[]> {
  const { paths, mode, clear } = useFileClipboard.getState()
  const results: string[] = []
  for (const path of paths) {
    if (!fs.exists(path)) continue
    if (mode === 'cut') {
      if (dirname(path) === targetDir) continue
      const name = fs.uniqueName(targetDir, basename(path))
      results.push(await fs.move(path, joinPath(targetDir, name)))
    } else {
      results.push(await fs.copy(path, joinPath(targetDir, basename(path))))
    }
  }
  if (mode === 'cut') clear()
  return results
}
