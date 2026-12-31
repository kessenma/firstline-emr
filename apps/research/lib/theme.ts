// Light or dark before first paint: the saved choice (ThemeToggle), else the system setting.
// Inlined into <head> by app/layout.tsx. Kept out of the 'use client' toggle so the server
// layout gets the string itself.
export const THEME_SCRIPT = `try{var t=localStorage.getItem('theme');var d=t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',d)}catch(e){}`;
