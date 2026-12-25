import { useState } from "react";
import { router } from "expo-router";
import { useStore } from "@/data/store";
import type { TrashEntry } from "@/data/types";
import { trashDaysLeft } from "@/features/trash";
import { useDayWord } from "@/features/useDayWord";
import { useI18n } from "@/i18n";
import { useToast } from "@/ui/overlays";
import { Empty } from "@/ui/surfaces";
import { ListScreen } from "@/ui/templates";

type Chip = "all" | "estimate" | "lead";

/** «Настройки → Корзина» (#5432, spec 38 §5.7): what was deleted, by whom and when, how long it can be brought back */
export default function Trash() {
  const { t } = useI18n();
  const dayWord = useDayWord();
  const { db, role, ...store } = useStore();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [chip, setChip] = useState<Chip>("all");
  const now = Date.now();
  const all = (db.trash ?? []).filter((x) => trashDaysLeft(x.at, now) > 0 && (role === "director" || x.byId === db.me));
  const name = (x: TrashEntry) =>
    x.kind === "estimate" ? [t("del.kind.estimate"), x.record.number, x.record.title].filter(Boolean).join(" · ") : `${t("del.kind.lead")} · ${x.record.name}`;
  const found = (x: TrashEntry) => name(x).toLowerCase().includes(q.trim().toLowerCase());
  const rows = all.filter((x) => (chip === "all" || x.kind === chip) && found(x)).sort((a, b) => b.at.localeCompare(a.at));
  const count = (c: Chip) => all.filter((x) => c === "all" || x.kind === c).length;
  const label = (c: Chip) => {
    const word = t(c === "all" ? "del.f.all" : c === "estimate" ? "del.f.estimate" : "del.f.lead");
    return count(c) ? `${word} ${count(c)}` : word;
  };
  const back = () => (router.canGoBack() ? router.back() : router.replace("/settings/profile"));
  return (
    <ListScreen<TrashEntry>
      testID="trash"
      title={t("del.trash")}
      back={back}
      separate
      help={{ body: t("del.trashHelp"), to: { href: "/leads", label: t("sales.leads") } }}
      search={{ placeholder: t("del.search"), value: q, onChange: setQ }}
      chips={all.length ? { items: (["all", "estimate", "lead"] as const).map((c) => ({ key: c, label: label(c) })), value: chip, onChange: (k) => setChip(k as Chip) } : undefined}
      groups={[{ key: "trash", rows }]}
      row={(x) => ({
        key: x.id,
        testID: `trash-row-${x.record.id}`,
        title: name(x),
        wrap: true,
        lead: { icon: x.kind === "estimate" ? ("invoice" as const) : ("leads" as const) },
        subtitle: t("del.by", { who: db.members.find((m) => m.id === x.byId)?.name ?? "—", when: dayWord(x.at).toLowerCase() }),
        extra: t("del.left", { n: trashDaysLeft(x.at, now) }),
        verb: {
          label: t("common.undo"),
          testID: `trash-restore-${x.record.id}`,
          onPress: () => {
            store.restoreTrash(x.id);
            toast.show(t("del.restored", { name: name(x) }));
          },
        },
      })}
      empty={<Empty icon="trash" title={t("del.empty")} hint={t("del.emptyHint")} />}
    />
  );
}
