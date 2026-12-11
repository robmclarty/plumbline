// The ACP proxy behind `plumbbob acp`: it sits between an editor (the ACP
// client) and an agent (Claude's ACP bridge, as a child process) and passes
// every message through, with one addition. When the agent ends a turn that
// closed on a card plumbbob printed (a step's pause, a range's stop, a plan
// card), the proxy holds the turn open and asks the editor through
// `session/request_permission`, which the editor draws as buttons. A pick
// sends that move's reply to the agent as the person's next prompt, inside
// the same turn; "Not now", a typed message or a cancel releases the turn.
//
// The click stands in for a typed reply (D172 (click-is-a-turn)), so it has to
// be the person's and it has to answer the card they read:
// - The card shows what the click approves: the step, its Verdict and its
//   Readout (or the stop's review, or the plan), as `status --json` reads it
//   from the session; each button says what a press does in its own name.
// - Nothing the agent emits can answer the proxy's request: the proxy's ids
//   carry a prefix the agent may not use, and a prompt is sent only for a
//   client's answer to the card the proxy is showing, naming a move it offered.
// - Only a small, closed set of moves becomes a button (`BUTTONS`): an
//   approval, the card again, a fresh check. A run, a finish, a build or a
//   discard is never a button, since each grants or closes more than one card;
//   the run and the finish are spelled out as text to type (`SPELLED`), and
//   anything else the state offers is left off the card. Both lists name the
//   moves they take, per card, rather than the moves they leave out, so a move
//   `status --json` gains later reaches no card until it is named here.
// - The click is bound to the card: at the click the state, the move, TURN
//   and the card's hash are read again, and a card that is no longer the one
//   on the table sends nothing and ends the turn. A card whose agent goes on
//   working after it showed (a background job's notice starts a turn of the
//   agent's own) comes down at the agent's first new work, before anything
//   it does can reach the tree under the card.
// - The card is bound to its thread: a held turn shows a card only when no
//   prompt in the repo, in another thread or a terminal, came after its own,
//   since TURN and the card's record are the repo's, not the session's.
// - Buttons are drawn only for a client that says it draws for a person, and
//   an answer faster than a person reads is refused, with the buttons off for
//   the rest of the connection (see `drawsForAPerson` and `ANSWER_FLOOR_MS`).
// What it cannot tell is a person from a program written to look like an
// editor and to wait: such a client defeats it, so the proxy is for an editor
// with a person at it.
// Pure: every effect goes through the `ProxyIo` the caller passes in.

import type { BuildState, Move, Task } from './moves.ts'

/** One JSON-RPC 2.0 message, as ACP frames it: a request, a notification, or a response. */
export type RpcMessage = {
  readonly jsonrpc?: '2.0'
  readonly id?: string | number | null
  readonly method?: string
  readonly params?: unknown
  readonly result?: unknown
  readonly error?: unknown
}

/** One move from `status --json`, the fields the proxy reads. */
type StateMove = Pick<Move, 'id' | 'label' | 'description' | 'command' | 'typed'>

/** The card waiting on the person, as `status --json` carries it. */
export type StatusCard = {
  readonly kind: CardKind
  readonly step: number | null
  readonly range: number | null
  // Names the card: its text and what the text was read from.
  readonly hash: string
  // What the person approves: the step, its Verdict and Readout, or the stop's review, or the plan.
  readonly text: string
}

/** The part of `status --json` the proxy reads. */
export type BuildStatus = {
  readonly state: BuildState | 'no-build' | 'no-session'
  readonly moves: ReadonlyArray<StateMove>
  readonly tasks: ReadonlyArray<Pick<Task, 'subject' | 'status'>>
  readonly card: StatusCard | null
}

/** Where the turn ledger stands, read from `.plumbbob/TURN` and `.plumbbob/RELAY`. */
export type TurnMark = {
  // The human-turn count, or null when no turn hook keeps one.
  readonly turn: number | null
  // The TURN in which the CLI last printed a card that closes a turn (a decision
  // ending), or null when the last ending was something else.
  readonly decisionAt: number | null
}

/** Every effect the proxy has, passed in so the proxy stays testable. */
export type ProxyIo = {
  readonly toClient: (message: RpcMessage) => void
  readonly toChild: (message: RpcMessage) => void
  // The build's state in a working directory, or null when there is none to read.
  readonly readStatus: (cwd: string) => BuildStatus | null
  // The turn ledger in a working directory.
  readonly readMark: (cwd: string) => TurnMark
  // Why a new session in this directory is refused, or null to let it open.
  readonly refusal: (cwd: string) => string | null
  // Milliseconds on a monotonic clock.
  readonly now: () => number
  // One line for the editor's log: stderr, never the protocol.
  readonly log: (line: string) => void
}

