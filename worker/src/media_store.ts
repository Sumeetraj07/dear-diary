// Chunked binary media store backed directly by Cloudflare D1 (100% free tier, zero R2 needed).
// Stores raw binary BLOB chunks (512 KB each) — never base64 strings — for exact byte-for-byte fidelity.

const CHUNK_SIZE = 512 * 1024 // 512 KB per D1 row (well under D1's row size limit)

export async function putMediaBlob(
  db: D1Database,
  storagePath: string,
  bytes: Uint8Array,
  mimeType: string,
): Promise<void> {
  const now = new Date().toISOString()
  const stmts: D1PreparedStatement[] = []
  let chunkIndex = 0
  for (let offset = 0; offset < bytes.byteLength; offset += CHUNK_SIZE) {
    const slice = bytes.slice(offset, Math.min(offset + CHUNK_SIZE, bytes.byteLength))
    stmts.push(
      db
        .prepare(
          'INSERT INTO media_blobs (storage_path, chunk_index, mime_type, data, created_at) VALUES (?, ?, ?, ?, ?)',
        )
        .bind(storagePath, chunkIndex, mimeType, slice.buffer, now),
    )
    chunkIndex++
  }
  if (stmts.length > 0) {
    await db.batch(stmts)
  }
}

export async function getMediaBlob(
  db: D1Database,
  storagePath: string,
): Promise<{ bytes: Uint8Array; mimeType: string } | null> {
  const rows = await db
    .prepare(
      'SELECT chunk_index, mime_type, data FROM media_blobs WHERE storage_path = ? ORDER BY chunk_index ASC',
    )
    .bind(storagePath)
    .all<{ chunk_index: number; mime_type: string; data: number[] | ArrayBuffer | Uint8Array }>()

  if (rows.results.length === 0) return null

  const parts: Uint8Array[] = rows.results.map((r) => {
    if (r.data instanceof ArrayBuffer) return new Uint8Array(r.data)
    if (r.data instanceof Uint8Array) return r.data
    return new Uint8Array(r.data)
  })
  const totalLen = parts.reduce((sum, p) => sum + p.byteLength, 0)
  const combined = new Uint8Array(totalLen)
  let pos = 0
  for (const p of parts) {
    combined.set(p, pos)
    pos += p.byteLength
  }
  return {
    bytes: combined,
    mimeType: rows.results[0].mime_type || 'application/octet-stream',
  }
}

export async function deleteMediaBlobs(db: D1Database, storagePaths: string[]): Promise<void> {
  const clean = storagePaths.filter(Boolean)
  if (clean.length === 0) return
  await db.batch(
    clean.map((path) => db.prepare('DELETE FROM media_blobs WHERE storage_path = ?').bind(path)),
  )
}
