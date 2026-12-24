/** "amit_rao.JPG" belongs to "Amit Rao". */
const plain = (s: string) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
export const sameName = (file: string, name: string) => plain(file.replace(/\.\w+$/, '')) === plain(name);

/** A phone photo is several MB; this makes a 240 px JPEG of about 15 KB. A logo is shown whole, a photo is cut to a square near the face. */
export async function picture(file: File, whole: boolean): Promise<string> {
  const img = await createImageBitmap(file).catch(() => { throw new Error('This file is not a picture the browser can open. Use JPG or PNG'); });
  const size = 240, c = document.createElement('canvas'), x = c.getContext('2d')!;
  c.width = c.height = size;
  x.fillStyle = '#fff'; x.fillRect(0, 0, size, size);
  const k = size / (whole ? Math.max : Math.min)(img.width, img.height), w = img.width * k, h = img.height * k;
  x.drawImage(img, (size - w) / 2, whole ? (size - h) / 2 : (size - h) * .15, w, h);
  return c.toDataURL('image/jpeg', .82);
}
