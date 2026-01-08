/**
 * Adds a "BoxBox.com" watermark to an image canvas
 */
export function addWatermarkToCanvas(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
): void {
  const width = canvas.width;
  const height = canvas.height;

  // Calculate watermark size based on image dimensions
  // Make watermark visible - use 3.5% of image size, minimum 16px
  const fontSize = Math.max(16, Math.min(width, height) * 0.035);
  const padding = Math.max(10, Math.min(width, height) * 0.025);
  const textOpacity = 0.7; // More visible

  // Set font properties
  ctx.save();
  ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;

  const text = "BoxBox.com";
  const metrics = ctx.measureText(text);
  const textWidth = metrics.width;
  const textHeight = fontSize;
  const bgPadding = fontSize * 0.25;
  const x = width - padding;
  const y = height - padding;

  // Draw semi-transparent dark background for visibility on white backgrounds
  ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
  ctx.fillRect(
    x - textWidth - bgPadding,
    y - textHeight - bgPadding,
    textWidth + bgPadding * 2,
    textHeight + bgPadding * 2,
  );

  // Draw text with white color and dark outline for visibility on any background
  ctx.strokeStyle = "rgba(0, 0, 0, 0.6)";
  ctx.lineWidth = Math.max(2, fontSize * 0.12);
  ctx.fillStyle = `rgba(255, 255, 255, ${textOpacity})`;
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";

  // Draw text with outline for better visibility
  ctx.strokeText(text, x, y);
  ctx.fillText(text, x, y);

  ctx.restore();
}

/**
 * Processes an image file: resizes, adds watermark, and returns as blob with MIME type
 */
export async function processImageWithWatermark(
  file: File,
  maxWidth: number = 1600,
  quality: number = 0.85,
): Promise<{ blob: Blob; mimeType: string; extension: string }> {
  try {
    // Processing image: file.name, file.size

    // Create image bitmap
    const bitmap = await createImageBitmap(file as Blob);
    // Image dimensions: bitmap.width x bitmap.height

    // Calculate scale
    const scale = Math.min(1, maxWidth / bitmap.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    // Canvas dimensions: canvas.width x canvas.height

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas context not available");
    }

    // Draw original image
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // Original image drawn

    // Add watermark
    addWatermarkToCanvas(canvas, ctx);
    // Watermark added

    // Convert to blob - try WebP first for better compression, fallback to JPEG
    return new Promise<{ blob: Blob; mimeType: string; extension: string }>(
      (resolve, reject) => {
        // Check if WebP is supported
        const supportsWebP =
          canvas.toBlob && typeof canvas.toBlob === "function";

        if (supportsWebP) {
          // Try WebP first (better compression, smaller file size)
          canvas.toBlob(
            (webpBlob) => {
              if (webpBlob && webpBlob.size > 0) {
                // Image processed successfully (WebP), blob size: webpBlob.size, original: file.size, reduction: ${Math.round((1 - webpBlob.size / file.size) * 100)}%
                resolve({
                  blob: webpBlob,
                  mimeType: "image/webp",
                  extension: ".webp",
                });
              } else {
                // Fallback to JPEG if WebP fails
                canvas.toBlob(
                  (jpegBlob) => {
                    if (jpegBlob) {
                      // Image processed successfully (JPEG fallback), blob size: jpegBlob.size, original: file.size, reduction: ${Math.round((1 - jpegBlob.size / file.size) * 100)}%
                      resolve({
                        blob: jpegBlob,
                        mimeType: "image/jpeg",
                        extension: ".jpg",
                      });
                    } else {
                      console.error("[watermark] Failed to create blob");
                      reject(new Error("Failed to create image blob"));
                    }
                  },
                  "image/jpeg",
                  quality,
                );
              }
            },
            "image/webp",
            quality,
          );
        } else {
          // Fallback to JPEG if WebP is not supported
          canvas.toBlob(
            (blob) => {
              if (blob) {
                // Image processed successfully (JPEG), blob size: blob.size, original: file.size, reduction: ${Math.round((1 - blob.size / file.size) * 100)}%
                resolve({
                  blob: blob,
                  mimeType: "image/jpeg",
                  extension: ".jpg",
                });
              } else {
                console.error("[watermark] Failed to create blob");
                reject(new Error("Failed to create image blob"));
              }
            },
            "image/jpeg",
            quality,
          );
        }
      },
    );
  } catch (error) {
    console.error("[watermark] Error processing image:", error);
    throw error;
  }
}
