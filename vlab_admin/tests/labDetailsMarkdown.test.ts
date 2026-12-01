// Run: node --test tests/labDetailsMarkdown.test.ts   (Node >= 22.18 strips the types natively)
// The Read More modal renders Owner-written Markdown through this parser (as React elements).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMarkdown, parseInline, isSafeHref } from '../src/components/lab-details/markdown.ts';

test('headings, paragraphs, bullet and numbered lists', () => {
  const blocks = parseMarkdown('## Objectives\nLearn things\nacross lines.\n\n- one\n- **two**\n\n3. third\n4. fourth');
  assert.deepEqual(blocks.map((b) => b.type), ['heading', 'paragraph', 'list', 'list']);
  assert.equal((blocks[0] as any).level, 2);
  assert.deepEqual((blocks[1] as any).children, [{ type: 'text', text: 'Learn things across lines.' }]);
  assert.equal((blocks[2] as any).ordered, false);
  assert.equal((blocks[2] as any).items[1][0].type, 'strong');
  assert.equal((blocks[3] as any).ordered, true);
  assert.equal((blocks[3] as any).start, 3);
});

test('inline bold, italic, code and safe links', () => {
  const nodes = parseInline('**b** and *i* and `x<y>` and [doc](https://example.com/a.pdf)');
  assert.deepEqual(nodes.filter((n) => n.type !== 'text').map((n) => n.type), ['strong', 'em', 'code', 'link']);
  assert.equal((nodes.find((n) => n.type === 'link') as any).href, 'https://example.com/a.pdf');
});

test('unsafe links become plain text', () => {
  for (const href of ['javascript:alert(1)', 'data:text/html,x', 'vbscript:x', '/relative']) {
    const nodes = parseInline(`[click](${href})`);
    assert.equal(nodes.some((n) => n.type === 'link'), false, href);
    assert.equal(isSafeHref(href), false);
  }
  assert.equal(isSafeHref('mailto:a@b.c'), true);
});

test('raw HTML is kept as text, never as markup', () => {
  const blocks = parseMarkdown('<script>alert(1)</script>');
  assert.deepEqual(blocks, [{ type: 'paragraph', children: [{ type: 'text', text: '<script>alert(1)</script>' }] }]);
});

test('code fences keep content verbatim; blockquote and horizontal rule', () => {
  const blocks = parseMarkdown('```\nfor i in range(3):\n    print(i)\n```\n> note\n\n---');
  assert.deepEqual(blocks[0], { type: 'code', text: 'for i in range(3):\n    print(i)' });
  assert.equal(blocks[1].type, 'blockquote');
  assert.equal(blocks[2].type, 'hr');
});

test('empty content renders nothing', () => {
  assert.deepEqual(parseMarkdown(''), []);
  assert.deepEqual(parseMarkdown('\n\n  \n'), []);
});
