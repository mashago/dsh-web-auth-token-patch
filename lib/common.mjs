// Shared plumbing: locating the installed dsh and the compiled file a set names.
//
// Sets live under sets/<id>/ and never resolve paths themselves; they name a
// file relative to `<dsh>/node_modules/@deepseek-ai` and this module turns that
// into an absolute path, so every set behaves the same.

import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

export const DSH_PACKAGE = '@deepseek-ai/dsh'
const MODULES_SCOPE = path.join('node_modules', '@deepseek-ai')

/** Print a loud failure and exit non-zero. */
export function fail(message) {
  process.stderr.write(`error: ${message}\n`)
  process.exit(1)
}

/** Print a non-fatal warning. */
export function warn(message) {
  process.stderr.write(`warning: ${message}\n`)
}

/** Read and parse one JSON file; undefined when it is missing or malformed. */
export function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
}

/** Whether `candidate` is an existing regular file. */
export function isFile(candidate) {
  try {
    return fs.statSync(candidate).isFile()
  } catch {
    return false
  }
}

function packageName(dir) {
  const manifest = readJson(path.join(dir, 'package.json'))
  return typeof manifest?.name === 'string' ? manifest.name : undefined
}

/** Version of the package rooted at `dir`, or 'unknown'. */
export function packageVersion(dir) {
  const manifest = readJson(path.join(dir, 'package.json'))
  return typeof manifest?.version === 'string' ? manifest.version : 'unknown'
}

/** Nearest ancestor directory of `start` whose package.json names `name`. */
function nearestPackage(startDir, name) {
  let dir = path.resolve(startDir)
  for (;;) {
    if (packageName(dir) === name) return dir
    const parent = path.dirname(dir)
    if (parent === dir) return undefined
    dir = parent
  }
}

function onPath(name) {
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (dir === '') continue
    const candidate = path.join(dir, name)
    if (isFile(candidate)) return candidate
  }
  return undefined
}

/**
 * Resolve the dsh package directory to patch.
 * Explicit path first, then `dsh` on PATH, then this Node's global prefix.
 */
export function resolveDshRoot(explicit) {
  if (explicit !== undefined) {
    const resolved = path.resolve(explicit)
    const found = isFile(resolved)
      ? nearestPackage(path.dirname(fs.realpathSync(resolved)), DSH_PACKAGE)
      : nearestPackage(resolved, DSH_PACKAGE)
    if (found !== undefined) return found
    for (const candidate of [
      path.join(resolved, '@deepseek-ai', 'dsh'),
      path.join(resolved, 'node_modules', '@deepseek-ai', 'dsh'),
    ]) {
      if (packageName(candidate) === DSH_PACKAGE) return candidate
    }
    fail(`${explicit} does not look like a ${DSH_PACKAGE} installation; pass its package directory, a bin entry inside it, or the node_modules directory holding it`)
  }

  const fromPath = onPath('dsh')
  if (fromPath !== undefined) {
    const found = nearestPackage(path.dirname(fs.realpathSync(fromPath)), DSH_PACKAGE)
    if (found !== undefined) return found
  }
  const globalPrefix = path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', '@deepseek-ai', 'dsh')
  if (packageName(globalPrefix) === DSH_PACKAGE) return fs.realpathSync(globalPrefix)
  fail('could not find a local dsh installation; pass --dsh <path>')
}

/** Package directory owning `file` (walks up to the nearest package.json). */
export function packageDirOf(file) {
  let dir = path.dirname(file)
  for (;;) {
    if (isFile(path.join(dir, 'package.json'))) return dir
    const parent = path.dirname(dir)
    if (parent === dir) return path.dirname(file)
    dir = parent
  }
}

/**
 * Absolute path of a set's `file` (e.g. `dsh-client-connection/lib/index.js`).
 * Nested layout first, then ordinary module resolution for a sibling install.
 */
export function resolveTargetFile(root, relative) {
  const nested = path.join(root, MODULES_SCOPE, relative)
  if (isFile(nested)) return fs.realpathSync(nested)
  const [name, ...rest] = relative.split('/')
  try {
    const require = createRequire(path.join(root, 'package.json'))
    const manifest = require.resolve(`@deepseek-ai/${name}/package.json`)
    const sibling = path.join(path.dirname(manifest), ...rest)
    if (isFile(sibling)) return fs.realpathSync(sibling)
  } catch {
    /* fall through to the caller's diagnostic */
  }
  return undefined
}
