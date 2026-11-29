import { isMonoGallery, normalizeEffectMode, type EffectMode } from "../../electron/effect-mode";

export { isMonoGallery, monoGalleryModes } from "../../electron/effect-mode";

export interface EffectDefinition {
  id: Exclude<EffectMode, "mono-gallery-light" | "mono-gallery-dark">;
  colors: readonly string[];
}

export const effectDefinitions: readonly EffectDefinition[] = [
  {
    id: "aurora",
    colors: ["#75c7cf", "#f0c66a", "#d8875c"]
  },
  {
    id: "matrix",
    colors: ["#58f6ff", "#5475ff", "#b66bff"]
  },
  {
    id: "mono-gallery",
    colors: []
  },
  {
    id: "ember",
    colors: ["#ff7a2f", "#d64c21", "#54210f"]
  },
  {
    id: "ivory",
    colors: ["#fffaf2", "#c9563d", "#6f8fa6"]
  }
];

export function effectFamily(mode: EffectMode): EffectDefinition["id"] {
  return isMonoGallery(mode) ? "mono-gallery" : mode;
}

export function initialEffectMode(): EffectMode {
  return normalizeEffectMode(typeof document === "undefined" ? undefined : document.documentElement.dataset.effect);
}

export function applyEffect(mode: EffectMode): void {
  document.documentElement.dataset.effect = mode;
}
