// Header-safety helpers. Separate file so the escapes stay as plain ASCII source.
// U+2028 and U+2029 are written as code points, not as escapes inside a regex literal.
const SEPARATORS = String.fromCharCode(0x2028, 0x2029);

const CONTROL = new RegExp(`[\\x00-\\x1f\\x7f${SEPARATORS}]+`, 'g');
export const BREAK = new RegExp(`[\\r\\n${SEPARATORS}]`);

// Header values never carry line breaks or control characters.
export const cleanHeader = (value: string): string =>
  value.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();

export const hasBreak = (value: string): boolean => BREAK.test(value);
