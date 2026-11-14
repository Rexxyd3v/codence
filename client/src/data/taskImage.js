import { taskImageLimits as limits } from '../../../shared/taskImages.mjs'

export async function prepareTaskImage(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw new Error('Choose a PNG, JPEG, or WebP image.')
  if (file.size > limits.inputBytes) throw new Error('Choose an image up to 10 MB.')

  let image
  try {
    image = await createImageBitmap(file)
  } catch {
    throw new Error('This image could not be opened.')
  }
  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    const size = Math.min(1, limits.dimension / Math.max(image.width, image.height))
    for (const scale of [size, size * 0.75, size * 0.5]) {
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.88, 0.72]) {
        const src = canvas.toDataURL('image/webp', quality)
        const prefix = 'data:image/webp;base64,'
        const bytes = (src.length - prefix.length) * 0.75 - (src.endsWith('==') ? 2 : src.endsWith('=') ? 1 : 0)
        if (src.startsWith(prefix) && bytes <= limits.storedBytes) {
          return { id: crypto.randomUUID(), name: file.name.slice(0, limits.nameLength) || 'Screenshot', src }
        }
      }
    }
    throw new Error('This screenshot is too detailed. Try cropping it to the area that needs fixing.')
  } finally {
    image.close()
  }
}
