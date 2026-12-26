import { apiRequest } from '@/lib/apiClient'

/** Owner-managed availability and description overrides for each simulation. */
export type SimSetting = { simId: string; isActive: boolean; description: string | null }

export const scienceApi = {
  /** Settings for every simulation that has an owner override; missing ids are active with the catalogue text. */
  settings: async (): Promise<Record<string, SimSetting>> => {
    const res = await apiRequest('/science/simulations')
    const list: SimSetting[] = res?.settings || []
    return Object.fromEntries(list.map((s) => [s.simId, s]))
  },
}
