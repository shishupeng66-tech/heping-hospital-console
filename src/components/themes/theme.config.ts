/**
 * Default theme that loads when no user preference is set
 * Change this value to set a different default theme
 */
export const DEFAULT_THEME = 'vercel';

/**
 * `name` is the only user-visible label; `value` is the internal theme id that
 * maps to `[data-theme='<value>']` in src/styles/themes/*.css and to the
 * `active_theme` cookie. Never change `value` for a rename: saved theme
 * preferences and the CSS selectors depend on it.
 */
export const THEMES = [
  {
    name: '暖陶橙',
    value: 'claude'
  },
  {
    name: '蓝紫',
    value: 'discord'
  },
  {
    name: '翡翠绿',
    value: 'supabase'
  },
  {
    name: '极简黑白',
    value: 'vercel'
  },
  {
    name: '石墨灰',
    value: 'mono'
  },
  {
    name: '素纸手账',
    value: 'notebook'
  },
  {
    name: '青柠绿',
    value: 'light-green'
  },
  {
    name: '禅意暖灰',
    value: 'zen'
  },
  {
    name: '星空暖橙',
    value: 'astro-vista'
  },
  {
    name: '松石绿',
    value: 'whatsapp'
  }
];