/** The two directions a message travels, and the end of the connection. */
export type AcpProxy = {
  readonly fromClient: (message: RpcMessage) => void
  readonly fromChild: (message: RpcMessage) => void
  // Answer every turn still open with an error: the agent has gone.
  readonly shutdown: () => void
}

/** The prefix on every id the proxy mints, so its own traffic never mixes with the agent's. */
export const PROXY_ID_PREFIX = 'plumbbob:'

/**
 * The fastest answer taken as a person's, in milliseconds from the card's
 * request. Provisional: research/21 asks for it to be measured from real
 * clicks in Zed and set well under the fastest of them.
 */
export const ANSWER_FLOOR_MS = 400

/** The most cards one held turn shows, so no chain of cards outlives its turn. */
export const MAX_CARDS = 8

/** The option that leaves the card for a typed reply. */
export const NOT_NOW = 'not-now'

/** The card a waiting build shows. */
export type CardKind = 'pause' | 'stop' | 'plan'

/**
 * One button a card may carry: the one reply it may send, and a short hint of
 * what a press does, which rides in the button's own name, since ACP gives an
 * option a name and no description a client draws.
 */
type Button = { readonly reply: string; readonly hint: string }

/**
 * The buttons each card may carry, by move id. Closed on purpose: a move gains
 * a button only by a reviewed edit here, and a move whose reply is not the one
 * listed is not offered. Of the moves `status --json` marks `typed`, these
 * are the only ones any surface makes for the person: the card's approval and
 * the card again. The rest (a fresh check, the stress test) are moves a skill
 * could make too.
 */
const BUTTONS: Readonly<Record<CardKind, ReadonlyMap<string, Button>>> = {
  pause: new Map([
    ['approve', { reply: 'looks good', hint: 'commits it' }],
    ['show-pause', { reply: 'show the pause', hint: 'nothing lands' }],
    ['verify', { reply: '/plumbbob:verify', hint: 'nothing lands' }],
  ]),
  stop: new Map([
    ['approve', { reply: 'looks good', hint: 'every lean as proposed' }],
    ['show-stop', { reply: 'show the stop', hint: 'nothing is recorded' }],
  ]),
  plan: new Map([
    ['approve-plan', { reply: 'looks good', hint: 'commits it, builds nothing' }],
    ['show-plan', { reply: 'show the card', hint: 'nothing is approved' }],
    ['refine', { reply: '/plumbbob:refine', hint: 'nothing is approved' }],
  ]),
}

/**
 * The moves each card spells out beneath its buttons, by move id, with the one
 * command it may show: the reply that goes further than the card, and that
 * no button sends. Closed like `BUTTONS`: `Land and run range N` and `Run
 * range N` mint a run's grant over steps whose cards nobody has read yet, and
 * `Finish the build` closes the build beyond the card, so the person types
 * each, as they would anywhere (D65 (human-typed-grants)). The plan card
 * spells out nothing, since nothing is built before the plan is approved
 * (D171 (plan-reply-on-disk)). A discard, a park and the open questions answer
 * nothing on the card, and are left off it.
 */
const SPELLED: Readonly<Record<CardKind, ReadonlyMap<string, string>>> = {
  pause: new Map([['run', '/plumbbob:run']]),
  stop: new Map([
    ['run', '/plumbbob:run'],
    ['finish', '/plumbbob:finish'],
  ]),
  plan: new Map(),
}

/** The buttons that land or record work: once one runs, the turn ends with the agent's. */
const LANDING = new Set(['approve', 'approve-plan'])

/**
 * The updates that say the agent is working again: new text, new thinking, a
 * new tool call, a new plan. One of these after a card shows means the agent
 * has started a turn of its own beneath the card, so the card comes down. An
 * update to a tool call already open is left out, since a call that ran
 * before the card can still report on itself; a call the agent opens after the
 * card announces itself with a `tool_call` first. Housekeeping (the session's
 * title, its commands, its mode, its usage) is no work at all.
 */
const AGENT_WORK = new Set(['agent_message_chunk', 'agent_thought_chunk', 'tool_call', 'plan'])

/** A client's prompt the agent has answered, held while its card waits. */
type Held = {
  readonly id: string | number
  // The turn's result so far: the first prompt's, merged with each picked move's.
  result: unknown
  // How many cards this turn has shown.
  cards: number
}

/** The card a session is showing, and what it was shown over. */
type Card = {
  readonly requestId: string
  readonly toolCallId: string
  readonly kind: CardKind
  readonly state: string
  // The hash of the card on the table when it showed.
  readonly hash: string
  readonly offered: ReadonlyMap<string, StateMove>
  readonly shownAt: number
  readonly turn: number | null
  readonly heldId: string | number
}

