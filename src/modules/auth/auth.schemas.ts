import { z } from 'zod'

export const registerSchema = z.object({
  email: z.email().max(320),
  fullName: z.string().trim().min(1).max(120),
  // Length is the rule that matters most. 128 caps the cost of hashing huge inputs.
  password: z.string().min(12).max(128),
})

export const loginSchema = z.object({
  email: z.email().max(320),
  password: z.string().min(1).max(128),
})

export type RegisterInput = z.infer<typeof registerSchema>
export type LoginInput = z.infer<typeof loginSchema>
