/** Format a number as Saudi Riyal currency string. */
export function formatSAR(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return `${rounded.toLocaleString('ar-EG', { maximumFractionDigits: 2 })} ر.ي`;
}

/** Build a clear Arabic error message from any Supabase / network failure shape. */
export function describeSupabaseError(err: unknown): string {
  if (err instanceof Error && err.message === 'timeout') {
    return 'الاتصال بالخادم تجاوز المهلة الزمنية، تحقق من اتصالك بالإنترنت';
  }

  const e = err as { message?: string; code?: string; details?: string; hint?: string } | null;
  if (!e) return 'خطأ غير معروف';

  const rawMessage = e.message ?? '';

  if (rawMessage === 'Failed to fetch' || rawMessage === 'NetworkError when attempting to fetch resource.') {
    return 'انقطاع في الشبكة: تعذر الوصول إلى الخادم، تحقق من اتصالك بالإنترنت';
  }

  const parts: string[] = [];
  if (e.code) parts.push(`كود الخطأ: ${e.code}`);
  if (rawMessage) parts.push(rawMessage);
  if (e.details) parts.push(`التفاصيل: ${e.details}`);
  if (e.hint) parts.push(`تلميح: ${e.hint}`);

  return parts.length > 0 ? parts.join(' — ') : 'تعذر تنفيذ العملية';
}

/** Generate a short unique id. */
export function uid(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Read a File as a Base64 data URL, resized via canvas to keep storage small. */
export function fileToResizedDataURL(file: File, maxSize = 640): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ملف الصورة غير صالح'));
      img.onload = () => {
        let { width, height } = img;
        if (width > height && width > maxSize) {
          height = Math.round((height * maxSize) / width);
          width = maxSize;
        } else if (height > maxSize) {
          width = Math.round((width * maxSize) / height);
          height = maxSize;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}
