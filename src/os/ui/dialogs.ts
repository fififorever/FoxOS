import { create } from 'zustand'

export type PickItem = { id: string; label: string; detail?: string }

type DialogRequest = { id: number } & (
  | {
      kind: 'prompt'
      title: string
      message?: string
      defaultValue: string
      confirmLabel: string
      secret: boolean
      multiline: boolean
      resolve: (value: string | null) => void
    }
  | {
      kind: 'pick'
      title: string
      message?: string
      items: PickItem[]
      multiple: boolean
      selected: string[]
      emptyText: string
      confirmLabel: string
      resolve: (value: string[] | null) => void
    }
  | {
      kind: 'confirm'
      title: string
      message?: string
      confirmLabel: string
      danger: boolean
      resolve: (value: boolean) => void
    }
)

let nextId = 0

type DialogState = {
  current: DialogRequest | null
  queue: DialogRequest[]
  push: (request: DialogRequest) => void
  finish: () => void
}

export const useDialogs = create<DialogState>((set, get) => ({
  current: null,
  queue: [],
  push: (request) => (get().current ? set({ queue: [...get().queue, request] }) : set({ current: request })),
  finish: () => {
    const [next, ...rest] = get().queue
    set({ current: next ?? null, queue: rest })
  },
}))

/** System modal dialogs, usable from anywhere (apps, terminal, shell). */
export const dialogs = {
  prompt(
    title: string,
    options: {
      message?: string
      defaultValue?: string
      confirmLabel?: string
      /** Masks input, for passwords. */
      secret?: boolean
      /** Multi-line text area; Ctrl+Enter confirms. */
      multiline?: boolean
    } = {},
  ) {
    return new Promise<string | null>((resolve) =>
      useDialogs.getState().push({
        id: nextId++,
        kind: 'prompt',
        title,
        message: options.message,
        defaultValue: options.defaultValue ?? '',
        confirmLabel: options.confirmLabel ?? 'OK',
        secret: options.secret ?? false,
        multiline: options.multiline ?? false,
        resolve,
      }),
    )
  },
  confirm(title: string, options: { message?: string; confirmLabel?: string; danger?: boolean } = {}) {
    return new Promise<boolean>((resolve) =>
      useDialogs.getState().push({
        id: nextId++,
        kind: 'confirm',
        title,
        message: options.message,
        confirmLabel: options.confirmLabel ?? 'OK',
        danger: options.danger ?? false,
        resolve,
      }),
    )
  },
  /** Searchable list picker. Resolves to the chosen ids, or null when cancelled. */
  pick(
    title: string,
    items: PickItem[],
    options: {
      message?: string
      multiple?: boolean
      selected?: string[]
      emptyText?: string
      confirmLabel?: string
    } = {},
  ) {
    return new Promise<string[] | null>((resolve) =>
      useDialogs.getState().push({
        id: nextId++,
        kind: 'pick',
        title,
        message: options.message,
        items,
        multiple: options.multiple ?? false,
        selected: options.selected ?? [],
        emptyText: options.emptyText ?? 'Nothing to choose from yet.',
        confirmLabel: options.confirmLabel ?? 'Choose',
        resolve,
      }),
    )
  },
}
