/*
 * `/tools` is the site's: the free tools, a kanban
 * board, a business days calculator and an MCP config generator, each at
 * `/tools/<slug>` — so the word is refused as a workspace's address. The
 * list as migration 354 left it, and one word. As with `download`, a
 * workspace that already has the word keeps it, so before this goes live
 * we confirm no workspace in production is called "tools".
 */
create or replace function workspace_slug_allowed(p_slug text) returns boolean
language sql immutable set search_path = public as $$
  select p_slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'
     and p_slug not in (
       'api', 'auth', 'mcp', 'health', 'assets', 'static', 'files', 'cdn',
       'invite', 'join', 'welcome', 'signup', 'signin', 'sign-in', 'sign-up',
       'login', 'logout', 'forgot', 'reset', 'oauth', 'admin', 'settings',
       'notifications', 'members', 'chat', 'search', 'projects', 'new',
       'help', 'about', 'pricing', 'blog', 'docs', 'status', 'www', 'app',
       'tuff', 'usetuff', 'sw', 'manifest', 'favicon', 'robots', 'sitemap',
       'privacy', 'terms', 'legal', 'verify',
       'compare', 'for', 'refunds', 'alternatives',
       'agent-board', 'appsumo', 'changelog', 'download', 'tools')
$$;
