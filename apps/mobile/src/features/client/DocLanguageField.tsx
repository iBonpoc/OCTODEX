/**
 * #2897, #5046 (rules 7, 34): «Язык документов» of a person — one field for both forms of a new client and for «Контакты».
 * Not picked — the row says whose language goes («English · как у компании», for another person of a client «… · как у клиента»),
 * and nothing is written on the person: a later change of that default still reaches them.
 */
import { useStore } from "@/data/store";
import { DOC_LANG_LABEL, DOC_LANGS, useI18n, type DocLang } from "@/i18n";
import { SelectField } from "@/ui/selectField";

export function DocLanguageField({ value, onChange, fromClient, testID }: {
  value: DocLang | undefined;
  onChange: (lang: DocLang | undefined) => void;
  /** the language that goes when this person has none of their own and the client has one (`docLanguageFor`) */
  fromClient?: DocLang;
  testID: string;
}) {
  const { db } = useStore();
  const { t } = useI18n();
  const auto = t(fromClient ? "client.f.docLangClient" : "client.f.docLangCompany", { lang: DOC_LANG_LABEL[fromClient ?? db.company?.docLanguage ?? "en"] });
  return (
    <SelectField<DocLang | "auto">
      testID={testID}
      label={t("client.f.docLang")}
      // the name over the field: beside «English · как у компании» it does not fit a phone's width
      labelAbove
      value={value ?? "auto"}
      items={[{ key: "auto" as const, label: auto, top: true }, ...DOC_LANGS.map((k) => ({ key: k, label: DOC_LANG_LABEL[k] }))]}
      onChange={(v) => onChange(v === "auto" ? undefined : v)}
    />
  );
}
