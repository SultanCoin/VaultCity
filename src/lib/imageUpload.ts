const MAX_AVATAR_BYTES = 10 * 1024 * 1024; // 10MB raw file limit before compression
const OUTPUT_SIZE = 192; // Crisp square avatar while keeping stored payload compact (~10-20KB)
const MAX_DATA_URL_LEN = 180_000;

export async function readGalleryImageAsAvatar(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('يرجى اختيار ملف صورة صالح من المعرض (JPG أو PNG أو WebP).');
  }
  if (file.size > MAX_AVATAR_BYTES) {
    throw new Error('حجم الصورة كبير جداً. يرجى اختيار صورة أقل من 10 ميجابايت.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة الصورة من الجهاز.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('تعذر معالجة الصورة المختارة.'));
    el.src = rawDataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = OUTPUT_SIZE;
  canvas.height = OUTPUT_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('المتصفح لا يدعم معالجة الصور.');
  }

  // Center-crop to square
  const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
  const sx = Math.max(0, Math.floor(((img.naturalWidth || img.width) - side) / 2));
  const sy = Math.max(0, Math.floor(((img.naturalHeight || img.height) - side) / 2));

  ctx.fillStyle = '#0e1116';
  ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

  // Try progressive JPEG quality so result always stays compact
  let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
  if (dataUrl.length > MAX_DATA_URL_LEN) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.65);
  }
  if (dataUrl.length > MAX_DATA_URL_LEN) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.45);
  }
  if (dataUrl.length > MAX_DATA_URL_LEN) {
    throw new Error('تعذر ضغط الصورة بالحجم المناسب. يرجى اختيار صورة أخرى.');
  }

  return dataUrl;
}
