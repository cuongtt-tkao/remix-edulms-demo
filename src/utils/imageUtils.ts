/**
 * Nén và thu nhỏ ảnh từ máy tính/điện thoại trước khi lưu vào Firestore.
 * Giữ dung lượng dưới ~180KB để tải nhanh và đảm bảo giới hạn tài liệu Firestore (1MB).
 */
export async function compressImageFile(
  file: File,
  maxWidth = 1280,
  quality = 0.72
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WebP...).');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không đọc được tệp ảnh.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Tệp ảnh bị lỗi hoặc không được hỗ trợ.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Trình duyệt không hỗ trợ xử lý ảnh.'));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(compressedDataUrl);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

const SAFE_RASTER_DATA_URI_RE =
  /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const MAX_IMAGE_DATA_URL_LENGTH = 350000;

/**
 * Kiểm tra đường dẫn ảnh hợp lệ & an toàn (cho phép https://, đường dẫn nội bộ /..., hoặc ảnh nén base64).
 * Chặn các giao thức nguy hiểm (javascript:, data:text/html, data:image/svg+xml...) và đường dẫn lỗi.
 */
export function validateImageUrl(
  rawUrl?: string | null
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { ok: true, url: '' };
  }

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    if (/[\s"'<>]/.test(trimmed)) {
      return { ok: false, error: 'Đường dẫn ảnh nội bộ chứa ký tự không hợp lệ.' };
    }
    return { ok: true, url: trimmed };
  }

  if (trimmed.toLowerCase().startsWith('data:')) {
    if (!SAFE_RASTER_DATA_URI_RE.test(trimmed)) {
      return {
        ok: false,
        error: 'Chỉ hỗ trợ dữ liệu ảnh nén chuẩn (JPEG, PNG, WebP, GIF).',
      };
    }
    if (trimmed.length > MAX_IMAGE_DATA_URL_LENGTH) {
      return {
        ok: false,
        error: 'Dung lượng ảnh quá lớn. Vui lòng chọn tệp ảnh nhỏ hơn hoặc tải ảnh từ máy.',
      };
    }
    return { ok: true, url: trimmed };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return {
        ok: false,
        error: 'Link ảnh chỉ chấp nhận giao thức an toàn https:// (hoặc tải ảnh trực tiếp từ máy).',
      };
    }
    if (trimmed.length > 2048) {
      return { ok: false, error: 'Link ảnh quá dài (tối đa 2048 ký tự).' };
    }
    return { ok: true, url: trimmed };
  } catch {
    return {
      ok: false,
      error: 'Link ảnh không đúng định dạng URL (cần bắt đầu bằng https://).',
    };
  }
}

