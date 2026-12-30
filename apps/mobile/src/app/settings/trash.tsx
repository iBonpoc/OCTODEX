import { useEffect, useState } from "react";
import { router, type Href } from "expo-router";
import { trashHref } from "@/data/outboxRejected";
import { useStore } from "@/data/store";
import { localUndo } from "@/data/undo";
import type { TrashEntry, TrashKind } from "@/data/types";
import { useHelp } from "@/features/help/useHelp";
import { memberName } from "@/features/team";
import { newerEstimate, trashDaysLeft, trashFacts, trashShown } from "@/features/trash";
import { useDayWord } from "@/features/useDayWord";
import { useI18n, type DictKey } from "@/i18n";
import { estimateThingsOf } from "@/modules/registry";
import { useToast } from "@/ui/overlays";
import type { IconKey } from "@/ui/primitives";
import { Empty } from "@/ui/surfaces";
import { ListScreen } from "@/ui/templates";

type Chip = "all" | TrashKind;
const KINDS = {
  estimate: { word: "c5432.kind.estimate", many: "c5432.f.estimate", icon: "invoice" },
  lead: { word: "c5432.kind.lead", many: "c5432.f.lead", icon: "leads" },
  customer: { word: "c5432.kind.customer", many: "c5432.f.customer", icon: "user" },
  task: { word: "c5432.kind.task", many: "c5432.f.task", icon: "checklist" },
  expense: { word: "c5432.kind.expense", many: "c5432.f.expense", icon: "receipt" },
  catalog_item: { word: "c5432.kind.catalog", many: "c5432.f.catalog", icon: "box" },
} as const satisfies Record<TrashKind, { word: DictKey; many: DictKey; icon: IconKey }>;

/** «Настройки → Корзина» (#5432, spec 38 §5.7): what was deleted, by whom and when, how long it can be brought back */
export default function Trash() {
  const { t, money, moneyWhole, day } = useI18n();
  const dayWord = useDayWord();
  const { db, role, ...store } = useStore();
  const help = useHelp("trash");
  const toast = useToast();
  const [q, setQ] = useState("");
  const [picked, setChip] = useState<Chip>("all");
  const now = Date.now();
  const all = trashShown(db, role, now);
  const count = (c: Chip) => all.filter((x) => c === "all" || x.kind === c).length;
  // the last of a kind was brought back: its chip is gone — all of them
  const chip = count(picked) ? picked : "all";
  const name = (x: TrashEntry) => [t(KINDS[x.kind].word), x.label].filter(Boolean).join(" · ");
  const facts = (x: TrashEntry) => trashFacts(db, x, { money, moneyWhole, day });
  const need = q.trim().toLowerCase();
  const rows = all.filter((x) => (chip === "all" || x.kind === chip) && `${name(x)} ${facts(x) ?? ""} ${x.place ?? ""}`.toLowerCase().includes(need));
  const label = (c: Chip) => [t(c === "all" ? "c5432.f.all" : KINDS[c].many), count(c) || ""].join(" ").trim();
  const back = () => (router.canGoBack() ? router.back() : router.replace("/settings/profile"));
  // an estimate deleted long ago may not be the measurement's one any more: when it is back on this phone (another phone's — with the next read) say so
  const [came, setCame] = useState<string | null>(null);
  useEffect(() => {
    if (!came || !db.estimates.some((e) => e.id === came)) return;
    setCame(null);
    const newer = newerEstimate(db, came, estimateThingsOf);
    if (newer) toast.show(t("c5432.newer", { n: newer.number ?? "" }).trim(), localUndo(() => router.push(`/estimate/${newer.id}` as Href)), { act: t("c5432.open") });
  }, [came, db, t, toast]);
  const restore = (x: TrashEntry) => {
    const said = store.restoreTrash(x.objectId);
    if (said === "lead" || said === "customer") return toast.show(t(said === "lead" ? "c5432.first.lead" : "c5432.first.customer"), undefined, { tone: "bad" });
    if (said === "gone") return;
    if (x.kind === "estimate") setCame(x.objectId);
    // the record is on this phone: the way to it; another phone's comes with the next read
    if (!x.kept) return toast.show(t("c5432.restored"));
    toast.show(t("c5432.restored"), localUndo(() => router.push(trashHref(x.kind, x.objectId) as Href)), { act: t("c5432.open") });
  };
  return (
    <ListScreen<TrashEntry>
      testID="trash"
      title={t("c5432.trash")}
      back={back}
      separate
      help={help}
      search={{ placeholder: t("c5432.search"), value: q, onChange: setQ }}
      chips={all.length ? { items: (["all", ...Object.keys(KINDS)] as Chip[]).filter((c) => c === "all" || count(c)).map((c) => ({ key: c, label: label(c) })), value: chip, onChange: (k) => setChip(k as Chip) } : undefined}
      groups={[{ key: "trash", rows }]}
      row={(x) => ({
        key: x.id,
        testID: `trash-row-${x.objectId}`,
        title: name(x),
        // what is brought back is read to the end — a catalog item's long name too
        whole: true,
        lead: { icon: KINDS[x.kind].icon },
        subtitle: t("c5432.meta", { who: memberName(db, x.byId, t) || x.byName || "—", when: dayWord(x.at).toLowerCase(), n: trashDaysLeft(x.at, now) }),
        extra: facts(x),
        // a word button does not fit beside these lines on 390 — the sign, as the phone of a lead
        actions: [{ icon: "undo" as const, a11y: `${t("common.undo")}: ${name(x)}`, testID: `trash-restore-${x.objectId}`, onPress: () => restore(x) }],
      })}
      empty={<Empty icon="trash" title={t("c5432.empty")} hint={t("c5432.emptyHint")} />}
    />
  );
}