/** What the proxy keeps per session. */
type Session = {
  cwd: string
  // TURN as it stood when this session's latest prompt went out, before the turn hook counted it.
  promptedAt: number | null
  held: Held | null
  card: Card | null
  // The id of the picked move's prompt while the agent runs it.
  running: string | null
  // Set by a cancel, cleared by the next client prompt: no card follows it.
  cancelled: boolean
}

/** A picked move's prompt, sent to the agent and not yet answered. */
type Running = {
  readonly sessionId: string
  readonly moveId: string
  // TURN before the prompt went out, so its end can tell whether the turn hook counted it.
  readonly turnBefore: number | null
}

/** A session request sent on, waiting for the agent's answer before the proxy tracks it. */
type Opening = { readonly cwd: string; readonly sessionId: string | null }

/**
 * The card's kind, by the state the build is in, or null when no card waits on
 * the person, or when status carries no card of that kind to show: a button
 * with nothing on the card to bind it to is not offered.
 */
export function cardKind(status: BuildStatus | null): CardKind | null {
  if (status === null) {
    return null
  }
  const first = status.moves[0]?.id
  const kind = status.state === 'paused' ? 'pause' : status.state === 'stop-waiting' ? 'stop' : first === 'approve-plan' || first === 'show-plan' ? 'plan' : null
  return kind !== null && status.card?.kind === kind ? kind : null
}

/**
 * The moves to offer as buttons when the build waits on the person (a step at
 * its pause, a stop card waiting, a plan card shown), or none when it does not.
 */
export function cardMoves(status: BuildStatus | null): ReadonlyArray<StateMove> {
  const kind = cardKind(status)
  if (status === null || kind === null) {
    return []
  }
  const allowed = BUTTONS[kind]
  return status.moves.filter((m) => allowed.get(m.id)?.reply === m.command)
}

/** A button's name: the move's label with what a press does beside it, as a client draws only the name. */
function buttonName(kind: CardKind, move: StateMove): string {
  const hint = BUTTONS[kind].get(move.id)?.hint
  return hint === undefined ? move.label : `${move.label} (${hint})`
}

/**
 * The moves to spell out as text to type beneath the buttons, from the ones
 * the state really offers, or none when no card waits on the person.
 */
export function spelledMoves(status: BuildStatus | null): ReadonlyArray<StateMove> {
  const kind = cardKind(status)
  if (status === null || kind === null) {
    return []
  }
  const allowed = SPELLED[kind]
  return status.moves.filter((m) => allowed.get(m.id) === m.command)
}

/** The card's headline: what waits on the person, naming the step in flight when status names it. */
function cardTitle(status: BuildStatus, kind: CardKind): string {
  if (kind === 'pause') {
    const step = status.tasks.find((t) => t.status === 'in_flight')?.subject
    return step === undefined ? 'plumbbob: the step is at its pause' : `plumbbob: ${step}, at its pause`
  }
  if (kind === 'stop') {
    return 'plumbbob: the range is at its stop'
  }
  return status.moves[0]?.id === 'show-plan' ? 'plumbbob: the plan changed after its card showed' : 'plumbbob: the plan waits for your approval'
}

/**
 * The card's body: what the person approves, as status read it from the
 * session, then the moves no button makes, each with what to type for it. The
 * buttons say what they do in their own names, so the body does not repeat them.
 */
function cardText(status: BuildStatus): string {
  const rest = spelledMoves(status)
  const typed = rest.length === 0 ? [] : ['', 'Or type a reply that goes further:', '', ...rest.map((m) => `- \`${m.command}\`: ${m.label}`)]
  return [status.card?.text ?? '', ...typed].join('\n').trim()
}

/** The name of the option that leaves the card for a typed reply. */
const NOT_NOW_NAME = 'Not now (I will type a reply)'

/** Whether a message is a response: it has an id and no method. */
function isResponse(message: RpcMessage): boolean {
  return message.method === undefined && message.id !== undefined && message.id !== null
}

/** Whether a value is an id the proxy minted, or one dressed as if it were. */
function isProxyId(id: unknown): id is string {
  return typeof id === 'string' && id.startsWith(PROXY_ID_PREFIX)
}

/** A value as a record, for reading a field without trusting the shape. */
function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

/** A string field of a record, or null. */
function text(value: unknown, key: string): string | null {
  const field = record(value)[key]
  return typeof field === 'string' ? field : null
}

/** Whether a message names one of the proxy's tool calls, in a tool call update or a permission request. */
function touchesProxyCall(message: RpcMessage): boolean {
  const params = record(message.params)
  return isProxyId(record(params['update'])['toolCallId']) || isProxyId(record(params['toolCall'])['toolCallId'])
}

