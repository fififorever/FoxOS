export type NodeKind = 'dir' | 'file'

export type FsNode = {
  id: string
  parentId: string | null
  name: string
  kind: NodeKind
  mime: string
  size: number
  /** Text content, or a data: URL for binary files. Directories have none. */
  content?: string
  created: number
  modified: number
  /** Original location of an item sitting in the Trash. */
  trashedFrom?: string
}

export type Entry = Omit<FsNode, 'content'> & { path: string }

export type FileCategory = 'text' | 'image' | 'audio' | 'other'

export type FsErrorCode = 'ENOENT' | 'EEXIST' | 'ENOTDIR' | 'EISDIR' | 'ENOTEMPTY' | 'EINVAL' | 'EPERM'

export class FsError extends Error {
  constructor(
    readonly code: FsErrorCode,
    message: string,
  ) {
    super(message)
  }
}

export interface FileSystemService {
  list(path: string): Promise<Entry[]>
  read(path: string): Promise<string>
  write(path: string, data: string | Blob): Promise<void>
  mkdir(path: string, options?: { recursive?: boolean }): Promise<void>
  delete(path: string): Promise<void>
  move(source: string, destination: string): Promise<string>
  copy(source: string, destination: string): Promise<string>
}
