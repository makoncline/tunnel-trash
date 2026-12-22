const cameraModes = ["morning", "now"] as const;
export const passOptions = ["epic", "ikon", "independent"] as const;
const legacyPassFilters = ["all", ...passOptions] as const;
const sortOptions = ["fresh", "week", "base", "drive"] as const;
const gaugeModes = ["back", "diagonal", "off"] as const;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const resortIdPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type CameraMode = (typeof cameraModes)[number];
export type PassOption = (typeof passOptions)[number];
export type ResortFilters = {
  passes: PassOption[];
  showFar: boolean;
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
    passes: [...passOptions],
    showFar: false,
    newSnowOnly: false,
    sortBy: "fresh",
  },
  gauges: "back",
  pinned: [],
};

function option<T extends string>(choices: readonly T[], value: unknown) {
  return choices.find((choice) => choice === value);
}

export function normalizePasses(passes: readonly PassOption[]): PassOption[] {
  const selected = new Set(passes);
  return passOptions.filter((pass) => selected.has(pass));
}

export function togglePassFilter(
  current: readonly PassOption[],
  pass: PassOption,
): PassOption[] {
  if (current.includes(pass)) {
    return current.filter((item) => item !== pass);
  }
  return normalizePasses([...current, pass]);
}

function parseSavedPasses(
  filters: Record<string, unknown>,
): PassOption[] | undefined {
  const hasPass = "pass" in filters;
  const hasPasses = "passes" in filters;
  if (hasPass === hasPasses) return undefined;
  if (hasPass) {
    const legacy = option(legacyPassFilters, filters.pass);
    if (!legacy) return undefined;
    return legacy === "all" ? [...passOptions] : [legacy];
  }
  if (!Array.isArray(filters.passes)) return undefined;
  const parsed: PassOption[] = [];
  for (const item of filters.passes) {
    const valid = option(passOptions, item);
    if (!valid) return undefined;
    parsed.push(valid);
  }
  const normalized = normalizePasses(parsed);
  if (normalized.length === 0 && !("showFar" in filters)) {
    return [...passOptions];
  }
  return normalized;
}

function parsePassParam(value: string | null): PassOption[] | undefined {
  if (value === null) return undefined;
  if (value === "all") return [...passOptions];
  if (value === "none") return [];
  const parts = value.split(",");
  if (parts.length === 0) return undefined;
  const parsed: PassOption[] = [];
  for (const part of parts) {
    const valid = option(passOptions, part);
    if (!valid) return undefined;
    parsed.push(valid);
  }
  return normalizePasses(parsed);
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
    if (
      !hasOnlyKeys(filters, [
        "pass",
        "passes",
        "openOnly",
        "showFar",
        "newSnowOnly",
        "sortBy",
      ])
    ) {
      return defaultPreferences;
    }
    const { showFar = false, newSnowOnly } = filters;
    const passes = parseSavedPasses(filters);
    const sortBy = option(sortOptions, filters.sortBy);
    const gauges = option(gaugeModes, saved.gauges);
    if (
      !passes ||
      !sortBy ||
      !gauges ||
      !validPins(pinned) ||
      typeof showFar !== "boolean" ||
      typeof newSnowOnly !== "boolean"
    ) {
      return defaultPreferences;
    }
    return {
      filters: { passes, showFar, newSnowOnly, sortBy },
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
      passes: parsePassParam(params.get("pass")) ?? saved.filters.passes,
      sortBy: option(sortOptions, params.get("sort")) ?? saved.filters.sortBy,
      showFar: params.get("far") === "1" || saved.filters.showFar,
      newSnowOnly: params.get("new") === "1" || params.get("snow") === "1" || saved.filters.newSnowOnly,
    },
    resortId: resortFromUrl(url),
  };
}
