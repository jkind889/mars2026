export type ImageRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type ImagePosition = { src: string; rect: ImageRect };

export function position(image: HTMLImageElement): ImagePosition {
  return {
    src: image.currentSrc || image.src,
    rect: image.getBoundingClientRect(),
  };
}

// Wrapped columns can contain the same work twice. Prefer the copy in view.
export function visibleImages(
  root: HTMLElement,
  area: "wall" | "archive" | "cart" | "detail",
) {
  const images = new Map<number, HTMLImageElement>();
  const distances = new Map<number, number>();
  const attr = "data-" + area + "-poster";
  const viewHeight = innerHeight;
  const halfWidth = innerWidth / 2;
  const halfHeight = viewHeight / 2;
  for (const img of root.querySelectorAll<HTMLImageElement>(
    "img[" + attr + "]",
  )) {
    const id = Number(img.getAttribute(attr));
    const { left, top, width, height } = img.getBoundingClientRect();
    if (!width || !height || top >= viewHeight || top + height <= 0) continue;
    const distance = Math.hypot(
      left + width / 2 - halfWidth,
      top + height / 2 - halfHeight,
    );
    if (distance < (distances.get(id) ?? Infinity)) {
      distances.set(id, distance);
      images.set(id, img);
    }
  }
  return images;
}

export function fly(
  from: ImagePosition,
  target: HTMLElement | ImageRect,
  intoBag = false,
) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const start = from.rect;
  const isElement = target instanceof HTMLElement;
  const end = isElement ? target.getBoundingClientRect() : target;
  if (!from.src || !start.width || !start.height || !end.width || !end.height)
    return;

  const copy = new Image();
  copy.src = from.src;
  copy.alt = "";
  Object.assign(copy.style, {
    position: "fixed",
    pointerEvents: "none",
    objectFit: "contain",
    zIndex: "20",
    left: start.left + "px",
    top: start.top + "px",
    width: start.width + "px",
    height: start.height + "px",
    transformOrigin: "top left",
    maxWidth: "none",
    willChange: "transform, opacity",
  });
  document.body.append(copy);
  const offset =
    "translate(" +
    (end.left - start.left) +
    "px," +
    (end.top - start.top) +
    "px)";
  const scale =
    "scale(" + end.width / start.width + "," + end.height / start.height + ")";
  const duration = 510;
  if (isElement && !intoBag)
    target.animate(
      [{ opacity: 0 }, { opacity: 0, offset: 0.8 }, { opacity: 1 }],
      duration,
    );
  const animation = copy.animate(
    [
      { transform: "none" },
      { transform: offset + " " + scale, opacity: intoBag ? 0 : 1 },
    ],
    { duration, easing: "cubic-bezier(.2,.8,.18,1)" },
  );
  animation.onfinish = animation.oncancel = () => copy.remove();
}
