import { z } from 'zod'

export const exportDataSchema = z.object({
  format: z.literal('engram-selection-assistant'),
  version: z.literal(1),
  exportedAt: z.string().min(1).max(100),
  appVersion: z.string().max(100).default('unknown'),
  profiles: z
    .array(
      z.object({
        id: z.string().uuid(),
        name: z.string().min(1).max(80),
        createdAt: z.string().min(1).max(100),
        history: z
          .array(
            z.object({
              id: z.string().uuid(),
              actionId: z.string().min(1).max(100),
              sourceText: z.string().max(100_000),
              resultText: z.string().max(1_000_000),
              model: z.string().max(200).nullable().optional().default(null),
              createdAt: z.string().min(1).max(100)
            })
          )
          .max(100_000)
      })
    )
    .max(200)
})
