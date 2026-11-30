function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

export function extractDelta(payload: unknown): string | null {
  const root = asRecord(payload)
  if (!root) return null

  const choices = root.choices
  if (!Array.isArray(choices) || choices.length === 0) return null

  const choice = asRecord(choices[0])
  if (!choice) return null

  const delta = asRecord(choice.delta)
  if (delta && typeof delta.content === 'string') return delta.content

  const message = asRecord(choice.message)
  if (message && typeof message.content === 'string') return message.content

  if (typeof choice.text === 'string') return choice.text

  return null
}

export class SseParser {
  private buffer = ''

  push(chunk: string): string[] {
    this.buffer += chunk
    const deltas: string[] = []
    let newlineIndex = this.buffer.indexOf('\n')

    while (newlineIndex >= 0) {
      let line = this.buffer.slice(0, newlineIndex)
      this.buffer = this.buffer.slice(newlineIndex + 1)

      if (line.endsWith('\r')) line = line.slice(0, -1)

      if (line.startsWith('data:')) {
        const data = line.slice(5).trim()
        if (data && data !== '[DONE]') {
          try {
            const delta = extractDelta(JSON.parse(data))
            if (delta) deltas.push(delta)
          } catch {
            // Ignore keep-alives and malformed provider chunks.
          }
        }
      }

      newlineIndex = this.buffer.indexOf('\n')
    }

    return deltas
  }

  flush(): string[] {
    const rest = this.buffer
    this.buffer = ''
    if (!rest.trim()) return []

    const deltas: string[] = []
    for (const rawLine of rest.split(/\r?\n/)) {
      if (!rawLine.startsWith('data:')) continue
      const data = rawLine.slice(5).trim()
      if (!data || data === '[DONE]') continue

      try {
        const delta = extractDelta(JSON.parse(data))
        if (delta) deltas.push(delta)
      } catch {
        // Ignore malformed trailing chunks.
      }
    }
    return deltas
  }
}
