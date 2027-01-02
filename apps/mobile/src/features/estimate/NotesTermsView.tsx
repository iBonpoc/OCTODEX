import { GroupRow } from "@/ui/groupedList";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { component, space } from "@octo/design-tokens";
import type { Company, EstimateDoc } from "@/data/types";
import { useI18n } from "@/i18n";
import { DOC_LANG_LABEL, type DocLang } from "@/i18n/translate";
import { Button, TextField } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { Sheet } from "@/ui/overlays";
import { TitledCard } from "@/ui/titledCard";
import { StatusNote } from "@/ui/statusNote";
import { TERMS_MAX, cleanTerms } from "@/features/estimateTerms";
import { mentionsArbitration } from "@/features/termsArbitration";
import { termsFallbackToEnglish, termsShown, termsToWrite } from "./notesTerms";

/** «согласуйте с юристом» under a Terms text that speaks of arbitration (#1325: a warning only, nothing is blocked) */
export function ArbitrationWarn({ text, testID, short }: { text: string | undefined; testID?: string; short?: boolean }) {
  const { t } = useI18n();
  if (!mentionsArbitration(text)) return null;
  return (
    <View testID={testID}>
      <StatusNote tone="warn">{t(short ? "est.nt.arbShort" : "est.terms.arbitrationWarn")}</StatusNote>
    </View>
  );
}

/**
 * «Документ клиента» (#5571, the founder's prototype; DS §8.12): what the client reads besides the lines — the title, the drawing (`drawing`,
 * the module's choice), «Notes — заметка», «Terms — условия», till when it stands (`after`). Each row opens a small sheet with a field and
 * «Сохранить» and shows its text whole (the founder 31.12: «не хотел бы, чтобы они сокращались»), nothing — «Не заполнено». Terms: the language the client reads them in; an estimate made
 * before #1304 shows the company's default and gets its own text only once it is changed here. `noTerms` — a template
 * (it never carries Terms, spec 40 §7); `locked` — a signed estimate (read only).
 */
export function ClientDocument(p: {
  /** no title here (a template has its name at the top) */
  title?: { value: string; placeholder: string; onChange: (v: string) => void };
  drawing?: ReactNode;
  after?: ReactNode;
  doc: Pick<EstimateDoc, "note" | "terms">;
  company: Pick<Company, "estimate"> | null | undefined;
  lang: DocLang;
  onNote: (v: string) => void;
  onTerms: (v: string) => void;
  noTerms?: boolean;
  locked?: boolean;
  /** signed by the client (as /p/ and the card count it): an old one without its own text shows what was signed */
  signed?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState<null | "title" | "note" | "terms">(null);
  const [draft, setDraft] = useState("");
  const terms = termsShown(p.doc, p.company, p.lang, p.signed);
  const show = (which: "title" | "note" | "terms") => {
    if (p.locked) return;
    setDraft(which === "title" ? (p.title?.value ?? "") : which === "note" ? (p.doc.note ?? "") : terms.text);
    setOpen(which);
  };
  // every key goes into the estimate, as from a field of the page: the phone keeps it with the rest (#5571). Opened and closed — nothing is written, so a
  // version that came from another device meanwhile is not put back
  const type = (v: string) => {
    setDraft(v);
    if (open === "title") p.title?.onChange(v);
    else if (open === "note") p.onNote(v);
    else if (open === "terms") {
      // an old estimate keeps no key until its text is really changed (its client goes on reading the default)
      const own = termsToWrite(p.doc, terms.text, cleanTerms(v) ?? "");
      if (own !== null) p.onTerms(own);
    }
  };
  const done = () => {
    if (open === "title" && draft === p.title?.value && draft !== draft.trim()) p.title.onChange(draft.trim());
    setOpen(null);
  };
  const empty = t("est.nt.empty");
  const sheetTitle = t(open === "title" ? "proto.est.titleLabel" : open === "terms" ? "est.nt.terms" : "est.nt.notes");
  return (
    <View testID="est-notes-terms">
      <TitledCard list inset={component.listRow.inset} title={t("lk5571.doc")} testID="est-document">
        {p.title ? <GroupRow whole testID="ue-title" lead={{ icon: "doc" }} title={t("proto.est.titleLabel")} subtitle={p.title.value.trim() || empty} onPress={p.locked ? undefined : () => show("title")} /> : null}
        {p.drawing}
        <GroupRow whole testID="est-notes-row" lead={{ icon: "note" }} title={t("est.nt.notes")} subtitle={p.doc.note?.trim() || empty} onPress={p.locked ? undefined : () => show("note")} />
        {p.noTerms ? null : (
          <GroupRow whole testID="est-terms-row" lead={{ icon: "checklist" }} title={t("est.nt.terms")} subtitle={terms.text.trim() || empty} value={p.lang.toUpperCase()} valueTestID="est-terms-lang" valueMark onPress={p.locked ? undefined : () => show("terms")} />
        )}
        {p.after}
      </TitledCard>
      {p.noTerms ? null : <ArbitrationWarn text={terms.text} testID="est-terms-arb" short />}
      {/* DS Б1: a form sheet's «Сохранить» is its footer (never a button in the body); «✕» and a swipe keep the text too (as before) */}
      <Sheet
        visible={open !== null}
        onClose={done}
        title={sheetTitle}
        footer={
          <View testID="est-nt-done">
            <Button label={t("ue.save")} full onPress={done} />
          </View>
        }
      >
        {open === "title" ? (
          <View testID="ue-title-field">
            <TextField type="title" value={draft} onChangeText={type} label={t("proto.est.titleLabel")} placeholder={p.title?.placeholder} float autoFocus onSubmit={done} />
          </View>
        ) : (
        <View testID={open === "terms" ? "est-terms-sheet" : "est-notes-sheet"} style={{ gap: space[3] }}>
          <View testID={open === "terms" ? "est-terms-field" : "est-notes-field"}>
            <TextField type="note" value={draft} onChangeText={(v) => type(open === "terms" ? Array.from(v).slice(0, TERMS_MAX).join("") : v)} label={open === "terms" ? t("est.nt.termsLabel") : t("est.nt.notesLabel")} hint={open === "terms" ? t("est.nt.termsHint") : t("est.nt.notesHint")} float />
          </View>
          {open === "terms" ? (
            <>
              <T v="caption" tone="mut">
                {t("est.nt.lang", { lang: DOC_LANG_LABEL[p.lang] })}
              </T>
              {/* the company has no Terms in the client's language: the English ones came (one line, the director's call 13.11) */}
              {termsFallbackToEnglish({ terms: draft }, p.company, p.lang) ? (
                <View testID="est-terms-fallback">
                  <T v="caption" tone="mut">
                    {t("est.nt.fallbackEn")}
                  </T>
                </View>
              ) : null}
              <ArbitrationWarn text={draft} testID="est-terms-sheet-arb" />
            </>
          ) : null}
        </View>
        )}
      </Sheet>
    </View>
  );
}
