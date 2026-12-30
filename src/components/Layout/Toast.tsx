/** Short message above the tab bar with one action. The status region stays in the page, so screen readers announce the change. */
export function Toast({ message, actionLabel, onAction }: { message: string | null; actionLabel: string; onAction: () => void }) {
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-40 flex justify-center px-4">
      {message && (
        <div className="pointer-events-auto flex animate-[fadeIn_0.2s_ease-out] items-center gap-2 rounded-xl bg-[#071a44] pl-4 pr-1 text-sm font-medium text-white dark:bg-[#f4f7fc] dark:text-[#04102b]">
          {message}
          <button type="button" onClick={onAction} className="min-h-11 rounded-lg px-3 font-bold text-[#ffad78] underline underline-offset-4 dark:text-[#1d4ed8]">{actionLabel}</button>
        </div>
      )}
    </div>
  );
}
