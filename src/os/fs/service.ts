import { create } from 'zustand'
import { uid } from '@/lib/id'
import { persist, storage } from '../storage'
import { mimeFromName, isTextMime } from './mime'
import { basename, dirname, isInside, joinPath, splitPath } from './path'
import { buildSeed } from './seed'
import { FsError, type Entry, type FileSystemService, type FsNode } from './types'

export const ROOT_ID = 'root'
export const TRASH_PATH = '/Trash'
/** Top-level folders that cannot be renamed, moved or deleted. */
export const SYSTEM_FOLDERS = ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Trash']

/** Bumped on every mutation so React views can re-read the filesystem. */
export const useFsVersion = create<{ version: number }>(() => ({ version: 0 }))

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

function contentSize(content: string, mime: string): number {
  if (isTextMime(mime) || !content.startsWith('data:')) return new TextEncoder().encode(content).length
  const base64 = content.slice(content.indexOf(',') + 1)
  return Math.floor((base64.length * 3) / 4)
}

/**
 * The FoxOS virtual filesystem. The whole tree is held in memory (FoxOS volumes are small)
 * and every mutation is written through to the active storage driver.
 */
class VirtualFileSystem implements FileSystemService {
  private nodes = new Map<string, FsNode>()
  private children = new Map<string, Set<string>>()

  async load(): Promise<void> {
    const records = await storage().getAll<FsNode>('fs')
    if (!records.some((node) => node.id === ROOT_ID)) {
      const seed = buildSeed()
      this.index(seed)
      await persist.put('fs', seed)
    } else {
      this.index(records)
    }
  }

  private index(records: FsNode[]) {
    this.nodes.clear()
    this.children.clear()
    for (const node of records) this.nodes.set(node.id, node)
    for (const node of records) if (node.parentId) this.childSet(node.parentId).add(node.id)
    this.bump()
  }

  private childSet(id: string) {
    let set = this.children.get(id)
    if (!set) this.children.set(id, (set = new Set()))
    return set
  }

  private bump() {
    useFsVersion.setState((s) => ({ version: s.version + 1 }))
  }

  private save(...nodes: FsNode[]) {
    void persist.put('fs', nodes)
    this.bump()
  }

  // ---- lookup -------------------------------------------------------------

  private nodeAt(path: string): FsNode | undefined {
    let node = this.nodes.get(ROOT_ID)
    for (const part of splitPath(path)) {
      if (!node || node.kind !== 'dir') return undefined
      const childId: string | undefined = Array.from(this.children.get(node.id) ?? []).find(
        (id) => this.nodes.get(id)?.name === part,
      )
      node = childId ? this.nodes.get(childId) : undefined
    }
    return node
  }

  private require(path: string): FsNode {
    const node = this.nodeAt(path)
    if (!node) throw new FsError('ENOENT', `No such file or directory: ${path}`)
    return node
  }

  private requireDir(path: string): FsNode {
    const node = this.require(path)
    if (node.kind !== 'dir') throw new FsError('ENOTDIR', `Not a directory: ${path}`)
    return node
  }

  pathOf(node: FsNode): string {
    const parts: string[] = []
    let current: FsNode | undefined = node
    while (current && current.parentId) {
      parts.unshift(current.name)
      current = this.nodes.get(current.parentId)
    }
    return '/' + parts.join('/')
  }

  private toEntry(node: FsNode): Entry {
    const { content: _content, ...meta } = node
    return { ...meta, path: this.pathOf(node) }
  }

  private childNodes(id: string): FsNode[] {
    return Array.from(this.children.get(id) ?? [], (cid) => this.nodes.get(cid)!).filter(Boolean)
  }

  private descendants(node: FsNode): FsNode[] {
    const out: FsNode[] = [node]
    for (const child of this.childNodes(node.id)) out.push(...this.descendants(child))
    return out
  }

  private assertMutable(path: string) {
    const parts = splitPath(path)
    if (parts.length === 0 || (parts.length === 1 && SYSTEM_FOLDERS.includes(parts[0]))) {
      throw new FsError('EPERM', `"${path}" is a protected system location`)
    }
  }

