/**
 * #5461: the drafts whose count changed (a new rule of a module, a setting of the company) are counted again by themselves — no button, no
 * question. Asked once at every arrival on a screen: after the company's data was read (cloud), and again when an editor has closed. Nothing on screen; a short
 * toast only when the total changed.
 */
import { useEffect, useRef, useState } from "react";
import { usePathname } from "expo-router";
import { useAuth } from "@/cloud/auth";
import { flushAllWriters } from "@/data/persist";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { recountDrafts } from "@/modules/registry";
import { useToast } from "@/ui/overlays";
import { draftsKey, onDraftsWritten, readDrafts } from "./estimateDraft";
import { editedEstimates, mayRecount, recountHere, recountSaid } from "./recountRule";

/** the arrival's own writes are rendered by then (a store a render old would put an old document back) */
const AFTER_ARRIVAL_MS = 50;

export function RecountDrafts() {
  const store = useStore();
  const auth = useAuth();
  const { t, money, moneyWhole } = useI18n();
  const toast = useToast();
  const path = usePathname();
  const key = draftsKey(store.mode === "cloud", auth.company?.companyId, auth.userId);
  const may = mayRecount(store) && recountHere(path);
  // an editor has closed: its edits are saved or left — asked again
  const [closed, setClosed] = useState(0);
  useEffect(() => onDraftsWritten(() => setClosed((n) => n + 1)), []);
  const latest = useRef({ store, toast, t, money, moneyWhole });
  latest.current = { store, toast, t, money, moneyWhole };
  useEffect(() => {
    if (!may || !key) return;
    let on = true;
    // a step later: what the screen itself writes on arrival (the estimate after «Готово» on the drawing) is in the store by then
    const id = setTimeout(() => {
      // the last 250 ms of an editor left just now
      flushAllWriters();
      void readDrafts(key).then((drafts) => {
        const x = latest.current;
        if (!on || !mayRecount(x.store)) return;
        const edited = editedEstimates(drafts);
        const said = recountSaid(recountDrafts(x.store, (e) => edited.has(e)), x);
        if (said) x.toast.show(said);
      });
    }, AFTER_ARRIVAL_MS);
    return () => {
      on = false;
      clearTimeout(id);
    };
  }, [may, key, path, closed]);
  return null;
}
