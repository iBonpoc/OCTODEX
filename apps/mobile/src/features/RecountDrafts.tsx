/**
 * #5461: the drafts whose count changed (a new rule of a module, a setting of the company) are counted again by themselves — no button, no
 * question. Asked once at every arrival on a screen: after the company's data was read (cloud), and again when an editor has closed. Nothing on screen; a short
 * toast only when the total changed.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useGlobalSearchParams, usePathname } from "expo-router";
import { useAuth } from "@/cloud/auth";
import { flushAllWriters } from "@/data/persist";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { recountAsks, recountDrafts } from "@/modules/registry";
import { useToast } from "@/ui/overlays";
import { staleHere } from "./estimate/freshPages";
import { draftsKey, isEditorOpen, onDraftsWritten, readDrafts } from "./estimateDraft";
import { costMemory } from "./recountCosts";
import { isRecountHeld, onRecountFree } from "./recountHold";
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
  const { send, open } = useGlobalSearchParams<{ send?: string; open?: string }>();
  const may = mayRecount(store) && recountHere(path, send);
  // an editor has closed (its edits are saved or left), a sending or a signing is over — asked again
  const [closed, setClosed] = useState(0);
  useEffect(() => {
    const again = () => setClosed((n) => n + 1);
    const offs = [onDraftsWritten(again), onRecountFree(again)];
    return () => offs.forEach((f) => f());
  }, []);
  const latest = useRef({ store, toast, t, money, moneyWhole });
  latest.current = { store, toast, t, money, moneyWhole };
  // what was read of the items' cost history, of this company
  const costs = useMemo(() => ({ key, of: costMemory() }), [key]);
  useEffect(() => {
    if (!may || !key) return;
    let on = true;
    // a step later: what the screen itself writes on arrival (the estimate after «Готово» on the drawing) is in the store by then
    const id = setTimeout(async () => {
      const s = latest.current.store;
      if (!mayRecount(s)) return;
      const known = await costs.of(s.db.catalog, recountAsks(s.db), s.readCostHistory);
      if (!on) return;
      // the last 250 ms of an editor left just now
      flushAllWriters();
      void readDrafts(key).then((drafts) => {
        const x = latest.current;
        if (!on || !mayRecount(x.store) || isEditorOpen() || isRecountHeld()) return;
        const edited = editedEstimates(drafts);
        const said = recountSaid(recountDrafts(x.store, (e) => edited.has(e) || x.store.recountRefused(e), known), x);
        if (said) x.toast.show(said);
        // #5555: the draft that is opened — its page with the drawing as it should be now (made by an older build, the drawing or its photo changed since). Said by nothing: no sum moves
        const page = staleHere(x.store.dbNow(), path, open); // as it is after the recount just above: the data of the render would write the old lines back
        if (page && !edited.has(page.id) && !x.store.recountRefused(page.id)) x.store.saveEstimate({ ...page, auto: true });
      });
    }, AFTER_ARRIVAL_MS);
    return () => {
      on = false;
      clearTimeout(id);
    };
  }, [may, key, path, open, closed, costs]);
  return null;
}
