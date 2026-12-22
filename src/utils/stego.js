const end = '||END||';
export function hideDataInCanvas(canvas, text) {
  const payload = text + end;
  if (payload.length * 8 > canvas.width * canvas.height)
    throw Error('Image too small to store this secret payload.');
  const ctx = canvas.getContext('2d');
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = frame.data;
  for (let i = 0; i < payload.length; i++) {
    const byte = payload.charCodeAt(i);
    for (let k = 0; k < 8; k++) {
      const p = 4 * (8 * i + k);
      if (data[p + 3] !== 255) throw Error('Use an opaque PNG. Transparency can damage hidden bits.');
      data[p] = (data[p] & 254) | ((byte >> (7 - k)) & 1);
    }
  }
  ctx.putImageData(frame, 0, 0);
  return canvas.toDataURL();
}

export function extractDataFromCanvas(canvas) {
  const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  const bytes = new Uint8Array(Math.floor(data.length / 32));
  for (let i = 0; i < bytes.length; i++) {
    let byte = 0;
    for (let k = 0; k < 8; k++) byte = (byte << 1) | (data[32 * i + 4 * k] & 1);
    if (byte < 32 || byte > 126) return '';
    bytes[i] = byte;
    if (
      byte === 124 &&
      i >= 6 &&
      bytes[i - 1] === 124 &&
      bytes[i - 2] === 68 &&
      bytes[i - 3] === 78 &&
      bytes[i - 4] === 69 &&
      bytes[i - 5] === 124 &&
      bytes[i - 6] === 124
    )
      return new TextDecoder().decode(bytes.subarray(0, i - 6));
  }
  return '';
}
