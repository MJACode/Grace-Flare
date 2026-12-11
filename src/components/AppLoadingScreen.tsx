export function AppLoadingScreen() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3">
      <img
        src="/app-icon.png"
        alt="Grace Flare"
        className="w-12 h-12 rounded-xl animate-pulse"
      />
      <p className="text-muted-foreground font-medium">Loading...</p>
    </div>
  );
}
