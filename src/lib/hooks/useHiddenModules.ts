"use client";

import { useCallback, useEffect, useState } from "react";
import { loadSchoolSetting, saveSchoolSetting } from "@/lib/school-settings";

const KEY = "hidden_modules";
const CHANGED = "skoolmate:hidden-modules";

/** Areas this school has chosen not to see in the menu. It tidies the menu; it is not access control. */
export function useHiddenModules(schoolId?: string) {
  const [hidden, setHidden] = useState<string[]>([]);

  useEffect(() => {
    if (!schoolId) return;
    let cancelled = false;
    const load = () =>
      loadSchoolSetting<string[]>(schoolId, KEY, [])
        .then((value) => !cancelled && setHidden(Array.isArray(value) ? value : []))
        .catch(() => undefined);
    void load();
    window.addEventListener(CHANGED, load);
    return () => {
      cancelled = true;
      window.removeEventListener(CHANGED, load);
    };
  }, [schoolId]);

  const save = useCallback(
    async (next: string[]) => {
      if (!schoolId) return;
      await saveSchoolSetting(schoolId, KEY, next);
      setHidden(next);
      window.dispatchEvent(new Event(CHANGED));
    },
    [schoolId],
  );

  return { hidden, save };
}
