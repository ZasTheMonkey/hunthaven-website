const SUPABASE_URL = 'https://kbkdfpmlyggfijkyjxoi.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_Q_jURQQCTqad2iY5KXXEew_-s70fPLm';

// Reuse one Auth client per project across navigation and portal integrations.
(function(){const clients=new Map();window.LeaseWildGetClient=function(url,key){if(!clients.has(url))clients.set(url,supabase.createClient(url,key));return clients.get(url)};}());

// Financial portals are intended for direct navigation, including hosts where
// custom response headers are unavailable. Cloudflare also denies framing.
if (window.top !== window.self) document.documentElement.style.setProperty('display', 'none', 'important');
