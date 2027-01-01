/**
 * DS §12.2а · §13.2: what cannot be done now by the record's state stays in its place (pale) and, pressed, says what is wrong,
 * what to do, and gives the button right there. One sheet for every such item of «⋯».
 */
import { useRef } from "react";
import { useI18n } from "@/i18n";
import { Button } from "./controls";
import { Sheet } from "./overlays";
import { T } from "./primitives";

export interface WhyNot {
  title: string;
  text: string;
  go?: { label: string; onPress: () => void };
}

export function WhyNotSheet({ why, onClose }: { why: WhyNot | null; onClose: () => void }) {
  const { t } = useI18n();
  // the way goes once this sheet has left: another sheet or screen never opens over it
  const way = useRef<(() => void) | null>(null);
  return (
    <Sheet
      visible={!!why}
      onClose={onClose}
      onExited={() => {
        const go = way.current;
        way.current = null;
        go?.();
      }}
      title={why?.title}
      footer={
        <Button
          testID={why?.go ? "why-not-go" : "why-not-close"}
          label={why?.go?.label ?? t("c5432.ok")}
          variant="secondary"
          size="bar"
          full
          onPress={() => {
            way.current = why?.go?.onPress ?? null;
            onClose();
          }}
        />
      }
    >
      <T v="body">{why?.text ?? ""}</T>
    </Sheet>
  );
}
