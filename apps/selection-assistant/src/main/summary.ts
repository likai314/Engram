import { z } from 'zod'
import type { SummaryIssue } from '../shared/types'
import { AppError } from './errors'

const summarySchema = z.object({
  overall: z.string().trim().min(1).max(1200),
  issues: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(80),
        problem: z.string().trim().min(1).max(600),
        examples: z
          .array(z.string().trim().min(1).max(300))
          .min(1)
          .max(3),
        fix: z.string().trim().min(1).max(600)
      })
    )
    .min(1)
    .max(4),
  practice: z.array(z.string().trim().min(1).max(300)).min(1).max(5)
})

export interface SummaryReport {
  overall: string
  issues: SummaryIssue[]
  practice: string[]
}

function summaryFormatError(): AppError {
  return new AppError(
    'SUMMARY_FORMAT',
    'The model returned an invalid learning summary'
  )
}

export function parseSummaryReport(text: string): SummaryReport {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')

  if (start < 0 || end <= start) throw summaryFormatError()

  let parsed: unknown
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1))
  } catch {
    throw summaryFormatError()
  }

  const result = summarySchema.safeParse(parsed)
  if (!result.success) throw summaryFormatError()

  return result.data
}
