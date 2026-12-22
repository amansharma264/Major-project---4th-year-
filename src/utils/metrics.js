// RGB errors; SSIM averages population statistics across 8x8 luminance tiles.
export function measure(a, b, width, height) {
  if (a.length !== b.length || a.length !== width * height * 4 || !width || !height)
    throw Error('Use identical dimensions.');
  const histograms = Array.from({ length: 6 }, () => Array(256).fill(0));
  let error = 0,
    changed = 0,
    total = 0,
    tiles = 0;
  for (let y = 0; y < height; y += 8)
    for (let x = 0; x < width; x += 8) {
      let n = 0,
        s = 0,
        t = 0,
        ss = 0,
        tt = 0,
        st = 0;
      for (let j = y; j < Math.min(height, y + 8); j++)
        for (let i = x; i < Math.min(width, x + 8); i++) {
          const p = (j * width + i) * 4;
          let diff = 0;
          for (let k = 0; k < 3; k++) {
            histograms[k][a[p + k]]++;
            histograms[k + 3][b[p + k]]++;
            diff += (a[p + k] - b[p + k]) ** 2;
          }
          if (diff) changed++;
          error += diff;
          const u = 0.299 * a[p] + 0.587 * a[p + 1] + 0.114 * a[p + 2],
            v = 0.299 * b[p] + 0.587 * b[p + 1] + 0.114 * b[p + 2];
          s += u;
          t += v;
          ss += u * u;
          tt += v * v;
          st += u * v;
          n++;
        }
      s /= n;
      t /= n;
      total +=
        ((2 * s * t + 6.5025) * (2 * (st / n - s * t) + 58.5225)) /
        ((s * s + t * t + 6.5025) * (ss / n - s * s + tt / n - t * t + 58.5225));
      tiles++;
    }
  const mse = error / (width * height * 3);
  return {
    width,
    height,
    changed,
    mse,
    psnr: mse ? 10 * Math.log10(65025 / mse) : '∞',
    ssim: total / tiles,
    capacity: Math.max(0, Math.floor((width * height) / 8) - 7),
    histograms,
  };
}
