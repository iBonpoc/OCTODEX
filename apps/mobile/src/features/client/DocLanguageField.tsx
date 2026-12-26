/**
 * #2897, #5046 (rules 7, 34): «Язык документов» of a person — one field for both forms of a new client and for «Контакты».
 * Not picked — the row says whose language goes («English · как у компании», for another person of a client «… · как у клиента», у лида с языком заявки — «… · из заявки»),
 * and nothing is written on the person: a later change of that default still reaches them.
 */
import { useStore } from "@/data/store";
import { DOC_LANG_LABEL, DOC_LANGS, useI18n, type DocLang } from "@/i18n";
import { SelectField } from "@/ui/selectField";

export function DocLanguageField({ value, onChange, fromClient, fromRequest, testID }: {
  value: DocLang | undefined;
  onChange: (lang: DocLang | undefined) => void;
  /** the language that goes when this person has none of their own and the client has one (`docLanguageFor`) */
  fromClient?: DocLang;
  /** #5058: the lead's language from the request — it goes when neither this person nor the client has one */
  fromRequest?: DocLang;
  testID: string;
}) {
  const { db } = useStore();
  const { t } = useI18n();
  const source = fromClient ? "client.f.docLangClient" : fromRequest ? "client.f.docLangRequest" : "client.f.docLangCompany";
  const auto = t(source, { lang: DOC_LANG_LABEL[fromClient ?? fromRequest ?? db.company?.docLanguage ?? "en"] });
  return (
    <SelectField<DocLang | "auto">
      testID={testID}
      label={t("client.f.docLang")}
      // the name over the field: beside «English · как у компании» it does not fit a phone's width
      labelOnBorder
      value={value ?? "auto"}
      items={[{ key: "auto" as const, label: auto, top: true }, ...DOC_LANGS.map((k) => ({ key: k, label: DOC_LANG_LABEL[k] }))]}
      onChange={(v) => onChange(v === "auto" ? undefined : v)}
    />
  );
}
