/** Short message above the tab bar, about `detail`, with one action. The status region stays in the page, so screen readers announce the change. */
export function Toast({ message, detail, actionLabel, onAction }: { message: string | null; detail?: string; actionLabel: string; onAction: () => void }) {
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-40 flex justify-center pr-4 pl-[4.5rem] sm:pl-4">{/* on a phone it stays clear of the circles, or the next tap would be lost */}
      {message && (
        <div className="pointer-events-auto flex min-w-0 max-w-md animate-[fadeIn_0.2s_ease-out] items-center gap-2 rounded-xl bg-[#071a44] pl-4 pr-1 text-sm font-medium text-white dark:bg-[#f4f7fc] dark:text-[#04102b]">
          <span className="min-w-0 py-1.5">
            {message}
            {detail && <span className="block truncate text-xs font-normal opacity-80">{detail}</span>}
          </span>
          <button type="button" onClick={onAction} className="min-h-11 shrink-0 rounded-lg px-3 font-bold text-[#ffad78] underline underline-offset-4 dark:text-[#1d4ed8]">{actionLabel}</button>
        </div>
      )}
    </div>
  );
}
