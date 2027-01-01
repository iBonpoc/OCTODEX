import { useNestedRadius } from "@/ui/nestedRadius";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Image, ScrollView, View, type ScrollViewInstance } from "react-native";
import { liveUri } from "./photoUri";
import { usePhotoUrls } from "@/cloud/photoUrl";
import { onWebPhotos, webPhotosReady } from "@/data/webPhotos";
import { gridTile } from "./photoGrid";
import { needsPut, offsetOf, pageOf, stepPage } from "./photoPager";
import { usePhotoPick, type AddPhoto, type AddPreparingPhoto } from "./usePhotoPick";
import { canRetry, isPrepFail } from "@/data/photoUpload";
import { waitingPhotos } from "@/data/photoQueue";
import { useStore } from "@/data/store";
import { StatusNote } from "@/ui/statusNote";
import { component, radius, size, space } from "@octo/design-tokens";
import type { Photo } from "@/data/types";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Icon, Press, T } from "@/ui/primitives";
import { Button } from "@/ui/controls";
import { Sheet } from "@/ui/overlays";
import { ListRow } from "@/ui/surfaces";
import { SheetFooter } from "@/ui/sheetFooter";

const THUMB = component.photoThumb;

/** Before/after photos. Camera on a phone; library/file picker on web. Tap a photo to view it or delete it. */
export function PhotoStrip({ grid, caption, photos, onAdd, onAddPreparing, onRemove, canRemove, onRetry, onPrepare, onMoveAfter, title, max }: { /** #5473: the place takes at most this many more (a checklist item) */ max?: number; /** #3082: a line under the viewer's title — where the photos are from («выезд · дата · мастер») */ caption?: string; /** #3076: the thumbnails wrap into rows (a grid, as iOS «Фото») instead of one strip that scrolls sideways — the client's «Фото и файлы» */ grid?: boolean; photos: Photo[]; /** none: the photos are only shown (no «Добавить фото» tile). Only a file made anew here (#1558) — never the original */ onAdd?: AddPhoto; /** #1558: a photo that could not be made anew yet — kept on this phone as «preparing»; none: it is not added (a toast says to add it again) */ onAddPreparing?: AddPreparingPhoto; /** #1558 «Подготовить снова» on an «unreadable» photo (none: the store finds the visit by the photo) */ onPrepare?: (id: string) => void; onRemove?: (id: string) => void; /** #3161: «Удалить» only for these photos (none: every photo) — a client's grid mixes his own with the office's */ canRemove?: (id: string) => boolean; /** #1431 «Повторить» on a photo the cloud did not take (its file is on this phone) */ onRetry?: (id: string) => void; /** #4185 «Перенести в „После“» in the viewer — a «во время» shot that is in fact the finished work (none: no such step) */ onMoveAfter?: (id: string) => void; /** the viewer's title when the photos are not a visit's before / after (a module's measurement) */ title?: string }) {
  const nestInner = useNestedRadius(radius.inner); // DS §6.1а (#4045): in a card or a sheet — by the outer
  const { c } = useTheme();
  const { t } = useI18n();
  const store = useStore();
  const prepareAgain = onPrepare ?? ((id: string) => store.preparePhotoAgain({ photoId: id }));
  const [opened, setOpen] = useState<Photo | null>(null);
  // #1523: on the web, the photos of an earlier page are shown once their files kept in IndexedDB are revived
  const [, revived] = useState(0);
  useEffect(() => {
    const off = onWebPhotos(() => revived((n) => n + 1));
    void webPhotosReady();
    return off;
  }, []);
  // #3076: in the grid the thumbnails fill the width — 4 in a row on a phone, more where `photoThumb` fits more (no new size: the
  // width is the container's, the least size is `photoThumb`)
  const [gridW, setGridW] = useState(0);
  const tile = grid && gridW ? gridTile(gridW) : THUMB;
  // a `blob:` of a page that is gone (web, after a reload) is shown as the picture sign, never loaded (an empty preview
  // and a console error otherwise)
  const shown = photos.map((p) => ({ ...p, uri: liveUri(p.uri) }));
  const urlOf = usePhotoUrls(); // #1080: a photo of another device — from the cloud (signed address)
  const open = opened ? { ...opened, uri: liveUri(opened.uri) } : null;
  // the viewer's title: the kind (or the owner's title) and, with more than one, «3 из 5» (#3082)
  const viewTitle = (p: Photo | undefined, count = false) => {
    const kind = title ?? (p?.kind === "after" ? t("visit.photosAfter") : p?.kind === "during" ? t("c4185.photosDuring") : t("visit.photosBefore"));
    const i = p ? shown.findIndex((x) => x.id === p.id) : -1;
    return count && shown.length > 1 && i >= 0 ? `${kind} · ${t("photo.nOf", { n: i + 1, total: shown.length })}` : kind;
  };
  // #1431: photos the cloud did not take — said under the strip (StatusNote) and, with the reason, in the viewer
  // #1558: a photo «preparing» is not a failure — it goes on its own (its own note, info)
  const failedList = shown.filter((p) => p.upload && p.upload.failed !== "preparing");
  const preparing = shown.filter((p) => p.upload?.failed === "preparing").length;
  const failed = failedList.length;
  // #786 Ф-1б: photos whose file still waits in the queue on this phone (not refused — those have their own note). Said only
  // while nothing goes out: with the network they leave in seconds and a note would flash
  const waitingIds = new Set(waitingPhotos(photos, store.queuedPhotos ?? []).map((p) => p.id));
  const waiting = store.online ? 0 : waitingIds.size;
  const openFailed = open ? photos.find((p) => p.id === open.id)?.upload : undefined;
  // without a mark on the thumbnail the note is the way in: it opens the first refused photo, and the viewer pages through
  // the refused ones only (director 14.11, #1431 вариант А)
  const failedAt = open ? failedList.findIndex((p) => p.id === open.id) : -1;
  const nextFailed = failedAt >= 0 && failed > 1 ? failedList[(failedAt + 1) % failed] : undefined;
  const { pick, sheet } = usePhotoPick(onAdd, onAddPreparing, max);
  return (
    <>
    <Strip grid={grid} onWidth={setGridW}>
      {onAdd ? (
        // the add tile (DS «Плитка добавления»): the size of a thumbnail, a one-line caption on every language, the frame
        // readable (≥ 3:1: `mut`), the icon never squeezed by a big font (the tile grows, not the icon shrinks)
        <Press
          onPress={pick}
          accessibilityRole="button"
          accessibilityLabel={t("visit.addPhoto")}
          testID="photo-add"
          style={{
            width: THUMB,
            minHeight: THUMB,
            paddingHorizontal: space[1],
            borderRadius: nestInner,
            borderWidth: component.hairline,
            borderStyle: "dashed",
            borderColor: c.mut,
            backgroundColor: c.in,
            alignItems: "center",
            justifyContent: "center",
            gap: space[1],
          }}
        >
          <View style={{ flexShrink: 0 }}>
            <Icon name="camera" s={size.iconMd} color={c.mut} />
          </View>
          <T v="caption" tone="mut" center numberOfLines={1}>
            {t("photo.addShort")}
          </T>
        </Press>
      ) : null}
      {shown.map((p, i) => (
        <Press
          key={p.id}
          onPress={() => setOpen(p)}
          accessibilityRole="button"
          accessibilityLabel={`${title ?? (p.kind === "after" ? t("visit.photosAfter") : p.kind === "during" ? t("c4185.photosDuring") : t("visit.photosBefore"))}, ${t("photo.nOf", { n: i + 1, total: shown.length })}${p.upload ? `, ${t(p.upload.failed === "preparing" ? "photoUp.prep.chip" : "photoUp.a11y")}` : waitingIds.has(p.id) ? `, ${t("photoQueue.a11y")}` : ""}`}
          testID={`photo-thumb-${p.id}`}
          style={{ width: tile, height: tile, borderRadius: nestInner, overflow: "hidden", backgroundColor: c.surf2, alignItems: "center", justifyContent: "center" }}
        >
          {urlOf(p) ? <Image source={{ uri: urlOf(p) }} style={{ width: tile, height: tile }} /> : <Icon name="image" s={size.iconLg} color={c.mut} />}
        </Press>
      )).map((thumb, i) =>
        // #3085: in the grid a visit's photo says «До» / «После» under it (a word, no colour); the owner's own title — none
        grid && !title ? (
          <View key={shown[i]!.id} style={{ width: tile, gap: space[1] }}>
            {thumb}
            <T v="caption" tone="mut" numberOfLines={1}>
              {shown[i]!.kind === "after" ? t("c3076.after") : shown[i]!.kind === "during" ? t("c4185.during") : t("c3076.before")}
            </T>
          </View>
        ) : (
          thumb
        ),
      )}
      <Sheet visible={!!open} onClose={() => setOpen(null)} height="large" title={open ? viewTitle(open, true) : undefined}>
        {caption ? (
          <View testID="photo-view-caption">
            <T v="caption" tone="mut">
              {caption}
            </T>
          </View>
        ) : null}
        {/* #3082: the strip's photos page sideways (as iOS «Фото»); the title says «N из M» */}
        <Pager photos={shown} at={Math.max(0, shown.findIndex((p) => p.id === open?.id))} onAt={(i) => shown[i] && shown[i]!.id !== open?.id && setOpen(shown[i]!)} label={(i) => viewTitle(shown[i])} />
        {open && openFailed?.failed === "preparing" ? (
          <StatusNote tone="info" v="body" testID="photo-prep-reason">
            {t("photoUp.prep.reason")}
          </StatusNote>
        ) : open && openFailed?.failed === "unreadable" ? (
          <StatusNote tone="warn" v="body" testID="photo-prep-unreadable">
            {t("photoUp.prep.unreadable")}
          </StatusNote>
        ) : open && !openFailed && waitingIds.has(open.id) ? (
          <StatusNote tone="info" v="body" testID="photo-queue-reason">
            {t("photoQueue.view")}
          </StatusNote>
        ) : open && openFailed && !isPrepFail(openFailed.failed) ? (
          <StatusNote tone="bad" v="body" testID="photo-upload-reason">
            {t(`photoUp.reason.${openFailed.failed}`)}
            {!open.uri && openFailed.failed !== "gone" ? ` ${t("photoUp.otherPhone")}` : ""}
          </StatusNote>
        ) : null}
        {/* the sheet's one main step (one filled accent, #2350): «Повторить», or «Подготовить снова» for «не открывается» — never both */}
        {open && ((onRetry && canRetry({ ...open, upload: openFailed })) || (openFailed?.failed === "unreadable" && open.uri)) ? (
          <SheetFooter>
            <Button
              label={t(openFailed?.failed === "unreadable" ? "photoUp.prep.again" : "photoUp.retry")}
              icon="cloudUp"
              full
              testID={openFailed?.failed === "unreadable" ? "photo-prep-again" : "photo-upload-retry"}
              onPress={() => {
                if (openFailed?.failed === "unreadable") prepareAgain(open.id);
                else onRetry?.(open.id);
                setOpen(null);
              }}
            />
          </SheetFooter>
        ) : null}
        {/* DS §7.5 (#3065): going to the next failed photo is a row «›» under the main step, not a third button; the sheet keeps one main + one second */}
        {nextFailed ? (
          <View testID="photo-upload-next">
            <ListRow title={t("photoUp.next", { i: failedAt + 1, n: failed })} left={<Icon name="image" />} onPress={() => setOpen(nextFailed)} />
          </View>
        ) : null}
        {/* #4185: a «во время» shot that is the finished work goes to «После» on purpose — a row, not a third button (DS §7.5) */}
        {onMoveAfter && open && open.kind === "during" ? (
          <View testID="photo-move-after">
            <ListRow
              chevron={false}
              title={t("c4185.moveAfter")}
              left={<Icon name="check" />}
              onPress={() => {
                onMoveAfter(open.id);
                setOpen(null);
              }}
            />
          </View>
        ) : null}
        {onRemove && open && (!canRemove || canRemove(open.id)) ? (
          <Button
            label={t("photo.delete")}
            icon="trash"
            variant="secondary"
            full
            testID="photo-delete"
            onPress={() => {
              onRemove(open.id);
              setOpen(null);
            }}
          />
        ) : null}
      </Sheet>
      {onAdd ? sheet : null}
    </Strip>
    {waiting ? (
      <StatusNote tone="info" testID="photo-queue-strip">
        {t("photoQueue.strip", { n: waiting })}
      </StatusNote>
    ) : null}
    {preparing ? (
      <StatusNote tone="info" testID="photo-prep-strip">
        {t("photoUp.prep.strip", { n: preparing })}
      </StatusNote>
    ) : null}
    {failed ? (
      <Press
        onPress={() => setOpen(failedList[0]!)}
        accessibilityRole="button"
        accessibilityLabel={t("photoUp.strip", { n: failed })}
        visibleHeight={size.iconSm}
        testID="photo-upload-failed-open"
      >
        <StatusNote tone="bad" testID="photo-upload-failed">
          {t("photoUp.strip", { n: failed })}
        </StatusNote>
      </Press>
    ) : null}
    </>
  );
}

