import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { collection, doc, limit, onSnapshot, orderBy, query, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import { IconBell } from "./Icons";

interface Item {
  id: string;
  title: string;
  body: string;
  link: string;
  read: boolean;
  createdAt: number;
}

export function NotificationBell({ uid }: { uid: string }) {
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = query(collection(db, `notifications/${uid}/items`), orderBy("createdAt", "desc"), limit(20));
    return onSnapshot(q, (snap) => setItems(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Item, "id">) }))));
  }, [uid]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (panel.current && !panel.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const unread = items.filter((i) => !i.read);
  const markRead = (id: string) => updateDoc(doc(db, `notifications/${uid}/items/${id}`), { read: true });

  return (
    <div className="relative" ref={panel}>
      <button
        type="button"
        aria-label={`Notifications, ${unread.length} unread`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-slate-600 hover:bg-slate-200/60 hover:text-ink"
      >
        <IconBell />
        Notifications
        {unread.length > 0 && (
          <span className="ml-auto rounded-full bg-ink hover:bg-ink/85 px-2 py-0.5 text-xs font-semibold text-canvas">{unread.length}</span>
        )}
      </button>
      {open && (
        <div className="absolute bottom-full left-0 z-50 mb-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
            <span className="text-sm font-semibold">Notifications</span>
            {unread.length > 0 && (
              <button type="button" className="text-xs text-teal-600 hover:underline" onClick={() => unread.forEach((i) => markRead(i.id))}>
                Mark all read
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-slate-500">Nothing yet.</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {items.map((i) => (
                <li key={i.id} className={i.read ? "" : "bg-teal-50"}>
                  <Link to={i.link} onClick={() => { void markRead(i.id); setOpen(false); }} className="block px-4 py-3 hover:bg-slate-50">
                    <p className="text-sm font-medium text-navy-900">{i.title}</p>
                    <p className="truncate text-sm text-slate-600">{i.body}</p>
                    <p className="mt-1 text-xs text-slate-400">{new Date(i.createdAt).toLocaleString()}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
