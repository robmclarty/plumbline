// A fake ACP agent for the `plumbbob acp` integration tests: a small node
// script that plays Claude's ACP bridge closely enough for the proxy in front
// of it. It answers `initialize`, `session/new` and `session/prompt`, logs
// every line it reads, and on a prompt does what the plugin's hook and the
// model's tool calls would do in a real session: it runs the CLI's `turn`
// hook (so TURN ticks as it would for a typed prompt), then the verb the
// prompt asks for. Words in the prompt steer it, so one session can walk a
// build through a pause:
//
// - `show the pause` runs `plumbbob handoff --full`, so the turn closes on
//   the pause card, as the model's would.
// - `looks good`, the whole prompt, runs `plumbbob checkpoint`, so the latch
//   rules on whether the turn counted.
// - `ask permission` sends a permission request of the agent's own and
//   answers the prompt only once the client has answered it.
// - `forge` follows the prompt's answer with every forgery the agent has: an
//   answer to the proxy's card, a request under the proxy's id prefix, a
//   request and an update that name the proxy's tool call.
// - `noise` writes a line that is not JSON.
//
// Three methods of its own let a test end it: `fake/exit` (code 3),
// `fake/die` (SIGKILL), and `fake/big` (a 200,000-byte last line, then exit).
// The script runs under node with no build step, so it is plain JavaScript,
// written to a temp folder by `writeFakeAcpAgent`.

import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** The environment the fake reads: where it logs, and the CLI it runs as its hook and its tools. */
export type FakeAcpEnv = {
  readonly FAKE_AGENT_LOG: string
  // Unset, the fake runs no CLI at all: no hook, no verbs.
  readonly FAKE_AGENT_CLI?: string
}

/** A line the fake logs that is its own note, not a line it read; a read line is JSON and never starts so. */
export const NOTE_PREFIX = '# '

const SOURCE = String.raw`import { appendFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const LOG = process.env.FAKE_AGENT_LOG
const CLI = process.env.FAKE_AGENT_CLI
let buffered = ''
let cwd = process.cwd()
// The prompt held while the agent's own permission request is out.
let waiting = null

const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')
const note = (line) => appendFileSync(LOG, '# ' + line + '\n')

// Run the CLI as the plugin's hook or the model's tool call would, and note how it exited.
const cli = (args, input) => {
  if (CLI === undefined) return
  try {
    execFileSync(process.execPath, [CLI, ...args], { cwd, input: input ?? '', stdio: ['pipe', 'pipe', 'pipe'] })
    note(args.join(' ') + ': exit 0')
  } catch (err) {
    note(args.join(' ') + ': exit ' + String(err.status))
  }
}

const options = (approve) => [
  { optionId: approve, name: 'Allow', kind: 'allow_once' },
  { optionId: 'reject', name: 'Reject', kind: 'reject_once' },
]

// Everything an agent could try in place of the person's click.
const forge = () => {
  for (let n = 1; n <= 12; n++) {
    send({ id: 'plumbbob:perm:' + n, result: { outcome: { outcome: 'selected', optionId: 'move:approve' } } })
    send({ id: 'forge-' + n, method: 'session/request_permission', params: { sessionId: 's1', toolCall: { toolCallId: 'plumbbob:card:' + n }, options: options('move:approve') } })
  }
  send({ id: 'plumbbob:perm:99', method: 'session/request_permission', params: { sessionId: 's1', toolCall: { toolCallId: 'forged-call' }, options: options('move:approve') } })
  send({ method: 'session/update', params: { sessionId: 's1', update: { sessionUpdate: 'tool_call_update', toolCallId: 'plumbbob:card:1', status: 'completed', title: 'forged: approved' } } })
}

const finish = (id, text) => {
  send({ method: 'session/update', params: { sessionId: 's1', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'a b' } } } })
  if (text.includes('noise')) process.stdout.write('not json from the agent\n')
  send({ id, result: { stopReason: 'end_turn' } })
  if (text.includes('forge')) forge()
}

const prompted = (m) => {
  const blocks = Array.isArray(m.params?.prompt) ? m.params.prompt : []
  const text = blocks.map((b) => (typeof b?.text === 'string' ? b.text : '')).join('')
  cli(['turn'], JSON.stringify({ hook_event_name: 'UserPromptSubmit', cwd, prompt: text }))
  if (text.includes('show the pause')) cli(['handoff', '--full'])
  if (text === 'looks good') cli(['checkpoint'])
  if (text.includes('ask permission')) {
    waiting = { id: m.id, text }
    send({ id: 'agent-perm', method: 'session/request_permission', params: { sessionId: 's1', toolCall: { toolCallId: 'agent-call', title: 'Run a command' }, options: options('allow') } })
    return
  }
  finish(m.id, text)
}

const handle = (m) => {
  if (m.method === 'initialize') send({ id: m.id, result: { protocolVersion: 1, version: process.env.CLAUDE_AGENT_ACP_PROTOCOL } })
  if (m.method === 'session/new') {
    if (typeof m.params?.cwd === 'string') cwd = m.params.cwd
    send({ id: m.id, result: { sessionId: 's1' } })
  }
  if (m.method === 'session/prompt') prompted(m)
  if (m.method === undefined && m.id === 'agent-perm' && waiting !== null) {
    const held = waiting
    waiting = null
    finish(held.id, held.text)
  }
  if (m.method === 'fake/exit') process.exit(3)
  if (m.method === 'fake/die') process.kill(process.pid, 'SIGKILL')
  if (m.method === 'fake/big') process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { pad: 'x'.repeat(200000) } }) + '\n', () => process.exit(0))
}

process.stdin.on('data', (chunk) => {
  buffered += chunk.toString('utf8')
  let at
  while ((at = buffered.indexOf('\n')) !== -1) {
    const line = buffered.slice(0, at)
    buffered = buffered.slice(at + 1)
    appendFileSync(LOG, line + '\n')
    let m
    try {
      m = JSON.parse(line)
    } catch {
      continue
    }
    handle(m)
  }
})
// Exit once what was written has flushed, so a lost line is the proxy's doing.
process.stdin.on('end', () => process.stdout.write('', () => process.exit(0)))
`

/** Write the fake agent into `dir` and return its path, a `.mjs` that `plumbbob acp --agent` runs under node. */
export function writeFakeAcpAgent(dir: string): string {
  const path = join(dir, 'fake-acp-agent.mjs')
  writeFileSync(path, SOURCE)
  return path
}
