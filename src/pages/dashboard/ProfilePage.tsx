import { useRef, useState, type ComponentType, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useChildren } from "@/hooks/useChildren";
import { usePreferences, type ThemePreference } from "@/hooks/usePreferences";
import { useTheme } from "@/hooks/useTheme";
import { useNotificationPrefs } from "@/hooks/useNotificationPrefs";
import { featureTipForDay, usePremium } from "@/hooks/usePremium";
import { useCurrentRoleQuery } from "@/hooks/useCurrentRole";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { User, Users, LogOut, Baby, ClipboardList, ChevronDown, Bell, HelpCircle, Shield, Download, Trash2, Moon, MoonStar, Sun, SunMoon, Monitor, Sparkles, ChevronRight, SlidersHorizontal, Bot } from "lucide-react";
import PediatricianExport from "@/components/PediatricianExport";
import ExportHistory from "@/components/ExportHistory";
import PartnerManagement from "@/components/PartnerManagement";
import { TrackingScheduleSettings } from "@/components/TrackingScheduleSettings";
import { PushNotificationSetting } from "@/components/PushNotificationSetting";
import { FeedbackDialog } from "@/components/FeedbackDialog";
import { OwnNameField } from "@/components/OwnNameField";
import { toast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { exportUserData, ExportReadError } from "@/lib/exportUserData";
import { useQueryClient } from "@tanstack/react-query";
import { countUnsyncedWrites } from "@/lib/offlineLogs";
import { formatClock } from "@/lib/trackingDay";
import { isNightModePreference, NIGHT_MODE_PREFERENCES, type NightModePreference } from "@/lib/nightMode";

const NIGHT_MODE_LABELS: Record<NightModePreference, string> = {
  off: "Off",
  auto: "Auto at night",
  on: "Always on",
};

const THEME_LABELS: Record<ThemePreference, string> = {
  light: "Light theme",
  dark: "Dark theme",
  system: "Matches your device",
};

function SettingsSection({
  icon: Icon,
  title,
  summary,
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  summary?: string;
  children: ReactNode;
}) {
  return (
    <Collapsible className="space-y-3">
      <Card className="border-0 bg-muted/50">
        {/* `group` scopes the chevron to this trigger; an ancestor
            [data-state=open] selector would also match a nested section's
            open state. */}
        <h2 className="m-0 text-base font-normal">
          <CollapsibleTrigger className="group flex w-full items-center gap-3 p-4 text-left rounded-lg touch-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
            <span className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5 text-primary" />
            </span>
            <span className="block flex-1 min-w-0">
              <span className="block font-semibold text-sm">{title}</span>
              {summary && (
                <span className="block text-xs text-muted-foreground mt-0.5 truncate">{summary}</span>
              )}
            </span>
            <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0 transition-transform group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
        </h2>
      </Card>
      <CollapsibleContent className="space-y-3">{children}</CollapsibleContent>
    </Collapsible>
  );
}

const MUTABLE_CATEGORIES = [
  {
    category: "milestones",
    label: "Milestones",
    description: "Month birthdays and what's coming next",
  },
  {
    category: "reminders",
    label: "Routine reminders",
    description: "Nudges for naps, feeds, and diaper checks",
  },
  {
    category: "insights",
    label: "Insights",
    description: "Summaries of your baby's patterns",
  },
  {
    category: "reactivation",
    label: "Welcome-back notes",
    description: "A friendly hello when you've been away",
  },
  {
    category: "finance",
    label: "Baby Future Fund",
    description: "A heads-up when it's a good time to open an account",
  },
] as const;

export default function ProfilePage() {
  const { user, signOut } = useAuth();
  const { children, activeChild } = useChildren();
  const contextFirstName = activeChild?.name.split(" ")[0];
  const { isPremium, isLoading: planLoading } = usePremium();
  const { role, isResolved: roleResolved } = useCurrentRoleQuery(activeChild?.id);
  // A caregiver isn't the one who'd pay for Flare+, so the row waits for the
  // role and never shows to them.
  const showFlarePlus = !planLoading && (activeChild ? roleResolved && role !== "caregiver" : true);
  const { prefs, setPrefs } = usePreferences();
  const { theme, setTheme, nightMode, setNightMode } = useTheme();
  const {
    prefs: notifPrefs,
    isReady: notifPrefsReady,
    save: saveNotifPrefs,
  } = useNotificationPrefs();
  const [exportingData, setExportingData] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const queryClient = useQueryClient();
  const [unsyncedOnSignOut, setUnsyncedOnSignOut] = useState(0);

  // Signing out clears this phone's copy of everything, queued logs included,
  // so say so before it happens.
  const handleSignOut = () => {
    const unsynced = countUnsyncedWrites(queryClient);
    if (unsynced > 0) setUnsyncedOnSignOut(unsynced);
    else void signOut();
  };

  const handleExportData = async () => {
    if (!user) return;
    setExportingData(true);
    try {
      await exportUserData(user);
      toast({ title: "Your data is downloading." });
    } catch (err) {
      console.error("Export My Data failed", err);
      toast({
        title: "Export didn't finish",
        description:
          err instanceof ExportReadError
            ? `We couldn't read your ${err.failed.map((f) => f.label).join(", ")}, so nothing was downloaded. Check your connection and try again.`
            : "Something went wrong, so nothing was downloaded. Try again.",
        variant: "destructive",
      });
    } finally {
      setExportingData(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!user) return;
    setDeletingAccount(true);
    try {
      // Goes through the delete-account edge function so the user's objects in
      // every bucket listed in supabase/functions/_shared/storagePurge.ts are
      // purged via the Storage admin API before the DB rows are removed —
      // direct DELETE FROM storage.objects is blocked by the project's
      // protect_delete() trigger.
      const { error } = await supabase.functions.invoke("delete-account", {
        method: "POST",
      });
      if (error) throw error;
      await signOut();
    } catch (err) {
      console.error("Account deletion failed", err);
      toast({
        title: "We couldn't delete your account",
        description: "Check your connection and try again. If it keeps happening, email support@graceflare.com and we'll help.",
        variant: "destructive",
      });
    } finally {
      setDeletingAccount(false);
    }
  };

  const toggleCategory = (category: string, enabled: boolean) => {
    const others = notifPrefs.muted_categories.filter((c) => c !== category);
    saveNotifPrefs({ muted_categories: enabled ? others : [...others, category] });
  };
  // Toasts outlive the render that spawned them — an action that captured
  // toggleCategory directly would merge a stale muted_categories snapshot and
  // clobber any category the user changed while the toast was open. The ref
  // always points at the latest closure.
  const toggleCategoryRef = useRef(toggleCategory);
  toggleCategoryRef.current = toggleCategory;

  const handleCalmModeChange = (checked: boolean) => {
    setPrefs({ calmMode: checked });
    if (
      checked &&
      notifPrefsReady &&
      !notifPrefs.muted_categories.includes("reminders")
    ) {
      toast({
        title: "Calm mode is on",
        description: "Want fewer pings too?",
        action: (
          <ToastAction
            altText="Mute routine reminders"
            className="touch-target"
            onClick={() => toggleCategoryRef.current("reminders", false)}
          >
            Mute routine reminders
          </ToastAction>
        ),
      });
    }
  };

  const notificationsSummary = !notifPrefsReady
    ? undefined
    : !notifPrefs.push_enabled
      ? "Push off"
      : `Quiet ${formatClock(notifPrefs.quiet_start)}–${formatClock(notifPrefs.quiet_end)}`;
  const nightModeSummary =
    nightMode === "auto" ? " · Night mode at night" : nightMode === "on" ? " · Night mode on" : "";
  const preferencesSummary = `${THEME_LABELS[theme]}${nightModeSummary}${prefs.calmMode ? " · Calm mode on" : ""}`;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <User className="w-7 h-7 text-primary" /> Profile & Settings
        </h1>
      </div>

      {/* Account info */}
      <Card className="border-0 bg-muted/50">
        <CardContent className="p-4 space-y-2">
          <OwnNameField />
          <p className="text-sm font-semibold pt-2">{user?.email}</p>
          {children.length > 0 && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Baby className="w-4 h-4" />
              {children.map((c) => c.name).join(", ")}
            </div>
          )}
        </CardContent>
      </Card>

      {showFlarePlus && (
        <Card className="border-0 bg-card">
          <CardContent className="p-0">
            <Link
              to="/upgrade"
              className="flex items-center gap-3 p-4 active:scale-[0.99] transition-transform touch-target"
            >
              <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm">Flare+</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {isPremium ? featureTipForDay(new Date()) : "See everything Flare+ includes"}
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
            </Link>
          </CardContent>
        </Card>
      )}

      <div className="space-y-3">
        <SettingsSection icon={Users} title="Family & sharing" summary="Partners and caregivers">
          <PartnerManagement />
        </SettingsSection>

        <SettingsSection icon={Bell} title="Notifications" summary={notificationsSummary}>
          <Card className="border-0 bg-muted/50">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-primary" />
                  <div>
                    <p className="text-sm font-medium">Bell icon</p>
                    <p className="text-xs text-muted-foreground">Show the bell and its reminder badge in the header</p>
                  </div>
                </div>
                <Switch
                  checked={prefs.showNotifications}
                  onCheckedChange={(checked) => setPrefs({ showNotifications: checked })}
                />
              </div>

              <PushNotificationSetting
                pushEnabled={notifPrefs.push_enabled}
                disabled={!notifPrefsReady}
                onPushEnabledChange={(enabled) => saveNotifPrefs({ push_enabled: enabled })}
              />

              <div className="space-y-2">
                <div>
                  <p className="text-sm font-semibold">Quiet hours</p>
                  <p className="text-xs text-muted-foreground">We hold notifications overnight so you can rest</p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex-1 space-y-1">
                    <Label htmlFor="quiet-start" className="text-xs font-semibold text-muted-foreground">From</Label>
                    <Input
                      id="quiet-start"
                      type="time"
                      className="min-h-[48px]"
                      value={notifPrefs.quiet_start}
                      disabled={!notifPrefsReady}
                      onChange={(e) => {
                        if (e.target.value) saveNotifPrefs({ quiet_start: e.target.value });
                      }}
                    />
                  </div>
                  <div className="flex-1 space-y-1">
                    <Label htmlFor="quiet-end" className="text-xs font-semibold text-muted-foreground">Until</Label>
                    <Input
                      id="quiet-end"
                      type="time"
                      className="min-h-[48px]"
                      value={notifPrefs.quiet_end}
                      disabled={!notifPrefsReady}
                      onChange={(e) => {
                        if (e.target.value) saveNotifPrefs({ quiet_end: e.target.value });
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 min-h-[48px]">
                <div>
                  <p className="text-sm font-semibold">Daily limit</p>
                  <p className="text-xs text-muted-foreground">Keep notifications to a comfortable amount</p>
                </div>
                <Select
                  value={String(notifPrefs.daily_cap)}
                  disabled={!notifPrefsReady}
                  onValueChange={(v) => saveNotifPrefs({ daily_cap: Number(v) })}
                >
                  <SelectTrigger className="w-40 min-h-[48px] text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 5, 10].map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        At most {n} a day
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide pt-2">What you'll hear about</p>

              <div className="flex items-center justify-between gap-3 min-h-[48px]">
                <div>
                  <p className="text-sm font-semibold">Appointments</p>
                  <p className="text-xs text-muted-foreground">Appointment reminders always come through</p>
                </div>
                <Switch checked disabled />
              </div>

              {MUTABLE_CATEGORIES.map(({ category, label, description }) => (
                <label key={category} className="flex items-center justify-between gap-3 min-h-[48px] cursor-pointer">
                  <div>
                    <p className="text-sm font-semibold">{label}</p>
                    <p className="text-xs text-muted-foreground">{description}</p>
                  </div>
                  <Switch
                    checked={!notifPrefs.muted_categories.includes(category)}
                    disabled={!notifPrefsReady}
                    onCheckedChange={(checked) => toggleCategory(category, checked)}
                  />
                </label>
              ))}
            </CardContent>
          </Card>
        </SettingsSection>

        <SettingsSection icon={SlidersHorizontal} title="Preferences" summary={preferencesSummary}>
          <Card className="border-0 bg-muted/50">
            <CardContent className="p-4 space-y-3">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <SunMoon className="w-4 h-4 text-primary" />
                  <div>
                    <p className="text-sm font-medium">Appearance</p>
                    <p className="text-xs text-muted-foreground">Dark mode is easier on your eyes during night feeds</p>
                  </div>
                </div>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  value={theme}
                  onValueChange={(value) => {
                    if (value) setTheme(value as ThemePreference);
                  }}
                  className="grid grid-cols-3 gap-2"
                >
                  <ToggleGroupItem value="light" aria-label="Light theme" className="min-h-[48px] gap-1.5 text-sm">
                    <Sun className="w-4 h-4" /> Light
                  </ToggleGroupItem>
                  <ToggleGroupItem value="dark" aria-label="Dark theme" className="min-h-[48px] gap-1.5 text-sm">
                    <Moon className="w-4 h-4" /> Dark
                  </ToggleGroupItem>
                  <ToggleGroupItem value="system" aria-label="Match device theme" className="min-h-[48px] gap-1.5 text-sm">
                    <Monitor className="w-4 h-4" /> System
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <MoonStar className="w-4 h-4 text-primary" />
                  <div>
                    <Label htmlFor="night-mode" className="text-sm font-medium">Night mode</Label>
                    <p id="night-mode-help" className="text-xs text-muted-foreground">Dims and warms the screen for night feeds.</p>
                  </div>
                </div>
                <Select
                  value={nightMode}
                  onValueChange={(value) => {
                    if (isNightModePreference(value)) setNightMode(value);
                  }}
                >
                  <SelectTrigger id="night-mode" aria-describedby="night-mode-help" className="w-full min-h-[48px] text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {NIGHT_MODE_PREFERENCES.map((mode) => (
                      <SelectItem key={mode} value={mode} className="min-h-[48px] text-sm">
                        {NIGHT_MODE_LABELS[mode]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Moon className="w-4 h-4 text-primary" />
                  <div>
                    <p className="text-sm font-medium">Calm mode</p>
                    <p className="text-xs text-muted-foreground">Softer sleep guidance — approximate times instead of countdowns, numbers tucked away</p>
                  </div>
                </div>
                <Switch
                  checked={prefs.calmMode}
                  onCheckedChange={handleCalmModeChange}
                />
              </div>
            </CardContent>
          </Card>
          <TrackingScheduleSettings />
        </SettingsSection>

        <SettingsSection icon={ClipboardList} title="Reports & exports" summary="Custom report for your pediatrician">
          <Card className="border-0 bg-muted/50">
            <CardContent className="p-4 space-y-3">
              <p className="text-xs text-muted-foreground">
                Need a custom date range or specific sections? Configure below.
              </p>
              <PediatricianExport />
            </CardContent>
          </Card>
          <ExportHistory />
        </SettingsSection>

        <SettingsSection icon={Sparkles} title="AI" summary="AI Assistant and what Grace Flare remembers">
          <Card className="border-0 bg-card">
            <CardContent className="p-0">
              <Link
                to="/dashboard/ai-assistant"
                className="flex items-center gap-3 p-4 active:scale-[0.99] transition-transform touch-target"
              >
                <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                  <Bot className="w-5 h-5 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm">AI Assistant</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Connect Claude, ChatGPT or Grok
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
              </Link>
            </CardContent>
          </Card>
          {/* What Grace Flare remembers — the AI personalization hub. Lives here
              (not under More) because it's a settings surface, not a daily read. */}
          {activeChild && (
            <Card className="border-0 bg-card">
              <CardContent className="p-0">
                <Link
                  to="/dashboard/child-context"
                  className="flex items-center gap-3 p-4 active:scale-[0.99] transition-transform touch-target"
                >
                  <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm">
                      What Grace Flare remembers
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      What personalizes {contextFirstName}'s suggestions
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                </Link>
              </CardContent>
            </Card>
          )}
        </SettingsSection>

        <SettingsSection icon={Shield} title="Privacy & account" summary="Export, privacy, delete account">
          <Card className="border-0 bg-muted/50">
            <CardContent className="p-4 space-y-3">
              <p className="text-xs text-muted-foreground leading-relaxed">
                Grace Flare uses AI to generate weekly insights, Visit Prep questions, and in-app suggestions. Your child's activity data is processed by our AI provider to enable these features.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="text-sm touch-target gap-1.5"
                  onClick={handleExportData}
                  disabled={exportingData}
                >
                  <Download className="w-3.5 h-3.5" />
                  {exportingData ? "Exporting..." : "Export My Data"}
                </Button>
                <Button asChild variant="outline" size="sm" className="text-sm touch-target gap-1.5">
                  <Link to="/faq">
                    <HelpCircle className="w-3.5 h-3.5" /> FAQ
                  </Link>
                </Button>
                <Button asChild variant="ghost" size="sm" className="text-sm touch-target text-muted-foreground">
                  <Link to="/privacy">Privacy Policy</Link>
                </Button>
                <Button asChild variant="ghost" size="sm" className="text-sm touch-target text-muted-foreground">
                  <Link to="/terms">Terms</Link>
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="border border-destructive/30 bg-destructive/5">
            <CardContent className="p-4 space-y-3">
              <p className="text-xs font-semibold text-destructive uppercase tracking-wide">Danger Zone</p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Permanently delete your account and everything saved for the children you added, including Baby Future Fund gifts and videos. This can't be undone.
              </p>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" size="sm" className="gap-1.5 text-sm touch-target">
                    <Trash2 className="w-3.5 h-3.5" /> Delete Account
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete your account?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This permanently deletes your account and everything in it. For each child you added, that covers their profile, logs, milestones, and their Baby Future Fund gift page, gifts, messages and videos. Any saved chat history goes too. Save any gift videos to your phone first. This can't be undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={handleDeleteAccount}
                      disabled={deletingAccount}
                      className="bg-destructive hover:bg-destructive/90"
                    >
                      {deletingAccount ? "Deleting..." : "Yes, delete everything"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </CardContent>
          </Card>
        </SettingsSection>
      </div>

      {/* Feedback */}
      <FeedbackDialog />

      {/* Sign out */}
      <Button variant="outline" onClick={handleSignOut} className="w-full gap-2 touch-target">
        <LogOut className="w-4 h-4" /> Sign Out
      </Button>
      <AlertDialog open={unsyncedOnSignOut > 0} onOpenChange={(open) => !open && setUnsyncedOnSignOut(0)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display">
              {unsyncedOnSignOut} {unsyncedOnSignOut === 1 ? "log hasn't" : "logs haven't"} synced yet
            </AlertDialogTitle>
            <AlertDialogDescription>
              Signing out removes {unsyncedOnSignOut === 1 ? "it" : "them"} from this phone. To keep{" "}
              {unsyncedOnSignOut === 1 ? "it" : "them"}, stay signed in until you're back online and the
              banner says "All caught up".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="touch-target">Stay signed in</AlertDialogCancel>
            <AlertDialogAction
              className="touch-target bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => void signOut()}
            >
              Sign out anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
