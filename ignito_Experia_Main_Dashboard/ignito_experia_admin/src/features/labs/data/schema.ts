import { z } from 'zod'

export const labStatusSchema = z.union([
  z.literal('active'),
  z.literal('inactive'),
  z.literal('deleted'),
  z.literal('maintenance'),
])
export type LabStatus = z.infer<typeof labStatusSchema>

// PAID: students need tokens (existing behaviour). FREE: students start the lab without tokens.
export const labAccessTypeSchema = z.union([z.literal('PAID'), z.literal('FREE')])
export type LabAccessType = z.infer<typeof labAccessTypeSchema>

export const labSchema = z.object({
  id: z.string().min(1, 'Lab Code is required.'),
  title: z.string().min(1, 'Title is required.'),
  subtitle: z.string().optional().default(''),
  logoUrl: z.string().optional().default(''),
  category: z.string().optional().default(''),
  categoryId: z.number().nullable().optional().default(null),
  categoryName: z.string().nullable().optional().default(null),
  baseTokenPrice: z.number().min(0).default(100),
  accessType: labAccessTypeSchema.default('PAID'),
  complexity: z.string().optional().default(''),
  runtimeType: z.string().optional().default('browser'),
  runtimePort: z.number().nullable().optional(),
  runtimePath: z.string().optional().default(''),
  containerApiEnabled: z.boolean().optional().default(false),
  containerApiPort: z.number().nullable().optional(),
  taskDefinition: z.string().optional().default(''),
  description: z.string().optional().default(''),
  status: labStatusSchema.default('active'),
  displayOrder: z.number().optional().default(0),
  dbId: z.number().optional(),
  isDeleted: z.boolean().optional().default(false),
  createdAt: z.coerce.date().optional(),
  updatedAt: z.coerce.date().optional(),
})

export type Lab = z.infer<typeof labSchema>
