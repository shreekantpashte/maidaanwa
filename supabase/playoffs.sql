-- IPL-style playoffs. Run after short-matches.sql; running it again does no harm.
-- (A super-over winner in a level league match is in save_match, in short-matches.sql.)

alter table matches drop constraint if exists matches_stage_check;
alter table matches add constraint matches_stage_check check (stage in ('group','quarter','semi','q1','elim','q2','third','final'));

-- A result is locked when a match of a later step exists: Qualifier 2 is made from Qualifier 1 and the Eliminator.
create or replace function stage_no(s text) returns int language sql immutable as
$$ select case s when 'group' then 0 when 'quarter' then 1 when 'semi' then 2 when 'q1' then 2 when 'elim' then 2 when 'q2' then 3 else 4 end $$;
