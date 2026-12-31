"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { useToast } from "@/components/Toast";
import { LetterheadSetup, type LetterheadValues } from "@/components/letters/LetterheadSetup";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/index";
import { PageHeader } from "@/components/ui/PageHeader";
import LoadingState from "@/components/ui/LoadingState";
import { useAuth } from "@/lib/auth-context";
import { getKampalaDate } from "@/lib/kampala-date";
import { canUseSignature, canWriteLetters, signatureFor } from "@/lib/letters/access";
import {
  DEFAULT_LETTERHEAD,
  LETTERHEAD_KEY,
  normalizeLetterhead,
  type LetterheadSettings,
} from "@/lib/letters/letterhead";
import { findBlanks } from "@/lib/letters/markup";
import {
  effectiveLayout,
  fitsHalfPage,
  letterPreviewDocument,
  letterStyles,
  renderLetter,
  type LetterContent,
  type LetterLayout,
} from "@/lib/letters/render";
import { LETTER_TEMPLATES, type LetterTemplate } from "@/lib/letters/templates";
import { printDocument } from "@/lib/print-window";
import { loadSchoolSetting, saveSchoolSetting } from "@/lib/school-settings";
import { supabase } from "@/lib/supabase";

/** A4 at CSS pixels (96 per inch). */
const PAGE_WIDTH = 794;
const PAGE_HEIGHT = 1123;

const TABLE_SKELETON = "| **Item** | **Quantity** |\n| [item] | [quantity] |";

function fromTemplate(template: LetterTemplate) {
  return {
    recipient: template.recipient,
    title: template.title,
    body: template.body,
  };
}