  private validateName(name: string) {
    if (!name || name === '.' || name === '..' || name.includes('/')) {
      throw new FsError('EINVAL', `Invalid name: "${name}"`)
    }
  }

  // ---- synchronous queries (for rendering) -------------------------------

  exists(path: string): boolean {
    return this.nodeAt(path) !== undefined
  }

  stat(path: string): Entry | undefined {
    const node = this.nodeAt(path)
    return node ? this.toEntry(node) : undefined
  }

  listSync(path: string): Entry[] {
    return this.childNodes(this.requireDir(path).id).map((node) => this.toEntry(node))
  }

  readSync(path: string): string {
    const node = this.require(path)
    if (node.kind === 'dir') throw new FsError('EISDIR', `Is a directory: ${path}`)
    return node.content ?? ''
  }

  /** Total size of a file, or of everything inside a directory. */
  sizeOf(path: string): number {
    return this.descendants(this.require(path)).reduce((sum, node) => sum + node.size, 0)
  }

  stats() {
    let files = 0
    let dirs = 0
    let bytes = 0
    for (const node of this.nodes.values()) {
      if (node.kind === 'dir') dirs++
      else files++
      bytes += node.size
    }
    return { files, dirs: dirs - 1, bytes }
  }

  search(query: string, limit = 50): Entry[] {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const results: Entry[] = []
    for (const node of this.nodes.values()) {
      if (node.id === ROOT_ID || !node.name.toLowerCase().includes(q)) continue
      results.push(this.toEntry(node))
      if (results.length >= limit) break
    }
    return results
  }

  /** Returns "name", "name 2", "name 3"... whichever is free in the directory. */
  uniqueName(dirPath: string, name: string): string {
    const dot = name.lastIndexOf('.')
    const stem = dot > 0 ? name.slice(0, dot) : name
    const ext = dot > 0 ? name.slice(dot) : ''
    let candidate = name
    for (let i = 2; this.exists(joinPath(dirPath, candidate)); i++) candidate = `${stem} ${i}${ext}`
    return candidate
  }

  // ---- FileSystemService --------------------------------------------------

  async list(path: string) {
    return this.listSync(path)
  }

  async read(path: string) {
    return this.readSync(path)
  }

  async write(path: string, data: string | Blob): Promise<void> {
    const parent = this.requireDir(dirname(path))
    const name = basename(path)
    this.validateName(name)
    const existing = this.nodeAt(path)
    if (existing?.kind === 'dir') throw new FsError('EISDIR', `Is a directory: ${path}`)
    const mime = data instanceof Blob && data.type ? data.type : (existing?.mime ?? mimeFromName(name))
    const content = typeof data === 'string' ? data : await blobToDataUrl(data)
    const now = Date.now()
    const node: FsNode = existing
      ? { ...existing, content, mime, size: contentSize(content, mime), modified: now }
      : {
          id: uid(),
          parentId: parent.id,
          name,
          kind: 'file',
          mime,
          size: contentSize(content, mime),
          content,
          created: now,
          modified: now,
        }
    this.nodes.set(node.id, node)
    this.childSet(parent.id).add(node.id)
    this.save(node)
  }

  async mkdir(path: string, options: { recursive?: boolean } = {}): Promise<void> {
    if (this.exists(path)) {
      if (options.recursive && this.require(path).kind === 'dir') return
      throw new FsError('EEXIST', `Already exists: ${path}`)
    }
    const parentPath = dirname(path)
    if (!this.exists(parentPath)) {
      if (!options.recursive) throw new FsError('ENOENT', `No such directory: ${parentPath}`)
      await this.mkdir(parentPath, options)
    }
    const parent = this.requireDir(parentPath)
    const name = basename(path)
    this.validateName(name)
    const now = Date.now()
    const node: FsNode = {
      id: uid(),
      parentId: parent.id,
      name,
      kind: 'dir',
      mime: 'inode/directory',
      size: 0,
      created: now,
      modified: now,
    }
    this.nodes.set(node.id, node)
    this.childSet(parent.id).add(node.id)
    this.save(node)
  }

