export type ArticleEntity = {
  kind: 'bold' | 'italic' | 'underline' | 'strike' | 'spoiler' | 'code' | 'pre' | 'blockquote' | 'textUrl';
  offset: number;
  length: number;
  url?: string;
  language?: string;
};

export type ParsedArticle = {
  text: string;
  entities: ArticleEntity[];
};

const PAIRS: Record<string, ArticleEntity['kind']> = {
  '**': 'bold',
  __: 'italic',
  '~~': 'strike',
  '^^': 'underline',
  '||': 'spoiler',
};

function shift(entities: ArticleEntity[], delta: number): ArticleEntity[] {
  return entities.map((entity) => ({ ...entity, offset: entity.offset + delta }));
}

function parseInline(src: string): ParsedArticle {
  let text = '';
  const entities: ArticleEntity[] = [];

  const push = (chunk: string) => {
    const start = text.length;
    text += chunk;
    return start;
  };

  let i = 0;
  while (i < src.length) {
    const current = src[i];

    if (current === '\\' && i + 1 < src.length) {
      push(src[i + 1]);
      i += 2;
      continue;
    }

    const pair = src.slice(i, i + 2);
    if (PAIRS[pair]) {
      const end = src.indexOf(pair, i + 2);
      if (end > i + 2) {
        const inner = parseInline(src.slice(i + 2, end));
        if (inner.text) {
          const start = push(inner.text);
          entities.push(...shift(inner.entities, start));
          entities.push({ kind: PAIRS[pair], offset: start, length: inner.text.length });
          i = end + 2;
          continue;
        }
      }
    }

    if (current === '`') {
      const end = src.indexOf('`', i + 1);
      if (end > i + 1) {
        const start = push(src.slice(i + 1, end));
        entities.push({ kind: 'code', offset: start, length: end - i - 1 });
        i = end + 1;
        continue;
      }
    }

    if (current === '[') {
      const labelEnd = src.indexOf('](', i + 1);
      const urlEnd = labelEnd === -1 ? -1 : src.indexOf(')', labelEnd + 2);
      if (labelEnd !== -1 && urlEnd !== -1) {
        const label = src.slice(i + 1, labelEnd);
        const url = src.slice(labelEnd + 2, urlEnd).trim();
        if (url) {
          const inner = parseInline(label);
          if (inner.text) {
            const start = push(inner.text);
            entities.push(...shift(inner.entities, start));
            entities.push({ kind: 'textUrl', offset: start, length: inner.text.length, url });
            i = urlEnd + 1;
            continue;
          }
        }
      }
    }

    push(current);
    i += 1;
  }

  return { text, entities };
}

export function parseArticle(source: string): ParsedArticle {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  let text = '';
  const entities: ArticleEntity[] = [];

  const append = (chunk: string) => {
    const start = text.length;
    text += chunk;
    return start;
  };

  let index = 0;
  while (index < lines.length) {
    const line = lines[index];

    if (line.trimStart().startsWith('```')) {
      const language = line.trim().slice(3).trim();
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].trimStart().startsWith('```')) {
        code.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      if (text && !text.endsWith('\n')) append('\n');
      const start = append(code.join('\n'));
      if (text.length > start) {
        entities.push({ kind: 'pre', offset: start, length: text.length - start, language });
      }
      if (index < lines.length) append('\n');
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) {
        quote.push(lines[index].replace(/^\s*>\s?/, ''));
        index += 1;
      }
      if (text && !text.endsWith('\n')) append('\n');
      const start = append(quote.join('\n'));
      if (text.length > start) {
        entities.push({ kind: 'blockquote', offset: start, length: text.length - start });
      }
      if (index < lines.length) append('\n');
      continue;
    }

    const parsed = parseInline(line);
    const start = append(parsed.text);
    entities.push(...shift(parsed.entities, start));
    if (index < lines.length - 1) append('\n');
    index += 1;
  }

  return { text, entities };
}

export function articleToPlain(source: string): string {
  return parseArticle(source).text;
}
