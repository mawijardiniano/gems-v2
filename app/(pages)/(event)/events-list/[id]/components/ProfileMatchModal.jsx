"use client";

import { useState } from "react";
import { FiCheck, FiLink, FiAlertTriangle } from "react-icons/fi";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";

/* Typed QR check-in vs the GEMS records it most likely belongs to
   (profile_match from /api/events/guests). The organizer links the right one,
   which approves the row with the record's details, or closes the dialog and
   validates the check-in as usual. */

const Field = ({ label, value, agrees }) => (
  <div className="min-w-0">
    <dt className="text-2xs font-semibold uppercase tracking-wider text-fg-muted">
      {label}
    </dt>
    {/* Wrapped, not cut off: these are the values being compared. */}
    <dd
      className={`break-words text-sm ${
        agrees === false ? "text-secondary-700" : "text-fg-2"
      }`}
    >
      {value || "—"}
    </dd>
  </div>
);

export default function ProfileMatchModal({ guest, onClose, onLink }) {
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const match = guest?.profile_match;
  const candidates = match?.candidates || [];
  const isStudent = guest?.participant_type === "Student";
  const typedProgram = isStudent
    ? guest?.program_year_section
    : guest?.position_designation;

  const link = async (candidate) => {
    setBusyId(candidate.user_id);
    setError("");
    try {
      await onLink(guest._id, candidate.user_id);
      onClose();
    } catch (err) {
      setError(
        err?.response?.data?.message || "Unable to link this check-in.",
      );
      setBusyId(null);
    }
  };

  return (
    <Modal
      open={Boolean(guest)}
      onClose={onClose}
      busy={busyId !== null}
      size="lg"
      title="Match check-in to a GEMS record"
      description="Compare what was typed on the QR form with the records found. Linking approves the check-in using the record's details."
      footer={
        <Button variant="secondary" onClick={onClose} disabled={busyId !== null}>
          Not this person
        </Button>
      }
    >
      <div className="space-y-4">
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-danger-border bg-danger-subtle px-3 py-2 text-sm text-danger"
          >
            {error}
          </p>
        )}

        <section className="rounded-xl border border-line bg-subtle/60 p-3">
          <p className="mb-2 text-xs font-semibold text-fg-3">Typed on the QR form</p>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Name" value={guest?.full_name} />
            <Field label="Sex" value={guest?.sex} />
            <Field label={isStudent ? "College" : "Office"} value={guest?.department_office_org} />
            <Field label={isStudent ? "Program" : "Position"} value={typedProgram} />
            {guest?.id_number && (
              <Field
                label={isStudent ? "Student ID" : "Employee ID"}
                value={guest.id_number}
              />
            )}
          </dl>
          {match?.id_status === "not_found" && (
            <p className="mt-2 text-xs text-secondary-700">
              No GEMS record has this ID number.
              {candidates.length > 0 && " The records below are matched by name only."}
            </p>
          )}
          {match?.name_loose && (
            <p className="mt-2 text-xs text-secondary-700">
              Found with part of the typed name only (first and last name, or
              the name spelled with different spacing). Check the person
              before linking.
            </p>
          )}
        </section>

        {match?.id_status === "mismatch" && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-subtle px-3 py-2 text-sm text-danger"
          >
            <FiAlertTriangle size={14} className="mt-0.5 shrink-0" />
            The ID number typed belongs to a record with a different name or
            sex. Check the person before approving: it may be a typo, or
            someone checking in for another person.
          </p>
        )}

        {candidates.length === 0 ? (
          <p className="text-sm text-fg-muted">
            No GEMS record of a {String(guest?.participant_type || "").toLowerCase()} with
            this name was found. Check the person before approving.
          </p>
        ) : (
          <ul className="space-y-2">
            {candidates.map((c) => (
              <li
                key={c.user_id || `id-${c.id_number}`}
                className={`rounded-xl border p-3 ${
                  c.id_owner && !c.id_agrees
                    ? "border-danger-border"
                    : c.id_agrees || c.office_agrees
                      ? "border-success-border"
                      : "border-line"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <dl className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
                    <Field label="Name" value={c.name} />
                    <Field label="Sex" value={c.sex} />
                    <Field
                      label={isStudent ? "College" : "Office"}
                      value={c.department}
                      agrees={c.office_agrees}
                    />
                    <Field label={isStudent ? "Program" : "Position"} value={c.program} />
                    {c.id_number && (
                      <Field
                        label={isStudent ? "Student ID" : "Employee ID"}
                        value={c.id_number}
                      />
                    )}
                  </dl>
                  {!c.user_id ? (
                    <p className="max-w-[200px] text-xs text-fg-muted">
                      This record has no GEMS account yet, so it cannot be
                      linked. Approve or reject the check-in as usual.
                    </p>
                  ) : c.already_on_sheet ? (
                    <p className="inline-flex max-w-[200px] items-start gap-1.5 text-xs font-medium text-secondary-700">
                      <FiAlertTriangle size={12} className="mt-0.5 shrink-0" />
                      Already on this attendance. This check-in is likely a
                      duplicate.
                    </p>
                  ) : (
                    /* The owner of a typed ID whose name or sex differs can
                       still be linked (a nickname, a typo), but not as the
                       obvious choice. */
                    <Button
                      variant={c.id_owner && !c.id_agrees ? "secondary" : "primary"}
                      onClick={() => link(c)}
                      disabled={busyId !== null}
                      className="shrink-0"
                    >
                      {busyId === c.user_id ? (
                        "Linking…"
                      ) : (
                        <>
                          <FiLink size={13} aria-hidden="true" />
                          {c.id_owner && !c.id_agrees
                            ? "Link anyway"
                            : "Link & approve"}
                        </>
                      )}
                    </Button>
                  )}
                </div>
                {c.id_owner ? (
                  c.id_agrees ? (
                    <p className="mt-2 inline-flex items-center gap-1 text-xs text-success">
                      <FiCheck size={12} aria-hidden="true" />
                      ID number, name and sex agree
                    </p>
                  ) : (
                    <p className="mt-2 inline-flex items-center gap-1 text-xs text-danger">
                      <FiAlertTriangle size={12} aria-hidden="true" />
                      Owner of the typed ID number — name or sex differs
                    </p>
                  )
                ) : (
                  c.office_agrees && (
                    <p className="mt-2 inline-flex items-center gap-1 text-xs text-success">
                      <FiCheck size={12} aria-hidden="true" />
                      Name, sex and {isStudent ? "college" : "office"} agree
                    </p>
                  )
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
