import MarkdownIt from 'markdown-it';

// Raw HTML stays off and is shown as text, so a note cannot inject anything; and
// images are dropped, since loading one would tell its server the note was opened.
const md = new MarkdownIt({ html: false, linkify: true, breaks: true }).disable('image');

md.renderer.rules.link_open = (tokens, i, options, _env, self) => {
  tokens[i]!.attrSet('target', '_blank');
  tokens[i]!.attrSet('rel', 'noopener noreferrer');
  return self.renderToken(tokens, i, options);
};
// "- [ ] task" as a box, like the desktop preview.
md.core.ruler.after('inline', 'tasks', (state) => {
  state.tokens.forEach((token, i) => {
    const text = token.children?.[0];
    if (token.type !== 'inline' || state.tokens[i - 2]?.type !== 'list_item_open') return;
    if (text?.type !== 'text' || !/^\[[ xX]\]\s/.test(text.content)) return;
    text.content = (text.content[1] === ' ' ? '☐ ' : '☑ ') + text.content.slice(4);
    state.tokens[i - 2]!.attrJoin('class', 'tarea');
  });
});

export const renderMarkdown = (source: string): string => md.render(source);

/// The first lines without their marks, for the card in the list.
export const plainMarkdown = (source: string): string =>
  md
    .parse(source, {})
    .filter((t) => t.type === 'inline' || t.type === 'fence' || t.type === 'code_block')
    .map((t) =>
      t.children
        ? t.children.map((c) => (c.type.endsWith('break') ? '\n' : c.content)).join('')
        : t.content.trim(),
    )
    .filter(Boolean)
    .join('\n');
