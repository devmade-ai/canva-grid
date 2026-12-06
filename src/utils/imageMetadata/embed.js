// Requirement: Embed Title/Author/creation date in exported PNG/JPG/WebP without re-encoding pixels
// Approach: PNG tEXt/iTXt via png-chunks-*; JPEG EXIF via piexifjs insert; WebP EXIF RIFF chunk via node-webpmux remux
// Alternatives:
//   - @refilelabs/image saveMetadata: Rejected — re-encodes WebP/PNG (violates pixel-preservation requirement)
//   - Hand-rolled RIFF/PNG writers: Rejected — user instruction; use maintained chunk/EXIF libraries
//
// Licences (see package.json dependencies): png-chunks-* / png-chunk-text (MIT), png-chunk-itxt (MIT),
//   piexifjs (MIT), node-webpmux (LGPL-3.0-or-later)

// Requirement: Production embed chunk must not rely on a broken Buffer re-export from vendor chunks.
// Approach: Prefer global Buffer from vite-plugin-node-polyfills; fall back to buffer package.
// Alternatives:
//   - Import only from vendor-export: Rejected — prod bundle had undefined Buffer (WebP embed failed).
import bufferModule from 'buffer'

const Buffer = globalThis.Buffer ?? bufferModule.Buffer
import extractPngChunks from 'png-chunks-extract'
import encodePngChunks from 'png-chunks-encode'
import textChunk from 'png-chunk-text'
import piexif from 'piexifjs'

const PNG_TEXT_KEYWORDS = new Set(['Title', 'Author', 'Creation Time'])

export function formatExifDateTime(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}:${pad(date.getMonth() + 1)}:${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export function buildImageMetadataPayload({ title, creatorName, createdAt = new Date() }) {
  const trimmedTitle = String(title ?? '').trim()
  const trimmedAuthor = String(creatorName ?? '').trim()
  const dateTime = formatExifDateTime(createdAt)
  return {
    title: trimmedTitle,
    author: trimmedAuthor,
    dateTime: trimmedTitle || trimmedAuthor ? dateTime : '',
  }
}

function isLatin1Text(value) {
  const s = String(value)
  for (let i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) > 255) return false
  }
  return true
}

async function encodePngTextChunk(keyword, text) {
  if (isLatin1Text(keyword) && isLatin1Text(text)) {
    return textChunk.encode(keyword, text)
  }
  // Requirement: Load png-chunk-itxt only for non-Latin-1 text — static import pulls Node zlib into the browser chunk.
  const { encodeSync: encodeITxtChunk } = await import('png-chunk-itxt')
  return {
    name: 'iTXt',
    data: encodeITxtChunk({
      keyword,
      compressionFlag: false,
      compressionMethod: 0,
      languageTag: '',
      translatedKeyword: '',
      text: String(text),
    }),
  }
}

function uint8ToBinary(bytes) {
  let out = ''
  for (let i = 0; i < bytes.length; i += 1) out += String.fromCharCode(bytes[i])
  return out
}

function binaryToUint8(binary) {
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i)
  return out
}

function utf16leBytes(str) {
  const buf = new Uint8Array(str.length * 2)
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i)
    buf[i * 2] = code & 0xff
    buf[i * 2 + 1] = code >> 8
  }
  return Array.from(buf)
}

function buildPiexifObject({ title, author, dateTime }) {
  const zeroth = {}
  const exifIfd = {}
  if (title) {
    zeroth[piexif.ImageIFD.ImageDescription] = title
    zeroth[piexif.ImageIFD.XPTitle] = utf16leBytes(title)
  }
  if (author) {
    zeroth[piexif.ImageIFD.Artist] = author
    zeroth[piexif.ImageIFD.XPAuthor] = utf16leBytes(author)
  }
  if (dateTime) {
    zeroth[piexif.ImageIFD.DateTime] = dateTime
    exifIfd[piexif.ExifIFD.DateTimeOriginal] = dateTime
    exifIfd[piexif.ExifIFD.DateTimeDigitized] = dateTime
  }
  return { '0th': zeroth, Exif: exifIfd, GPS: {}, '1st': {}, thumbnail: null }
}

function buildExifBinary(payload) {
  const exifObj = buildPiexifObject(payload)
  return piexif.dump(exifObj)
}

export async function embedPngMetadata(pngBytes, metadata) {
  const payload = buildImageMetadataPayload(metadata)
  if (!payload.title && !payload.author && !payload.dateTime) {
    return pngBytes
  }

  const chunks = extractPngChunks(pngBytes).filter((chunk) => {
    if (chunk.name !== 'tEXt' && chunk.name !== 'iTXt') return true
    try {
      if (chunk.name === 'tEXt') {
        const decoded = textChunk.decode(chunk.data)
        return !PNG_TEXT_KEYWORDS.has(decoded.keyword)
      }
      const keywordEnd = chunk.data.indexOf(0)
      const keyword = String.fromCharCode(...chunk.data.slice(0, keywordEnd))
      return !PNG_TEXT_KEYWORDS.has(keyword)
    } catch {
      return true
    }
  })

  const insert = []
  if (payload.title) insert.push(await encodePngTextChunk('Title', payload.title))
  if (payload.author) insert.push(await encodePngTextChunk('Author', payload.author))
  if (payload.dateTime) insert.push(await encodePngTextChunk('Creation Time', payload.dateTime))

  const iendIndex = chunks.findIndex((c) => c.name === 'IEND')
  const at = iendIndex >= 0 ? iendIndex : chunks.length
  chunks.splice(at, 0, ...insert)
  return encodePngChunks(chunks)
}

export function embedJpegMetadata(jpegBytes, metadata) {
  const payload = buildImageMetadataPayload(metadata)
  if (!payload.title && !payload.author && !payload.dateTime) {
    return jpegBytes
  }

  const exifBytes = buildExifBinary(payload)
  const inputBinary = uint8ToBinary(jpegBytes)
  const outputBinary = piexif.insert(exifBytes, inputBinary)
  return binaryToUint8(outputBinary)
}

export async function embedWebpMetadata(webpBytes, metadata) {
  const payload = buildImageMetadataPayload(metadata)
  if (!payload.title && !payload.author && !payload.dateTime) {
    return webpBytes
  }

  const exifRaw = buildExifBinary(payload)
  const WebP = (await import('node-webpmux')).default
  const img = new WebP.Image()
  await img.load(Buffer.from(webpBytes))
  img.exif = Buffer.from(exifRaw, 'binary')
  const outBuf = await img.save(null, { exif: true })
  return new Uint8Array(outBuf)
}

/**
 * @param {Blob} blob
 * @param {'png'|'jpg'|'webp'} format
 * @param {{ title?: string, creatorName?: string, createdAt?: Date }} metadata
 */
export async function embedExportImageMetadata(blob, format, metadata) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let tagged
  if (format === 'png') tagged = await embedPngMetadata(bytes, metadata)
  else if (format === 'jpg') tagged = embedJpegMetadata(bytes, metadata)
  else if (format === 'webp') tagged = await embedWebpMetadata(bytes, metadata)
  else return blob

  return new Blob([tagged], { type: blob.type })
}