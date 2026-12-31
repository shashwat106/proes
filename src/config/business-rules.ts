// The firm's working rules that are numbers. The database enforces the ones marked (db) as well;
// if you change one of those, change the matching migration too.

// A closed project moves to the Archive this long after it closed (db: is_archived).
export const ARCHIVE_AFTER_YEARS = 1;

// Largest Excel import in one go (db: import_projects, import_subprojects, import_groups).
export const IMPORT_LIMITS = { groups: 1000, projects: 500, subprojects: 2000 } as const;

// Signed out after this long with no activity, unless the admin set another value (app_settings).
export const DEFAULT_IDLE_LOGOUT_MINUTES = 30;

// Work due further ahead than this waits behind "Show N more", so lists stay short.
export const LATER_AFTER_DAYS = 30;
// A due date this close carries its weekday ("Fri 18 Dec").
export const WEEKDAY_WITHIN_DAYS = 12;

// Overview: filings due within this many days, and renewals within this many days.
export const OVERVIEW_WINDOWS = { filingsSoonDays: 7, renewalsDays: 60 } as const;

// Activity log page: the latest changes shown.
export const LOG_PAGE_LIMIT = 500;

// Search at the top of the Teams page: most results of each kind.
export const SEARCH_LIMITS = { projects: 6, subprojects: 10, minLength: 2, maxLength: 60 } as const;

// Teams shown side by side on the Teams page.
export const MAX_TEAMS_SHOWN = 3;

// How long a link to a proof file works (seconds).
export const FILE_LINK_SECONDS = 300;

// Largest proof file (the storage bucket refuses bigger ones too).
export const MAX_FILE_MB = 25;
// How many files the browser sends at the same time when several are attached.
export const FILES_AT_ONCE = 6;

// (db) Bug reports: screenshots each, the size of one, and letters of text.
export const FEEDBACK_LIMITS = { files: 5, fileMb: 5, letters: 4000 } as const;

// (db) A reviewer sending work back must give a reason at least this long (review P1-14; "AVG" was accepted before).
export const SEND_BACK_MIN_CHARS = 15;

// Long lists (Projects, the Overview lists) show this many rows per page, with Previous / Next below.
export const LIST_PAGE_SIZE = 100;
