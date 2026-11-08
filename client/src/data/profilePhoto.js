export async function prepareProfilePhoto(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw new Error('Choose a PNG, JPEG, or WebP image.')
  if (file.size > 5_000_000) throw new Error('Choose a photo up to 5 MB.')
  let image
  try { image = await createImageBitmap(file) } catch { throw new Error('This image could not be opened.') }
  try {
    if (image.width * image.height > 32_000_000) throw new Error('Choose a smaller image, up to 32 megapixels.')
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const size = Math.min(image.width, image.height)
    canvas.getContext('2d').drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, 256, 256)
    for (const quality of [.85, .7, .5]) {
      const photo = canvas.toDataURL('image/webp', quality)
      if (photo.startsWith('data:image/webp;base64,') && photo.length <= 87_406) return photo
    }
    throw new Error('This photo is too detailed. Choose a smaller or simpler image.')
  } finally { image.close() }
}
