export interface MarkdownSection {
  title: string
  body: string
}

export function parseSections(markdown: string): MarkdownSection[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const sections: MarkdownSection[] = [{ title: '', body: '' }]

  for (const line of lines) {
    const heading = line.match(/^##\s+(.+?)\s*$/)
    if (heading) {
      sections.push({ title: heading[1], body: '' })
      continue
    }

    const current = sections[sections.length - 1]
    current.body += `${current.body ? '\n' : ''}${line}`
  }

  return sections
    .map((section) => ({ title: section.title, body: section.body.trim() }))
    .filter((section) => section.title || section.body)
}

export interface CorrectionParts {
  corrected: string
  notes: string
  withNotes: string
}

export function extractCorrection(markdown: string, targetTitles: string[]): CorrectionParts {
  const sections = parseSections(markdown)
  const target = sections.find((section) =>
    targetTitles.some((title) => section.title.includes(title))
  )
  const notes = sections.find((section) => section.title.includes('说明'))

  const corrected = target?.body ?? ''
  const notesBody = notes?.body ?? ''
  const withNotes = [corrected, notesBody ? `说明\n${notesBody}` : '']
    .filter(Boolean)
    .join('\n\n')

  return { corrected, notes: notesBody, withNotes }
}
