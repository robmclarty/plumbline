// The one subprocess `plumbbob acp` starts: the ACP agent it proxies, a
// long-lived child (Claude's ACP bridge, or the `--agent` executable) whose
// stdin and stdout carry the protocol. Kept in its own file so the exec
// surface stays a list a reviewer can read (rules/centralize-subprocess.yml):
// the agent is spawned directly, with no shell.

import { spawn, type ChildProcessByStdio } from 'node:child_process'
import { delimiter } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TURN_HOOK_ENV } from './sidecar.ts'
import type { Readable, Writable } from 'node:stream'

/** This package's `bin` folder: two levels up from this module, in `src/lib/` and in `dist/lib/` alike. */
const OWN_BIN = fileURLToPath(new URL('../../bin', import.meta.url))

/**
 * Start an ACP agent: its stdin and stdout piped for the protocol, its stderr
 * passed through, so the agent's logs reach the editor's log and never the
 * protocol stream. The proxy speaks ACP version 1, so the agent is asked for
 * it through `CLAUDE_AGENT_ACP_PROTOCOL` (Claude's bridge serves a later
 * version to a client that asks for one), unless the person set it already.
 */
export function spawnAcpAgent(command: string, args: ReadonlyArray<string>, cwd: string): ChildProcessByStdio<Writable, Readable, null> {
  // The bridge's sessions run the plugin's turn hook, so `start` may open the
  // ledger in the turn that creates a build (seedTurn). This package's own
  // `bin` leads the PATH, so the `plumbbob` the skills run is the same version
  // as the proxy reading its state, not whichever plugin copy is installed.
  const path = [OWN_BIN, process.env['PATH']].filter((p) => p !== undefined && p !== '').join(delimiter)
  const env = { ...process.env, PATH: path, CLAUDE_AGENT_ACP_PROTOCOL: process.env['CLAUDE_AGENT_ACP_PROTOCOL'] ?? 'v1', [TURN_HOOK_ENV]: '1' }
  return spawn(command, args, { cwd, env, stdio: ['pipe', 'pipe', 'inherit'] })
}
