import { executeRequest } from '@/Utils/GetApiHandler'

const get = (path, params) => executeRequest(`/chemistry${path}`, { params, auth: true })
const send = (method, path, body) => executeRequest(`/chemistry${path}`, { method, body: body || {}, auth: true })

export const chemistryApi = {
  chemicals: async () => (await get('/chemicals')).chemicals,
  reactions: async () => (await get('/reactions')).reactions,
  experiments: async () => (await get('/experiments')).experiments,
  experiment: async (id) => (await get(`/experiments/${id}`)).experiment,
  categories: async () => (await get('/categories')).categories,
  equipment: async () => (await get('/equipment')).equipment,
  start: async (experimentId) => (await send('POST', '/simulation/start', { experimentId })).attempt,
  saveActions: async (body) => (await send('POST', '/simulation/action', body)).actionCount,
  submit: async (body) => (await send('POST', '/student/submit', body)).report,
  addNote: async (body) => (await send('POST', '/student/observations', body)).notes,
  attempts: async () => (await get('/student/attempts')).attempts,
  report: async (id) => (await get(`/student/results/${id}`)).report,
  saved: async () => (await get('/student/saved')).saved,
  savedWorkspace: async (id) => (await get(`/student/saved/${id}`)).workspace,
  save: async (name, actions) => (await send('POST', '/student/saved', { name, actions })).saved,
  deleteSaved: (id) => send('DELETE', `/student/saved/${id}`),
  faculty: {
    summary: async () => (await get('/faculty/summary')).summary,
    results: async (params) => (await get('/faculty/results', params)).results,
    report: async (id) => (await get(`/faculty/results/${id}`)).report,
    students: async () => (await get('/faculty/students')).students,
    review: async (id, body) => (await send('PUT', `/faculty/results/${id}/review`, body)).report,
  },
}
