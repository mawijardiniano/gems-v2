"use client";

import { useEffect, useState } from "react";
import { FiDownload, FiSave } from "react-icons/fi";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import {
  PWD_FORM_CAUSES,
  PWD_FORM_CIVIL_STATUSES,
  PWD_FORM_DISABILITY_TYPES,
  PWD_FORM_EDUCATION_LEVELS,
  PWD_FORM_SEXES,
  emptyPwdForm,
  mapPwdTypeToFormOption,
  sanitizePwdForm,
} from "@/data/lib/pwdForm";
import {
  downloadPwdConsentPdf,
  downloadPwdFunctionalAssessmentPdf,
  downloadPwdRegistrationPdf,
} from "@/data/lib/pwdFormPdf";
import { fetchJson } from "../../student-status/lib/vpaaShared";

const inputClass =
  "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-fg focus:border-secondary-500 focus:outline-none focus:ring-2 focus:ring-secondary-100";

const sectionTitle =
  "text-xs font-semibold uppercase tracking-wider text-fg-4 mb-2.5";

function buildInitialForm(decl) {
  if (decl?.pwd_form) return sanitizePwdForm(decl.pwd_form);
  const blank = emptyPwdForm();
  const mappedType = mapPwdTypeToFormOption(decl?.answers?.pwd_type);
  if (mappedType) blank.disability_types = [mappedType];
  return blank;
}

/**
 * VPAA encoder modal for the official Person With Disability Form (Items 1–10
 * + Services, Challenges, Coping Strategies). Only opened for PWD declarations.
 * Saves encrypted to MongoDB (`pwd_form_enc`) and downloads both PWD PDFs.
 */
