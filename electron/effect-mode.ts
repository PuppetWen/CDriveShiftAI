export const monoGalleryModes = ["mono-gallery", "mono-gallery-light", "mono-gallery-dark"] as const;
export const effectModes = ["aurora", "matrix", ...monoGalleryModes, "ember", "ivory"] as const;

export type EffectMode = (typeof effectModes)[number];

export function isEffectMode(value: unknown): value is EffectMode {
  return effectModes.some((mode) => mode === value);
}

export function isMonoGallery(mode: unknown): mode is (typeof monoGalleryModes)[number] {
  return monoGalleryModes.some((variant) => variant === mode);
}

export function normalizeEffectMode(value: unknown): EffectMode {
  return isEffectMode(value) ? value : "mono-gallery";
}
