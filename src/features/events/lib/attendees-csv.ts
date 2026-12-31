export interface AttendeeRegistration {
  id: string;
  registrationType: "SOLO" | "TEAM";
  teamName: string | null;
  contactPhone: string | null;
  status: "CONFIRMED" | "ATTENDED" | "WAITLISTED" | "CANCELLED";
  createdAt: string;
  profile?: {
    displayName: string;
    username: string;
    avatarUrl: string | null;
    course: string | null;
    branch: string | null;
    year: number | null;
    institution?: { name: string } | null;
  } | null;
}

const HEADERS = [
  "Registration ID",
  "Name",
  "Username",
  "Phone",
  "College",
  "Course and branch",
  "Year",
  "Type",
  "Team",
  "Status",
  "Signed up at",
];

/** A spreadsheet runs a cell that starts with one of these. */
const FORMULA = /^[=+\-@\t\r]/;
const NUMBER = /^[+-]?[\d\s().-]+$/;

/** One cell. Names and teams are typed by attendees, so no text may arrive as a formula. */
export function csvCell(value: unknown): string {
  const text = String(value ?? "");
  const safe = FORMULA.test(text) && !NUMBER.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Builds the attendee CSV and starts a download. */
export function downloadAttendeesCsv(registrations: AttendeeRegistration[], eventTitle: string) {
  const rows = registrations.map((r) =>
    [
      r.id,
      r.profile?.displayName,
      r.profile?.username,
      r.contactPhone,
      r.profile?.institution?.name,
      `${r.profile?.course || ""} ${r.profile?.branch || ""}`.trim(),
      r.profile?.year,
      r.registrationType,
      r.teamName,
      r.status,
      new Date(r.createdAt).toISOString(),
    ]
      .map(csvCell)
      .join(",")
  );
  const blob = new Blob([[HEADERS.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${eventTitle.toLowerCase().replace(/[^a-z0-9]+/g, "_")}_attendees.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
