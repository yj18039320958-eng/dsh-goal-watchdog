export const DEFAULT_RESUME_DELAY_MS = 600

/** Return a bounded, unique list of session ids from raw profile config. */
export function normalizeSessionIds(value) {
  if (!Array.isArray(value)) return []
  const result = []
  const seen = new Set()
  for (const candidate of value) {
    if (typeof candidate !== 'string') continue
    const id = candidate.trim()
    if (id.length === 0 || id.length > 200 || seen.has(id)) continue
    seen.add(id)
    result.push(id)
  }
  return result
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Create the event-driven resume policy. All Goal data is read again when the
 * timer fires, so the CAS ref always belongs to the latest durable revision.
 */
export function createGoalWatchdog(ctx, protectedSessionIds, options = {}) {
  const protectedIds = new Set(normalizeSessionIds(protectedSessionIds))
  const states = new Map()
  const delayMs = Number.isSafeInteger(options.delayMs) && options.delayMs >= 0
    ? options.delayMs
    : DEFAULT_RESUME_DELAY_MS
  const scheduleTimer = options.setTimeout ?? setTimeout
  const cancelTimer = options.clearTimeout ?? clearTimeout
  const now = options.now ?? Date.now
  let disposed = false

  function stateFor(id) {
    let state = states.get(id)
    if (state === undefined) {
      state = { timer: undefined, lastResumeAt: undefined, lastError: undefined }
      states.set(id, state)
    }
    return state
  }

  function clearTimer(id) {
    const state = states.get(id)
    if (state?.timer === undefined) return
    cancelTimer(state.timer)
    state.timer = undefined
  }

  function ready(agent) {
    return !disposed
      && protectedIds.has(agent.id)
      && agent.status === 'idle'
      && ctx.agents.get(agent.id) === agent
  }

  function resume(agent) {
    const state = stateFor(agent.id)
    state.timer = undefined
    if (!ready(agent)) return

    let goal
    try {
      goal = ctx.goals.get(agent)
    } catch (error) {
      state.lastError = messageOf(error)
      ctx.logger.warn(`dsh-goal-watchdog: could not read Goal for "${agent.id}": ${state.lastError}`)
      return
    }
    if (goal === undefined || goal.phase === 'complete' || goal.activation === 'armed') return
    if (goal.roundsStarted >= goal.maxGoalRounds) return

    try {
      const resumed = ctx.goals.resume(agent, { id: goal.id, revision: goal.revision })
      state.lastResumeAt = now()
      state.lastError = undefined
      ctx.logger.info(`dsh-goal-watchdog: resumed Goal "${goal.id}" in session "${agent.id}"`)
      return resumed
    } catch (error) {
      state.lastError = messageOf(error)
      ctx.logger.warn(`dsh-goal-watchdog: could not resume Goal for "${agent.id}": ${state.lastError}`)
      return undefined
    }
  }

  function schedule(agent) {
    if (!ready(agent)) {
      clearTimer(agent.id)
      return
    }
    clearTimer(agent.id)
    const state = stateFor(agent.id)
    state.timer = scheduleTimer(() => resume(agent), delayMs)
  }

  function handleStatus(agent, status) {
    if (status !== 'idle') {
      clearTimer(agent.id)
      return
    }
    schedule(agent)
  }

  function forget(id) {
    clearTimer(id)
    states.delete(id)
  }

  function snapshot(id) {
    const state = states.get(id)
    return {
      lastResumeAt: state?.lastResumeAt,
      lastError: state?.lastError,
      pending: state?.timer !== undefined,
    }
  }

  function dispose() {
    disposed = true
    for (const id of states.keys()) clearTimer(id)
    states.clear()
  }

  return {
    schedule,
    handleStatus,
    forget,
    snapshot,
    dispose,
    protects: (id) => protectedIds.has(id),
    protectedIds: [...protectedIds],
  }
}
