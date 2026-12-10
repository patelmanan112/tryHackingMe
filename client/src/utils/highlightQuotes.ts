export interface TextSegment {
  text: string;
  highlighted: boolean;
}

interface Span {
  start: number;
  end: number;
}

/**
 * Splits `sourceText` into contiguous non-overlapping segments marking every
 * exact occurrence of any quote in `quotes`.
 */
export function buildHighlightedSegments(
  sourceText: string,
  quotes: string[]
): TextSegment[] {
  if (!sourceText) return [];
  const validQuotes = quotes.filter((q) => q.length > 0);
  if (validQuotes.length === 0) {
    return [{ text: sourceText, highlighted: false }];
  }

  const spans: Span[] = [];
  for (const quote of validQuotes) {
    let searchFrom = 0;
    while (searchFrom < sourceText.length) {
      const idx = sourceText.indexOf(quote, searchFrom);
      if (idx === -1) break;
      spans.push({ start: idx, end: idx + quote.length });
      searchFrom = idx + quote.length;
    }
  }

  if (spans.length === 0) {
    return [{ text: sourceText, highlighted: false }];
  }

  // Sort and merge overlapping spans
  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: Span[] = [];
  for (const span of spans) {
    const prev = merged[merged.length - 1];
    if (!prev || span.start > prev.end) {
      merged.push({ ...span });
    } else if (span.end > prev.end) {
      prev.end = span.end;
    }
  }

  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const span of merged) {
    if (span.start > cursor) {
      segments.push({
        text: sourceText.slice(cursor, span.start),
        highlighted: false,
      });
    }
    segments.push({
      text: sourceText.slice(span.start, span.end),
      highlighted: true,
    });
    cursor = span.end;
  }

  if (cursor < sourceText.length) {
    segments.push({
      text: sourceText.slice(cursor),
      highlighted: false,
    });
  }

  return segments;
}
