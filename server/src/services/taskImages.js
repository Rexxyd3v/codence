import { randomUUID } from 'node:crypto'
import { taskImageLimits as limits } from '../../../shared/taskImages.mjs'
import { fail, field } from './validation.js'

const prefix = 'data:image/webp;base64,'

function screenshotSource(value) {
  const invalidImage = () => fail(400, 'Choose a PNG, JPEG, or WebP image using the screenshot picker.')
  if (typeof value !== 'string' || value.length > prefix.length + 4 * Math.ceil(limits.storedBytes / 3) ||
      !/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) invalidImage()
  const encoded = value.slice(prefix.length)
  const image = Buffer.from(encoded, 'base64')
  if (image.length < 30 || image.length > limits.storedBytes || image.toString('base64') !== encoded ||
      image.toString('ascii', 0, 4) !== 'RIFF' || image.readUInt32LE(4) + 8 !== image.length ||
      image.toString('ascii', 8, 12) !== 'WEBP') invalidImage()

  const type = image.toString('ascii', 12, 16)
  const length = image.readUInt32LE(16)
  if (20 + length + (length % 2) > image.length) invalidImage()
  let width, height
  if (type === 'VP8X' && length === 10 && !(image[20] & 2)) {
    width = image.readUIntLE(24, 3) + 1
    height = image.readUIntLE(27, 3) + 1
  } else if (type === 'VP8L' && length >= 5 && image[20] === 0x2f) {
    const dimensions = image.readUInt32LE(21)
    width = (dimensions & 0x3fff) + 1
    height = ((dimensions >>> 14) & 0x3fff) + 1
  } else if (type === 'VP8 ' && length >= 10 && image.subarray(23, 26).equals(Buffer.from([0x9d, 0x01, 0x2a]))) {
    width = image.readUInt16LE(26) & 0x3fff
    height = image.readUInt16LE(28) & 0x3fff
  }
  if (!width || !height || width > limits.dimension || height > limits.dimension) invalidImage()
  return value
}

export function updateTaskImages(current, changes, ready) {
  if (changes === undefined) return current
  const { add, remove } = changes || {}
  if (!Array.isArray(add) || !Array.isArray(remove) || add.length > limits.count ||
      remove.length > limits.count || remove.some(id => typeof id !== 'string' || id.length > 36))
    fail(400, 'Choose valid task screenshots.')
  if (!add.length && !remove.length) return current
  if (ready === false) fail(503, 'Task screenshots need the workspace database update for task comments.')

  const removed = new Set(remove)
  const images = current.filter(image => !removed.has(image.id))
  if (images.length + add.length > limits.count)
    fail(409, 'A task can have up to ' + limits.count + ' screenshots. Remove one before adding more.')

  return images.concat(add.map(image => ({
    id: randomUUID(),
    name: field(image?.name, 'Image name', limits.nameLength, false) || 'Screenshot',
    src: screenshotSource(image?.src),
  })))
}
