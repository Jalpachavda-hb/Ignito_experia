/** KaTeX rendering for equations. Loaded lazily, so experiments without TeX never download KaTeX. */
import { useMemo } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'

export default function Tex({ tex, block, fallback }: { tex: string; block?: boolean; fallback?: string }) {
  const html = useMemo(() => {
    try { return katex.renderToString(tex, { displayMode: Boolean(block), throwOnError: true, strict: 'ignore', output: 'html' }) }
    catch { return null }
  }, [tex, block])
  if (html === null) return <span className='font-mono'>{fallback ?? tex}</span>
  return <span className={block ? 'block overflow-x-auto py-0.5' : undefined} dangerouslySetInnerHTML={{ __html: html }} />
}
