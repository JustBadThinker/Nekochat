/**
 * Extracts all `<think>`, `<thought>`, and `<reasoning>` blocks (including unclosed trailing
 * blocks caused by aborts or `max_tokens` cutoffs) without leaving leftover reasoning tags in `content`.
 * Pure utility with zero React Native dependencies so it can be unit-tested directly in Node.
 */
export function extractThoughtAndContent(rawText: string): { thought?: string; content: string } {
  const source = String(rawText || '').trim();
  if (!source) return { content: '' };

  // Collapse adjacent matching closing/opening thought wrappers emitted by chunked SSE streams
  const normalized = source.replace(
    /<\/(think|thought|reasoning)>\s*<\1>/gi,
    ''
  );

  const collected: string[] = [];
  let content = normalized.replace(
    /<(think|thought|reasoning)>([\s\S]*?)<\/\1>/gi,
    (_match, _tag, inner: string) => {
      if (inner) collected.push(inner);
      return '';
    }
  );

  // Capture unclosed trailing opening thought block (e.g., stream aborted mid-thought)
  content = content.replace(
    /<(think|thought|reasoning)>([\s\S]*)$/i,
    (_match, _tag, inner: string) => {
      if (inner) collected.push(inner);
      return '';
    }
  );

  const mergedThought = collected
    .map(part => part.trim())
    .filter(Boolean)
    .join('\n\n');

  return {
    thought: mergedThought || undefined,
    content: content.trim(),
  };
}