  /** Permanently deletes a file or directory tree. */
  async delete(path: string): Promise<void> {
    this.assertMutable(path)
    const node = this.require(path)
    const doomed = this.descendants(node)
    for (const n of doomed) {
      this.nodes.delete(n.id)
      this.children.delete(n.id)
    }
    this.children.get(node.parentId!)?.delete(node.id)
    void persist.delete(
      'fs',
      doomed.map((n) => n.id),
    )
    this.bump()
  }

  /**
   * Moves source to destination. If destination is an existing directory the item is moved
   * into it, otherwise destination is the new path (which also covers renaming).
   */
  async move(source: string, destination: string): Promise<string> {
    this.assertMutable(source)
    const node = this.require(source)
    const target = this.targetFor(source, destination)
    if (target === source) return source
    if (node.kind === 'dir' && isInside(dirname(target), source)) {
      throw new FsError('EINVAL', 'Cannot move a folder into itself')
    }
    if (this.exists(target)) throw new FsError('EEXIST', `Already exists: ${target}`)
    const parent = this.requireDir(dirname(target))
    const name = basename(target)
    this.validateName(name)
    this.children.get(node.parentId!)?.delete(node.id)
    const moved: FsNode = { ...node, parentId: parent.id, name, modified: Date.now() }
    if (!isInside(target, TRASH_PATH)) delete moved.trashedFrom
    this.nodes.set(node.id, moved)
    this.childSet(parent.id).add(node.id)
    this.save(moved)
    return target
  }

  async rename(path: string, newName: string): Promise<string> {
    this.validateName(newName)
    return this.move(path, joinPath(dirname(path), newName))
  }

  async copy(source: string, destination: string): Promise<string> {
    const node = this.require(source)
    let target = this.targetFor(source, destination)
    if (node.kind === 'dir' && isInside(dirname(target), source)) {
      throw new FsError('EINVAL', 'Cannot copy a folder into itself')
    }
    // Copying onto itself (e.g. paste in the same folder) produces "name 2".
    if (this.exists(target)) target = joinPath(dirname(target), this.uniqueName(dirname(target), basename(target)))
    const parent = this.requireDir(dirname(target))
    const now = Date.now()
    const created: FsNode[] = []
    const clone = (src: FsNode, parentId: string, name: string) => {
      const copy: FsNode = { ...src, id: uid(), parentId, name, created: now, modified: now }
      delete copy.trashedFrom
      this.nodes.set(copy.id, copy)
      this.childSet(parentId).add(copy.id)
      created.push(copy)
      for (const child of this.childNodes(src.id)) clone(child, copy.id, child.name)
    }
    clone(node, parent.id, basename(target))
    void persist.put('fs', created)
    this.bump()
    return target
  }

  private targetFor(source: string, destination: string) {
    const destNode = this.nodeAt(destination)
    return destNode?.kind === 'dir' ? joinPath(destination, basename(source)) : destination
  }

  // ---- Trash --------------------------------------------------------------

  async trash(path: string): Promise<void> {
    this.assertMutable(path)
    if (isInside(path, TRASH_PATH)) return this.delete(path)
    const name = this.uniqueName(TRASH_PATH, basename(path))
    const target = await this.move(path, joinPath(TRASH_PATH, name))
    const node = this.require(target)
    const updated = { ...node, trashedFrom: path }
    this.nodes.set(node.id, updated)
    this.save(updated)
  }

  async restore(path: string): Promise<string> {
    const node = this.require(path)
    const original = node.trashedFrom ?? joinPath('/Documents', node.name)
    const dir = this.exists(dirname(original)) ? dirname(original) : '/Documents'
    return this.move(path, joinPath(dir, this.uniqueName(dir, basename(original))))
  }

  async emptyTrash(): Promise<number> {
    const items = this.listSync(TRASH_PATH)
    for (const item of items) await this.delete(item.path)
    return items.length
  }

  // ---- whole-volume operations -------------------------------------------

  exportNodes(): FsNode[] {
    return Array.from(this.nodes.values())
  }

  async replaceAll(nodes: FsNode[]): Promise<void> {
    await persist.clear('fs')
    await persist.put('fs', nodes)
    this.index(nodes)
  }

  async reset(): Promise<void> {
    await this.replaceAll(buildSeed())
  }
}

export const fs = new VirtualFileSystem()
