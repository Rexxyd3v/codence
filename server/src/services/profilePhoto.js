import { fail } from './validation.js'

export function profilePhoto(value) {
  const prefix = 'data:image/webp;base64,'
  if (typeof value !== 'string' || value.length > 90_000 || !/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))
    fail(400, 'Choose a PNG, JPEG, or WebP photo using the photo picker.')
  const data = Buffer.from(value.slice(prefix.length), 'base64')
  if (data.length < 30 || data.length > 65_536 || data.toString('ascii', 0, 4) !== 'RIFF' ||
    data.toString('ascii', 8, 12) !== 'WEBP' || data.readUInt32LE(4) + 8 !== data.length || data.readUInt32LE(16) > data.length - 20)
    fail(400, 'The profile photo could not be read. Choose another image.')
  const type = data.toString('ascii', 12, 16)
  let width = 0, height = 0
  if (type === 'VP8X' && data.length >= 30 && !(data[20] & 2)) {
    width = data.readUIntLE(24, 3) + 1
    height = data.readUIntLE(27, 3) + 1
  } else if (type === 'VP8L' && data[20] === 0x2f) {
    const dimensions = data.readUInt32LE(21)
    width = (dimensions & 0x3fff) + 1
    height = ((dimensions >>> 14) & 0x3fff) + 1
  } else if (type === 'VP8 ' && data.subarray(23, 26).equals(Buffer.from([0x9d, 0x01, 0x2a]))) {
    width = data.readUInt16LE(26) & 0x3fff
    height = data.readUInt16LE(28) & 0x3fff
  }
  if (!width || !height || width > 256 || height > 256)
    fail(400, 'Use the photo picker to resize a still profile photo up to 256 pixels.')
  return prefix + data.toString('base64')
}
