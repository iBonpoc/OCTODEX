-- #2656 (the tail of #2478, spec 65 §3.5): close the old reopen_estimate(id, reason) for the app.
-- rule16: step 2 (reopen_estimate для приложения, step 1 — #2658, 20261117700000_reopen_signed_estimate).
-- reopen_estimate takes off ANY client signature without checking which one the phone saw: the cloud save of older
-- builds (before #2658) called it for an edit made without the network while the client signed meanwhile — a newer
-- signature lost without a word. Every build since #2658 calls reopen_signed_estimate (the option the phone saw signed);
-- the release went out long ago (OTA from main). The function stays (no drop): only the app's right to run it is taken;
-- a queued op of an older build gets 42501 — a refusal card in the app, never a silent loss.
-- Rule 18: public / anon had no right already (20261105240000); now authenticated neither. service_role keeps it.

revoke all on function public.reopen_estimate(uuid, text) from public, anon, authenticated;
