-- CEO Command Center ← VCG FundOS
-- ------------------------------------------------------------------
-- Run this once in the FundOS Supabase project's SQL editor. It adds one
-- read-only function, command_center_snapshot(), that the command center
-- calls with FundOS's anon key plus a secret token. Nothing in FundOS
-- changes, and no service-role key leaves FundOS.
--
-- After running it, set the token (pick 32+ random characters, e.g. from
-- `openssl rand -hex 24`, and keep a copy for the command center):
--
--   insert into command_center.settings (id, token_hash)
--   values (1, extensions.crypt('PASTE-YOUR-TOKEN', extensions.gen_salt('bf')))
--   on conflict (id) do update set token_hash = excluded.token_hash;
--
-- Then in the command center: open the Fund I business → Add a connection →
-- My Supabase app. Use the FundOS project URL, its anon key and the token.
-- "Entity reference" = the fund's name (e.g. VCG Veterans Housing Fund I) or
-- its id. Leave it blank to roll up every fund in FundOS.
--
-- What it returns, per fund (or summed across matched funds):
--   metrics      target raise, committed, % of target, called/funded,
--                unfunded, distributed, committed investors, open capital
--                call balance, subscriptions awaiting review,
--                accreditations expiring in 60 days, CRM pipeline
--   obligations  open compliance items (Form D, state notices, custom),
--                issued capital calls with money outstanding,
--                accreditations expiring in the next 90 days

create extension if not exists pgcrypto with schema extensions;

create schema if not exists command_center;
revoke all on schema command_center from public, anon, authenticated;

create table if not exists command_center.settings (
  id int primary key default 1 check (id = 1),
  token_hash text not null
);
revoke all on command_center.settings from public, anon, authenticated;

