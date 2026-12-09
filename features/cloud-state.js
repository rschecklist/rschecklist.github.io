import { reconcileTracker } from "../core/streaks.js";
import { checklist } from "../core/state.js";
import { restoreChecklist, withLocalWrite } from "../core/storage.js";
import { cleanChecklist, normalizeQuickLinks } from "../core/validation.js";
import { $ } from "../ui/dom.js";
import { clearUndoHistory } from "../ui/tracker-undo.js";
import { migrateProfileData } from "../core/migrations.js";

export function prepareCloudChecklist(value) {
  const restored = cleanChecklist(structuredClone(value));
  for (const { data } of Object.values(restored.profiles))
    migrateProfileData(data);
  normalizeQuickLinks(restored);
  reconcileTracker(new Date(), restored);
  return restored;
}

export function initializeCloudBridge({ applyTheme, renderProfiles, render }) {
  window.RSChecklist = {
    getRoot: () => JSON.parse(JSON.stringify(checklist)),
    setRoot: (
      value,
      backupKey,
      canApply = () => true,
      metadata,
      allowUnarchived,
    ) =>
      withLocalWrite(() => {
        if (!canApply()) return false;
        const restored = cleanChecklist(structuredClone(value));
        normalizeQuickLinks(restored);
        restoreChecklist(restored, { backupKey, metadata, allowUnarchived });
        $("bulkMessage").textContent = "";
        clearUndoHistory();
        applyTheme();
        renderProfiles();
        render();
        return true;
      }),
  };
}
