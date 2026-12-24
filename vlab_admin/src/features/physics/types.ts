export type PhysicsNavKey =
  | 'home'
  | 'catalogue'
  | 'mechanics'
  | 'electricity'
  | 'magnetism'
  | 'optics'
  | 'waves'
  | 'thermodynamics'
  | 'modern'
  | 'electronics'
  | 'laser-optics'
  | 'solid-state'
  | 'instruments'
  | 'my-simulations'
  | 'saved'
  | 'resources'

export interface PhysicsCategory {
  id: string
  name: string
  slug: string
  description: string
  iconKey: string
  accentColor: string
  workstationKey?: string
  displayOrder: number
  isActive: boolean
  experimentCount: number
}

export interface PhysicsParam {
  key: string
  label: string
  unit: string
  inputType: 'slider' | 'number' | 'select' | 'toggle'
  defaultValue: number
  minValue: number | null
  maxValue: number | null
  stepValue: number | null
  options?: { label: string; value: number }[] | null
  description?: string
}

export interface PhysicsEquation {
  label: string
  formula: string
  description?: string
}

export interface PhysicsGraphConfig {
  key: string
  title: string
  xKey: string
  xLabel: string
  xUnit: string
  yKey: string
  yLabel: string
  yUnit: string
  color: string
  type: 'line' | 'scatter' | 'area' | 'bar'
}

export interface PhysicsEquipmentItem {
  id: string
  categoryId?: string
  name: string
  group: string
  description: string
  role?: string
  quantity?: number
  modelKey: string
  materialPreset?: string
  defaultPosition?: [number, number, number]
  defaultRotation?: [number, number, number]
  isSnappable?: boolean
  connectionPorts?: { id: string; type: string; position: [number, number, number] }[]
  measurementCapability?: { type: string; unit: string; resolution: number } | null
}

export interface PhysicsInstrument {
  id: string
  name: string
  instrumentType: string
  description: string
  unit: string
  secondaryUnits: string[]
  minRange: number
  maxRange: number
  resolution: number
  uncertainty: number
  precisionDigits: number
  calibrationOffset: number
  supportedCategories: string[]
  modelKey?: string
}

export interface PhysicsConstant {
  symbol: string
  name: string
  value: number
  unit: string
  uncertainty: number
  source: string
  category: string
}

export interface PhysicsReference {
  title: string
  authors?: string
  publication?: string
  year?: number
  url?: string
  categoryId?: string | null
}

export interface PhysicsExperimentSummary {
  id: string
  categoryId: string
  categoryName: string
  accentColor: string
  number: number
  slug: string
  title: string
  summary: string
  difficulty: 'Foundation' | 'Intermediate' | 'Advanced'
  engineKey: string
  solverKey: string
  sceneKey: string
  modelType: 'EXACT_ANALYTICAL' | 'NUMERICAL_INTEGRATION' | 'CONCEPTUAL_MODEL'
  durationMinutes: number
  status: string
  isFeatured: boolean
  /** Laboratory experiments name the browser simulation that runs them. */
  metadata?: { simId?: string; simMode?: string | null; instruments?: string[] }
}

export interface PhysicsExperimentDetail extends PhysicsExperimentSummary {
  theory: {
    introduction: string
    objective: string
    theoryText: string
    physicalLaws: string[]
    setupDescription: string
    measurementInstructions: string
    modelCaveats: string
  } | null
  steps: { stepNumber: number; title: string; instruction: string; measurementHint?: string | null }[]
  params: PhysicsParam[]
  equations: PhysicsEquation[]
  graphs: PhysicsGraphConfig[]
  equipment: PhysicsEquipmentItem[]
  config: {
    timeStep: number
    maxDuration: number
    defaultSpeed: number
    initialConditions: Record<string, number>
    instruments: string[]
  } | null
  connections: {
    fromEquipmentId: string
    fromPort: string
    toEquipmentId: string
    toPort: string
    connectionType: string
    isRequired: boolean
    label: string
  }[]
  references: PhysicsReference[]
}

export interface PlacedApparatus {
  instanceId: string
  equipmentId: string
  name: string
  modelKey: string
  position: [number, number, number]
  rotation: [number, number, number]
  snapped: boolean
}

export interface SimulationState {
  time: number
  readings: Record<string, number>
  visual: Record<string, any>
}

export interface SavedPhysicsSimulation {
  id: number
  experimentId: string
  title: string
  categoryId: string
  difficulty: string
  name: string
  notes: string
  parameters: Record<string, number>
  apparatusLayout: PlacedApparatus[]
  connections: any[]
  instruments: string[]
  createdAt: string
  updatedAt: string
}

export interface PhysicsSessionSummary {
  id: string
  experimentId: string
  title: string
  categoryId: string
  difficulty: string
  status: string
  parameters: Record<string, number>
  simulationTime: number
  speed: number
  updatedAt: string
}
