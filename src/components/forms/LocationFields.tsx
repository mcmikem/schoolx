"use client";

import { useState } from "react";
import { Input, Select } from "@/components/ui";
import { useUgandaAreas } from "@/lib/uganda-geo";

export interface LocationValue {
  district: string;
  subcounty: string;
  parish: string;
  village: string;
}

type Level = keyof LocationValue;

const OTHER = "__other__";

const LABELS: Record<Level, string> = {
  district: "District",
  subcounty: "Sub-county / Division",
  parish: "Parish / Ward",
  village: "Village / Zone",
};

const BELOW: Record<Level, Level[]> = {
  district: ["subcounty", "parish", "village"],
  subcounty: ["parish", "village"],
  parish: ["village"],
  village: [],
};

/**
 * District down to village, picked from the national list so schools spell
 * places the same way. Anything missing from the list can still be typed.
 */
export default function LocationFields({
  value,
  onChange,
  errors = {},
  required = [],
}: {
  value: LocationValue;
  onChange: (patch: Partial<LocationValue>) => void;
  errors?: Partial<Record<Level, string>>;
  required?: Level[];
}) {
  const { districts, tree, failed } = useUgandaAreas(value.district);
  const [typing, setTyping] = useState<Partial<Record<Level, boolean>>>({});

  const parishes = tree?.[value.subcounty];
  const options: Record<Level, string[] | null> = {
    district: districts.length ? districts : null,
    subcounty: tree ? Object.keys(tree) : null,
    parish: parishes ? Object.keys(parishes) : null,
    village: parishes?.[value.parish] ?? null,
  };

  const set = (level: Level, next: string) => {
    if (next === value[level]) return;
    const patch: Partial<LocationValue> = { [level]: next };
    for (const lower of BELOW[level]) patch[lower] = "";
    onChange(patch);
  };

  const field = (level: Level, parent?: Level) => {
    const list = options[level];
    const current = value[level];
    const label = `${LABELS[level]}${required.includes(level) ? "" : " (optional)"}`;
    const above = parent ? options[parent] : null;
    const parentUnlisted = Boolean(parent && value[parent] && above && !above.includes(value[parent]));
    // Typed when asked to, when the list could not be had, or when what is
    // already saved is not in it -- a saved value is never silently dropped.
    const typed =
      typing[level] ||
      (failed && !list) ||
      parentUnlisted ||
      (list !== null && current !== "" && !list.includes(current));

    if (typed) {
      return (
        <div>
          <Input
            label={label}
            value={current}
            onChange={(e) => onChange({ [level]: e.target.value })}
            error={errors[level]}
            required={required.includes(level)}
          />
          {list && (
            <button
              type="button"
              className="mt-1 text-xs font-semibold text-[var(--primary)] underline"
              onClick={() => {
                setTyping((t) => ({ ...t, [level]: false }));
                set(level, "");
              }}
            >
              Choose from the list
            </button>
          )}
        </div>
      );
    }

    const waiting = Boolean(parent && !value[parent]);
    const shown = list ?? (current ? [current] : []);
    return (
      <Select
        label={label}
        value={current}
        disabled={waiting}
        error={errors[level]}
        required={required.includes(level)}
        options={[
          { value: "", label: waiting ? `Choose ${LABELS[parent!].toLowerCase()} first` : "Choose" },
          ...shown.map((name) => ({ value: name, label: name })),
          ...(waiting ? [] : [{ value: OTHER, label: "Not listed, type it" }]),
        ]}
        onChange={(e) => {
          if (e.target.value === OTHER) {
            setTyping((t) => ({ ...t, [level]: true }));
            set(level, "");
          } else set(level, e.target.value);
        }}
      />
    );
  };

  return (
    <div className="space-y-4">
      {field("district")}
      {field("subcounty", "district")}
      {field("parish", "subcounty")}
      {field("village", "parish")}
    </div>
  );
}
