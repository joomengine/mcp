import snapshot from '../generated/guides.json' with { type: 'json' };

export const revision: string = snapshot.revision;
export const entryGuides = snapshot.guides.filter(guide => guide.entry)
  .map(({ uri, heading, text }) => ({ uri, heading, text }));

const pageSize = 12_000;
const guides = new Map(snapshot.guides.map(guide => [guide.uri, {
  ...guide,
  label: (guide.path + ' ' + guide.heading).toLowerCase(),
  body: guide.text.toLowerCase(),
}]));

export function searchGuides(query: string) {
  if (typeof query !== 'string' || query.length > 256 || !query.trim()) {
    throw new Error('Enter a guide search query of 1 to 256 characters.');
  }
  const terms = [...new Set(query.trim().toLowerCase().split(/\s+/))];
  if (terms.length > 12) throw new Error('Use at most 12 search terms.');
  const matches = [];
  for (const { path, heading, uri, text, label, body } of guides.values()) {
    if (!terms.every(term => label.includes(term) || body.includes(term))) continue;
    const score = terms.filter(term => label.includes(term)).length;
    const pos = Math.max(0, body.indexOf(terms[0]));
    const excerpt = text.slice(Math.max(0, pos - 35), pos + 180).trim();
    matches.push({ path, heading, uri, excerpt, score });
  }
  // Prefer broad entry points over deeply nested matches for queries like "JCB".
  matches.sort((a, b) => b.score - a.score || a.path.length - b.path.length || a.path.localeCompare(b.path));
  return { revision, total: matches.length, results: matches.slice(0, 10).map(({ score, ...entry }) => entry) };
}

export function readGuide(uri: string, offset = 0) {
  // Exact lookup only. A Markdown fragment identifies the same document.
  const guide = typeof uri === 'string' && uri.length <= 2048 ? guides.get(uri.split('#', 1)[0]) : undefined;
  if (!guide) throw new Error('Unknown JoomEngine guide URI. Use a URI returned by search.');
  const { path, heading, text } = guide;
  if (!Number.isSafeInteger(offset) || offset < 0 || offset >= text.length || /[\uDC00-\uDFFF]/.test(text[offset])) {
    throw new Error('Invalid guide offset. Start at zero or use the returned nextOffset.');
  }
  // Offsets count UTF-16 units. Keep both halves of a Unicode character on the same page.
  let end = Math.min(offset + pageSize, text.length);
  if (end < text.length && /[\uDC00-\uDFFF]/.test(text[end])) end--;
  return { revision, uri: guide.uri, path, heading, offset, text: text.slice(offset, end),
    nextOffset: end < text.length ? end : null };
}