function LetterPreview({ html }: { html: string }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState(PAGE_HEIGHT);

  useEffect(() => {
    const element = frameRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setScale(Math.min(1, entry.contentRect.width / PAGE_WIDTH)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={frameRef} className="w-full">
      <div
        className="mx-auto overflow-hidden rounded-lg border border-[var(--border)] bg-white shadow-sm"
        style={{ width: PAGE_WIDTH * scale, height: height * scale }}
      >
        {/* No allow-scripts: the frame can show the letter and nothing else. */}
        <iframe
          title="Letter preview"
          sandbox="allow-same-origin"
          srcDoc={html}
          onLoad={(event) => {
            const body = event.currentTarget.contentDocument?.body;
            if (body) setHeight(Math.max(PAGE_HEIGHT, body.scrollHeight));
          }}
          style={{
            width: PAGE_WIDTH,
            height,
            border: 0,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
          }}
        />
      </div>
    </div>
  );
}

/** Lays the two-up letter out off screen to see whether one copy fits its half. */
function HalfPageCheck({ html, onResult }: { html: string; onResult: (fits: boolean) => void }) {
  return (
    <iframe
      title="Half page check"
      aria-hidden="true"
      tabIndex={-1}
      sandbox="allow-same-origin"
      srcDoc={html}
      onLoad={(event) => {
        // Load waits for the logo and signature, so the height is the real one.
        const copy = event.currentTarget.contentDocument?.querySelector<HTMLElement>(".copy .letter");
        if (copy) onResult(fitsHalfPage(copy.offsetHeight));
      }}
      style={{
        position: "fixed",
        left: -10000,
        top: 0,
        width: PAGE_WIDTH,
        height: PAGE_HEIGHT,
        border: 0,
      }}
    />
  );
}

function LetterEditor() {
  const { user, school, isDemo, refreshSchool } = useAuth();
  const toast = useToast();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [templateKey, setTemplateKey] = useState(LETTER_TEMPLATES[0].key);
  const [pendingTemplate, setPendingTemplate] = useState<LetterTemplate | null>(null);
  const [letter, setLetter] = useState<LetterContent>(() => ({
    ...fromTemplate(LETTER_TEMPLATES[0]),
    date: getKampalaDate(),
    signatoryName: user?.role === "headmaster" ? user.full_name || "" : "",
    signatoryTitle: "Head Teacher",
  }));
  const [printSignature, setPrintSignature] = useState(false);
  const maySign = canUseSignature(user);
  const signatureUrl = signatureFor(user, school, printSignature);
  const signed = useMemo(() => ({ ...letter, signatureUrl }), [letter, signatureUrl]);

  const [letterhead, setLetterhead] = useState<LetterheadSettings>(DEFAULT_LETTERHEAD);
  const [settingUp, setSettingUp] = useState(false);
  const [layout, setLayout] = useState<LetterLayout>("full");
  const [tooLong, setTooLong] = useState(false);
  // The demo has no database, so its letterhead edits live on this screen only.
  const [demoText, setDemoText] = useState<{
    motto: string;
    address: string;
  } | null>(null);
  const schoolId = school?.id;
  const head = useMemo(() => (school && demoText ? { ...school, ...demoText } : school), [school, demoText]);

  useEffect(() => {
    if (!schoolId || isDemo) return;
    let cancelled = false;
    loadSchoolSetting<unknown>(schoolId, LETTERHEAD_KEY, null).then((stored) => {
      if (!cancelled) setLetterhead(normalizeLetterhead(stored));
    });
    return () => {
      cancelled = true;
    };
  }, [schoolId, isDemo]);

  const wanted = effectiveLayout({ letterhead, layout });
  const options = useMemo(
    () => ({
      letterhead,
      layout: wanted === "two_up" && !tooLong ? ("two_up" as const) : ("full" as const),
    }),
    [letterhead, wanted, tooLong],
  );
  const checkHtml = useMemo(
    () => (head && wanted === "two_up" ? letterPreviewDocument(head, signed, { letterhead, layout: "two_up" }) : ""),
    [head, signed, letterhead, wanted],
  );

  const template = LETTER_TEMPLATES.find((item) => item.key === templateKey) ?? LETTER_TEMPLATES[0];
  const edited =
    letter.recipient !== template.recipient || letter.title !== template.title || letter.body !== template.body;

  // Nothing is saved yet, so warn before a reload or tab close loses the text.
  useEffect(() => {
    if (!edited) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [edited]);

  const update = (field: keyof LetterContent, value: string) =>
    setLetter((current) => ({ ...current, [field]: value }));

  const applyTemplate = useCallback((next: LetterTemplate) => {
    setTemplateKey(next.key);
    setLetter((current) => ({ ...current, ...fromTemplate(next) }));
  }, []);

  const chooseTemplate = (key: string) => {
    const next = LETTER_TEMPLATES.find((item) => item.key === key);
    if (!next) return;
    if (edited) setPendingTemplate(next);
    else applyTemplate(next);
  };

  /** Replace the selected text in the body and leave the cursor on the result. */
  const insert = (change: (selected: string) => string, ownLine: boolean) => {
    const field = bodyRef.current;
    if (!field) return;
    const { selectionStart, selectionEnd, value } = field;
    let start = selectionStart;
    let end = selectionEnd;
    if (ownLine) {
      // Bullets and tables work on whole lines.
      start = value.lastIndexOf("\n", start - 1) + 1;
      const lineEnd = value.indexOf("\n", end);
      end = lineEnd === -1 ? value.length : lineEnd;
    }
    const replacement = change(value.slice(start, end));
    update("body", value.slice(0, start) + replacement + value.slice(end));
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start, start + replacement.length);
    });
  };

  const bold = () => insert((selected) => `**${selected.trim() || "bold words"}**`, false);
  const bullets = () =>
    insert(
      (selected) =>
        selected
          .split("\n")
          .map((line) => `- ${line.replace(/^-\s+/, "")}`)
          .join("\n"),
      true,
    );
  const table = () => insert((selected) => (selected ? `${selected}\n\n${TABLE_SKELETON}` : TABLE_SKELETON), true);

  const blanks = useMemo(
    () => findBlanks([letter.recipient, letter.title, letter.body, letter.signatoryName].join("\n")),
    [letter],
  );
  const previewHtml = useMemo(
    () => (head ? letterPreviewDocument(head, signed, options) : ""),
    [head, signed, options],
  );

  if (!school || !head) return <LoadingState />;

  const saveLetterhead = async (values: LetterheadValues) => {
    const text = { motto: values.motto, address: values.address };
    if (isDemo) {
      setDemoText(text);
    } else {
      if (text.motto !== (school.motto ?? "") || text.address !== (school.address ?? "")) {
        // Row security refuses silently, so ask for the row back.
        const { data, error } = await supabase.from("schools").update(text).eq("id", school.id).select("id");
        if (error) throw error;
        if (!data?.length) throw new Error("School details were not updated");
        await refreshSchool();
      }
      await saveSchoolSetting(school.id, LETTERHEAD_KEY, values.settings);
    }
    setLetterhead(values.settings);
    toast.success("Letterhead saved");
  };

  const print = () => {
    const opened = printDocument(letter.title.trim() || "Letter", renderLetter(head, signed, options), {
      styles: letterStyles(head.primary_color, options),
    });
    if (!opened) toast.error("The print window was blocked. Allow pop-ups for this site, then try again.");
  };

  const fieldClass =
    "w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-base text-[var(--t1)] sm:text-sm";
  const labelClass = "mb-1 block text-sm font-semibold text-[var(--t2)]";

  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">
      <PageHeader
        title="Letters"
        subtitle="Write a letter or circular on the school letterhead, then print it or save it as a PDF. Letters are not saved yet."
        actions={
          <>
            {maySign && (
              <Button variant="outline" onClick={() => setSettingUp(true)}>
                Letterhead
              </Button>
            )}
            <Button onClick={print} disabled={!letter.body.trim()}>
              Print / Save as PDF
            </Button>
          </>
        }
      />

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Card>
          <CardBody className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label>
                <span className={labelClass}>Template</span>
                <select className={fieldClass} value={templateKey} onChange={(e) => chooseTemplate(e.target.value)}>
                  {LETTER_TEMPLATES.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className={labelClass}>Date</span>
                <input
                  type="date"
                  className={fieldClass}
                  value={letter.date}
                  onChange={(e) => update("date", e.target.value)}
                />
              </label>
            </div>

            <label className="block">
              <span className={labelClass}>Addressed to</span>
              <textarea
                rows={2}
                className={fieldClass}
                value={letter.recipient}
                onChange={(e) => update("recipient", e.target.value)}
              />
            </label>
            <label className="block">
              <span className={labelClass}>Heading</span>
              <input className={fieldClass} value={letter.title} onChange={(e) => update("title", e.target.value)} />
            </label>

            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="letter-body" className="text-sm font-semibold text-[var(--t2)]">
                  Letter
                </label>
                <div className="flex gap-2" role="group" aria-label="Formatting">
                  <Button variant="outline" size="sm" type="button" onClick={bold}>
                    Bold
                  </Button>
                  <Button variant="outline" size="sm" type="button" onClick={bullets}>
                    Bullets
                  </Button>
                  <Button variant="outline" size="sm" type="button" onClick={table}>
                    Table
                  </Button>
                </div>
              </div>
              <textarea
                id="letter-body"
                ref={bodyRef}
                rows={18}
                className={`${fieldClass} leading-relaxed`}
                value={letter.body}
                onChange={(e) => update("body", e.target.value)}
              />
              <p className="mt-1 text-xs text-[var(--t3)]">
                Leave an empty line between paragraphs. The signature line is added below the letter.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label>
                <span className={labelClass}>Name of signer</span>
                <input
                  className={fieldClass}
                  value={letter.signatoryName}
                  onChange={(e) => update("signatoryName", e.target.value)}
                />
              </label>
              <label>
                <span className={labelClass}>Title of signer</span>
                <input
                  className={fieldClass}
                  value={letter.signatoryTitle}
                  onChange={(e) => update("signatoryTitle", e.target.value)}
                />
              </label>
            </div>

            {letterhead.mode === "app" && (
              <label className="block">
                <span className={labelClass}>Copies on each sheet</span>
                <select
                  className={fieldClass}
                  value={layout}
                  onChange={(e) => setLayout(e.target.value as LetterLayout)}
                >
                  <option value="full">One, on a full page</option>
                  <option value="two_up">Two, to cut apart (short letters)</option>
                </select>
              </label>
            )}

            {maySign &&
              (school.signature_headteacher_url ? (
                <label className="flex min-h-11 items-center gap-3 text-sm text-[var(--t1)]">
                  <input
                    type="checkbox"
                    className="h-5 w-5"
                    checked={printSignature}
                    onChange={(e) => setPrintSignature(e.target.checked)}
                  />
                  Print the head teacher&apos;s signature
                </label>
              ) : (
                <p className="text-sm text-[var(--t3)]">
                  To print the head teacher&apos;s signature, upload it in Settings. Until then, sign by hand.
                </p>
              ))}
          </CardBody>
        </Card>

        <div className="min-w-0 space-y-3 xl:sticky xl:top-4">
          {blanks.length > 0 && (
            <p role="status" className="rounded-xl bg-[var(--amber-soft)] px-3 py-2 text-sm text-[var(--amber-ink)]">
              Still to fill in: {blanks.join(", ")}
            </p>
          )}
          {wanted === "two_up" && tooLong && (
            <p role="status" className="rounded-xl bg-[var(--amber-soft)] px-3 py-2 text-sm text-[var(--amber-ink)]">
              This letter is too long for half a page, so it will print on a full page.
            </p>
          )}
          {letterhead.mode === "preprinted" && (
            <p className="text-sm text-[var(--t3)]">
              The blank space at the top is for your printed letterhead. Put that paper in the printer.
            </p>
          )}
          <LetterPreview html={previewHtml} />
          {checkHtml && <HalfPageCheck html={checkHtml} onResult={(fits) => setTooLong(!fits)} />}
        </div>
      </div>

      {settingUp && (
        <LetterheadSetup
          initial={{
            settings: letterhead,
            motto: head.motto ?? "",
            address: head.address ?? "",
          }}
          onClose={() => setSettingUp(false)}
          onSave={saveLetterhead}
        />
      )}

      <ConfirmDialog
        isOpen={!!pendingTemplate}
        onClose={() => setPendingTemplate(null)}
        onConfirm={() => {
          if (pendingTemplate) applyTemplate(pendingTemplate);
          setPendingTemplate(null);
        }}
        title="Change template?"
        message="The words you have typed will be replaced and cannot be brought back."
        confirmLabel="Replace"
        variant="warning"
      />
    </div>
  );
}

export default function LettersPage() {
  const { user } = useAuth();

  return (
    <PageErrorBoundary>
      {!user ? (
        <LoadingState />
      ) : canWriteLetters(user) ? (
        <LetterEditor />
      ) : (
        <EmptyState
          icon="lock"
          title="Letters are written by the school office"
          description="Only the head teacher, school admin, secretary or Dean of Studies can write letters on the school letterhead."
        />
      )}
    </PageErrorBoundary>
  );
}
