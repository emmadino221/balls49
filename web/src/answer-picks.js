// Finds the picks in one line of an assistant answer, so the chat can draw them as balls:
// [{ text }, { numbers: [4, 17] }, { colour: 'Red' }]. Only on lines about a pick: draw numbers,
// stakes and win rates stay as text. (No regex lookbehind: iPhones before iOS 16.4 cannot read it.)
const NUMBER_LINE = /\b(numbers?|betzero|bet49)\b|🎱/i, COLOUR_LINE = /\b(colou?rs?|rainbow)\b|🎨|🌈/i;
const LIST = /\d+(?:\s*,\s*\d+)+/g, SINGLE = /\bnumber(?: to (?:play|avoid))?:?\s+(\d{1,2})(?![\d%.,]*\d|%)/gi, COLOUR = /\b(red|blue|green|yellow)\b/gi;

export function answerParts(text, line = text) {
  const found = [];
  if (NUMBER_LINE.test(line)) {
    for (const m of text.matchAll(LIST)) {
      const numbers = m[0].split(',').map(Number), before = text[m.index - 1] || ' ', after = text[m.index + m[0].length] || ' ';
      const spaced = !/,\d/.test(m[0]) || /\d,\d{1,2}(?!\d)/.test(m[0]);   // 1,500 is money, not two numbers
      if (numbers.length <= 6 && spaced && numbers.every(n => n >= 1 && n <= 49) && !/[#₦\d.]/.test(before) && after !== '%') found.push({ at: m.index, end: m.index + m[0].length, numbers });
    }
    for (const m of text.matchAll(SINGLE)) {
      const end = m.index + m[0].length, at = end - m[1].length, n = Number(m[1]);
      if (n >= 1 && n <= 49 && !found.some(f => at < f.end && end > f.at)) found.push({ at, end, numbers: [n] });
    }
  }
  if (COLOUR_LINE.test(line)) for (const m of text.matchAll(COLOUR)) found.push({ at: m.index, end: m.index + m[0].length, colour: m[0] });
  const parts = [];
  let from = 0;
  for (const { at, end, ...part } of found.sort((a, b) => a.at - b.at)) {
    if (at > from) parts.push({ text: text.slice(from, at) });
    parts.push(part);
    from = end;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}
