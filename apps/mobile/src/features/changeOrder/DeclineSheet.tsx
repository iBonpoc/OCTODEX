/**
 * «Клиент отказался» (spec 82 §4.3): the office writes down the client's «no» said by phone — one line of why (optional,
 * ≤ 1000 as the server keeps it). Shared parts only (rule 29): the sheet, the field, the main step pinned in the sheet's bar —
 * outlined: it is not a step that sells (DS §8.9). The card holds the store call and its «Вернуть».
 */
import { useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n, type DictKey } from "@/i18n";
import { TextField } from "@/ui/controls";
import { MainStep } from "@/ui/mainStep";
import { Sheet } from "@/ui/overlays";

/** `words`: the client's own words on /p/ (В3б-2b) — «Отказаться», not the office's «Записать отказ» */
export function DeclineSheet({
  visible,
  onClose,
  onSave,
  words = { title: "chg.declineMenu", save: "chg.declineSave", why: "chg.declineWhy" },
}: {
  visible: boolean;
  onClose: () => void;
  onSave: (why: string | undefined) => void;
  words?: { title: DictKey; save: DictKey; why: DictKey };
}) {
  const { t } = useI18n();
  const [why, setWhy] = useState("");
  const close = () => {
    setWhy("");
    onClose();
  };
  return (
    <Sheet
      visible={visible}
      onClose={close}
      dirty={why.trim() !== ""}
      title={t(words.title)}
      footer={
        <MainStep
          placement="bar"
          outline
          main={{
            label: t(words.save),
            onPress: () => {
              onSave(why.trim().slice(0, 1000) || undefined);
              setWhy("");
            },
            testID: "co-decline-save",
          }}
        />
      }
    >
      <View testID="co-decline" style={{ gap: space[3] }}>
        <TextField type="text" value={why} onChangeText={setWhy} placeholder={t(words.why)} label={t(words.why)} />
      </View>
    </Sheet>
  );
}
