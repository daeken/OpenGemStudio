import type { DesignFolder } from './catalog'

interface DirectoryPicker {
  showDirectoryPicker?: (options: { mode: 'read'; id: string }) => Promise<DesignFolder>
}
const picker = window as Window & DirectoryPicker
export const shortcutsAvailable = (() => {
  try {
    return !!picker.showDirectoryPicker && typeof indexedDB !== 'undefined'
  } catch {
    return false
  }
})()
export function pickDirectory() {
  return picker.showDirectoryPicker!({ mode: 'read', id: 'opengemstudio-library' })
}
export async function reopenDirectory(dir: DesignFolder) {
  // Call in the button handler while user activation is available. A grant
  // from a previous visit may have expired, or the user may have revoked it.
  if (dir.requestPermission && (await dir.requestPermission({ mode: 'read' })) !== 'granted')
    throw new Error('Read access was declined. Reopen to try again, or forget this shortcut.')
  return dir
}

const storeName = 'folders'
const slot = 'collection'

// Store a single structured-cloned directory handle, never file contents.
// Use the transaction's completion to confirm persistence, not request success.
export function shortcut(action: 'read' | 'forget'): Promise<DesignFolder | undefined>
export function shortcut(action: 'remember', dir: DesignFolder): Promise<DesignFolder | undefined>
export function shortcut(action: 'read' | 'remember' | 'forget', dir?: DesignFolder) {
  return new Promise<DesignFolder | undefined>((resolve, reject) => {
    const opening = indexedDB.open('OpenGemStudio-shortcuts', 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore(storeName)
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => {
      const db = opening.result
      try {
        const tx = db.transaction(storeName, action === 'read' ? 'readonly' : 'readwrite')
        const store = tx.objectStore(storeName)
        const read = action === 'read' ? store.get(slot) : undefined
        if (action === 'remember') store.put(dir, slot)
        if (action === 'forget') store.delete(slot)
        tx.onabort = () => reject(tx.error || new Error('Could not update the folder shortcut.'))
        tx.oncomplete = () => resolve(read?.result ?? dir)
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}
