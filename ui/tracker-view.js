const profileViews = new Map();

export function getTrackerView(profileId) {
  if (!profileViews.has(profileId)) {
    profileViews.set(profileId, {
      collapsedSections: new Set(),
      openShopRuns: new Set(),
      collapsedSearchShopRuns: new Set(),
      searchQuery: "",
    });
  }
  return profileViews.get(profileId);
}