/** The fields of `usage` the proxy sums, as the bridge reports them per turn. */
const USAGE_FIELDS = ['inputTokens', 'outputTokens', 'cachedReadTokens', 'cachedWriteTokens', 'thoughtTokens', 'totalTokens']

/**
 * One turn's result from two of the agent's: the client's prompt and a picked
 * move run as one turn, so its usage is the sum of both. The rest (the stop
 * reason, `_meta`) is the latest's. A usage only one side reports is left out,
 * since half a sum would under-report.
 */
export function mergeResults(previous: unknown, next: unknown): Record<string, unknown> {
  const latest = record(next)
  const merged: Record<string, unknown> = { stopReason: 'end_turn', ...latest }
  const before = record(previous)['usage']
  const after = latest['usage']
  if (before === undefined || after === undefined) {
    delete merged['usage']
    return merged
  }
  const sum: Record<string, unknown> = { ...record(after) }
  for (const field of USAGE_FIELDS) {
    const a = record(before)[field]
    const b = record(after)[field]
    if (typeof a === 'number' && typeof b === 'number') {
      sum[field] = a + b
    }
  }
  merged['usage'] = sum
  return merged
}

/** A `card` from `status --json` checked against the shape the proxy reads, or null when it has none. */
function parseCard(value: unknown): StatusCard | null {
  const card = record(value)
  const kind = card['kind']
  const count = (key: string): boolean => card[key] === null || (typeof card[key] === 'number' && Number.isInteger(card[key]))
  const ok =
    (kind === 'pause' || kind === 'stop' || kind === 'plan') &&
    typeof card['hash'] === 'string' &&
    card['hash'].length > 0 &&
    typeof card['text'] === 'string' &&
    count('step') &&
    count('range')
  return ok ? (card as unknown as StatusCard) : null
}

/**
 * A `status --json` object checked against the shape the proxy reads, or null
 * when it does not have it: a status that will not read offers no buttons,
 * and nor does one whose card will not read.
 */
export function parseStatus(value: unknown): BuildStatus | null {
  const status = record(value)
  const moves = status['moves']
  const tasks = status['tasks'] ?? []
  if (typeof status['state'] !== 'string' || !Array.isArray(moves) || !Array.isArray(tasks)) {
    return null
  }
  const fields = ['id', 'label', 'description', 'command'] as const
  if (!moves.every((m) => fields.every((f) => typeof record(m)[f] === 'string') && typeof record(m)['typed'] === 'boolean')) {
    return null
  }
  return { ...(status as unknown as BuildStatus), card: parseCard(status['card']) }
}

/**
 * Whether a client says, in its `initialize`, that it draws for a person:
 * it runs terminals for the agent (`terminal`), or asks its user to fill a
 * form or open a link (`elicitation`). ACP's handshake carries nothing
 * that proves a person is at the client, so this is a claim, not a proof. It
 * is the honest one the handshake allows: an editor such as Zed makes it, and
 * a harness that answers for itself, such as runciter's shim (research/21),
 * advertises neither and is refused the buttons outright, so its cards take a
 * typed reply. A client that claims it and answers at once still meets the
 * answer floor; one that claims it and waits defeats both, which is why the
 * proxy is documented as for an editor with a person at it. No client is
 * allowed or refused by name.
 */
export function drawsForAPerson(params: unknown): boolean {
  const caps = record(record(params)['clientCapabilities'])
  const elicitation = record(caps['elicitation'])
  const offered = (mode: unknown): boolean => typeof mode === 'object' && mode !== null
  return caps['terminal'] === true || offered(elicitation['form']) || offered(elicitation['url'])
}

/**
 * Build the proxy. It forwards every message as it came, except the agent's
 * answer to a client's prompt, which it holds while the build waits on a card.
 */
