-- Allow staged upgrades: Free -> Toko restores paused cashiers on the primary branch;
-- Toko -> Multi-cabang later restores the retained extra branches and their assignments.
create or replace function private.restore_trial_resources_after_upgrade()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if new.plan='multi' and old.plan is distinct from 'multi' then
    perform private.restore_trial_resources(new.id);
    if old.trial_status='expired' then
      update public.stores set trial_status='converted' where id=new.id and trial_status='expired';
    end if;
  elsif new.plan='toko' and old.plan is distinct from 'toko' and old.trial_status='expired' then
    perform private.restore_trial_resources(new.id);
    update public.stores set trial_status='converted' where id=new.id and trial_status='expired';
  end if;
  return new;
end;
$function$;
revoke all on function private.restore_trial_resources_after_upgrade() from public,anon,authenticated;
drop trigger if exists restore_trial_resources_after_upgrade on public.stores;
create trigger restore_trial_resources_after_upgrade
after update of plan on public.stores
for each row execute function private.restore_trial_resources_after_upgrade();
