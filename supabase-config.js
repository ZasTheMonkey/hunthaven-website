const SUPABASE_URL = 'https://kbkdfpmlyggfijkyjxoi.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_Q_jURQQCTqad2iY5KXXEew_-s70fPLm';

// Reuse one Auth client per project across navigation and portal integrations.
(function(){const clients=new Map();window.LeaseWildGetClient=function(url,key){if(!clients.has(url))clients.set(url,supabase.createClient(url,key));return clients.get(url)};}());
