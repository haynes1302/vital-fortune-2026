import { useEffect, useState, type ReactNode } from 'react';

export function DismissibleNotice({
  message,
  className,
  children,
}: {
  message: string | null | undefined;
  className: string;
  children: ReactNode;
}) {
  const [shown, setShown] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!message) {
      setOpen(false);
      return;
    }
    setShown(message);
    setOpen(true);
    const hide = window.setTimeout(() => setOpen(false), 30000);
    return () => window.clearTimeout(hide);
  }, [message]);

  useEffect(() => {
    if (open || !shown) return;
    const clear = window.setTimeout(() => setShown(null), 450);
    return () => window.clearTimeout(clear);
  }, [open, shown]);

  if (!shown) return null;

  return (
    <button
      type="button"
      onClick={() => setOpen(false)}
      className={`notice-slide w-full cursor-pointer text-left ${className} ${open ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-1 opacity-0'}`}
    >
      {children}
    </button>
  );
}
