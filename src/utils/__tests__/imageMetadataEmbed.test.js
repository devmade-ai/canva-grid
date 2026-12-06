import { describe, test, expect } from '@jest/globals'
import { Buffer } from 'buffer'
import exifr from 'exifr'
import piexif from 'piexifjs'
import WebP from 'node-webpmux'
import {
  embedPngMetadata,
  embedJpegMetadata,
  embedWebpMetadata,
  buildImageMetadataPayload,
} from '../imageMetadata/embed.js'

// Minimal 1×1 fixtures (stable bytes for metadata-only mutation tests)
const FIXTURE_PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0),
)
const FIXTURE_JPG = Uint8Array.from(
  atob('/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAGcP//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAQUCf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8Bf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQIBAT8Bf//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEABj8Cf//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAT8hf//Z'),
  (c) => c.charCodeAt(0),
)
const FIXTURE_WEBP = Uint8Array.from(
  atob('UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAgA0JaQAA3AA/vuUAAA='),
  (c) => c.charCodeAt(0),
)

const WITH_AUTHOR = {
  title: '261203 - Instagram-Story - how_to_whatever',
  creatorName: 'Acme Studio',
  createdAt: new Date(2026, 11, 3, 12, 0, 0),
}

const NO_AUTHOR = {
  title: '261203 - Instagram-Story - how_to_whatever',
  creatorName: '   ',
  createdAt: new Date(2026, 11, 3, 12, 0, 0),
}

async function readMeta(bytes, format) {
  return exifr.parse(bytes, { tiff: true, png: format === 'png' })
}

function readTitle(meta) {
  return meta?.ImageDescription || meta?.Title
}

function readArtist(meta) {
  return meta?.Artist || meta?.Author
}

async function readWebpMeta(bytes) {
  const img = new WebP.Image()
  await img.load(Buffer.from(bytes))
  const exifStr = img.exif?.toString('binary')
  if (!exifStr) return {}
  const exifObj = piexif.load(exifStr)
  return {
    ImageDescription: exifObj['0th'][piexif.ImageIFD.ImageDescription],
    Artist: exifObj['0th'][piexif.ImageIFD.Artist],
  }
}

describe('image export metadata embed', () => {
  test('buildImageMetadataPayload omits author when blank', () => {
    const payload = buildImageMetadataPayload(NO_AUTHOR)
    expect(payload.title).toBe(NO_AUTHOR.title)
    expect(payload.author).toBe('')
  })

  test.each([
    ['png', FIXTURE_PNG, embedPngMetadata],
    ['jpg', FIXTURE_JPG, embedJpegMetadata],
    ['webp', FIXTURE_WEBP, embedWebpMetadata],
  ])('%s with author: title + artist read back', async (format, fixture, embedFn) => {
    const embedded = format === 'jpg'
      ? embedFn(fixture, WITH_AUTHOR)
      : await embedFn(fixture, WITH_AUTHOR)
    expect(embedded.length).toBeGreaterThan(fixture.length)
    const meta = format === 'webp'
      ? await readWebpMeta(embedded)
      : await readMeta(embedded, format)
    expect(readTitle(meta)).toBe(WITH_AUTHOR.title)
    expect(readArtist(meta)).toBe(WITH_AUTHOR.creatorName)
  })

  test.each([
    ['png', FIXTURE_PNG, embedPngMetadata],
    ['jpg', FIXTURE_JPG, embedJpegMetadata],
    ['webp', FIXTURE_WEBP, embedWebpMetadata],
  ])('%s without author: title only, no artist', async (format, fixture, embedFn) => {
    const embedded = format === 'jpg'
      ? embedFn(fixture, NO_AUTHOR)
      : await embedFn(fixture, NO_AUTHOR)
    const meta = format === 'webp'
      ? await readWebpMeta(embedded)
      : await readMeta(embedded, format)
    expect(readTitle(meta)).toBe(NO_AUTHOR.title)
    expect(readArtist(meta)).toBeFalsy()
  })
})