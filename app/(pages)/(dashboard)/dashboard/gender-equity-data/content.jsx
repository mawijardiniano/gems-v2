"use client";

import { saveErrorMessage, toastDuration } from "../../components/saveError";

import { useEffect, useState } from "react";
import Link from "next/link";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import {
  FaSave,
  FaTimes,
  FaEdit,
  FaCheckCircle,
  FaVenusMars,
  FaTransgender,
  FaWheelchair,
  FaUsers,
  FaMoneyBillWave,
  FaHome,
  FaUserFriends,
  FaChild,
  FaUserShield,
  FaHandHoldingHeart,
  FaBriefcase,
  FaArrowRight,
  FaGlobeAsia,
  FaBalanceScale,
} from "react-icons/fa";
import { PWD_TYPES } from "@/data/lib/specialCategories";

const SEX_AT_BIRTH = ["Male", "Female"];
const GENDER_PREFERENCE = ["Male", "Female", "LGBTQIA+"];
const SOCIO_ECONOMIC = ["Low Income", "Middle Income", "High Income"];
const yesNoLabel = (value, empty = "Not validated") =>
  value === true ? "Yes" : value === false ? "No" : empty;

function DetailCard({ icon, label, value, color }) {
  return (
    <div className="bg-white rounded-xl border border-line-subtle p-5 shadow-sm hover:shadow-md transition-shadow duration-200">
      <div className="flex items-center gap-4">
        <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-lg shrink-0 ${color || "bg-secondary-50 text-secondary-600"}`}>
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-fg-muted uppercase tracking-wider">{label}</p>
          <p className="text-base font-semibold text-fg mt-1 truncate">{value || "—"}</p>
        </div>
      </div>
    </div>
  );
}

function Toast({ message, type, visible }) {
  if (!visible) return null;
  return (
    <div className="fixed bottom-6 right-6 z-[60] animate-slide-up">
      <div className={`flex items-center gap-3 px-6 py-4 rounded-xl shadow-lg border ${
        type === "success"
          ? "bg-success-subtle border-success-border text-success"
          : "bg-danger-subtle border-danger-border text-danger"
      }`}>
        {type === "success" ? (
          <FaCheckCircle className="text-emerald-500 shrink-0 text-lg" />
        ) : (
          <FaTimes className="text-danger shrink-0 text-lg" />
        )}
        <p className="text-sm font-semibold">{message}</p>
      </div>
    </div>
  );
}

export default function GenderEquityDataContent({ profile }) {
  const [currentProfile, setCurrentProfile] = useState(profile || null);
  const [formData, setFormData] = useState({
    sexAtBirth: "",
    gender_preference: "",
    isPWD: "",
    pwd_type: "",
    isIndigenousPerson: "",
    socioEconomicStatus: "",
    headOfHousehold: "",
  });
  const [originalData, setOriginalData] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [toast, setToast] = useState({ visible: false, message: "", type: "success" });

  /* A student declares PWD under Special Categories, where the VPAA office
     validates it; only an employee edits it here. The server drops a
     student's PWD fields from this save as well. */
  const savedProfile = currentProfile || profile;
  const savedGad = savedProfile?.gadData || {};
  const isStudent =
    savedProfile?.affiliation?.person_type === "Student" ||
    savedProfile?.personal?.currentStatus === "Student";

  const showToast = (message, type = "success") => {
    setToast({ visible: true, message, type });
    setTimeout(() => setToast((t) => ({ ...t, visible: false })), toastDuration(type));
  };

  useEffect(() => {
    const gad = (profile && profile.gadData) || {};
    const normalized = {
      sexAtBirth: gad.sexAtBirth || "",
      gender_preference: gad.gender_preference || "",
      isPWD: gad.isPWD === true ? "true" : gad.isPWD === false ? "false" : "",
      pwd_type: gad.pwd_type || "",
      isIndigenousPerson: gad.isIndigenousPerson === true ? "true" : gad.isIndigenousPerson === false ? "false" : "",
      socioEconomicStatus: gad.socioEconomicStatus || "",
      headOfHousehold: gad.headOfHousehold || "",
    };
    setFormData(normalized);
    setOriginalData(normalized);
  }, [profile]);

  const handleChange = (key, value) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    const required = [
      formData.sexAtBirth,
      formData.gender_preference,
      formData.socioEconomicStatus,
      formData.headOfHousehold,
      ...(isStudent ? [] : [formData.isPWD]),
      formData.isIndigenousPerson,
    ];

    if (required.some((v) => v === "")) {
      showToast(
        isStudent
          ? "Sex at birth, gender preference, indigenous status, socio-economic status, and head of household are required."
          : "Sex at birth, gender preference, PWD status, indigenous status, socio-economic status, and head of household are required.",
        "failure",
      );
      return;
    }

    if (!isStudent && formData.isPWD === "true" && !formData.pwd_type) {
      showToast("PWD type is required when PWD is Yes.", "failure");
      return;
    }

    try {
      const profileId = currentProfile?._id;
      if (!profileId) throw new Error("Profile ID not found");
      setIsUpdating(true);

      const payload = {
        gadData: {
          sexAtBirth: formData.sexAtBirth,
          gender_preference: formData.gender_preference,
          ...(isStudent
            ? {}
            : {
                isPWD: formData.isPWD === "true",
                pwd_type: formData.isPWD === "true" ? formData.pwd_type : undefined,
              }),
          isIndigenousPerson: formData.isIndigenousPerson === "true",
          socioEconomicStatus: formData.socioEconomicStatus,
          headOfHousehold: formData.headOfHousehold,
        },
      };

      const res = await fetch(`/api/profile/${profileId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) throw new Error(await saveErrorMessage(res, "Failed to save GAD data."));
      const data = await res.json();

      const updated = data.data || currentProfile;
      const updatedGad = updated.gadData || payload.gadData;
      const normalized = {
        sexAtBirth: updatedGad.sexAtBirth || "",
        gender_preference: updatedGad.gender_preference || "",
        isPWD: updatedGad.isPWD === true ? "true" : updatedGad.isPWD === false ? "false" : "",
        pwd_type: updatedGad.pwd_type || "",
        isIndigenousPerson: updatedGad.isIndigenousPerson === true ? "true" : updatedGad.isIndigenousPerson === false ? "false" : "",
        socioEconomicStatus: updatedGad.socioEconomicStatus || "",
        headOfHousehold: updatedGad.headOfHousehold || "",
      };

      setCurrentProfile(updated);
      setFormData(normalized);
      setOriginalData(normalized);
      setIsEditing(false);
      showToast("GAD data saved successfully.");

      try {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("profileUpdated", { detail: updated }));
        }
      } catch (e) {}
    } catch (err) {
      console.error(err);
      /* The server's reason (e.g. which field it refused), not a generic line. */
      showToast(err?.message || "Failed to save GAD data.", "failure");
    } finally {
      setIsUpdating(false);
    }
  };

  /* Closing the edit dialog (Cancel, X, Escape) drops unsaved changes. */
  const cancelEdit = () => {
    if (originalData) setFormData(originalData);
    setIsEditing(false);
  };

  const renderSelect = (label, key, options) => {
    const value = formData[key];
    if (!isEditing) return null;
    return (
      <select
        className="w-full rounded-lg border border-line bg-white px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-secondary-200 focus:border-secondary-300 transition"
        value={value}
        onChange={(e) => handleChange(key, e.target.value)}
      >
        <option value="">Select {label}</option>
        {options.map((opt) => (
          <option key={opt} value={opt}>{opt}</option>
        ))}
      </select>
    );
  };

  const renderYesNo = (label, key) => {
    const value = formData[key];
    if (!isEditing) return null;
    return (
      <select
        className="w-full rounded-lg border border-line bg-white px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-secondary-200 focus:border-secondary-300 transition"
        value={value}
        onChange={(e) => handleChange(key, e.target.value)}
      >
        <option value="">Select {label}</option>
        <option value="true">Yes</option>
        <option value="false">No</option>
      </select>
    );
  };

  /* The page shows the saved values; edits live only in the dialog
     until they are saved. */
  const shown = isEditing && originalData ? originalData : formData;
  const gadCards = [
    { icon: <FaVenusMars />, label: "Sex at Birth", value: shown.sexAtBirth, color: "bg-rose-50 text-rose-600" },
    { icon: <FaTransgender />, label: "Gender Preference", value: shown.gender_preference, color: "bg-secondary-50 text-secondary-600" },
    ...(isStudent
      ? []
      : [{ icon: <FaWheelchair />, label: "PWD", value: shown.isPWD === "true" ? "Yes" : shown.isPWD === "false" ? "No" : "—", color: "bg-secondary-50 text-secondary-600" }]),
    { icon: <FaGlobeAsia />, label: "Indigenous Person", value: shown.isIndigenousPerson === "true" ? "Yes" : shown.isIndigenousPerson === "false" ? "No" : "—", color: "bg-teal-50 text-teal-600" },
    { icon: <FaMoneyBillWave />, label: "Socio-economic Status", value: shown.socioEconomicStatus, color: "bg-secondary-50 text-secondary-600" },
    { icon: <FaHome />, label: "Head of Household", value: shown.headOfHousehold, color: "bg-secondary-50 text-secondary-600" },
  ];

  /* A student's Special Categories, as the VPAA office last approved them;
     read-only here, never part of the edit form (the server also drops them
     from a person's own save). */
  const specialCards = [
    {
      icon: <FaWheelchair />,
      label: "PWD",
      value: yesNoLabel(savedGad.isPWD),
      color: "bg-secondary-50 text-secondary-600",
    },
    ...(savedGad.isPWD === true && savedGad.pwd_type
      ? [{ icon: <FaWheelchair />, label: "PWD Type", value: savedGad.pwd_type, color: "bg-primary-50 text-primary-600" }]
      : []),
    {
      icon: <FaUserFriends />,
      label: "Solo Parent",
      value: yesNoLabel(savedGad.isSoloParent),
      color: "bg-primary-50 text-primary-600",
    },
    ...(savedGad.isSoloParent === true
      ? [{
          icon: <FaChild />,
          label: "Number of Dependents",
          value: savedGad.num_dependents ? String(savedGad.num_dependents) : "Not recorded",
          color: "bg-secondary-50 text-secondary-600",
        }]
      : []),
    {
      icon: <FaHandHoldingHeart />,
      label: "Indigent",
      value: yesNoLabel(savedGad.isIndigent),
      color: "bg-teal-50 text-teal-600",
    },
    {
      icon: <FaChild />,
      label: "Child of a Solo Parent",
      value: yesNoLabel(savedGad.isChildOfSoloParent),
      color: "bg-rose-50 text-rose-600",
    },
    {
      icon: <FaBriefcase />,
      label: "Working Student",
      value:
        savedProfile?.affiliation?.academic_information?.isWorkingStudent || "Not validated",
      color: "bg-secondary-50 text-secondary-600",
    },
  ];

  // Add PWD type card if applicable
  if (!isStudent && shown.isPWD === "true" && shown.pwd_type) {
    gadCards.splice(3, 0, { icon: <FaWheelchair />, label: "PWD Type", value: shown.pwd_type, color: "bg-primary-50 text-primary-600" });
  }

  return (
    <div className="py-6 px-0 md:px-2 max-w-5xl mx-auto">
      {/* Page Header */}
      <div className="mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-fg">Gender and Development (GAD) Data</h1>
            <p className="text-sm text-fg-muted mt-1">Manage your gender equity and demographic information</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg border transition bg-secondary-50 border-secondary-200 text-secondary-700 hover:bg-secondary-100 hover:border-secondary-300"
            >
              <FaEdit className="text-xs" /> Edit
            </button>
          </div>
        </div>
      </div>

      {/* View Mode */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-secondary-50 flex items-center justify-center text-secondary-600">
            <FaBalanceScale />
          </div>
          <h2 className="text-lg font-semibold text-fg">GAD Profile</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {gadCards.map((card, i) => (
            <DetailCard key={i} {...card} />
          ))}
        </div>
      </div>

      {isStudent && (
        <div className="mb-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center text-primary-600">
                <FaUserShield />
              </div>
              <h2 className="text-lg font-semibold text-fg">Special Categories (validated by the VPAA)</h2>
            </div>
            <Link
              href="/dashboard/special-categories"
              className="inline-flex items-center gap-2 text-sm font-semibold text-secondary-700 hover:text-secondary-800"
            >
              Declare in Special Categories <FaArrowRight className="text-xs" />
            </Link>
          </div>
          <p className="mb-5 text-sm text-fg-muted">
            You declare these, with supporting documents, under Special Categories. They show here once the VPAA office approves them. Kept encrypted and visible only to you and authorized offices.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {specialCards.map((card, i) => (
              <DetailCard key={i} {...card} />
            ))}
          </div>
        </div>
      )}

      {/* Edit dialog */}
      <Modal
        open={isEditing}
        onClose={cancelEdit}
        busy={isUpdating}
        size="lg"
        title="Edit GAD Information"
        description="Update your gender equity and demographic details"
        footer={
          <>
            <Button variant="secondary" onClick={cancelEdit} disabled={isUpdating}>
              <FaTimes className="text-xs" /> Cancel
            </Button>
            <Button onClick={handleSave} disabled={isUpdating}>
              <FaSave className="text-xs" />
              {isUpdating ? "Saving..." : "Save Changes"}
            </Button>
          </>
        }
      >
        <div className="max-h-[65vh] overflow-y-auto -mx-6 px-6 py-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-fg-4 uppercase tracking-wider mb-2">Sex at Birth <span className="text-red-400">*</span></label>
              {renderSelect("Sex at Birth", "sexAtBirth", SEX_AT_BIRTH)}
            </div>
            <div>
              <label className="block text-xs font-semibold text-fg-4 uppercase tracking-wider mb-2">Gender Preference <span className="text-red-400">*</span></label>
              {renderSelect("Gender Preference", "gender_preference", GENDER_PREFERENCE)}
            </div>
            {!isStudent && (
              <div>
                <label className="block text-xs font-semibold text-fg-4 uppercase tracking-wider mb-2">PWD <span className="text-red-400">*</span></label>
                {renderYesNo("PWD", "isPWD")}
              </div>
            )}
            {!isStudent && formData.isPWD === "true" && (
              <div>
                <label className="block text-xs font-semibold text-fg-4 uppercase tracking-wider mb-2">PWD Type</label>
                {renderSelect("PWD Type", "pwd_type", PWD_TYPES)}
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-fg-4 uppercase tracking-wider mb-2">Indigenous Person <span className="text-red-400">*</span></label>
              {renderYesNo("Indigenous Person", "isIndigenousPerson")}
            </div>
            <div>
              <label className="block text-xs font-semibold text-fg-4 uppercase tracking-wider mb-2">Socio-economic Status <span className="text-red-400">*</span></label>
              {renderSelect("Socio-economic Status", "socioEconomicStatus", SOCIO_ECONOMIC)}
            </div>
            <div>
              <label className="block text-xs font-semibold text-fg-4 uppercase tracking-wider mb-2">Head of Household <span className="text-red-400">*</span></label>
              {!isEditing ? (
                <p className="text-sm font-semibold text-fg py-3">{formData.headOfHousehold || "—"}</p>
              ) : (
                <input
                  className="w-full rounded-lg border border-line bg-white px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-secondary-200 focus:border-secondary-300 transition"
                  value={formData.headOfHousehold}
                  onChange={(e) => handleChange("headOfHousehold", e.target.value)}
                />
              )}
            </div>
          </div>
          {isStudent && (
            <p className="mt-5 text-sm text-fg-muted">
              PWD status is declared under{" "}
              <Link href="/dashboard/special-categories" className="font-semibold text-secondary-700 hover:underline">
                Special Categories
              </Link>
              , where the VPAA office validates it.
            </p>
          )}
        </div>
      </Modal>

      <Toast message={toast.message} type={toast.type} visible={toast.visible} />
    </div>
  );
}