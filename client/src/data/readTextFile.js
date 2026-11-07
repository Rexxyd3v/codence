export async function readTextFile(selected) {
  const content = await selected.text()
  if (content.includes('\0') || content.includes('\uFFFD')) {
    throw new Error(`${selected.name} is not a UTF-8 text file.`)
  }
  return { name: selected.name, size: selected.size, content }
}
