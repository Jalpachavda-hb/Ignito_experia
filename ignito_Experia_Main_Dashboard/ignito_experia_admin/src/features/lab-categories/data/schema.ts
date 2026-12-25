import { z } from 'zod'

export const categoryFormSchema = z.object({
  categoryName: z
    .string()
    .trim()
    .min(1, 'Category name is required.')
    .max(150, 'Category name must be 150 characters or fewer.'),
  description: z.string().max(2000, 'Description is too long.').optional().default(''),
  image: z.string().max(500, 'Image URL must be 500 characters or fewer.').optional().default(''),
  displayOrder: z.number().int('Display order must be a whole number.').default(0),
  isActive: z.boolean().default(true),
})

export type CategoryFormValues = z.infer<typeof categoryFormSchema>

export interface CategoryLabItem {
  dbId: number
  id: string
  labCode: string
  title: string
  subtitle?: string
  logoUrl?: string
  runtimeType?: string
  baseTokenPrice?: number
  status: string
  displayOrder?: number
  categoryId: number | null
  categoryName: string | null
  categoryIsActive?: boolean | null
}

export interface LabCategory {
  categoryId: number
  categoryName: string
  description: string
  image: string
  displayOrder: number
  isActive: boolean
  status: 'active' | 'inactive'
  labCount: number
  activeLabCount: number
  createdAt: string | null
  updatedAt: string | null
  labs?: CategoryLabItem[]
}
