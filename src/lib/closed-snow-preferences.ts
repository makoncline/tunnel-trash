const cameraModes = ["morning", "now"] as const;
const passFilters = ["all", "epic", "ikon", "independent"] as const;
const sortOptions = ["fresh", "week", "base", "drive"] as const;
const gaugeModes = ["back", "diagonal", "off"] as const;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const resortIdPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type CameraMode = (typeof cameraModes)[number];
export type ResortFilters = {
  pass: (typeof passFilters)[number];
  openOnly: boolean;
  newSnowOnly: boolean;
  sortBy: (typeof sortOptions)[number];
};
export type Preferences = {
  filters: ResortFilters;
  gauges: (typeof gaugeModes)[number];
  pinned: string[];
  mode?: CameraMode;
  modeDate?: string;
};

export const defaultPreferences: Preferences = {
  filters: {
    pass: "all",
    openOnly: false,
    newSnowOnly: false,
    sortBy: "fresh",
  },
  gauges: "back",
  pinned: [],
};

function option<T extends string>(choices: readonly T[], value: unknown) {
  return choices.find((choice) => choice === value);
}

function hasOnlyKeys(
  value: unknown,
  keys: readonly string[],
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) => keys.includes(key))
  );
}

function validPins(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= 20 &&
    value.every(
      (id) => typeof id === "string" && id.length >= 1 && id.length <= 40,
    )
  );
}

export function parsePreferences(raw: string | null): Preferences {
  if (raw === null) return defaultPreferences;
  try {
    const saved: unknown = JSON.parse(raw);
    if (
      !hasOnlyKeys(saved, ["filters", "gauges", "pinned", "mode", "modeDate"])
    ) {
      return defaultPreferences;
    }
    const { filters, pinned = [], modeDate } = saved;
    if (!hasOnlyKeys(filters, ["pass", "openOnly", "newSnowOnly", "sortBy"])) {
      return defaultPreferences;
    }
    const { openOnly, newSnowOnly } = filters;
    const pass = option(passFilters, filters.pass);
    const sortBy = option(sortOptions, filters.sortBy);
    const gauges = option(gaugeModes, saved.gauges);
    if (
      !pass ||
      !sortBy ||
      !gauges ||
      !validPins(pinned) ||
      typeof openOnly !== "boolean" ||
      typeof newSnowOnly !== "boolean"
    ) {
      return defaultPreferences;
    }
    return {
      filters: { pass, openOnly, newSnowOnly, sortBy },
      gauges,
      pinned,
      ...("mode" in saved ? { mode: option(cameraModes, saved.mode) } : {}),
      ...("modeDate" in saved
        ? {
            modeDate:
              typeof modeDate === "string" && datePattern.test(modeDate)
                ? modeDate
                : undefined,
          }
        : {}),
    };
  } catch {
    return defaultPreferences;
  }
}

function resortFromUrl(url: URL) {
  const resort = url.searchParams.get("resort");
  if (resort && resortIdPattern.test(resort)) return resort;
  try {
    const hash = decodeURIComponent(url.hash.slice(1));
    return resortIdPattern.test(hash) ? hash : null;
  } catch {
    return null;
  }
}

export function initialPreferences(
  saved: Preferences,
  url: URL,
  today: string,
) {
  const params = url.searchParams;
  const savedMode = saved.modeDate === today ? saved.mode : undefined;
  return {
    mode: option(cameraModes, params.get("mode")) ?? savedMode ?? "morning",
    filters: {
      pass: option(passFilters, params.get("pass")) ?? saved.filters.pass,
      sortBy: option(sortOptions, params.get("sort")) ?? saved.filters.sortBy,
      openOnly: params.get("open") === "1" || saved.filters.openOnly,
      newSnowOnly: params.get("new") === "1" || params.get("snow") === "1" || saved.filters.newSnowOnly,
    },
    resortId: resortFromUrl(url),
  };
}
