/**
 * Who sees and who changes each section of the Settings page.
 *
 * Admin and GAD Focal Person share one Settings page (/admin-settings and
 * /gad-settings render the same component) with the same rights on every
 * section. This list is that page's single source: the page reads it to decide
 * which cards to show and whether they are editable, and the write routes read
 * it too (`active_term` in app/api/settings, offices, positions), so a card can
 * never offer a change the server refuses, or the other way round.
 *
 * Plain module, no imports: the client page and the API routes both load it.
 */

export const ROLE = {
  ADMIN: "admin",
  FOCAL: "gad focal person",
  COORDINATOR: "gad coordinator",
  PLANNING: "planning director",
  ICTU: "ictu director",
};

/** Lower-cased, trimmed role, the form every list below uses. */
export const normalizeSettingsRole = (role) =>
  String(role || "").trim().toLowerCase();

/* The two roles that run the system's settings. */
const EDITORS = [ROLE.ADMIN, ROLE.FOCAL];

/**
 * Per section: `view` = roles that see the card, `edit` = roles that may
 * change it. "*" means every signed-in role.
 *
 * - account: each person's own password.
 * - term: the active school year and semester. ICTU Director keeps the access
 *   it had before: its Settings page (/ictu-director/settings) renders this
 *   same component.
 * - offices, positions: the University Officials directory. The other roles
 *   that open the org-structure pages read it, without edit controls.
 * - signatories: the names printed on the GPB and the GAD-AR.
 * - activity: the signed-in person's own activity log, read only.
 */
export const SETTINGS_SECTIONS = {
  account: { view: "*", edit: "*" },
  term: { view: [...EDITORS, ROLE.ICTU], edit: [...EDITORS, ROLE.ICTU] },
  offices: { view: [...EDITORS, ROLE.COORDINATOR, ROLE.PLANNING], edit: EDITORS },
  positions: { view: [...EDITORS, ROLE.COORDINATOR, ROLE.PLANNING], edit: EDITORS },
  signatories: { view: EDITORS, edit: EDITORS },
  activity: { view: "*", edit: [] },
};

const allows = (list, role) =>
  list === "*" ? Boolean(normalizeSettingsRole(role)) : list.includes(normalizeSettingsRole(role));

/** Whether `role` sees the section `key`. */
export const canViewSettingsSection = (role, key) =>
  Boolean(SETTINGS_SECTIONS[key]) && allows(SETTINGS_SECTIONS[key].view, role);

/** Whether `role` may change the section `key`. */
export const canEditSettingsSection = (role, key) =>
  Boolean(SETTINGS_SECTIONS[key]) && allows(SETTINGS_SECTIONS[key].edit, role);

/** The roles that may change `key` (for the write routes). */
export const settingsEditRoles = (key) => {
  const edit = SETTINGS_SECTIONS[key]?.edit;
  return Array.isArray(edit) ? [...edit] : [];
};
