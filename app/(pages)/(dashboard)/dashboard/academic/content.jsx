"use client";

import { saveErrorMessage, toastDuration } from "../../components/saveError";

import { useEffect, useState } from "react";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import {
  FaSave,
  FaTimes,
  FaEdit,
  FaCheckCircle,
  FaGraduationCap,
  FaUniversity,
  FaBookOpen,
  FaLayerGroup,
  FaClock,
  FaIdBadge,
  FaAward,
  FaSchool,
  FaBriefcase,
  FaClipboardCheck,
  FaSeedling,
  FaLock,
} from "react-icons/fa";

// College -> valid programs. Course options are derived from this map
// based on whichever college is currently selected.
const COLLEGE_TO_PROGRAMS = {
  "Graduate School": [
    "Doctor of Education",
    "Master in Information Technology",
    "Master in Public Administration",
    "Master of Arts in Education",
  ],
  "College of Agriculture": [
    "Bachelor in Agricultural Technology",
    "Bachelor of Science in Agriculture",
  ],
  "College of Allied Health Sciences": [
    "Bachelor of Science in Midwifery",
    "Bachelor of Science in Nursing",
  ],
  "College of Arts and Social Sciences": [
    "Bachelor of Arts in Communication",
    "Bachelor of Arts in English Language Studies",
    "Bachelor of Science in Social Work",
  ],
  "College of Business and Accountancy": [
    "Bachelor of Science in Accountancy",
    "Bachelor of Science in Accounting Information System",
    "Bachelor of Science in Business Administration",
    "Bachelor of Science in Entrepreneurship",
    "Bachelor of Science in Tourism Management",
  ],
  "College of Criminal Justice Education": [
    "Bachelor of Science in Criminology",
    "Bachelor of Science in Law Enforcement Administration",
  ],
  "College of Education": [
    "Bachelor of Culture and Arts Education",
    "Bachelor of Elementary Education",
    "Bachelor of Secondary Education",
    "Bachelor of Technology and Livelihood Education",
    "Certificate in Teachers Professional Education",
  ],
  "College of Engineering": [
    "Bachelor of Science in Civil Engineering",
    "Bachelor of Science in Computer Engineering",
    "Bachelor of Science in Electrical Engineering",
    "Bachelor of Science in Electronics Engineering",
    "Bachelor of Science in Mechanical Engineering",
  ],
  "College of Environmental Studies": [
    "Bachelor of Science in Environmental Science",
  ],
  "College of Fisheries and Aquatic Sciences": [
    "Bachelor of Science in Fisheries",
  ],
  "College of Governance": [
    "Bachelor in Public Administration",
    "Bachelor of Arts in Political Science",
  ],
  "College of Industrial Technology": [
    "Bachelor of Science in Industrial Technology",
  ],
  "College of Information and Computing Sciences": [
    "Bachelor of Science in Information Systems",
    "Bachelor of Science in Information Technology",
  ],
  "Laboratory School": ["Senior-High School"],
};

const COLLEGES = Object.keys(COLLEGE_TO_PROGRAMS);
const CAMPUS = ["Boac", "Sta. Cruz"];
const YEAR_LEVELS = [
  "1st Year", "2nd Year", "3rd Year", "4th Year", "5th Year", "6th Year",
];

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

