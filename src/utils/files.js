export function download(name, contents) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([contents], { type: 'application/octet-stream' }));
  link.download = name.replace(/[\\/:*?"<>|]/g, '_');
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export async function pngCanvas(file) {
  if (!file || file.type !== 'image/png' || file.size > 32 * 1024 * 1024)
    throw Error('Select a PNG up to 32 MiB.');
  const header = new DataView(await file.slice(0, 24).arrayBuffer());
  if (
    header.byteLength < 24 ||
    header.getUint32(0) !== 0x89504e47 ||
    header.getUint32(16) * header.getUint32(20) > 12000000
  )
    throw Error('Use a valid PNG up to 12 megapixels.');
  const image = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext('2d').drawImage(image, 0, 0);
  image.close();
  return canvas;
}
