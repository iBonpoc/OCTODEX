/**
 * DS §12.2а · §13.2: what cannot be done now by the record's state stays in its place (pale) and, pressed, says what is wrong,
 * what to do, and gives the button right there. One sheet for every such item of «⋯».
 */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { Button } from "./controls";
import { Sheet } from "./overlays";
import { T } from "./primitives";
import { RowView } from "./surfaces";

export interface WhyNot {
  title: string;
  text: string;
  go?: { label: string; onPress: () => void };
}

export function WhyNotSheet({ why, onClose }: { why: WhyNot | null; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Sheet
      visible={!!why}
      onClose={onClose}
      title={why?.title}
      footer={
        <RowView gap={space[2]}>
          <View style={{ flex: 1 }}>
            <Button testID="why-not-close" label={t("del.ok")} variant="secondary" full onPress={onClose} />
          </View>
          {why?.go ? (
            <View style={{ flex: 1 }}>
              <Button
                testID="why-not-go"
                label={why.go.label}
                variant="secondary"
                full
                onPress={() => {
                  const go = why.go?.onPress;
                  onClose();
                  go?.();
                }}
              />
            </View>
          ) : null}
        </RowView>
      }
    >
      <T v="body">{why?.text ?? ""}</T>
    </Sheet>
  );
}
