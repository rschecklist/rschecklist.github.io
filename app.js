import { initializeChecklistTemplates } from "./features/checklist-templates.js";
import { reconcileTracker } from "./core/streaks.js";
import {
  firstSetupPending,
  load,
  profileMigrationPending,
  save,
  watchChecklistStorage,
} from "./core/storage.js";
import { initializeBackup } from "./features/backup.js";
import { initializeInstall } from "./features/install.js";
import { initializeNotifications } from "./features/notifications.js";
import {
  initializeNavigation,
  initializeSidebarIcons,
  initializeTrackerNavigation,
  initializeWorkspaceViews,
} from "./features/navigation.js";
import {
  renderProfiles,
  initializeProfileDialog,
  initializeProfileMenu,
} from "./features/profiles.js";
import { initializeCloudBridge } from "./features/cloud-state.js";
import {
  applyTheme,
  buildSwatches,
  initializeSettings,
} from "./features/settings.js";
import {
  initializeQuickActions,
  initializeShortcuts,
} from "./features/shortcuts.js";
import {
  clearTaskSelection,
  initializeBulkActions,
  initializeOneTime,
  initializeTrackerEditing,
  render,
  tick,
} from "./features/tracker.js";
import {
  initializeVacationNavigation,
  initializeVacationSettings,
} from "./features/vacation.js";
import {
  askConfirm,
  initializeDialogDismissal,
  initializeNotice,
} from "./ui/dom.js";

initializeOneTime();
initializeTrackerEditing();
initializeVacationSettings();
initializeSettings();
initializeBackup({ applyTheme, renderProfiles, render, confirm: askConfirm });
initializeProfileMenu();
initializeNavigation();
initializeProfileDialog();
initializeBulkActions();
initializeNotifications();
initializeInstall();
initializeCloudBridge({ applyTheme, renderProfiles, render });
initializeNotice();
initializeTrackerNavigation();
initializeSidebarIcons();
initializeVacationNavigation();
initializeWorkspaceViews();
initializeQuickActions();

load();
watchChecklistStorage(() => {
  clearTaskSelection();
  applyTheme();
  renderProfiles();
  render();
});
buildSwatches();
applyTheme();
if (!firstSetupPending && (reconcileTracker() || profileMigrationPending))
  save();
renderProfiles();
render();
tick();
setInterval(tick, 1000);

initializeChecklistTemplates();
initializeDialogDismissal();
initializeShortcuts();

// Reveal the workspace only after the initial render and setup decision.
document.body.classList.remove("app-starting");
