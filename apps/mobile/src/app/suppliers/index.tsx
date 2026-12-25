import { Redirect } from "expo-router";

/** The old «Поставщики» address: the suppliers are a view of «Закупки» now (docs/specs/87 §3). Kept for old links. */
export default function Suppliers() {
  return <Redirect href={"/purchase-orders?view=suppliers&from=more" as never} />;
}
