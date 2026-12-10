import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useChildren } from "@/hooks/useChildren";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Pill, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { format, parseISO } from "date-fns";
import { AddChildDialog } from "@/components/AddChildDialog";
import { toast } from "@/hooks/use-toast";
import type { Tables } from "@/integrations/supabase/types";

const DEFAULT_SUPPLEMENTS = ["Vitamin D", "Iron"];

type Supplement = Tables<"supplements">;
type NewCourse = { name: string; startedAt: string; from?: Supplement };

// started_at / stopped_at are Postgres `date` columns ("yyyy-MM-dd"). `new Date()` reads
// those as UTC midnight, which shows the day before in U.S. time zones; parseISO reads
// them as local midnight. Writes use the parent's local calendar day for the same reason.
const formatDay = (day: string) => format(parseISO(day), "MMM d, yyyy");
const localToday = () => format(new Date(), "yyyy-MM-dd");

export default function SupplementTracker() {
  const { user } = useAuth();
  const { activeChild } = useChildren();
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [customName, setCustomName] = useState("");
  const [startDate, setStartDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [pendingDelete, setPendingDelete] = useState<Supplement | null>(null);

  const queryKey = ["supplements", activeChild?.id];

  const { data: supplements, isLoading } = useQuery({
    queryKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("supplements")
        .select("*")
        .eq("child_id", activeChild!.id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data;
    },
    enabled: !!activeChild,
  });

  // Adding and restarting both start a new course. Restart copies the stopped
  // course's details and leaves that course untouched as history.
  const addSupplement = useMutation({
    mutationFn: async ({ name, startedAt, from }: NewCourse) => {
      const { error } = await supabase.from("supplements").insert({
        child_id: activeChild!.id,
        parent_id: user!.id,
        name,
        is_active: true,
        started_at: startedAt,
        form: from?.form ?? null,
        frequency: from?.frequency ?? null,
        notes: from?.notes ?? null,
      });
      if (error) throw error;
    },
    onMutate: async ({ name, startedAt, from }: NewCourse) => {
      await queryClient.cancelQueries({ queryKey });
      const prev = queryClient.getQueryData<Supplement[]>(queryKey);
      const tempRow: Supplement = {
        id: crypto.randomUUID(),
        child_id: activeChild!.id,
        parent_id: user!.id,
        name,
        is_active: true,
        started_at: startedAt,
        stopped_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        form: from?.form ?? null,
        frequency: from?.frequency ?? null,
        notes: from?.notes ?? null,
      };
      queryClient.setQueryData<Supplement[]>(queryKey, (old) => [...(old ?? []), tempRow]);
      return { prev };
    },
    onSuccess: (_, { name, from }) => {
      toast({ title: from ? `${name} restarted today` : `${name} added` });
    },
    onError: (err, { from }, ctx) => {
      queryClient.setQueryData(queryKey, ctx?.prev);
      toast({
        title: from ? "Couldn't restart supplement" : "Couldn't add supplement",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const stopSupplement = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("supplements")
        .update({
          is_active: false,
          stopped_at: localToday(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);
      if (error) throw error;
    },
    onMutate: async (id: string) => {
      await queryClient.cancelQueries({ queryKey });
      const prev = queryClient.getQueryData<Supplement[]>(queryKey);
      queryClient.setQueryData<Supplement[]>(queryKey, (old) =>
        (old ?? []).map((s) =>
          s.id === id
            ? { ...s, is_active: false, stopped_at: localToday() }
            : s,
        ),
      );
      return { prev };
    },
    onSuccess: () => {
      toast({ title: "Supplement stopped" });
    },
    onError: (err, _vars, ctx) => {
      queryClient.setQueryData(queryKey, ctx?.prev);
      toast({
        title: "Couldn't update supplement",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const deleteSupplement = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("supplements").delete().eq("id", id);
      if (error) throw error;
    },
    onMutate: async (id: string) => {
      await queryClient.cancelQueries({ queryKey });
      const prev = queryClient.getQueryData<Supplement[]>(queryKey);
      queryClient.setQueryData<Supplement[]>(queryKey, (old) => (old ?? []).filter((s) => s.id !== id));
      return { prev };
    },
    onSuccess: () => {
      toast({ title: "Supplement deleted" });
    },
    onError: (err, _id, ctx) => {
      queryClient.setQueryData(queryKey, ctx?.prev);
      toast({
        title: "Couldn't delete supplement",
        description: err instanceof Error ? `${err.message} Please try again.` : "Please try again.",
        variant: "destructive",
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const deleteButton = (supp: Supplement) => (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="touch-target text-muted-foreground hover:text-destructive"
      aria-label={`Delete ${supp.name}`}
      onClick={() => setPendingDelete(supp)}
      disabled={deleteSupplement.isPending}
    >
      <Trash2 className="w-4 h-4" />
    </Button>
  );

  const isActiveName = (name: string) =>
    supplements?.some(s => s.is_active && s.name.toLowerCase() === name.toLowerCase()) ?? false;

  const handleAddDefault = (name: string) => {
    if (isActiveName(name)) {
      toast({ title: "Already active", description: `${name} is already in the active list.`, variant: "destructive" });
      return;
    }
    addSupplement.mutate({ name, startedAt: localToday() });
  };

  const handleAddCustom = () => {
    const trimmed = customName.trim();
    if (!trimmed) return;
    if (isActiveName(trimmed)) {
      toast({ title: "Already active", description: `${trimmed} is already in the active list.`, variant: "destructive" });
      return;
    }
    addSupplement.mutate({ name: trimmed, startedAt: startDate });
    setCustomName("");
    setDialogOpen(false);
  };

  if (!activeChild) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Pill className="w-6 h-6 text-feeding" /> Vitamins
          </h1>
          <p className="text-muted-foreground text-sm mt-1">Add a child to start tracking vitamins.</p>
        </div>
        <AddChildDialog />
      </div>
    );
  }

  const activeSupps = supplements?.filter(s => s.is_active) ?? [];
  // Most recently stopped first, so a supplement's latest course sits at the top.
  const inactiveSupps = (supplements?.filter(s => !s.is_active) ?? []).sort((a, b) =>
    (b.stopped_at ?? "").localeCompare(a.stopped_at ?? "") || b.created_at.localeCompare(a.created_at),
  );
  const addedNames = new Set(supplements?.map(s => s.name.toLowerCase()) ?? []);
  const suggestableDefaults = DEFAULT_SUPPLEMENTS.filter(d => !addedNames.has(d.toLowerCase()));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <Pill className="w-6 h-6 text-feeding" /> Vitamins
        </h1>
        <p className="text-muted-foreground text-sm mt-1">{activeChild.name}'s vitamin D and other supplements</p>
      </div>

      {/* Quick-add defaults */}
      {suggestableDefaults.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Quick Add</p>
          <div className="flex gap-2">
            {suggestableDefaults.map(name => (
              <Button
                key={name}
                type="button"
                variant="outline"
                size="sm"
                className="touch-target gap-1.5"
                onClick={() => handleAddDefault(name)}
                disabled={addSupplement.isPending}
              >
                <Plus className="w-3.5 h-3.5" /> {name}
              </Button>
            ))}
          </div>
        </div>
      )}

      {/* Active supplements */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          Active ({activeSupps.length})
        </p>
        {isLoading ? (
          <Card className="border border-dashed border-border">
            <CardContent className="p-4 text-center">
              <p className="text-sm text-muted-foreground">Loading supplements…</p>
            </CardContent>
          </Card>
        ) : activeSupps.length > 0 ? activeSupps.map(supp => (
          <Card key={supp.id} className="border-0 bg-success/10">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="font-bold text-sm">{supp.name}</p>
                <p className="text-xs text-muted-foreground">
                  Started {formatDay(supp.started_at)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Active</span>
                <Switch
                  checked={true}
                  onCheckedChange={() => stopSupplement.mutate(supp.id)}
                  disabled={stopSupplement.isPending}
                />
                {deleteButton(supp)}
              </div>
            </CardContent>
          </Card>
        )) : (
          <Card className="border border-dashed border-border">
            <CardContent className="p-4 text-center">
              <p className="text-sm text-muted-foreground">No active supplements. Add one below or use Quick Add above.</p>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Inactive supplements */}
      {inactiveSupps.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            Stopped ({inactiveSupps.length})
          </p>
          {inactiveSupps.map(supp => (
            <Card key={supp.id} className="border-0 bg-muted/40">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="font-bold text-sm text-muted-foreground">{supp.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatDay(supp.started_at)} — {supp.stopped_at ? formatDay(supp.stopped_at) : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {/* Restart starts a new course today; hidden while this supplement is already active. */}
                  {!isActiveName(supp.name) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="touch-target gap-1.5"
                      aria-label={`Restart ${supp.name} today`}
                      onClick={() => addSupplement.mutate({ name: supp.name, startedAt: localToday(), from: supp })}
                      disabled={addSupplement.isPending}
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Restart
                    </Button>
                  )}
                  {deleteButton(supp)}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <AlertDialog open={pendingDelete !== null} onOpenChange={(open) => { if (!open) setPendingDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display">Delete {pendingDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the entry and its dates for good. To pause it and keep the history, turn it off instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="touch-target">Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="touch-target bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (pendingDelete) deleteSupplement.mutate(pendingDelete.id);
                setPendingDelete(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Add custom supplement */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" className="w-full touch-target gap-2">
            <Plus className="w-4 h-4" /> Add Custom Supplement
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display">Add Supplement</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1">
              <Label className="text-sm font-semibold">Supplement Name <span className="text-destructive">*</span></Label>
              <Input
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="e.g. Probiotics, DHA, Multivitamin"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-sm font-semibold">Start Date</Label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                max={format(new Date(), "yyyy-MM-dd")}
              />
            </div>
            <Button
              onClick={handleAddCustom}
              className="w-full touch-target bg-feeding hover:bg-feeding/90"
              disabled={!customName.trim() || addSupplement.isPending}
            >
              {addSupplement.isPending ? "Adding..." : "Add Supplement"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
