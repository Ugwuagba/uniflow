const DEFAULT_MAX_DIMENSION = 1800;
const DEFAULT_JPEG_QUALITY = 0.85;

function toJpegFileName(originalName: string): string {
  const dotIndex = originalName.lastIndexOf(".");
  const baseName = dotIndex > 0 ? originalName.slice(0, dotIndex) : originalName;
  return `${baseName}.jpg`;
}

/**
 * Downscales and compresses browser image files onto an offscreen canvas
 * so broadsheet text stays sharp while staying well under Vercel's payload limits.
 */
export async function compressBroadsheetImage(
  file: File,
  options?: { maxDimension?: number; quality?: number }
): Promise<File> {
  if (!file.type.startsWith("image/")) {
    return file;
  }

  const maxDimension = options?.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const quality = options?.quality ?? DEFAULT_JPEG_QUALITY;

  let bitmap: ImageBitmap | null = null;
  let objectUrl: string | null = null;

  try {
    let sourceWidth = 0;
    let sourceHeight = 0;
    let drawSource: CanvasImageSource;

    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(file);
      sourceWidth = bitmap.width;
      sourceHeight = bitmap.height;
      drawSource = bitmap;
    } else {
      objectUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () =>
          reject(new Error(`Failed to decode image "${file.name}".`));
        element.src = objectUrl as string;
      });
      sourceWidth = img.naturalWidth || img.width;
      sourceHeight = img.naturalHeight || img.height;
      drawSource = img;
    }

    if (sourceWidth <= 0 || sourceHeight <= 0) {
      return file;
    }

    const largestEdge = Math.max(sourceWidth, sourceHeight);
    const scale = largestEdge > maxDimension ? maxDimension / largestEdge : 1;
    const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
    const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return file;
    }

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(drawSource, 0, 0, targetWidth, targetHeight);

    const compressedBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
    });

    if (!compressedBlob) {
      return file;
    }

    if (
      scale === 1 &&
      file.type === "image/jpeg" &&
      compressedBlob.size >= file.size
    ) {
      return file;
    }

    return new File([compressedBlob], toJpegFileName(file.name), {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    bitmap?.close();
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

