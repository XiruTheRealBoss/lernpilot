/** Draws the picture anew as a JPEG small enough to send. What a photo says about its place and camera is lost on the way. */
export async function shrinkImage(file: Blob, maxBytes = 900_000): Promise<string> {
  const picture = await createImageBitmap(file);
  try {
    for (const [side, quality] of [[1600, 0.8], [1200, 0.7], [800, 0.6]]) {
      const scale = Math.min(1, side / Math.max(picture.width, picture.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(picture.width * scale));
      canvas.height = Math.max(1, Math.round(picture.height * scale));
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#fff'; // a JPEG has no transparency and would turn it black
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(picture, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL('image/jpeg', quality);
      const data = url.slice(url.indexOf(',') + 1);
      if (url.startsWith('data:image/jpeg') && data.length * 0.75 <= maxBytes) return data;
    }
  } finally { picture.close(); }
  throw new Error('too large');
}
