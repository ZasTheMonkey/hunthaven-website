const SUPABASE_URL = 'https://teohfzegpoxzimfsmviy.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRlb2hmemVncG94emltZnNtdml5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY0NjU3NTQsImV4cCI6MjA5MjA0MTc1NH0.9AVp5qsV8MFLhRtYuMkgybubLBX7-lA_VC-hyA5HYRw';

// Reuse one Auth client per project across navigation and portal integrations.
(function(){const clients=new Map();window.LeaseWildGetClient=function(url,key){if(!clients.has(url))clients.set(url,supabase.createClient(url,key));return clients.get(url)};}());

// Financial portals are intended for direct navigation, including hosts where
// custom response headers are unavailable. Cloudflare also denies framing.
if (window.top !== window.self) document.documentElement.style.setProperty('display', 'none', 'important');
