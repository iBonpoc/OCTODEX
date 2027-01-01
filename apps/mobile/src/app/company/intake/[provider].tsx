/** `/company/intake/<provider>` (#5582): a service that is set up by steps of its own; so far one — Thumbtack */
import { Redirect, useLocalSearchParams } from "expo-router";
import { ThumbtackScreen } from "@/features/ThumbtackScreen";

export default function IntakeProvider() {
  const { provider } = useLocalSearchParams<{ provider: string }>();
  return provider === "thumbtack" ? <ThumbtackScreen /> : <Redirect href="/company/intake" />;
}
