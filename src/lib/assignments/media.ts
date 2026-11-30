import { PDFDocument } from "pdf-lib";

const MAX_IMAGE_WIDTH = 1600;
const JPEG_QUALITY = 0.75;
const MAX_VIDEO_DURATION_SECONDS = 120;
const MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024;

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Could not read image "${file.name}".`));
    };

    img.src = objectUrl;
  });
}

async function compressImageToJpegBytes(file: File): Promise<Uint8Array> {
  const img = await loadImageElement(file);
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;

  if (!naturalWidth || !naturalHeight) {
    throw new Error(`Image "${file.name}" has invalid dimensions.`);
  }

  const scale =
    naturalWidth > MAX_IMAGE_WIDTH ? MAX_IMAGE_WIDTH / naturalWidth : 1;
  const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
  const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context is unavailable in this browser.");
  }

  // Paint white base so transparent PNGs/WebPs do not render black in JPEG.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, targetWidth, targetHeight);

  // Subtle contrast & brightness boost improves legibility of handwritten ink.
  ctx.filter = "contrast(1.15) brightness(1.03)";
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  ctx.filter = "none";

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) {
          resolve(result);
        } else {
          reject(new Error(`Failed to compress "${file.name}".`));
        }
      },
      "image/jpeg",
      JPEG_QUALITY
    );
  });

  const buffer = await blob.arrayBuffer();
  return new Uint8Array(buffer);
}

/**
 * Resizes (max 1600px width), enhances contrast, compresses as JPEG (0.75),
 * and merges 1+ snapped photos into a single handwritten-submission.pdf File.
 */
export async function compressAndMergeImagesToPdf(
  files: File[]
): Promise<File> {
  if (!files || files.length === 0) {
    throw new Error("Select at least one photo to merge into a PDF.");
  }

  const pdfDoc = await PDFDocument.create();

  for (const file of files) {
    const jpegBytes = await compressImageToJpegBytes(file);
    const embeddedImage = await pdfDoc.embedJpg(jpegBytes);
    const page = pdfDoc.addPage([embeddedImage.width, embeddedImage.height]);
    page.drawImage(embeddedImage, {
      x: 0,
      y: 0,
      width: embeddedImage.width,
      height: embeddedImage.height,
    });
  }

  const pdfBytes = await pdfDoc.save();
  return new File(
    [new Uint8Array(pdfBytes)],
    "handwritten-submission.pdf",
    { type: "application/pdf" }
  );
}

export interface VideoValidationResult {
  valid: boolean;
  duration?: number;
  error?: string;
}

/**
 * Validates that a defense video is <= 50MB and strictly <= 120 seconds (2 minutes).
 */
export function validateDefenseVideo(
  file: File
): Promise<VideoValidationResult> {
  if (file.size > MAX_VIDEO_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return Promise.resolve({
      valid: false,
      error: `Video file is ${sizeMb}MB. Maximum allowed size is 50MB.`,
    });
  }

  if (file.type && !file.type.startsWith("video/")) {
    return Promise.resolve({
      valid: false,
      error: "Please select a valid video file (MP4, WebM, or MOV).",
    });
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";

    const cleanup = () => {
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(objectUrl);
    };

    video.onloadedmetadata = () => {
      const duration = video.duration;
      cleanup();

      if (!Number.isFinite(duration) || duration <= 0) {
        resolve({
          valid: false,
          error: "Could not read video duration. Please try another video file.",
        });
        return;
      }

      if (duration > MAX_VIDEO_DURATION_SECONDS) {
        const mins = Math.floor(duration / 60);
        const secs = Math.round(duration % 60);
        resolve({
          valid: false,
          duration: Math.round(duration),
          error: `Video is ${mins}m ${secs}s long. Defense videos are strictly capped at 2 minutes (120s).`,
        });
        return;
      }

      resolve({
        valid: true,
        duration: Math.round(duration),
      });
    };

    video.onerror = () => {
      cleanup();
      resolve({
        valid: false,
        error: "Unable to load video metadata. Try exporting as MP4 or WebM.",
      });
    };

    video.src = objectUrl;
  });
}

/**
 * Formats seconds into e.g. "1m 42s" or "45s".
 */
export function formatDurationSeconds(totalSeconds: number): string {
  const rounded = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs.toString().padStart(2, "0")}s`;
}

