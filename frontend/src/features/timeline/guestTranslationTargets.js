// Presence targets omit the interface language, which can differ from the language being written.
export function guestTranslationTargets(presenceTargets, floorTargets, sourceLanguage) {
  const targets = new Set([
    ...(Array.isArray(presenceTargets) ? presenceTargets : []),
    ...(Array.isArray(floorTargets) ? floorTargets : []),
  ]);
  targets.delete(sourceLanguage);
  return [...targets];
}
