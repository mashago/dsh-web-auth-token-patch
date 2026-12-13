// Version -> patch set resolution.
//
// sets/<id>/manifest.json declares `versions` (exact installed dsh versions),
// an optional `extends` (alias sets carry no code of their own) and an optional
// `default` used only when DSH_REWRITE_FALLBACK=1 trials an unknown version.
// sets/<id>/index.mjs exports `rewrites`; only the last set of an extends chain
// needs one.

import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { fail, readJson } from './common.mjs'

/** Load every set under `setsDir`, sorted by id. */
export function loadSets(setsDir) {
  const sets = fs.readdirSync(setsDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map((entry) => {
      const dir = path.join(setsDir, entry.name)
      const manifestFile = path.join(dir, 'manifest.json')
      if (!fs.existsSync(manifestFile)) fail(`set ${entry.name} has no manifest.json`)
      const manifest = readJson(manifestFile)
      if (!Array.isArray(manifest.versions)) fail(`set ${entry.name}: manifest.versions must be an array`)
      return { id: entry.name, dir, manifest }
    })
    .sort((left, right) => left.id.localeCompare(right.id))
  if (sets.length === 0) fail(`no patch sets under ${setsDir}`)
  return sets
}

/** One line per set, for `list` and for "no set for this version" errors. */
export function describe(sets) {
  return sets.map((set) => {
    const tags = [
      set.manifest.default === true ? 'default' : undefined,
      set.manifest.extends === undefined ? undefined : `extends ${set.manifest.extends}`,
    ].filter(Boolean)
    const suffix = tags.length === 0 ? '' : `  (${tags.join(', ')})`
    return `  ${set.id}  [${set.manifest.versions.join(', ')}]${suffix}`
  }).join('\n')
}

/**
 * Pick the set for `version`.
 * @param options.forced - set id from --set; still subject to chain checks.
 */
export function selectSet(sets, { version, forced, fallback }) {
  if (forced !== undefined) {
    const entry = sets.find(set => set.id === forced)
    if (entry === undefined) fail(`unknown set ${forced}\navailable sets:\n${describe(sets)}`)
    return { entry }
  }
  const exact = sets.find(set => set.manifest.versions.includes(version))
  if (exact !== undefined) return { entry: exact }

  if (fallback) {
    const entry = sets.find(set => set.manifest.default === true)
    if (entry !== undefined) {
      process.stderr.write(`!! no patch set for dsh ${version}; trialling default set ${entry.id}\n`)
      return { entry }
    }
  }
  fail(`no patch set for dsh ${version}\navailable sets:\n${describe(sets)}\n` +
    `add sets/${version}/manifest.json (see README "Adding a dsh version"), ` +
    'or set DSH_REWRITE_FALLBACK=1 to trial the default set')
}

/** Resolve the extends chain and load the implementation module. */
export async function loadRewrites(sets, entry) {
  const chain = [entry.id]
  let implementation = entry
  while (implementation.manifest.extends !== undefined) {
    const next = sets.find(set => set.id === implementation.manifest.extends)
    if (next === undefined) fail(`set ${implementation.id} extends unknown set ${implementation.manifest.extends}`)
    if (chain.includes(next.id)) fail(`set extends cycle: ${[...chain, next.id].join(' -> ')}`)
    chain.push(next.id)
    implementation = next
  }

  const moduleFile = path.join(implementation.dir, 'index.mjs')
  if (!fs.existsSync(moduleFile)) {
    fail(`set ${implementation.id} has no index.mjs (an alias-only set must extend a set with one)`)
  }
  const { rewrites } = await import(pathToFileURL(moduleFile).href)
  if (!Array.isArray(rewrites) || rewrites.length === 0) fail(`set ${implementation.id} exports no rewrites`)

  return { chain, rewrites }
}
