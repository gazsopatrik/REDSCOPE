function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function nonemptyText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/** Extract display text only; never render error objects or echo validation inputs. */
export function apiErrorMessage(error: unknown, fallback: string): string {
  const source = record(error);
  const detail = record(record(source?.response)?.data)?.detail;
  const text = nonemptyText(detail);
  if (text) return text;
  if (Array.isArray(detail)) {
    const messages = detail.flatMap((item) => {
      const validation = record(item);
      const message = nonemptyText(validation?.msg);
      if (!message) return [];
      const location = Array.isArray(validation?.loc)
        ? validation.loc.filter((part) => typeof part === 'string' || typeof part === 'number') : [];
      if (['body', 'query', 'path', 'header', 'cookie'].includes(String(location[0]))) location.shift();
      const field = location.join('.');
      return [field ? `${field}: ${message}` : message];
    });
    if (messages.length) return messages.join('; ');
  }
  return nonemptyText(source?.message) ?? fallback;
}
