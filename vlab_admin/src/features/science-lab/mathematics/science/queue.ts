/**
 * Queuing theory for the Mathematics Lab: steady-state formulas for ten classic models, and a discrete-event
 * simulation with genuinely stochastic arrivals and service that drives the 3D animation.
 *
 * Units: time in minutes, rates per minute. K is the system capacity (waiting + in service), N the calling
 * population of a finite-source model.
 */
import { makeRng, randErlang, randExp, randGamma, type Rng } from './stats.ts'

export type QueueModelId = 'mm1' | 'mm1k' | 'mmc' | 'mmck' | 'mmcc' | 'mminf' | 'finite' | 'mg1' | 'md1' | 'mek1'
export type ServiceDist = 'exp' | 'det' | 'erlang' | 'gamma'
export type QueueParams = { lambda: number; mu: number; c: number; K: number; N: number; k: number; cv: number }

export type QueueModel = {
  id: QueueModelId; kendall: string; name: string; description: string
  /** Which parameters the model uses (others are fixed). */
  uses: { c: boolean; K: boolean; N: boolean; k: boolean; cv: boolean }
  service: ServiceDist; servers: 'one' | 'c' | 'inf'; capacity: 'inf' | 'K' | 'c'; finiteSource: boolean
}
export const QUEUE_MODELS: QueueModel[] = [
  { id: 'mm1', kendall: 'M/M/1', name: 'Single server, infinite queue', description: 'Poisson arrivals, exponential service, one server, unlimited waiting room.', uses: { c: false, K: false, N: false, k: false, cv: false }, service: 'exp', servers: 'one', capacity: 'inf', finiteSource: false },
  { id: 'mm1k', kendall: 'M/M/1/K', name: 'Single server, finite capacity', description: 'At most K customers in the system; arrivals that find it full are turned away (blocked).', uses: { c: false, K: true, N: false, k: false, cv: false }, service: 'exp', servers: 'one', capacity: 'K', finiteSource: false },
  { id: 'mmc', kendall: 'M/M/c', name: 'Multiple servers, infinite queue', description: 'c identical parallel counters fed by one common queue (Erlang C).', uses: { c: true, K: false, N: false, k: false, cv: false }, service: 'exp', servers: 'c', capacity: 'inf', finiteSource: false },
  { id: 'mmck', kendall: 'M/M/c/K', name: 'Multiple servers, finite capacity', description: 'c counters and room for at most K customers in total.', uses: { c: true, K: true, N: false, k: false, cv: false }, service: 'exp', servers: 'c', capacity: 'K', finiteSource: false },
  { id: 'mmcc', kendall: 'M/M/c/c', name: 'Erlang loss system', description: 'No waiting room: a customer who finds every counter busy is lost (Erlang B, telephone trunks).', uses: { c: true, K: false, N: false, k: false, cv: false }, service: 'exp', servers: 'c', capacity: 'c', finiteSource: false },
  { id: 'mminf', kendall: 'M/M/∞', name: 'Infinite servers (self-service)', description: 'Every arrival is served at once; nobody waits. The number in the system is Poisson.', uses: { c: false, K: false, N: false, k: false, cv: false }, service: 'exp', servers: 'inf', capacity: 'inf', finiteSource: false },
  { id: 'finite', kendall: 'M/M/c//N', name: 'Finite calling population', description: 'N sources (e.g. machines) each request service at rate λ while idle; c repair crews (machine-interference model).', uses: { c: true, K: false, N: true, k: false, cv: false }, service: 'exp', servers: 'c', capacity: 'inf', finiteSource: true },
  { id: 'mg1', kendall: 'M/G/1', name: 'General service time', description: 'Service times with any distribution of mean 1/μ and chosen coefficient of variation (gamma), Pollaczek–Khinchine formula.', uses: { c: false, K: false, N: false, k: false, cv: true }, service: 'gamma', servers: 'one', capacity: 'inf', finiteSource: false },
  { id: 'md1', kendall: 'M/D/1', name: 'Deterministic service', description: 'Every service takes exactly 1/μ: the waiting is half that of M/M/1.', uses: { c: false, K: false, N: false, k: false, cv: false }, service: 'det', servers: 'one', capacity: 'inf', finiteSource: false },
  { id: 'mek1', kendall: 'M/Eₖ/1', name: 'Erlang-k service', description: 'Service made of k exponential phases (less variable than exponential as k grows).', uses: { c: false, K: false, N: false, k: true, cv: false }, service: 'erlang', servers: 'one', capacity: 'inf', finiteSource: false },
]
export const findModel = (id: string) => QUEUE_MODELS.find((m) => m.id === id) ?? QUEUE_MODELS[0]

