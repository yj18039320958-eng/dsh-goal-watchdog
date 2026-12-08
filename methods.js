export const PACKAGE = 'dsh-goal-watchdog'
export const SERVICE_KEY = 'goalWatchdog'
export const NAMESPACE = 'goalWatchdog'
export const TYPE_BASE = `${PACKAGE}/types`

export const METHODS = [
  { method: 'list', params: [], result: 'Snapshot' },
  {
    method: 'setProtected',
    params: [
      { name: 'sessionId', type: 'string' },
      { name: 'protected', type: 'boolean' },
    ],
    result: 'MutationResult',
  },
]

export const METHOD_NAMES = METHODS.map((entry) => entry.method)
