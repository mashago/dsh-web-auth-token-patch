#!/usr/bin/env node
/**
 * patch.mjs — fixed `dsh web` launch token for a local DeepSeek Harness install.
 *
 * `dsh web` mints a random launch token per process, so the printed
 * `?token=...` URL changes on every start. A patch set rewrites the compiled
 * `processLaunchToken()` so that `DSH_WEB_AUTH_TOKEN` supplies the token when
 * set, and the random token stays the fallback.
 *
 * Patches are versioned: the installed dsh version selects a set under sets/,
 * each holding only its anchors and text. Applying, reverting, idempotency and
 * safety checks live in lib/, so a new dsh release normally needs a new set
 * file and no code changes.
 *
 * Usage:
 *   node patch.mjs list
 *   node patch.mjs status [options]
 *   node patch.mjs apply  [options]
 *   node patch.mjs revert [options]
 *
 * Options:
 *   --dsh <path>   dsh package directory, its bin entry, or a node_modules
 *                  directory holding it. Default: the `dsh` on PATH, then this
 *                  Node installation's global prefix.
 *   --set <id>     force one set (see `list`) instead of matching the version
 *   --dry-run      report the planned change without writing
 *
 * Environment:
 *   DSH_WEB_AUTH_TOKEN   fixed launch token
 *   DSH_REWRITE_FALLBACK 1 = trial the `default` set for an unknown version
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { fail, packageVersion, resolveDshRoot, warn } from './lib/common.mjs'
import { describe, loadRewrites, loadSets, selectSet } from './lib/sets.mjs'
import { runRewrites } from './lib/runner.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const SETS_DIR = path.join(here, 'sets')

const USAGE = `Usage:
  node patch.mjs list
  node patch.mjs status [--dsh <path>] [--set <id>]
  node patch.mjs apply  [--dsh <path>] [--set <id>] [--dry-run]
  node patch.mjs revert [--dsh <path>] [--set <id>] [--dry-run]

Environment:
  DSH_WEB_AUTH_TOKEN    fixed launch token (set it before starting dsh web)
  DSH_REWRITE_FALLBACK  1 = trial the default patch set on an unlisted version

Examples:
  node patch.mjs list
  node patch.mjs status
  node patch.mjs apply
  node patch.mjs apply --dsh ~/.nvm/versions/node/<version>/lib/node_modules/@deepseek-ai/dsh
  node patch.mjs revert
`

function main(argv) {
  let command
  let dshPath
  let forcedSet
  let dryRun = false

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--dsh') {
      dshPath = argv[index + 1]
      if (dshPath === undefined) fail('--dsh needs a path')
      index += 1
      continue
    }
    if (arg === '--set') {
      forcedSet = argv[index + 1]
      if (forcedSet === undefined) fail('--set needs a set id')
      index += 1
      continue
    }
    if (arg === '--dry-run') {
      dryRun = true
      continue
    }
    if (arg === '-h' || arg === '--help') {
      process.stdout.write(USAGE)
      return 0
    }
    if (arg.startsWith('-')) fail(`unknown option: ${arg}\n\n${USAGE}`)
    if (command !== undefined) fail(`unexpected argument: ${arg}`)
    command = arg
  }

  if (command === undefined) fail(`missing command\n\n${USAGE}`)
  if (!['list', 'status', 'apply', 'revert'].includes(command)) {
    fail(`unknown command: ${command}\n\n${USAGE}`)
  }

  const sets = loadSets(SETS_DIR)

  if (command === 'list') {
    process.stdout.write(`available patch sets:\n${describe(sets)}\n`)
    return 0
  }

  return (async () => {
    const root = resolveDshRoot(dshPath)
    const version = packageVersion(root)
    const { entry } = selectSet(sets, {
      version,
      forced: forcedSet,
      fallback: process.env.DSH_REWRITE_FALLBACK === '1',
    })
    const { chain, rewrites } = await loadRewrites(sets, entry)
    process.stdout.write(`set    : ${chain.join(' -> ')} (dsh ${version})\n`)

    const { exitCode, changed } = runRewrites({ root, rewrites, command, dryRun })
    if (dryRun || changed === 0) return exitCode

    if (command === 'apply') {
      const token = process.env.DSH_WEB_AUTH_TOKEN ?? ''
      if (token === '') {
        warn('DSH_WEB_AUTH_TOKEN is not set in this shell; dsh web will keep using a random token')
      } else {
        process.stdout.write('patched; restart dsh web to reuse the fixed launch token\n')
      }
    }
    if (command === 'revert') {
      process.stdout.write('reverted; restart dsh web to go back to a random launch token\n')
    }
    return exitCode
  })()
}

process.exitCode = await main(process.argv.slice(2))
