import { METHODS, NAMESPACE, PACKAGE, SERVICE_KEY, TYPE_BASE } from './methods.js'

function parseString(value) {
  if (value === undefined || value === null) return value
  if (typeof value !== 'string') throw new TypeError('expected a string')
  return value
}

function parseBoolean(value) {
  if (value === undefined || value === null) return value
  if (typeof value !== 'boolean') throw new TypeError('expected a boolean')
  return value
}

const factories = {
  string: () => ({ parse: parseString }),
  boolean: () => ({ parse: parseBoolean }),
}
const pass = () => ({ parse: (value) => value })
const codec = (typeSymbol, type) => ({
  mode: 'strict',
  typeSymbol,
  create: factories[type] ?? pass,
})

const invocations = METHODS.map((entry) => ({
  id: `${PACKAGE}#${NAMESPACE}/${entry.method}`,
  service: SERVICE_KEY,
  namespace: NAMESPACE,
  method: entry.method,
  invocation: { kind: 'direct' },
  parameters: entry.params.map((param) => ({
    name: param.name,
    wire: param.name,
    source: 'json',
    codec: codec(`${TYPE_BASE}#${param.type}`, param.type),
  })),
  result: codec(`${TYPE_BASE}#${entry.result}`),
}))

export const TYPERT = {
  package: PACKAGE,
  face: 'host',
  schemas: [],
  invocations,
  model: { services: [], events: [], objects: [] },
}

export default TYPERT
