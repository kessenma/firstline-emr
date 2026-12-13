// apps/web/components/patient-chart/export/fhirExport.ts
// Chart → Export → FHIR: download one patient's chart as a FHIR Bundle (.json) from
// GET /api/patient/{id}/export/fhir (same access check as the PDF export).

/** File name from a Content-Disposition header, or the fallback. Never a path. */
export function fileNameFromDisposition(header: string | null | undefined, fallback: string): string {
  if (!header) return fallback;
  let name: string | null = null;
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(header);
  if (star) {
    try {
      name = decodeURIComponent(star[1].trim().replace(/^"|"$/g, ""));
    } catch {
      name = null;
    }
  }
  if (!name) {
    const plain = /filename\s*=\s*("([^"]*)"|[^;]+)/.exec(header);
    if (plain) name = (plain[2] ?? plain[1]).trim();
  }
  if (!name) return fallback;
  // Keep only the last path part and drop characters file systems refuse.
  const base = name.split(/[\\/]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  const clean = base.replace(/[\u0000-\u001f<>:"|?*]/g, "").trim();
  return clean || fallback;
}

export function fhirFallbackName(patientId: string, now: Date = new Date()): string {
  return `patient-${patientId}-${now.toISOString().slice(0, 10)}.fhir.json`;
}

/** Plain words for a failed download. */
export function fhirErrorMessage(status: number): string {
  if (status === 401) return "Your session ended. Sign in again.";
  if (status === 403) return "You don't have access to export this chart.";
  if (status === 404) return "This chart couldn't be found.";
  return "The FHIR file couldn't be made. Try again.";
}

/** Fetches the Bundle and saves it through a temporary link. Throws with a plain message. */
export async function downloadChartFhir(patientId: string): Promise<string> {
  const res = await fetch(`/api/patient/${encodeURIComponent(patientId)}/export/fhir`, {
    method: "GET",
    credentials: "same-origin",
  });
  if (!res.ok) {
    let message = fhirErrorMessage(res.status);
    try {
      const body = await res.json();
      if (body && typeof body.error === "string" && res.status !== 500) message = body.error;
    } catch {
      // not JSON
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  const name = fileNameFromDisposition(res.headers.get("Content-Disposition"), fhirFallbackName(patientId));
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    // Give the browser a moment to start the download before the object URL goes away.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  return name;
}
