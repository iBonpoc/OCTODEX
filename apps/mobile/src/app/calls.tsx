import { Redirect } from "expo-router";

/** The old «Звонки» address: the calls are a view of «Сообщения» now (docs/specs/87 §3). Kept for old links. */
export default function Calls() {
  return <Redirect href={"/messages?view=calls&from=more" as never} />;
}