/** one strip that scrolls sideways, or (#3076) the same thumbnails wrapped into rows */
function Strip({ grid, onWidth, children }: { grid?: boolean; onWidth: (w: number) => void; children: ReactNode }) {
  return grid ? (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }} testID="photo-grid" onLayout={(e) => onWidth(e.nativeEvent.layout.width)}>
      {children}
    </View>
  ) : (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2] }}>
      {children}
    </ScrollView>
  );
}


/**
 * #3082 the viewer's photos side by side, one page each: a swipe (a paging scroll, the phone's own) moves to the next; the page
 * shown follows the photo asked for (a tap on a thumbnail, «следующий не загружен», a rotation). VoiceOver: «adjustable» —
 * swipe up / down for the next / the one before. The math is photoPager.ts.
 */
function Pager({ photos, at, onAt, label }: { photos: Photo[]; at: number; onAt: (i: number) => void; label: (i: number) => string }) {
  const nestInner = useNestedRadius(radius.inner); // DS §6.1а (#4045): in a card or a sheet — by the outer
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const ref = useRef<ScrollViewInstance>(null);
  // the page in view (set by the scroll) and the width it was put there at; -1 — not put yet
  const shownAt = useRef(-1);
  const putAtW = useRef(0);
  // the page asked for from outside (a tap, «следующий не загружен») or a new width: put it in view at once, without an animation.
  // A page the swipe itself reached is already in view — scrolling there again would fight the finger (pageMoves in photoPager)
  useEffect(() => {
    if (!w || !needsPut(at, shownAt.current, w, putAtW.current)) return;
    shownAt.current = at;
    putAtW.current = w;
    ref.current?.scrollTo({ x: offsetOf(at, w), animated: false });
  }, [at, w]);
  const h = component.mediaH * 2;
  const urlOf = usePhotoUrls(); // #1080
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ height: h, borderRadius: nestInner, overflow: "hidden", backgroundColor: c.surf2 }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label(at)}
      accessibilityValue={{ min: 1, max: photos.length, now: at + 1 }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => onAt(stepPage(at, e.nativeEvent.actionName === "increment" ? 1 : -1, photos.length))}
      testID="photo-pager"
    >
      <ScrollView
        ref={ref}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollsToTop={false}
        scrollEventThrottle={16}
        onScroll={(e) => {
          const i = pageOf(e.nativeEvent.contentOffset.x, w, photos.length, Math.max(0, shownAt.current));
          if (i !== shownAt.current) {
            shownAt.current = i;
            onAt(i);
          }
        }}
      >
        {photos.map((p) => (
          <View key={p.id} style={{ width: w, height: h, alignItems: "center", justifyContent: "center" }} testID={`photo-page-${p.id}`}>
            {urlOf(p) ? <Image source={{ uri: urlOf(p) }} style={{ width: "100%", height: "100%" }} resizeMode="contain" /> : <Icon name="image" s={size.iconLg} color={c.mut} />}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
