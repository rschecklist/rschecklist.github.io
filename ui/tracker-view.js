const profileViews = new Map();

export function getTrackerView(profileId) {
  if (!profileViews.has(profileId)) {
    profileViews.set(profileId, {
      collapsedSections: new Set(),
      openShopRuns: new Set(),
    });
  }
  return profileViews.get(profileId);
}
