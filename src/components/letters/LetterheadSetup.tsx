"use client";

import { useState } from "react";
import { useToast } from "@/components/Toast";
import { Button, Modal, ModalFooter } from "@/components/ui/index";
import { MAX_TOP_MM, MIN_TOP_MM, normalizeLetterhead, type LetterheadSettings } from "@/lib/letters/letterhead";
import { logger } from "@/lib/logger";

export interface LetterheadValues {
  settings: LetterheadSettings;
  motto: string;
  address: string;
}

interface Props {
  initial: LetterheadValues;
  onClose: () => void;
  /** Rejects if nothing was stored. */
  onSave: (values: LetterheadValues) => Promise<void>;
}

const fieldClass =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-base text-[var(--t1)] sm:text-sm";
const labelClass = "mb-1 block text-sm font-semibold text-[var(--t2)]";

export function LetterheadSetup({ initial, onClose, onSave }: Props) {
  const toast = useToast();
  const [settings, setSettings] = useState(initial.settings);
  const [topMargin, setTopMargin] = useState(String(initial.settings.topMarginMm));
  const [motto, setMotto] = useState(initial.motto);
  const [address, setAddress] = useState(initial.address);
  const [saving, setSaving] = useState(false);
  const preprinted = settings.mode === "preprinted";

  const save = async () => {
    setSaving(true);
    try {
      await onSave({
        settings: normalizeLetterhead({ ...settings, topMarginMm: topMargin }),
        motto: motto.trim(),
        address: address.trim(),
      });
      onClose();
    } catch (error) {
      logger.error("Letterhead save failed:", error);
      toast.error("The letterhead was not saved. Only a head teacher or school admin account can change it.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Letterhead">
      <div className="space-y-4">
        <label className="block">
          <span className={labelClass}>Paper you print on</span>
          <select
            className={fieldClass}
            value={settings.mode}
            onChange={(e) =>
              setSettings({
                ...settings,
                mode: e.target.value as LetterheadSettings["mode"],
              })
            }
          >
            <option value="app">Plain paper: add our letterhead</option>
            <option value="preprinted">Paper with the letterhead already printed</option>
          </select>
        </label>

        {preprinted ? (
          <label className="block">
            <span className={labelClass}>Space to leave at the top (mm)</span>
            <input
              type="number"
              inputMode="numeric"
              min={MIN_TOP_MM}
              max={MAX_TOP_MM}
              className={fieldClass}
              value={topMargin}
              onChange={(e) => setTopMargin(e.target.value)}
            />
            <span className="mt-1 block text-xs text-[var(--t3)]">
              Measure from the top edge of the paper to just below the printed letterhead.
            </span>
          </label>
        ) : (
          <>
            <label className="block">
              <span className={labelClass}>Address</span>
              <input
                className={fieldClass}
                value={address}
                placeholder="P.O. Box 120, Masaka"
                onChange={(e) => setAddress(e.target.value)}
              />
            </label>
            <label className="block">
              <span className={labelClass}>Motto</span>
              <input className={fieldClass} value={motto} onChange={(e) => setMotto(e.target.value)} />
            </label>
            <label className="flex min-h-11 items-center gap-3 text-sm text-[var(--t1)]">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={settings.showMotto}
                onChange={(e) => setSettings({ ...settings, showMotto: e.target.checked })}
              />
              Show the motto on letters
            </label>
            <label className="block">
              <span className={labelClass}>Extra line (optional)</span>
              <input
                className={fieldClass}
                value={settings.extraLine}
                maxLength={120}
                placeholder="Registration number"
                onChange={(e) => setSettings({ ...settings, extraLine: e.target.value })}
              />
            </label>
          </>
        )}
      </div>
      <ModalFooter>
        <Button variant="ghost" type="button" onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" onClick={save} loading={saving}>
          Save letterhead
        </Button>
      </ModalFooter>
    </Modal>
  );
}
