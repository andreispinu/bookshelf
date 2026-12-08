// ISBN helpers shared by the barcode scanner (client) and /api/isbn-lookup.

/** Strip spaces/dashes; keep digits and a trailing X (ISBN-10 check digit). */
export function normalizeIsbn(raw: string): string {
  return raw.toUpperCase().replace(/[^0-9X]/g, '')
}

/** Valid ISBN-10, or ISBN-13 / book EAN (978/979 prefix) with a correct check digit. */
export function isValidIsbn(isbn: string): boolean {
  if (/^\d{9}[\dX]$/.test(isbn)) {
    let sum = 0
    for (let i = 0; i < 10; i++) sum += (isbn[i] === 'X' ? 10 : Number(isbn[i])) * (10 - i)
    return sum % 11 === 0
  }
  if (/^97[89]\d{10}$/.test(isbn)) {
    let sum = 0
    for (let i = 0; i < 13; i++) sum += Number(isbn[i]) * (i % 2 ? 3 : 1)
    return sum % 10 === 0
  }
  return false
}
