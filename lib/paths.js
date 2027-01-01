import { randomUUID } from 'node:crypto'
import { lstat, mkdir, rename, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const defaultDir = () => process.env.RURIKO_DREAM_DIR || join(homedir(), '.ruriko-dreaming')

export async function privateDir(path) {
  await mkdir(path, { recursive:true, mode:0o700 })
  const info = await lstat(path)
  if (!info.isDirectory() || (process.platform !== 'win32' && (info.mode & 0o077))) throw new Error('PRIVATE_DIR_REQUIRED')
}

export async function replace(path, text) {
  const temp = path + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(temp, text, {mode:0o600, flag:'wx', flush:true})
    await rename(temp, path)
  } finally { await unlink(temp).catch(() => {}) }
}