export function createAcpProxy(io: ProxyIo): AcpProxy {
  const sessions = new Map<string, Session>()
  // Session requests sent on, by id, until the agent answers them.
  const opening = new Map<string | number, Opening>()
  const closing = new Map<string | number, string>()
  // A client prompt sent on, by its id, with the session it runs in.
  const prompts = new Map<string | number, string>()
  // The proxy's own requests, one map per side, so an answer counts only from the side that was asked.
  const cards = new Map<string, string>()
  const running = new Map<string, Running>()
  let initialize: string | number | null = null
  let buttonsOff = false
  // Set by the client's `initialize`: no buttons until a client says it draws for a person.
  let forAPerson = false
  let minted = 0

  /** A fresh id for the proxy's own traffic. */
  const mint = (kind: string): string => `${PROXY_ID_PREFIX}${kind}:${++minted}`

  /** Run a read the proxy depends on; a throw reads as `fallback`, and the log says why. */
  const safely = <T>(what: string, read: () => T, fallback: T): T => {
    try {
      return read()
    } catch (err) {
      io.log(`could not read ${what}: ${err instanceof Error ? err.message : String(err)}`)
      return fallback
    }
  }

  const readStatus = (cwd: string): BuildStatus | null => safely('the build state', () => io.readStatus(cwd), null)
  const readMark = (cwd: string): TurnMark => safely('the turn ledger', () => io.readMark(cwd), { turn: null, decisionAt: null })

  /** End the client's held turn with its result, as cancelled when the person stopped it. */
  const release = (session: Session, cancelled = false): void => {
    if (session.held === null) {
      return
    }
    const result = record(session.held.result)
    io.toClient({ jsonrpc: '2.0', id: session.held.id, result: cancelled ? { ...result, stopReason: 'cancelled' } : session.held.result })
    session.held = null
  }

  /** Close a tool call the proxy opened, with what came of it. */
  const closeCall = (sessionId: string, toolCallId: string, title: string, status: 'completed' | 'failed'): void => {
    io.toClient({
      jsonrpc: '2.0',
      method: 'session/update',
      params: { sessionId, update: { sessionUpdate: 'tool_call_update', toolCallId, title, status } },
    })
  }

  /** Take the session's card off the table, so no later answer to it sends anything. */
  const dropCard = (sessionId: string, session: Session, title: string): void => {
    if (session.card === null) {
      return
    }
    cards.delete(session.card.requestId)
    closeCall(sessionId, session.card.toolCallId, title, 'completed')
    session.card = null
  }

  /** Say something in the thread as a closed tool call of the proxy's own. */
  const notice = (sessionId: string, title: string, status: 'completed' | 'failed'): void => {
    const toolCallId = mint('note')
    io.toClient({
      jsonrpc: '2.0',
      method: 'session/update',
      params: { sessionId, update: { sessionUpdate: 'tool_call', toolCallId, title, kind: 'other', status } },
    })
  }

  /**
   * Whether a held turn may show a card: it ended normally, on a card the CLI
   * printed this turn, and no prompt came after this session's own. TURN and
   * the card's record belong to the repo, so a card printed in another thread
   * (or a terminal) would read as this one's; the turn hook counts this
   * session's prompt once, and a count past that is someone else's prompt.
   */
  const mayShow = (session: Session, mark: TurnMark): boolean => {
    const stop = text(session.held?.result, 'stopReason')
    return (
      stop === 'end_turn' &&
      !session.cancelled &&
      !buttonsOff &&
      forAPerson &&
      (session.held?.cards ?? MAX_CARDS) < MAX_CARDS &&
      mark.turn !== null &&
      mark.decisionAt === mark.turn &&
      mark.turn <= (session.promptedAt ?? 0) + 1
    )
  }

  /** Show the card when the turn closed on one and the build waits on the person, else end the turn. */
  const afterTurn = (sessionId: string, session: Session): void => {
    const held = session.held
    if (held === null) {
      return
    }
    const mark = readMark(session.cwd)
    const status = mayShow(session, mark) ? readStatus(session.cwd) : null
    const kind = cardKind(status)
    const moves = cardMoves(status)
    if (status === null || kind === null || status.card === null || moves.length === 0) {
      release(session)
      return
    }
    const toolCallId = mint('card')
    const requestId = mint('perm')
    // The tool call and the request carry the same fields, so a client that
    // draws the request alone still has the card's title and body.
    const toolCall = {
      toolCallId,
      title: cardTitle(status, kind),
      kind: 'other',
      status: 'pending',
      content: [{ type: 'content', content: { type: 'text', text: cardText(status) } }],
    }
    io.toClient({ jsonrpc: '2.0', method: 'session/update', params: { sessionId, update: { sessionUpdate: 'tool_call', ...toolCall } } })
    session.card = {
      requestId,
      toolCallId,
      kind,
      state: status.state,
      hash: status.card.hash,
      offered: new Map(moves.map((m) => [`move:${m.id}`, m])),
      shownAt: io.now(),
      turn: mark.turn,
      heldId: held.id,
    }
    held.cards += 1
    cards.set(requestId, sessionId)
    io.toClient({
      jsonrpc: '2.0',
      id: requestId,
      method: 'session/request_permission',
      params: {
        sessionId,
        toolCall,
        options: [
          // The schema gives an option a name and no description, so what a press does rides in the name.
          ...moves.map((m) => ({ optionId: `move:${m.id}`, name: buttonName(kind, m), kind: 'allow_once' })),
          { optionId: NOT_NOW, name: NOT_NOW_NAME, kind: 'reject_once' },
        ],
        // A marker a cooperating client can route to a person: this request approves work, on the card this hash names.
        _meta: { plumbbob: { approval: true, card: status.card.hash } },
      },
    })
    io.log(`card shown: session ${sessionId}, ${kind}, ${moves.map((m) => m.id).join(' ')}`)
  }

  /**
   * Whether the card the person answered is still the one on the table: the
   * same state, the same card by its hash, the same TURN, and the picked move
   * still offered on it.
   */
  const stillShown = (session: Session, card: Card, picked: StateMove): boolean => {
    const status = readStatus(session.cwd)
    const mark = readMark(session.cwd)
    const same = (m: StateMove): boolean => m.id === picked.id && m.label === picked.label && m.command === picked.command
    return (
      status !== null &&
      status.state === card.state &&
      cardKind(status) === card.kind &&
      status.card?.hash === card.hash &&
      cardMoves(status).some(same) &&
      mark.turn === card.turn
    )
  }

  /** Send a picked move on to the agent as the person's reply. */
  const sendMove = (sessionId: string, session: Session, card: Card, picked: StateMove): void => {
    session.card = null
    closeCall(sessionId, card.toolCallId, `plumbbob: you chose ${picked.label}`, 'completed')
    // The thread shows the move as the person's line, since it is their reply.
    io.toClient({
      jsonrpc: '2.0',
      method: 'session/update',
      params: { sessionId, update: { sessionUpdate: 'user_message_chunk', content: { type: 'text', text: picked.command } } },
    })
    const id = mint('prompt')
    const turnBefore = readMark(session.cwd).turn
    running.set(id, { sessionId, moveId: picked.id, turnBefore })
    session.running = id
    session.promptedAt = turnBefore
    io.toChild({ jsonrpc: '2.0', id, method: 'session/prompt', params: { sessionId, prompt: [{ type: 'text', text: picked.command }] } })
  }

  /** The client's answer to a card: send the picked move on, or let the turn end. */
  const answerCard = (sessionId: string, message: RpcMessage): void => {
    const session = sessions.get(sessionId)
    const card = session?.card ?? null
    if (session === undefined || card === null || card.requestId !== message.id) {
      return
    }
    session.card = null
    const elapsed = io.now() - card.shownAt
    const outcome = record(record(message.result)['outcome'])
    const optionId = outcome['outcome'] === 'selected' && typeof outcome['optionId'] === 'string' ? outcome['optionId'] : null
    const picked = optionId === null ? undefined : card.offered.get(optionId)
    const said = (what: string): void =>
      io.log(`card answered: session ${sessionId}, ${optionId ?? String(outcome['outcome'] ?? 'no outcome')} after ${elapsed} ms, ${what}`)
    const close = (title: string): void => closeCall(sessionId, card.toolCallId, title, 'completed')
    if (session.held === null || session.held.id !== card.heldId) {
      said('its turn had already ended; nothing sent')
      close('plumbbob: this card had gone stale; nothing was sent')
      return
    }
    if (picked === undefined) {
      said('left for a typed reply')
      close('plumbbob: left for your reply')
      release(session, outcome['outcome'] === 'cancelled')
      return
    }
    if (elapsed < ANSWER_FLOOR_MS) {
      buttonsOff = true
      said(`faster than the ${ANSWER_FLOOR_MS} ms a person needs to read; nothing sent, and no more buttons on this connection`)
      close('plumbbob: answered faster than a person reads, so nothing was sent; type your reply')
      release(session)
      return
    }
    if (!stillShown(session, card, picked)) {
      // Stale: the card on the table is not the one answered. The turn ends, and the person replies to what they can see.
      said('the card on the table is not the one answered; nothing sent')
      close('plumbbob: this card changed after it showed, so nothing was sent; read the build again and reply')
      release(session)
      return
    }
    said(`sent "${picked.command}"`)
    sendMove(sessionId, session, card, picked)
  }

  /** The agent's answer to a picked move's prompt: end the turn, or show the next card. */
  const moveEnded = (run: Running, message: RpcMessage): void => {
    const session = sessions.get(run.sessionId)
    if (session === undefined) {
      return
    }
    session.running = null
    const held = session.held
    if (held === null) {
      return
    }
    if (message.error !== undefined) {
      // The move never ran: the turn ends with the agent's error, as a typed prompt's would.
      io.log(`the agent refused the picked move's prompt: ${JSON.stringify(message.error)}`)
      io.toClient({ jsonrpc: '2.0', id: held.id, error: message.error })
      session.held = null
      return
    }
    held.result = mergeResults(held.result, message.result)
    if (session.cancelled || text(held.result, 'stopReason') === 'cancelled') {
      release(session)
      return
    }
    const turn = readMark(session.cwd).turn
    if (turn === null || turn === run.turnBefore) {
      io.log(`the turn hook did not count the picked move in session ${run.sessionId}; is the plumbbob plugin loaded in the agent?`)
      notice(run.sessionId, 'plumbbob: the turn hook did not count that reply, so nothing it asked for can land. Type your reply, or check the plumbbob plugin is loaded.', 'failed')
      release(session)
      return
    }
    if (LANDING.has(run.moveId)) {
      release(session)
      return
    }
    afterTurn(run.sessionId, session)
  }

  /** A cancel for a session: take its card down, and end a held turn that runs nothing. */
  const cancel = (sessionId: string): void => {
    const session = sessions.get(sessionId)
    if (session === undefined) {
      return
    }
    session.cancelled = true
    dropCard(sessionId, session, 'plumbbob: stopped; nothing was sent')
    if (session.running === null) {
      release(session, true)
    }
  }

  /** A session the agent closed: end its turn as cancelled and forget it. */
  const forget = (sessionId: string): void => {
    const session = sessions.get(sessionId)
    if (session === undefined) {
      return
    }
    dropCard(sessionId, session, 'plumbbob: the session closed; nothing was sent')
    release(session, true)
    if (session.running !== null) {
      running.delete(session.running)
    }
    sessions.delete(sessionId)
  }

  /** The id of a request, or null for a notification. */
  const idOf = (message: RpcMessage): string | number | null => (message.id === undefined ? null : message.id)

  /**
   * What the proxy notes of a client request before passing it on, by method.
   * Each returns false when the proxy answered the request itself and it goes
   * no further.
   */
  const clientRequests: Readonly<Record<string, (message: RpcMessage, params: Record<string, unknown>) => boolean>> = {
    initialize: (message, params) => {
      initialize = idOf(message)
      const info = record(params['clientInfo'])
      io.log(`client: ${text(info, 'name') ?? 'unnamed'} ${text(info, 'version') ?? ''}`.trim())
      forAPerson = drawsForAPerson(params)
      if (!forAPerson) {
        io.log('the client advertises no terminal and no elicitation, so it may have no person at it: no buttons, and every card takes a typed reply')
      }
      return true
    },
    'session/new': (message, params) => {
      const id = idOf(message)
      const cwd = text(params, 'cwd')
      if (id === null || cwd === null) {
        return true
      }
      const why = safely('the working tree', () => io.refusal(cwd), 'plumbbob: could not read the working tree, so no thread opens here.')
      if (why !== null) {
        io.toClient({ jsonrpc: '2.0', id, error: { code: -32603, message: why, data: { reason: 'plumbbob-refused' } } })
        return false
      }
      opening.set(id, { cwd, sessionId: null })
      return true
    },
    // A fork is named by the agent's answer; a load or a resume names its own session.
    'session/fork': (message, params) => noteOpening(message, params, null),
    'session/load': (message, params) => noteOpening(message, params, text(params, 'sessionId')),
    'session/resume': (message, params) => noteOpening(message, params, text(params, 'sessionId')),
    'session/close': (message, params) => noteClosing(message, params),
    'session/delete': (message, params) => noteClosing(message, params),
    'session/cancel': (_message, params) => {
      const sessionId = text(params, 'sessionId')
      if (sessionId !== null) cancel(sessionId)
      return true
    },
    '$/cancel_request': (_message, params) => {
      for (const [name, session] of sessions) {
        if (session.held !== null && session.held.id === params['requestId']) cancel(name)
      }
      return true
    },
    'session/prompt': (message, params) => {
      const id = idOf(message)
      const sessionId = text(params, 'sessionId')
      if (id === null || sessionId === null) {
        return true
      }
      const session = sessions.get(sessionId)
      if (session !== undefined) {
        // A typed message over a waiting card is the person's reply: the card goes, and the held turn ends first.
        session.cancelled = false
        dropCard(sessionId, session, 'plumbbob: answered in words; nothing was sent')
        if (session.running === null) release(session)
        session.promptedAt = readMark(session.cwd).turn
      }
      prompts.set(id, sessionId)
      return true
    },
  }

  /** Note a request that opens a session, to track it once the agent says it opened. */
  const noteOpening = (message: RpcMessage, params: Record<string, unknown>, sessionId: string | null): boolean => {
    const id = idOf(message)
    const cwd = text(params, 'cwd')
    if (id !== null && cwd !== null) {
      opening.set(id, { cwd, sessionId })
    }
    return true
  }

  /** Note a request that ends a session, to forget it once the agent says it closed. */
  const noteClosing = (message: RpcMessage, params: Record<string, unknown>): boolean => {
    const id = idOf(message)
    const sessionId = text(params, 'sessionId')
    if (id !== null && sessionId !== null) {
      closing.set(id, sessionId)
    }
    return true
  }

  /** A message from the editor. */
  const fromClient = (message: RpcMessage): void => {
    if (isResponse(message) && isProxyId(message.id)) {
      // Only a card is answered by the client; anything else wearing the prefix is dropped.
      const sessionId = cards.get(message.id)
      cards.delete(message.id)
      if (sessionId !== undefined) {
        answerCard(sessionId, message)
      }
      return
    }
    if (!isResponse(message) && isProxyId(message.id)) {
      io.toClient({ jsonrpc: '2.0', id: message.id, error: { code: -32600, message: `plumbbob: ids starting ${PROXY_ID_PREFIX} are reserved` } })
      return
    }
    const note = isResponse(message) ? undefined : clientRequests[message.method ?? '']
    if (note !== undefined && !note(message, record(message.params))) {
      return
    }
    io.toChild(message)
  }

  /** An answer from the agent to a request the client made, noted before it passes on; true when the proxy holds it. */
  const noteChildResponse = (message: RpcMessage): boolean => {
    const id = message.id as string | number
    const ok = message.error === undefined
    if (id === initialize) {
      initialize = null
      const version = record(message.result)['protocolVersion']
      if (ok && version !== 1) {
        io.log(`the agent speaks ACP version ${String(version)}; the proxy knows version 1, so it shows no buttons`)
        buttonsOff = true
      }
    }
    const open = opening.get(id)
    if (open !== undefined) {
      opening.delete(id)
      const named = open.sessionId ?? text(message.result, 'sessionId')
      if (ok && named !== null) {
        const known = sessions.get(named)
        if (known === undefined) sessions.set(named, { cwd: open.cwd, promptedAt: null, held: null, card: null, running: null, cancelled: false })
        else known.cwd = open.cwd
      }
    }
    const closed = closing.get(id)
    if (closed !== undefined) {
      closing.delete(id)
      if (ok) forget(closed)
    }
    const sessionId = prompts.get(id)
    if (sessionId === undefined) {
      return false
    }
    prompts.delete(id)
    const session = sessions.get(sessionId)
    // One held turn per session: a second prompt's answer, or one that came while a move runs, passes through.
    if (session === undefined || !ok || session.held !== null || session.running !== null) {
      return false
    }
    session.held = { id, result: message.result, cards: 0 }
    afterTurn(sessionId, session)
    return true
  }

  /**
   * An agent update for a session whose card is showing: when it is new work,
   * the card is no longer what the agent is doing, so it comes down and the
   * held turn ends before the update reaches the thread. The person reads the
   * agent's work and replies to it.
   */
  const workedOn = (message: RpcMessage): void => {
    const sessionId = text(message.params, 'sessionId')
    const session = sessionId === null ? undefined : sessions.get(sessionId)
    const kind = text(record(message.params)['update'], 'sessionUpdate')
    if (sessionId === null || session === undefined || session.card === null || kind === null || !AGENT_WORK.has(kind)) {
      return
    }
    io.log(`card withdrawn: session ${sessionId}, the agent went on working (${kind})`)
    dropCard(sessionId, session, 'plumbbob: the agent went on working after this card showed, so nothing was sent; read what it did and reply')
    release(session)
  }

  /** A message from the agent. */
  const fromChild = (message: RpcMessage): void => {
    if (isProxyId(message.id)) {
      if (!isResponse(message)) {
        // A request wearing the proxy's prefix could be taken for a card; refuse it.
        io.toChild({ jsonrpc: '2.0', id: message.id, error: { code: -32600, message: `plumbbob: ids starting ${PROXY_ID_PREFIX} are reserved` } })
        return
      }
      const run = running.get(message.id)
      if (run !== undefined) {
        running.delete(message.id)
        moveEnded(run, message)
      }
      return
    }
    if (touchesProxyCall(message)) {
      // The agent may not rewrite or answer for a card the proxy drew.
      if (!isResponse(message) && message.id !== undefined && message.id !== null) {
        io.toChild({ jsonrpc: '2.0', id: message.id, error: { code: -32600, message: "plumbbob: that tool call is not the agent's" } })
      }
      return
    }
    if (isResponse(message) && noteChildResponse(message)) {
      return
    }
    if (message.method === 'session/update') {
      workedOn(message)
    }
    io.toClient(message)
  }

  /** The agent is gone: answer every turn it left open, so no thread waits on it. */
  const shutdown = (): void => {
    const gone = { code: -32603, message: 'plumbbob acp: the agent exited before the turn ended' }
    for (const [name, session] of sessions) {
      dropCard(name, session, 'plumbbob: the agent exited; nothing was sent')
      if (session.held !== null) {
        io.toClient({ jsonrpc: '2.0', id: session.held.id, error: gone })
        session.held = null
      }
    }
    for (const id of prompts.keys()) {
      io.toClient({ jsonrpc: '2.0', id, error: gone })
    }
    prompts.clear()
  }

  return { fromClient, fromChild, shutdown }
}