/** Number of servers, capacity and population actually used by a model. */
export function effective(model: QueueModel, p: QueueParams) {
  const c = model.servers === 'one' ? 1 : model.servers === 'inf' ? Infinity : Math.max(1, Math.round(p.c))
  const K = model.capacity === 'inf' ? Infinity : model.capacity === 'c' ? c : Math.max(c, Math.round(p.K))
  const N = model.finiteSource ? Math.max(1, Math.round(p.N)) : Infinity
  return { c, K, N }
}

export type QueueMetrics = {
  stable: boolean; rho: number; a: number; P0: number; L: number; Lq: number; W: number; Wq: number
  lambdaEff: number; pBlock: number; pWait: number; utilization: number; probs: number[]; note?: string
}

/** Steady-state performance measures. `probs[n]` = P(n in system) where it is available. */
export function queueMetrics(model: QueueModel, p: QueueParams): QueueMetrics {
  const { c, K, N } = effective(model, p)
  const { lambda, mu } = p
  const a = lambda / mu

  if (model.servers === 'inf') {
    const probs = Array.from({ length: Math.ceil(a + 6 * Math.sqrt(a) + 6) }, (_, n) => Math.exp(n * Math.log(a) - a - lnFact(n)))
    return { stable: true, rho: 0, a, P0: Math.exp(-a), L: a, Lq: 0, W: 1 / mu, Wq: 0, lambdaEff: lambda, pBlock: 0, pWait: 0, utilization: NaN, probs, note: 'Utilisation is not defined with infinitely many servers; the mean number busy is λ/μ.' }
  }

  if (model.service !== 'exp') {
    // M/G/1 family: Pollaczek–Khinchine. σ² is the variance of the service time.
    const rho = a
    const varS = model.service === 'det' ? 0 : model.service === 'erlang' ? 1 / (Math.max(1, Math.round(p.k)) * mu * mu) : (p.cv / mu) ** 2
    if (rho >= 1) return unstable(a, rho, lambda)
    const Lq = (lambda * lambda * varS + rho * rho) / (2 * (1 - rho))
    const Wq = Lq / lambda
    return { stable: true, rho, a, P0: 1 - rho, Lq, Wq, W: Wq + 1 / mu, L: Lq + rho, lambdaEff: lambda, pBlock: 0, pWait: rho, utilization: rho, probs: [], note: 'Pollaczek–Khinchine mean-value formula (the distribution of the number in system is not geometric).' }
  }

  // Birth–death chain: p_n ∝ Π λ_i / μ_{i+1}.
  const maxN = Number.isFinite(K) ? K : Number.isFinite(N) ? N : Infinity
  const rho = a / c
  if (!Number.isFinite(maxN) && rho >= 1) return unstable(a, rho, lambda)
  const limit = Number.isFinite(maxN) ? maxN : Math.max(200, Math.ceil(c + Math.log(1e-14) / Math.log(rho)))
  const w: number[] = [1]
  for (let n = 1; n <= limit; n++) {
    const birth = Number.isFinite(N) ? (N - (n - 1)) * lambda : lambda
    const death = Math.min(n, c) * mu
    w.push(w[n - 1] * (birth / death))
  }
  let Z = w.reduce((s, x) => s + x, 0)
  if (!Number.isFinite(maxN)) {
    // exact tail for the infinite-capacity M/M/c: Σ_{n>limit} w_limit ρ^{n−limit}
    Z += (w[limit] * rho) / (1 - rho)
  }
  const probs = w.map((x) => x / Z)
  let L = 0, Lq = 0, busy = 0
  probs.forEach((pn, n) => { L += n * pn; Lq += Math.max(0, n - c) * pn; busy += Math.min(n, c) * pn })
  if (!Number.isFinite(maxN)) {
    // add the tail contributions analytically for M/M/c (Erlang C closed form)
    const P0 = probs[0]
    const ErlangLq = (P0 * a ** c * rho) / (factorial(c) * (1 - rho) ** 2)
    Lq = ErlangLq
    L = Lq + a
    busy = a
  }
  const pFull = Number.isFinite(K) ? probs[K] ?? 0 : 0
  const lambdaEff = Number.isFinite(N) ? lambda * (N - L) : lambda * (1 - pFull)
  const W = L / lambdaEff, Wq = Lq / lambdaEff
  const pWait = Number.isFinite(maxN) ? probs.slice(c).reduce((s, x) => s + x, 0) - (Number.isFinite(K) ? pFull : 0) : erlangC(c, a)
  return { stable: true, rho, a, P0: probs[0], L, Lq, W, Wq, lambdaEff, pBlock: pFull, pWait: Math.max(0, pWait), utilization: busy / c, probs }
}
function unstable(a: number, rho: number, lambda: number): QueueMetrics {
  return { stable: false, rho, a, P0: 0, L: Infinity, Lq: Infinity, W: Infinity, Wq: Infinity, lambdaEff: lambda, pBlock: 0, pWait: 1, utilization: 1, probs: [], note: 'ρ ≥ 1: arrivals outpace service, so the queue grows without bound and there is no steady state.' }
}
const lnFact = (n: number) => { let s = 0; for (let i = 2; i <= n; i++) s += Math.log(i); return s }
const factorial = (n: number) => Math.exp(lnFact(n))
/** Erlang B blocking probability, by the stable recursion B(0) = 1, B(k) = aB/(k + aB). */
export function erlangB(c: number, a: number) { let B = 1; for (let k = 1; k <= c; k++) B = (a * B) / (k + a * B); return B }
/** Erlang C: probability that an arrival must wait in M/M/c. */
export function erlangC(c: number, a: number) { const rho = a / c; if (rho >= 1) return 1; const B = erlangB(c, a); return B / (1 - rho + rho * B) }