export default function AcademicContent() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [formData, setFormData] = useState({
    campus: "",
    student_id: "",
    college: "",
    course: "",
    year_level: "",
    isScholar: "",
  });
  const [originalData, setOriginalData] = useState(null);
  const [toast, setToast] = useState({ visible: false, message: "", type: "success" });

  const showToast = (message, type = "success") => {
    setToast({ visible: true, message, type });
    setTimeout(() => setToast((t) => ({ ...t, visible: false })), toastDuration(type));
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await fetch("/api/profile/my-profile", { credentials: "include" });
        if (!mounted) return;
        if (!res.ok) return setProfile(null);
        const body = await res.json();
        /* my-profile answers { data: null } for an account with no profile;
           falling back to the whole body hid the "No profile found" screen. */
        const profileObj = body?.data ?? null;
        setProfile(profileObj);
        const academic = profileObj?.affiliation?.academic_information || null;
        setFormData({
          campus: academic?.campus || "",
          student_id: academic?.student_id || "",
          college: academic?.college || "",
          course: academic?.course || "",
          year_level: academic?.year_level || "",
          isScholar: academic?.isScholar || "",
        });
        setOriginalData(academic);
      } catch (e) {
        console.error(e);
        setProfile(null);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => (mounted = false);
  }, []);

  const handleChange = (key, value) =>
    setFormData((p) => ({ ...p, [key]: value }));

  // College and Course are dependent: changing college must clear
  // whatever course was previously selected, since it may not belong
  // to the newly selected college's program list.
  const handleCollegeChange = (value) =>
    setFormData((p) => ({ ...p, college: value, course: "" }));

  const handleSave = async () => {
    const required = [formData.student_id, formData.campus, formData.college, formData.course, formData.year_level];

    if (required.some((v) => !v)) {
      showToast("Student ID, Campus, College, Course, and Year Level are required.", "failure");
      return;
    }

    try {
      const profileId = profile?._id;
      if (!profileId) throw new Error("Profile ID not found");
      setIsUpdating(true);
      /* Scholar status belongs to the VPAA office (see VPAA_FIELDS), so the
         student's save sends only the fields this form edits. */
      const { isScholar: _vpaaOwned, ...editable } = formData;
      const payload = { affiliation: { academic_information: editable } };
      const res = await fetch(`/api/profile/${profileId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(await saveErrorMessage(res, "Failed to save academic info."));
      const data = await res.json();
      const updatedProfile = data.data || profile;
      const updatedAcademic = updatedProfile?.affiliation?.academic_information || formData;
      setFormData({
        student_id: updatedAcademic.student_id || "",
        campus: updatedAcademic.campus || "",
        college: updatedAcademic.college || "",
        course: updatedAcademic.course || "",
        year_level: updatedAcademic.year_level || "",
        isScholar: updatedAcademic.isScholar || "",
      });
      setProfile(updatedProfile);
      setOriginalData(updatedAcademic);
      setIsEditing(false);
      showToast("Academic information saved successfully.");
      try {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("profileUpdated", { detail: updatedProfile }));
        }
      } catch (e) {}
    } catch (e) {
      console.error(e);
      /* The server's reason (e.g. which field it refused), not a generic line. */
      showToast(e?.message || "Failed to save academic info.", "failure");
    } finally {
      setIsUpdating(false);
    }
  };

  /* Closing the edit dialog (Cancel, X, Escape) drops unsaved changes. */
  const cancelEdit = () => {
    setFormData({
      student_id: originalData?.student_id || "",
      campus: originalData?.campus || "",
      college: originalData?.college || "",
      course: originalData?.course || "",
      year_level: originalData?.year_level || "",
      isScholar: originalData?.isScholar || "",
    });
    setIsEditing(false);
  };

  if (loading) return (
    <div className="py-6 px-0 md:px-2 max-w-5xl mx-auto">
      <div className="flex items-center justify-center py-20">
        <div className="flex items-center gap-3 text-fg-muted">
          <div className="w-5 h-5 border-2 border-secondary-400 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm">Loading academic information...</p>
        </div>
      </div>
    </div>
  );

  if (!profile) return (
    <div className="py-6 px-0 md:px-2 max-w-5xl mx-auto">
      <div className="text-center py-20">
        <p className="text-fg-muted">No profile found.</p>
      </div>
    </div>
  );

  const isStudent = profile?.personal?.currentStatus === "Student";

  if (!isStudent) return (
    <div className="py-6 px-0 md:px-2 max-w-5xl mx-auto">
      <div className="bg-secondary-50 border border-secondary-200 rounded-xl p-8 text-center">
        <FaGraduationCap className="mx-auto text-secondary-400 text-4xl mb-4" />
        <h2 className="text-lg font-semibold text-secondary-800 mb-2">Academic Information</h2>
        <p className="text-sm text-secondary-700">
          Academic details apply only to students. Set your current status to <strong>Student</strong> in your Personal Information to edit these details.
        </p>
      </div>
    </div>
  );

  /* The page shows the saved values; edits live only in the dialog
     until they are saved. */
  const shown = isEditing ? originalData || {} : formData;
  const academicCards = [
    { icon: <FaIdBadge />, label: "Student ID", value: shown.student_id, color: "bg-rose-50 text-rose-600" },
    { icon: <FaSchool />, label: "Campus", value: shown.campus, color: "bg-secondary-50 text-secondary-600" },
    { icon: <FaUniversity />, label: "College", value: shown.college, color: "bg-secondary-50 text-secondary-600" },
    { icon: <FaBookOpen />, label: "Course", value: shown.course, color: "bg-teal-50 text-teal-600" },
    { icon: <FaLayerGroup />, label: "Year Level", value: shown.year_level, color: "bg-secondary-50 text-secondary-600" },
  ];

  /* Recorded by the VPAA office for the current term; read-only here. Read
     from the saved profile, never from the edit form. */
  const saved = profile?.affiliation?.academic_information || {};
  const recorded = (v) => v || "Not recorded";
  const vpaaCards = [
    {
      icon: <FaAward />,
      label: "Scholar",
      value:
        saved.isScholar === "Yes" && saved.scholarship_name
          ? `Yes · ${saved.scholarship_name}`
          : recorded(saved.isScholar),
      color: "bg-primary-50 text-primary-600",
    },
    { icon: <FaBriefcase />, label: "Working Student", value: recorded(saved.isWorkingStudent), color: "bg-secondary-50 text-secondary-600" },
    { icon: <FaClipboardCheck />, label: "Enrollment Status", value: recorded(saved.enrollment_status), color: "bg-teal-50 text-teal-600" },
    { icon: <FaSeedling />, label: "First-generation Student", value: recorded(saved.isFirstGen), color: "bg-success-subtle text-success" },
  ];

  const availableCourses = COLLEGE_TO_PROGRAMS[formData.college] || [];

  return (
    <div className="py-6 px-0 md:px-2 max-w-5xl mx-auto">
      {/* Page Header */}
      <div className="mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-fg">Academic Information</h1>
            <p className="text-sm text-fg-muted mt-1">Manage your student academic details</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg border transition bg-success-subtle border-success-border text-success hover:bg-emerald-100 hover:border-emerald-300"
            >
              <FaEdit className="text-xs" /> Edit
            </button>
          </div>
        </div>
      </div>

      {/* View Mode */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-success-subtle flex items-center justify-center text-success">
            <FaGraduationCap />
          </div>
          <h2 className="text-lg font-semibold text-fg">Academic Profile</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {academicCards.map((card, i) => (
            <DetailCard key={i} {...card} />
          ))}
        </div>
      </div>

      {/* Statuses the VPAA office records; the student cannot edit them. */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center text-primary-600">
            <FaLock />
          </div>
          <h2 className="text-lg font-semibold text-fg">Recorded by the VPAA office</h2>
        </div>
        <p className="mb-5 text-sm text-fg-muted">
          These are set by the Office of the VPAA for the current term. If one is wrong, contact the VPAA office.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {vpaaCards.map((card, i) => (
            <DetailCard key={i} {...card} />
          ))}
        </div>
      </div>

      {/* Edit dialog */}
      <Modal
        open={isEditing}
        onClose={cancelEdit}
        busy={isUpdating}
        size="lg"
        title="Edit Academic Details"
        description="Update your student academic information"
        footer={
          <>
            <Button variant="secondary" onClick={cancelEdit} disabled={isUpdating}>
              <FaTimes className="text-xs" /> Cancel
            </Button>
            <Button variant="success" onClick={handleSave} disabled={isUpdating}>
              <FaSave className="text-xs" />
              {isUpdating ? "Saving..." : "Save Changes"}
            </Button>
          </>
        }
      >
        <div className="max-h-[65vh] overflow-y-auto -mx-6 px-6 py-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-fg-4 uppercase tracking-wider mb-2">Student ID <span className="text-red-400">*</span></label>
              <input
                className="w-full rounded-lg border border-line bg-white px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200 focus:border-emerald-300 transition"
                value={formData.student_id}
                onChange={(e) => handleChange("student_id", e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-fg-4 uppercase tracking-wider mb-2">Campus <span className="text-red-400">*</span></label>
              <select
                className="w-full rounded-lg border border-line bg-white px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200 focus:border-emerald-300 transition"
                value={formData.campus}
                onChange={(e) => handleChange("campus", e.target.value)}
              >
                <option value="">Select Campus</option>
                {CAMPUS.map((c) => (<option key={c} value={c}>{c}</option>))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-fg-4 uppercase tracking-wider mb-2">College <span className="text-red-400">*</span></label>
              <select
                className="w-full rounded-lg border border-line bg-white px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200 focus:border-emerald-300 transition"
                value={formData.college}
                onChange={(e) => handleCollegeChange(e.target.value)}
              >
                <option value="">Select College</option>
                {COLLEGES.map((c) => (<option key={c} value={c}>{c}</option>))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-fg-4 uppercase tracking-wider mb-2">Course <span className="text-red-400">*</span></label>
              <select
                className="w-full rounded-lg border border-line bg-white px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200 focus:border-emerald-300 transition disabled:opacity-60 disabled:cursor-not-allowed"
                value={formData.course}
                onChange={(e) => handleChange("course", e.target.value)}
                disabled={!formData.college}
              >
                <option value="">
                  {formData.college ? "Select Course" : "Select College first"}
                </option>
                {availableCourses.map((c) => (<option key={c} value={c}>{c}</option>))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-fg-4 uppercase tracking-wider mb-2">Year Level <span className="text-red-400">*</span></label>
              <select
                className="w-full rounded-lg border border-line bg-white px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200 focus:border-emerald-300 transition"
                value={formData.year_level}
                onChange={(e) => handleChange("year_level", e.target.value)}
              >
                <option value="">Select Year Level</option>
                {YEAR_LEVELS.map((y) => (<option key={y} value={y}>{y}</option>))}
              </select>
            </div>
          </div>
        </div>
      </Modal>

      <Toast message={toast.message} type={toast.type} visible={toast.visible} />
    </div>
  );
}