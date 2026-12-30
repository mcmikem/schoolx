"use client";

import { useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/Toast";
import MaterialIcon from "@/components/MaterialIcon";
import { Button } from "@/components/ui";
import { saveSchoolSetting } from "@/lib/school-settings";
import { getErrorMessage } from "@/lib/validation";
import {
  ALL_EXTRAS,
  REPORT_TEMPLATES_KEY,
  TEMPLATE_EXTRAS,
  TEMPLATE_MARKS,
  type ReportTemplate,
} from "@/lib/report-templates";
import type { GradeBasisType } from "@/lib/uganda-report";

/** Common Ugandan report structures, as a starting point to edit. */
const PRESETS: Array<{ name: string; marks: GradeBasisType[] }> = [
  { name: "BOT, Mid-term and End of term", marks: ["bot", "mid_term", "eot"] },
  { name: "BOT and Mid-term report", marks: ["bot", "mid_term"] },
  { name: "Holiday package report", marks: ["holiday_package"] },
  { name: "End of term report", marks: ["eot"] },
];

const newId = () => `report-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`;

export default function ReportTemplatesCard({
  templates,
  onSaved,
}: {
  templates: ReportTemplate[];
  onSaved: (next: ReportTemplate[]) => void;
}) {
  const { school, isDemo } = useAuth();
  const toast = useToast();
  const [draft, setDraft] = useState<ReportTemplate | null>(null);
  const [saving, setSaving] = useState(false);

  const persist = async (next: ReportTemplate[]) => {
    if (!school?.id) return;
    setSaving(true);
    try {
      if (!isDemo) await saveSchoolSetting(school.id, REPORT_TEMPLATES_KEY, next);
      onSaved(next);
      setDraft(null);
      toast.success("Report layouts saved");
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not save the report layout"));
    } finally {
      setSaving(false);
    }
  };

  const save = () => {
    if (!draft) return;
    if (!draft.name.trim()) return toast.error("Give this report a name");
    if (draft.marks.length === 0) return toast.error("Choose at least one assessment");
    const clean = { ...draft, name: draft.name.trim() };
    const exists = templates.some((item) => item.id === clean.id);
    void persist(exists ? templates.map((item) => (item.id === clean.id ? clean : item)) : [...templates, clean]);
  };

  const move = (index: number, step: -1 | 1) => {
    if (!draft) return;
    const target = index + step;
    if (target < 0 || target >= draft.marks.length) return;
    const marks = [...draft.marks];
    [marks[index], marks[target]] = [marks[target], marks[index]];
    setDraft({ ...draft, marks });
  };

  const labelFor = (key: GradeBasisType) => TEMPLATE_MARKS.find((mark) => mark.key === key)?.label ?? key;
  const chip = "rounded-lg border border-[var(--border)] px-3 py-2 text-sm text-[var(--t1)]";

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-container-low)] p-4">
      <p className="text-sm font-semibold text-[var(--t1)]">Your report layouts</p>
      <p className="text-xs text-[var(--t3)]">
        Set up each report your school issues: which assessments it shows, their order, and what else is printed.
      </p>

      <ul className="mt-3 space-y-2">
        {templates.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-2">
            <span className="min-w-40 flex-1 text-sm text-[var(--t1)]">
              <strong>{item.name}</strong> · {item.marks.map(labelFor).join(", ")}
            </span>
            <Button variant="secondary" size="sm" onClick={() => setDraft(item)}>
              Edit
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={saving}
              onClick={() => void persist(templates.filter((other) => other.id !== item.id))}
            >
              Remove
            </Button>
          </li>
        ))}
      </ul>

      {!draft && (
        <div className="mt-3 flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              className={chip}
              onClick={() => setDraft({ id: newId(), ...preset, extras: [...ALL_EXTRAS] })}
            >
              + {preset.name}
            </button>
          ))}
        </div>
      )}

      {draft && (
        <div className="mt-4 space-y-4 border-t border-[var(--border)] pt-4">
          <label className="block text-sm font-medium text-[var(--t1)]">
            Report name (printed on the card)
            <input
              value={draft.name}
              maxLength={60}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
            />
          </label>
          <fieldset>
            <legend className="text-sm font-medium text-[var(--t1)]">Assessments shown</legend>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              {TEMPLATE_MARKS.map((mark) => (
                <label key={mark.key} className="inline-flex items-center gap-2 text-sm text-[var(--t1)]">
                  <input
                    type="checkbox"
                    checked={draft.marks.includes(mark.key)}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        marks: event.target.checked
                          ? [...draft.marks, mark.key]
                          : draft.marks.filter((key) => key !== mark.key),
                      })
                    }
                  />
                  {mark.label} <span className="text-xs text-[var(--t3)]">{mark.hint}</span>
                </label>
              ))}
            </div>
            <ol className="mt-3 flex flex-wrap gap-2">
              {draft.marks.map((key, index) => (
                <li key={key} className={`${chip} inline-flex items-center gap-1`}>
                  <button type="button" aria-label={`Move ${labelFor(key)} left`} onClick={() => move(index, -1)}>
                    <MaterialIcon icon="chevron_left" />
                  </button>
                  {labelFor(key)}
                  <button type="button" aria-label={`Move ${labelFor(key)} right`} onClick={() => move(index, 1)}>
                    <MaterialIcon icon="chevron_right" />
                  </button>
                </li>
              ))}
            </ol>
          </fieldset>
          <fieldset>
            <legend className="text-sm font-medium text-[var(--t1)]">Also print</legend>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              {TEMPLATE_EXTRAS.map((extra) => (
                <label key={extra.key} className="inline-flex items-center gap-2 text-sm text-[var(--t1)]">
                  <input
                    type="checkbox"
                    checked={draft.extras.includes(extra.key)}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        extras: event.target.checked
                          ? [...draft.extras, extra.key]
                          : draft.extras.filter((key) => key !== extra.key),
                      })
                    }
                  />
                  {extra.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex gap-2">
            <Button onClick={save} disabled={saving}>
              Save layout
            </Button>
            <Button variant="secondary" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