/* ───────── discrete-event simulation ───────── */
export type CustState = 'arriving' | 'queue' | 'service' | 'done' | 'rejected' | 'idle'
export type Customer = {
  id: number; state: CustState; arrival: number; serviceStart: number; serviceEnd: number; server: number
  /** Next time a finite-source customer requests service (while idle). */
  wake: number
}
export type QueueEvent = { type: 'arrive' | 'reject' | 'start' | 'depart'; id: number; time: number; server?: number }

export class QueueSimulation {
  time = 0
  customers = new Map<number, Customer>()
  queue: number[] = []
  servers: (number | null)[] = []
  arrivals = 0
  rejected = 0
  departed = 0
  started = 0
  sumWait = 0
  sumSojourn = 0
  areaQ = 0
  areaL = 0
  areaBusy = 0
  /** Time spent in each state n (customers in system), for the empirical distribution. */
  timeInState: number[] = []
  private nextId = 1
  private nextArrival = Infinity
  private rng: Rng
  model: QueueModel
  params: QueueParams

  constructor(model: QueueModel, params: QueueParams, seed = 1) {
    this.model = model
    this.params = params
    this.rng = makeRng(seed)
    this.configure(model, params)
  }

  /** Applies new parameters without discarding the customers already present. Exponential clocks are memoryless, so redrawing them is exact. */
  configure(model: QueueModel, params: QueueParams) {
    const modelChanged = model.id !== this.model.id
    this.model = model
    this.params = params
    const { c, N } = effective(model, params)
    const visible = Number.isFinite(c) ? c : Math.max(this.servers.length, 8)
    while (this.servers.length < visible) this.servers.push(null)
    if (Number.isFinite(c) && this.servers.length > c) {
      // remove idle counters above c; busy ones finish their customer and then close
      while (this.servers.length > c && this.servers[this.servers.length - 1] === null) this.servers.pop()
    }
    if (model.finiteSource) {
      const pop = [...this.customers.values()].filter((x) => x.state !== 'done' && x.state !== 'rejected')
      for (let i = pop.length; i < N; i++) this.addIdle()
      // a smaller population: idle sources leave first (busy ones stay until served)
      let extra = pop.length - N
      for (const x of pop) if (extra > 0 && x.state === 'idle') { this.customers.delete(x.id); extra-- }
      for (const x of this.customers.values()) if (x.state === 'idle') x.wake = this.time + randExp(this.rng, params.lambda)
      this.nextArrival = Infinity
    } else {
      if (modelChanged) for (const x of this.customers.values()) if (x.state === 'idle') this.customers.delete(x.id)
      this.nextArrival = this.time + randExp(this.rng, params.lambda)
    }
    this.fillServers()
  }

  private addIdle() {
    const id = this.nextId++
    this.customers.set(id, { id, state: 'idle', arrival: NaN, serviceStart: NaN, serviceEnd: NaN, server: -1, wake: this.time + randExp(this.rng, this.params.lambda) })
  }

  serviceTime() {
    const { mu, k, cv } = this.params
    switch (this.model.service) {
      case 'exp': return randExp(this.rng, mu)
      case 'det': return 1 / mu
      case 'erlang': return randErlang(this.rng, Math.max(1, Math.round(k)), 1 / mu)
      case 'gamma': return cv < 1e-3 ? 1 / mu : randGamma(this.rng, 1 / (cv * cv), mu / (cv * cv))
    }
  }

  inSystem() { let n = 0; for (const x of this.customers.values()) if (x.state === 'queue' || x.state === 'service') n++; return n }
  busy() { return this.servers.filter((s) => s !== null).length }

