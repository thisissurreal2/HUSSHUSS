export class BodyTooLargeError extends Error {}
export class InvalidBodyEncodingError extends Error {}

/** Count actual bytes before decoding each chunk; Content-Length is only an early hint. */
export async function readBoundedUtf8(
  source: Pick<Request, 'headers' | 'body'>,
  maxBytes: number,
): Promise<string> {
  const declaredLength = Number(source.headers.get('Content-Length') ?? 0)
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    void source.body?.cancel().catch(() => undefined)
    throw new BodyTooLargeError('Body exceeds the supported size.')
  }
  if (!source.body) return ''
  const reader = source.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const parts: string[] = []
  let bytes = 0
  function decode(chunk?: Uint8Array): string {
    try {
      return decoder.decode(chunk, { stream: chunk !== undefined })
    } catch {
      throw new InvalidBodyEncodingError('Body is not valid UTF-8.')
    }
  }
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maxBytes) throw new BodyTooLargeError('Body exceeds the supported size.')
      const text = decode(value)
      if (text) parts.push(text)
    }
    parts.push(decode())
    return parts.join('')
  } catch (error) {
    void reader.cancel().catch(() => undefined)
    throw error
  } finally {
    reader.releaseLock()
  }
}
