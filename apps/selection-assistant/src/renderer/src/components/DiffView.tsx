import { diffWordsWithSpace } from 'diff'
import { useMemo } from 'react'
import { Markdown } from './Markdown'

export interface Section {
  title: string
  body: string
}

export function parseSections(markdown: string): Section[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const sections: Section[] = [{ title: '', body: '' }]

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

interface DiffViewProps {
  original: string
  result: string
  targetTitles: string[]
}

export function DiffView({ original, result, targetTitles }: DiffViewProps): React.JSX.Element {
  const sections = useMemo(() => parseSections(result), [result])
  const target = sections.find((section) =>
    targetTitles.some((title) => section.title.includes(title))
  )

  const parts = useMemo(() => {
    if (!target?.body) return null
    return diffWordsWithSpace(original.trim(), target.body.trim())
  }, [original, target?.body])

  if (!target || !parts) {
    return <Markdown>{result}</Markdown>
  }

  return (
    <div className="diff-result">
      <div className="diff-legend">
        <span className="legend-removed">删除</span>
        <span className="legend-added">新增</span>
      </div>
      <div className="diff-block">
        {parts.map((part, index) => {
          if (part.added) return <ins key={index}>{part.value}</ins>
          if (part.removed) return <del key={index}>{part.value}</del>
          return <span key={index}>{part.value}</span>
        })}
      </div>

      {sections
        .filter((section) => section !== target)
        .map((section, index) => (
          <div className="diff-notes" key={`${section.title}-${index}`}>
            <Markdown>{`## ${section.title}\n\n${section.body}`}</Markdown>
          </div>
        ))}
    </div>
  )
}