  /** Advances the simulation by dt minutes, returning the events that happened (in order). */
  advance(dt: number): QueueEvent[] {
    const events: QueueEvent[] = []
    const end = this.time + dt
    for (let guard = 0; guard < 100000; guard++) {
      const [tNext, kind, who] = this.nextEvent()
      if (tNext > end) break
      this.accumulate(tNext - this.time)
      this.time = tNext
      if (kind === 'arrival') this.arrive(events, who)
      else this.depart(who, events)
    }
    this.accumulate(end - this.time)
    this.time = end
    // forget customers that have left (the view keeps its own copy for the exit walk)
    for (const x of this.customers.values()) if (x.state === 'done' || x.state === 'rejected') this.customers.delete(x.id)
    return events
  }

  private nextEvent(): [number, 'arrival' | 'departure', number] {
    let t = this.nextArrival, kind: 'arrival' | 'departure' = 'arrival', who = -1
    if (this.model.finiteSource) {
      t = Infinity
      for (const x of this.customers.values()) if (x.state === 'idle' && x.wake < t) { t = x.wake; who = x.id }
    }
    this.servers.forEach((id, s) => {
      if (id === null) return
      const x = this.customers.get(id)!
      if (x.serviceEnd < t) { t = x.serviceEnd; kind = 'departure'; who = s }
    })
    return [t, kind, who]
  }

  private accumulate(h: number) {
    if (h <= 0) return
    const q = this.queue.length, b = this.busy(), n = q + b
    this.areaQ += q * h
    this.areaBusy += b * h
    this.areaL += n * h
    while (this.timeInState.length <= n) this.timeInState.push(0)
    this.timeInState[n] += h
  }

  private arrive(events: QueueEvent[], who: number) {
    const { K } = effective(this.model, this.params)
    let x: Customer
    if (this.model.finiteSource) {
      x = this.customers.get(who)!
      x.state = 'arriving'
    } else {
      const id = this.nextId++
      x = { id, state: 'arriving', arrival: this.time, serviceStart: NaN, serviceEnd: NaN, server: -1, wake: NaN }
      this.customers.set(id, x)
      this.nextArrival = this.time + randExp(this.rng, this.params.lambda)
    }
    x.arrival = this.time
    this.arrivals++
    if (this.inSystem() >= K) {
      x.state = 'rejected'
      this.rejected++
      events.push({ type: 'reject', id: x.id, time: this.time })
      return
    }
    events.push({ type: 'arrive', id: x.id, time: this.time })
    x.state = 'queue'
    this.queue.push(x.id)
    this.fillServers(events)
  }

  private depart(server: number, events: QueueEvent[]) {
    const id = this.servers[server]!
    const x = this.customers.get(id)!
    this.servers[server] = null
    this.departed++
    this.sumSojourn += this.time - x.arrival
    events.push({ type: 'depart', id, time: this.time, server })
    if (this.model.finiteSource) {
      // the source returns to the calling population and starts a new idle period
      x.state = 'idle'
      x.server = -1
      x.wake = this.time + randExp(this.rng, this.params.lambda)
    } else x.state = 'done'
    const { c } = effective(this.model, this.params)
    if (Number.isFinite(c)) while (this.servers.length > c && this.servers[this.servers.length - 1] === null) this.servers.pop()
    this.fillServers(events)
  }

  private fillServers(events?: QueueEvent[]) {
    const { c } = effective(this.model, this.params)
    while (this.queue.length) {
      let s = this.servers.findIndex((v, i) => v === null && i < c)
      if (s < 0 && !Number.isFinite(c)) { this.servers.push(null); s = this.servers.length - 1 }
      if (s < 0) break
      const id = this.queue.shift()!
      const x = this.customers.get(id)!
      x.state = 'service'
      x.server = s
      x.serviceStart = this.time
      x.serviceEnd = this.time + this.serviceTime()
      this.servers[s] = id
      this.started++
      this.sumWait += this.time - x.arrival
      events?.push({ type: 'start', id, time: this.time, server: s })
    }
  }

  /** Running estimates from the simulation so far. */
  stats() {
    const T = this.time || 1e-9
    const { c } = effective(this.model, this.params)
    return {
      time: this.time, arrivals: this.arrivals, rejected: this.rejected, departed: this.departed,
      waiting: this.queue.length, inService: this.busy(), inSystem: this.queue.length + this.busy(),
      Wq: this.started ? this.sumWait / this.started : NaN, W: this.departed ? this.sumSojourn / this.departed : NaN,
      Lq: this.areaQ / T, L: this.areaL / T, utilization: Number.isFinite(c) ? this.areaBusy / (c * T) : NaN, meanBusy: this.areaBusy / T,
      pBlock: this.arrivals ? this.rejected / this.arrivals : 0, throughput: this.departed / T,
      dist: this.timeInState.map((x) => x / T),
    }
  }
}
