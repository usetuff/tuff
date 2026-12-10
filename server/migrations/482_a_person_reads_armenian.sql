/*
 * Armenian, a thirteenth language a person can read the product in —
 * `docs/specs/languages.md`: `hy`, Eastern Armenian as Armenia writes it.
 *
 * Only what somebody reads the product in, as migration 478 was. The mail,
 * the pushes and a new project's contents stay in English, French and
 * Portuguese, and the server reads `hy` as English there (`asLanguage` in
 * `words.ts`). A feedback page's visitor (migration 201) keeps the three.
 *
 * Nothing is rewritten — every row already says one of the twelve or null.
 */
alter table app_user drop constraint app_user_language_check;
alter table app_user add constraint app_user_language_check
  check (language in ('en', 'fr', 'pt', 'es', 'it', 'ru', 'uk', 'tr', 'id', 'ko', 'zh-CN', 'zh-TW', 'hy'));
