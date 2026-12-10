/*
 * Nine more languages a person can read the product in —
 * `docs/specs/languages.md`: Spanish, Italian, Russian, Ukrainian,
 * Turkish, Indonesian, Korean, and Chinese in its simplified and
 * traditional scripts, `zh-CN` and `zh-TW`, the only two codes with a
 * region, because they are two written languages and not one.
 *
 * Only what somebody reads the product in (migration 142). The mail, the
 * pushes and a new project's contents are written in English, French and
 * Portuguese, and `language_of` answers the column as it is: the server
 * reads anything else as English there (`asLanguage` in `words.ts`). A
 * feedback page's visitor (migration 201) keeps the three, since what is
 * kept for them is only what their mail is written in.
 *
 * Nothing is rewritten — every row already says `en`, `fr`, `pt` or null.
 */
alter table app_user drop constraint app_user_language_check;
alter table app_user add constraint app_user_language_check
  check (language in ('en', 'fr', 'pt', 'es', 'it', 'ru', 'uk', 'tr', 'id', 'ko', 'zh-CN', 'zh-TW'));
