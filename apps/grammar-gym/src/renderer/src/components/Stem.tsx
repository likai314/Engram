import { cn } from '../lib'

export default function Stem({ text, className }: { text: string; className?: string }) {
  const parts = text.split(/(_{2,})/g)

  return (
    <div className={cn('stem-text', className)}>
      {parts.map((part, index) =>
        /^_{2,}$/.test(part) ? (
          <span className="blank" key={index} aria-label="填空">
            &nbsp;
          </span>
        ) : (
          <span key={index}>{part}</span>
        )
      )}
    </div>
  )
}
