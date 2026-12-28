"use client";

import { useToast } from "@/components/Toast";
import { useAuth } from "@/lib/auth-context";
import { useHiddenModules } from "@/lib/hooks/useHiddenModules";
import { MODULE_CATALOG, MODULE_PACKS } from "@/lib/modules/catalog";

const AREAS = MODULE_PACKS.flatMap((pack) => pack.modules).map((key) => ({
  key,
  name: MODULE_CATALOG.find((m) => m.module_key === key)?.display_name ?? key,
}));

/** Lets a school drop areas it has no use for, such as dormitories in a day school. */
export default function HiddenAreas() {
  const { school } = useAuth();
  const toast = useToast();
  const { hidden, save } = useHiddenModules(school?.id);

  const toggle = async (key: string, show: boolean) => {
    try {
      await save(show ? hidden.filter((k) => k !== key) : [...hidden, key]);
    } catch {
      toast.error("Could not save. Only a school administrator can change this.");
    }
  };

  return (
    <fieldset>
      <legend className="font-semibold text-[var(--on-surface)]">What your school uses</legend>
      <p className="mb-2 text-sm text-[var(--t3)]">
        Untick what you have no use for and it leaves the menu. Nothing is deleted and the price does not change.
      </p>
      <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
        {AREAS.map(({ key, name }) => (
          <label key={key} className="flex min-h-[44px] items-center gap-3 text-sm text-[var(--t1)]">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={!hidden.includes(key)}
              onChange={(e) => void toggle(key, e.target.checked)}
            />
            {name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
