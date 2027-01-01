-- Access lists only people above viewer. Removed people are deleted instead of kept inactive.
delete from access where not active;
alter table access drop column active;