create or replace function public.command_center_snapshot(p_token text, p_entity text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_hash        text;
  v_funds       uuid[];
  v_orgs        uuid[];
  v_target      numeric;
  v_committed   numeric;
  v_contributed numeric;
  v_unfunded    numeric;
  v_distributed numeric;
  v_investors   int;
  v_call_out    numeric;
  v_subs        int;
  v_accr        int;
  v_pipeline    numeric;
  v_metrics     jsonb;
  v_obligations jsonb;
begin
  select token_hash into v_hash from command_center.settings where id = 1;
  if v_hash is null or p_token is null or crypt(p_token, v_hash) <> v_hash then
    raise exception 'invalid token' using errcode = '28000';
  end if;

  select array_agg(id), array_agg(distinct organization_id)
    into v_funds, v_orgs
    from funds
   where p_entity is null
      or id::text = p_entity
      or lower(name) = lower(trim(p_entity));

  if v_funds is null then
    raise exception 'No fund in FundOS matches "%"', p_entity;
  end if;

  -- Capital position (accepted commitments and the append-only ledger)
  select coalesce(sum(target_size), 0) into v_target from funds where id = any(v_funds);

  select coalesce(sum(committed), 0), coalesce(sum(contributed), 0),
         coalesce(sum(greatest(unfunded, 0)), 0), coalesce(sum(distributed), 0),
         count(distinct investor_id) filter (where committed > 0)
    into v_committed, v_contributed, v_unfunded, v_distributed, v_investors
    from capital_accounts
   where fund_id = any(v_funds);

  select coalesce(sum(s.outstanding), 0) into v_call_out
    from capital_call_status s
    join capital_calls c on c.id = s.call_id
   where c.fund_id = any(v_funds) and c.status = 'issued' and s.outstanding > 0;

  select count(*) into v_subs
    from subscriptions
   where fund_id = any(v_funds) and status = 'submitted';

  -- Investors and the pipeline live at the organization level in FundOS,
  -- so these two cover every fund in the matched organization(s).
  select count(*) into v_accr
    from investors
   where organization_id = any(v_orgs)
     and accreditation_status = 'verified'
     and accreditation_expires_at between current_date and current_date + 60
     and stage in ('soft_circled', 'docs_sent', 'committed', 'funded');

  select coalesce(sum(target_amount), 0) into v_pipeline
    from investors
   where organization_id = any(v_orgs)
     and stage in ('qualified', 'due_diligence', 'soft_circled', 'docs_sent');

  v_metrics := jsonb_build_array(
    jsonb_build_object('key', 'fund_target', 'label', 'Target raise', 'value', v_target, 'unit', 'usd'),
    jsonb_build_object('key', 'committed_capital', 'label', 'Committed capital', 'value', v_committed, 'unit', 'usd'),
    jsonb_build_object('key', 'pct_of_target', 'label', 'Committed vs. target',
                       'value', case when v_target > 0 then round(v_committed / v_target * 100, 1) else 0 end, 'unit', 'percent'),
    jsonb_build_object('key', 'capital_contributed', 'label', 'Capital funded', 'value', v_contributed, 'unit', 'usd'),
    jsonb_build_object('key', 'unfunded_commitments', 'label', 'Unfunded commitments', 'value', v_unfunded, 'unit', 'usd'),
    jsonb_build_object('key', 'distributions', 'label', 'Distributions paid', 'value', v_distributed, 'unit', 'usd'),
    jsonb_build_object('key', 'committed_investors', 'label', 'Committed investors', 'value', v_investors, 'unit', 'count'),
    jsonb_build_object('key', 'capital_call_outstanding', 'label', 'Open capital call balance', 'value', v_call_out, 'unit', 'usd'),
    jsonb_build_object('key', 'subscriptions_pending', 'label', 'Subscriptions awaiting review', 'value', v_subs, 'unit', 'count'),
    jsonb_build_object('key', 'accreditations_expiring', 'label', 'Accreditations expiring (60d)', 'value', v_accr, 'unit', 'count'),
    jsonb_build_object('key', 'investor_pipeline', 'label', 'Investor pipeline (org-wide)', 'value', v_pipeline, 'unit', 'usd')
  );

  select coalesce(jsonb_agg(o order by o->>'due_date'), '[]'::jsonb) into v_obligations
  from (
    -- Compliance items FundOS already tracks (Form D, state notices, custom)
    select jsonb_build_object(
             'id', 'compliance:' || ci.id,
             'title', ci.title || case when ci.state ~ '^[A-Z]{2}$' then ' (' || ci.state || ')' else '' end,
             'category', 'compliance',
             'due_date', to_char(ci.due_date, 'YYYY-MM-DD'),
             'status', case when ci.status = 'open' then 'open' else 'done' end,
             'owner', null) as o
      from compliance_items ci
     where ci.fund_id = any(v_funds)
       and (ci.status = 'open' or ci.completed_on >= current_date - 30)

    union all

    -- Issued capital calls that still have money outstanding
    select jsonb_build_object(
             'id', 'capital_call:' || c.id,
             'title', 'Capital call #' || c.call_number || ' due: ' ||
                      to_char(sum(s.outstanding), 'FM$999,999,999,990') || ' outstanding',
             'category', 'investor',
             'due_date', to_char(c.due_date, 'YYYY-MM-DD'),
             'status', 'open',
             'owner', null)
      from capital_calls c
      join capital_call_status s on s.call_id = c.id
     where c.fund_id = any(v_funds) and c.status = 'issued'
     group by c.id, c.call_number, c.due_date
    having sum(s.outstanding) > 0

    union all

    -- Accreditation renewals for investors who are in or close to the fund
    select jsonb_build_object(
             'id', 'accreditation:' || i.id,
             'title', 'Accreditation expires: ' || i.display_name,
             'category', 'compliance',
             'due_date', to_char(i.accreditation_expires_at, 'YYYY-MM-DD'),
             'status', 'open',
             'owner', null)
      from investors i
     where i.organization_id = any(v_orgs)
       and i.accreditation_status = 'verified'
       and i.accreditation_expires_at between current_date and current_date + 90
       and i.stage in ('soft_circled', 'docs_sent', 'committed', 'funded')
  ) q;

  return jsonb_build_object('metrics', v_metrics, 'obligations', v_obligations);
end;
$$;

revoke all on function public.command_center_snapshot(text, text) from public, authenticated;
grant execute on function public.command_center_snapshot(text, text) to anon;
