-- #5555 PR 4: the client's page /p/ gets the photo of the house under the drawing (20261226580000: a page of the document keeps the file's id, never an address).
-- The Edge Function portal-photo (verify_jwt = false: the client has no account, the /p/ token is the key — as stripe-pay) calls, as service_role:
-- * public.portal_photo_open(token, page) — which file the page of THIS estimate shows, checked HERE:
--     the token → its estimate; the page of the version the client is shown now (the conditions and the version are those of app.portal_estimate_base, and T831 compares
--     the two in every state); the file's id — from that page of the document, never from the request; the file — of the estimate's company, the cut copy of a
--     measurement (kind 'drawing'), stored, not removed, under its own name.
--     …and OF THE HOUSE OF THIS ESTIMATE. The id in the document proves nothing: a draft with the photo of one house is given to another client, or an employee writes in the
--     id of a file he does not see. The measurement's house (its own, else its lead's) is the estimate's house, and that house is of the estimate's client: the base does not
--     hold an estimate's house and client together, a draft may have changed the client alone. Strict by the house, not by the client: of a client's two houses the other
--     one's photo is a wrong document. A measurement without a house at all (its lead has none either) — by the client of its lead. Not certain — no photo, the drawing stands.
--     {path, file} — give it; {wait} — too often, seconds; null — no photo, whatever the reason: a stranger learns nothing.
--   Only what the page asks for: opening it here is not a view (no «viewed», no notification).
--   The limit: 60 in 10 minutes for a link (four pages, fifteen openings). Counted after the link is found: a made-up link writes no row and costs as much as at portal_estimate.
--   Counted before the page is looked for, a page that is not there too: finding it reads a document of up to 512 KB, and who has the link could ask for that without end.
--   The client's page asks only for pages that have a photo; past the limit he sees the drawing on white.
-- A copy of a removed measurement is given on: the client has the document already. A removed file is not.
-- Rule 16: one new function. Rule 18: revoked from everyone, granted to service_role. Tests: core_rls.sql T831, apps/mobile/test/portalPhotoFn.test.ts.
create function public.portal_photo_open(p_token text, p_page text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  e      public.estimates;
  v_wait int;
  v_file text;
  r      jsonb;
begin
  if p_token is null or p_page is null then return null; end if;
  select * into e from public.estimates where id = app.estimate_of_token(p_token) and deleted_at is null;
  if not found or app.company_closed(e.company_id) or e.status in ('draft', 'declined') or not app.estimate_link_open(e) then
    return null;
  end if;
  v_wait := app.rate_take(array['page_photo:' || encode(sha256(convert_to(p_token, 'UTF8')), 'hex')], array[60], interval '10 minutes');
  if v_wait is not null then return jsonb_build_object('wait', v_wait); end if;
  -- the pages as the client reads them (app.client_doc gives the same)
  select g.value #>> '{photo,file}' into v_file
    from public.estimate_versions v
         cross join lateral jsonb_array_elements(app.doc_pages(case when jsonb_typeof(v.calc_inputs -> 'pages') = 'array' then v.calc_inputs -> 'pages' else '[]'::jsonb end)) g
   where v.id = coalesce(e.sent_version_id, e.current_version_id) and v.estimate_id = e.id and v.company_id = e.company_id
     and g.value ->> 'id' = p_page;
  if v_file is null then return null; end if;
  select jsonb_build_object('path', f.storage_key, 'file', f.id) into r
    from public.files f
   where f.id = v_file::uuid and f.company_id = e.company_id and f.kind = 'drawing' and f.measurement_id is not null
     and f.deleted_at is null and f.upload_status = 'uploaded'
     and exists (select 1 from public.gutter_measurements m
                        join public.properties h on h.id = e.property_id and h.company_id = e.company_id and h.customer_id = e.customer_id
                        left join public.leads l on l.id = m.lead_id and l.company_id = m.company_id
                  where m.id = f.measurement_id and m.company_id = e.company_id   -- a removed one too
                    and case when coalesce(m.property_id, l.property_id) is not null then coalesce(m.property_id, l.property_id) = e.property_id
                             else l.customer_id = e.customer_id end)
     and f.storage_key = f.company_id::text || '/' || f.id::text || '.jpg';   -- its own object: the name the app gives it (cloud/ops.ts uploadPhoto)
  return r;
end;
$$;
revoke all on function public.portal_photo_open(text, text) from public, anon, authenticated;
grant execute on function public.portal_photo_open(text, text) to service_role;
