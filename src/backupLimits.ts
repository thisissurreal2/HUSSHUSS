export const MAX_BACKUP_FILE_BYTES = 50_000_000

export function utf8SizeWithin(text: string, limit: number): number {
  if (text.length > limit) return text.length
  let bytes = 0
  for (const character of text) {
    const code = character.codePointAt(0)!
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4
    if (bytes > limit) break
  }
  return bytes
}
