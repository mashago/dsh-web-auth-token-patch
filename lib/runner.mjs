// The mechanics every set relies on: state detection, anchor validation,
// atomic write, syntax check. Sets only declare text.

import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fail, packageDirOf, packageVersion, resolveTargetFile } from './common.mjs'

/**
 * Which known shape `source` currently carries.
 *
 * No block is a substring of another, so this order is only a short-circuit.
 * A future set that does reuse lines between shapes must keep `patched` first.
 */
export function readState(rewrite, source) {
  if (source.includes(rewrite.patched)) return { state: 'patched', block: rewrite.patched }
  for (const variant of rewrite.variants ?? []) {
    if (source.includes(variant.block)) return { state: `patched (${variant.id} variant)`, block: variant.block }
  }
  if (source.includes(rewrite.original)) return { state: 'original', block: rewrite.original }
  return { state: 'unknown', block: undefined }
}

/**
 * Replace `from` with `to`, refusing when the anchor drifted or when `from`
 * lives outside the function the set names.
 */
function replaceAnchored(rewrite, source, from, to) {
  const anchor = rewrite.functionAnchor
  const functionStart = source.indexOf(anchor)
  if (functionStart === -1) {
    fail(`anchor not found: ${anchor} (${rewrite.id}); dsh changed, so this set needs an update (nothing was written)`)
  }
  const index = source.indexOf(from, functionStart)
  if (index === -1) {
    fail(`block anchor not found inside the ${anchor} anchor (${rewrite.id}); dsh changed, so this set needs an update (nothing was written)`)
  }
  const nextFunction = source.indexOf('\nfunction ', functionStart + anchor.length)
  if (nextFunction !== -1 && index > nextFunction) {
    fail(`block anchor is outside the function named by the set (${rewrite.id}); refusing to patch the wrong function (nothing was written)`)
  }
  return source.slice(0, index) + to + source.slice(index + from.length)
}

/** Atomically replace `file`, then restore the previous bytes if it stops parsing. */
function write(file, original, next, dryRun) {
  if (next === original) fail('no change produced; refusing to write')
  if (dryRun) {
    process.stdout.write(`would rewrite ${file}\n`)
    return
  }
  const mode = fs.statSync(file).mode & 0o777
  const temporary = `${file}.dsh-web-token.tmp`
  try {
    fs.writeFileSync(temporary, next, { mode })
    fs.renameSync(temporary, file)
  } catch (error) {
    try {
      fs.rmSync(temporary, { force: true })
    } catch {
      /* the temporary file is already gone */
    }
    const hint = error.code === 'EACCES' || error.code === 'EPERM' || error.code === 'EROFS'
      ? ' (the installation directory is not writable: chown it to your user or rerun with sudo)'
      : ''
    fail(`cannot rewrite ${file}: ${error.message}${hint}`)
  }
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' })
  } catch (error) {
    fs.writeFileSync(file, original, { mode })
    const detail = (error.stderr?.toString() ?? '').trim() || error.message
    fail(`rewritten file does not parse, previous bytes restored: ${detail}`)
  }
  process.stdout.write(`rewrote ${file}\n`)
}

function report(root, file, state) {
  const pkg = packageDirOf(file)
  process.stdout.write(`dsh    : ${root} (${packageVersion(root)})\n`)
  process.stdout.write(`target : ${file} (${packageVersion(pkg)})\n`)
  process.stdout.write(`state  : ${state}\n`)
}

/**
 * Run every rewrite of one set.
 * @param command - 'status' | 'apply' | 'revert'
 * @returns {{ exitCode: number, changed: number }} `exitCode` is 1 when
 *   `status` found an unrecognized file; `changed` counts transformed files
 *   (a dry run counts the change it would make).
 */
export function runRewrites({ root, rewrites, command, dryRun }) {
  let exitCode = 0
  let changed = 0

  for (const rewrite of rewrites) {
    const file = resolveTargetFile(root, rewrite.file)
    if (file === undefined) {
      fail(`missing target file: ${rewrite.file} under ${root}; is the dsh installation complete?`)
    }
    const source = fs.readFileSync(file, 'utf8')
    const { state, block } = readState(rewrite, source)
    report(root, file, state)

    if (command === 'status') {
      if (state === 'unknown') exitCode = 1
      continue
    }

    if (command === 'apply') {
      if (state === 'patched') {
        process.stdout.write('already patched; nothing to do\n')
        continue
      }
      if (state === 'unknown') {
        fail('neither the original nor a known patched block was found; dsh changed, so this set needs an update (nothing was written)')
      }
      write(file, source, replaceAnchored(rewrite, source, block, rewrite.patched), dryRun)
      changed += 1
      continue
    }

    if (state === 'original') {
      process.stdout.write('not patched; nothing to revert\n')
      continue
    }
    if (state === 'unknown') {
      fail('no known launch-token block was found; restore this file by reinstalling dsh (nothing was written)')
    }
    write(file, source, replaceAnchored(rewrite, source, block, rewrite.original), dryRun)
    changed += 1
  }

  return { exitCode, changed }
}
