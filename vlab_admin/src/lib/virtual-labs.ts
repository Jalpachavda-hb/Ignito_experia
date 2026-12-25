/** Resolves browser-based 3D virtual lab routes (Physics, Chemistry & Mathematics) from DB lab rows or built-in entries. */
export function getVirtualLabRoute(lab: any): string | null {
  if (!lab) return null
  const id = String(lab.id || lab.labId || lab.LabId || lab.labCode || lab.LabCode || lab._id || '').toLowerCase()
  const title = String(lab.title || lab.name || lab.Title || '').toLowerCase()
  const kind = String(lab.kind || '').toLowerCase()
  const runtime = String(lab.runtimeType || lab.RuntimeType || lab.runtime?.type || '').toLowerCase()
  const hasTaskDef = Boolean(String(lab.taskDefinition || lab.TaskDefinition || '').trim())
  const normalized = `${id} ${title}`

  // Mathematics first. Labs created in the Owner panel default to runtime "ide", so a maths lab without a
  // task definition is the simulation lab: it has no container to open. Maths labs with a container keep it.
  const isScience = /physic|chem/.test(normalized)
  if (
    kind === 'mathematics-virtual' ||
    id === 'mathematics-virtual-lab' ||
    (['', 'ide', 'browser'].includes(runtime) && !hasTaskDef && !isScience && /\bmath(s|ematics?|ematical|ematica)?\b/.test(normalized))
  ) {
    return '/student/math-lab'
  }

  if (
    kind === 'physics-virtual' ||
    id === 'physics-virtual-lab' ||
    id === 'physics-lab' ||
    ((id.includes('physics') || id.includes('physical') || title.includes('physics') || title.includes('physical')) &&
      (runtime === 'browser' || !hasTaskDef || id.includes('physics') || id.includes('physical')))
  ) {
    return '/student/physics-lab'
  }

  if (
    kind === 'chemistry-virtual' ||
    id === 'chemistry-virtual-lab' ||
    id === 'chemistry-lab' ||
    ((id.includes('chemistry') || /\bchem\b/.test(normalized) || title.includes('chemistry')) &&
      (runtime === 'browser' || !hasTaskDef || id.includes('chemistry') || /\bchem\b/.test(id)))
  ) {
    return '/student/chemistry'
  }

  return null
}

export function isSimulationOnlyLab(lab: any): boolean {
  if (!lab) return false
  const runtime = String(lab.runtimeType || lab.RuntimeType || lab.runtime?.type || '').toLowerCase()
  return runtime === 'browser' || Boolean(getVirtualLabRoute(lab))
}
