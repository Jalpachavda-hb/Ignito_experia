// Copy of vlab_admin/src/components/lab-details/markdown.ts (same renderer as the student and
// tenant admin dashboards, so the Owner preview matches what they see). Keep both in sync.
// Minimal, safe Markdown parser for Owner-written lab details. It produces a plain data tree
// that SafeMarkdown renders as React elements: no HTML string is ever injected, so raw HTML in
// the content is shown as text, and only http(s)/mailto links become links.
// Supported: headings, paragraphs, bullet and numbered lists, blockquotes, code blocks,
// horizontal rules, **bold**, *italic* / _italic_, `code`, [links](https://...).
// Unit tests: vlab_admin/tests/labDetailsMarkdown.test.ts

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: Inline[] }
  | { type: 'em'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; children: Inline[] }

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; children: Inline[] }
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'list'; ordered: boolean; start: number; items: Inline[][] }
  | { type: 'blockquote'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'hr' }

export const isSafeHref = (href: string): boolean => /^(https?:\/\/|mailto:)/i.test(href.trim())

const INLINE_RULES: { re: RegExp; make: (m: RegExpExecArray) => Inline }[] = [
  { re: /`([^`\n]+)`/, make: (m) => ({ type: 'code', text: m[1] }) },
  { re: /\[([^\]\n]+)\]\(\s*([^)\s]+)(?:\s+"[^"\n]*")?\s*\)/, make: (m) => (isSafeHref(m[2]) ? { type: 'link', href: m[2].trim(), children: parseInline(m[1]) } : { type: 'text', text: m[1] }) },
  { re: /\*\*([^*\n]+?)\*\*|__([^_\n]+?)__/, make: (m) => ({ type: 'strong', children: parseInline(m[1] ?? m[2]) }) },
  { re: /\*([^*\n]+?)\*|(?<![A-Za-z0-9])_([^_\n]+?)_(?![A-Za-z0-9])/, make: (m) => ({ type: 'em', children: parseInline(m[1] ?? m[2]) }) },
]

export function parseInline(text: string): Inline[] {
  const out: Inline[] = []
  let rest = text
  while (rest.length) {
    let best: { index: number; length: number; node: Inline } | null = null
    for (const rule of INLINE_RULES) {
      const m = rule.re.exec(rest)
      if (m && (best === null || m.index < best.index)) best = { index: m.index, length: m[0].length, node: rule.make(m) }
    }
    if (!best) {
      out.push({ type: 'text', text: rest })
      break
    }
    if (best.index > 0) out.push({ type: 'text', text: rest.slice(0, best.index) })
    out.push(best.node)
    rest = rest.slice(best.index + best.length)
  }
  return out
}

const BULLET = /^\s{0,3}[-*+]\s+(.*)$/
const NUMBERED = /^\s{0,3}(\d{1,9})[.)]\s+(.*)$/
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/
const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/
const FENCE = /^\s{0,3}```/
const QUOTE = /^\s{0,3}>\s?(.*)$/

export function parseMarkdown(source: string): Block[] {
  const lines = String(source || '').replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0
  const isBlockStart = (line: string) =>
    HEADING.test(line) || HR.test(line) || FENCE.test(line) || QUOTE.test(line) || BULLET.test(line) || NUMBERED.test(line)

  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }
    if (FENCE.test(line)) {
      const body: string[] = []
      i++
      while (i < lines.length && !FENCE.test(lines[i])) body.push(lines[i++])
      i++ // closing fence (or end of text)
      blocks.push({ type: 'code', text: body.join('\n') })
      continue
    }
    const heading = HEADING.exec(line)
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length as 1 | 2 | 3 | 4 | 5 | 6, children: parseInline(heading[2]) })
      i++
      continue
    }
    if (HR.test(line)) {
      blocks.push({ type: 'hr' })
      i++
      continue
    }
    if (QUOTE.test(line)) {
      const parts: string[] = []
      while (i < lines.length && QUOTE.test(lines[i])) parts.push(QUOTE.exec(lines[i++])![1])
      blocks.push({ type: 'blockquote', children: parseInline(parts.join(' ')) })
      continue
    }
    const ordered = NUMBERED.exec(line)
    if (ordered || BULLET.test(line)) {
      const isOrdered = Boolean(ordered)
      const re = isOrdered ? NUMBERED : BULLET
      const items: Inline[][] = []
      while (i < lines.length && re.test(lines[i])) {
        const m = re.exec(lines[i++])!
        let text = isOrdered ? m[2] : m[1]
        // Indented continuation lines belong to the item.
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !BULLET.test(lines[i]) && !NUMBERED.test(lines[i])) text += ` ${lines[i++].trim()}`
        items.push(parseInline(text))
      }
      blocks.push({ type: 'list', ordered: isOrdered, start: ordered ? Number(ordered[1]) : 1, items })
      continue
    }
    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) para.push(lines[i++].trim())
    blocks.push({ type: 'paragraph', children: parseInline(para.join(' ')) })
  }
  return blocks
}
