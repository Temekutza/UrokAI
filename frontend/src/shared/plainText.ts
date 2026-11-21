const letters: Record<string, string> = { a: 'а', b: 'б', c: 'в', d: 'г', e: 'д', f: 'е' };

const symbols: readonly [string, string][] = [
  ['\\qquad', ' '],
  ['\\quad', ' '],
  ['\\times', '×'],
  ['\\cdot', '·'],
  ['\\infty', 'бесконечность'],
  ['\\alpha', 'альфа'],
  ['\\beta', 'бета'],
  ['\\ldots', '…'],
  ['\\left', ''],
  ['\\right', ''],
  ['\\leq', '≤'],
  ['\\geq', '≥'],
  ['\\neq', '≠'],
  ['\\approx', '≈'],
  ['\\dots', '…'],
  ['\\div', ':'],
  ['\\pm', '±'],
  ['\\le', '≤'],
  ['\\ge', '≥'],
  ['\\ne', '≠'],
  ['\\pi', 'пи'],
  ['\\,', ' '],
  ['\\;', ' '],
  ['\\:', ' '],
  ['\\!', ''],
  ['\\%', '%'],
];

const piece = (value: string) => value.replace(/\\/g, '').replace(/\s+/g, ' ').trim();

const math = (value: string) => {
  let text = value.replace(/\$\$/g, ' ').replace(/\$/g, ' ');
  text = text.replace(/\\\(/g, ' ').replace(/\\\)/g, ' ').replace(/\\\[/g, ' ').replace(/\\\]/g, ' ');
  for (const [source, target] of symbols) text = text.split(source).join(target);
  for (let pass = 0; pass < 8; pass += 1) {
    const updated = text.replace(/\\(?:c|d|t)?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_match, left: string, right: string) => `${piece(left)}/${piece(right)}`);
    if (updated === text) break;
    text = updated;
  }
  text = text.replace(/\\sqrt\s*\{([^{}]*)\}/g, (_match, body: string) => `корень из ${piece(body)}`);
  return text.replace(/\\[a-zA-Z]+/g, '').replace(/[{}\\]/g, '');
};

const option = (line: string) => {
  const match = line.match(/^([a-fA-F])\s*[).]\s*(.*)$/);
  const latin = match?.[1];
  if (!latin) return line;
  const letter = letters[latin.toLowerCase()] ?? latin;
  const rest = (match?.[2] ?? '').trim();
  return `${letter}) ${rest}`.trim();
};

export const plainText = (value: string) => {
  let text = value.replace(/\u00a0/g, ' ').replace(/\u200b/g, '');
  if (text.includes('$') || text.includes('\\')) text = math(text);
  text = text.replace(/<[^>\n]+>/g, '');
  text = text.replace(/\*\*|__|`/g, '');
  text = text.replace(/(?<=\d)\s*\*\s*(?=\d)/g, ' × ');
  text = text.replace(/\*/g, '');
  text = text.replace(/^\s*#{1,6}\s*/g, '');
  text = text.replace(/^\s*[-•]\s+/g, '');
  text = text.replace(/(\d+)\s*\/\s*(\d+)/g, '$1/$2');
  text = text.replace(/[ \t]{2,}/g, ' ');
  text = text.replace(/\s+([,.;:!?])/g, '$1');
  text = text.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
  return option(text.trim());
};

export const plainLines = (raw: string) => {
  const text = raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/```[a-zA-Z0-9]*/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p\s*>/gi, '\n');
  const ready: string[] = [];
  for (const part of text.split('\n')) {
    const line = plainText(part);
    if (!line) continue;
    const previous = ready.at(-1);
    if (previous?.endsWith(':') && line.length <= 120 && !/^[а-е]\)/u.test(line)) {
      ready[ready.length - 1] = `${previous} ${line}`;
      continue;
    }
    ready.push(line);
  }
  return ready;
};
