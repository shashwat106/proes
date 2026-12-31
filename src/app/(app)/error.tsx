"use client";
import { useEffect } from "react";
import { unstable_isUnrecognizedActionError as isFromOldVersion } from "next/navigation";
import ReportButton from "@/features/feedback/components/ReportButton";

// Shown when a page could not load (the database was unreachable or refused a read). Nothing is half-shown:
// the page either loads completely or says so. The digest lets the server log be matched to this screen.
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  // The app was updated while this page was open, so the server no longer knows the button that was pressed.
  // Nothing was saved, and only loading the page again helps.
  const oldVersion: boolean = isFromOldVersion(error);
  if (oldVersion) return (
    <div className="card empty" role="alert">
      <p style={{ margin: "0 0 12px" }}>The app was updated while this page was open. Your last change was not saved. Reload the page and do it again.</p>
      <button className="btn" type="button" onClick={() => window.location.reload()}>Reload</button>
    </div>
  );
  return (
    <div className="card empty" role="alert">
      <p style={{ margin: "0 0 12px" }}>This page could not load. Check your connection and try again.</p>
      <button className="btn o" type="button" onClick={reset}>Try again</button>{" "}
      <ReportButton className="btn q" errorRef={error.digest ?? null}>Report this</ReportButton>
      {error.digest && <p className="sm" style={{ margin: "12px 0 0" }}>Reference: {error.digest}</p>}
    </div>
  );
}
