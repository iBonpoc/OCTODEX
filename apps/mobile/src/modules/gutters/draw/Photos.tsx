/**
 * Photos of a measurement or of one drawn element (docs/specs/33-gutters-screens.md П21.10 M5d). The core's photo strip
 * (camera on a phone, a file on the web); a photo goes through the module's queue (photo.add → files.measurement_id /
 * element_id) and is on the phone at once. Removing → «Отменить» 5 s (rule 5). `readOnly` — the module does not save
 * (founder О2: after the trial drafts open for reading): the photos are shown, nothing is added or removed. A photo
 * from the server shows as an icon, like a visit's photo. On the web a picked photo is a `blob:` of this page: after a
 * reload it is dead — it shows as the icon too, never loaded (an empty preview and a console error, CI 08.11; e2e 149).
 */
import { View } from "react-native";
import * as Crypto from "expo-crypto";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { PhotoStrip } from "@/features/PhotoStrip";
import { useI18n } from "@/i18n";
import { T } from "@/ui/primitives";
import { Card, SectionTitle } from "@/ui/surfaces";
import { useToast } from "@/ui/overlays";
import { addPhoto, asUndo, photosOf, removePhoto, retryPhoto } from "../data";
import { stripPhotoOf } from "../photoStripRule";
import { madeHere } from "@/features/photoUri";

export function MeasurePhotos({ measurementId, elementId, testID, onRemoved, readOnly, framed }: { measurementId: string; elementId?: string; testID: string; readOnly?: boolean; /** on a screen of cards («Просмотр замера»): a heading and a card like its neighbours; the count only when there are photos */ framed?: boolean; /** a sheet that holds the strip closes: the toast with «Отменить» is under it otherwise */ onRemoved?: () => void }) {
  const store = useStore();
  const toast = useToast();
  const { t } = useI18n();
  const title = t(elementId ? "mod.gutters.photo.element" : "mod.gutters.photo.measurement");
  // #1441: a photo the cloud refused carries its mark, as a visit's (the strip shows it and «Повторить»). #1523: the address as
  // kept — the strip reads it by the same rule (liveUri) at every render, so a web photo revived from IndexedDB shows up; #4628: in the cloud or not
  const photos = photosOf(store.db, measurementId, elementId).map(stripPhotoOf);
  const add = (uri?: string) => {
    madeHere(uri);
    // #5473: a batch of photos takes this «Вернуть» into its one toast (a single photo says nothing here, as before)
    return asUndo(addPhoto(store, { id: Crypto.randomUUID(), measurementId, elementId, uri, at: new Date().toISOString() })) ?? undefined;
  };
  // as a visit's photo (#1431): what happens is said — sent again, or queued without the network (rule 6), with «Отменить»
  const retry = (id: string) => {
    const undo = retryPhoto(store, id);
    if (undo) toast.show(store.online ? t("photoUp.retried") : t("offline.queued"), undo);
  };
  const remove = (id: string) => {
    const undo = removePhoto(store, id);
    onRemoved?.();
    if (undo) toast.show(t("photo.deleted"), undo);
  };
  if (framed) {
    return (
      <View style={{ gap: space[2] }} testID={testID}>
        <SectionTitle title={photos.length ? `${title} · ${photos.length}` : title} />
        <Card>
          <PhotoStrip photos={photos} onAdd={readOnly ? undefined : add} onRemove={readOnly ? undefined : remove} onRetry={readOnly ? undefined : retry} title={title} />
        </Card>
      </View>
    );
  }
  return (
    <View style={{ gap: space[2] }} testID={testID}>
      <T v="caption" tone="mut" w="semibold">{`${title} · ${photos.length}`}</T>
      <PhotoStrip photos={photos} onAdd={readOnly ? undefined : add} onRemove={readOnly ? undefined : remove} onRetry={readOnly ? undefined : retry} title={title} />
    </View>
  );
}