export default function PwdFormModal({
  open,
  declarationId,
  initialDeclaration = null,
  onClose,
  onSaved,
}) {
  const [decl, setDecl] = useState(initialDeclaration);
  const [form, setForm] = useState(() => buildInitialForm(initialDeclaration));
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");

    if (initialDeclaration && initialDeclaration.id === declarationId) {
      setDecl(initialDeclaration);
      setForm(buildInitialForm(initialDeclaration));
      setLoading(false);
      return;
    }

    if (!declarationId) return;
    let cancelled = false;
    setLoading(true);
    setDecl(null);
    fetchJson(`/api/vpaa/special-categories/${encodeURIComponent(declarationId)}`)
      .then((res) => {
        if (cancelled) return;
        const loaded = res?.declaration || res;
        setDecl(loaded);
        setForm(buildInitialForm(loaded));
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
    };
  }, [open, declarationId, initialDeclaration]);

  const setField = (key, value) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const setAddress = (key, value) =>
    setForm((prev) => ({
      ...prev,
      address: { ...prev.address, [key]: value },
    }));

  const setFamily = (role, key, value) =>
    setForm((prev) => ({
      ...prev,
      family: {
        ...prev.family,
        [role]: { ...prev.family[role], [key]: value },
      },
    }));

  const toggleDisabilityType = (type) => {
    setForm((prev) => {
      const exists = prev.disability_types.includes(type);
      return {
        ...prev,
        disability_types: exists
          ? prev.disability_types.filter((t) => t !== type)
          : [...prev.disability_types, type],
      };
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const id = decl?.id || declarationId;
    if (!id || saving) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetchJson(
        `/api/vpaa/special-categories/${encodeURIComponent(id)}/pwd-form`,
        {
          method: "PUT",
          body: JSON.stringify({ pwd_form: form }),
        },
      );
      const updated = res?.declaration || null;
      if (updated) {
        setDecl(updated);
        setForm(buildInitialForm(updated));
      }
      onSaved?.(updated);
    } catch (err) {
      setError(err.message || "Could not save the PWD form.");
    } finally {
      setSaving(false);
    }
  };

  const idTag = decl?.student_id ? `_${decl.student_id}` : "";
  const fullName = [form.first_name, form.middle_name, form.last_name]
    .filter(Boolean)
    .join(" ");
  const fullAddress = [
    form.address.house_street,
    form.address.barangay,
    form.address.municipality,
    form.address.province,
  ]
    .filter(Boolean)
    .join(", ");

  const subtitle = decl
    ? [decl.student_id, decl.name, decl.college, decl.school_year && `AY ${decl.school_year}`]
        .filter(Boolean)
        .join(" · ")
    : "Encode the Person With Disability Form for this PWD student";

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      size="xl"
      title="Person With Disability Form"
      description={subtitle}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={loading}
              onClick={() =>
                downloadPwdConsentPdf(
                  {
                    date: form.form_date,
                    name: fullName,
                    address: fullAddress,
                  },
                  `PWD_Consent_Form${idTag}.pdf`,
                )
              }
            >
              <FiDownload aria-hidden="true" />
              Consent Form (PDF)
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={loading}
              onClick={() =>
                downloadPwdRegistrationPdf(form, `PWD_Registration_Form${idTag}.pdf`)
              }
            >
              <FiDownload aria-hidden="true" />
              PWD Form (PDF)
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={loading}
              onClick={() =>
                downloadPwdFunctionalAssessmentPdf(
                  `PWD_Functional_Assessment_Form${idTag}.pdf`,
                )
              }
            >
              <FiDownload aria-hidden="true" />
              Functional Assessment (PDF)
            </Button>
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="vpaa-pwd-form"
              loading={saving}
              disabled={loading || saving || !decl}
            >
              <FiSave aria-hidden="true" />
              Save PWD Form
            </Button>
          </div>
        </div>
      }
    >
      {error && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-danger-border bg-danger-subtle px-3 py-2 text-sm text-danger"
        >
          {error}
        </p>
      )}

      {loading ? (
        <p className="py-10 text-center text-sm text-fg-muted">
          Loading PWD form…
        </p>
      ) : (
        <form
          id="vpaa-pwd-form"
          onSubmit={handleSave}
          className="space-y-6"
        >
          {/* 1 & 2: PWD Number and Date */}
          <section className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="pwd-num" className="block text-xs font-medium text-fg-3 mb-1">
                1. PWD Number
              </label>
              <input
                id="pwd-num"
                value={form.pwd_number}
                onChange={(e) => setField("pwd_number", e.target.value)}
                placeholder="e.g. 17-4001-000-0001234"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="pwd-date" className="block text-xs font-medium text-fg-3 mb-1">
                2. Date
              </label>
              <input
                id="pwd-date"
                type="date"
                value={form.form_date}
                onChange={(e) => setField("form_date", e.target.value)}
                className={inputClass}
              />
            </div>
          </section>

          {/* 3: Full Name */}
          <section className="border-t border-line-subtle pt-4">
            <h3 className={sectionTitle}>3. Full Name</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="pwd-last" className="block text-xs font-medium text-fg-3 mb-1">
                  Last Name
                </label>
                <input
                  id="pwd-last"
                  value={form.last_name}
                  onChange={(e) => setField("last_name", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="pwd-first" className="block text-xs font-medium text-fg-3 mb-1">
                  First Name
                </label>
                <input
                  id="pwd-first"
                  value={form.first_name}
                  onChange={(e) => setField("first_name", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="pwd-middle" className="block text-xs font-medium text-fg-3 mb-1">
                  Middle Name
                </label>
                <input
                  id="pwd-middle"
                  value={form.middle_name}
                  onChange={(e) => setField("middle_name", e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
          </section>

          {/* 4 & 5: Type and Cause of Disability */}
          <section className="border-t border-line-subtle pt-4 space-y-4">
            <div>
              <h3 className={sectionTitle}>4. Type of Disability</h3>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {PWD_FORM_DISABILITY_TYPES.map((type) => {
                  const checked = form.disability_types.includes(type);
                  return (
                    <label
                      key={type}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer transition ${
                        checked
                          ? "border-secondary-500 bg-secondary-50 text-secondary-800"
                          : "border-line bg-white text-fg-3 hover:bg-subtle"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDisabilityType(type)}
                        className="accent-secondary-600"
                      />
                      <span>{type}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <h3 className={sectionTitle}>5. Cause of Disability</h3>
              <div className="flex flex-wrap gap-2">
                {PWD_FORM_CAUSES.map((cause) => {
                  const checked = form.cause_of_disability === cause;
                  return (
                    <label
                      key={cause}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition ${
                        checked
                          ? "border-secondary-500 bg-secondary-50 text-secondary-800"
                          : "border-line bg-white text-fg-3 hover:bg-subtle"
                      }`}
                    >
                      <input
                        type="radio"
                        name="pwd-cause"
                        value={cause}
                        checked={checked}
                        onChange={() => setField("cause_of_disability", cause)}
                        className="accent-secondary-600"
                      />
                      {cause}
                    </label>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 6: Address */}
          <section className="border-t border-line-subtle pt-4">
            <h3 className={sectionTitle}>6. Address</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {[
                { key: "house_street", label: "House No. and Street" },
                { key: "barangay", label: "Barangay" },
                { key: "municipality", label: "Municipality" },
                { key: "province", label: "Province" },
                { key: "region", label: "Region" },
              ].map((item) => (
                <div key={item.key}>
                  <label
                    htmlFor={`pwd-addr-${item.key}`}
                    className="block text-xs font-medium text-fg-3 mb-1"
                  >
                    {item.label}
                  </label>
                  <input
                    id={`pwd-addr-${item.key}`}
                    value={form.address[item.key]}
                    onChange={(e) => setAddress(item.key, e.target.value)}
                    className={inputClass}
                  />
                </div>
              ))}
            </div>
          </section>

          {/* 7: Contact Details */}
          <section className="border-t border-line-subtle pt-4">
            <h3 className={sectionTitle}>7. Contact Details</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="pwd-tel" className="block text-xs font-medium text-fg-3 mb-1">
                  7a. Telephone No.
                </label>
                <input
                  id="pwd-tel"
                  value={form.telephone_no}
                  onChange={(e) => setField("telephone_no", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="pwd-mobile" className="block text-xs font-medium text-fg-3 mb-1">
                  7b. Mobile No.
                </label>
                <input
                  id="pwd-mobile"
                  value={form.mobile_no}
                  onChange={(e) => setField("mobile_no", e.target.value)}
                  placeholder="09XXXXXXXXX"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="pwd-email" className="block text-xs font-medium text-fg-3 mb-1">
                  7c. Email Address
                </label>
                <input
                  id="pwd-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setField("email", e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
          </section>

          {/* 8: Date of Birth, Sex, Civil Status */}
          <section className="border-t border-line-subtle pt-4">
            <h3 className={sectionTitle}>8. Personal Details</h3>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="pwd-dob" className="block text-xs font-medium text-fg-3 mb-1">
                  Date of Birth
                </label>
                <input
                  id="pwd-dob"
                  type="date"
                  value={form.date_of_birth}
                  onChange={(e) => setField("date_of_birth", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <span className="block text-xs font-medium text-fg-3 mb-1">Sex</span>
                <div className="flex gap-2">
                  {PWD_FORM_SEXES.map((s) => {
                    const checked = form.sex === s;
                    return (
                      <label
                        key={s}
                        className={`flex-1 text-center rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer transition ${
                          checked
                            ? "border-secondary-500 bg-secondary-50 text-secondary-800"
                            : "border-line bg-white text-fg-3 hover:bg-subtle"
                        }`}
                      >
                        <input
                          type="radio"
                          name="pwd-sex"
                          value={s}
                          checked={checked}
                          onChange={() => setField("sex", s)}
                          className="sr-only"
                        />
                        {s}
                      </label>
                    );
                  })}
                </div>
              </div>
              <div>
                <label htmlFor="pwd-civil" className="block text-xs font-medium text-fg-3 mb-1">
                  Civil Status
                </label>
                <select
                  id="pwd-civil"
                  value={form.civil_status}
                  onChange={(e) => setField("civil_status", e.target.value)}
                  className={inputClass}
                >
                  <option value="">Select…</option>
                  {PWD_FORM_CIVIL_STATUSES.map((cs) => (
                    <option key={cs} value={cs}>
                      {cs}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* 9: Educational Attainment */}
          <section className="border-t border-line-subtle pt-4">
            <h3 className={sectionTitle}>9. Educational Attainment</h3>
            <div className="flex flex-wrap gap-2">
              {PWD_FORM_EDUCATION_LEVELS.map((level) => {
                const checked = form.educational_attainment === level;
                return (
                  <label
                    key={level}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition ${
                      checked
                        ? "border-secondary-500 bg-secondary-50 text-secondary-800"
                        : "border-line bg-white text-fg-3 hover:bg-subtle"
                    }`}
                  >
                    <input
                      type="radio"
                      name="pwd-edu"
                      value={level}
                      checked={checked}
                      onChange={() => setField("educational_attainment", level)}
                      className="accent-secondary-600"
                    />
                    {level}
                  </label>
                );
              })}
            </div>
          </section>

          {/* 10: Family Background */}
          <section className="border-t border-line-subtle pt-4 space-y-3">
            <h3 className={sectionTitle}>10. Family Background</h3>
            {[
              { role: "father", label: "Father's Name" },
              { role: "mother", label: "Mother's Name" },
              { role: "guardian", label: "Guardian's Name" },
            ].map(({ role, label }) => (
              <div
                key={role}
                className="rounded-xl border border-line-subtle bg-subtle/50 p-3 space-y-2"
              >
                <p className="text-xs font-semibold text-fg-3">{label}</p>
                <div className="grid gap-2 sm:grid-cols-4">
                  <input
                    value={form.family[role].last_name}
                    onChange={(e) => setFamily(role, "last_name", e.target.value)}
                    placeholder="Last Name"
                    aria-label={`${label} Last Name`}
                    className={inputClass}
                  />
                  <input
                    value={form.family[role].first_name}
                    onChange={(e) => setFamily(role, "first_name", e.target.value)}
                    placeholder="First Name"
                    aria-label={`${label} First Name`}
                    className={inputClass}
                  />
                  <input
                    value={form.family[role].middle_name}
                    onChange={(e) => setFamily(role, "middle_name", e.target.value)}
                    placeholder="Middle Name"
                    aria-label={`${label} Middle Name`}
                    className={inputClass}
                  />
                  <input
                    value={form.family[role].occupation_income}
                    onChange={(e) =>
                      setFamily(role, "occupation_income", e.target.value)
                    }
                    placeholder="Occupation / Income"
                    aria-label={`${label} Occupation / Income`}
                    className={inputClass}
                  />
                </div>
              </div>
            ))}
          </section>

          {/* Services, Challenges & Coping Strategies */}
          <section className="border-t border-line-subtle pt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="pwd-srv-recv" className="block text-xs font-medium text-fg-3 mb-1">
                  Services or programs received
                </label>
                <textarea
                  id="pwd-srv-recv"
                  rows={3}
                  maxLength={1000}
                  value={form.services_received}
                  onChange={(e) => setField("services_received", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="pwd-srv-need" className="block text-xs font-medium text-fg-3 mb-1">
                  Services or programs needed
                </label>
                <textarea
                  id="pwd-srv-need"
                  rows={3}
                  maxLength={1000}
                  value={form.services_needed}
                  onChange={(e) => setField("services_needed", e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label htmlFor="pwd-challenges" className="block text-xs font-medium text-fg-3 mb-1">
                Challenges encountered as member of this sector
              </label>
              <textarea
                id="pwd-challenges"
                rows={3}
                maxLength={1000}
                value={form.challenges}
                onChange={(e) => setField("challenges", e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="pwd-coping" className="block text-xs font-medium text-fg-3 mb-1">
                Coping Strategies for the Challenges encountered
              </label>
              <textarea
                id="pwd-coping"
                rows={3}
                maxLength={1000}
                value={form.coping_strategies}
                onChange={(e) => setField("coping_strategies", e.target.value)}
                className={inputClass}
              />
            </div>
          </section>
        </form>
      )}
    </Modal>
  );
}
