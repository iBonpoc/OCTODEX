import type { CardBarSide } from "@/ui/actionBar";

/**
 * Call · Text · Route of a card's bottom bar (#4692, SPEC «Вёрстка шаблона»): the same three on every card, the same words and
 * testIDs; with no phone / no address a button leads to where it is fixed (`onFixPhone` / `onFixAddress`), never a grey one.
 * `t` is the app's translator; the keys are `card.bar.*`.
 */
export function cardSide(p: {
  t: (key: "card.bar.call" | "card.bar.text" | "card.bar.route" | "card.bar.addPhone" | "card.bar.addAddress" | "card.bar.callWho" | "card.bar.textWho" | "card.bar.routeTo", v?: Record<string, string>) => string;
  name: string;
  phone?: string;
  address?: string;
  onCall: () => void;
  onText: () => void;
  onRoute: () => void;
  onFixPhone: () => void;
  onFixAddress: () => void;
  /** testID prefix: `est` → est-call, est-sms, est-map */
  id: string;
}): CardBarSide[] {
  const tel = !!p.phone?.trim();
  const addr = !!p.address?.trim();
  return [
    tel
      ? { icon: "phone", label: p.t("card.bar.call"), onPress: p.onCall, accessibilityLabel: p.t("card.bar.callWho", { name: p.name }), testID: `${p.id}-call` }
      : { icon: "phone", label: p.t("card.bar.call"), onPress: p.onFixPhone, accessibilityLabel: p.t("card.bar.addPhone"), testID: `${p.id}-call` },
    tel
      ? { icon: "text", label: p.t("card.bar.text"), onPress: p.onText, accessibilityLabel: p.t("card.bar.textWho", { name: p.name }), testID: `${p.id}-sms` }
      : { icon: "text", label: p.t("card.bar.text"), onPress: p.onFixPhone, accessibilityLabel: p.t("card.bar.addPhone"), testID: `${p.id}-sms` },
    addr
      ? { icon: "directions", label: p.t("card.bar.route"), onPress: p.onRoute, accessibilityLabel: p.t("card.bar.routeTo", { address: p.address! }), testID: `${p.id}-map` }
      : { icon: "directions", label: p.t("card.bar.route"), onPress: p.onFixAddress, accessibilityLabel: p.t("card.bar.addAddress"), testID: `${p.id}-map` },
  ];
}
