// The settings ladder: a resolved setting comes from, in priority order,
//   1. a CLI flag: passed in by the verb (undefined when absent)
//   2. settings.local.json: untracked personal overlay, per-worktree
//   3. settings.json: tracked project defaults
//   4. a built-in default: supplied by the caller
// The first defined rung wins. Both files are optional JSON; a missing or
// malformed file contributes nothing rather than throwing, so a broken personal
// overlay can never wedge the tool. Functional and procedural, node builtins only.
//
// Known keys: `check` (string: the command for the heavy verify gate, a project
// default in settings.json), `auto` (boolean: a personal preference, so it
// belongs in settings.local.json), `agents` (slot bindings the agent verb reads),
// `agentTimeout` (seconds; 0 turns it off), `agentConfig` (a record keyed by
// agent name, handed to that agent inside its envelope; a local overlay replaces
// the whole entry), `grain` (`fine`, `default` or `coarse`: how coarsely a plan
// cuts its steps; it follows the model, so a developer on a local model sets it
// in settings.local.json, over any project default in settings.json),
// `orchestration` (`host` or `off`: whether the host model may build a step
// with its own sub-agents; it follows the harness, so it rides the same
// ladder), and `contractPaths` (a list of seam-grammar entries: the paths the rest of the
// repo depends on; the contract is the team's, so it belongs in settings.json).
// `contractPaths` is the one key that skips the ladder: it is read from the
// tracked file alone, since a personal overlay that narrowed it would hide a
// touch from the one person who needed to see it. `auto` is NOT a checkpoint
// grant: the approval latch never reads it to allow a land (a model can write
// this file, and a grant it can forge is no grant) only to name it at the pause
// when set; self-approval comes solely from the human's literal `/build --auto`
// or a typed step range. The per-worktree active-build cursor is NOT here: it
// lives in the STATE file (see sidecar.ts), which keeps this overlay a
// human-authored file rather than tool-managed state.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const DIRNAME = '.plumbbob' // the sidecar folder name at the repo root

/**
 * The settings scaffold, repo-relative, as `git status` names it untracked:
 * the one file `setup` may leave behind that does not make a tree dirty, for
 * `start` and for `plumbbob acp` alike.
 */
export const SETTINGS_SCAFFOLD = `${DIRNAME}/settings.json`

/**
 * The tracked project-defaults file: `.plumbbob/settings.json`.
 */
export function settingsPath(root: string): string {
  return join(root, DIRNAME, 'settings.json')
}

/**
 * Write the tracked settings.json as an empty `{}` when it is absent, and say
 * whether this call wrote it.
 *
 * The human owns this file once it exists (their `check` gate lives here), so
 * an existing one is never touched. Seeded empty because absence already is
 * the default: no `check` means checkride, no `auto` means false. `auto` in
 * particular is a personal preference that belongs in settings.local.json,
 * never this tracked file. `start` and `setup` both scaffold through here.
 */
export function scaffoldSettings(root: string): boolean {
  const path = settingsPath(root)
  if (existsSync(path)) return false
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify({}, null, 2)}\n`)
  return true
}

/**
 * The untracked personal overlay: `.plumbbob/settings.local.json`.
 */
export function localSettingsPath(root: string): string {
  return join(root, DIRNAME, 'settings.local.json')
}

type Settings = Record<string, unknown>

/**
 * Read one settings file as a plain object.
 *
 * A missing, malformed, or non-object file yields {}: an empty rung that
 * contributes nothing rather than wedging the tool.
 */
function readSettings(path: string): Settings {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown
    return typeof parsed === 'object' && parsed !== null ? (parsed as Settings) : {}
  } catch {
    return {}
  }
}

/**
 * The raw ladder: flag → local overlay → project defaults → undefined.
 *
 * The typed helpers below apply the built-in default and reject wrong-typed
 * rungs.
 */
function resolveSetting(root: string, key: string, flag: unknown): unknown {
  if (flag !== undefined) return flag
  const local = readSettings(localSettingsPath(root))[key]
  if (local !== undefined) return local
  return readSettings(settingsPath(root))[key]
}

/**
 * Resolve a string setting (for example `check`).
 *
 * A missing rung, or one holding a non-string / blank value, yields the
 * caller's fallback rather than gating on garbage.
 */
export function resolveString(root: string, key: string, fallback: string, flag?: string): string {
  const value = resolveSetting(root, key, flag)
  return typeof value === 'string' && value.trim().length > 0 ? value : fallback
}

/**
 * Resolve a boolean setting (for example `auto`). A missing or non-boolean rung
 * yields the caller's fallback.
 */
export function resolveBoolean(root: string, key: string, fallback: boolean, flag?: boolean): boolean {
  const value = resolveSetting(root, key, flag)
  return typeof value === 'boolean' ? value : fallback
}

/**
 * Resolve a non-negative integer setting (for example `agentTimeout`).
 *
 * A missing rung, or one holding a non-finite / negative / non-integer number,
 * yields the caller's fallback rather than a garbage timeout: 0 means "no
 * timeout", so a broken value must never silently become one.
 */
export function resolveNumber(root: string, key: string, fallback: number, flag?: number): number {
  const value = resolveSetting(root, key, flag)
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : fallback
}

/**
 * Resolve an object-valued setting (for example the `agents` slot-binding defaults)
 * across the same ladder.
 *
 * The first defined, object-typed rung wins; a missing rung, or one holding a
 * non-object / array / scalar, yields {} rather than garbage: mirrors the
 * string/boolean/number resolvers above. No flag rung: the caller (`agent
 * run`) merges these under the per-build harness bindings, not over a flag.
 */
export function resolveRecord(root: string, key: string): Record<string, unknown> {
  const value = resolveSetting(root, key, undefined)
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

/**
 * Read a list-of-strings setting (for example `contractPaths`) from the tracked
 * settings.json alone: no flag rung, and no local overlay.
 *
 * A key read through here is the team's, so settings.local.json is never
 * opened: an overlay can neither add to the list nor narrow it. A missing key,
 * or a value that is not a list, yields []. An entry that is not a non-blank
 * string is dropped and the others keep their order, so one bad entry never
 * costs the whole list.
 */
export function resolveTrackedList(root: string, key: string): ReadonlyArray<string> {
  const value = readSettings(settingsPath(root))[key]
  if (!Array.isArray(value)) return []
  const entries: ReadonlyArray<unknown> = value
  return entries.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
}

/**
 * Merge one key into settings.local.json, preserving the other keys and
 * creating the file when absent.
 *
 * Pretty-printed so the overlay stays hand-editable. A malformed existing file
 * contributes nothing (readSettings yields {}) and is overwritten with a clean
 * object rather than throwing.
 */
export function setLocalSetting(root: string, key: string, value: unknown): void {
  const path = localSettingsPath(root)
  mkdirSync(dirname(path), { recursive: true })
  const merged = { ...readSettings(path), [key]: value }
  writeFileSync(path, `${JSON.stringify(merged, null, 2)}\n`)
}
