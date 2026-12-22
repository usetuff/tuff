/*
 * A deleted task's place under its labels goes when the task goes.
 *
 * `task_label` named its task with a plain foreign key (053), and nothing
 * takes a single task's rows out of it: only `purge_project_rows` does,
 * for a whole project. So a deleted task that carried a label could never
 * be cleared, however old, and each pass of `purge_deleted` met it, gave
 * up the bulk delete of `task` and went row by row.
 *
 * The key cascades now, as the label's own has since 109 and as every
 * other row that only says something about one task does (158 and after).
 * Not a `delete from task_label` in `purge_deleted`: that would take the
 * labels off before it is known that the task can go, so one something
 * live still names would stay without its labels; it would have to say
 * again, beside the delete of the tasks, which ones wait for their date
 * (`task_waits_to_open`, 516); and any other way a task's row goes would
 * need it too. A cascade is in the same statement as the row, or not at
 * all.
 *
 * What it takes is the link, `task_label`, never the label, and only of a
 * task whose own row is being deleted. The cascade reads by
 * `task_label_once`, which leads with the task.
 *
 * `purge_deleted` is 516's but for the delete it falls back to, row by
 * row. That one named the row by where it lay and nothing else. Before
 * Postgres 17.7 a delete by place that had waited for somebody's change to
 * the row did not ask the place again, and took the row as changed: a task
 * being put back at that very moment went although it was no longer
 * deleted. Since 17.7 it finds the row moved and takes nothing; a server
 * of one's own may be older. A labelled one was shielded by the plain key;
 * now it is not. The delete repeats what the row was chosen by, deleted, past its
 * days and not waiting for its date, which is asked again of the row as it
 * is after the wait, and counts what it took. The warning, the keep and
 * the bulk delete, which always asked, are as they were.
 *
 * Rows: none changed by this file. The tasks that have waited are cleared
 * by the worker's next clear-out. Locks: `task_label` and `task`
 * exclusively, for the key's check of the labels there are.
 */

set local lock_timeout = '3s';

alter table task_label
  drop constraint task_label_task_id_fkey,
  add constraint task_label_task_id_fkey foreign key (task_id) references task(id) on delete cascade;

/* Migration 516's, the delete row by row asking again what the row was chosen by. */
create or replace function purge_deleted(p_days int default 30)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t text;
  todo text[];
  left_over text[];
  moved boolean;
  n integer;
  total integer := 0;
  kept integer := 0;
  gone uuid;
  r record;
  waits text;
begin
  for gone in
    select id from project
    where deleted_at is not null and deleted_at < now() - (p_days || ' days')::interval
  loop
    begin
      perform purge_project_rows(gone);
      total := total + 1;
    exception when others then
      raise warning 'purge: project % could not go: %', gone, sqlerrm;
    end;
  end loop;

  /* Still waiting, past their days and seven more: cleared, and said. */
  select count(*) into n
  from task w join project p on p.id = w.project_id
  where w.deleted_at is not null and w.deleted_at < now() - ((p_days + 7) || ' days')::interval
    and w.parent_id is null and w.repeat is not null and w.repeat_on_date and w.repeat_at is null
    and p.deleted_at is null and p.archived_at is null
    and not task_withdrawn(w.id, w.workspace_id, w.deleted_at);
  if n > 0 then
    raise warning 'purge: % repeating tasks still waiting for their date are cleared without their next one, seven days past their own', n;
  end if;

  select array_agg(c.table_name::text) into todo
  from information_schema.columns c
  join information_schema.tables tb
    on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
  where c.table_schema = 'public' and c.column_name = 'deleted_at';

  loop
    moved := false;
    left_over := '{}';
    foreach t in array todo loop
      waits := case when t = 'task' then format(' and not task_waits_to_open(id, %s)', p_days) else '' end;
      begin
        execute format(
          'delete from %I where deleted_at is not null and deleted_at < now() - $1', t) || waits
          using (p_days || ' days')::interval;
        get diagnostics n = row_count;
        total := total + n;
        moved := true;
      exception when foreign_key_violation then
        left_over := left_over || t;
      end;
    end loop;
    todo := left_over;
    exit when cardinality(todo) = 0;
    if not moved then
      -- Row by row, keeping what something live still names.
      foreach t in array todo loop
        waits := case when t = 'task' then format(' and not task_waits_to_open(id, %s)', p_days) else '' end;
        for r in execute format(
          'select ctid from %I where deleted_at is not null and deleted_at < now() - $1', t) || waits
          using (p_days || ' days')::interval
        loop
          begin
            execute format(
              'delete from %I where ctid = $1 and deleted_at is not null and deleted_at < now() - $2', t) || waits
              using r.ctid, (p_days || ' days')::interval;
            get diagnostics n = row_count;
            total := total + n;
          exception when foreign_key_violation then
            kept := kept + 1;
          end;
        end loop;
      end loop;
      exit;
    end if;
  end loop;
  if kept > 0 then
    raise notice 'purge: % rows past their days are still named by something live, and stay', kept;
  end if;
  return total;
end $$;
