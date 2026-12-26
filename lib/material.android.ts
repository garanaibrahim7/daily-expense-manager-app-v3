export type MaterialColors = Record<string, string>;

/** Returns null on SDK 54 where @expo/ui/jetpack-compose does not expose getMaterialColors. */
export function useMaterial(): MaterialColors | null {
  return null;
}
