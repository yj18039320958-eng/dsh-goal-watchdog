import { METHOD_NAMES, NAMESPACE, SERVICE_KEY } from './methods.js'
import { createGoalWatchdog, normalizeSessionIds } from './watchdog.js'

export const inject = ['agents', 'goals', 'configEditor', 'sessionController', 'sessionQuery']

/** Read the Goal projection carried by a cold or live Session summary. */
export function goalFromProjection(value) {
  const projection = value?.current ?? value
  const goal = projection?.goal
  if (goal === null || typeof goal !== 'object' || typeof goal.phase !== 'string') return undefined
  return {
    ...goal,
    roundsStarted: Number(projection.roundsStarted) || 0,
    createdAt: Number(projection.createdAt) || Number(goal.createdAt) || 0,
    updatedAt: Number(projection.updatedAt) || Number(goal.updatedAt) || 0,
  }
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

export function apply(ctx, config) {
  const watchdog = createGoalWatchdog(ctx, config?.protectedSessionIds)
  const entry = ctx.fiber.entry

  ctx.effect(() => {
    const offStatus = ctx.on('agent/status', ({ agent, status }) => watchdog.handleStatus(agent, status))
    const offCreated = ctx.on('agent/created', ({ agent }) => watchdog.schedule(agent))
    const offDisposed = ctx.on('agent/disposed', ({ agent }) => watchdog.forget(agent.id))
    for (const agent of ctx.agents.list()) watchdog.schedule(agent)
    return () => {
      offStatus()
      offCreated()
      offDisposed()
      watchdog.dispose()
    }
  }, 'dsh-goal-watchdog.lifecycle')

  function liveGoal(agent) {
    try {
      return ctx.goals.get(agent)
    } catch (error) {
      ctx.logger.warn(`dsh-goal-watchdog: Goal read failed for "${agent.id}": ${errorMessage(error)}`)
      return undefined
    }
  }

  async function list() {
    const signal = new AbortController().signal
    const page = await ctx.sessionController.list({}, signal)
    const rows = new Map()

    for (const summary of page.items ?? []) {
      const agent = ctx.agents.get(summary.sessionId)
      const goal = agent === undefined
        ? goalFromProjection(summary.projections?.values?.goal)
        : liveGoal(agent) ?? goalFromProjection(summary.projections?.values?.goal)
      if (goal === undefined) continue
      rows.set(summary.sessionId, {
        sessionId: summary.sessionId,
        title: undefined,
        objective: goal.objective,
        phase: goal.phase,
        activation: agent === undefined ? undefined : goal.activation,
        roundsStarted: goal.roundsStarted,
        maxGoalRounds: goal.maxGoalRounds,
        running: summary.running === true,
        live: agent !== undefined,
        updatedAt: Math.max(Number(summary.updatedAt) || 0, Number(goal.updatedAt) || 0, Number(goal.createdAt) || 0),
        protected: watchdog.protects(summary.sessionId),
        ...watchdog.snapshot(summary.sessionId),
      })
    }

    // A just-created Goal can precede the next Session-list projection hint.
    for (const agent of ctx.agents.list()) {
      if (rows.has(agent.id)) continue
      const goal = liveGoal(agent)
      if (goal === undefined) continue
      rows.set(agent.id, {
        sessionId: agent.id,
        title: undefined,
        objective: goal.objective,
        phase: goal.phase,
        activation: goal.activation,
        roundsStarted: goal.roundsStarted,
        maxGoalRounds: goal.maxGoalRounds,
        running: agent.status === 'running',
        live: true,
        updatedAt: Math.max(Number(goal.updatedAt) || 0, Number(goal.createdAt) || 0),
        protected: watchdog.protects(agent.id),
        ...watchdog.snapshot(agent.id),
      })
    }

    const ids = [...rows.keys()]
    if (ids.length > 0) {
      try {
        const titles = await ctx.sessionQuery.readTitleSnapshots(ids, signal)
        for (const result of titles) {
          if (result.status !== 'fulfilled') continue
          const row = rows.get(result.sessionId)
          const title = result.value?.title?.title
          if (row !== undefined && typeof title === 'string' && title.length > 0) row.title = title
        }
      } catch (error) {
        // Titles are an optional presentation aid; Goal rows remain usable.
        ctx.logger.warn(`dsh-goal-watchdog: title lookup failed: ${errorMessage(error)}`)
      }
    }

    return {
      items: [...rows.values()].sort((left, right) => right.updatedAt - left.updatedAt),
      protectedSessionIds: watchdog.protectedIds,
    }
  }

  async function setProtected(sessionId, isProtected) {
    const enabled = isProtected
    const id = typeof sessionId === 'string' ? sessionId.trim() : ''
    if (id.length === 0 || id.length > 200) throw new Error('a valid sessionId is required')
    if (typeof enabled !== 'boolean') throw new Error('protected must be a boolean')
    if (entry === undefined) throw new Error('Configuration cannot be saved in this profile')

    const normalizedSessionId = id
    const currentIds = normalizeSessionIds(config?.protectedSessionIds)
    const unchanged = enabled === currentIds.includes(normalizedSessionId)
    if (!unchanged) {
      try {
        await ctx.configEditor.edit(entry, (current, inherited) => {
          const base = { ...inherited, ...current }
          const ids = normalizeSessionIds(current.protectedSessionIds ?? inherited.protectedSessionIds)
          const next = ids.filter((candidate) => candidate !== normalizedSessionId)
          if (enabled) next.push(normalizedSessionId)
          return { ...base, protectedSessionIds: next }
        })
      } catch (error) {
        throw new Error(`Goal protection was not saved: ${errorMessage(error)}`)
      }
    } else if (enabled) {
      const agent = ctx.agents.get(normalizedSessionId)
      if (agent !== undefined) watchdog.schedule(agent)
    }
    return { accepted: true, sessionId: normalizedSessionId, protected: enabled }
  }

  const service = { list, setProtected }
  Object.defineProperty(service, 'typertRemote', {
    value: Object.freeze({ service, serviceKey: SERVICE_KEY, namespace: NAMESPACE }),
    enumerable: true,
  })
  ctx.effect(() => ctx.provide(SERVICE_KEY, service), 'dsh-goal-watchdog.remote')

  const missing = METHOD_NAMES.filter((name) => typeof service[name] !== 'function')
  if (missing.length > 0) throw new Error(`Remote methods not implemented: ${missing.join(', ')}`)
}
