import type { WallPoster } from "@/lib/wall";

export async function savePreview(poster: WallPoster): Promise<void> {
  if (!poster.preview) throw new Error("No preview is available.");

  // Cross-origin download attributes can navigate away instead of saving.
  // Export the display preview as a local JPEG, never the uploaded file.
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = poster.preview;
  await image.decode();

  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not prepare the preview.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.9),
  );
  if (!blob) throw new Error("Could not save the preview.");

  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${poster.slug}.jpg`;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Allow the browser to start reading the Blob before releasing it.
    setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
  }
}
