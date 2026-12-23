import { View } from "react-native";
import { router } from "expo-router";
import { useI18n } from "@/i18n";
import { Button } from "@/ui/controls";
import { component, space } from "@octo/design-tokens";
import { BrandMark } from "@/ui/brand";
import { T } from "@/ui/primitives";
import { Card, Empty } from "@/ui/surfaces";

/**
 * The empty states of a screen (DS §13, Н-65, S-42…S-47). Three kinds of «empty» and two of «not found», one wording each:
 * - `Empty` (surfaces) — no data at all: the object's icon, «{Objects} yet», why, the button that makes the first one;
 * - `EmptyFilter` — a filter gave nothing: «Nothing in this filter» + «Reset filter» (12.2);
 * - `EmptySearch` — a search gave nothing: «Nothing found for «…»» (12.3), and, when «All» has it, «Found in «All» · N → Show»;
 * - `NotFound` — the thing is gone or the link is old: «{Thing} not found» + why + the way back (no silent redirect);
 * - `PageNotFound` — an address that does not exist: «No such page» + «Home»;
 * - `LoadFailed` — the read failed or did not answer (§13 «Ошибка», 12.4): what to do + «Try again» in the content's place.
 */
export function EmptyFilter({ onReset, testID = "empty-filter" }: { onReset: () => void; testID?: string }) {
  const { t } = useI18n();
  return (
    <Empty
      icon="sliders"
      title={t("empty.filter")}
      testID={testID}
      action={
        <View testID={`${testID}-reset`}>
          <Button label={t("empty.filterReset")} variant="secondary" onPress={onReset} />
        </View>
      }
    />
  );
}

export function EmptySearch({ q, inAll, inFilter, testID = "empty-search" }: {
  q: string;
  /** the search finds N in «All» (the filter hides them) */
  inAll?: { n: number; onShow: () => void };
  /** a filter chip other than «Все» is on and N in «Все» is not known (the ListScreen template): «В этом отборе ничего не нашлось…»
   *  and «Искать во всех», which switches to «Все» (DS §13, #3388) */
  inFilter?: { onShowAll: () => void };
  testID?: string;
}) {
  const { t } = useI18n();
  const action =
    inAll && inAll.n > 0 ? (
      <View testID={`${testID}-all`}>
        <Button label={t("empty.searchAll", { n: inAll.n })} variant="secondary" onPress={inAll.onShow} />
      </View>
    ) : inFilter ? (
      <View testID={`${testID}-all`}>
        <Button label={t("ui.emptySearch.showAll")} variant="secondary" onPress={inFilter.onShowAll} />
      </View>
    ) : undefined;
  return <Empty icon="search" title={t(inFilter && !(inAll && inAll.n > 0) ? "ui.emptySearch.inFilter" : "empty.search", { q })} testID={testID} action={action} />;
}

export function NotFound({ title, listLabel, onList, testID = "not-found" }: { /** «Estimate not found» — the object's own words */ title: string; listLabel: string; onList: () => void; testID?: string }) {
  const { t } = useI18n();
  return (
    <Empty
      icon="alert"
      title={title}
      hint={t("empty.notFoundHint")}
      testID={testID}
      action={
        <View testID={`${testID}-back`}>
          <Button label={listLabel} variant="secondary" onPress={onList} />
        </View>
      }
    />
  );
}

export function LoadFailed({ onRetry, testID = "load-failed" }: { /** the read; its Promise keeps the button busy (DS §7.4) */ onRetry: () => Promise<unknown>; testID?: string }) {
  const { t } = useI18n();
  return (
    <Empty
      icon="alert"
      title={t("load.failed.title")}
      hint={t("load.failed.hint")}
      testID={testID}
      action={
        <View testID={`${testID}-retry`}>
          <Button label={t("load.failed.retry")} variant="secondary" waits onPress={onRetry} />
        </View>
      }
    />
  );
}

export function PageNotFound({ testID = "page-not-found", titled = true }: { testID?: string; /** false — the screen's own title already says «Страницы нет» */ titled?: boolean }) {
  const { t } = useI18n();
  // the app speaks for itself here — the GoRix mark, not an object's icon (DS §18.2); the screen has a yellow main
  // button, so the mark's dot is ink (one accent, rule 2)
  return (
    <Card style={{ alignItems: "center", paddingVertical: space[8], gap: space[3], alignSelf: "center", width: "100%", maxWidth: component.modalW }}>
      <View testID={testID}>
        <BrandMark size={component.brand.mark} screenHasPrimary testID={`${testID}-mark`} />
      </View>
      {titled ? (
        <T v="heading" center>
          {t("empty.page")}
        </T>
      ) : null}
      <T v="body" tone="mut" center>
        {t("empty.pageHint")}
      </T>
      <View testID={`${testID}-home`}>
        <Button label={t("empty.home")} onPress={() => router.replace("/")} />
      </View>
    </Card>
  );
}
