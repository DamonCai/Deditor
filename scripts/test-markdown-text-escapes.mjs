import assert from 'node:assert/strict';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { remarkMark } from 'remark-mark-highlight';
import remarkStringify from 'remark-stringify';
import { configureInlineSerialization } from '../src/lib/markdownVisual/inline.ts';
import { remarkCurrencyMath } from '../src/lib/markdownVisual/currencyMath.ts';
import { remarkCjkEmphasis } from '../src/lib/markdownVisual/cjkEmphasis.ts';
import { remarkShorthand } from '../src/lib/markdownShorthand.ts';

const originalOptions = {
  encode: [],
  // Milkdown's plain text handler calls safe with an empty encode list.
  handlers: { text: (node, _parent, state, info) => state.safe(node.value, { ...info, encode: [] }) },
};
let options = originalOptions;
configureInlineSerialization({ update: (_key, change) => { options = change(options); } });
const processor = unified().use(remarkParse).use(remarkStringify, options);
const item = (value) => ({ type: 'list', ordered: false, spread: false, children: [
  { type: 'listItem', spread: false, children: [{ type: 'paragraph', children: [{ type: 'text', value }] }] },
] });

for (const [name, value, expected] of [
  ['ASCII word', 'asdfasd_sdfsd_sdfasdf', '* asdfasd_sdfsd_sdfasdf\n'],
  ['Unicode word', '中文_测试', '* 中文_测试\n'],
  ['boundary underscore', '_em_', '* \\_em\\_\n'],
  ['literal backslash', 'a\\_b', '* a\\\\\\_b\n'],
  ['ampersand in a name', 'AT&T', '* AT&T\n'],
  ['ampersand in a query', 'a=1&b=2', '* a=1&b=2\n'],
  ['entity name without semicolon', '&copy', '* &copy\n'],
  ['mixed word and ampersand', 'a_b & c_d', '* a_b & c_d\n'],
  ['literal backslash before ampersand', 'a\\&b', '* a\\\\\\&b\n'],
  ['named entity spelling', '&copy;', '* \\&copy;\n'],
  ['entity inside a sentence', 'A &copy; B', '* A \\&copy; B\n'],
  ['numeric entity spelling', '&#65;', '* \\&#65;\n'],
  ['unknown entity', '&notanentity;', '* &notanentity;\n'],
  ['paired emphasis markers', 'a*b*c', '* a\\*b\\*c\n'],
  ['reference syntax', '[label]', '* \\[label]\n'],
  ['ordered list marker in text', '1. item', '* 1\\. item\n'],
]) {
  const markdown = processor.stringify({ type: 'root', children: [item(value)] });
  assert.equal(markdown, expected, name);
  const parsed = processor.parse(markdown);
  assert.equal(parsed.children[0].children[0].children[0].children[0].value, value, `${name} round trip`);
}

const gfm = unified().use(remarkParse).use(remarkGfm, { singleTilde: false }).use(remarkMath).use(remarkCurrencyMath).use(remarkMark).use(remarkShorthand).use(remarkCjkEmphasis).use(remarkStringify, options);
const sample = 'AT&T a_b';
const text = { type: 'text', value: sample };
for (const [name, block] of [
  ['paragraph', { type: 'paragraph', children: [text] }],
  ['heading', { type: 'heading', depth: 2, children: [text] }],
  ['blockquote', { type: 'blockquote', children: [{ type: 'paragraph', children: [text] }] }],
  ['table cell', { type: 'table', align: [null], children: [
    { type: 'tableRow', children: [{ type: 'tableCell', children: [text] }] },
    { type: 'tableRow', children: [{ type: 'tableCell', children: [{ type: 'text', value: 'x' }] }] },
  ] }],
]) {
  const markdown = gfm.stringify({ type: 'root', children: [block] });
  assert.ok(markdown.includes(sample), `${name} keeps plain spelling`);
  assert.ok(!markdown.includes('\\_') && !markdown.includes('\\&'), `${name} has no unnecessary escapes`);
  assert.equal(gfm.parse(markdown).children[0].type, block.type, `${name} round trip`);
}

