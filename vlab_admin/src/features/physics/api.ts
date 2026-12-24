import { apiRequest } from '@/lib/apiClient'
import type {
  PhysicsCategory,
  PhysicsConstant,
  PhysicsEquipmentItem,
  PhysicsExperimentDetail,
  PhysicsExperimentSummary,
  PhysicsInstrument,
  PhysicsReference,
  PhysicsSessionSummary,
  PlacedApparatus,
  SavedPhysicsSimulation,
} from './types'

export const physicsApi = {
  getCategories: async (): Promise<PhysicsCategory[]> => {
    const res = await apiRequest('/physics/categories')
    return res?.categories || []
  },
  getExperiments: async (params: { categoryId?: string; q?: string; difficulty?: string; featured?: string } = {}): Promise<PhysicsExperimentSummary[]> => {
    const qs = new URLSearchParams()
    if (params.categoryId && params.categoryId !== 'all') qs.set('categoryId', params.categoryId)
    if (params.q?.trim()) qs.set('q', params.q.trim())
    if (params.difficulty && params.difficulty !== 'all') qs.set('difficulty', params.difficulty)
    if (params.featured) qs.set('featured', params.featured)
    const res = await apiRequest(`/physics/experiments${qs.toString() ? `?${qs}` : ''}`)
    return res?.experiments || []
  },
  getExperiment: async (id: string): Promise<PhysicsExperimentDetail> => {
    const res = await apiRequest(`/physics/experiments/${encodeURIComponent(id)}`)
    return res?.experiment
  },
  getEquipment: async (categoryId?: string): Promise<PhysicsEquipmentItem[]> => {
    const qs = categoryId && categoryId !== 'all' ? `?categoryId=${encodeURIComponent(categoryId)}` : ''
    const res = await apiRequest(`/physics/equipment${qs}`)
    return res?.equipment || []
  },
  getInstruments: async (): Promise<PhysicsInstrument[]> => {
    const res = await apiRequest('/physics/instruments')
    return res?.instruments || []
  },
  getConstantsAndRefs: async (): Promise<{ constants: PhysicsConstant[]; references: PhysicsReference[] }> => {
    const res = await apiRequest('/physics/constants')
    return { constants: res?.constants || [], references: res?.references || [] }
  },
  startSession: async (experimentId: string, parameters: Record<string, number>, layout?: PlacedApparatus[]) => {
    return apiRequest('/physics/simulation/start', {
      method: 'POST',
      body: JSON.stringify({ experimentId, parameters, layout }),
    })
  },
  updateSession: async (payload: {
    sessionId: string
    status?: 'ACTIVE' | 'PAUSED' | 'STOPPED' | 'RESET'
    parameters?: Record<string, number>
    layout?: PlacedApparatus[]
    connections?: any[]
    simulationTime?: number
    speed?: number
  }) => {
    return apiRequest('/physics/simulation/action', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },
  validateSetup: async (experimentId: string, parameters: Record<string, number>, layout: PlacedApparatus[], simulationTime = 0) => {
    return apiRequest('/physics/simulation/validate', {
      method: 'POST',
      body: JSON.stringify({ experimentId, parameters, layout, simulationTime }),
    })
  },
  saveSimulation: async (payload: {
    sessionId?: string
    experimentId: string
    name: string
    notes?: string
    parameters: Record<string, number>
    apparatusLayout?: PlacedApparatus[]
    connections?: any[]
    instruments?: string[]
    simulationTime?: number
    stateSummary?: Record<string, number>
  }) => {
    return apiRequest('/physics/simulation/save', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },
  resetSession: async (sessionId: string | undefined, experimentId: string) => {
    return apiRequest('/physics/simulation/reset', {
      method: 'POST',
      body: JSON.stringify({ sessionId, experimentId }),
    })
  },
  recordMeasurement: async (payload: {
    sessionId: string
    experimentId: string
    measurementKey: string
    label: string
    numericValue: number
    formattedValue: string
    unit: string
    uncertainty?: number
    simulationTime: number
    note?: string
  }) => {
    return apiRequest('/physics/measurements', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },
  getMeasurements: async (sessionId: string) => {
    const res = await apiRequest(`/physics/measurements/${encodeURIComponent(sessionId)}`)
    return res?.observations || []
  },
  getRecentSessions: async (): Promise<PhysicsSessionSummary[]> => {
    const res = await apiRequest('/physics/student/recent')
    return res?.sessions || []
  },
  getSavedSimulations: async (): Promise<SavedPhysicsSimulation[]> => {
    const res = await apiRequest('/physics/student/saved')
    return res?.saved || []
  },
  deleteSavedSimulation: async (id: number) => {
    return apiRequest(`/physics/student/saved/${id}`, { method: 'DELETE' })
  },
}
