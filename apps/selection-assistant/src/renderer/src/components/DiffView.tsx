import { diffWordsWithSpace } from 'diff'
import { useMemo } from 'react'
import { parseSections } from '../../../shared/markdown'
import { Markdown } from './Markdown'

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
