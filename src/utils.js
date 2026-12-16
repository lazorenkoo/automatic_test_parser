export function htmlEscape(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function safeJsonForScript(value) {
  return JSON.stringify(value).replace(/<\//g, '<\\/');
}

export function sanitizeText(value) {
  return String(value || '')
    .replace(/\r/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeUploadedFilename(value) {
  const input = String(value || '').trim();
  if (!input) {
    return '';
  }

  // Browsers may send UTF-8 filename bytes that middleware decodes as latin1,
  // which produces sequences like "Ð—ÐœÐš". Decode only when it looks mojibaked.
  if (!/[ÐÑÃÂ]/.test(input)) {
    return input;
  }

  try {
    const decoded = Buffer.from(input, 'latin1').toString('utf8').trim();
    return decoded || input;
  } catch {
    return input;
  }
}
