/**
 * QA-only passive consumer for an already-authorized ordinary Page harness.
 * Host adapters must provide synthetic actor labels and opaque local aliases;
 * this module does not derive credentials, fetch, route or start sessions.
 */
import { verifyPageTrace } from './page-trace-evidence.mjs'
import { verifyPersonalVersionTrace } from './page-version-evidence.mjs'

const ALIAS = /^[a-z][a-z0-9_-]{0,47}$/i
const FINGERPRINT = /^[a-f0-9]{16,128}$/i
function exact(value, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !fields.includes(key))) throw new TypeError('unexpected or sensitive event fields')
}
function alias(value) {
  if (typeof value !== 'string' || !ALIAS.test(value)) throw new TypeError('local alias required')
  return value
}
function fingerprint(value) {
  if (typeof value !== 'string' || !FINGERPRINT.test(value)) throw new TypeError('normalized digest required')
  return value
}
function generation(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError('invalid generation')
  return value
}
function binding(value) {
  exact(value, ['actor','accountId','boardId','noteId','layerId','lifetimeId','membershipEpoch'])
  const result = {
    accountId: alias(value.accountId), boardId: alias(value.boardId), noteId: alias(value.noteId),
    layerId: value.layerId == null ? null : alias(value.layerId),
    lifetimeId: alias(value.lifetimeId), membershipEpoch: alias(value.membershipEpoch),
  }
  if (value.actor != null && !['A','B','organizer'].includes(value.actor)) throw new TypeError('unapproved synthetic actor')
  return result
}
const locator = ({accountId,boardId,noteId,layerId}) => ({accountId,boardId,noteId,layerId})

/** Ingest only decoded, selected events from an existing approved harness. */
export function createOrdinaryPageRecorder({maxEvents = 1024} = {}) {
  if (!Number.isSafeInteger(maxEvents) || maxEvents < 1 || maxEvents > 10000)
    throw new RangeError('invalid event cap')
  const requestEvents = [], versionEvents = [], pending = new Map(), requests = new Map()
  let current = null, visible = true, sealed = false
  // Invalidate observed leases without inventing cancellation evidence.
  function invalidate() {
    for (const r of requests.values()) if (!r.committed) {
      r.invalid = true
      if (pending.has(r.id)) r.mustAbort = true
    }
  }
  function record(event) {
    if (sealed) throw new Error('recorder already sealed')
    exact(event, ['kind','actor','generation','binding','id','visible','ok','version','projectionFingerprint'])
    const kind = event.kind
    if (!['activate','deactivate','visibility','start','abort','response','finish','commit','apply'].includes(kind))
      throw new TypeError('unknown event kind')
    if (requestEvents.length + versionEvents.length >= maxEvents) throw new RangeError('event cap reached')
    if (kind === 'visibility') {
      exact(event, ['kind','visible'])
      if (typeof event.visible !== 'boolean') throw new TypeError('visible must be boolean')
      visible = event.visible
      requestEvents.push({kind, visible})
      versionEvents.push({kind, visible})
      if (!visible) { current = null; invalidate() }
      return
    }
    if (kind === 'deactivate') {
      exact(event, ['kind'])
      current = null
      invalidate()
      versionEvents.push({kind})
      return
    }
    if (kind === 'activate') {
      exact(event, ['kind','generation','binding'])
      const b = binding(event.binding)
      const g = generation(event.generation)
      if (!visible) throw new Error('cannot activate while hidden')
      if (current) invalidate()
      // Each visible activation owns a fresh observation lease, independent of authority generation.
      current = { binding:b, generation:g, lease:Symbol('observation lease') }
      requestEvents.push({kind, generation:g, ...locator(b)})
      versionEvents.push({kind, generation:g, binding:b})
      return
    }
    if (kind === 'apply') {
      if (!current) throw new Error('no active confirmed binding')
      exact(event, ['kind','id','generation','binding','version','projectionFingerprint'])
      const b = binding(event.binding)
      const g = generation(event.generation)
      if (!visible || g !== current.generation || JSON.stringify(b)!==JSON.stringify(current.binding))
        throw new Error('stale projection observation')
      const request = requests.get(alias(event.id))
      if (!request || request.lease !== current.lease || request.invalid || request.aborted ||
          !request.response || !request.ok || !request.committed || request.applied)
        throw new Error('invalid projection apply evidence')
      if (!Number.isSafeInteger(event.version) || event.version < 0) throw new TypeError('invalid version')
      const digest = fingerprint(event.projectionFingerprint)
      request.applied = true
      versionEvents.push({kind:'apply',generation:g,binding:b,version:event.version,
        projectionFingerprint:digest})
      return
    }
    exact(event, kind === 'start' ? ['kind','id','generation','binding'] :
      kind === 'response' ? ['kind','id','ok'] : ['kind','id'])
    const id = alias(event.id)
    if (kind === 'start') {
      if (!current) throw new Error('no active confirmed binding')
      const b = binding(event.binding), g = generation(event.generation)
      if (g !== current.generation || JSON.stringify(b)!==JSON.stringify(current.binding))
        throw new Error('stale request observation')
      if (requests.has(id)) throw new Error('duplicate request id')
      requestEvents.push({kind,id,generation:g,...locator(b)})
      const request = {id,binding:b,generation:g,lease:current.lease,invalid:false,committed:false,aborted:false,response:false,mustAbort:false}
      requests.set(id,request)
      pending.set(id,request)
    } else {
      const request = requests.get(id)
      if (!request) throw new Error('unknown local request id')
      if (kind === 'response') {
        if (typeof event.ok !== 'boolean') throw new TypeError('ok must be boolean')
        if (request.response) throw new Error('duplicate response')
        request.response = true
        request.ok = event.ok
        requestEvents.push({kind,id,ok:event.ok})
      } else if (kind === 'commit') {
        if (!current || !visible || request.invalid || request.aborted || request.committed ||
            !request.response || !request.ok || request.lease !== current.lease || request.generation !== current.generation ||
            JSON.stringify(request.binding)!==JSON.stringify(current.binding))
          throw new Error('invalid personal projection commit')
        request.committed = true
        requestEvents.push({kind,id})
      } else {
        if (kind === 'abort') { request.aborted = true; request.invalid = true }
        pending.delete(id)
        requestEvents.push({kind,id})
      }
    }
  }
  function seal() {
    if (sealed) throw new Error('recorder already sealed')
    sealed = true
    verifyPageTrace(requestEvents)
    verifyPersonalVersionTrace(versionEvents)
    for (const request of requests.values())
      if (request.mustAbort && !request.aborted) throw new Error('missing observed abort')
    if (pending.size) throw new Error('unfinished request lifecycle')
    return Object.freeze({validated:true, requests:requestEvents.length,
      projections:versionEvents.filter(x => x.kind === 'apply').length})
  }
  return Object.freeze({record,seal})
}