for (const [name, value, expected] of [
  ['single equals in prose', '鼠标中键点标签 = 关闭', '鼠标中键点标签 = 关闭\n'],
  ['query equals and ampersand', 'a=1&b=2', 'a=1&b=2\n'],
  ['double equals highlight spelling', '==highlight==', '\\=\\=highlight\\=\\=\n'],
  ['line-start equals', '= heading', '\\= heading\n'],
  ['multiline line-start equals', 'a\n= heading', 'a\n\\= heading\n'],
  ['range tilde in prose', '范围 1~2 天', '范围 1~2 天\n'],
  ['approx tilde in prose', '约 ~50% 左右', '约 ~50% 左右\n'],
  ['literal subscript keeps tilde escaped', 'H~2~O', 'H\\~2\\~O\n'],
  ['literal strikethrough keeps tilde escaped', '~~strike~~', '\\~\\~strike\\~\\~\n'],
  ['single currency dollar', '价格 $100', '价格 $100\n'],
  ['multiple currency dollars', '每月 $1.1–2.7 万，外采 $2.5 万/月', '每月 $1.1–2.7 万，外采 $2.5 万/月\n'],
  ['literal math dollars stay escaped', '公式 $x$ 和 $y$', '公式 \\$x\\$ 和 \\$y\\$\n'],
  ['non-www filename ending in w', 'new.txt show.md window.location', 'new.txt show.md window.location\n'],
  ['non-http protocol and slash', 'ftp://example.com oops:/path', 'ftp://example.com oops:/path\n'],
  ['at-sign without domain dot', 'foo@bar', 'foo@bar\n'],
]) {
  const markdown = gfm.stringify({ type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', value }] }] });
  assert.equal(markdown, expected, name);
  assert.equal(gfm.parse(markdown).children[0].children[0].value, value, `${name} round trip`);
}
assert.equal(
  gfm.stringify({ type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', value: '报价 $5 和 ' }, { type: 'inlineMath', value: '(x)' }] }] }),
  '报价 \\$5 和 $(x)$\n',
  'currency dollar stays escaped when sibling inlineMath exists in the same block',
);
assert.equal(
  gfm.stringify({ type: 'root', children: [{ type: 'paragraph', children: [{ type: 'inlineCode', value: 'Cmd/Ctrl+P' }, { type: 'text', value: ' = ok' }] }] }),
  '`Cmd/Ctrl+P` = ok\n',
  'single equals after inline code stays unescaped',
);

for (const [name, children, expected] of [
  ['bare http url at eol', [{ type: 'text', value: 'Channel portal: ' }, { type: 'deditor_bare_link', url: 'https://8.217.182.56:12281/', title: null, children: [{ type: 'text', value: 'https://8.217.182.56:12281/' }] }], 'Channel portal: https://8.217.182.56:12281/\n'],
  ['bare url in parens', [{ type: 'text', value: '(' }, { type: 'deditor_bare_link', url: 'https://example.com', title: null, children: [{ type: 'text', value: 'https://example.com' }] }, { type: 'text', value: ')' }], '(https://example.com)\n'],
  ['bare url before CJK falls back to autolink brackets', [{ type: 'deditor_bare_link', url: 'https://example.com', title: null, children: [{ type: 'text', value: 'https://example.com' }] }, { type: 'text', value: '中文' }], '<https://example.com>中文\n'],
  ['bare url after ASCII letter falls back to autolink brackets', [{ type: 'text', value: 'url' }, { type: 'deditor_bare_link', url: 'https://example.com', title: null, children: [{ type: 'text', value: 'https://example.com' }] }], 'url<https://example.com>\n'],
  ['bare url with trailing dot falls back to autolink brackets', [{ type: 'deditor_bare_link', url: 'https://example.com/a.', title: null, children: [{ type: 'text', value: 'https://example.com/a.' }] }], '<https://example.com/a.>\n'],
]) {
  const markdown = gfm.stringify({ type: 'root', children: [{ type: 'paragraph', children }] });
  assert.equal(markdown, expected, name);
}

for (const [name, md] of [
  ['CJK bold ending with fullwidth period before CJK', '**可信度：高（仅限 ASN 级）。**数据来自 Cloudflare'],
  ['CJK bold ending with fullwidth period before ASCII', '**可信度：高（仅限 ASN 级）。**Cloudflare'],
  ['CJK bold with opening/closing fullwidth parens', '数据**（仅限 ASN 级）**后续'],
  ['CJK bold ending with ASCII paren before CJK', '**ASN (v4)**数据'],
  ['CJK italic ending with fullwidth period', '*可信度：高。*数据'],
  ['CJK bold+italic ending with fullwidth period', '***可信度：高。***数据'],
  ['CJK strikethrough ending with fullwidth period', '~~可信度：高。~~数据'],
  ['CJK highlight ending with fullwidth period', '==可信度：高。==数据'],
  ['CJK astral ideograph + period', '**𠀀。**𠀁'],
  ['CJK emoji before ideograph', '**重点🔥**数据'],
]) {
  const parsed = gfm.parse(md);
  const serialized = gfm.stringify(parsed).trimEnd();
  assert.equal(serialized, md, `${name} serializes without entity corruption`);
  assert.ok(!serialized.includes('&#x'), `${name} has no character reference encoding`);
}
assert.equal(
  gfm.stringify({ type: 'root', children: [{ type: 'paragraph', children: [{ type: 'strong', children: [{ type: 'text', value: 'foo(bar)' }] }, { type: 'text', value: 'baz' }] }] }),
  '**foo(bar)**&#x62;az\n',
  'pure ASCII punctuation before letter still encodes outer letter for CommonMark safety',
);

// Compare syntax trees, not just visible text: escaping must not introduce or
// remove links, emphasis, HTML or other nodes. Some GFM autolinks are already
// normalized by the upstream handler, so compare its parse as the baseline.
const baseline = unified().use(remarkParse).use(remarkGfm, { singleTilde: false }).use(remarkMath).use(remarkCurrencyMath).use(remarkMark).use(remarkShorthand).use(remarkCjkEmphasis).use(remarkStringify, originalOptions);
const normalized = tree => JSON.stringify(tree, (key, value) => key === 'position' ? undefined : value);
let combinations = 0;
const atoms = ['a', 'b', '_', '&', '=', '==', '~', '~~', '$5', '$x', String.fromCharCode(92), 'copy;', 'amp;', '<', '>', '*', '中文', 'www.x.com', 'new.txt', 'https://x.com', 'ftp://x.com', '&#65;', 'a@b.com', 'foo@bar'];
const compare = tree => {
  const actual = gfm.stringify(tree), previous = baseline.stringify(tree);
  assert.equal(normalized(gfm.parse(actual)), normalized(baseline.parse(previous)), JSON.stringify({tree, actual, previous}));
  combinations++;
};
for (const a of atoms) for (const b of atoms) for (const c of atoms) {
  compare({type:'root', children:[{type:'paragraph', children:[{type:'text', value:a+b+c}]}]});
}
for (const value of ['a_b', 'AT&T', '&copy;', '&copy', '\\&copy;', 'a_b_c', 'a_中文_3', '&#00000065;', '&#x0000041;', '&unknown;', 'a_\\_b', 'a_&amp;', '&NewLine;', 'a = b', 'a==b', '=x', '1~2', 'H~2~O', '~~x~~', '$5', '$5 $10', '$x$', 'new.txt', 'ftp://x.com', 'foo@bar', '可信度：高（仅限 ASN 级）。', '（仅限 ASN 级）', 'ASN (v4)']) {
  for (const type of ['strong', 'emphasis', 'delete', 'link']) {
    for (const before of ['a', '_', '&', '=', '~', '$', String.fromCharCode(92), '中文', '']) for (const after of ['b', '_', '=', '~', '$', 'copy;', String.fromCharCode(92), '数据', '']) {
      const marked = {type, children:[{type:'text', value}]};
      if (type === 'link') Object.assign(marked, {url:'https://example.com', title:null});
      const children = [...(before ? [{type:'text', value:before}] : []), marked, ...(after ? [{type:'text', value:after}] : [])];
      compare({type:'root', children:[{type:'paragraph', children}]});
    }
  }
}
console.log(`plain text serialization: 16 list cases, 4 block types, 14 extra cases, 5 bare link cases, 11 CJK emphasis cases and ${combinations} semantic comparisons passed`);
