-- Security questions are no longer asked on the invitation form or checked anywhere: empty the
-- stored questions and answers. The table stays defined until a later release, so a server that
-- goes back to the release before this one keeps working.
-- gate: allow-auto-apply — removes every row of security_questions and touches no other table; no route reads them, no backup holds them and no phone syncs them.
DELETE FROM "security_questions";
