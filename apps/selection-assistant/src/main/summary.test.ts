import { describe, expect, it } from 'vitest'
import { AppError } from './errors'
import { parseSummaryReport } from './summary'

const validReport = {
  overall: '主要问题是冠词和动词形式。',
  issues: [
    {
      title: '冠词缺失',
      problem: '单数可数名词前经常漏掉冠词。',
      examples: ['Related script was updated → The related script was updated'],
      fix: '写完后检查单数可数名词前是否有 a、an 或 the。'
    }
  ],
  practice: ['每天改三个包含冠词的句子。']
}

function expectFormatError(run: () => void): void {
  try {
    run()
    throw new Error('expected a SUMMARY_FORMAT error')
  } catch (error) {
    expect(error).toBeInstanceOf(AppError)
    expect((error as AppError).code).toBe('SUMMARY_FORMAT')
  }
}

describe('parseSummaryReport', () => {
  it('parses JSON with optional Markdown fences', () => {
    const parsed = parseSummaryReport(`\`\`\`json\n${JSON.stringify(validReport)}\n\`\`\``)
    expect(parsed.overall).toBe(validReport.overall)
    expect(parsed.issues).toHaveLength(1)
    expect(parsed.issues[0]?.examples).toHaveLength(1)
  })

  it('rejects malformed summaries', () => {
    expectFormatError(() => parseSummaryReport('not json'))
    expectFormatError(() =>
      parseSummaryReport(
        JSON.stringify({
          ...validReport,
          issues: [{ ...validReport.issues[0], examples: [] }]
        })
      )
    )
  })
})
