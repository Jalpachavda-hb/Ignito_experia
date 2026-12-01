import { Fragment, useMemo, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { parseMarkdown, type Inline } from './markdown'

const renderInline = (nodes: Inline[], keyPrefix = ''): ReactNode[] =>
  nodes.map((node, i) => {
    const key = `${keyPrefix}${i}`
    switch (node.type) {
      case 'text':
        return <Fragment key={key}>{node.text}</Fragment>
      case 'strong':
        return <strong key={key} className='font-semibold text-foreground'>{renderInline(node.children, `${key}-`)}</strong>
      case 'em':
        return <em key={key}>{renderInline(node.children, `${key}-`)}</em>
      case 'code':
        return <code key={key} className='rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]'>{node.text}</code>
      case 'link':
        return (
          <a key={key} href={node.href} target='_blank' rel='noopener noreferrer nofollow' className='font-medium text-primary underline underline-offset-2'>
            {renderInline(node.children, `${key}-`)}
          </a>
        )
      default:
        return null
    }
  })

const HEADING_CLASS: Record<number, string> = {
  1: 'text-xl font-bold mt-5 mb-2',
  2: 'text-lg font-bold mt-5 mb-2',
  3: 'text-base font-semibold mt-4 mb-1.5',
  4: 'text-sm font-semibold mt-3 mb-1',
  5: 'text-sm font-semibold mt-3 mb-1',
  6: 'text-sm font-semibold mt-3 mb-1',
}

/** Renders Owner-written Markdown as React elements (never as HTML). */
export function SafeMarkdown({ content, className }: { content: string; className?: string }) {
  const blocks = useMemo(() => parseMarkdown(content), [content])
  return (
    <div className={cn('text-sm leading-relaxed text-foreground/90 [&>*:first-child]:mt-0', className)}>
      {blocks.map((block, i) => {
        switch (block.type) {
          case 'heading': {
            const Tag = `h${block.level}` as 'h1'
            return <Tag key={i} className={cn('text-foreground', HEADING_CLASS[block.level])}>{renderInline(block.children)}</Tag>
          }
          case 'paragraph':
            return <p key={i} className='my-2'>{renderInline(block.children)}</p>
          case 'list': {
            const items = block.items.map((item, j) => <li key={j}>{renderInline(item, `${j}-`)}</li>)
            return block.ordered ? (
              <ol key={i} start={block.start} className='my-2 list-decimal space-y-1 pl-5'>{items}</ol>
            ) : (
              <ul key={i} className='my-2 list-disc space-y-1 pl-5'>{items}</ul>
            )
          }
          case 'blockquote':
            return <blockquote key={i} className='my-3 border-l-4 border-border pl-3 italic text-muted-foreground'>{renderInline(block.children)}</blockquote>
          case 'code':
            return <pre key={i} className='my-3 overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs'>{block.text}</pre>
          case 'hr':
            return <hr key={i} className='my-4 border-border' />
          default:
            return null
        }
      })}
    </div>
  )
}
