import Profile from "@/models/profile";
import UserAuth from "@/models/user";
import { connectDB } from "@/data/lib/db";
import { NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import { logActivity, logPiiAccess } from "@/data/lib/activityLog";
import { requireAuth, invalidateUserCache } from "@/data/lib/auth";
import { requireAdmin } from "@/app/api/integration/_utils/auth";
import { applyRowPii, resolvePii } from "@/data/lib/profileBroker";
import { extractPiiFromProfile, savePii } from "@/data/lib/vaultWriter";
import {
  emitToRoles,
  disconnectUser,
  PROFILE_WATCHER_ROLES,
} from "@/data/lib/realtime";
import { cacheDelPrefix } from "@/data/lib/cache";
import { friendlyValidationError } from "@/app/api/integration/_utils/fieldLabels";
import { deleteProfilesCascade } from "@/data/lib/profileDelete";
import {
  isSelf,
  isValidObjectId,
  wouldRemoveLastAdmin,
} from "@/data/lib/adminGuards";

/*
 * Re-writes the vaulted copy of a profile's PII after an update.
 *
 * Best-effort by design: the legacy fields on the GEMS document are still the
 * source of truth during the migration, so a vault hiccup must not fail the
 * user's save. The profile row records `migrationStatus` so a missed write is
 * visible to scripts/verify-no-pii.mjs and can be replayed.
 */
async function syncVault(profile, body) {
  const existing = extractPiiFromProfile({
    personal: profile.personal,
    gadData: profile.gadData,
    contact: profile.contact,
  });
  const incoming = extractPiiFromProfile({
    personal: body.personal,
    gadData: body.gadData,
    contact: body.contact,
  });

  const { patch } = await savePii({
    profileId: profile._id,
    vaultRef: profile.vaultRef,
    pii: incoming,
    mergedWith: existing,
    ownerType: "profile",
  });

  return patch;
}

export async function GET(req, { params }) {
  const { error, status, user } = await requireAuth(req);
  if (error) return NextResponse.json({ error }, { status });

  const { id } = await params;

  if (!id)
    return NextResponse.json(
      { status: "error", message: "Missing profile id" },
      { status: 400 },
    );

  await connectDB();
  const profile = await UserAuth.findById(id)
    .populate("personal_info_id")
    .lean();
  if (!profile)
    return NextResponse.json(
      { status: "error", message: "Profile not found" },
      { status: 404 },
    );

  /* The caller's role decides masked vs. revealed: Admin and the GAD Focal
     Person get the real identity, everyone else gets initials. Identifiers
     (the affiliation block, the status mirror, the user account itself) always
     come straight from the GEMS document. */
  const role = user?.role || null;
  const gem = profile.personal_info_id;

  const resolved = await resolvePii({
    vaultRef: gem?.vaultRef || null,
    role,
  });

  const data = gem
    ? (() => {
        /* `vaultRef` and `migrationStatus` are internal: the ref was used to
           resolve the identity above and must not reach the browser, and the
           migration state is exposed through the `vaulted` boolean instead. */
        const {
          vaultRef: _vaultRef,
          migrationStatus: _migrationStatus,
          ...safeGem
        } = gem;
        return {
          ...profile,
          /* `migrationStatus` records whether the row was migrated into the
             vault. It is the only correct signal: `vaultRef` is present on
             every row, migrated or not, so `Boolean(vaultRef)` was always true
             and reported an unmigrated profile as vaulted. */
          vaulted: gem?.migrationStatus === "vaulted",
          personal_info_id: {
            ...safeGem,
            ...applyRowPii(
              {
                /* The plaintext blocks were stripped, so there is no legacy hash
                   to fall back to: the vault is the only source now. */
                personal: {},
                gadData: {},
                contact: {},
                /* Resolves `person_type` for the status mirror. */
                affiliation: gem.affiliation || {},
              },
              resolved,
            ),
          },
        };
      })()
    : { ...profile };

  if (resolved?.fullAccess) {
    await logPiiAccess({
      req,
      user_id: user?._id || null,
      role,
      profileId: gem?._id || null,
      gemsPublicId: gem?.gemsPublicId || null,
      fields: ["personal", "gadData", "contact"],
      context: "profile-detail",
    });
  }

  return NextResponse.json({
    status: "success",
    masked: !(resolved?.fullAccess ?? false),
    data,
  });
}

/* The parts of a profile a person edits from their portal. Anything else
   in the body (gemsPublicId, vaultRef, profileSearchIndex, created_by, …)
   is dropped: profile.set(body) used to write whatever was sent. */
const EDITABLE_SECTIONS = ["personal", "personal_information", "contact", "gadData"];
const EDITABLE_AFFILIATION = ["academic_information", "employment_information"];

/* Statuses the VPAA office records (app/api/vpaa). The person sees them on
   their profile but cannot change them; only an Admin edit keeps them. */
const VPAA_ACADEMIC_FIELDS = [
  "isScholar",
  "scholarship_name",
  "isWorkingStudent",
  "enrollment_status",
  "isFirstGen",
];
const VPAA_GAD_FIELDS = [
  "isSoloParent",
  "num_dependents",
  /* Special Categories, written only by a VPAA approval. */
  "isIndigent",
  "isChildOfSoloParent",
];

/* The vault write (extractPiiFromProfile) flattens personal, gadData and
   contact into one bag, so a key is stripped from all three blocks: sent
   under `personal` it would otherwise still reach the vault. */
const PII_BLOCKS = ["personal", "gadData", "contact"];

function stripPiiKeys(body, keys) {
  for (const block of PII_BLOCKS) {
    const section = body?.[block];
    if (section && typeof section === "object") {
      for (const key of keys) delete section[key];
    }
  }
}

function withoutVpaaFields(body) {
  const academic = body?.affiliation?.academic_information;
  if (academic && typeof academic === "object") {
    for (const key of VPAA_ACADEMIC_FIELDS) delete academic[key];
  }
  stripPiiKeys(body, VPAA_GAD_FIELDS);
  return body;
}

/* A student's PWD answer is declared in Special Categories and counts only
   once the VPAA approves it (data/lib/specialCategoryService.js), so the
   profile form cannot set it. Employees still edit it here. */
const SPECIAL_CATEGORY_GAD_FIELDS = ["isPWD", "pwd_type"];

function withoutStudentCategoryFields(body, profile) {
  const isStudent =
    profile?.affiliation?.person_type === "Student" ||
    body?.affiliation?.person_type === "Student";
  if (isStudent) stripPiiKeys(body, SPECIAL_CATEGORY_GAD_FIELDS);
  return body;
}

function editableBody(body) {
  const out = {};
  for (const key of EDITABLE_SECTIONS) {
    if (Object.prototype.hasOwnProperty.call(body || {}, key)) out[key] = body[key];
  }
  const aff = body?.affiliation;
  if (aff && typeof aff === "object") {
    const kept = {};
    for (const key of EDITABLE_AFFILIATION) {
      if (Object.prototype.hasOwnProperty.call(aff, key)) kept[key] = aff[key];
    }
    if (Object.keys(kept).length) out.affiliation = kept;
  }
  /* The forms post the Current Status as `personal.currentStatus`, but the
     schema keeps `affiliation.person_type` when the two disagree, so a change
     sent only on the legacy path was silently undone on save. It is lifted
     onto the affiliation block here, as the sign-up route does. */
  const status = out.personal?.currentStatus;
  if (status === "Student" || status === "Employee") {
    out.affiliation = { ...(out.affiliation || {}), person_type: status };
  }
  return out;
}

export async function PUT(req, { params }) {
  const { error, status, user } = await requireAuth(req);
  if (error) return NextResponse.json({ error }, { status });

  const { id } = await params;
  if (!id) {
    return NextResponse.json(
      { status: "error", message: "Missing profile id" },
      { status: 400 },
    );
  }

  /* A person may edit only the profile linked to their own account (an
     Admin may edit any). This used to accept any signed-in caller, so one
     user could change another person's name, contact details or IDs. */
  const ownsProfile =
    user?.personal_info_id && String(user.personal_info_id) === String(id);
  if (!ownsProfile && user?.role !== "Admin") {
    return NextResponse.json(
      { status: "error", message: "You can only edit your own profile." },
      { status: 403 },
    );
  }

  await connectDB();
  /* Never logged: the body is the person's personal data. */
  const body = editableBody(await req.json().catch(() => ({})));
  if (user?.role !== "Admin") withoutVpaaFields(body);
  if (!Object.keys(body).length) {
    return NextResponse.json(
      { status: "error", message: "Nothing to save." },
      { status: 400 },
    );
  }

  const profile = await Profile.findById(id);
  if (!profile) {
    return NextResponse.json(
      { status: "error", message: "Profile not found" },
      { status: 404 },
    );
  }
  if (user?.role !== "Admin") withoutStudentCategoryFields(body, profile);

  try {
    if (Object.prototype.hasOwnProperty.call(body, "personal_information")) {
      const incomingPI = body.personal_information;
      if (incomingPI === null) {
        profile.personal_information = null;
      } else {
        const existingPI = profile.personal_information
          ? typeof profile.personal_information.toObject === "function"
            ? profile.personal_information.toObject()
            : profile.personal_information
          : {};
        const mergedPI = { ...existingPI, ...incomingPI };
        profile.personal_information = mergedPI;
      }
      delete body.personal_information;
    }

    /* The portal sends one affiliation section at a time ({ affiliation:
       { employment_information } }). set() replaces a nested object
       whole, which wiped person_type and the other section, and the
       schema then refused the save ("Status is required"). Each section
       is merged into what is stored instead. */
    if (body.affiliation) {
      const stored =
        profile.affiliation?.toObject?.() ?? { ...(profile.affiliation || {}) };
      const merged = { ...stored };
      for (const [key, value] of Object.entries(body.affiliation)) {
        if (value && typeof value === "object" && !Array.isArray(value)) {
          const section = { ...(stored[key] || {}), ...value };
          /* An empty field means "not set". Faculty have no appointment
             status, so the form sends "" for it; kept as "", the schema's
             list of accepted values refused the whole save. */
          for (const [field, fieldValue] of Object.entries(value)) {
            if (fieldValue === "" || fieldValue === null) delete section[field];
          }
          merged[key] = section;
        } else {
          merged[key] = value;
        }
      }
      body.affiliation = merged;
    }

    profile.set(body);
  } catch (mergeErr) {
    console.error("Error merging personal_information:", mergeErr);
    return NextResponse.json(
      { status: "error", message: mergeErr.message },
      { status: 400 },
    );
  }
  try {
    profile.data_version = (profile.data_version || 1) + 1;

    try {
      const token = req.cookies.get("auth_token")?.value;
      if (token) {
        /* No `|| "fallback"` here. A hardcoded default would let a forged token
           signed with the literal string "fallback" be accepted as a valid
           session — and this block stamps `updated_by` on a PII record. An
           unset secret must fail closed, not degrade to a known value. */
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        if (decoded?.id) {
          profile.updated_by = decoded.id;
        }
      }
    } catch {
      /* Provenance is best-effort: an absent or invalid token leaves
         `updated_by` untouched rather than blocking the save. */
    }

    const updated = await profile.save();

    /* Mirror the PII into the vault. A failure here is logged but never fails
       the save; the vault is the only store of the person's PII, so the
       caller is told nothing was silently lost. */
    try {
      const patch = await syncVault(updated, body);
      if (patch?.profileSearchIndex?.length) {
        await Profile.updateOne(
          { _id: profile._id },
          {
            $set: {
              profileSearchIndex: patch.profileSearchIndex,
              /* "vaulted" rather than "dual": the plaintext blocks this used
                 to mirror into no longer exist, so there is no second copy to
                 be in sync with. */
              migrationStatus: "vaulted",
            },
          },
        );
      }
    } catch (vaultErr) {
      console.error("[profile] Vault write failed:", vaultErr.message);
    }

    const user = await UserAuth.findOne({ personal_info_id: profile._id });
    const userId = user?._id;

    if (userId) {
      await logActivity({
        user_id: userId,
        action: "PROFILE_UPDATE",
        description: "User updated their profile",
        req,
        metadata: {
          profile_id: profile._id,
          data_version: profile.data_version,
        },
        resource_type: "profile",
        resource_id: profile._id,
        severity: "info",
      });
      console.log("✅ Logged activity: PROFILE_UPDATE");
    }

    /* Staff dashboards only; whole profiles went to every socket. */
    emitToRoles(PROFILE_WATCHER_ROLES, "profile:updated", updated);

    return NextResponse.json({ status: "success", data: updated });
  } catch (error) {
    /* A value the schema refuses (an office not on the list, a bad date)
       is the person's to fix, so it goes back as a readable message naming
       the field. Anything else is ours: logged by name only, and the
       person gets a generic message. */
    const isInputError =
      error?.name === "ValidationError" ||
      error?.name === "CastError" ||
      error?.code === 11000;
    if (isInputError) {
      return NextResponse.json(
        { status: "error", message: friendlyValidationError(error) },
        { status: 400 },
      );
    }
    console.error("[profile] Save failed:", error?.name, error?.message);
    return NextResponse.json(
      {
        status: "error",
        message: "Your changes could not be saved. Please try again.",
      },
      { status: 500 },
    );
  }
}

/* Deleting a person destroys their profile row and their user account. It is
 * therefore Admin-only, matching the two bulk-delete routes that already guard
 * with requireAdmin (app/api/profile/route.js and profile/delete-bulk).
 *
 * It used to accept any authenticated session: `requireAuth` proves the caller
 * is logged in, not that they may erase a person. The only trace of a deletion
 * was a console.log, which rotates away and is queryable by nobody — so the act
 * would have been invisible to the audit trail that exists to record exactly
 * this kind of event.
 *
 * The audit entry is written *before* the response so the caller cannot receive
 * a success it cannot be held to, and it carries the identifiers of the deleted
 * records: once the rows are gone, the entry is the only description of what
 * used to be there. No plaintext PII is copied in (see models/activity_log.js).
 */
export async function DELETE(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  if (!id || !isValidObjectId(id)) {
    return NextResponse.json(
      { status: "error", message: "Missing or invalid user id" },
      { status: 400 },
    );
  }

  try {
    await connectDB();

    const user = await UserAuth.findById(id);
    if (!user) {
      return NextResponse.json(
        { status: "error", message: "User not found" },
        { status: 404 },
      );
    }

    /* Same guards as the bulk delete: an Admin cannot delete their own
       account, or the last active Admin. */
    if (isSelf(auth.user, id)) {
      return NextResponse.json(
        { status: "error", message: "You cannot delete your own account." },
        { status: 400 },
      );
    }
    if (await wouldRemoveLastAdmin([id])) {
      return NextResponse.json(
        {
          status: "error",
          message: "This is the last active Admin; assign another Admin first.",
        },
        { status: 400 },
      );
    }

    /* The profile goes with its term history and vault row; deleting only
       the profile orphaned both. */
    const removed = await deleteProfilesCascade([user.personal_info_id]);
    const profileDeleted = removed.profiles > 0;

    await UserAuth.findByIdAndDelete(id);
    invalidateUserCache(id);
    disconnectUser(id);
    cacheDelPrefix("profile:list:");

    await logActivity({
      req,
      action: "PROFILE_DELETE",
      description: `Deleted user account ${user.username || id}${
        profileDeleted ? " and its linked profile" : ""
      }`,
      resource_type: "profile",
      resource_id: user.personal_info_id || id,
      severity: "critical",
      metadata: {
        user_id: String(id),
        username: user.username || null,
        role: user.role || null,
        profile_id: user.personal_info_id
          ? String(user.personal_info_id)
          : null,
        profile_deleted: profileDeleted,
        terms_deleted: removed.terms,
        vault_rows_deleted: removed.vault_rows,
      },
    });

    emitToRoles(PROFILE_WATCHER_ROLES, "profile:deleted", {
      id: user.personal_info_id?.toString(),
    });

    return NextResponse.json({
      status: "success",
      message: "User account and linked profile deleted",
    });
  } catch (error) {
    console.error("DELETE /api/profile error:", error);
    return NextResponse.json(
      { status: "error", message: error.message },
      { status: 500 },
    );
  }
}
