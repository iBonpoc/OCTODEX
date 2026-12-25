import { useState } from "react";
import { router, type Href } from "expo-router";
import { shortAddress } from "@/features/shortAddress";
import { useStore } from "@/data/store";
import type { TrashEntry } from "@/data/types";
import { trashDaysLeft } from "@/features/trash";
import { useDayWord } from "@/features/useDayWord";
import { useI18n } from "@/i18n";
import { useToast } from "@/ui/overlays";
import { Empty } from "@/ui/surfaces";
import { ListScreen } from "@/ui/templates";

type Chip = "all" | "estimate" | "lead" | "customer";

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
    x.kind === "estimate" ? [t("del.kind.estimate"), x.record.title || x.record.number].filter(Boolean).join(" · ") : `${t(x.kind === "lead" ? "del.kind.lead" : "del.kind.customer")} · ${x.record.name}`;
  // what tells two of them apart: the address, else what was asked for
  const where = (x: TrashEntry) => {
    if (x.kind === "lead") return x.record.address ? shortAddress(x.record.address, x.record.city) : x.record.service || x.record.city;
    const p = x.kind === "customer" ? x.properties[0] : db.properties.find((y) => y.id === x.record.propertyId);
    return p ? shortAddress(p.address, p.city) : undefined;
  };
  const href = (x: TrashEntry) => (x.kind === "estimate" ? `/estimate/${x.record.id}` : x.kind === "lead" ? `/lead/${x.record.id}` : `/client/${x.record.id}`) as Href;
  const found = (x: TrashEntry) => name(x).toLowerCase().includes(q.trim().toLowerCase());
  const rows = all.filter((x) => (chip === "all" || x.kind === chip) && found(x)).sort((a, b) => b.at.localeCompare(a.at));
  const count = (c: Chip) => all.filter((x) => c === "all" || x.kind === c).length;
  const label = (c: Chip) => {
    const word = t(c === "all" ? "del.f.all" : c === "estimate" ? "del.f.estimate" : c === "lead" ? "del.f.lead" : "del.f.customer");
    return count(c) ? `${word} ${count(c)}` : word;
  };
  const back = () => (router.canGoBack() ? router.back() : router.replace("/settings/profile"));
  return (
    <ListScreen<TrashEntry>
      testID="trash"
      title={t("del.trash")}
      back={back}
      separate
      help={{ body: t("del.trashHelp"), to: { href: "/leads", label: t("sales.leads") }, also: { href: "/estimates", label: t("del.f.estimate") } }}
      search={{ placeholder: t("del.search"), value: q, onChange: setQ }}
      chips={all.length ? { items: (["all", "estimate", "lead", "customer"] as const).filter((c) => c === "all" || count(c)).map((c) => ({ key: c, label: label(c) })), value: chip, onChange: (k) => setChip(k as Chip) } : undefined}
      groups={[{ key: "trash", rows }]}
      row={(x) => ({
        key: x.id,
        testID: `trash-row-${x.record.id}`,
        title: name(x),
        wrap: true,
        lead: { icon: x.kind === "estimate" ? ("invoice" as const) : x.kind === "lead" ? ("leads" as const) : ("user" as const) },
        subtitle: t("del.meta", { who: db.members.find((m) => m.id === x.byId)?.name ?? "—", when: dayWord(x.at).toLowerCase(), n: trashDaysLeft(x.at, now) }),
        subtitleLines: 2 as const,
        extra: where(x),
        // a word button does not fit beside these lines on 390 — the sign, as the phone of a lead
        actions: [
          {
            icon: "undo" as const,
            a11y: `${t("common.undo")}: ${name(x)}`,
            testID: `trash-restore-${x.record.id}`,
            onPress: () => {
              store.restoreTrash(x.id);
              toast.show(t("del.restored"), undefined, { action: { label: t("del.open"), onPress: () => router.push(href(x)) } });
            },
          },
        ],
      })}
      empty={<Empty icon="trash" title={t("del.empty")} hint={t("del.emptyHint")} />}
    />
  );
}
