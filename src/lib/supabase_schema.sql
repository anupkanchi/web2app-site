-- =========================================================
-- Web2App Studio - Complete Supabase Database Schema
-- Run this in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/gkmhmuaoztrnqgjjtzsj/sql
-- =========================================================

-- 1. Projects Table
CREATE TABLE IF NOT EXISTS public.projects (
  id TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "userEmail" TEXT,
  "appName" TEXT NOT NULL,
  "websiteUrl" TEXT NOT NULL,
  "shortDescription" TEXT DEFAULT '',
  "developerName" TEXT DEFAULT 'web2app.site',
  "targetPlatform" TEXT DEFAULT 'both',
  "iconUrl" TEXT DEFAULT '',
  "splashScreen" JSONB DEFAULT '{"bgColor": "#0F172A", "durationSeconds": 2, "mode": "dark"}'::jsonb,
  "androidConfig" JSONB DEFAULT '{}'::jsonb,
  "iosConfig" JSONB DEFAULT '{}'::jsonb,
  permissions JSONB DEFAULT '{"camera": false, "microphone": false, "location": false, "photos": false, "notifications": true, "storage": false}'::jsonb,
  "webViewEngine" JSONB DEFAULT '{"javaScriptEnabled": true, "domStorageEnabled": true, "databaseEnabled": true, "allowFileAccess": true}'::jsonb,
  status TEXT DEFAULT 'draft',
  "reviewStatus" TEXT DEFAULT 'approved',
  "rejectionReason" TEXT,
  "rejectionCategory" TEXT,
  "changesRequestedNote" TEXT,
  "automatedCheck" JSONB DEFAULT '{}'::jsonb,
  "internalNotes" JSONB DEFAULT '[]'::jsonb,
  "createdAt" TIMESTAMPTZ DEFAULT NOW(),
  "lastModified" TIMESTAMPTZ DEFAULT NOW(),
  "lastBuildId" TEXT
);

-- 2. Builds Table
CREATE TABLE IF NOT EXISTS public.builds (
  id TEXT PRIMARY KEY,
  "projectId" TEXT REFERENCES public.projects(id) ON DELETE CASCADE,
  "appName" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "userEmail" TEXT,
  platform TEXT NOT NULL,
  format TEXT NOT NULL,
  version TEXT DEFAULT '1.0.0',
  status TEXT NOT NULL,
  progress INTEGER DEFAULT 0,
  "currentStepText" TEXT,
  "startedAt" TIMESTAMPTZ DEFAULT NOW(),
  "completedAt" TIMESTAMPTZ,
  "durationSeconds" INTEGER DEFAULT 0,
  "cpuUsage" TEXT,
  "memoryUsage" TEXT,
  logs JSONB DEFAULT '[]'::jsonb,
  artifacts JSONB DEFAULT '[]'::jsonb,
  error TEXT
);

-- 3. Notifications Table
CREATE TABLE IF NOT EXISTS public.notifications (
  id TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT DEFAULT 'info',
  read BOOLEAN DEFAULT FALSE,
  "actionUrl" TEXT,
  "createdAt" TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Announcements Table
CREATE TABLE IF NOT EXISTS public.announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT DEFAULT 'info',
  "startDate" TIMESTAMPTZ DEFAULT NOW(),
  "endDate" TIMESTAMPTZ,
  "isActive" BOOLEAN DEFAULT TRUE,
  "createdAt" TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Reports Table
CREATE TABLE IF NOT EXISTS public.reports (
  id TEXT PRIMARY KEY,
  "appId" TEXT NOT NULL,
  "appName" TEXT NOT NULL,
  "websiteUrl" TEXT NOT NULL,
  "reporterEmail" TEXT,
  reason TEXT NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'pending',
  "createdAt" TIMESTAMPTZ DEFAULT NOW(),
  "resolvedAt" TIMESTAMPTZ,
  "resolutionNote" TEXT
);

-- 6. Appeals Table
CREATE TABLE IF NOT EXISTS public.appeals (
  id TEXT PRIMARY KEY,
  "appId" TEXT NOT NULL,
  "appName" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "userEmail" TEXT NOT NULL,
  reason TEXT NOT NULL,
  "additionalInfo" TEXT,
  status TEXT DEFAULT 'pending',
  "adminResponse" TEXT,
  "createdAt" TIMESTAMPTZ DEFAULT NOW(),
  "resolvedAt" TIMESTAMPTZ
);

-- 7. Audit Logs Table
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id TEXT PRIMARY KEY,
  "adminId" TEXT NOT NULL,
  "adminEmail" TEXT NOT NULL,
  action TEXT NOT NULL,
  "targetType" TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  "targetName" TEXT NOT NULL,
  reason TEXT,
  "previousStatus" TEXT,
  "newStatus" TEXT,
  timestamp TIMESTAMPTZ DEFAULT NOW(),
  "ipAddress" TEXT,
  "userAgent" TEXT
);

-- 8. Security Events Table
CREATE TABLE IF NOT EXISTS public.security_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  severity TEXT DEFAULT 'low',
  details TEXT NOT NULL,
  "ipAddress" TEXT,
  timestamp TIMESTAMPTZ DEFAULT NOW(),
  resolved BOOLEAN DEFAULT FALSE
);

-- 9. Platform Settings Table
CREATE TABLE IF NOT EXISTS public.platform_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  settings JSONB NOT NULL,
  "updatedAt" TIMESTAMPTZ DEFAULT NOW()
);

-- 10. Website Content Table
CREATE TABLE IF NOT EXISTS public.website_content (
  id TEXT PRIMARY KEY DEFAULT 'default',
  content JSONB NOT NULL,
  "updatedAt" TIMESTAMPTZ DEFAULT NOW()
);

-- 11. User Profiles Table
CREATE TABLE IF NOT EXISTS public.profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  role TEXT DEFAULT 'user',
  plan TEXT DEFAULT 'free',
  status TEXT DEFAULT 'active',
  "avatarUrl" TEXT,
  "twoFactorEnabled" BOOLEAN DEFAULT FALSE,
  "emailVerified" BOOLEAN DEFAULT TRUE,
  "createdAt" TIMESTAMPTZ DEFAULT NOW(),
  "lastLogin" TIMESTAMPTZ
);

-- Enable Row Level Security (RLS) and allow public read/write with anon key for this applet
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.builds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appeals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Permissive policies for anon/publishable key
CREATE POLICY "Allow all operations for anon" ON public.projects FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all operations for anon" ON public.builds FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all operations for anon" ON public.notifications FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all operations for anon" ON public.announcements FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all operations for anon" ON public.reports FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all operations for anon" ON public.appeals FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all operations for anon" ON public.audit_logs FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all operations for anon" ON public.security_events FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all operations for anon" ON public.platform_settings FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all operations for anon" ON public.website_content FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all operations for anon" ON public.profiles FOR ALL USING (true) WITH CHECK (true);
