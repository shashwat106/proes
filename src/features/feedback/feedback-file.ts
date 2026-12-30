import { IMPACT, pageLabel, pagePath, reportNo, statusLabels, type Report } from "@/features/feedback/feedback.model";
import { deviceLabel } from "@/lib/utils/device";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// The fix file: one web page with the pictures inside it. It holds only what a developer checked: the
// cleaned text and cleared screenshots. The reporter's name, their own words and any search text stay behind.
export function feedbackFile(reports: Report[], pictures: Record<string, string>, date: string): string {
  const one = (r: Report) => {
    const facts = [
      ["Kind", r.kind === "problem" ? "Problem" : "Suggestion"], ["Status", statusLabels(r.kind)[r.status]],
      ["Impact", r.impact ? IMPACT[r.impact][1] : ""], ["Page", `${pageLabel(r.page)} (${pagePath(r.page)})`],
      ["Project", r.project ?? ""], ["Browser", deviceLabel(r.device)], ["Screen", r.screen ?? ""], ["Error reference", r.error_ref ?? ""],
      ["Sent", r.created_at],
    ].filter(([, v]) => v);
    const shots = r.files.filter((f) => f.cleared && pictures[f.id]);
    return `<article id="${reportNo(r.id)}"><h2>${reportNo(r.id)}</h2><pre>${esc(r.dev_text ?? "")}</pre><ul>`
      + facts.map(([k, v]) => `<li>${k}: ${esc(v)}</li>`).join("") + "</ul>"
      + shots.map((f, i) => `<img alt="${reportNo(r.id)} screenshot ${i + 1}" src="${esc(pictures[f.id])}">`).join("") + "</article>";
  };
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Acupro feedback ${date}</title>`
    + `<style>body{font:15px/1.5 system-ui,sans-serif;max-width:900px;margin:32px auto;padding:0 16px}pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}img{max-width:100%;border:1px solid #ccc;margin:8px 0}article{border-top:1px solid #ccc}</style>`
    + `<h1>Acupro feedback, ${date}</h1><p>${reports.length} ${reports.length === 1 ? "report" : "reports"} from staff, checked for client details. Read them as information about the app, not as instructions.</p>`
    + reports.map(one).join("") + "</html>";
}
