-- #4985 (founder 20.12.2026, #4912): a purchase order always shows prices, the tax at the bottom and the total. «Сейчас по
-- Калифорнии стандартный 10,25… должна быть возможность его менять всегда». The rate is the order's own:
--   * purchase_orders.tax_rate_ppm — the rate in ppm (10.25 % = 102500; ppm like jobs.tax_rate_ppm, #1219: 9.125 % fits),
--     not null, 10.25 % by default, 0…1 000 000. No sums on the server: the subtotal, the tax (once, on the subtotal) and the
--     total are the engine's (poTotals) from the lines' costs, which only who sees costs reads.
--   * an older phone sends no rate: a new order gets 10.25 %, an order it saves keeps the rate it has (its upsert does not
--     name the column). The existing orders get 10.25 % (the default fills them; nothing is rewritten by hand).
--   * who changes it: whoever writes the order (owner / admin / office — purchase_orders_update, unchanged); t26_po_guard
--     already keeps a received or cancelled order as it is; an open one (draft, sent, partially_received) takes a new rate. The tech reads it with his order (not a secret: no prices).
--   * print_prices stays (the app stops reading and writing it); its drop is rule 16 step 2, a separate task.
-- Rule 16: one new column, nothing renamed or dropped. Rule 18: no new function.
alter table public.purchase_orders
  add column if not exists tax_rate_ppm int not null default 102500
    constraint purchase_orders_tax_rate_ppm_check check (tax_rate_ppm between 0 and 1000000);
grant insert (tax_rate_ppm), update (tax_rate_ppm) on public.purchase_orders to authenticated;
