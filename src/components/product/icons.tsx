const PATHS: Record<string, string> = {
  grid: "M5 3h3.5a2 2 0 0 1 2 2v3.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M15.5 3H19a2 2 0 0 1 2 2v3.5a2 2 0 0 1-2 2h-3.5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M5 13.5h3.5a2 2 0 0 1 2 2V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3.5a2 2 0 0 1 2-2z M15.5 13.5H19a2 2 0 0 1 2 2V19a2 2 0 0 1-2 2h-3.5a2 2 0 0 1-2-2v-3.5a2 2 0 0 1 2-2z",
  templates: "M7 3.5h7l4 4V20.5H7z M14 3.5V8h4.5 M9 12h6 M9 16h6",
  done: "M5 12.5l4.2 4.2L19 7.5",
  review: "M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12z M12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z",
  admin: "M12 3.5l7 2.4v5.4c0 4.2-2.8 7.2-7 8.7-4.2-1.5-7-4.5-7-8.7V5.9z",
  overview: "M4 19.5h16 M7 16V10 M12 16V6 M17 16v-4",
  user: "M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M4.5 20c.7-3.7 3.2-5.8 7.5-5.8s6.8 2.1 7.5 5.8",
  users: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M3.8 19c.6-2.4 2.6-3.8 5.2-3.8s4.6 1.4 5.2 3.8 M17 11a2.4 2.4 0 1 0 0-4.8 M16.2 15.2c1.6.2 2.9 1.2 3.5 3",
  plans: "M4 7.5h16v11H4z M4 11h16 M8 15h4",
  upload: "M12 16.5V6 M8 9.5L12 5.5l4 4 M5 19.5h14",
  back: "M15 6L8 12l7 6",
  close: "M6 6l12 12M18 6 6 18",
  bolt: "M13 2 4.5 13.5H11L9.5 22 19 10h-6.5z",
  search: "M18 11a7 7 0 1 0-7 7 7 7 0 0 0 7-7z M20 20l-4-4",
  mail: "M3 5.5h18v13H3z M3.5 7l8.5 6 8.5-6",
  lock: "M5 10.5h14v9.5H5z M8 10.5V8a4 4 0 0 1 8 0v2.5",
  calendar: "M3.5 5.5h17v15h-17z M3.5 10h17 M8 3.5v4 M16 3.5v4",
  clock: "M21 12a9 9 0 1 0-9 9 9 9 0 0 0 9-9z M12 7v5l3 2",
  "file-done": "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z M14 3v5h5 M9 15l2 2 4-4",
  plus: "M12 5v14 M5 12h14",
  download: "M12 3v12 M7 10l5 5 5-5 M5 16v4h14v-4",
  compare: "M3 5h18v14H3z M12 5v14 M9.5 9.5 7.2 12l2.3 2.5 M14.5 9.5l2.3 2.5-2.3 2.5",
  send: "M22 2 15 22l-4-9-9-4z M22 2 11 13",
  chevron: "M6 9l6 6 6-6",
  more: "M12 5.5v.01 M12 12v.01 M12 18.5v.01",
  phone: "M7 3.5h10a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z M10 17h4",
  settings: "M4 6h16 M8 6v3 M4 12h16 M15 12V9 M4 18h16 M10 18v-3",
  logout: "M14 17l-5-5 5-5 M9 12h12 M11 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5",
  sun: "M12 3v2 M12 19v2 M3 12h2 M19 12h2 M5.64 5.64l1.42 1.42 M16.94 16.94l1.42 1.42 M18.36 5.64l-1.42 1.42 M7.06 16.94l-1.42 1.42 M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z",
  moon: "M20.5 15.5A8.5 8.5 0 0 1 8.5 3.5a8.6 8.6 0 1 0 12 12z",
  monitor: "M4 4.5h16v12H4z M9 20h6 M12 16.5V20",
};

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d={PATHS[name]}
        fill={name === "bolt" ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
